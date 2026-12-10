import 'server-only';
import { unstable_cache, revalidatePath, revalidateTag } from 'next/cache';
import { firebaseConfig } from './firebaseConfig';
import {
  DEFAULT_TIER_PRICING,
  normalizeTierPricing,
  resolveProductPricing,
} from './pricingEngine';

const CACHE_TTL_SECONDS = 300;
const CATALOG_CACHE_TAG = 'catalog';
const REVIEWS_CACHE_TAG = 'reviews';
const FIRESTORE_BASE_URL = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/(default)/documents`;
const FIRESTORE_API_KEY_PARAM = `key=${encodeURIComponent(firebaseConfig.apiKey)}`;

export function toProductSlug(title) {
  return String(title || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)+/g, '');
}

function decodeFirestoreValue(value) {
  if (value == null || typeof value !== 'object') return null;
  if ('nullValue' in value) return null;
  if ('stringValue' in value) return value.stringValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return Number(value.doubleValue);
  if ('booleanValue' in value) return Boolean(value.booleanValue);
  if ('timestampValue' in value) {
    const ms = Date.parse(value.timestampValue);
    return Number.isNaN(ms) ? value.timestampValue : new Date(ms).toISOString();
  }
  if ('arrayValue' in value) {
    const values = value.arrayValue?.values;
    return Array.isArray(values) ? values.map(decodeFirestoreValue) : [];
  }
  if ('mapValue' in value) {
    return decodeFirestoreFields(value.mapValue?.fields);
  }
  if ('referenceValue' in value) return value.referenceValue;
  if ('geoPointValue' in value) return value.geoPointValue;
  if ('bytesValue' in value) return value.bytesValue;
  return null;
}

function decodeFirestoreFields(fields) {
  if (!fields || typeof fields !== 'object') return {};
  const result = {};
  for (const [key, val] of Object.entries(fields)) {
    result[key] = decodeFirestoreValue(val);
  }
  return result;
}

function decodeFirestoreDocument(doc) {
  if (!doc) return null;
  const docId = doc.name ? doc.name.split('/').pop() : undefined;
  const decoded = decodeFirestoreFields(doc.fields);
  return docId ? { id: docId, ...decoded } : decoded;
}

async function runFirestoreQuery(structuredQuery) {
  const response = await fetch(`${FIRESTORE_BASE_URL}:runQuery?${FIRESTORE_API_KEY_PARAM}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ structuredQuery }),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(`Firestore runQuery failed (${response.status}): ${body}`);
  }

  const rows = await response.json();
  if (!Array.isArray(rows)) return [];
  return rows
    .filter((entry) => entry && entry.document)
    .map((entry) => decodeFirestoreDocument(entry.document));
}

async function fetchTierPricingFromFirestore() {
  const response = await fetch(
    `${FIRESTORE_BASE_URL}/settings/tier_pricing?${FIRESTORE_API_KEY_PARAM}`
  );

  if (response.status === 404 || !response.ok) {
    return null;
  }

  const doc = await response.json();
  return doc?.fields ? decodeFirestoreFields(doc.fields) : null;
}

async function fetchActiveProductsFromFirestore() {
  const [products, rawTierPricing] = await Promise.all([
    runFirestoreQuery({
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
    runFirestoreQuery({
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
