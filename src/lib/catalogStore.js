import 'server-only';
import { unstable_cache, revalidatePath, revalidateTag } from 'next/cache';
import { doc, getDoc, runQuery } from './firestoreAdmin';
import {
  DEFAULT_TIER_PRICING,
  normalizeTierPricing,
  resolveProductPricing,
} from './pricingEngine';

const CACHE_TTL_SECONDS = 300;
const CATALOG_CACHE_TAG = 'catalog';
const REVIEWS_CACHE_TAG = 'reviews';

export function toProductSlug(title) {
  return String(title || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)+/g, '');
}

async function fetchTierPricingFromFirestore() {
  const snap = await getDoc(doc('settings', 'tier_pricing'));
  return snap.exists() ? snap.data() : null;
}

async function fetchActiveProductsFromFirestore() {
  const [products, rawTierPricing] = await Promise.all([
    runQuery({
      from: [{ collectionId: 'products' }],
      where: {
        fieldFilter: {
          field: { fieldPath: 'status' },
          op: 'EQUAL',
          value: { stringValue: 'Aktif' },
        },
      },
      orderBy: [{ field: { fieldPath: 'createdAt' }, direction: 'DESCENDING' }],
    }),
    fetchTierPricingFromFirestore().catch(() => null),
  ]);

  const tierPricing = normalizeTierPricing(rawTierPricing || DEFAULT_TIER_PRICING);

  return products.map((raw) => {
    const resolved = resolveProductPricing(raw, tierPricing);
    return {
      ...raw,
      slug: toProductSlug(raw.name),
      price: resolved.price,
      originalPrice: resolved.originalPrice,
      hasDiscount: resolved.hasDiscount,
      discountPercent: resolved.discountPercent,
      useCustomPrice: resolved.useCustomPrice,
      customPrice: resolved.customPrice,
      customOriginalPrice: resolved.customOriginalPrice,
      tierPrice: resolved.tierPrice,
      tierOriginalPrice: resolved.tierOriginalPrice,
      allowPromoOnDiscounted: resolved.allowPromoOnDiscounted,
    };
  });
}

const getActiveProductsCached = unstable_cache(
  async () => fetchActiveProductsFromFirestore(),
  ['catalog:active-products'],
  {
    tags: [CATALOG_CACHE_TAG],
    revalidate: CACHE_TTL_SECONDS,
  }
);

/**
 * Returns active products with resolved tier/override pricing.
 * Cached via Next.js Data Cache (`catalog` tag, 300s revalidate) with Firestore REST backing.
 */
export async function getActiveProducts() {
  try {
    return await getActiveProductsCached();
  } catch (error) {
        console.error('catalogStore: failed to load products from Firestore:', error);
    // Rethrow: jangan sampai ISR menyimpan halaman katalog kosong; Next mempertahankan versi terakhir yang sukses.
    throw error;
  }
}

const getProductBySlugCached = unstable_cache(
  async (slug) => {
    const products = await fetchActiveProductsFromFirestore();
    return products.find((p) => (p.slug || toProductSlug(p.name)) === slug) || null;
  },
  ['catalog:product-by-slug'],
  {
    tags: [CATALOG_CACHE_TAG],
    revalidate: CACHE_TTL_SECONDS,
  }
);

/**
 * Returns a single active product matching the URL slug, or null.
 */
export async function getProductBySlug(slug) {
  if (!slug) return null;
  try {
    return await getProductBySlugCached(slug);
  } catch (error) {
    console.error('catalogStore: failed to load product by slug from Firestore:', error);
    // Rethrow: gagal ambil data ≠ produk tidak ada (hindari 404 palsu yang ter-cache).
    throw error;
  }
}

/**
 * Invalidates the `catalog` cache tag and revalidates catalog routes so subsequent reads refresh from Firestore.
 */
export async function bustCatalogCache() {
  revalidateTag(CATALOG_CACHE_TAG, 'max');
  revalidatePath('/');
  revalidatePath('/katalog');
  revalidatePath('/katalog/[slug]', 'page');
  return true;
}

const getApprovedReviewsCached = unstable_cache(
  async () =>
    runQuery({
      from: [{ collectionId: 'reviews' }],
      where: {
        fieldFilter: {
          field: { fieldPath: 'status' },
          op: 'EQUAL',
          value: { stringValue: 'Approved' },
        },
      },
      orderBy: [{ field: { fieldPath: 'createdAt' }, direction: 'DESCENDING' }],
      limit: 3,
    }),
  ['reviews:approved'],
  {
    tags: [REVIEWS_CACHE_TAG],
    revalidate: CACHE_TTL_SECONDS,
  }
);

/**
 * Returns up to 3 latest approved reviews for the Home page, cached with 300s revalidate.
 */
export async function getApprovedReviews() {
  try {
    return await getApprovedReviewsCached();
  } catch (error) {
    console.error('catalogStore: failed to load approved reviews:', error);
    return [];
  }
}

export async function bustReviewsCache() {
  revalidateTag(REVIEWS_CACHE_TAG, 'max');
  revalidatePath('/');
  return true;
}
