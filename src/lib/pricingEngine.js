// Single source of truth for tier pricing, product overrides, add-on pricing, and order calculation.
// ponytail: static addon catalog + Firestore tier_pricing doc; single pure resolver shared everywhere.

export const TIER_KEYS = ['Basic', 'Premium', 'Exclusive'];

export const DEFAULT_TIER_PRICING = {
  Basic: { originalPrice: 199000, price: 89000 },
  Premium: { originalPrice: 299000, price: 199000 },
  Exclusive: { originalPrice: 399000, price: 289000 },
  allowPromoOnDiscounted: true,
};

export function normalizeTierPricing(raw = {}) {
  const result = {
    allowPromoOnDiscounted:
      raw?.allowPromoOnDiscounted !== undefined ? Boolean(raw.allowPromoOnDiscounted) : true,
  };

  for (const key of TIER_KEYS) {
    const def = DEFAULT_TIER_PRICING[key];
    const src = raw?.[key] || {};
    result[key] = {
      originalPrice: Math.max(0, Math.round(Number(src.originalPrice ?? def.originalPrice) || 0)),
      price: Math.max(0, Math.round(Number(src.price ?? def.price) || 0)),
    };
  }

  return result;
}

// Resolves final selling price & strikethrough originalPrice for a product:
// - Default: inherits from tierPricing[product.category]
// - Override (product.useCustomPrice === true): uses product's own customPrice / originalPrice
export function resolveProductPricing(product, rawTierPricing = DEFAULT_TIER_PRICING) {
  const tierPricing = normalizeTierPricing(rawTierPricing);
  const tierKey = TIER_KEYS.includes(product?.category) ? product.category : 'Basic';
  const tierCfg = tierPricing[tierKey];

  const useCustomPrice = Boolean(product?.useCustomPrice);
  const customSalePrice = Math.max(0, Math.round(Number(product?.customPrice ?? product?.price) || 0));
  const customOrigPrice = Math.max(0, Math.round(Number(product?.originalPrice) || 0));

  const price = useCustomPrice ? customSalePrice : tierCfg.price;
  const candidateOriginal = useCustomPrice ? customOrigPrice : tierCfg.originalPrice;
  const originalPrice = candidateOriginal > price ? candidateOriginal : 0;
  const hasDiscount = originalPrice > price;
  const discountPercent = hasDiscount
    ? Math.round(((originalPrice - price) / originalPrice) * 100)
    : 0;

  return {
    tier: tierKey,
    price,
    originalPrice,
    hasDiscount,
    discountPercent,
    useCustomPrice,
    customPrice: useCustomPrice ? customSalePrice : tierCfg.price,
    customOriginalPrice: useCustomPrice ? customOrigPrice : tierCfg.originalPrice,
    tierPrice: tierCfg.price,
    tierOriginalPrice: tierCfg.originalPrice,
    allowPromoOnDiscounted: tierPricing.allowPromoOnDiscounted,
  };
}

export const ADDON_PRICES = {
  countdownTimer: 0,
  dressCode: 0,
  galleryFreePhotos: 6,
  galleryExtraPhoto: 5000,
  gift: 10000,
  menuSelection: 10000,
  liveStreaming: 10000,
  qrCheckin: 100000,
  video: 0,
  customDomain: 300000,
};

const PREMIUM_FREE_ADDONS = new Set([
  'countdownTimer',
  'dressCode',
  'gallery',
  'gift',
  'menuSelection',
  'liveStreaming',
  'qrCheckin',
  'video',
]);

// Resolves tier-specific add-on prices & free gallery photo allowance.
// Premium & Exclusive include Countdown Timer, Dress Code, Gallery (10 photos),
// Amplop Digital, Menu Selection, Live Streaming, and QR Code Check-in at Rp 0.
export function getTierAddonConfig(tier = 'Basic') {
  const tierKey = TIER_KEYS.includes(tier) ? tier : 'Basic';
  const isPremiumPlus = tierKey === 'Premium' || tierKey === 'Exclusive';

  return {
    tier: tierKey,
    galleryFreePhotos: isPremiumPlus ? 10 : ADDON_PRICES.galleryFreePhotos,
    galleryExtraPhoto: ADDON_PRICES.galleryExtraPhoto,
    prices: {
      countdownTimer: 0,
      dressCode: 0,
      gift: isPremiumPlus ? 0 : ADDON_PRICES.gift,
      menuSelection: isPremiumPlus ? 0 : ADDON_PRICES.menuSelection,
      liveStreaming: isPremiumPlus ? 0 : ADDON_PRICES.liveStreaming,
      qrCheckin: isPremiumPlus ? 0 : ADDON_PRICES.qrCheckin,
      video: ADDON_PRICES.video,
      customDomain: ADDON_PRICES.customDomain,
    },
    isIncludedFree(key) {
      return isPremiumPlus
        ? PREMIUM_FREE_ADDONS.has(key)
        : key === 'countdownTimer' || key === 'dressCode' || key === 'gallery' || key === 'video';
    },
  };
}

export function getEnabledFeatureFlags(themeFeatures = []) {
  const normalized = (themeFeatures || []).map((f) => String(f).toLowerCase());
  const has = (...needles) => normalized.some((f) => needles.some((n) => f.includes(n)));

  return {
    countdownTimer: has('countdown timer'),
    dressCode: has('dress code'),
    gallery: has('gallery', 'galeri foto'),
    gift: has('amplop digital', 'gift'),
    menuSelection: has('menu selection'),
    liveStreaming: has('live streaming'),
    qrCheckin: has('qr code check-in', 'qr checkin'),
    video: has('video'),
    customDomain: has('custom domain'),
  };
}

const formatAddonPrice = (amount) =>
  amount > 0 ? `Rp ${amount.toLocaleString('id-ID')}` : 'Gratis';

export function computeAddonBreakdown(enabledFlags, selectedFeatures = {}, options = {}) {
  const items = [];
  const { photoCount = 0, menuCategories = [], tier = 'Basic' } = options;
  const { galleryFreePhotos, galleryExtraPhoto, prices } = getTierAddonConfig(tier);

  const pushSimpleAddon = (key, label) => {
    if (!enabledFlags[key] || !selectedFeatures[key]) return;
    const price = prices[key] ?? 0;
    items.push({
      key,
      label,
      price,
      formattedPrice: formatAddonPrice(price),
    });
  };

  pushSimpleAddon('countdownTimer', 'Countdown Timer');
  pushSimpleAddon('dressCode', 'Dress Code');

  if (enabledFlags.gallery && selectedFeatures.gallery) {
    const extraPhotos = Math.max(0, photoCount - galleryFreePhotos);
    const galleryCost = extraPhotos * galleryExtraPhoto;
    items.push({
      key: 'gallery',
      label:
        extraPhotos > 0
          ? `Gallery (${photoCount} foto: ${galleryFreePhotos} gratis + ${extraPhotos} ekstra)`
          : `Gallery (${photoCount} foto)`,
      price: galleryCost,
      formattedPrice: formatAddonPrice(galleryCost),
    });
  }

  pushSimpleAddon('video', 'Video');
  pushSimpleAddon('gift', 'Amplop Digital');
  if (selectedFeatures.rsvp) {
    items.push({
      key: 'rsvp',
      label: 'RSVP (Guestbook)',
      price: 0,
      formattedPrice: formatAddonPrice(0),
    });
  }
  pushSimpleAddon(
    'menuSelection',
    menuCategories.length > 0 ? `Menu Selection (${menuCategories.join(', ')})` : 'Menu Selection'
  );
  pushSimpleAddon('liveStreaming', 'Live Streaming');
  pushSimpleAddon('qrCheckin', 'QR Code Check-in');
  pushSimpleAddon('customDomain', 'Custom Domain .com');

  const total = items.reduce((sum, item) => sum + item.price, 0);

  return { items, total };
}

export function formatPromoLabel(appliedPromo) {
  if (!appliedPromo) return '';
  if (appliedPromo === true) return 'Diskon Promo (20%)';

  const code = appliedPromo.code ? ` ${appliedPromo.code}` : '';
  const type = appliedPromo.promoType || 'percentage';

  if (type === 'fixed') return `Diskon Promo${code}`;
  if (type === 'percentage_capped') {
    const pct = parseFloat(appliedPromo.discountPercent) || 20;
    return `Diskon Promo${code} (${pct}%)`;
  }

  const pct = parseFloat(appliedPromo.discountPercent) || 20;
  return `Diskon Promo${code} (${pct}%)`;
}

// Calculate pricing based on Hero-Agent schema.
// Pass options.skipServiceFee = true for off-platform prepaid manual orders.
export function calculateOrderPricing(
  basePrice,
  addonTotal = 0,
  appliedPromo = null,
  paymentMethod = 'qris',
  options = {}
) {
  const safeBase = Math.max(0, Number(basePrice) || 0);
  const safeAddon = Math.max(0, Number(addonTotal) || 0);
  let discountAmount = 0;

  if (appliedPromo) {
    if (appliedPromo === true) {
      discountAmount = safeBase * 0.2;
    } else {
      const type = appliedPromo.promoType || 'percentage';
      if (type === 'fixed') {
        discountAmount = parseFloat(appliedPromo.discountAmount) || 0;
      } else if (type === 'percentage') {
        const percent = parseFloat(appliedPromo.discountPercent) || 20;
        discountAmount = safeBase * (percent / 100);
      } else if (type === 'percentage_capped') {
        const percent = parseFloat(appliedPromo.discountPercent) || 20;
        const maxCap = parseFloat(appliedPromo.maxDiscountAmount) || 0;
        const calculated = safeBase * (percent / 100);
        discountAmount = maxCap > 0 && calculated > maxCap ? maxCap : calculated;
      }
    }
  }

  if (discountAmount > safeBase) {
    discountAmount = safeBase;
  }

  const discountedBase = safeBase - discountAmount;
  const subtotal = discountedBase + safeAddon;

  let rawServiceFee = 0;
  let pgFeeRate = 0;

  if (!options.skipServiceFee && subtotal > 0) {
    if (paymentMethod === 'bank_transfer') {
      rawServiceFee = 4000;
    } else if (paymentMethod === 'gopay') {
      pgFeeRate = 0.02;
      rawServiceFee = subtotal * pgFeeRate;
    } else {
      pgFeeRate = 0.007;
      rawServiceFee = subtotal * pgFeeRate;
    }
  }

  const grandTotal =
    options.skipServiceFee || subtotal === 0
      ? subtotal
      : Math.ceil((subtotal + rawServiceFee) / 100) * 100;
  const displayedServiceFee = grandTotal - subtotal;

  let commissionAmount = 0;
  if (appliedPromo && discountedBase > 0) {
    const rawCommission = discountedBase * 0.15;
    commissionAmount = Math.floor(rawCommission / 1000) * 1000;
  }

  const realPgFee =
    options.skipServiceFee || subtotal === 0
      ? 0
      : paymentMethod === 'bank_transfer'
        ? 4000
        : grandTotal * pgFeeRate;

  const companyNetRevenue = grandTotal - commissionAmount - realPgFee;
  const extraProfitFromCeil = displayedServiceFee - rawServiceFee;
  const extraProfitFromFloor = (appliedPromo ? discountedBase * 0.15 : 0) - commissionAmount;

  return {
    basePrice: safeBase,
    discountAmount,
    discountedBase,
    addonTotal: safeAddon,
    subtotal,
    rawServiceFee,
    displayedServiceFee,
    grandTotal,
    commissionAmount,
    companyNetRevenue,
    metrics: {
      extraProfitFromCeil,
      extraProfitFromFloor,
      realPgFee,
    },
  };
}
