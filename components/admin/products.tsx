'use client';

import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Plus, Search, ShieldCheck, Shirt } from 'lucide-react';
import { useUi } from '@/components/providers/app-providers';
import { AdminDataState } from '@/components/admin/data-state';
import { useConfirm } from '@/components/admin/confirm-dialog';
import { ImageUploader } from '@/components/admin/image-uploader';
import { SmartImage } from '@/components/ui/smart-image';
import { api } from '@/lib/api/client';
import { ApiError, errorMessage } from '@/lib/api/errors';
import { adminProductInputSchema, type AdminProduct, type AdminProductInput, type CustomPrintOption } from '@/lib/api/schemas';
import { adminProductToDraft, SIZE_OPTIONS, type AdminProductDraft } from '@/lib/catalog';
import { money, slugify } from '@/lib/format';
import { ComboInput } from '@/components/admin/combo-input';
import { NumberInput } from '@/components/admin/number-input';
import { SizeGuideEditor } from '@/components/admin/size-guide-editor';
import { lowStockSizesOfProduct, planStockSave, type StockMessageMode } from '@/lib/inventory';
import { blankProductDraft, editorAfterSuccessfulSave, saveSuccessMessage, upsertProduct } from '@/lib/product-editor';
import { COLOR_SWATCHES, colorToHex, FIT_OPTIONS, MATERIAL_OPTIONS, matchesMerchFilters, MERCH_FILTERS, type MerchFlag } from '@/lib/product-options';
import { CUSTOM_PRINT_VALUE, normalizePrintValue, PRINT_MAX_LENGTH, printOptionsForCategory, resolvePrintCategoryGroup, validateCustomPrint } from '@/lib/product-print';

const totalStock = (product: AdminProduct) => product.variants.reduce((sum, variant) => sum + variant.stock, 0);

type Draft = AdminProductDraft;
const fromProduct = adminProductToDraft;

export function AdminProducts() {
  const { notify } = useUi();
  const client = useQueryClient();
  const productsQuery = useQuery({ queryKey: ['admin', 'products'], queryFn: () => api.admin.products.list() });
  const categoriesQuery = useQuery({ queryKey: ['admin', 'categories'], queryFn: () => api.admin.categories.list() });
  const printOptionsQuery = useQuery({ queryKey: ['admin', 'print-options'], queryFn: () => api.admin.printOptions.list() });
  const contentQuery = useQuery({ queryKey: ['admin', 'content'], queryFn: () => api.admin.content.get() });
  // No fallback threshold: until the store setting has loaded, no low-stock count is computed at all.
  const lowAt = contentQuery.data?.settings.lowStockThreshold;
  const lowSizes = (product: AdminProduct) => lowStockSizesOfProduct(product, lowAt);
  const [lowOnly, setLowOnly] = useState(false);
  useEffect(() => { if (new URLSearchParams(window.location.search).get('filter') === 'low-stock') setLowOnly(true); }, []);
  const products = useMemo(() => productsQuery.data?.items ?? [], [productsQuery.data]);
  const categories = categoriesQuery.data?.items ?? [];
  const [selectedId, setSelectedId] = useState('');
  const [query, setQuery] = useState('');
  const [merchFilters, setMerchFilters] = useState<MerchFlag[]>([]);
  const toggleMerch = (flag: MerchFlag) => setMerchFilters(current => (current.includes(flag) ? current.filter(item => item !== flag) : [...current, flag]));
  const [showForm, setShowForm] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [customPrintMode, setCustomPrintMode] = useState(false);
  const [customPrintName, setCustomPrintName] = useState('');
  const [customPrintError, setCustomPrintError] = useState('');
  const [formErrors, setFormErrors] = useState<string[]>([]);
  // Bumped on every confirmed save so the form (image uploader progress, combo/number inputs) remounts with no leftover local state.
  const [formNonce, setFormNonce] = useState(0);
  const editorRef = useRef<HTMLElement>(null);
  const selected = products.find(product => product.id === selectedId);
  const selectedCategory = categories.find(cat => cat.id === draft?.categoryId) ?? null;
  const printCategoryGroup = resolvePrintCategoryGroup(selectedCategory);
  const customPrintOptions = useMemo(
    () => (printOptionsQuery.data?.items ?? []).filter(item => item.categoryGroup === printCategoryGroup).map(item => item.name),
    [printOptionsQuery.data, printCategoryGroup],
  );
  const printOptions = useMemo(
    () => printOptionsForCategory(selectedCategory, customPrintOptions),
    [selectedCategory, customPrintOptions],
  );

  useEffect(() => { if (!selectedId && !showForm && products[0]) setSelectedId(products[0].id); }, [products, selectedId, showForm]);
  useEffect(() => {
    if (selected && !showForm) {
      setDraft(fromProduct(selected));
      setCustomPrintMode(false);
      setCustomPrintName('');
      setCustomPrintError('');
    }
  }, [selected, showForm]);

  const refresh = () => Promise.all([client.invalidateQueries({ queryKey: ['admin', 'products'] }), client.invalidateQueries({ queryKey: ['admin', 'dashboard'] })]);
  const saveMutation = useMutation({
    mutationFn: (input: { id?: string; body: AdminProductInput }) => (input.id ? api.admin.products.update(input.id, input.body) : api.admin.products.create(input.body)),
    onSuccess: async (saved, variables) => {
      client.setQueryData(['admin', 'products'], (old: { items: AdminProduct[]; total: number; page: number; pageSize: number } | undefined) => (old ? upsertProduct(old, saved) : old));
      await refresh();
      // Only reached after the server confirmed the save: the saved product stays in the list, the editor returns to a blank new-product form.
      const next = editorAfterSuccessfulSave(categories[0]?.id ?? '');
      setSelectedId(next.selectedId);
      setShowForm(next.showForm);
      setDraft(next.draft);
      setCustomPrintMode(false);
      setCustomPrintName('');
      setCustomPrintError('');
      setFormErrors(next.errors);
      setFormNonce(value => value + 1);
      notify(saveSuccessMessage(Boolean(variables.id)));
      // Keep the page where it is; only bring the editor into view when its heading was scrolled off the top.
      requestAnimationFrame(() => { const top = editorRef.current?.getBoundingClientRect().top ?? 0; if (top < 0) editorRef.current?.scrollIntoView({ block: 'start' }); });
    },
    onError: failure => {
      setFormErrors([errorMessage(failure)]);
      // Stock changed under the editor (an order or another update): reload the product so the admin sees the live numbers.
      if (failure instanceof ApiError && (failure.code === 'stock_conflict' || failure.code === 'stock_snapshot_required')) void refresh();
    },
  });
  const removeMutation = useMutation({
    mutationFn: (id: string) => api.admin.products.remove(id),
    onSuccess: async () => { await refresh(); setSelectedId(''); setDraft(null); notify('Product removed from the catalogue.'); },
    onError: failure => notify(errorMessage(failure)),
  });
  const createPrintOptionMutation = useMutation({
    mutationFn: (input: { categoryGroup: typeof printCategoryGroup; name: string }) => api.admin.printOptions.create(input),
    onSuccess: async created => {
      client.setQueryData(['admin', 'print-options'], (old: { items: CustomPrintOption[]; available?: boolean } | undefined) => ({
        items: [...(old?.items ?? []).filter(item => !(item.categoryGroup === created.categoryGroup && item.name.toLowerCase() === created.name.toLowerCase())), created],
        available: true,
      }));
      await client.invalidateQueries({ queryKey: ['admin', 'print-options'] });
      setDraft(current => (current ? { ...current, print: created.name } : current));
      setCustomPrintMode(false);
      setCustomPrintName('');
      setCustomPrintError('');
      notify(`Print type “${created.name}” added.`);
    },
    onError: failure => setCustomPrintError(errorMessage(failure)),
  });

  const filtered = products.filter(product => `${product.name} ${product.category} ${product.id}`.toLowerCase().includes(query.toLowerCase()) && matchesMerchFilters(product, merchFilters) && (!lowOnly || lowAt === undefined || lowSizes(product).length > 0));
  const blankDraft = (): Draft => blankProductDraft(categories[0]?.id ?? '');
  const startNew = () => { setShowForm(true); setSelectedId(''); setCustomPrintMode(false); setCustomPrintName(''); setCustomPrintError(''); setFormErrors([]); setDraft(blankDraft()); };
  const setStockMode = (mode: StockMessageMode) => setDraft(current => (current ? { ...current, stockMessageMode: mode, stockMessageNumber: mode === 'custom' ? current.stockMessageNumber : '' } : current));
  const patch = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft(current => (current ? { ...current, [key]: value } : current));
  const addCustomPrintType = () => {
    if (createPrintOptionMutation.isPending) return;
    const problem = validateCustomPrint(customPrintName, printOptions);
    if (problem) { setCustomPrintError(problem); return; }
    const normalized = normalizePrintValue(customPrintName);
    if (!normalized) { setCustomPrintError('Enter a custom print name.'); return; }
    setCustomPrintError('');
    createPrintOptionMutation.mutate({ categoryGroup: printCategoryGroup, name: normalized });
  };
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!draft || saveMutation.isPending) return;
    if (!draft.codEnabled && !draft.onlinePaymentEnabled) {
      setFormErrors(['At least one payment method (Cash on Delivery or Online Payment) must be enabled.']);
      return;
    }
    if (customPrintMode) {
      setFormErrors(['Print: Save or cancel the new custom print type before saving the product.']);
      return;
    }
    // Inventory is written only when a size quantity was actually changed; the loaded snapshot travels with it for conflict detection.
    const original = draft.id && selected ? Object.fromEntries(selected.variants.map(variant => [variant.size, variant.stock])) : null;
    const stockPlan = planStockSave(original, draft.stock, SIZE_OPTIONS);
    const parsed = adminProductInputSchema.safeParse({
      name: draft.name, slug: (draft.slug || slugify(draft.name)).trim(), categoryId: draft.categoryId, price: draft.price, compareAt: draft.compareAt, color: draft.color, colorHex: draft.colorHex,
      badge: draft.badge || null, images: draft.images, fit: draft.fit, material: draft.material, print: normalizePrintValue(draft.print), description: draft.description,
      bestSeller: draft.bestSeller, newArrival: draft.newArrival, luxe: draft.luxe, status: draft.status, stockMessage: draft.stockMessage, stockMessageMode: draft.stockMessageMode, stockMessageNumber: draft.stockMessageMode === 'custom' && draft.stockMessageNumber.trim() !== '' ? Number(draft.stockMessageNumber) : null,
      returnable: draft.returnable, exchangeable: draft.exchangeable, codEnabled: draft.codEnabled, onlinePaymentEnabled: draft.onlinePaymentEnabled,
      // Size guide: omitted unless the admin changed it; null only when they explicitly removed a saved guide. Independent of the stock fields below.
      ...(draft.sizeGuideRemoved ? { sizeGuide: null } : draft.sizeGuideDirty && draft.sizeGuide ? { sizeGuide: draft.sizeGuide } : {}),
      ...(stockPlan.send ? { variants: stockPlan.variants, ...(stockPlan.expectedStock ? { expectedStock: stockPlan.expectedStock } : {}) } : {}),
    });
    if (!parsed.success) { setFormErrors(parsed.error.issues.map(issue => `${issue.path.join('.') || 'form'}: ${issue.message}`)); return; }
    setFormErrors([]);
    saveMutation.mutate({ id: draft.id, body: parsed.data });
  };
  const confirm = useConfirm();
  const remove = () => {
    if (!selected) return;
    const target = selected;
    confirm({ title: 'Delete product?', message: <>Are you sure you want to delete “{target.name}”? This action cannot be undone.</>, confirmLabel: 'Delete product', onConfirm: () => removeMutation.mutateAsync(target.id) });
  };

  return <AdminDataState isLoading={productsQuery.isLoading || categoriesQuery.isLoading} error={productsQuery.error ?? categoriesQuery.error} retry={() => { void productsQuery.refetch(); void categoriesQuery.refetch(); }}>
    <div className="admin-tab-content"><div className="admin-page-heading"><div><span className="eyebrow">MERCHANDISE / CATALOGUE</span><h1>Products <span className="admin-count-chip">{products.length}</span></h1><p>Manage product details, imagery, pricing, availability and merchandising flags.</p></div><button className="admin-primary-btn" onClick={startNew}><Plus size={16} /> Add product</button></div>
      <div className="admin-products-layout">
        <section className="admin-card admin-product-list-card"><div className="admin-list-toolbar"><div className="admin-input-icon"><Search size={16} /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search catalogue" aria-label="Search catalogue" /></div><span>{filtered.length} products</span></div><div className="admin-merch-filters" role="group" aria-label="Filter by merchandising"><button type="button" className={merchFilters.length === 0 && !lowOnly ? 'active' : ''} aria-pressed={merchFilters.length === 0 && !lowOnly} onClick={() => { setMerchFilters([]); setLowOnly(false); }}>All products</button><button type="button" className={lowOnly ? 'active' : ''} aria-pressed={lowOnly} disabled={lowAt === undefined} onClick={() => setLowOnly(value => !value)}>Low stock{lowAt === undefined ? '' : ` (${products.filter(product => lowSizes(product).length > 0).length})`}</button>{MERCH_FILTERS.map(item => <button type="button" key={item.key} className={merchFilters.includes(item.key) ? 'active' : ''} aria-pressed={merchFilters.includes(item.key)} onClick={() => toggleMerch(item.key)}>{item.label}</button>)}</div><div className={`admin-product-list${filtered.length === 0 ? ' is-empty' : ''}`}>{filtered.length === 0 && <p className="admin-field-note admin-product-list-empty">No products match your search and filters.</p>}{filtered.map(product => <button key={product.id} className={`admin-product-list-row ${selectedId === product.id && !showForm ? 'active' : ''}`} onClick={() => { setShowForm(false); setFormErrors([]); setSelectedId(product.id); }}><SmartImage src={product.images[0]} alt={product.name} /><span><strong>{product.name}</strong><small>{product.category} · {product.color}{product.status === 'draft' ? ' · Draft' : ''}</small><em>{money(product.price)}</em>{lowSizes(product).length > 0 && <b className="admin-low-badge">Low: {lowSizes(product).map(variant => `${variant.size} ${variant.stock}`).join(' · ')}</b>}</span><span className={`stock-indicator ${lowSizes(product).length > 0 ? 'stock-low' : ''}`}>{totalStock(product)} in stock</span></button>)}</div></section>
        <section className="admin-card admin-product-editor" ref={editorRef}><div className="admin-card-heading"><div><span className="eyebrow">{showForm ? 'NEW PRODUCT' : 'PRODUCT EDITOR'}</span><h2>{showForm ? 'Create a piece' : selected?.name || 'Select a product'}</h2></div>{!showForm && selected && <button className="admin-danger-quiet" onClick={remove} disabled={removeMutation.isPending}>DELETE</button>}</div>
          {draft && (selected || showForm) ? <form key={formNonce} onSubmit={save} className="admin-edit-form">
            <label>Product name<input required maxLength={200} value={draft.name} onChange={e => patch('name', e.target.value)} placeholder="Product name" /></label>
            <div className="admin-form-two"><label>URL slug<input value={draft.slug} onChange={e => patch('slug', e.target.value)} placeholder="auto-generated from the name" /></label><label>Category<select value={draft.categoryId} onChange={e => patch('categoryId', e.target.value)}>{categories.map(cat => <option key={cat.id} value={cat.id}>{cat.name}</option>)}</select></label></div>
            <div className="admin-form-two">
              <label>Print
                <select
                  value={customPrintMode ? CUSTOM_PRINT_VALUE : draft.print}
                  onChange={e => {
                    const value = e.target.value;
                    if (value === CUSTOM_PRINT_VALUE) {
                      setCustomPrintMode(true);
                      setCustomPrintName('');
                      setCustomPrintError('');
                    } else {
                      setCustomPrintMode(false);
                      setCustomPrintName('');
                      setCustomPrintError('');
                      patch('print', value);
                    }
                  }}
                >
                  <option value="">None (not specified)</option>
                  {printOptions.map(option => <option key={option} value={option}>{option}</option>)}
                  {draft.print && !printOptions.some(option => option.toLowerCase() === draft.print.toLowerCase()) && !customPrintMode && (
                    <option value={draft.print}>{draft.print} (saved)</option>
                  )}
                  <option value={CUSTOM_PRINT_VALUE}>Add Custom Print Type</option>
                </select>
              </label>
              {customPrintMode && (
                <div>
                  <label>New custom print type
                    <input
                      maxLength={PRINT_MAX_LENGTH}
                      value={customPrintName}
                      onChange={e => { setCustomPrintName(e.target.value); setCustomPrintError(''); }}
                      placeholder="e.g. Vintage Wash, Varsity Crest"
                    />
                  </label>
                  <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
                    <button
                      type="button"
                      className="admin-primary-btn"
                      onClick={addCustomPrintType}
                      disabled={createPrintOptionMutation.isPending}
                    >
                      {createPrintOptionMutation.isPending ? 'Saving…' : 'Save print type'}
                    </button>
                    <button
                      type="button"
                      className="admin-danger-quiet"
                      onClick={() => { setCustomPrintMode(false); setCustomPrintName(''); setCustomPrintError(''); }}
                      disabled={createPrintOptionMutation.isPending}
                    >
                      Cancel
                    </button>
                  </div>
                  {customPrintError && <p className="admin-field-note" role="alert" style={{ color: '#b42318', marginTop: '6px' }}>{customPrintError}</p>}
                </div>
              )}
            </div>
            <div className="admin-form-three"><label>Price (₹)<NumberInput min="0" step="1" value={draft.price} onChange={e => patch('price', Number(e.target.value))} /></label><label>Compare-at (₹)<NumberInput min="0" step="1" value={draft.compareAt} onChange={e => patch('compareAt', Number(e.target.value))} /></label><label>Status<select value={draft.status} onChange={e => patch('status', e.target.value as Draft['status'])}><option value="active">Active (visible)</option><option value="draft">Draft (hidden)</option></select></label></div>
            <fieldset className="admin-feature-flags"><legend>Merchandising</legend>{[{ key: 'bestSeller', label: 'Best seller' }, { key: 'newArrival', label: 'New arrival' }, { key: 'luxe', label: 'Luxe collection' }].map(item => <label key={item.key}><input type="checkbox" checked={Boolean(draft[item.key as 'bestSeller'])} onChange={e => patch(item.key as 'bestSeller', e.target.checked)} />{item.label}</label>)}</fieldset>
            <fieldset className="admin-feature-flags admin-size-stock"><legend>Real stock by size (leave blank if the size is not offered)</legend>{SIZE_OPTIONS.map(size => <label key={size}>{size}<NumberInput min="0" step="1" value={draft.stock[size]} onChange={e => patch('stock', { ...draft.stock, [size]: e.target.value })} aria-label={`Stock for size ${size}`} /></label>)}</fieldset>
            <SizeGuideEditor guide={draft.sizeGuide} category={categories.find(category => category.id === draft.categoryId) ?? null} savedExists={Boolean(draft.id && selected?.sizeGuide)} removed={draft.sizeGuideRemoved}
              onEdit={next => setDraft(current => (current ? { ...current, sizeGuide: next, sizeGuideDirty: true, sizeGuideRemoved: false } : current))}
              onRemove={() => setDraft(current => (current ? { ...current, sizeGuide: null, sizeGuideDirty: false, sizeGuideRemoved: Boolean(current.id && selected?.sizeGuide) } : current))} />
            <fieldset className="admin-feature-flags"><legend>Returns & Exchanges</legend>
              <label className="admin-check"><input type="checkbox" checked={draft.returnable} onChange={e => patch('returnable', e.target.checked)} /> Returnable product</label>
              <label className="admin-check"><input type="checkbox" checked={draft.exchangeable} onChange={e => patch('exchangeable', e.target.checked)} /> Exchangeable product</label>
            </fieldset>
            <fieldset className="admin-feature-flags"><legend>Payment Methods</legend>
              <label className="admin-check"><input type="checkbox" checked={draft.codEnabled} onChange={e => patch('codEnabled', e.target.checked)} /> Cash on Delivery (COD)</label>
              <label className="admin-check"><input type="checkbox" checked={draft.onlinePaymentEnabled} onChange={e => patch('onlinePaymentEnabled', e.target.checked)} /> Online Payment</label>
            </fieldset>
            <fieldset className="admin-stock-message"><legend>Stock message</legend>
              <div className="admin-stock-modes">
                <label className="admin-check"><input type="checkbox" checked={draft.stockMessageMode === 'real'} onChange={e => setStockMode(e.target.checked ? 'real' : 'none')} /> Real Stock Message</label>
                <label className="admin-check"><input type="checkbox" checked={draft.stockMessageMode === 'custom'} onChange={e => setStockMode(e.target.checked ? 'custom' : 'none')} /> Custom Stock</label>
              </div>
              {draft.stockMessageReview && <p className="admin-review-note" role="note">{draft.stockMessageMode === 'custom' ? 'This message was saved before stock modes existed. Check that it makes no quantity or scarcity claim (for example "Only 1 left"); reword or clear it. The review is cleared when you change the message or the mode and save.' : 'An older stock message is still saved on this product. The review is cleared when you change the message or the mode and save.'}</p>}
              {draft.stockMessageMode === 'real' && <div className="admin-real-stock" role="group" aria-label="Real available stock by size"><span>Real available stock (read-only{selected && !showForm ? ', from saved inventory' : ', appears once the product is saved'})</span><ul>{(selected && !showForm ? selected.variants.map(variant => ({ size: variant.size, stock: variant.stock })) : SIZE_OPTIONS.filter(size => draft.stock[size] !== '').map(size => ({ size, stock: Number(draft.stock[size]) }))).map(row => <li key={row.size}>{row.size} — {row.stock > 0 ? row.stock : 'Out of stock'}</li>)}</ul></div>}
              {draft.stockMessageMode === 'real' && <label className="admin-stock-message-field">Message after the quantity (e.g. "left")<input maxLength={160} value={draft.stockMessage} onChange={e => patch('stockMessage', e.target.value)} placeholder="left" /></label>}
              {draft.stockMessageMode === 'custom' && <div className="admin-stock-fields"><label className="admin-stock-message-field">Custom display number (not real inventory)<NumberInput min="0" max="100000" step="1" inputMode="numeric" value={draft.stockMessageNumber} onChange={e => patch('stockMessageNumber', e.target.value)} placeholder="e.g. 3" /></label><label className="admin-stock-message-field">Message<input maxLength={160} value={draft.stockMessage} onChange={e => patch('stockMessage', e.target.value)} placeholder="e.g. left" /></label></div>}
              {draft.stockMessageMode === 'none' && <small>No extra stock message is shown. Real availability and sold-out sizes are always shown.</small>}
            </fieldset>
            <div className="admin-form-two"><label>Colour name<ComboInput value={draft.color} onChange={name => { const hex = colorToHex(name); setDraft(current => (current ? { ...current, color: name, colorHex: hex ?? current.colorHex } : current)); }} options={Object.keys(COLOR_SWATCHES)} placeholder="Pick or type a colour, or a #hex" /></label><label>Colour swatch<input type="color" value={draft.colorHex} onChange={e => patch('colorHex', e.target.value)} /></label></div>
            <ImageUploader label="Product images" images={draft.images} onChange={images => patch('images', images)} hint="The first image is the primary image shown on cards. JPEG, PNG, WebP or AVIF · up to 10 MB each (larger images up to 50 MB auto-optimized)." />
            <label>Badge (optional)<input maxLength={40} value={draft.badge} onChange={e => patch('badge', e.target.value)} placeholder="e.g. NEW DROP" /></label>
            <label>Description<textarea rows={4} maxLength={5000} value={draft.description} onChange={e => patch('description', e.target.value)} placeholder="Product description" /></label>
            <div className="admin-form-two"><label>Fit<ComboInput value={draft.fit} onChange={fit => patch('fit', fit)} options={FIT_OPTIONS} placeholder="Select or type a fit" /></label><label>Material<ComboInput value={draft.material} onChange={material => patch('material', material)} options={MATERIAL_OPTIONS} placeholder="Select or type a material" /></label></div>
            {formErrors.length > 0 && <div className="form-error-banner" role="alert">{formErrors.map(message => <p key={message}>{message}</p>)}</div>}
            <button className="admin-primary-btn admin-save-btn" type="submit" disabled={saveMutation.isPending}><Check size={16} /> {saveMutation.isPending ? 'Saving…' : 'Save product & publish'}</button>
            <p className="admin-field-note"><ShieldCheck size={13} /> Changes are validated and saved by the server; the storefront shows them after its cache refreshes.</p>
          </form> : <div className="admin-editor-empty"><Shirt size={27} /><h3>Choose a product to edit</h3><p>Select a product from the catalogue, or create a new one to start merchandising.</p><button className="admin-primary-btn" onClick={startNew}><Plus size={15} /> Create product</button></div>}
        </section>
      </div>
    </div>
  </AdminDataState>;
}
