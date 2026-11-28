-- 0016_custom_print_options.sql
-- Adds persistent per-category custom print types for the admin product editor.
--
-- ADDITIVE ONLY. Existing tables (including products), save_product and 0015_product_print.sql are untouched.
-- Idempotent and safe to re-run in the Supabase SQL Editor.

begin;

create table if not exists public.product_print_options (
  id             uuid        primary key default gen_random_uuid(),
  category_group text        not null check (category_group in ('tshirt', 'sweatshirt', 'hoodie', 'sweater', 'shirt', 'polo', 'bottomwear', 'default')),
  name           text        not null check (char_length(btrim(name)) between 1 and 60),
  created_at     timestamptz not null default now()
);

create unique index if not exists product_print_options_group_lower_name_idx
  on public.product_print_options (category_group, lower(btrim(name)));

alter table public.product_print_options enable row level security;

revoke all on table public.product_print_options
from public, anon, authenticated;

grant all on table public.product_print_options
to service_role;

commit;
