'use server';

import { db } from '../../lib/firebase';
import {
  collection,
  doc,
  getDocs,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  orderBy,
  where,
  increment,
  arrayUnion,
} from 'firebase/firestore';
import { ensureUserRow, requireRole, getSessionUser } from '../../lib/auth';
import {
  calculateOrderPricing,
  computeAddonBreakdown,
  getEnabledFeatureFlags,
  DEFAULT_TIER_PRICING,
  normalizeTierPricing,
  resolveProductPricing,
} from '../../lib/pricingEngine';
import {
  ORDER_STATUS,
  normalizeOrderStatus,
  formatIndonesiaPhone,
} from '../../lib/orderSchema';

// Extract selected addon boolean flags regardless of nested ({ active: true }) or flat shape.
function extractSelectedAddonFlags(additionalFeatures = {}) {
  const isOn = (v) => Boolean(typeof v === 'object' && v !== null ? v.active || v.enabled : v);

  return {
    countdownTimer: isOn(additionalFeatures.countdownTimer),
    dressCode: isOn(additionalFeatures.dressCode),
    gallery: isOn(additionalFeatures.gallery),
    gift: isOn(additionalFeatures.gift),
    rsvp: isOn(additionalFeatures.rsvp),
    menuSelection: isOn(additionalFeatures.menuSelection),
    liveStreaming: isOn(additionalFeatures.liveStreaming),
    qrCheckin: isOn(additionalFeatures.qrCheckin),
    video: isOn(additionalFeatures.video) || Boolean(additionalFeatures.enableVideo),
    customDomain: isOn(additionalFeatures.customDomain),
  };
}

function parseIsoDate(rawDate) {
  if (!rawDate) return new Date().toISOString();

  const d = new Date(rawDate);
  return isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

function generateOrderId() {
  const ts = Date.now().toString().slice(-6);
  const rand = crypto.randomUUID().replace(/-/g, '').slice(0, 3).toUpperCase();
  return `ORD-DA-${ts}${rand}`;
}

async function resolvePromo(promoCodeInput, user) {
  const code = String(promoCodeInput || '').trim().toUpperCase();
  if (!code) return null;

  const promoSnap = await getDocs(query(collection(db, 'promocodes'), where('code', '==', code)));
  if (promoSnap.empty) return null;

  const promoDoc = promoSnap.docs[0];
  const promo = promoDoc.data();

  if ((promo.used || 0) >= (promo.quota || 9999)) return null;
  if (promo.assignedEmail && (!user || user.email !== promo.assignedEmail)) return null;
  if (user?.usedPromos?.includes(code)) return null;

  return {
    code,
    docRef: promoDoc.ref,
    promo: { code, ...promo },
    agentId: promo.agentId || null,
  };
}

// ---------------------------------------------------------------------------
// 1. WEB SELF-SERVE ORDER & DRAFT SAVE
// ---------------------------------------------------------------------------
export async function createOrder(data) {
  try {
    const authUser = await getSessionUser();
    if (!authUser) return { success: false, error: 'Unauthorized' };
    await ensureUserRow(authUser);

    const userSnap = await getDoc(doc(db, 'users', authUser.id));
    const user = userSnap.exists() ? { id: authUser.id, ...userSnap.data() } : { id: authUser.id };

    const formattedPhone = formatIndonesiaPhone(data.contactPhone || user.phone || '');

    if (data.contactName || formattedPhone) {
      const updateData = {};
      if (data.contactName) updateData.name = data.contactName;
      if (formattedPhone) updateData.phone = formattedPhone;
      await updateDoc(doc(db, 'users', user.id), updateData);
    }

    const orderId = data.id || generateOrderId();
    const orderSnap = await getDoc(doc(db, 'orders', orderId));
    const existingOrder = orderSnap.exists() ? orderSnap.data() : null;

    if (existingOrder && existingOrder.userId && existingOrder.userId !== user.id) {
      return { success: false, error: 'Forbidden' };
    }

    const isDraft = data.status === 'ditunda' || data.status === ORDER_STATUS.DRAFT;
    const nextStatus = isDraft ? ORDER_STATUS.DRAFT : ORDER_STATUS.PROCESSING;

    // Fetch authoritative theme price & tier discount config from catalog
    const tierSnap = await getDoc(doc(db, 'settings', 'tier_pricing')).catch(() => null);
    const tierPricing = normalizeTierPricing(
      tierSnap && tierSnap.exists() ? tierSnap.data() : DEFAULT_TIER_PRICING
    );

    let themeName = data.themeName || data.themeTitle || 'Dear Adore Theme';
    let themeCategory = data.themeCategory || 'Basic';
    let basePrice = tierPricing.Basic.price;
    let originalPrice = tierPricing.Basic.originalPrice;
    let hasStrikethroughDiscount = originalPrice > basePrice;
    let themeFeatures = [];

    if (data.themeId) {
      const pSnap = await getDoc(doc(db, 'products', data.themeId));
      if (pSnap.exists()) {
        const prod = pSnap.data();
        const resolved = resolveProductPricing(prod, tierPricing);
        basePrice = resolved.price;
        originalPrice = resolved.originalPrice;
        hasStrikethroughDiscount = resolved.hasDiscount;
        themeName = prod.name || themeName;
        themeCategory = prod.category || themeCategory;
        themeFeatures = prod.features || [];
      }
    }

    // Authoritative server-side addon calculation (fixes client-trusted addonPrice & gallery count bug)
    const enabledFlags = getEnabledFeatureFlags(themeFeatures);
    const selectedFlags = extractSelectedAddonFlags(data.additionalFeatures);
    const photoCount = Array.isArray(data.clientPhotos) ? data.clientPhotos.length : 0;
    const { items: addonItems, total: addonTotal } = computeAddonBreakdown(enabledFlags, selectedFlags, {
      photoCount,
      tier: themeCategory,
    });

    // Authoritative promo lookup (respects allowPromoOnDiscounted policy)
    const canApplyPromo = !hasStrikethroughDiscount || tierPricing.allowPromoOnDiscounted;
    const promoResult = canApplyPromo ? await resolvePromo(data.promoApplied?.code, user) : null;
    const paymentMethodId = data.paymentMethod?.id || data.paymentMethod || 'qris';
    const pricing = calculateOrderPricing(
      basePrice,
      addonTotal,
      promoResult ? promoResult.promo : null,
      paymentMethodId
    );

    if (!isDraft && promoResult && existingOrder?.promoCode !== promoResult.code) {
      await updateDoc(promoResult.docRef, { used: increment(1) });
      await updateDoc(doc(db, 'users', user.id), { usedPromos: arrayUnion(promoResult.code) });
    }

    const now = new Date().toISOString();
    const orderData = {
      id: orderId,
      userId: user.id,
      source: data.source || 'web',
      channel: data.channel || 'website',
      showBill: true,
      themeId: data.themeId || 'unknown',
      themeName,
      themeCategory,
      catalogPrice: basePrice,
      originalPrice: originalPrice || null,
      customPrice: null,
      clientName:
        data.contactName?.trim() ||
        user.displayName ||
        user.name ||
        data.essentialFeatures?.acara?.eventName ||
        data.eventName ||
        'Tanpa Nama',
      clientEmail: user.email || 'Tanpa Email',
      clientWa: formattedPhone || 'Tanpa WA',
      eventType: data.essentialFeatures?.acara?.eventType || data.eventType || 'Lainnya',
      eventDate: parseIsoDate(data.essentialFeatures?.detailAcara?.eventDate || data.eventDate),
      paymentMethod: paymentMethodId,
      paymentStatus: existingOrder?.paymentStatus === 'paid' ? 'paid' : 'unpaid',
      paidAmount: existingOrder?.paymentStatus === 'paid' ? existingOrder.paidAmount || pricing.grandTotal : 0,
      agentId: promoResult?.agentId || existingOrder?.agentId || null,
      packageData: {
        ...data,
        additionalCostDetails: addonItems,
        basePrice: pricing.basePrice,
        addonPrice: pricing.addonTotal,
        discountAmount: pricing.discountAmount,
        serviceFee: pricing.displayedServiceFee,
        totalPrice: pricing.grandTotal,
      },
      clientPhotos: data.clientPhotos || [],
      basePrice: pricing.basePrice,
      discountAmount: pricing.discountAmount,
      discountedBase: pricing.discountedBase,
      addonPrice: pricing.addonTotal,
      subtotal: pricing.subtotal,
      serviceFee: pricing.displayedServiceFee,
      totalPrice: pricing.grandTotal,
      commissionAmount: pricing.commissionAmount,
      promoCode: promoResult?.code || null,
      status: nextStatus,
      isPriority: Boolean(data.isPriority),
      createdAt: existingOrder?.createdAt || now,
      updatedAt: now,
    };

    await setDoc(doc(db, 'orders', orderId), orderData, { merge: true });

    return {
      success: true,
      orderId,
      summary: {
        id: orderId,
        themeName,
        eventName: orderData.packageData?.essentialFeatures?.acara?.eventName || orderData.clientName,
        basePrice: pricing.basePrice,
        discountAmount: pricing.discountAmount,
        addonPrice: pricing.addonTotal,
        serviceFee: pricing.displayedServiceFee,
        totalPrice: pricing.grandTotal,
        promoApplied: promoResult?.promo || null,
        paymentStatus: orderData.paymentStatus,
        showBill: true,
        channel: orderData.channel,
      },
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

// ---------------------------------------------------------------------------
// 2. ADMIN MANUAL ORDER (Multi-Platform: Shopee, WhatsApp, IG, TikTok, etc.)
//    Generates an embedded form link tied to a specific theme, custom price,
//    and toggleable Bill (Slide 3).
// ---------------------------------------------------------------------------
export async function createManualOrder(input) {
  try {
    const adminUser = await requireRole(['admin', 'agent', 'sales']);

    if (!input?.themeId) return { success: false, error: 'Tema wajib dipilih.' };

    const [prodSnap, tierSnap] = await Promise.all([
      getDoc(doc(db, 'products', input.themeId)),
      getDoc(doc(db, 'settings', 'tier_pricing')).catch(() => null),
    ]);
    if (!prodSnap.exists()) return { success: false, error: 'Tema tidak ditemukan di katalog.' };
    const prod = prodSnap.data();
    const tierPricing = normalizeTierPricing(
      tierSnap && tierSnap.exists() ? tierSnap.data() : DEFAULT_TIER_PRICING
    );
    const resolved = resolveProductPricing(prod, tierPricing);

    const customPrice = Math.max(0, Math.round(Number(input.customPrice) || 0));
    const showBill = Boolean(input.showBill);
    const channel = input.channel || 'whatsapp';
    const orderId = generateOrderId();
    // ponytail: 16-char random hex token stored on order doc; ceiling is link is bearer auth until form is submitted.
    const accessToken = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
    const now = new Date().toISOString();

    const orderData = {
      id: orderId,
      accessToken,
      userId: null,
      createdBy: adminUser.id,
      source: 'admin_manual',
      channel,
      themeId: prodSnap.id,
      themeName: prod.name || 'Dear Adore Theme',
      themeCategory: prod.category || 'Basic',
      catalogPrice: resolved.price,
      originalPrice: resolved.originalPrice || null,
      customPrice,
      showBill,
      clientName: input.clientName?.trim() || '',
      clientEmail: '',
      clientWa: formatIndonesiaPhone(input.clientWa || ''),
      adminNotes: input.adminNotes?.trim() || '',
      eventType: '',
      eventDate: null,
      paymentMethod: showBill ? 'pending' : channel,
      paymentStatus: showBill ? 'unpaid' : 'paid',
      paidAmount: showBill ? 0 : customPrice,
      paidAt: showBill ? null : now,
      agentId: adminUser.dbRole === 'sales' ? adminUser.id : null,
      packageData: null,
      clientPhotos: [],
      basePrice: customPrice,
      discountAmount: 0,
      discountedBase: customPrice,
      addonPrice: 0,
      subtotal: customPrice,
      serviceFee: 0,
      totalPrice: customPrice,
      commissionAmount: 0,
      promoCode: null,
      status: ORDER_STATUS.AWAITING_FORM,
      isPriority: false,
      createdAt: now,
      updatedAt: now,
    };

    await setDoc(doc(db, 'orders', orderId), orderData);

    return {
      success: true,
      orderId,
      accessToken,
      formPath: `/buat-undangan?order=${orderId}&token=${accessToken}`,
      order: JSON.parse(JSON.stringify(orderData)),
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

// Public token-verified loader for customer opening an Admin-generated embedded form link.
export async function getOrderForForm(orderId, token) {
  try {
    if (!orderId || !token) return { success: false, error: 'Tautan pesanan tidak valid.' };

    const orderSnap = await getDoc(doc(db, 'orders', orderId));
    if (!orderSnap.exists()) return { success: false, error: 'Pesanan tidak ditemukan.' };

    const order = orderSnap.data();
    if (!order.accessToken || order.accessToken !== token) {
      return { success: false, error: 'Token akses formulir tidak valid.' };
    }

    let theme = {
      id: order.themeId,
      name: order.themeName || 'Dear Adore Theme',
      category: order.themeCategory || 'Basic',
      basePrice: typeof order.customPrice === 'number' ? order.customPrice : order.basePrice || 0,
      catalogPrice: order.catalogPrice || 0,
      essentialFeatures: [],
    };

    if (order.themeId) {
      const pSnap = await getDoc(doc(db, 'products', order.themeId));
      if (pSnap.exists()) {
        const prod = pSnap.data();
        theme = {
          id: pSnap.id,
          name: prod.name || theme.name,
          category: prod.category || theme.category,
          basePrice: typeof order.customPrice === 'number' ? order.customPrice : Number(prod.price) || 0,
          catalogPrice: Number(prod.price) || 0,
          essentialFeatures: prod.features || [],
        };
      }
    }

    const status = normalizeOrderStatus(order.status);

    return {
      success: true,
      data: {
        id: order.id,
        channel: order.channel || 'whatsapp',
        showBill: Boolean(order.showBill),
        customPrice: typeof order.customPrice === 'number' ? order.customPrice : theme.basePrice,
        totalPrice: order.totalPrice || 0,
        paidAmount: order.paidAmount || 0,
        paymentStatus: order.paymentStatus || 'unpaid',
        status,
        alreadySubmitted: status !== ORDER_STATUS.AWAITING_FORM,
        eventName: order.packageData?.essentialFeatures?.acara?.eventName || '',
        prefill: {
          clientName: order.clientName || '',
          clientWa: order.clientWa || '',
        },
        theme,
      },
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

// Guest-safe submission for customers filling out an Admin-generated embedded form link.
export async function submitManualOrderForm(orderId, token, data) {
  try {
    if (!orderId || !token) return { success: false, error: 'Tautan pesanan tidak valid.' };

    const orderRef = doc(db, 'orders', orderId);
    const orderSnap = await getDoc(orderRef);
    if (!orderSnap.exists()) return { success: false, error: 'Pesanan tidak ditemukan.' };

    const order = orderSnap.data();
    if (!order.accessToken || order.accessToken !== token) {
      return { success: false, error: 'Token akses formulir tidak valid.' };
    }

    if (normalizeOrderStatus(order.status) !== ORDER_STATUS.AWAITING_FORM) {
      return { success: false, error: 'Data undangan untuk pesanan ini sudah dikirim sebelumnya.' };
    }

    // Always read locked theme features & tier from DB (client cannot override themeId, customPrice, or showBill).
    let themeFeatures = [];
    let themeCategory = order.themeCategory || 'Basic';
    if (order.themeId) {
      const pSnap = await getDoc(doc(db, 'products', order.themeId));
      if (pSnap.exists()) {
        const prod = pSnap.data();
        themeFeatures = prod.features || [];
        themeCategory = prod.category || themeCategory;
      }
    }

    const enabledFlags = getEnabledFeatureFlags(themeFeatures);
    const selectedFlags = extractSelectedAddonFlags(data.additionalFeatures);
    const photoCount = Array.isArray(data.clientPhotos) ? data.clientPhotos.length : 0;
    const { items: addonItems, total: computedAddonTotal } = computeAddonBreakdown(
      enabledFlags,
      selectedFlags,
      { photoCount, tier: themeCategory }
    );

    const lockedBasePrice = typeof order.customPrice === 'number' ? order.customPrice : order.basePrice || 0;
    const showBill = Boolean(order.showBill);
    const now = new Date().toISOString();

    let pricing;
    let promoResult = null;
    let paymentMethodId = order.paymentMethod || order.channel || 'manual';

    if (!showBill) {
      // Already paid off-platform (Shopee/WA/etc.): preserve exact settled custom price.
      pricing = calculateOrderPricing(lockedBasePrice, 0, null, paymentMethodId, { skipServiceFee: true });
    } else {
      promoResult = await resolvePromo(data.promoApplied?.code, null);
      paymentMethodId = data.paymentMethod?.id || data.paymentMethod || 'qris';
      pricing = calculateOrderPricing(
        lockedBasePrice,
        computedAddonTotal,
        promoResult ? promoResult.promo : null,
        paymentMethodId
      );

      if (promoResult) {
        await updateDoc(promoResult.docRef, { used: increment(1) });
      }
    }

    const formattedPhone = formatIndonesiaPhone(data.contactPhone || order.clientWa || '');
    const clientName =
      data.contactName?.trim() ||
      order.clientName ||
      data.essentialFeatures?.acara?.eventName ||
      'Tanpa Nama';
    const eventName = data.essentialFeatures?.acara?.eventName || data.eventName || 'Undangan Acara';
    const eventType = data.essentialFeatures?.acara?.eventType || data.eventType || 'Lainnya';
    const eventDate = parseIsoDate(data.essentialFeatures?.detailAcara?.eventDate || data.eventDate);

    const updatePayload = {
      clientName,
      clientWa: formattedPhone || 'Tanpa WA',
      eventType,
      eventDate,
      paymentMethod: paymentMethodId,
      paymentStatus: showBill ? order.paymentStatus || 'unpaid' : 'paid',
      paidAmount: showBill ? order.paidAmount || 0 : lockedBasePrice,
      paidAt: showBill ? order.paidAt || null : order.paidAt || now,
      agentId: promoResult?.agentId || order.agentId || null,
      packageData: {
        ...data,
        themeId: order.themeId,
        themeTitle: order.themeName,
        additionalCostDetails: showBill ? addonItems : [],
        basePrice: pricing.basePrice,
        addonPrice: pricing.addonTotal,
        discountAmount: pricing.discountAmount,
        serviceFee: pricing.displayedServiceFee,
        totalPrice: pricing.grandTotal,
      },
      clientPhotos: data.clientPhotos || [],
      basePrice: pricing.basePrice,
      discountAmount: pricing.discountAmount,
      discountedBase: pricing.discountedBase,
      addonPrice: pricing.addonTotal,
      subtotal: pricing.subtotal,
      serviceFee: pricing.displayedServiceFee,
      totalPrice: pricing.grandTotal,
      commissionAmount: pricing.commissionAmount,
      promoCode: promoResult?.code || order.promoCode || null,
      status: ORDER_STATUS.PROCESSING,
      submittedAt: now,
      updatedAt: now,
    };

    await updateDoc(orderRef, updatePayload);

    return {
      success: true,
      orderId,
      summary: {
        id: orderId,
        themeName: order.themeName,
        eventName,
        basePrice: pricing.basePrice,
        discountAmount: pricing.discountAmount,
        addonPrice: pricing.addonTotal,
        serviceFee: pricing.displayedServiceFee,
        totalPrice: pricing.grandTotal,
        promoApplied: promoResult?.promo || null,
        paymentStatus: updatePayload.paymentStatus,
        showBill,
        channel: order.channel,
      },
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

// ---------------------------------------------------------------------------
// 3. QUERIES & ADMIN ORDER LIFECYCLE ACTIONS
// ---------------------------------------------------------------------------
export async function getUserOrders() {
  try {
    const user = await getSessionUser();
    if (!user) return { success: false, data: [] };

    const q = query(collection(db, 'orders'), where('userId', '==', user.id));
    const snap = await getDocs(q);
    let data = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    data.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    data = JSON.parse(JSON.stringify(data));
    return { success: true, data };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

export async function getOrders() {
  try {
    await requireRole(['admin', 'agent', 'finance', 'sales']);
    const q = query(collection(db, 'orders'), orderBy('createdAt', 'desc'));
    const snap = await getDocs(q);
    const data = JSON.parse(JSON.stringify(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
    return { success: true, data };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

export async function updateOrderStatus(orderId, newStatus) {
  try {
    await requireRole(['admin', 'agent', 'sales']);
    await updateDoc(doc(db, 'orders', orderId), {
      status: normalizeOrderStatus(newStatus),
      updatedAt: new Date().toISOString(),
    });
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

export async function confirmOrderPayment(orderId, paidAmountOverride) {
  try {
    await requireRole(['admin', 'agent', 'sales', 'finance']);
    const orderRef = doc(db, 'orders', orderId);
    const snap = await getDoc(orderRef);
    if (!snap.exists()) return { success: false, error: 'Pesanan tidak ditemukan.' };

    const order = snap.data();
    const settledAmount =
      typeof paidAmountOverride === 'number' && paidAmountOverride >= 0
        ? Math.round(paidAmountOverride)
        : Number(order.totalPrice || order.customPrice || 0);

    const currentStatus = normalizeOrderStatus(order.status);
    const nextStatus =
      currentStatus === ORDER_STATUS.DRAFT ? ORDER_STATUS.PROCESSING : currentStatus;

    await updateDoc(orderRef, {
      paymentStatus: 'paid',
      paidAmount: settledAmount,
      totalPrice: settledAmount,
      paidAt: new Date().toISOString(),
      status: nextStatus,
      updatedAt: new Date().toISOString(),
    });
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

export async function updateManualOrderConfig(orderId, updates) {
  try {
    await requireRole(['admin', 'agent']);
    const orderRef = doc(db, 'orders', orderId);
    const snap = await getDoc(orderRef);
    if (!snap.exists()) return { success: false, error: 'Pesanan tidak ditemukan.' };

    const order = snap.data();
    const customPrice =
      updates.customPrice !== undefined
        ? Math.max(0, Math.round(Number(updates.customPrice) || 0))
        : order.customPrice;
    const showBill = updates.showBill !== undefined ? Boolean(updates.showBill) : Boolean(order.showBill);
    const now = new Date().toISOString();

    const patch = {
      customPrice,
      basePrice: customPrice,
      showBill,
      channel: updates.channel || order.channel,
      adminNotes: updates.adminNotes !== undefined ? updates.adminNotes.trim() : order.adminNotes || '',
      updatedAt: now,
    };

    if (!showBill) {
      patch.paymentStatus = 'paid';
      patch.paidAmount = customPrice;
      patch.totalPrice = customPrice;
      patch.paidAt = order.paidAt || now;
    } else if (order.status === ORDER_STATUS.AWAITING_FORM) {
      patch.paymentStatus = 'unpaid';
      patch.paidAmount = 0;
      patch.totalPrice = customPrice;
      patch.paidAt = null;
    }

    await updateDoc(orderRef, patch);
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

export async function updateOrderLinks(orderId, previewUrl, rsvpUrl, deadlineDays, packageData) {
  try {
    const authUser = await requireRole(['admin', 'agent']);
    const snap = await getDoc(doc(db, 'orders', orderId));
    if (!snap.exists()) throw new Error('Not found');
    const orderData = snap.data();

    if (authUser.dbRole === 'agent' && orderData.agentId && orderData.agentId !== authUser.id) {
      throw new Error('Unauthorized');
    }

    const updatedPackageData = {
      ...(packageData || orderData.packageData || {}),
      previewUrl,
      rsvpUrl,
      deadlineDays,
    };
    const newStatus = previewUrl && rsvpUrl ? ORDER_STATUS.COMPLETED : ORDER_STATUS.PROCESSING;

    await updateDoc(doc(db, 'orders', orderId), {
      packageData: updatedPackageData,
      status: newStatus,
      updatedAt: new Date().toISOString(),
    });
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

export async function deleteOrder(orderId) {
  try {
    const authUser = await requireRole(['admin', 'agent', 'sales', 'user']);
    const snap = await getDoc(doc(db, 'orders', orderId));
    if (!snap.exists()) return { success: true };
    const orderData = snap.data();

    if (authUser.dbRole === 'user' && orderData.userId !== authUser.id) throw new Error('Unauthorized');
    if (
      (authUser.dbRole === 'agent' || authUser.dbRole === 'sales') &&
      orderData.agentId !== authUser.id &&
      orderData.userId !== authUser.id &&
      orderData.createdBy !== authUser.id
    ) {
      throw new Error('Unauthorized');
    }

    await deleteDoc(doc(db, 'orders', orderId));

    const draftSnap = await getDoc(doc(db, 'drafts', orderId));
    if (draftSnap.exists()) {
      await deleteDoc(doc(db, 'drafts', orderId));
    }

    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}
