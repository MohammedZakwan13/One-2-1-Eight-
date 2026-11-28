'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import { effectiveStockMode, stockLine } from '@/lib/inventory';
import { useRouter } from 'next/navigation';
import { createPortal } from 'react-dom';
import { ArrowDownRight, ArrowRight, ArrowUpRight, Check, CheckCircle2, ChevronLeft, ChevronRight, Heart, MapPin, Minus, Plus, ShieldCheck, Sparkles, Star, X } from 'lucide-react';
import { SmartImage } from '@/components/ui/smart-image';
import { RouteLink } from '@/components/ui/route-link';
import { SectionHeading } from '@/components/ui/section-heading';
import { ProductGrid } from '@/components/storefront/product-grid';
import { Footer } from '@/components/storefront/footer';
import { formatProductPaymentNote, formatProductPolicyBadge, formatProductReturnExchangePolicy, formatStoreShippingPolicy, money, slugify } from '@/lib/format';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useUi } from '@/components/providers/app-providers';
import { useStorefrontData } from '@/components/providers/storefront-data';
import { useWishlistToggle } from '@/lib/hooks/use-wishlist-toggle';
import { ProductShare } from '@/components/storefront/product-share';
import { ImageZoomViewer } from '@/components/storefront/image-zoom-viewer';
import { productSharePayload } from '@/lib/product-share';
import { useCart } from '@/lib/hooks/use-cart';
import { useCustomer } from '@/lib/hooks/use-customer';
import { loginUrl } from '@/lib/return-to';
import { api } from '@/lib/api/client';
import { errorMessage, isUnauthorized } from '@/lib/api/errors';
import type { Product, ReviewList } from '@/lib/api/schemas';
import { discountPercent, savingsAmount, variantForSize } from '@/lib/catalog';
import { formatGalleryCounter } from '@/lib/gallery-nav';
import { galleryFit } from '@/lib/gallery-fit';
import { colourLabel } from '@/lib/colour-name';
import { useProductGallery } from '@/lib/hooks/use-product-gallery';
import { isUsableGuide } from '@/lib/size-guide';
import { SizeGuideTable } from '@/components/ui/size-guide-table';

const EMPTY_REVIEWS: ReviewList = { summary: { average: 0, count: 0, distribution: { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 } }, items: [] };

export function ProductDetailPage({ product, related, initialReviews, canonicalUrl }: { product: Product; related: Product[]; initialReviews: ReviewList | null; /** The product's canonical URL from the server (configured site origin + slug); the share button shares exactly this. */ canonicalUrl?: string }) {
  const { settings } = useStorefrontData();
  const { transition: onTransition, notify } = useUi();
  const { wishlist, onToggleWishlist } = useWishlistToggle();
  const router = useRouter();
  const { addItem } = useCart();
  // The main image frame has ONE fixed shape for every picture of the product (see the gallery CSS), so nothing about it depends on the loaded picture.
  const [zoomOpen, setZoomOpen] = useState(false);
  // Each picture's own proportions, learned as it loads. The FRAME never changes; only how a picture sits in it does (lib/gallery-fit.ts): a picture close to
  // 2:3 fills the frame, a far-off one (landscape) stays whole. Returning the same object when nothing changed keeps this from re-rendering in a loop.
  const [ratios, setRatios] = useState<Record<string, number>>({});
  const noteRatio = (src: string, width: number, height: number) => setRatios(current => (current[src] || !(width > 0 && height > 0) ? current : { ...current, [src]: width / height }));
  const fitClass = (src: string) => `gallery-fit-${galleryFit(ratios[src])}`;
  const { customer, isLoading: customerLoading } = useCustomer();
  // Everything the share menu sends comes from this product's own data; the URL is the canonical production URL built on the server (or by the same rule here).
  const sharePayload = productSharePayload({ siteUrl: canonicalUrl ? new URL(canonicalUrl).origin : undefined, slug: product.slug, name: product.name, price: product.price, description: product.description, image: product.images[0], brandName: settings.brandName });
  const queryClient = useQueryClient();
  const reviewsQuery = useQuery({ queryKey: ['reviews', product.slug], queryFn: ({ signal }) => api.reviews.list(product.slug, signal), initialData: initialReviews ?? EMPTY_REVIEWS, initialDataUpdatedAt: initialReviews ? Date.now() : 0, staleTime: 30_000 });
  const summary = reviewsQuery.data.summary;
  const [selectedSize, setSelectedSize] = useState('');
  const [sizeGuide, setSizeGuide] = useState(false);
  const [deliveryPin, setDeliveryPin] = useState('');
  const [deliveryMessage, setDeliveryMessage] = useState('');
  const [activeAccordion, setActiveAccordion] = useState('description');
  const [reviewSort, setReviewSort] = useState('recent');
  const [reviewName, setReviewName] = useState('');
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewText, setReviewText] = useState('');
  const [reviewNotice, setReviewNotice] = useState('');
  const [needsLogin, setNeedsLogin] = useState(false);
  const [submittingReview, setSubmittingReview] = useState(false);
  const reviewCards = reviewsQuery.data.items.map(review => ({
    id: review.id, name: review.author, rating: review.rating, date: review.createdAt, title: review.title, text: review.body, verified: review.verifiedPurchase,
  })).sort((a, b) => reviewSort === 'high' ? b.rating - a.rating : reviewSort === 'low' ? a.rating - b.rating : Date.parse(b.date) - Date.parse(a.date));
  const displayedReviewCount = summary.count;
  const averageRating = summary.average.toFixed(1);
  const submitReview = async (event: FormEvent) => {
    event.preventDefault();
    if (submittingReview) return;
    if (!reviewName.trim() || !reviewTitle.trim() || !reviewText.trim()) {
      setReviewNotice('Please complete your name, review title and review.');
      return;
    }
    setSubmittingReview(true); setNeedsLogin(false);
    try {
      const result = await api.reviews.create(product.slug, { rating: reviewRating, title: reviewTitle, body: reviewText, authorName: reviewName });
      setReviewName(''); setReviewRating(5); setReviewTitle(''); setReviewText('');
      setReviewNotice(result.message || (result.status === 'published' ? 'Thank you — your review is now live.' : 'Thank you — your review will appear once our team has checked it.'));
      notify('Review submitted successfully.');
      await queryClient.invalidateQueries({ queryKey: ['reviews', product.slug] });
    } catch (error) {
      if (isUnauthorized(error)) { setNeedsLogin(true); setReviewNotice('Please sign in to leave a review.'); }
      else setReviewNotice(errorMessage(error));
    } finally {
      setSubmittingReview(false);
    }
  };
  useEffect(() => {
    if (!sizeGuide) return;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setSizeGuide(false); };
    window.addEventListener('keydown', closeOnEscape);
    return () => { document.body.style.overflow = oldOverflow; window.removeEventListener('keydown', closeOnEscape); };
  }, [sizeGuide]);
  const discount = discountPercent(product);
  const savings = savingsAmount(product);
  // Phones: while the in-page price row is on screen the bar shows only a compact price; once it scrolls away the bar shows the full summary. One observer flips
  // a data attribute on the bar directly (CSS does the rest), so scrolling causes no React re-render and no scroll listener.
  const barRef = useRef<HTMLDivElement>(null);
  const priceRowRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const bar = barRef.current; const row = priceRowRef.current;
    if (!bar || !row || typeof IntersectionObserver === 'undefined') return;
    const phone = window.matchMedia('(max-width: 760px)');
    let observer: IntersectionObserver | null = null;
    let footerObserver: IntersectionObserver | null = null;
    const connect = () => {
      observer?.disconnect(); observer = null;
      footerObserver?.disconnect(); footerObserver = null;
      if (!phone.matches) { delete bar.dataset.price; delete bar.dataset.footer; return; }
      // "Visible" means inside the part of the screen between the fixed header (if any) and the top of the purchase bar.
      const header = document.querySelector('header');
      const fixedHeader = header && ['fixed', 'sticky'].includes(getComputedStyle(header).position);
      const top = fixedHeader ? Math.round(header.getBoundingClientRect().height) : 0; // its own height: where it sits once the page has scrolled
      // The bar's size and CSS offset, not its measured position: the page-enter animation can still be moving it when this first runs.
      const bottom = Math.round(parseFloat(getComputedStyle(bar).bottom) + bar.offsetHeight);
      observer = new IntersectionObserver(([entry]) => { bar.dataset.price = entry.isIntersecting ? 'compact' : 'full'; }, { rootMargin: `-${top}px 0px -${bottom}px 0px`, threshold: 0 });
      observer.observe(row);
      // The bar steps aside once the footer reaches the top of the bar, so footer content is never covered; the global bottom nav is untouched.
      const footer = document.querySelector('.site-footer');
      if (footer) {
        footerObserver = new IntersectionObserver(([entry]) => { bar.dataset.footer = entry.isIntersecting ? 'hide' : 'show'; }, { rootMargin: `0px 0px -${bottom}px 0px`, threshold: 0 });
        footerObserver.observe(footer);
      }
    };
    connect();
    window.addEventListener('resize', connect); // the visible area changes with the browser toolbar and with rotation
    phone.addEventListener('change', connect);
    return () => { observer?.disconnect(); footerObserver?.disconnect(); window.removeEventListener('resize', connect); phone.removeEventListener('change', connect); };
  }, [product.slug]);
  // The phone bar shows the discount only when there really is one (same source as the price section above; a 0% rounding is not worth advertising).
  const showSavings = discount > 0 && savings > 0;
  const isPurchasable = (product.codEnabled !== false) || (product.onlinePaymentEnabled !== false);
  const policyBadge = formatProductPolicyBadge(product);
  const paymentNote = formatProductPaymentNote(product);
  const returnExchangePolicyContent = formatProductReturnExchangePolicy(product, settings);
  const shippingPolicyContent = formatStoreShippingPolicy(settings);

  const add = (goToCheckout = false) => {
    if (!isPurchasable) {
      notify('This product is currently not available for purchase.');
      return;
    }
    if (!selectedSize) {
      notify('Choose your size to continue.');
      document.getElementById('size-picker')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    const variant = variantForSize(product, selectedSize);
    if (!variant || variant.availability.status === 'out_of_stock') { notify('That size is sold out.'); return; }
    addItem.mutate({ variantId: variant.id }, {
      onSuccess: () => {
        if (goToCheckout) { onTransition(); router.push('/checkout'); return; }
        notify(`${product.name} · ${selectedSize} added to your bag.`);
      },
      onError: error => notify(errorMessage(error)),
    });
  };
  const checkDelivery = async (event: FormEvent) => {
    event.preventDefault();
    if (!/^[1-9]\d{5}$/.test(deliveryPin)) { setDeliveryMessage('Enter a valid 6-digit pincode to check delivery.'); return; }
    setDeliveryMessage('Checking…');
    try {
      const result = await api.catalog.serviceability(deliveryPin);
      setDeliveryMessage(result.serviceable
        ? `Good news — delivery available to ${deliveryPin}.${result.estimatedDays ? ` Estimated ${result.estimatedDays.min}–${result.estimatedDays.max} business days.` : ''}${result.codAvailable ? '' : ' Cash on delivery is not available here.'}`
        : result.message || `Sorry, we can't deliver to ${deliveryPin} yet.`);
    } catch (error) {
      setDeliveryMessage(errorMessage(error));
    }
  };
  const galleryImages = (product.images || []).filter(Boolean);
  const hasMultipleImages = galleryImages.length > 1;
  // ONE source of truth for the selected image: the thumbnails, the arrows, a swipe, the arrow keys, the dots and the counter all use it.
  // It belongs to this product, so opening another product starts again at the first image.
  const gallery = useProductGallery(product.id, galleryImages.length);
  const activeImage = gallery.index;
  const counter = formatGalleryCounter(activeImage, galleryImages.length);
  const currentImage = galleryImages[activeImage] || '';
  // Sharing is for signed-in customers. A guest is sent to the existing sign-in page and comes straight back to this product afterwards (lib/return-to.ts
  // only accepts a same-site path); nothing is shared and no share dialog opens for a guest.
  const beforeShare = () => {
    if (customer) return true;
    if (customerLoading) { notify('Checking your sign-in… try again in a moment.'); return false; }
    notify('Please sign in to share this product.');
    onTransition();
    router.push(loginUrl(`/products/${product.slug}`));
    return false;
  };
  return <><main className="product-page">
    <div className="breadcrumbs product-breadcrumbs"><RouteLink href="/" onClick={onTransition}>Home</RouteLink><span>/</span><RouteLink href={`/collections/${slugify(product.category)}`} onClick={onTransition}>{product.category}</RouteLink><span>/</span><span>{product.name}</span></div>
    <div className="product-layout">
      <section className={`product-gallery ${hasMultipleImages ? 'has-thumbnails' : 'single-image'}`} aria-label="Product images" {...gallery.sectionProps}>
        <div className="gallery-main" {...gallery.mainProps}>
          <button type="button" className="gallery-zoom-trigger" onClick={() => { if (!gallery.justSwiped()) setZoomOpen(true); }} aria-label={`Open full-screen view of ${product.name}, image ${activeImage + 1} of ${galleryImages.length || 1}`} aria-haspopup="dialog" disabled={!currentImage}>
            <SmartImage src={currentImage} alt={`${product.name} view ${activeImage + 1}`} eager className={fitClass(currentImage)} onNaturalSize={(width, height) => noteRatio(currentImage, width, height)} />
          </button>
          {hasMultipleImages && <span className="gallery-image-number" aria-live="polite">{counter.current} <i>/</i> {counter.total}</span>}
          <div className="gallery-actions">
            <button className={`gallery-wishlist ${wishlist.includes(product.id) ? 'is-saved' : ''}`} onClick={() => onToggleWishlist(product.id)} aria-label="Save product" aria-pressed={wishlist.includes(product.id)}><Heart size={22} fill={wishlist.includes(product.id) ? 'currentColor' : 'none'} /></button>
          </div>
          {hasMultipleImages && <button type="button" className="gallery-arrow gallery-arrow-prev" onClick={() => gallery.go(-1)} aria-label="Previous product image"><ChevronLeft size={18} aria-hidden="true" /></button>}
          {hasMultipleImages && <button type="button" className="gallery-arrow gallery-arrow-next" onClick={() => gallery.go(1)} aria-label="Next product image"><ChevronRight size={18} aria-hidden="true" /></button>}
        </div>
        {hasMultipleImages && (
          <div className="gallery-thumbnails">
            {galleryImages.map((image, index) => <button key={`${image}-${index}`} className={activeImage === index ? 'active' : ''} onClick={() => gallery.select(index)} aria-label={`View product image ${index + 1}`} aria-current={activeImage === index ? 'true' : undefined}><SmartImage src={image} alt={`${product.name}, view ${index + 1}`} className={fitClass(image)} onNaturalSize={(width, height) => noteRatio(image, width, height)} /><span>{['FRONT', 'BACK', 'DETAIL', 'FIT'][index] || `VIEW ${index + 1}`}</span></button>)}
          </div>
        )}
        {hasMultipleImages && (
          <div className="gallery-mobile-dots">
            {galleryImages.map((_, idx) => <button key={idx} className={activeImage === idx ? 'active' : ''} aria-label={`View image ${idx + 1}`} aria-current={activeImage === idx ? 'true' : undefined} onClick={() => gallery.select(idx)} />)}
          </div>
        )}
      </section>
      <section className="product-detail-panel"><div className="detail-label-row"><span className="eyebrow">{product.luxe ? 'ONE 2 1 EIGHT LUXE' : product.newArrival ? 'NEW SEASON / 1218' : 'THE 1218 ESSENTIALS'}</span><div className="detail-label-actions">{product.badge && <span className="detail-badge">{product.badge}</span>}<ProductShare payload={sharePayload} beforeShare={beforeShare} /></div></div><h1>{product.name}</h1><div className="detail-rating-row"><span className="star-rating"><Star size={14} fill="currentColor" /> {averageRating}</span><span>{displayedReviewCount} reviews</span><button onClick={() => document.getElementById('product-reviews')?.scrollIntoView({ behavior: 'smooth' })}>READ REVIEWS <ArrowDownRight size={13} /></button></div><div className="detail-price-row" ref={priceRowRef}><strong>{money(product.price)}</strong>{product.compareAt > product.price && <><del>{money(product.compareAt)}</del><span className="detail-discount">SAVE {discount}%</span></>}</div><p className="tax-note">Inclusive of all taxes</p>{settings.productOfferCode && <div className="detail-offer-strip"><span>{settings.productOfferCode}</span><p>{settings.productOfferText}</p><button onClick={() => { const code = settings.productOfferCode ?? ''; navigator.clipboard?.writeText(code).then(() => notify(`${code} copied. Use it in your bag.`), () => notify(`Use code ${code} in your bag.`)); }}>COPY</button></div>}
        <div className="detail-attributes-row">
          <div className="detail-colour-block"><div className="detail-section-label"><span>COLOUR</span></div><div className="detail-colour-swatch"><button className="active" style={{ background: product.colorHex }} aria-label={colourLabel(product.color)} /><strong>{colourLabel(product.color)}</strong></div></div>
          {product.print && <div className="detail-print-block"><div className="detail-section-label"><span>PRINT</span></div><div className="detail-print-value"><strong>{product.print}</strong></div></div>}
        </div>
        <div className="detail-size-block" id="size-picker"><div className="detail-section-label"><span>SELECT SIZE</span><button type="button" className="size-guide-link" onClick={() => setSizeGuide(true)}>SIZE GUIDE <ArrowUpRight size={14} /></button></div><div className="size-options" role="group" aria-label="Choose a size">{product.variants.map(variant => { const soldOut = variant.availability.status === 'out_of_stock'; return <button key={variant.id} type="button" disabled={soldOut} aria-pressed={selectedSize === variant.size} aria-label={soldOut ? `Size ${variant.size}, sold out` : `Size ${variant.size}`} className={`${selectedSize === variant.size ? 'selected' : ''} ${variant.availability.status === 'low_stock' ? 'low-stock' : ''}`} onClick={() => setSelectedSize(variant.size)}>{variant.size}</button>; })}</div>{(() => { const mode = effectiveStockMode(product); const line = stockLine(mode, product.stockMessage, selectedSize ? variantForSize(product, selectedSize)?.availability.quantity : undefined, product.stockMessageNumber); return line ? <p className={mode === 'custom' ? 'stock-note stock-note-custom' : 'stock-note'} role={mode === 'real' ? 'status' : undefined}>{mode === 'custom' && <span className="stock-note-tag">Note</span>}{line}</p> : null; })()}<div className="fit-suggestion"><Sparkles size={14} /><span>Designed for a {product.fit.toLowerCase()} silhouette</span></div></div>
        {isPurchasable ? (
          <>
            <button className="button button-dark add-to-bag-button inline-purchase" onClick={() => add()}>ADD TO BAG <span>{money(product.price)}</span><ArrowRight size={17} /></button>
            <button className="button buy-now-button inline-purchase" onClick={() => add(true)}>BUY NOW <span>{money(product.price)}</span><ArrowRight size={17} /></button>
          </>
        ) : (
          <button className="button button-dark add-to-bag-button" disabled style={{ opacity: 0.6, cursor: 'not-allowed' }}>CURRENTLY UNAVAILABLE</button>
        )}
        <p className="secure-note"><ShieldCheck size={14} /> Secure checkout · {policyBadge}</p>
        <p className="secure-note" style={{ margin: '-16px 0 20px', color: isPurchasable ? '#7e8078' : '#e06c75', fontSize: '9px', letterSpacing: '0.04em' }}>{paymentNote}</p>
        <form className="delivery-check" onSubmit={checkDelivery}><label htmlFor="delivery-pin"><MapPin size={15} /> DELIVERY CHECK</label><div className="pin-input-row"><input id="delivery-pin" inputMode="numeric" maxLength={6} value={deliveryPin} onChange={e => { setDeliveryPin(e.target.value.replace(/\D/g, '').slice(0, 6)); setDeliveryMessage(''); }} placeholder="Enter 6-digit pincode" /><button type="submit">CHECK <ArrowRight size={14} /></button></div>{deliveryMessage && <p className={`delivery-response ${deliveryMessage.startsWith('Good') ? 'available' : 'unavailable'}`}>{deliveryMessage}</p>}</form>
        <div className="product-accordions">{[
          { id: 'description', title: 'DESCRIPTION & FIT', content: <><p>{product.description}</p><ul><li>Fit: {product.fit}</li><li>Material: {product.material}</li><li>Model is styled for an editorial look; use the size guide to select your preferred fit.</li></ul></> },
          { id: 'returns', title: 'RETURNS & EXCHANGES', content: <p>{returnExchangePolicyContent}</p> },
          { id: 'shipping', title: 'SHIPPING', content: <p>{shippingPolicyContent}</p> },
          { id: 'care', title: 'CARE GUIDE', content: <p>Wash inside out with similar colours. Use a gentle cold wash, avoid bleach and tumble drying, and dry in shade to help preserve colour and shape.</p> },
        ].map(item => <div className={`product-accordion ${activeAccordion === item.id ? 'open' : ''}`} key={item.id}><button onClick={() => setActiveAccordion(current => current === item.id ? '' : item.id)}><span>{item.title}</span>{activeAccordion === item.id ? <Minus size={17} /> : <Plus size={17} />}</button>{activeAccordion === item.id && <div className="accordion-content">{item.content}</div>}</div>)}</div>
      </section>
    </div>
    <section className="reviews-section" id="product-reviews">
      <div className="reviews-heading">
        <div><span className="eyebrow">THE COMMUNITY SAYS</span><h2>Reviews &amp; ratings</h2><p className="reviews-intro">Honest feedback helps you choose your fit with confidence.</p></div>
        <div className="reviews-score"><strong>{averageRating}</strong><div><div className="stars-five">★★★★★</div><span>Based on {displayedReviewCount} reviews</span></div></div>
      </div>
      <div className="reviews-summary-bar">
        <div><strong>Customer ratings</strong><span>{displayedReviewCount ? `Based on ${displayedReviewCount} review${displayedReviewCount === 1 ? '' : 's'}` : 'No reviews yet.'}</span></div>
        <div className="review-rating-bars">{[5, 4, 3, 2, 1].map(num => {
          const count = summary.distribution[String(num) as '1' | '2' | '3' | '4' | '5'];
          const pct = Math.round(count / Math.max(1, displayedReviewCount) * 100);
          return <div key={num}><span>{num}★</span><i><b style={{ width: `${pct}%` }} /></i><em>{pct}%</em></div>;
        })}</div>
        <label>Sort by <select value={reviewSort} onChange={e => setReviewSort(e.target.value)}><option value="recent">Most recent</option><option value="high">Highest rating</option><option value="low">Lowest rating</option></select></label>
      </div>
      <section className="review-submission-panel" aria-labelledby="review-submit-title">
        <div className="review-submission-heading"><span className="eyebrow">YOUR EXPERIENCE MATTERS</span><h3 id="review-submit-title">Leave a review</h3><p>Tell other customers about the fit, feel and finish.</p></div>
        <form className="review-submit-form" onSubmit={submitReview}>
          <label className="review-name-field">YOUR NAME<input value={reviewName} onChange={e => setReviewName(e.target.value)} maxLength={70} required placeholder="Enter your name" /></label>
          <fieldset className="review-rating-field"><legend>YOUR RATING</legend><div className="review-star-picker" role="group" aria-label="Choose a rating">{[1, 2, 3, 4, 5].map(star => <button key={star} type="button" className={star <= reviewRating ? 'selected' : ''} aria-label={`${star} star${star === 1 ? '' : 's'}`} aria-pressed={reviewRating === star} onClick={() => setReviewRating(star)}>★</button>)}</div></fieldset>
          <label className="review-title-field">REVIEW TITLE<input value={reviewTitle} onChange={e => setReviewTitle(e.target.value)} maxLength={100} required placeholder="What stood out?" /></label>
          <label className="review-copy-field">YOUR REVIEW<textarea value={reviewText} onChange={e => setReviewText(e.target.value)} minLength={8} maxLength={1200} required rows={3} placeholder="Share your thoughts about this product..." /></label>
          <div className="review-submit-bottom"><span>Reviews appear once our team has checked them.</span><button className="button button-dark" type="submit" disabled={submittingReview}>{submittingReview ? 'SUBMITTING…' : 'SUBMIT REVIEW'} <ArrowRight size={15} /></button></div>
          {reviewNotice && <p className="review-submit-notice" role="status">{reviewNotice}{needsLogin && <> <RouteLink href="/login" onClick={onTransition} className="text-link">SIGN IN</RouteLink></>}</p>}
        </form>
      </section>
      <div className="review-list">{!reviewCards.length && <p className="review-disclaimer">No reviews yet — be the first to share your thoughts.</p>}{reviewCards.map(review => <article key={review.id} className="review-card"><div className="review-card-top"><span className="reviewer-initial">{review.name.charAt(0)}</span><div><strong>{review.name}</strong><span>{review.verified ? 'Verified purchase' : 'Customer review'} · {new Date(review.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</span></div><div className="review-stars" aria-label={`${review.rating} out of 5 stars`}>{'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}</div></div><h3>{review.title}</h3><p>{review.text}</p><span className="review-helpful"><CheckCircle2 size={13} />{review.verified ? 'Verified purchase' : 'Published review'}</span></article>)}</div>
    </section>
    <section className="related-products-section"><SectionHeading eyebrow="KEEP THE ROTATION GOING" title="You may also like" description="A few pieces that work well with this one." href={`/collections/${slugify(product.category)}`} onTransition={onTransition} /><ProductGrid products={related} onToggleWishlist={onToggleWishlist} wishlist={wishlist} onTransition={onTransition} /></section>
  </main>
    {sizeGuide && typeof document !== 'undefined' && createPortal(<div className="modal-layer size-guide-layer" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) setSizeGuide(false); }}><section className="size-guide-modal" role="dialog" aria-modal="true" aria-labelledby="size-guide-title"><div className="modal-head"><div><span className="eyebrow">FIND YOUR FIT</span><h2 id="size-guide-title">Size guide</h2></div><button type="button" className="icon-button" onClick={() => setSizeGuide(false)} aria-label="Close size guide"><X /></button></div><p>Use these garment measurements as a guide. For a more relaxed silhouette, consider sizing up.</p><div className="size-guide-table-wrap">{isUsableGuide(product.sizeGuide) ? <SizeGuideTable guide={product.sizeGuide} /> : <table><thead><tr><th>Size</th><th>Chest</th><th>Shoulder</th><th>Length</th></tr></thead><tbody>{[['S', '36–38 in', '16.5 in', '27 in'], ['M', '38–40 in', '17.5 in', '28 in'], ['L', '40–42 in', '18.5 in', '29 in'], ['XL', '42–44 in', '19.5 in', '30 in'], ['XXL', '44–46 in', '20.5 in', '31 in']].map(row => <tr key={row[0]}><td>{row[0]}</td><td>{row[1]}</td><td>{row[2]}</td><td>{row[3]}</td></tr>)}</tbody></table>}</div><button type="button" className="button button-dark" onClick={() => setSizeGuide(false)}>GOT IT <Check size={15} /></button></section></div>, document.body)}
    {/* Phones: the purchase actions stay on screen from the moment the page opens and while scrolling (the bar is fixed above the bottom navigation; the in-page pair is hidden on phones). */}
    <div className="mobile-sticky-buy" role="region" aria-label="Purchase" ref={barRef}>
      <div className="mobile-sticky-info">
        <span className="sticky-price"><strong>{money(product.price)}</strong>{showSavings && <del aria-label={`Original price ${money(product.compareAt)}`}>{money(product.compareAt)}</del>}</span>
        {showSavings
          ? <span className="sticky-line"><small className="sticky-save"><b className="sticky-off">{discount}% OFF</b><em>You save {money(savings)}</em></small><small className="sticky-hint">{selectedSize ? `Size ${selectedSize}` : 'Choose your size'}</small></span>
          : <small>{selectedSize ? `Size ${selectedSize}` : 'Choose your size'}</small>}
      </div>
      {isPurchasable
        ? <><button type="button" className="button button-dark mobile-sticky-add" onClick={() => add()}>ADD TO BAG</button><button type="button" className="button buy-now-button mobile-sticky-now" onClick={() => add(true)}>BUY NOW</button></>
        : <button type="button" className="button button-dark mobile-sticky-add" disabled>CURRENTLY UNAVAILABLE</button>}
    </div>
    {zoomOpen && galleryImages.length > 0 && <ImageZoomViewer images={galleryImages} index={activeImage} onIndexChange={gallery.select} onClose={() => setZoomOpen(false)} productName={product.name} />}
    <Footer /></>;
}
