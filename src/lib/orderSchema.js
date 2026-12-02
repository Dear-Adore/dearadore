// Single source of truth for order lifecycle, channels, and normalization.
// ponytail: plain constants + tiny pure helpers; no class hierarchy or ORM layer.

export const ORDER_STATUS = {
  AWAITING_FORM: 'awaiting_form',
  DRAFT: 'draft',
  PROCESSING: 'processing',
  COMPLETED: 'completed',
};

export const ORDER_CHANNELS = [
  { id: 'website', label: 'Website', color: '#111827', bg: '#F3F4F6' },
  { id: 'shopee', label: 'Shopee', color: '#EA580C', bg: '#FFF7ED' },
  { id: 'whatsapp', label: 'WhatsApp', color: '#059669', bg: '#ECFDF5' },
  { id: 'instagram', label: 'Instagram', color: '#DB2777', bg: '#FDF2F8' },
  { id: 'tiktok', label: 'TikTok', color: '#0F172A', bg: '#F1F5F9' },
  { id: 'sales', label: 'Sales', color: '#4F46E5', bg: '#EEF2FF' },
  { id: 'other', label: 'Lainnya', color: '#4B5563', bg: '#F3F4F6' },
];

export const MANUAL_CHANNELS = ORDER_CHANNELS.filter((c) => c.id !== 'website' && c.id !== 'sales');

export function getChannelMeta(channelId) {
  return ORDER_CHANNELS.find((c) => c.id === channelId) || ORDER_CHANNELS[0];
}

// Normalizes both canonical and legacy status strings ('diproses', 'proses', 'selesai', 'ditunda').
export function normalizeOrderStatus(status) {
  const s = String(status || '').toLowerCase();

  if (s === 'awaiting_form') return ORDER_STATUS.AWAITING_FORM;
  if (s === 'draft' || s === 'ditunda') return ORDER_STATUS.DRAFT;
  if (s === 'completed' || s === 'selesai') return ORDER_STATUS.COMPLETED;

  return ORDER_STATUS.PROCESSING;
}

export function isOrderCompleted(order) {
  return normalizeOrderStatus(order?.status) === ORDER_STATUS.COMPLETED;
}

export function isOrderDraft(order) {
  return normalizeOrderStatus(order?.status) === ORDER_STATUS.DRAFT;
}

export function isOrderAwaitingForm(order) {
  return normalizeOrderStatus(order?.status) === ORDER_STATUS.AWAITING_FORM;
}

export function isOrderPaid(order) {
  return String(order?.paymentStatus || '').toLowerCase() === 'paid';
}

export function getSettledAmount(order) {
  if (!isOrderPaid(order)) return 0;

  if (typeof order?.paidAmount === 'number') return order.paidAmount;

  return Number(order?.totalPrice || 0);
}

export function formatIndonesiaPhone(raw) {
  const clean = String(raw || '').trim().replace(/[\s-]/g, '');

  if (!clean) return '';
  if (clean.startsWith('+62')) return clean;
  if (clean.startsWith('62')) return `+${clean}`;
  if (clean.startsWith('0')) return `+62${clean.slice(1)}`;

  return `+62${clean}`;
}
