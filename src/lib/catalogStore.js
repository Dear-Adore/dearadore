import 'server-only';
import { getCloudflareContext } from '@opennextjs/cloudflare';
import { firebaseConfig } from './firebaseConfig';
import {
  DEFAULT_TIER_PRICING,
  normalizeTierPricing,
  resolveProductPricing,
} from './pricingEngine';

const CATALOG_CACHE_KEY = 'catalog:v1';
const REVIEWS_CACHE_KEY = 'reviews:approved:v1';
const CACHE_TTL_SECONDS = 300;
const FIRESTORE_BASE_URL = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/(default)/documents`;
const FIRESTORE_API_KEY_PARAM = `key=${encodeURIComponent(firebaseConfig.apiKey)}`;

export function toProductSlug(title) {
  return String(title || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)+/g, '');
}

export async function getCloudflareEnvSafe() {
  try {
    const context = await getCloudflareContext({ async: true });
    return context?.env ?? null;
  } catch {
    return null;
  }
}

async function getCatalogKv() {
  const env = await getCloudflareEnvSafe();
  return env?.CATALOG_CACHE ?? null;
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
    cache: 'no-store',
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
    `${FIRESTORE_BASE_URL}/settings/tier_pricing?${FIRESTORE_API_KEY_PARAM}`,
    { cache: 'no-store' }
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

/**
 * Returns active products with resolved tier/override pricing.
 * Reads from Cloudflare KV (`catalog:v1`, 300s TTL) with safe Firestore REST fallback.
 */
export async function getActiveProducts() {
  const kv = await getCatalogKv();
  if (kv) {
    try {
      const cached = await kv.get(CATALOG_CACHE_KEY, 'json');
      if (Array.isArray(cached)) {
        return cached;
      }
    } catch (error) {
      console.warn('catalogStore: KV read failed, falling back to Firestore:', error?.message || error);
    }
  }

  let items;
  try {
    items = await fetchActiveProductsFromFirestore();
  } catch (error) {
    // Never cache empty fallback on transient Firestore failure.
    console.error('catalogStore: failed to load products from Firestore:', error);
    return [];
  }

  if (kv) {
    try {
      await kv.put(CATALOG_CACHE_KEY, JSON.stringify(items), {
        expirationTtl: CACHE_TTL_SECONDS,
      });
    } catch (error) {
      console.warn('catalogStore: KV write failed:', error?.message || error);
    }
  }

  return items;
}

/**
 * Returns a single active product matching the URL slug, or null.
 */
export async function getProductBySlug(slug) {
  if (!slug) return null;
  const products = await getActiveProducts();
  return products.find((p) => (p.slug || toProductSlug(p.name)) === slug) || null;
}

/**
 * Deletes the `catalog:v1` KV cache entry so subsequent reads refresh from Firestore.
 */
export async function bustCatalogCache() {
  const kv = await getCatalogKv();
  if (!kv) return false;
  try {
    await kv.delete(CATALOG_CACHE_KEY);
    return true;
  } catch (error) {
    console.warn('catalogStore: KV delete failed:', error?.message || error);
    return false;
  }
}

/**
 * Returns up to 3 latest approved reviews for the Home page, KV-cached with 300s TTL.
 */
export async function getApprovedReviews() {
  const kv = await getCatalogKv();
  if (kv) {
    try {
      const cached = await kv.get(REVIEWS_CACHE_KEY, 'json');
      if (Array.isArray(cached)) {
        return cached;
      }
    } catch (error) {
      console.warn('catalogStore: reviews KV read failed:', error?.message || error);
    }
  }

  let feedback;
  try {
    feedback = await runFirestoreQuery({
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
    });
  } catch (error) {
    console.error('catalogStore: failed to load approved reviews:', error);
    return [];
  }

  if (kv) {
    try {
      await kv.put(REVIEWS_CACHE_KEY, JSON.stringify(feedback), {
        expirationTtl: CACHE_TTL_SECONDS,
      });
    } catch (error) {
      console.warn('catalogStore: reviews KV write failed:', error?.message || error);
    }
  }

  return feedback;
}

export async function bustReviewsCache() {
  const kv = await getCatalogKv();
  if (!kv) return false;
  try {
    await kv.delete(REVIEWS_CACHE_KEY);
    return true;
  } catch (error) {
    console.warn('catalogStore: reviews KV delete failed:', error?.message || error);
    return false;
  }
}
