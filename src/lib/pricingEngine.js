// Single source of truth for add-on pricing and order calculation (shared by client preview & server validation).
// ponytail: static addon catalog; ceiling is runtime price edits require deploy. Upgrade: load pricing_addons once on server.

export const ADDON_PRICES = {
  countdownTimer: 0,
  dressCode: 0,
  galleryFreePhotos: 6,
  galleryExtraPhoto: 5000,
  gift: 10000,
  menuSelection: 10000,
  liveStreaming: 10000,
  qrCheckin: 100000,
  customDomain: 300000,
};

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

export function computeAddonBreakdown(enabledFlags, selectedFeatures = {}, options = {}) {
  const items = [];
  const { photoCount = 0, menuCategories = [] } = options;

  if (enabledFlags.countdownTimer && selectedFeatures.countdownTimer) {
    items.push({
      key: 'countdownTimer',
      label: 'Countdown Timer',
      price: ADDON_PRICES.countdownTimer,
      formattedPrice: 'Rp 0',
    });
  }

  if (enabledFlags.dressCode && selectedFeatures.dressCode) {
    items.push({
      key: 'dressCode',
      label: 'Dress Code',
      price: ADDON_PRICES.dressCode,
      formattedPrice: 'Rp 0',
    });
  }

  if (enabledFlags.gallery && selectedFeatures.gallery) {
    const extraPhotos = Math.max(0, photoCount - ADDON_PRICES.galleryFreePhotos);
    const galleryCost = extraPhotos * ADDON_PRICES.galleryExtraPhoto;
    items.push({
      key: 'gallery',
      label:
        extraPhotos > 0
          ? `Gallery (${photoCount} foto: ${ADDON_PRICES.galleryFreePhotos} gratis + ${extraPhotos} ekstra)`
          : `Gallery (${photoCount} foto)`,
      price: galleryCost,
      formattedPrice: galleryCost > 0 ? `Rp ${galleryCost.toLocaleString('id-ID')}` : 'Rp 0',
    });
  }

  if (enabledFlags.gift && selectedFeatures.gift) {
    items.push({
      key: 'gift',
      label: 'Amplop Digital',
      price: ADDON_PRICES.gift,
      formattedPrice: `Rp ${ADDON_PRICES.gift.toLocaleString('id-ID')}`,
    });
  }

  if (enabledFlags.menuSelection && selectedFeatures.menuSelection) {
    items.push({
      key: 'menuSelection',
      label: menuCategories.length > 0 ? `Menu Selection (${menuCategories.join(', ')})` : 'Menu Selection',
      price: ADDON_PRICES.menuSelection,
      formattedPrice: `Rp ${ADDON_PRICES.menuSelection.toLocaleString('id-ID')}`,
    });
  }

  if (enabledFlags.liveStreaming && selectedFeatures.liveStreaming) {
    items.push({
      key: 'liveStreaming',
      label: 'Live Streaming',
      price: ADDON_PRICES.liveStreaming,
      formattedPrice: `Rp ${ADDON_PRICES.liveStreaming.toLocaleString('id-ID')}`,
    });
  }

  if (enabledFlags.qrCheckin && selectedFeatures.qrCheckin) {
    items.push({
      key: 'qrCheckin',
      label: 'QR Code Check-in',
      price: ADDON_PRICES.qrCheckin,
      formattedPrice: `Rp ${ADDON_PRICES.qrCheckin.toLocaleString('id-ID')}`,
    });
  }

  if (enabledFlags.customDomain && selectedFeatures.customDomain) {
    items.push({
      key: 'customDomain',
      label: 'Custom Domain .com',
      price: ADDON_PRICES.customDomain,
      formattedPrice: `Rp ${ADDON_PRICES.customDomain.toLocaleString('id-ID')}`,
    });
  }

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
