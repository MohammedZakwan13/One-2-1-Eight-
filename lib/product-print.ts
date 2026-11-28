/**
 * Category-based product Print taxonomy and validation helpers.
 *
 * Uses the project's actual garment categories (matching `lib/size-guide.ts` slug/name normalization)
 * with category-appropriate printing methods, specialty finishes, and decoration methods.
 * Values are stored as plain text in `products.print` (nullable), and reusable custom options
 * are persisted per category group in `public.product_print_options`.
 */

export const PRINT_MAX_LENGTH = 60;
export const CUSTOM_PRINT_VALUE = '__custom__';

export const PRINTING_METHODS = [
  'Screen Printing',
  'DTG (Direct-to-Garment)',
  'DTF (Direct-to-Film)',
  'Dye Sublimation',
  'HTV (Heat Transfer Vinyl)',
  'Plastisol Heat Transfer',
  'Block Printing',
  'Rotary Screen Printing',
] as const;

export const SPECIALTY_PRINT_FINISHES = [
  'Puff Print (3D Raised)',
  'High-Density (HD) Print',
  'Water-Based Print',
  'Discharge Print',
  'Plastisol Print',
  'Foil Print (Metallic)',
  'Flock Print (Velvet Texture)',
  'Glitter / Shimmer Print',
  'Glow-in-the-Dark Print',
  'Reflective Print',
  'Crackle / Distressed Print',
  'Gel / Silicone Print',
  'Suede Print',
  'Pigment / Vintage Wash Print',
  'All-Over Print (AOP)',
] as const;

export const OTHER_DECORATION_METHODS = [
  'Embroidery',
  'Chenille Patch',
  'Appliqué',
  'Rhinestone / Hotfix',
  'Woven Patch / Label',
] as const;

export const ALL_STANDARD_PRINT_OPTIONS = [
  ...PRINTING_METHODS,
  ...SPECIALTY_PRINT_FINISHES,
  ...OTHER_DECORATION_METHODS,
] as const;

export const CATEGORY_PRINT_OPTIONS = {
  tshirt: [
    'Screen Printing',
    'DTG (Direct-to-Garment)',
    'DTF (Direct-to-Film)',
    'Dye Sublimation',
    'HTV (Heat Transfer Vinyl)',
    'Plastisol Heat Transfer',
    'Puff Print (3D Raised)',
    'High-Density (HD) Print',
    'Water-Based Print',
    'Discharge Print',
    'Plastisol Print',
    'Foil Print (Metallic)',
    'Flock Print (Velvet Texture)',
    'Glitter / Shimmer Print',
    'Glow-in-the-Dark Print',
    'Reflective Print',
    'Crackle / Distressed Print',
    'Gel / Silicone Print',
    'Suede Print',
    'Pigment / Vintage Wash Print',
    'All-Over Print (AOP)',
    'Embroidery',
    'Appliqué',
    'Rhinestone / Hotfix',
    'Woven Patch / Label',
  ],
  sweatshirt: [
    'Screen Printing',
    'DTG (Direct-to-Garment)',
    'DTF (Direct-to-Film)',
    'HTV (Heat Transfer Vinyl)',
    'Plastisol Heat Transfer',
    'Puff Print (3D Raised)',
    'High-Density (HD) Print',
    'Water-Based Print',
    'Discharge Print',
    'Plastisol Print',
    'Foil Print (Metallic)',
    'Flock Print (Velvet Texture)',
    'Glitter / Shimmer Print',
    'Glow-in-the-Dark Print',
    'Reflective Print',
    'Crackle / Distressed Print',
    'Gel / Silicone Print',
    'Suede Print',
    'Pigment / Vintage Wash Print',
    'All-Over Print (AOP)',
    'Embroidery',
    'Chenille Patch',
    'Appliqué',
    'Rhinestone / Hotfix',
    'Woven Patch / Label',
  ],
  hoodie: [
    'Screen Printing',
    'DTG (Direct-to-Garment)',
    'DTF (Direct-to-Film)',
    'HTV (Heat Transfer Vinyl)',
    'Plastisol Heat Transfer',
    'Puff Print (3D Raised)',
    'High-Density (HD) Print',
    'Water-Based Print',
    'Discharge Print',
    'Plastisol Print',
    'Foil Print (Metallic)',
    'Flock Print (Velvet Texture)',
    'Glitter / Shimmer Print',
    'Glow-in-the-Dark Print',
    'Reflective Print',
    'Crackle / Distressed Print',
    'Gel / Silicone Print',
    'Suede Print',
    'Pigment / Vintage Wash Print',
    'All-Over Print (AOP)',
    'Embroidery',
    'Chenille Patch',
    'Appliqué',
    'Rhinestone / Hotfix',
    'Woven Patch / Label',
  ],
  sweater: [
    'All-Over Print (AOP)',
    'Embroidery',
    'Chenille Patch',
    'Appliqué',
    'Woven Patch / Label',
  ],
  shirt: [
    'Screen Printing',
    'DTG (Direct-to-Garment)',
    'Dye Sublimation',
    'Block Printing',
    'Rotary Screen Printing',
    'Water-Based Print',
    'Discharge Print',
    'Pigment / Vintage Wash Print',
    'All-Over Print (AOP)',
    'Embroidery',
    'Woven Patch / Label',
  ],
  polo: [
    'Screen Printing',
    'DTF (Direct-to-Film)',
    'HTV (Heat Transfer Vinyl)',
    'Plastisol Heat Transfer',
    'High-Density (HD) Print',
    'Water-Based Print',
    'Gel / Silicone Print',
    'Suede Print',
    'All-Over Print (AOP)',
    'Embroidery',
    'Appliqué',
    'Woven Patch / Label',
  ],
  bottomwear: [
    'Screen Printing',
    'DTF (Direct-to-Film)',
    'HTV (Heat Transfer Vinyl)',
    'Plastisol Heat Transfer',
    'Puff Print (3D Raised)',
    'High-Density (HD) Print',
    'Plastisol Print',
    'Reflective Print',
    'Gel / Silicone Print',
    'Suede Print',
    'Pigment / Vintage Wash Print',
    'All-Over Print (AOP)',
    'Embroidery',
    'Chenille Patch',
    'Appliqué',
    'Woven Patch / Label',
  ],
  default: [
    'Screen Printing',
    'DTG (Direct-to-Garment)',
    'DTF (Direct-to-Film)',
    'HTV (Heat Transfer Vinyl)',
    'Puff Print (3D Raised)',
    'High-Density (HD) Print',
    'Water-Based Print',
    'Pigment / Vintage Wash Print',
    'All-Over Print (AOP)',
    'Embroidery',
    'Woven Patch / Label',
  ],
} as const;

export const PRINT_CATEGORY_GROUPS = [
  'tshirt',
  'sweatshirt',
  'hoodie',
  'sweater',
  'shirt',
  'polo',
  'bottomwear',
  'default',
] as const;

export type PrintCategoryGroup = (typeof PRINT_CATEGORY_GROUPS)[number];

const CATEGORY_ALIASES: Readonly<Record<string, PrintCategoryGroup>> = {
  't-shirt': 'tshirt',
  't-shirts': 'tshirt',
  tshirt: 'tshirt',
  tshirts: 'tshirt',
  tee: 'tshirt',
  tees: 'tshirt',
  'drop-shoulder': 'tshirt',
  'drop-shoulder-t-shirt': 'tshirt',
  'drop-shoulder-tee': 'tshirt',
  'regular-fit': 'tshirt',
  sweatshirt: 'sweatshirt',
  sweatshirts: 'sweatshirt',
  hoodie: 'hoodie',
  hoodies: 'hoodie',
  sweater: 'sweater',
  sweaters: 'sweater',
  knitwear: 'sweater',
  shirt: 'shirt',
  shirts: 'shirt',
  polo: 'polo',
  polos: 'polo',
  'polo-shirt': 'polo',
  'polo-t-shirt': 'polo',
  'track-pant': 'bottomwear',
  'track-pants': 'bottomwear',
  trackpant: 'bottomwear',
  trackpants: 'bottomwear',
  jogger: 'bottomwear',
  joggers: 'bottomwear',
  trouser: 'bottomwear',
  trousers: 'bottomwear',
  chinos: 'bottomwear',
  jean: 'bottomwear',
  jeans: 'bottomwear',
  short: 'bottomwear',
  shorts: 'bottomwear',
};

const normaliseSlug = (text: string) =>
  text
    .trim()
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

export function resolvePrintCategoryGroup(
  category: { slug?: string | null; name?: string | null } | null | undefined,
): PrintCategoryGroup {
  if (!category) return 'default';
  for (const text of [category.slug, category.name]) {
    const hit = text ? CATEGORY_ALIASES[normaliseSlug(text)] : undefined;
    if (hit) return hit;
  }
  return 'default';
}

/** Merges standard options for the category with any persisted custom options, deduplicating case-insensitively. */
export function printOptionsForCategory(
  category: { slug?: string | null; name?: string | null } | null | undefined,
  customOptions: readonly string[] = [],
): string[] {
  const base = CATEGORY_PRINT_OPTIONS[resolvePrintCategoryGroup(category)];
  const seen = new Set<string>(base.map(option => option.toLowerCase()));
  const merged: string[] = [...base];
  for (const raw of customOptions) {
    const normalized = normalizePrintValue(raw);
    if (!normalized) continue;
    const key = normalized.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(normalized);
  }
  return merged;
}

/** Normalizes a print value for persistence and display (collapses internal whitespace, trims, returns null if empty). */
export function normalizePrintValue(value: string | null | undefined): string | null {
  const cleaned = (value ?? '').trim().replace(/\s+/g, ' ');
  return cleaned.length > 0 ? cleaned : null;
}

/** Validates a custom print name against empty input, max length, and existing category options (case-insensitive). */
export function validateCustomPrint(rawValue: string, existingOptions: readonly string[]): string | null {
  const normalized = normalizePrintValue(rawValue);
  if (!normalized) {
    return 'Enter a custom print name, or choose None / an existing option.';
  }
  if (normalized.length > PRINT_MAX_LENGTH) {
    return `Print name must be ${PRINT_MAX_LENGTH} characters or fewer.`;
  }
  const lower = normalized.toLowerCase();
  const duplicate = existingOptions.find(option => option.toLowerCase() === lower);
  if (duplicate) {
    return `"${duplicate}" is already in the list for this category. Select it from the dropdown instead.`;
  }
  return null;
}
