'use client';

import { useState, useEffect, useMemo } from 'react';
import {
  ShoppingCart,
  Copy,
  Check,
  Plus,
  X,
  Link2,
  ExternalLink,
  CheckCircle2,
  SlidersHorizontal,
  MessageCircle,
} from 'lucide-react';
import {
  getOrders,
  deleteOrder,
  updateOrderLinks,
  createManualOrder,
  confirmOrderPayment,
  updateManualOrderConfig,
} from '../../actions/orderActions';
import { getProducts } from '../../actions/adminActions';
import {
  ORDER_STATUS,
  MANUAL_CHANNELS,
  getChannelMeta,
  normalizeOrderStatus,
  isOrderPaid,
} from '../../../lib/orderSchema';

const CopyButton = ({ text, label }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      style={{
        background: 'none',
        border: 'none',
        cursor: 'pointer',
        color: copied ? '#10B981' : '#6B7280',
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.3rem',
      }}
      title="Copy"
    >
      {copied ? <Check size={14} /> : <Copy size={14} />}
      {label && <span style={{ fontSize: '0.75rem', fontWeight: 500 }}>{copied ? 'Tersalin!' : label}</span>}
    </button>
  );
};

function buildManualFormUrl(orderId, token) {
  if (!orderId || !token) return '';
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin}/buat-undangan?order=${orderId}&token=${token}`;
}

function buildWhatsAppShareUrl(phone, themeName, formUrl, channelLabel) {
  const digits = String(phone || '').replace(/[^0-9]/g, '');
  const cleanPhone = digits.startsWith('0') ? `62${digits.slice(1)}` : digits;
  const text = `Halo Kak! Terima kasih sudah memesan undangan digital Dear Adore (${themeName}) via ${channelLabel}.\n\nSilakan isi data undangan melalui tautan khusus berikut ya:\n${formUrl}\n\nJika ada pertanyaan, langsung balas pesan ini ya Kak!`;
  return cleanPhone
    ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`
    : `https://wa.me/?text=${encodeURIComponent(text)}`;
}

const emptyManualForm = {
  channel: 'shopee',
  themeId: '',
  customPrice: '',
  showBill: false,
  clientName: '',
  clientWa: '',
  adminNotes: '',
};

export default function OrderQueuePage() {
  const [orders, setOrders] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);

  const [activeTab, setActiveTab] = useState('processing');
  const [copiedOrderId, setCopiedOrderId] = useState(null);

  // Send Preview/RSVP Link Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [linkData, setLinkData] = useState({ previewUrl: '', rsvpUrl: '' });

  // Order Detail Modal
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [detailOrder, setDetailOrder] = useState(null);

  // Create Manual Order Modal
  const [isManualModalOpen, setIsManualModalOpen] = useState(false);
  const [manualForm, setManualForm] = useState(emptyManualForm);
  const [isCreatingManual, setIsCreatingManual] = useState(false);
  const [generatedOrderResult, setGeneratedOrderResult] = useState(null);

  // Edit Manual Order Config Modal
  const [editConfigOrder, setEditConfigOrder] = useState(null);
  const [editConfigForm, setEditConfigForm] = useState({
    channel: 'shopee',
    customPrice: '',
    showBill: false,
    adminNotes: '',
  });
  const [isSavingConfig, setIsSavingConfig] = useState(false);

  useEffect(() => {
    fetchAll();
  }, []);

  const fetchAll = async () => {
    setLoading(true);
    const [ordersRes, productsRes] = await Promise.all([getOrders(), getProducts()]);

    if (ordersRes.success) {
      const validOrders = ordersRes.data.filter(
        (o) => normalizeOrderStatus(o.status) !== ORDER_STATUS.DRAFT
      );
      setOrders(validOrders);
    }

    if (productsRes.success) {
      const activeThemes = productsRes.data.filter((p) => p.status === 'Aktif');
      setProducts(activeThemes);
    }

    setLoading(false);
  };

  const tabCounts = useMemo(() => {
    return {
      awaiting_form: orders.filter((o) => normalizeOrderStatus(o.status) === ORDER_STATUS.AWAITING_FORM).length,
      processing: orders.filter((o) => normalizeOrderStatus(o.status) === ORDER_STATUS.PROCESSING).length,
      completed: orders.filter((o) => normalizeOrderStatus(o.status) === ORDER_STATUS.COMPLETED).length,
      all: orders.length,
    };
  }, [orders]);

  const currentList = useMemo(() => {
    if (activeTab === 'all') return orders;
    return orders.filter((o) => normalizeOrderStatus(o.status) === activeTab);
  }, [orders, activeTab]);

  const selectedThemeProduct = useMemo(
    () => products.find((p) => p.id === manualForm.themeId) || null,
    [products, manualForm.themeId]
  );

  const openCreateManualModal = () => {
    const firstTheme = products[0];
    setManualForm({
      ...emptyManualForm,
      themeId: firstTheme?.id || '',
      customPrice: firstTheme ? String(firstTheme.price || 0) : '',
    });
    setGeneratedOrderResult(null);
    setIsManualModalOpen(true);
  };

  const handleSelectManualTheme = (themeId) => {
    const theme = products.find((p) => p.id === themeId);
    setManualForm((prev) => ({
      ...prev,
      themeId,
      customPrice: theme ? String(theme.price || 0) : prev.customPrice,
    }));
  };

  const handleCreateManualOrder = async (e) => {
    e.preventDefault();
    if (!manualForm.themeId) {
      alert('Pilih tema undangan terlebih dahulu.');
      return;
    }

    setIsCreatingManual(true);
    const res = await createManualOrder({
      channel: manualForm.channel,
      themeId: manualForm.themeId,
      customPrice: Number(manualForm.customPrice) || 0,
      showBill: manualForm.showBill,
      clientName: manualForm.clientName,
      clientWa: manualForm.clientWa,
      adminNotes: manualForm.adminNotes,
    });
    setIsCreatingManual(false);

    if (res.success) {
      const fullUrl = buildManualFormUrl(res.orderId, res.accessToken);
      setGeneratedOrderResult({
        ...res,
        fullUrl,
      });
      setActiveTab('awaiting_form');
      fetchAll();
    } else {
      alert('Gagal membuat pesanan manual: ' + res.error);
    }
  };

  const handleCopyOrderFormLink = (order) => {
    const url = buildManualFormUrl(order.id, order.accessToken);
    if (!url) return;
    navigator.clipboard.writeText(url);
    setCopiedOrderId(order.id);
    setTimeout(() => setCopiedOrderId(null), 2000);
  };

  const handleConfirmPaid = async (order) => {
    const nominal = Number(order.totalPrice || order.customPrice || 0);
    if (!confirm(`Konfirmasi pesanan ${order.id} telah LUNAS sebesar Rp ${nominal.toLocaleString('id-ID')}?`)) {
      return;
    }

    const res = await confirmOrderPayment(order.id, nominal);
    if (res.success) {
      fetchAll();
    } else {
      alert('Gagal konfirmasi pembayaran: ' + res.error);
    }
  };

  const handleOpenEditConfig = (order) => {
    setEditConfigOrder(order);
    setEditConfigForm({
      channel: order.channel || 'whatsapp',
      customPrice: String(order.customPrice ?? order.totalPrice ?? 0),
      showBill: Boolean(order.showBill),
      adminNotes: order.adminNotes || '',
    });
  };

  const handleSaveEditConfig = async (e) => {
    e.preventDefault();
    if (!editConfigOrder) return;

    setIsSavingConfig(true);
    const res = await updateManualOrderConfig(editConfigOrder.id, {
      channel: editConfigForm.channel,
      customPrice: Number(editConfigForm.customPrice) || 0,
      showBill: editConfigForm.showBill,
      adminNotes: editConfigForm.adminNotes,
    });
    setIsSavingConfig(false);

    if (res.success) {
      setEditConfigOrder(null);
      fetchAll();
    } else {
      alert('Gagal memperbarui konfigurasi pesanan: ' + res.error);
    }
  };

  const handleOpenDetail = (order) => {
    setDetailOrder(order);
    setIsDetailModalOpen(true);
  };

  const handleOpenKirim = (order) => {
    setSelectedOrder(order);
    setLinkData({
      previewUrl: order.packageData?.previewUrl || '',
      rsvpUrl: order.packageData?.rsvpUrl || '',
    });
    setIsModalOpen(true);
  };

  const handleSaveKirim = async () => {
    await updateOrderLinks(
      selectedOrder.id,
      linkData.previewUrl,
      linkData.rsvpUrl,
      3,
      selectedOrder.packageData
    );
    setIsModalOpen(false);
    fetchAll();
  };

  const handleCancel = async (orderId) => {
    if (
      confirm(
        'PERINGATAN: Apakah Anda yakin ingin menghapus pesanan ini secara permanen dari database?'
      )
    ) {
      await deleteOrder(orderId);
      fetchAll();
    }
  };

  const calculateDeadline = (order) => {
    const baseDate = order.submittedAt || order.createdAt;
    if (!baseDate) return '-';
    const date = new Date(baseDate);
    date.setDate(date.getDate() + 3);
    return date.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
  };

  const formatRp = (val) => `Rp ${Number(val || 0).toLocaleString('id-ID')}`;

  return (
    <div className="admin-page-container">
      <div className="admin-page-header" style={{ marginBottom: '1.5rem' }}>
        <div className="admin-page-title-section">
          <div className="admin-breadcrumb">
            <span className="tag-icon">📦</span> Antrean Pesanan
          </div>
          <h1 className="admin-page-title">Daftar Pesanan</h1>
          <p style={{ color: '#6B7280', fontSize: '0.85rem', marginTop: '0.35rem' }}>
            Kelola pesanan website dan buat link formulir khusus untuk transaksi Shopee, WhatsApp, serta media sosial.
          </p>
        </div>
        <div className="admin-header-actions">
          <button className="admin-btn secondary" onClick={fetchAll}>
            <ShoppingCart size={14} /> Segarkan
          </button>
          <button className="admin-btn primary" onClick={openCreateManualModal}>
            <Plus size={14} /> Buat Pesanan Manual
          </button>
        </div>
      </div>

      {/* Status Filter Tabs */}
      <div
        style={{
          display: 'flex',
          gap: '0.5rem',
          marginBottom: '1rem',
          borderBottom: '1px solid #E5E7EB',
          paddingBottom: '0.65rem',
          flexWrap: 'wrap',
        }}
      >
        {[
          { id: 'awaiting_form', label: 'Menunggu Form', count: tabCounts.awaiting_form },
          { id: 'processing', label: 'Dalam Proses', count: tabCounts.processing },
          { id: 'completed', label: 'Selesai', count: tabCounts.completed },
          { id: 'all', label: 'Semua', count: tabCounts.all },
        ].map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                background: isActive ? '#111827' : '#F3F4F6',
                color: isActive ? '#FFFFFF' : '#4B5563',
                border: 'none',
                borderRadius: '9999px',
                fontSize: '0.8rem',
                fontWeight: 600,
                cursor: 'pointer',
                padding: '0.4rem 0.85rem',
              }}
            >
              <span>{tab.label}</span>
              <span
                style={{
                  fontSize: '0.72rem',
                  padding: '0.05rem 0.4rem',
                  borderRadius: '9999px',
                  background: isActive ? 'rgba(255,255,255,0.2)' : '#E5E7EB',
                  color: isActive ? '#FFFFFF' : '#374151',
                }}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <p style={{ color: '#6B7280', fontSize: '0.9rem' }}>Memuat data pesanan...</p>
      ) : (
        <div
          style={{
            background: '#FFF',
            borderRadius: '10px',
            border: '1px solid #E5E7EB',
            overflowX: 'auto',
          }}
        >
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem', textAlign: 'left' }}>
            <thead style={{ background: '#F9FAFB', borderBottom: '1px solid #E5E7EB' }}>
              <tr>
                <th style={{ padding: '0.75rem 1rem', fontWeight: 600, color: '#374151' }}>Pesanan & Platform</th>
                <th style={{ padding: '0.75rem 1rem', fontWeight: 600, color: '#374151' }}>Klien & Tema</th>
                <th style={{ padding: '0.75rem 1rem', fontWeight: 600, color: '#374151' }}>Harga & Status Bayar</th>
                <th style={{ padding: '0.75rem 1rem', fontWeight: 600, color: '#374151' }}>Batas Waktu</th>
                <th style={{ padding: '0.75rem 1rem', fontWeight: 600, color: '#374151', textAlign: 'right' }}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {currentList.map((o) => {
                const channelMeta = getChannelMeta(o.channel);
                const status = normalizeOrderStatus(o.status);
                const paid = isOrderPaid(o);
                const isManual = o.source === 'admin_manual' || Boolean(o.accessToken);
                const displayPrice = paid && typeof o.paidAmount === 'number' ? o.paidAmount : o.totalPrice;

                return (
                  <tr key={o.id} style={{ borderBottom: '1px solid #E5E7EB' }}>
                    <td style={{ padding: '0.8rem 1rem', verticalAlign: 'top' }}>
                      <div style={{ fontWeight: 600, color: '#111827', fontSize: '0.82rem' }}>{o.id}</div>
                      <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', marginTop: '0.3rem' }}>
                        <span
                          style={{
                            fontSize: '0.68rem',
                            fontWeight: 600,
                            padding: '0.15rem 0.5rem',
                            borderRadius: '9999px',
                            background: channelMeta.bg,
                            color: channelMeta.color,
                          }}
                        >
                          {channelMeta.label}
                        </span>
                        {isManual && (
                          <span
                            style={{
                              fontSize: '0.68rem',
                              fontWeight: 600,
                              padding: '0.15rem 0.5rem',
                              borderRadius: '9999px',
                              background: o.showBill ? '#FEF3C7' : '#F3F4F6',
                              color: o.showBill ? '#92400E' : '#4B5563',
                            }}
                          >
                            {o.showBill ? 'Bill ON' : 'Bill OFF'}
                          </span>
                        )}
                      </div>
                    </td>

                    <td style={{ padding: '0.8rem 1rem', verticalAlign: 'top' }}>
                      <div style={{ fontWeight: 600, color: '#111827' }}>
                        {o.clientName || (
                          <span style={{ color: '#9CA3AF', fontStyle: 'italic', fontWeight: 400 }}>
                            Menunggu klien isi form
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: '0.78rem', color: '#4B5563', marginTop: '0.15rem' }}>
                        Tema: <strong>{o.themeName || '-'}</strong>
                      </div>
                      {o.adminNotes && (
                        <div style={{ fontSize: '0.72rem', color: '#6B7280', marginTop: '0.15rem' }}>
                          Catatan: {o.adminNotes}
                        </div>
                      )}
                    </td>

                    <td style={{ padding: '0.8rem 1rem', verticalAlign: 'top' }}>
                      <div style={{ fontWeight: 700, color: '#111827' }}>{formatRp(displayPrice)}</div>
                      {isManual && typeof o.catalogPrice === 'number' && o.catalogPrice !== displayPrice && (
                        <div style={{ fontSize: '0.7rem', color: '#6B7280' }}>
                          Harga Web: {formatRp(o.catalogPrice)}
                        </div>
                      )}
                      <div style={{ marginTop: '0.3rem' }}>
                        <span
                          style={{
                            fontSize: '0.68rem',
                            fontWeight: 700,
                            padding: '0.15rem 0.5rem',
                            borderRadius: '9999px',
                            background: paid ? '#ECFDF5' : '#FEF3C7',
                            color: paid ? '#059669' : '#B45309',
                          }}
                        >
                          {paid ? 'LUNAS' : 'BELUM BAYAR'}
                        </span>
                      </div>
                    </td>

                    <td style={{ padding: '0.8rem 1rem', color: '#4B5563', verticalAlign: 'top' }}>
                      {status === ORDER_STATUS.AWAITING_FORM ? (
                        <span style={{ fontSize: '0.78rem', color: '#D97706', fontWeight: 500 }}>
                          Belum diisi klien
                        </span>
                      ) : (
                        calculateDeadline(o)
                      )}
                    </td>

                    <td style={{ padding: '0.8rem 1rem', textAlign: 'right', verticalAlign: 'top' }}>
                      <div style={{ display: 'flex', gap: '0.4rem', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                        {isManual && o.accessToken && (
                          <button
                            type="button"
                            onClick={() => handleCopyOrderFormLink(o)}
                            style={{
                              padding: '0.32rem 0.6rem',
                              background: copiedOrderId === o.id ? '#059669' : '#111827',
                              color: '#FFF',
                              border: 'none',
                              borderRadius: '5px',
                              cursor: 'pointer',
                              fontWeight: 500,
                              fontSize: '0.76rem',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.25rem',
                            }}
                            title="Salin tautan formulir khusus"
                          >
                            {copiedOrderId === o.id ? <Check size={12} /> : <Link2 size={12} />}
                            {copiedOrderId === o.id ? 'Tersalin' : 'Link Form'}
                          </button>
                        )}

                        {isManual && status === ORDER_STATUS.AWAITING_FORM && (
                          <button
                            type="button"
                            onClick={() => handleOpenEditConfig(o)}
                            style={{
                              padding: '0.32rem 0.6rem',
                              background: '#F3F4F6',
                              color: '#374151',
                              border: '1px solid #D1D5DB',
                              borderRadius: '5px',
                              cursor: 'pointer',
                              fontWeight: 500,
                              fontSize: '0.76rem',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.25rem',
                            }}
                            title="Ubah harga / toggle bill"
                          >
                            <SlidersHorizontal size={12} /> Config
                          </button>
                        )}

                        {!paid && (
                          <button
                            type="button"
                            onClick={() => handleConfirmPaid(o)}
                            style={{
                              padding: '0.32rem 0.6rem',
                              background: '#059669',
                              color: '#FFF',
                              border: 'none',
                              borderRadius: '5px',
                              cursor: 'pointer',
                              fontWeight: 500,
                              fontSize: '0.76rem',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.25rem',
                            }}
                          >
                            <CheckCircle2 size={12} /> Lunas
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => handleOpenDetail(o)}
                          style={{
                            padding: '0.32rem 0.65rem',
                            background: '#3B82F6',
                            color: '#FFF',
                            border: 'none',
                            borderRadius: '5px',
                            cursor: 'pointer',
                            fontWeight: 500,
                            fontSize: '0.76rem',
                          }}
                        >
                          Detail
                        </button>

                        {status !== ORDER_STATUS.AWAITING_FORM && (
                          <button
                            type="button"
                            onClick={() => handleOpenKirim(o)}
                            style={{
                              padding: '0.32rem 0.65rem',
                              background: '#10B981',
                              color: '#FFF',
                              border: 'none',
                              borderRadius: '5px',
                              cursor: 'pointer',
                              fontWeight: 500,
                              fontSize: '0.76rem',
                            }}
                          >
                            {status === ORDER_STATUS.COMPLETED ? 'Edit Link' : 'Kirim'}
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => handleCancel(o.id)}
                          style={{
                            padding: '0.32rem 0.65rem',
                            background: '#FEE2E2',
                            color: '#DC2626',
                            border: '1px solid #FCA5A5',
                            borderRadius: '5px',
                            cursor: 'pointer',
                            fontWeight: 500,
                            fontSize: '0.76rem',
                          }}
                        >
                          Hapus
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}

              {currentList.length === 0 && (
                <tr>
                  <td colSpan="5" style={{ padding: '1.5rem', textAlign: 'center', color: '#6B7280' }}>
                    Tidak ada pesanan pada tab ini.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* ================================================================
          MODAL: BUAT PESANAN MANUAL (MULTI-PLATFORM + CUSTOM LINK)
         ================================================================ */}
      {isManualModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.5)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '1rem',
          }}
        >
          <div
            style={{
              background: '#FFF',
              borderRadius: '14px',
              padding: '1.75rem',
              width: '520px',
              maxWidth: '100%',
              maxHeight: '90vh',
              overflowY: 'auto',
              boxShadow: '0 20px 30px -10px rgba(0,0,0,0.18)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700, color: '#111827' }}>
                  {generatedOrderResult ? 'Tautan Pesanan Siap Dikirim' : 'Buat Pesanan Manual'}
                </h3>
                <p style={{ margin: '0.2rem 0 0', fontSize: '0.78rem', color: '#6B7280' }}>
                  {generatedOrderResult
                    ? 'Kirim tautan ini ke customer untuk mengisi data undangan sesuai tema terkunci.'
                    : 'Generate link formulir khusus untuk transaksi Shopee, WhatsApp, atau sosial media.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsManualModalOpen(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#6B7280' }}
              >
                <X size={20} />
              </button>
            </div>

            {generatedOrderResult ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div
                  style={{
                    background: '#F9FAFB',
                    border: '1px solid #E5E7EB',
                    borderRadius: '10px',
                    padding: '1rem',
                    fontSize: '0.84rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.45rem',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#6B7280' }}>ID Pesanan</span>
                    <strong>{generatedOrderResult.orderId}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#6B7280' }}>Tema Terkunci</span>
                    <strong>{generatedOrderResult.order?.themeName}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#6B7280' }}>Platform</span>
                    <strong>{getChannelMeta(generatedOrderResult.order?.channel).label}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#6B7280' }}>Harga Disimpan</span>
                    <strong>{formatRp(generatedOrderResult.order?.totalPrice)}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#6B7280' }}>Tagihan (Slide 3)</span>
                    <strong style={{ color: generatedOrderResult.order?.showBill ? '#B45309' : '#059669' }}>
                      {generatedOrderResult.order?.showBill
                        ? 'Aktif (Belum Lunas)'
                        : 'Dimatikan (Sudah Lunas)'}
                    </strong>
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#374151', marginBottom: '0.35rem' }}>
                    Tautan Formulir Khusus Customer
                  </label>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.5rem',
                      background: '#F3F4F6',
                      border: '1px solid #D1D5DB',
                      borderRadius: '8px',
                      padding: '0.6rem 0.75rem',
                    }}
                  >
                    <input
                      type="text"
                      readOnly
                      value={generatedOrderResult.fullUrl}
                      style={{
                        flex: 1,
                        border: 'none',
                        background: 'transparent',
                        fontSize: '0.8rem',
                        color: '#111827',
                        outline: 'none',
                      }}
                    />
                    <CopyButton text={generatedOrderResult.fullUrl} label="Salin" />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
                  <a
                    href={buildWhatsAppShareUrl(
                      generatedOrderResult.order?.clientWa,
                      generatedOrderResult.order?.themeName,
                      generatedOrderResult.fullUrl,
                      getChannelMeta(generatedOrderResult.order?.channel).label
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.4rem',
                      padding: '0.7rem',
                      borderRadius: '8px',
                      background: '#059669',
                      color: '#FFF',
                      textDecoration: 'none',
                      fontSize: '0.84rem',
                      fontWeight: 600,
                    }}
                  >
                    <MessageCircle size={15} /> Kirim via WA
                  </a>
                  <a
                    href={generatedOrderResult.fullUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.4rem',
                      padding: '0.7rem',
                      borderRadius: '8px',
                      background: '#F3F4F6',
                      color: '#111827',
                      border: '1px solid #D1D5DB',
                      textDecoration: 'none',
                      fontSize: '0.84rem',
                      fontWeight: 600,
                    }}
                  >
                    <ExternalLink size={15} /> Buka Form
                  </a>
                </div>

                <button
                  type="button"
                  onClick={() => setIsManualModalOpen(false)}
                  className="admin-btn primary"
                  style={{ width: '100%', justifyContent: 'center', padding: '0.7rem' }}
                >
                  Selesai
                </button>
              </div>
            ) : (
              <form onSubmit={handleCreateManualOrder} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                {/* Platform / Channel */}
                <div>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#374151', marginBottom: '0.4rem' }}>
                    Platform Penjualan *
                  </label>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                    {MANUAL_CHANNELS.map((ch) => {
                      const active = manualForm.channel === ch.id;
                      return (
                        <button
                          key={ch.id}
                          type="button"
                          onClick={() => setManualForm((p) => ({ ...p, channel: ch.id }))}
                          style={{
                            padding: '0.45rem 0.85rem',
                            borderRadius: '8px',
                            border: '1px solid',
                            borderColor: active ? '#111827' : '#D1D5DB',
                            background: active ? '#111827' : '#FFFFFF',
                            color: active ? '#FFFFFF' : '#374151',
                            fontSize: '0.8rem',
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          {ch.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Theme Picker */}
                <div>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#374151', marginBottom: '0.4rem' }}>
                    Tema Undangan (Terkunci di Link Form) *
                  </label>
                  <select
                    value={manualForm.themeId}
                    onChange={(e) => handleSelectManualTheme(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '0.7rem 0.75rem',
                      borderRadius: '8px',
                      border: '1px solid #D1D5DB',
                      background: '#FFF',
                      fontSize: '0.85rem',
                    }}
                    required
                  >
                    <option value="">-- Pilih Tema --</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.category} • Web {formatRp(p.price)})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Custom Platform Price */}
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '0.4rem' }}>
                    <label style={{ fontSize: '0.82rem', fontWeight: 600, color: '#374151' }}>
                      {manualForm.showBill ? 'Harga Dasar Khusus Platform (Rp) *' : 'Harga Lunas / Deal Platform (Rp) *'}
                    </label>
                    {selectedThemeProduct && (
                      <span style={{ fontSize: '0.74rem', color: '#6B7280' }}>
                        Harga Web: {formatRp(selectedThemeProduct.price)}
                      </span>
                    )}
                  </div>
                  <input
                    type="number"
                    min="0"
                    step="500"
                    value={manualForm.customPrice}
                    onChange={(e) => setManualForm((p) => ({ ...p, customPrice: e.target.value }))}
                    placeholder="Contoh: 150000"
                    style={{
                      width: '100%',
                      padding: '0.7rem 0.75rem',
                      borderRadius: '8px',
                      border: '1px solid #D1D5DB',
                      fontSize: '0.9rem',
                      fontWeight: 600,
                    }}
                    required
                  />
                  <p style={{ margin: '0.3rem 0 0', fontSize: '0.74rem', color: '#6B7280', lineHeight: 1.4 }}>
                    Harga ini bebas disesuaikan per platform (Shopee/WA/IG) dan langsung disimpan sebagai nilai transaksi di database.
                  </p>
                </div>

                {/* Toggle Bill (Slide 3) */}
                <div
                  style={{
                    background: manualForm.showBill ? '#FFFBEB' : '#ECFDF5',
                    border: '1px solid',
                    borderColor: manualForm.showBill ? '#FDE68A' : '#A7F3D0',
                    borderRadius: '10px',
                    padding: '0.9rem 1rem',
                  }}
                >
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '1rem',
                      cursor: 'pointer',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: '0.85rem', fontWeight: 700, color: '#111827' }}>
                        Tampilkan Slide 3 Tagihan (Bill)
                      </div>
                      <div style={{ fontSize: '0.75rem', color: '#4B5563', marginTop: '0.2rem', lineHeight: 1.4 }}>
                        {manualForm.showBill
                          ? 'ON — Customer belum lunas. Slide 3 tagihan & metode pembayaran akan muncul di form.'
                          : 'OFF — Customer sudah lunas di luar web. Slide 3 dimatikan & pesanan langsung tercatat LUNAS.'}
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={manualForm.showBill}
                      onChange={(e) => setManualForm((p) => ({ ...p, showBill: e.target.checked }))}
                      style={{ width: '20px', height: '20px', cursor: 'pointer', accentColor: '#111827', flexShrink: 0 }}
                    />
                  </label>
                </div>

                {/* Optional Client Prefill */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#374151', marginBottom: '0.35rem' }}>
                      Nama Klien (Opsional)
                    </label>
                    <input
                      type="text"
                      value={manualForm.clientName}
                      onChange={(e) => setManualForm((p) => ({ ...p, clientName: e.target.value }))}
                      placeholder="Bisa diisi klien di form"
                      style={{ width: '100%', padding: '0.65rem 0.75rem', borderRadius: '8px', border: '1px solid #D1D5DB', fontSize: '0.84rem' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#374151', marginBottom: '0.35rem' }}>
                      No. WhatsApp (Opsional)
                    </label>
                    <input
                      type="text"
                      value={manualForm.clientWa}
                      onChange={(e) => setManualForm((p) => ({ ...p, clientWa: e.target.value }))}
                      placeholder="0812..."
                      style={{ width: '100%', padding: '0.65rem 0.75rem', borderRadius: '8px', border: '1px solid #D1D5DB', fontSize: '0.84rem' }}
                    />
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#374151', marginBottom: '0.35rem' }}>
                    Catatan / No. Pesanan Platform (Opsional)
                  </label>
                  <input
                    type="text"
                    value={manualForm.adminNotes}
                    onChange={(e) => setManualForm((p) => ({ ...p, adminNotes: e.target.value }))}
                    placeholder="Contoh: No. Pesanan Shopee 261202ABC"
                    style={{ width: '100%', padding: '0.65rem 0.75rem', borderRadius: '8px', border: '1px solid #D1D5DB', fontSize: '0.84rem' }}
                  />
                </div>

                <button
                  type="submit"
                  disabled={isCreatingManual}
                  className="admin-btn primary"
                  style={{ width: '100%', justifyContent: 'center', padding: '0.78rem', marginTop: '0.25rem' }}
                >
                  {isCreatingManual ? 'Membuat Tautan...' : 'Buat Pesanan & Generate Link Form'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* ================================================================
          MODAL: EDIT CONFIG PESANAN MANUAL (HARGA & TOGGLE BILL)
         ================================================================ */}
      {editConfigOrder && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '1rem',
          }}
        >
          <div style={{ background: '#FFF', borderRadius: '12px', padding: '1.5rem', width: '440px', maxWidth: '100%' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700 }}>
                Edit Konfigurasi {editConfigOrder.id}
              </h3>
              <button
                type="button"
                onClick={() => setEditConfigOrder(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#6B7280' }}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveEditConfig} style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>
                  Platform
                </label>
                <select
                  value={editConfigForm.channel}
                  onChange={(e) => setEditConfigForm((p) => ({ ...p, channel: e.target.value }))}
                  style={{ width: '100%', padding: '0.6rem', borderRadius: '8px', border: '1px solid #D1D5DB', background: '#FFF' }}
                >
                  {MANUAL_CHANNELS.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      {ch.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>
                  Harga Khusus Platform (Rp)
                </label>
                <input
                  type="number"
                  min="0"
                  step="500"
                  value={editConfigForm.customPrice}
                  onChange={(e) => setEditConfigForm((p) => ({ ...p, customPrice: e.target.value }))}
                  style={{ width: '100%', padding: '0.6rem', borderRadius: '8px', border: '1px solid #D1D5DB', fontWeight: 600 }}
                  required
                />
              </div>

              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.75rem',
                  padding: '0.75rem',
                  borderRadius: '8px',
                  background: '#F9FAFB',
                  border: '1px solid #E5E7EB',
                  cursor: 'pointer',
                }}
              >
                <span style={{ fontSize: '0.82rem', fontWeight: 600 }}>Tampilkan Slide 3 Tagihan (Bill)</span>
                <input
                  type="checkbox"
                  checked={editConfigForm.showBill}
                  onChange={(e) => setEditConfigForm((p) => ({ ...p, showBill: e.target.checked }))}
                  style={{ width: '18px', height: '18px', accentColor: '#111827' }}
                />
              </label>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>
                  Catatan Admin
                </label>
                <input
                  type="text"
                  value={editConfigForm.adminNotes}
                  onChange={(e) => setEditConfigForm((p) => ({ ...p, adminNotes: e.target.value }))}
                  style={{ width: '100%', padding: '0.6rem', borderRadius: '8px', border: '1px solid #D1D5DB' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.25rem' }}>
                <button
                  type="button"
                  onClick={() => setEditConfigOrder(null)}
                  style={{ padding: '0.55rem 1rem', background: '#E5E7EB', color: '#374151', border: 'none', borderRadius: '6px', cursor: 'pointer' }}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingConfig}
                  style={{ padding: '0.55rem 1rem', background: '#111827', color: '#FFF', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 600 }}
                >
                  {isSavingConfig ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Pop Up Form Kirim */}
      {isModalOpen && selectedOrder && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
          }}
        >
          <div style={{ background: '#FFF', padding: '1.5rem', borderRadius: '8px', width: '400px', maxWidth: '90%' }}>
            <h3 style={{ margin: '0 0 1rem 0', fontSize: '1.1rem' }}>Kirim Undangan</h3>
            <div style={{ marginBottom: '1rem' }}>
              <label style={{ display: 'block', marginBottom: '0.3rem', fontSize: '0.85rem' }}>
                Link Preview Live
              </label>
              <input
                type="text"
                value={linkData.previewUrl}
                onChange={(e) => setLinkData((p) => ({ ...p, previewUrl: e.target.value }))}
                style={{ width: '100%', padding: '0.5rem', borderRadius: '4px', border: '1px solid #D1D5DB' }}
              />
            </div>
            <div style={{ marginBottom: '1.5rem' }}>
              <label style={{ display: 'block', marginBottom: '0.3rem', fontSize: '0.85rem' }}>Link RSVP</label>
              <input
                type="text"
                value={linkData.rsvpUrl}
                onChange={(e) => setLinkData((p) => ({ ...p, rsvpUrl: e.target.value }))}
                style={{ width: '100%', padding: '0.5rem', borderRadius: '4px', border: '1px solid #D1D5DB' }}
              />
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
              <button
                onClick={() => setIsModalOpen(false)}
                style={{
                  padding: '0.5rem 1rem',
                  background: '#E5E7EB',
                  color: '#374151',
                  border: 'none',
                  borderRadius: '4px',
                  cursor: 'pointer',
                }}
              >
                Tutup
              </button>
              <button
                onClick={handleSaveKirim}
                style={{
                  padding: '0.5rem 1rem',
                  background: '#2563EB',
                  color: '#FFF',
                  border: 'none',
                  borderRadius: '4px',
                  cursor: 'pointer',
                }}
              >
                Simpan & Selesai
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pop Up Detail Pesanan */}
      {isDetailModalOpen && detailOrder && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
          }}
        >
          <div
            style={{
              background: '#FFF',
              padding: '1.5rem',
              borderRadius: '10px',
              width: '620px',
              maxWidth: '92%',
              maxHeight: '85vh',
              overflowY: 'auto',
            }}
          >
            <h3 style={{ margin: '0 0 1rem 0', fontSize: '1.1rem' }}>Detail Pesanan Client</h3>
            <div
              style={{
                marginBottom: '1.5rem',
                fontSize: '0.85rem',
                color: '#374151',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.8rem',
              }}
            >
              {/* Section 1: Identitas & Kontak */}
              <div style={{ background: '#F9FAFB', padding: '1rem', borderRadius: '6px', border: '1px solid #E5E7EB' }}>
                <h4 style={{ margin: '0 0 0.5rem 0', fontSize: '0.9rem', color: '#111827' }}>
                  Identitas & Kontak
                </h4>
                <div style={{ display: 'grid', gridTemplateColumns: '130px 1fr auto', gap: '0.5rem', alignItems: 'center' }}>
                  <strong>ID Pesanan:</strong> <span>{detailOrder.id}</span> <CopyButton text={detailOrder.id} />
                  <strong>Platform:</strong> <span>{getChannelMeta(detailOrder.channel).label}</span> <span />
                  <strong>Nama Client:</strong> <span>{detailOrder.clientName || 'Belum diisi'}</span>{' '}
                  <CopyButton text={detailOrder.clientName || ''} />
                  <strong>Email Client:</strong> <span>{detailOrder.clientEmail || '-'}</span>{' '}
                  <CopyButton text={detailOrder.clientEmail || ''} />
                  <strong>No WhatsApp:</strong> <span>{detailOrder.clientWa || '-'}</span>{' '}
                  <CopyButton text={detailOrder.clientWa || ''} />
                  {detailOrder.adminNotes && (
                    <>
                      <strong>Catatan Admin:</strong> <span>{detailOrder.adminNotes}</span>{' '}
                      <CopyButton text={detailOrder.adminNotes} />
                    </>
                  )}
                </div>
              </div>

              {/* Section 2: Ringkasan Pesanan & Pembayaran */}
              <div style={{ background: '#F9FAFB', padding: '1rem', borderRadius: '6px', border: '1px solid #E5E7EB' }}>
                <h4 style={{ margin: '0 0 0.5rem 0', fontSize: '0.9rem', color: '#111827' }}>
                  Ringkasan & Pembayaran
                </h4>
                <div style={{ display: 'grid', gridTemplateColumns: '130px 1fr auto', gap: '0.5rem', alignItems: 'center' }}>
                  <strong>Tema:</strong> <span>{detailOrder.themeName}</span> <CopyButton text={detailOrder.themeName} />
                  <strong>Status Bayar:</strong>{' '}
                  <span style={{ fontWeight: 700, color: isOrderPaid(detailOrder) ? '#059669' : '#B45309' }}>
                    {isOrderPaid(detailOrder) ? 'LUNAS' : 'BELUM BAYAR'}
                  </span>{' '}
                  <span />
                  {typeof detailOrder.catalogPrice === 'number' && detailOrder.catalogPrice > 0 && (
                    <>
                      <strong>Harga Katalog:</strong> <span>{formatRp(detailOrder.catalogPrice)}</span> <span />
                    </>
                  )}
                  <strong>Total / Lunas:</strong>{' '}
                  <strong>
                    {formatRp(
                      isOrderPaid(detailOrder) && typeof detailOrder.paidAmount === 'number'
                        ? detailOrder.paidAmount
                        : detailOrder.totalPrice
                    )}
                  </strong>{' '}
                  <span />
                  {detailOrder.accessToken && (
                    <>
                      <strong>Link Form:</strong>{' '}
                      <span style={{ wordBreak: 'break-all', fontSize: '0.78rem', color: '#2563EB' }}>
                        {buildManualFormUrl(detailOrder.id, detailOrder.accessToken)}
                      </span>
                      <CopyButton text={buildManualFormUrl(detailOrder.id, detailOrder.accessToken)} />
                    </>
                  )}
                </div>
              </div>

              {/* Section 3: Esensial */}
              {detailOrder.packageData?.essentialFeatures ? (
                <div style={{ background: '#F9FAFB', padding: '1rem', borderRadius: '6px', border: '1px solid #E5E7EB' }}>
                  <h4 style={{ margin: '0 0 0.8rem 0', fontSize: '0.9rem', color: '#111827' }}>Data Esensial</h4>

                  <div style={{ marginBottom: '1rem' }}>
                    <strong style={{ display: 'block', marginBottom: '0.3rem', color: '#4B5563' }}>1. Acara</strong>
                    <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr auto', gap: '0.5rem', alignItems: 'center', paddingLeft: '0.5rem' }}>
                      <strong>Nama Acara:</strong> <span>{detailOrder.packageData.essentialFeatures.acara?.eventName}</span>{' '}
                      <CopyButton text={detailOrder.packageData.essentialFeatures.acara?.eventName} />
                      <strong>Jenis Acara:</strong> <span>{detailOrder.packageData.essentialFeatures.acara?.eventType}</span>{' '}
                      <CopyButton text={detailOrder.packageData.essentialFeatures.acara?.eventType} />
                      <strong>Pemilik Acara:</strong>{' '}
                      <span>{detailOrder.packageData.essentialFeatures.acara?.eventHosts?.join(' & ')}</span>{' '}
                      <CopyButton text={detailOrder.packageData.essentialFeatures.acara?.eventHosts?.join(' & ')} />
                    </div>
                  </div>

                  <div style={{ marginBottom: '1rem' }}>
                    <strong style={{ display: 'block', marginBottom: '0.3rem', color: '#4B5563' }}>2. Pesan Undangan</strong>
                    <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr auto', gap: '0.5rem', alignItems: 'center', paddingLeft: '0.5rem' }}>
                      <strong>Kepada Yth:</strong> <span>{detailOrder.packageData.essentialFeatures.pesanUndangan?.guestGreetingFormat}</span>{' '}
                      <CopyButton text={detailOrder.packageData.essentialFeatures.pesanUndangan?.guestGreetingFormat} />
                      <strong>Kutipan:</strong> <span>{detailOrder.packageData.essentialFeatures.pesanUndangan?.quotesMessage}</span>{' '}
                      <CopyButton text={detailOrder.packageData.essentialFeatures.pesanUndangan?.quotesMessage} />
                    </div>
                  </div>

                  <div style={{ marginBottom: '1rem' }}>
                    <strong style={{ display: 'block', marginBottom: '0.3rem', color: '#4B5563' }}>3. Detail Acara</strong>
                    <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr auto', gap: '0.5rem', alignItems: 'center', paddingLeft: '0.5rem' }}>
                      <strong>Tanggal:</strong> <span>{detailOrder.packageData.essentialFeatures.detailAcara?.eventDate}</span>{' '}
                      <CopyButton text={detailOrder.packageData.essentialFeatures.detailAcara?.eventDate} />
                      <strong>Waktu:</strong> <span>{detailOrder.packageData.essentialFeatures.detailAcara?.eventTime}</span>{' '}
                      <CopyButton text={detailOrder.packageData.essentialFeatures.detailAcara?.eventTime} />
                      <strong>Tempat:</strong> <span>{detailOrder.packageData.essentialFeatures.detailAcara?.eventVenue}</span>{' '}
                      <CopyButton text={detailOrder.packageData.essentialFeatures.detailAcara?.eventVenue} />
                      <strong>Alamat:</strong> <span>{detailOrder.packageData.essentialFeatures.detailAcara?.eventAddress}</span>{' '}
                      <CopyButton text={detailOrder.packageData.essentialFeatures.detailAcara?.eventAddress} />
                      <strong>Maps URL:</strong> <span>{detailOrder.packageData.essentialFeatures.detailAcara?.eventMapsUrl}</span>{' '}
                      <CopyButton text={detailOrder.packageData.essentialFeatures.detailAcara?.eventMapsUrl} />
                    </div>
                  </div>

                  <div style={{ marginBottom: '0.5rem' }}>
                    <strong style={{ display: 'block', marginBottom: '0.3rem', color: '#4B5563' }}>Media</strong>
                    <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr auto', gap: '0.5rem', alignItems: 'center', paddingLeft: '0.5rem' }}>
                      <strong>Musik:</strong>{' '}
                      <span>
                        {detailOrder.packageData.essentialFeatures.musik?.title} -{' '}
                        {detailOrder.packageData.essentialFeatures.musik?.artist}
                      </span>{' '}
                      <CopyButton
                        text={`${detailOrder.packageData.essentialFeatures.musik?.title} - ${detailOrder.packageData.essentialFeatures.musik?.artist}`}
                      />
                      <strong>Link Musik:</strong> <span>{detailOrder.packageData.essentialFeatures.musik?.linkUrl || '-'}</span>{' '}
                      <CopyButton text={detailOrder.packageData.essentialFeatures.musik?.linkUrl || ''} />
                      <strong>Video URL:</strong> <span>{detailOrder.packageData.videoUrl || '-'}</span>{' '}
                      <CopyButton text={detailOrder.packageData.videoUrl || ''} />
                    </div>
                  </div>
                </div>
              ) : (
                <div style={{ background: '#FFFBEB', padding: '1rem', borderRadius: '6px', border: '1px solid #FDE68A', color: '#92400E', fontSize: '0.82rem' }}>
                  Customer belum mengisi formulir undangan. Salin link formulir di atas lalu kirimkan ke customer.
                </div>
              )}

              {/* Section 4: Tambahan */}
              {detailOrder.packageData?.additionalFeatures &&
                Object.values(detailOrder.packageData.additionalFeatures).some((f) => f?.active || f?.enabled) && (
                  <div style={{ background: '#F9FAFB', padding: '1rem', borderRadius: '6px', border: '1px solid #E5E7EB' }}>
                    <h4 style={{ margin: '0 0 0.8rem 0', fontSize: '0.9rem', color: '#111827' }}>Fitur Tambahan (Aktif)</h4>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                      {detailOrder.packageData.additionalFeatures.countdownTimer?.active && (
                        <div>
                          <strong style={{ display: 'block', marginBottom: '0.3rem', color: '#4B5563' }}>Countdown Timer</strong>
                          <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr auto', gap: '0.5rem', alignItems: 'center', paddingLeft: '0.5rem' }}>
                            <strong>Judul:</strong> <span>{detailOrder.packageData.additionalFeatures.countdownTimer.title || '-'}</span>{' '}
                            <CopyButton text={detailOrder.packageData.additionalFeatures.countdownTimer.title || ''} />
                            <strong>Target Tanggal:</strong> <span>{detailOrder.packageData.additionalFeatures.countdownTimer.targetDate || '-'}</span>{' '}
                            <CopyButton text={detailOrder.packageData.additionalFeatures.countdownTimer.targetDate || ''} />
                          </div>
                        </div>
                      )}

                      {detailOrder.packageData.additionalFeatures.gift?.active && (
                        <div>
                          <strong style={{ display: 'block', marginBottom: '0.3rem', color: '#4B5563' }}>Amplop Digital (Gift)</strong>
                          <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr auto', gap: '0.5rem', alignItems: 'center', paddingLeft: '0.5rem' }}>
                            <strong>Bank:</strong> <span>{detailOrder.packageData.additionalFeatures.gift.bankName || '-'}</span>{' '}
                            <CopyButton text={detailOrder.packageData.additionalFeatures.gift.bankName || ''} />
                            <strong>No. Rekening:</strong> <span>{detailOrder.packageData.additionalFeatures.gift.accountNumber || '-'}</span>{' '}
                            <CopyButton text={detailOrder.packageData.additionalFeatures.gift.accountNumber || ''} />
                            <strong>Atas Nama:</strong> <span>{detailOrder.packageData.additionalFeatures.gift.accountHolder || '-'}</span>{' '}
                            <CopyButton text={detailOrder.packageData.additionalFeatures.gift.accountHolder || ''} />
                            <strong>Alamat Fisik:</strong> <span>{detailOrder.packageData.additionalFeatures.gift.physicalAddress || '-'}</span>{' '}
                            <CopyButton text={detailOrder.packageData.additionalFeatures.gift.physicalAddress || ''} />
                            <strong>Tombol Tambahan:</strong>{' '}
                            <span>
                              {detailOrder.packageData.additionalFeatures.gift.buttons
                                ?.map((b) => `${b.label}: ${b.url}`)
                                .join(' | ') || '-'}
                            </span>{' '}
                            <CopyButton
                              text={
                                detailOrder.packageData.additionalFeatures.gift.buttons
                                  ?.map((b) => `${b.label}: ${b.url}`)
                                  .join(' | ') || ''
                              }
                            />
                          </div>
                        </div>
                      )}

                      {detailOrder.packageData.additionalFeatures.dressCode?.active && (
                        <div>
                          <strong style={{ display: 'block', marginBottom: '0.3rem', color: '#4B5563' }}>Dress Code</strong>
                          <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr auto', gap: '0.5rem', alignItems: 'center', paddingLeft: '0.5rem' }}>
                            <strong>Keterangan:</strong> <span>{detailOrder.packageData.additionalFeatures.dressCode.text || '-'}</span>{' '}
                            <CopyButton text={detailOrder.packageData.additionalFeatures.dressCode.text || ''} />
                            <strong>Warna:</strong>
                            <span style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                              {detailOrder.packageData.additionalFeatures.dressCode.colors?.length > 0
                                ? detailOrder.packageData.additionalFeatures.dressCode.colors.map((c) => (
                                    <span key={c.name} style={{ display: 'flex', alignItems: 'center', gap: '0.2rem', fontSize: '0.75rem' }}>
                                      <span style={{ width: '12px', height: '12px', borderRadius: '50%', background: c.hex, border: '1px solid #CCC' }} />
                                      {c.name}
                                    </span>
                                  ))
                                : '-'}
                            </span>
                            <CopyButton
                              text={detailOrder.packageData.additionalFeatures.dressCode.colors?.map((c) => c.name).join(', ') || ''}
                            />
                          </div>
                        </div>
                      )}

                      {detailOrder.packageData.additionalFeatures.gallery?.active && (
                        <div>
                          <strong style={{ display: 'block', marginBottom: '0.3rem', color: '#4B5563' }}>Gallery & Video Teaser</strong>
                          <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr auto', gap: '0.5rem', alignItems: 'center', paddingLeft: '0.5rem' }}>
                            <strong>Jumlah Foto:</strong>{' '}
                            <span>{detailOrder.clientPhotos?.length || detailOrder.packageData.additionalFeatures.gallery.photosCount || 0} Foto</span>{' '}
                            <span />
                            {detailOrder.clientPhotos && detailOrder.clientPhotos.length > 0 && (
                              <>
                                <strong>Daftar Foto:</strong>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                                  {detailOrder.clientPhotos.map((photo, i) => (
                                    <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                      <a
                                        href={photo.url}
                                        target="_blank"
                                        rel="noreferrer"
                                        style={{ color: '#2563EB', textDecoration: 'underline', fontSize: '0.8rem', wordBreak: 'break-all' }}
                                      >
                                        {photo.isMain ? '★ ' : ''}
                                        {photo.fileName || `Foto ${i + 1}`}
                                      </a>
                                    </div>
                                  ))}
                                </div>
                                <CopyButton text={detailOrder.clientPhotos.map((p) => p.url).join('\n')} />
                              </>
                            )}
                            <strong>Video Teaser:</strong>{' '}
                            <span>{detailOrder.packageData.additionalFeatures.gallery.videoTeaserUrl || '-'}</span>{' '}
                            <CopyButton text={detailOrder.packageData.additionalFeatures.gallery.videoTeaserUrl || ''} />
                          </div>
                        </div>
                      )}

                      {detailOrder.packageData.additionalFeatures.menuSelection?.active && (
                        <div>
                          <strong style={{ display: 'block', marginBottom: '0.3rem', color: '#4B5563' }}>Menu Selection & RSVP</strong>
                          <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr auto', gap: '0.5rem', alignItems: 'center', paddingLeft: '0.5rem' }}>
                            <strong>Opsi Menu:</strong> <span>{detailOrder.packageData.additionalFeatures.menuSelection.options || '-'}</span>{' '}
                            <CopyButton text={detailOrder.packageData.additionalFeatures.menuSelection.options || ''} />
                            <strong>Tanya Diet:</strong>{' '}
                            <span>{detailOrder.packageData.additionalFeatures.menuSelection.askDietary ? 'Ya' : 'Tidak'}</span> <span />
                            <strong>Tanya Jumlah Tamu:</strong>{' '}
                            <span>{detailOrder.packageData.additionalFeatures.menuSelection.askGuestCount ? 'Ya' : 'Tidak'}</span> <span />
                          </div>
                        </div>
                      )}

                      {detailOrder.packageData.additionalFeatures.liveStreaming?.active && (
                        <div>
                          <strong style={{ display: 'block', marginBottom: '0.3rem', color: '#4B5563' }}>Live Streaming</strong>
                          <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr auto', gap: '0.5rem', alignItems: 'center', paddingLeft: '0.5rem' }}>
                            <strong>Platform:</strong> <span>{detailOrder.packageData.additionalFeatures.liveStreaming.platform || '-'}</span>{' '}
                            <CopyButton text={detailOrder.packageData.additionalFeatures.liveStreaming.platform || ''} />
                            <strong>Tautan:</strong> <span>{detailOrder.packageData.additionalFeatures.liveStreaming.url || '-'}</span>{' '}
                            <CopyButton text={detailOrder.packageData.additionalFeatures.liveStreaming.url || ''} />
                            <strong>Waktu:</strong> <span>{detailOrder.packageData.additionalFeatures.liveStreaming.time || '-'}</span>{' '}
                            <CopyButton text={detailOrder.packageData.additionalFeatures.liveStreaming.time || ''} />
                          </div>
                        </div>
                      )}

                      {detailOrder.packageData.additionalFeatures.qrCheckin?.active && (
                        <div>
                          <strong style={{ display: 'block', marginBottom: '0.3rem', color: '#4B5563' }}>QR Code Check-in</strong>
                          <div style={{ paddingLeft: '0.5rem' }}>Aktif</div>
                        </div>
                      )}

                      {detailOrder.packageData.additionalFeatures.customDomain?.active && (
                        <div>
                          <strong style={{ display: 'block', marginBottom: '0.3rem', color: '#4B5563' }}>Custom Domain</strong>
                          <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr auto', gap: '0.5rem', alignItems: 'center', paddingLeft: '0.5rem' }}>
                            <strong>Domain:</strong> <span>{detailOrder.packageData.additionalFeatures.customDomain.domainName || '-'}</span>{' '}
                            <CopyButton text={detailOrder.packageData.additionalFeatures.customDomain.domainName || ''} />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

              {/* Section 5: Raw JSON */}
              {detailOrder.packageData && (
                <div style={{ background: '#F9FAFB', padding: '1rem', borderRadius: '6px', border: '1px solid #E5E7EB' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                    <h4 style={{ margin: 0, fontSize: '0.9rem', color: '#111827' }}>Data Lengkap (Raw JSON)</h4>
                    <CopyButton text={JSON.stringify(detailOrder.packageData, null, 2)} label="Copy JSON" />
                  </div>
                  <pre style={{ background: '#F3F4F6', padding: '1rem', borderRadius: '4px', overflowX: 'auto', fontSize: '0.75rem', margin: 0 }}>
                    {JSON.stringify(detailOrder.packageData, null, 2)}
                  </pre>
                </div>
              )}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                onClick={() => setIsDetailModalOpen(false)}
                style={{
                  padding: '0.5rem 1rem',
                  background: '#E5E7EB',
                  color: '#374151',
                  border: 'none',
                  borderRadius: '4px',
                  cursor: 'pointer',
                  fontWeight: 500,
                }}
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
