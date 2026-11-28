-- 0015_product_print.sql
-- Adds the optional `print` attribute to `public.products` and updates `public.save_product(jsonb, uuid)`
-- so admin product creates and updates persist `print` atomically.
--
-- Idempotent and safe to re-run in the Supabase SQL Editor.

begin;

alter table public.products
  add column if not exists print text;

create or replace function public.save_product(p jsonb, p_actor uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid := nullif(p->>'id', '')::uuid;
  v_is_create boolean := (nullif(p->>'id', '') is null);
  v_slug text := p->>'slug';
  v   jsonb;
  ex  product_variants%rowtype;
  v_idx integer := 0;
  v_sizes text[] := array[]::text[];
  v_stock integer;
  v_has_variants boolean := (p ? 'variants' and jsonb_typeof(p->'variants') = 'array');
  v_has_expected boolean := (p ? 'expected_stock' and jsonb_typeof(p->'expected_stock') = 'object');
  v_exp integer;
begin
  -- Guards first: nothing has been written yet.
  if v_is_create and not v_has_variants then
    raise exception 'variants_required';
  end if;
  if not v_is_create and v_has_variants and not v_has_expected then
    raise exception 'stock_snapshot_required';
  end if;

  if v_is_create then
    insert into products (slug, name, category_id, price, compare_at, color, color_hex, badge, images, fit, material, print, description,
                          best_seller, new_arrival, luxe, status, stock_display, stock_message,
                          returnable, exchangeable, cod_enabled, online_payment_enabled, stock_message_mode, stock_message_number)
    values (v_slug, p->>'name', (p->>'category_id')::uuid, (p->>'price')::numeric, (p->>'compare_at')::numeric, p->>'color', p->>'color_hex',
            nullif(p->>'badge', ''), array(select jsonb_array_elements_text(p->'images')), p->>'fit', p->>'material',
            nullif(btrim(coalesce(p->>'print', '')), ''), p->>'description',
            (p->>'best_seller')::boolean, (p->>'new_arrival')::boolean, (p->>'luxe')::boolean, p->>'status', coalesce(p->>'stock_display', 'status'), nullif(btrim(coalesce(p->>'stock_message', '')), ''),
            coalesce((p->>'returnable')::boolean, true),
            coalesce((p->>'exchangeable')::boolean, (p->>'returnable')::boolean, true),
            coalesce((p->>'cod_enabled')::boolean, true),
            coalesce((p->>'online_payment_enabled')::boolean, true),
            coalesce(nullif(p->>'stock_message_mode', ''), 'none'),
            case when coalesce(nullif(p->>'stock_message_mode', ''), 'none') = 'custom' then nullif(p->>'stock_message_number', '')::integer else null end)
    returning id into v_id;
  else
    update products set slug = v_slug, name = p->>'name', category_id = (p->>'category_id')::uuid, price = (p->>'price')::numeric,
      compare_at = (p->>'compare_at')::numeric, color = p->>'color', color_hex = p->>'color_hex', badge = nullif(p->>'badge', ''),
      images = array(select jsonb_array_elements_text(p->'images')), fit = p->>'fit', material = p->>'material',
      print = case when p ? 'print' then nullif(btrim(coalesce(p->>'print', '')), '') else print end,
      description = p->>'description',
      best_seller = (p->>'best_seller')::boolean, new_arrival = (p->>'new_arrival')::boolean, luxe = (p->>'luxe')::boolean,
      status = p->>'status', stock_display = coalesce(p->>'stock_display', stock_display),
      stock_message = case when p ? 'stock_message' then nullif(btrim(coalesce(p->>'stock_message', '')), '') else stock_message end,
      returnable = case when p ? 'returnable' then coalesce((p->>'returnable')::boolean, true) else returnable end,
      exchangeable = case when p ? 'exchangeable' then coalesce((p->>'exchangeable')::boolean, true) else exchangeable end,
      cod_enabled = case when p ? 'cod_enabled' then coalesce((p->>'cod_enabled')::boolean, true) else cod_enabled end,
      online_payment_enabled = case when p ? 'online_payment_enabled' then coalesce((p->>'online_payment_enabled')::boolean, true) else online_payment_enabled end,
      -- (every right-hand side below reads the OLD row values)
      stock_message_mode = case when p ? 'stock_message_mode' then coalesce(nullif(p->>'stock_message_mode', ''), 'none') else stock_message_mode end,
      stock_message_number = case
        when (case when p ? 'stock_message_mode' then coalesce(nullif(p->>'stock_message_mode', ''), 'none') else stock_message_mode end) = 'custom'
          then (case when p ? 'stock_message_number' then nullif(p->>'stock_message_number', '')::integer else stock_message_number end)
        else null end,
      stock_message_review = case
        when p ? 'stock_message_mode'
         and (coalesce(nullif(p->>'stock_message_mode', ''), 'none') is distinct from stock_message_mode
              or nullif(btrim(coalesce(p->>'stock_message', '')), '') is distinct from stock_message)
          then false
        else stock_message_review end,
      updated_at = now()
    where id = v_id;
    if not found then raise exception 'not_found'; end if;
  end if;

  -- Inventory: only when the caller explicitly sent variants (and, for updates, the snapshot: guaranteed by the guard above).
  if v_has_variants then
    for v in select * from jsonb_array_elements(p->'variants') loop
      v_idx := v_idx + 1;
      v_stock := (v->>'stock')::integer;
      v_sizes := v_sizes || (v->>'size');
      select * into ex from product_variants where product_id = v_id and size = v->>'size' for update;
      if found then
        if v_is_create then
          -- The same size listed twice inside a brand-new product's payload: nothing existed before, so nothing can be overwritten.
          update product_variants set stock = v_stock, sort_order = v_idx, sku = coalesce(nullif(v->>'sku', ''), sku) where id = ex.id;
        else
          v_exp := nullif(p->'expected_stock'->>(v->>'size'), '')::integer;
          if v_exp is null then
            -- A size the admin did not have loaded: only a previously removed (inactive) size may be brought back.
            if ex.active then raise exception 'stock_conflict' using detail = v->>'size'; end if;
            update product_variants set stock = v_stock, active = true, sort_order = v_idx,
              sku = coalesce(nullif(v->>'sku', ''), sku) where id = ex.id;
            if ex.stock <> v_stock then
              insert into inventory_movements (variant_id, delta, stock_after, reason, actor_id) values (ex.id, v_stock - ex.stock, v_stock, 'admin_adjustment', p_actor);
            end if;
          elsif v_stock = v_exp then
            -- Unchanged by the admin: never write stock (keeps any concurrent order's change).
            if not ex.active then raise exception 'stock_conflict' using detail = v->>'size'; end if;
            update product_variants set sort_order = v_idx, sku = coalesce(nullif(v->>'sku', ''), sku) where id = ex.id;
          else
            -- Changed by the admin: only if live stock is still what the admin saw.
            if not ex.active or ex.stock <> v_exp then raise exception 'stock_conflict' using detail = v->>'size'; end if;
            update product_variants set stock = v_stock, sort_order = v_idx,
              sku = coalesce(nullif(v->>'sku', ''), sku) where id = ex.id;
            insert into inventory_movements (variant_id, delta, stock_after, reason, actor_id) values (ex.id, v_stock - ex.stock, v_stock, 'admin_adjustment', p_actor);
          end if;
        end if;
      else
        insert into product_variants (product_id, sku, size, stock, sort_order)
        values (v_id, coalesce(nullif(v->>'sku', ''), upper(left(v_slug, 18)) || '-' || (v->>'size')), v->>'size', v_stock, v_idx)
        returning id into ex.id;
        insert into inventory_movements (variant_id, delta, stock_after, reason, actor_id) values (ex.id, v_stock, v_stock, 'initial', p_actor);
      end if;
    end loop;

    for ex in select * from product_variants where product_id = v_id and active and not (size = any(v_sizes)) for update loop
      if not v_is_create then
        -- Only sizes the admin actually saw can be removed, and only if their stock is unchanged.
        if not ((p->'expected_stock') ? ex.size) then continue; end if;
        if ex.stock <> (p->'expected_stock'->>ex.size)::integer then raise exception 'stock_conflict' using detail = ex.size; end if;
      end if;
      update product_variants set active = false, stock = 0 where id = ex.id;
      if ex.stock <> 0 then
        insert into inventory_movements (variant_id, delta, stock_after, reason, actor_id) values (ex.id, -ex.stock, 0, 'size_removed', p_actor);
      end if;
    end loop;
  end if;

  return v_id;
end $$;

revoke all on function public.save_product(jsonb, uuid) from public, anon, authenticated;
grant execute on function public.save_product(jsonb, uuid) to service_role;

commit;
