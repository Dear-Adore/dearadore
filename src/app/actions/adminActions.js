'use server';
import { db } from '../../lib/firebase';
import { collection, doc, getDocs, getDoc, setDoc, updateDoc, deleteDoc, query, orderBy, where } from 'firebase/firestore';
import { requireRole, getSessionUser } from '../../lib/auth';
import {
  DEFAULT_TIER_PRICING,
  normalizeTierPricing,
  resolveProductPricing,
} from '../../lib/pricingEngine';
import { bustCatalogCache, bustReviewsCache } from '../../lib/catalogStore';

// -- TIER PRICING & STRIKETHROUGH CONFIG --
export async function getTierPricing() {
  try {
    const snap = await getDoc(doc(db, 'settings', 'tier_pricing'));
    const tierPricing = normalizeTierPricing(snap.exists() ? snap.data() : DEFAULT_TIER_PRICING);
    return { success: true, data: tierPricing };
  } catch (error) {
    return { success: true, data: normalizeTierPricing(DEFAULT_TIER_PRICING) };
  }
}

export async function updateTierPricing(input) {
  try {
    await requireRole(['admin', 'finance']);
    const normalized = normalizeTierPricing(input);
    await setDoc(
      doc(db, 'settings', 'tier_pricing'),
      { ...normalized, updatedAt: new Date().toISOString() },
      { merge: true }
    );
    await bustCatalogCache();
    return { success: true, data: normalized };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

// -- CATALOG (PRODUCTS) --
export async function getProducts() {
  try {
    const [snap, tierSnap] = await Promise.all([
      getDocs(query(collection(db, 'products'), orderBy('createdAt', 'desc'))),
      getDoc(doc(db, 'settings', 'tier_pricing')).catch(() => null),
    ]);

    const tierPricing = normalizeTierPricing(
      tierSnap && tierSnap.exists() ? tierSnap.data() : DEFAULT_TIER_PRICING
    );

    const data = JSON.parse(
      JSON.stringify(
        snap.docs.map((d) => {
          const raw = { id: d.id, ...d.data() };
          const resolved = resolveProductPricing(raw, tierPricing);
          return {
            ...raw,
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
        })
      )
    );

    return { success: true, data, tierPricing };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

export async function addProduct(
  name,
  category,
  price,
  previewImage,
  videoUrl,
  previewUrl,
  features,
  tags,
  colors,
  pricingOverride = {}
) {
  try {
    await requireRole(['admin', 'agent']);
    const id = crypto.randomUUID();
    const useCustomPrice = Boolean(pricingOverride?.useCustomPrice);
    const customPrice = useCustomPrice ? Math.max(0, Math.round(Number(pricingOverride.customPrice ?? price) || 0)) : null;
    const originalPrice = useCustomPrice ? Math.max(0, Math.round(Number(pricingOverride.originalPrice) || 0)) : null;

    await setDoc(doc(db, 'products', id), {
      id,
      name,
      category,
      price: useCustomPrice ? customPrice : Math.max(0, Math.round(Number(price) || 0)),
      useCustomPrice,
      customPrice,
      originalPrice,
      status: 'Aktif',
      previewImage,
      videoUrl,
      previewUrl,
      features,
      tags,
      colors,
      createdAt: new Date().toISOString(),
    });
    await bustCatalogCache();
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

export async function updateProductStatus(id, status) {
  try {
    await requireRole(['admin', 'agent']);
    await updateDoc(doc(db, 'products', id), { status });
    await bustCatalogCache();
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

export async function deleteProduct(id) {
  try {
    await requireRole(['admin', 'agent']);
    await deleteDoc(doc(db, 'products', id));
    await bustCatalogCache();
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

export async function updateProduct(
  id,
  name,
  category,
  price,
  status,
  previewImage,
  videoUrl,
  previewUrl,
  features,
  tags,
  colors,
  pricingOverride = {}
) {
  try {
    await requireRole(['admin', 'agent']);
    const useCustomPrice = Boolean(pricingOverride?.useCustomPrice);
    const customPrice = useCustomPrice ? Math.max(0, Math.round(Number(pricingOverride.customPrice ?? price) || 0)) : null;
    const originalPrice = useCustomPrice ? Math.max(0, Math.round(Number(pricingOverride.originalPrice) || 0)) : null;

    await updateDoc(doc(db, 'products', id), {
      name,
      category,
      price: useCustomPrice ? customPrice : Math.max(0, Math.round(Number(price) || 0)),
      useCustomPrice,
      customPrice,
      originalPrice,
      status,
      previewImage,
      videoUrl,
      previewUrl,
      features,
      tags,
      colors,
    });
    await bustCatalogCache();
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

// -- PRICING ENGINE (ADDONS & PROMOCODES) --
export async function getAddons() {
  try {
    const snap = await getDocs(collection(db, 'pricing_addons'));
    const data = JSON.parse(JSON.stringify(snap.docs.map(doc => ({ id: doc.id, ...doc.data() }))));
    return { success: true, data };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

export async function updateAddonPrice(id, price) {
  try {
    await requireRole(['admin', 'finance']);
    await updateDoc(doc(db, 'pricing_addons', id), { price });
    await bustCatalogCache();
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

export async function createAddon(name, price) {
  try {
    await requireRole(['admin', 'finance']);
    const id = crypto.randomUUID();
    await setDoc(doc(db, 'pricing_addons', id), {
      id, name, price, createdAt: new Date().toISOString()
    });
    await bustCatalogCache();
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

export async function addPromocode(code, promoType, discountPercent, discountAmount, maxDiscountAmount, quota, assignedEmail = '') {
  try {
    await requireRole(['admin', 'finance']);
    const id = crypto.randomUUID();
    await setDoc(doc(db, 'promocodes', id), {
      id, code, promoType, discountPercent, discountAmount, maxDiscountAmount, quota, assignedEmail, used: 0, createdAt: new Date().toISOString()
    });
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

export async function getPromocodes() {
  try {
    await requireRole(['admin', 'finance']);
    const snap = await getDocs(collection(db, 'promocodes'));
    const data = JSON.parse(JSON.stringify(snap.docs.map(doc => ({ id: doc.id, ...doc.data() }))));
    return { success: true, data };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

// -- REVIEWS --
export async function getReviews() {
  try {
    const user = await getSessionUser();
    
    let isStaffUser = false;
    if (user) {
      const userSnap = await getDoc(doc(db, 'users', user.id));
      if (userSnap.exists() && ['admin', 'agent', 'finance'].includes(userSnap.data().role)) {
        isStaffUser = true;
      }
    }

    let q = query(collection(db, 'reviews'), orderBy('createdAt', 'desc'));
    if (!isStaffUser) {
      q = query(collection(db, 'reviews'), where('status', '==', 'Approved'), orderBy('createdAt', 'desc'));
    }

    const snap = await getDocs(q);
    const data = JSON.parse(JSON.stringify(snap.docs.map(doc => ({ id: doc.id, ...doc.data() }))));
    return { success: true, data };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

export async function updateReviewStatus(id, status) {
  try {
    await requireRole(['admin', 'agent']);
    await updateDoc(doc(db, 'reviews', id), { status });
    await bustReviewsCache();
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

// -- PAYOUTS & REVENUE --
export async function getPayouts() {
  try {
    await requireRole(['admin', 'finance']);
    const q = query(collection(db, 'payouts'), orderBy('createdAt', 'desc'));
    const snap = await getDocs(q);
    const data = JSON.parse(JSON.stringify(snap.docs.map(doc => ({ id: doc.id, ...doc.data() }))));
    return { success: true, data };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

export async function createPayout(amount, destination) {
  try {
    await requireRole(['admin', 'finance']);
    const id = crypto.randomUUID();
    await setDoc(doc(db, 'payouts', id), {
      id, amount, destination, status: 'Pending', processedAt: null, createdAt: new Date().toISOString()
    });
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

export async function getExpenses() {
  try {
    await requireRole(['admin', 'finance']);
    const q = query(collection(db, 'expenses'), orderBy('createdAt', 'desc'));
    const snap = await getDocs(q);
    const data = JSON.parse(JSON.stringify(snap.docs.map(doc => ({ id: doc.id, ...doc.data() }))));
    return { success: true, data };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

export async function createExpense(title, amount, category) {
  try {
    await requireRole(['admin', 'finance']);
    const id = crypto.randomUUID();
    await setDoc(doc(db, 'expenses', id), {
      id, title, amount, category, status: 'Lunas', date: new Date().toISOString(), createdAt: new Date().toISOString()
    });
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}
