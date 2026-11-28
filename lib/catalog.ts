import type { AdminProduct, Category, Product, Variant } from '@/lib/api/schemas';
import { effectiveStockMode, type StockMessageMode } from '@/lib/inventory';
import type { SizeGuide } from '@/lib/size-guide';

/** Category tiles/menus show exactly the categories the CMS marks active – no hard-coded exclusions. */
export const isStorefrontCategory = (category: Category) => category.active;

/** Sizes offered for filtering. The product's own variants decide which sizes can actually be bought. */
export const imageSizes = ['S', 'M', 'L', 'XL', 'XXL'];

export const productSizes = (product: Product) => product.variants.map(variant => variant.size);
export const isSoldOut = (product: Product) => product.variants.every(variant => variant.availability.status === 'out_of_stock');
export const variantForSize = (product: Product, size: string): Variant | undefined => product.variants.find(variant => variant.size === size);
export const hasCompareAt = (product: Product) => product.compareAt > product.price;
export const discountPercent = (product: Product) => (hasCompareAt(product) ? Math.round((1 - product.price / product.compareAt) * 100) : 0);
/** What the customer saves, in rupees: the same "is there a discount" rule as discountPercent, so the two can never disagree. 0 when there is no discount. */
export const savingsAmount = (product: Product) => (hasCompareAt(product) ? product.compareAt - product.price : 0);

/** Narrow type guard for collections handled by the API (vs. category slugs). */
export const COLLECTION_SLUGS = ['best-sellers', 'new-arrivals', 'one-2-1-eight-luxe', 'layering-edit'] as const;

export const SIZE_OPTIONS = ['S', 'M', 'L', 'XL', 'XXL'] as const;

export type AdminProductDraft = {
  id?: string; name: string; slug: string; categoryId: string; price: number; compareAt: number; color: string; colorHex: string; badge: string;
  images: string[]; stockMessage: string; stockMessageMode: StockMessageMode; stockMessageNumber: string; stockMessageReview: boolean; returnable: boolean; exchangeable: boolean; codEnabled: boolean; onlinePaymentEnabled: boolean;
  fit: string; material: string; print: string; description: string; bestSeller: boolean; newArrival: boolean; luxe: boolean;
  status: 'active' | 'draft'; stock: Record<string, string>;
  /** Size guide editor state. Customer-facing measurements only; independent of `stock` and the variants. Sent to the server only when `sizeGuideDirty` / `sizeGuideRemoved`. */
  sizeGuide: SizeGuide | null; sizeGuideDirty: boolean; sizeGuideRemoved: boolean;
};

export const adminProductToDraft = (product: AdminProduct): AdminProductDraft => ({
  id: product.id, name: product.name, slug: product.slug, categoryId: product.categoryId, price: product.price, compareAt: product.compareAt, color: product.color,
  colorHex: product.colorHex, badge: product.badge ?? '', images: product.images, stockMessage: product.stockMessage ?? '',
  stockMessageMode: effectiveStockMode(product), stockMessageNumber: product.stockMessageNumber == null ? '' : String(product.stockMessageNumber), stockMessageReview: product.stockMessageReview === true,
  returnable: product.returnable === false ? false : true,
  exchangeable: product.exchangeable === false ? false : true,
  codEnabled: product.codEnabled === false ? false : true,
  onlinePaymentEnabled: product.onlinePaymentEnabled === false ? false : true,
  fit: product.fit, material: product.material, print: product.print ?? '', description: product.description,
  bestSeller: product.bestSeller, newArrival: product.newArrival, luxe: product.luxe, status: product.status,
  stock: Object.fromEntries(SIZE_OPTIONS.map(size => [size, String(product.variants.find(variant => variant.size === size)?.stock ?? '')])),
  sizeGuide: product.sizeGuide ?? null, sizeGuideDirty: false, sizeGuideRemoved: false,
});
