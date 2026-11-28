import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import {
  adminProductInputSchema,
  createCustomPrintOptionSchema,
  customPrintOptionListSchema,
  productSchema,
} from '@/lib/api/schemas';
import { adminProductToDraft } from '@/lib/catalog';
import { blankProductDraft } from '@/lib/product-editor';
import { productPayload } from '@/lib/backend/product-payload';
import {
  ALL_STANDARD_PRINT_OPTIONS,
  CATEGORY_PRINT_OPTIONS,
  CUSTOM_PRINT_VALUE,
  OTHER_DECORATION_METHODS,
  PRINTING_METHODS,
  PRINT_MAX_LENGTH,
  SPECIALTY_PRINT_FINISHES,
  normalizePrintValue,
  printOptionsForCategory,
  resolvePrintCategoryGroup,
  validateCustomPrint,
} from '@/lib/product-print';

const read = (path: string) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');

describe('standard print options and category-based filtering', () => {
  it('includes all 28 supplied standard print options across the taxonomy', () => {
    expect(PRINTING_METHODS).toHaveLength(8);
    expect(SPECIALTY_PRINT_FINISHES).toHaveLength(15);
    expect(OTHER_DECORATION_METHODS).toHaveLength(5);
    expect(ALL_STANDARD_PRINT_OPTIONS).toHaveLength(28);

    const mapped = new Set(Object.values(CATEGORY_PRINT_OPTIONS).flat());
    for (const option of ALL_STANDARD_PRINT_OPTIONS) {
      expect(mapped.has(option)).toBe(true);
    }
  });

  it('maps real project categories to appropriate print groups', () => {
    expect(resolvePrintCategoryGroup({ slug: 'sweatshirt', name: 'Sweatshirt' })).toBe('sweatshirt');
    expect(resolvePrintCategoryGroup({ slug: 't-shirt', name: 'T-Shirt' })).toBe('tshirt');
    expect(resolvePrintCategoryGroup({ slug: 'drop-shoulder', name: 'Drop Shoulder' })).toBe('tshirt');
    expect(resolvePrintCategoryGroup({ slug: 'regular-fit', name: 'Regular Fit' })).toBe('tshirt');
    expect(resolvePrintCategoryGroup({ slug: 'hoodie', name: 'Hoodie' })).toBe('hoodie');
    expect(resolvePrintCategoryGroup({ slug: 'polo', name: 'Polo' })).toBe('polo');
    expect(resolvePrintCategoryGroup({ slug: 'shirt', name: 'Shirt' })).toBe('shirt');
    expect(resolvePrintCategoryGroup({ slug: 'sweater', name: 'Sweater' })).toBe('sweater');
    expect(resolvePrintCategoryGroup({ slug: 'track-pant', name: 'Track Pant' })).toBe('bottomwear');
    expect(resolvePrintCategoryGroup({ slug: 'joggers', name: 'Joggers' })).toBe('bottomwear');
    expect(resolvePrintCategoryGroup({ slug: 'unknown-cat', name: 'Unknown' })).toBe('default');
  });

  it('returns distinct, garment-appropriate print options per category (not every option on every category)', () => {
    const tshirt = printOptionsForCategory({ slug: 't-shirt' });
    const hoodie = printOptionsForCategory({ slug: 'hoodie' });
    const shirt = printOptionsForCategory({ slug: 'shirt' });
    const sweater = printOptionsForCategory({ slug: 'sweater' });
    const polo = printOptionsForCategory({ slug: 'polo' });
    const bottomwear = printOptionsForCategory({ slug: 'joggers' });

    expect(tshirt).toContain('Puff Print (3D Raised)');
    expect(tshirt).toContain('DTG (Direct-to-Garment)');
    expect(tshirt).not.toContain('Block Printing');
    expect(tshirt).not.toContain('Chenille Patch');

    expect(hoodie).toContain('Chenille Patch');
    expect(hoodie).toContain('Puff Print (3D Raised)');
    expect(hoodie).not.toContain('Rotary Screen Printing');

    expect(shirt).toContain('Block Printing');
    expect(shirt).toContain('Rotary Screen Printing');
    expect(shirt).not.toContain('Puff Print (3D Raised)');

    expect(sweater).toContain('Embroidery');
    expect(sweater).toContain('Chenille Patch');
    expect(sweater).not.toContain('Plastisol Print');

    expect(polo).toContain('Embroidery');
    expect(polo).toContain('Woven Patch / Label');
    expect(polo).not.toContain('Glow-in-the-Dark Print');

    expect(bottomwear).toContain('Reflective Print');
    expect(bottomwear).not.toContain('Dye Sublimation');
  });

  it('merges persisted custom options per category and deduplicates case-insensitively', () => {
    const merged = printOptionsForCategory(
      { slug: 't-shirt' },
      ['  Varsity   Crest ', 'screen printing', 'Varsity Crest', 'Acid Wash'],
    );
    expect(merged).toContain('Varsity Crest');
    expect(merged).toContain('Acid Wash');
    expect(merged.filter(opt => opt.toLowerCase() === 'screen printing')).toHaveLength(1);
    expect(merged.filter(opt => opt.toLowerCase() === 'varsity crest')).toHaveLength(1);
  });
});

describe('custom print normalization and validation', () => {
  const options = printOptionsForCategory({ slug: 'sweatshirt' });

  it('trims leading/trailing whitespace and collapses internal spaces', () => {
    expect(normalizePrintValue('  Vintage   Crest  ')).toBe('Vintage Crest');
    expect(normalizePrintValue('   ')).toBeNull();
    expect(normalizePrintValue(null)).toBeNull();
  });

  it('rejects empty custom values, over-length values, and case-insensitive duplicates', () => {
    expect(validateCustomPrint('', options)).toMatch(/Enter a custom print name/);
    expect(validateCustomPrint('   ', options)).toMatch(/Enter a custom print name/);
    expect(validateCustomPrint('x'.repeat(PRINT_MAX_LENGTH + 1), options)).toMatch(/60 characters or fewer/);
    expect(validateCustomPrint('  puff print (3d raised)  ', options)).toMatch(/already in the list/);
    expect(validateCustomPrint('Varsity Crest', options)).toBeNull();
  });

  it('validates custom print option API schemas', () => {
    expect(createCustomPrintOptionSchema.parse({ categoryGroup: 'tshirt', name: '  Varsity Crest  ' })).toEqual({
      categoryGroup: 'tshirt',
      name: 'Varsity Crest',
    });
    expect(() => createCustomPrintOptionSchema.parse({ categoryGroup: 'tshirt', name: '   ' })).toThrow();

    const list = customPrintOptionListSchema.parse({
      items: [{ id: 'opt-1', categoryGroup: 'tshirt', name: 'Varsity Crest', createdAt: '2026-11-28T00:00:00Z' }],
      available: true,
    });
    expect(list.items[0]?.name).toBe('Varsity Crest');
  });
});

describe('print schema, payload, and draft round-trip', () => {
  const baseInput = {
    name: 'Heavyweight Tee',
    slug: 'heavyweight-tee',
    categoryId: 'cat-1',
    price: 999,
    compareAt: 1299,
    color: 'Black',
    colorHex: '#242424',
    badge: null,
    images: ['/images/a.webp'],
    fit: 'Regular fit',
    material: '100% Cotton',
    description: 'Soft cotton tee.',
    bestSeller: false,
    newArrival: true,
    luxe: false,
    status: 'active' as const,
    variants: [{ size: 'M', stock: 5 }],
  };

  it('accepts standard, custom, and null print values in adminProductInputSchema and productPayload', () => {
    vi.stubEnv('SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-service-role-key');
    vi.stubEnv('SUPABASE_ANON_KEY', 'test-anon-key');

    const standard = adminProductInputSchema.parse({ ...baseInput, print: 'Puff Print (3D Raised)' });
    expect(standard.print).toBe('Puff Print (3D Raised)');
    expect(productPayload(standard).print).toBe('Puff Print (3D Raised)');

    const custom = adminProductInputSchema.parse({ ...baseInput, print: '  Varsity   Crest  ' });
    expect(productPayload(custom).print).toBe('Varsity Crest');

    const empty = adminProductInputSchema.parse({ ...baseInput, print: null });
    expect(productPayload(empty).print).toBeNull();
    vi.unstubAllEnvs();
  });

  it('hydrates and resets print in AdminProductDraft for editing and reusing custom options', () => {
    const blank = blankProductDraft('cat-1');
    expect(blank.print).toBe('');

    const parsedProduct = productSchema.parse({
      id: 'p1',
      slug: 'heavyweight-tee',
      name: 'Heavyweight Tee',
      category: 'T-Shirt',
      categorySlug: 't-shirt',
      price: 999,
      compareAt: 1299,
      color: 'Black',
      colorHex: '#242424',
      rating: 0,
      reviewCount: 0,
      badge: null,
      images: ['/images/a.webp'],
      fit: 'Regular fit',
      material: '100% Cotton',
      print: 'Varsity Crest',
      description: 'Soft cotton tee.',
      bestSeller: false,
      newArrival: true,
      luxe: false,
      variants: [{ id: 'v1', sku: 'TEE-M', size: 'M', availability: { status: 'in_stock' } }],
      updatedAt: '2026-11-27T00:00:00Z',
    });
    expect(parsedProduct.print).toBe('Varsity Crest');

    const draft = adminProductToDraft({
      ...parsedProduct,
      categoryId: 'cat-1',
      status: 'active',
      variants: [{ id: 'v1', sku: 'TEE-M', size: 'M', stock: 5, availability: { status: 'in_stock' } }],
    });
    expect(draft.print).toBe('Varsity Crest');
  });
});

describe('admin, backend persistence, and storefront print contracts', () => {
  it('admin form loads persisted print options, supports Add Custom Print Type, and preserves saved prints on category change', () => {
    const admin = read('components/admin/products.tsx');
    expect(admin).toContain("queryKey: ['admin', 'print-options']");
    expect(admin).toContain('api.admin.printOptions.list()');
    expect(admin).toContain('api.admin.printOptions.create(input)');
    expect(admin).toContain('printOptionsForCategory(selectedCategory, customPrintOptions)');
    expect(admin).toContain('Add Custom Print Type');
    expect(admin).toContain('CUSTOM_PRINT_VALUE');
    expect(CUSTOM_PRINT_VALUE).toBe('__custom__');
    expect(admin).toContain('validateCustomPrint(customPrintName, printOptions)');
    expect(admin).toContain('{draft.print} (saved)');
    expect(admin).toContain("setDraft(current => (current ? { ...current, print: created.name } : current))");
  });

  it('backend routes expose persistent custom print-options endpoints with migration 0016 and duplicate guards', () => {
    const routes = read('lib/backend/routes/admin.ts');
    expect(routes).toContain("route('GET', '/admin/print-options'");
    expect(routes).toContain("route('POST', '/admin/print-options'");
    expect(routes).toContain('0016_custom_print_options.sql');
    expect(routes).toContain('duplicate_print_option');
  });

  it('storefront product detail page renders COLOUR (swatch + name) and PRINT in one row, and hides PRINT when empty', () => {
    const page = read('components/storefront/pages/product-detail-page.tsx');
    const rowIdx = page.indexOf('className="detail-attributes-row"');
    const colourIdx = page.indexOf('className="detail-colour-block"');
    const swatchIdx = page.indexOf('className="detail-colour-swatch"');
    const colourNameIdx = page.indexOf('<strong>{colourLabel(product.color)}</strong>');
    const printIdx = page.indexOf('className="detail-print-block"');
    const sizeIdx = page.indexOf('className="detail-size-block"');

    expect(rowIdx).toBeGreaterThan(-1);
    expect(colourIdx).toBeGreaterThan(rowIdx);
    expect(colourNameIdx).toBeGreaterThan(swatchIdx);
    expect(printIdx).toBeGreaterThan(colourIdx);
    expect(sizeIdx).toBeGreaterThan(printIdx);
    expect(page).toContain('{product.print && <div className="detail-print-block"><div className="detail-section-label"><span>PRINT</span></div><div className="detail-print-value"><strong>{product.print}</strong></div></div>}');
  });
});
