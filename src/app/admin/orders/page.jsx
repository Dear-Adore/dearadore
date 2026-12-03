'use client';

import { useState, useEffect, useMemo } from 'react';
import {
  Copy,
  Check,
  Plus,
  X,
  Link2,
  ExternalLink,
  CheckCircle2,
  SlidersHorizontal,
  MessageCircle,
  RefreshCw,
  Search,
  Trash2,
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
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      style={{
        background: 'none',
        border: 'none',
        cursor: 'pointer',
        color: copied ? '#166534' : '#64748B',
        display: 'inline-flex',
        alignItems: 'center',
        gap: '4px',
        padding: '2px',
      }}
      title="Salin"
    >
      {copied ? <Check size={13} /> : <Copy size={13} />}
      {label && <span style={{ fontSize: '12px', fontWeight: 500 }}>{copied ? 'Tersalin' : label}</span>}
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
  const text = `Halo Kak! Terima kasih sudah memesan undangan digital Dear Adore (${themeName}) via ${channelLabel}.\n\nSilakan lengkapi data undangan melalui tautan berikut:\n${formUrl}`;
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
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedOrderId, setCopiedOrderId] = useState(null);

  // Modals
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [linkData, setLinkData] = useState({ previewUrl: '', rsvpUrl: '' });

  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [detailOrder, setDetailOrder] = useState(null);

  const [isManualModalOpen, setIsManualModalOpen] = useState(false);
  const [manualForm, setManualForm] = useState(emptyManualForm);
  const [isCreatingManual, setIsCreatingManual] = useState(false);
  const [generatedOrderResult, setGeneratedOrderResult] = useState(null);

  const [editConfigOrder, setEditConfigOrder] = useState(null);
  const [editConfigForm, setEditConfigForm] = useState({
    channel: 'shopee',
    customPrice: '',
    showBill: false,
    adminNotes: '',
  });
  const [isSavingConfig, setIsSavingConfig] = useState(false);

  useEffect(() => {
    fetchAll().then((activeThemes) => {
      if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        if (params.get('new') === '1') {
          const first = activeThemes?.[0];
          setManualForm({
            ...emptyManualForm,
            themeId: first?.id || '',
            customPrice: first ? String(first.price || 0) : '',
          });
          setGeneratedOrderResult(null);
          setIsManualModalOpen(true);
          window.history.replaceState({}, '', '/admin/orders');
        }
      }
    });
  }, []);

  const fetchAll = async () => {
    setLoading(true);
    const [ordersRes, productsRes] = await Promise.all([getOrders(), getProducts()]);
    let activeThemes = [];

    if (ordersRes.success) {
      setOrders(ordersRes.data.filter((o) => normalizeOrderStatus(o.status) !== ORDER_STATUS.DRAFT));
    }
    if (productsRes.success) {
      activeThemes = productsRes.data.filter((p) => p.status === 'Aktif');
      setProducts(activeThemes);
    }

    setLoading(false);
    return activeThemes;
  };

  const tabCounts = useMemo(
    () => ({
      processing: orders.filter((o) => normalizeOrderStatus(o.status) === ORDER_STATUS.PROCESSING).length,
      awaiting_form: orders.filter((o) => normalizeOrderStatus(o.status) === ORDER_STATUS.AWAITING_FORM).length,
      completed: orders.filter((o) => normalizeOrderStatus(o.status) === ORDER_STATUS.COMPLETED).length,
      all: orders.length,
    }),
    [orders]
  );

  const currentList = useMemo(() => {
    let list =
      activeTab === 'all'
        ? orders
        : orders.filter((o) => normalizeOrderStatus(o.status) === activeTab);

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(
        (o) =>
          (o.id || '').toLowerCase().includes(q) ||
          (o.clientName || '').toLowerCase().includes(q) ||
          (o.themeName || '').toLowerCase().includes(q) ||
          (o.channel || '').toLowerCase().includes(q) ||
          (o.adminNotes || '').toLowerCase().includes(q)
      );
    }
    return list;
  }, [orders, activeTab, searchQuery]);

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
    if (!manualForm.themeId) return;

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
      setGeneratedOrderResult({
        ...res,
        fullUrl: buildManualFormUrl(res.orderId, res.accessToken),
      });
      setActiveTab('awaiting_form');
      fetchAll();
    } else {
      alert('Gagal: ' + res.error);
    }
  };

  const handleCopyOrderFormLink = (order) => {
    const url = buildManualFormUrl(order.id, order.accessToken);
    if (!url) return;
    navigator.clipboard.writeText(url);
    setCopiedOrderId(order.id);
    setTimeout(() => setCopiedOrderId(null), 1800);
  };

  const handleConfirmPaid = async (order) => {
    const nominal = Number(order.totalPrice || order.customPrice || 0);
    if (!confirm(`Tandai ${order.id} lunas Rp ${nominal.toLocaleString('id-ID')}?`)) return;

    const res = await confirmOrderPayment(order.id, nominal);
    if (res.success) fetchAll();
    else alert('Gagal: ' + res.error);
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
      alert('Gagal: ' + res.error);
    }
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
    if (confirm(`Hapus pesanan ${orderId} permanen?`)) {
      await deleteOrder(orderId);
      fetchAll();
    }
  };

  const calculateDeadline = (order) => {
    const baseDate = order.submittedAt || order.createdAt;
    if (!baseDate) return '—';
    const date = new Date(baseDate);
    date.setDate(date.getDate() + 3);
    return date.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' });
  };

  const formatRp = (val) => `Rp ${Number(val || 0).toLocaleString('id-ID')}`;

  return (
    <div className="ue-page">
      {/* HEADER */}
      <div className="ue-header">
        <div>
          <div className="ue-eyebrow">OPERASIONAL</div>
          <h1 className="ue-title">Pesanan</h1>
        </div>
        <div className="ue-actions">
          <button
            type="button"
            onClick={fetchAll}
            className="ue-icon-btn"
            title="Segarkan"
            disabled={loading}
          >
            <RefreshCw size={15} />
          </button>
          <button type="button" className="ue-btn ue-btn-primary" onClick={openCreateManualModal}>
            <Plus size={15} /> Pesanan Manual
          </button>
        </div>
      </div>

      {/* TOOLBAR: TABS + PILL SEARCH */}
      <div className="ue-toolbar">
        <div className="ue-tabs">
          {[
            { id: 'processing', label: 'Proses', count: tabCounts.processing },
            { id: 'awaiting_form', label: 'Menunggu Form', count: tabCounts.awaiting_form },
            { id: 'completed', label: 'Selesai', count: tabCounts.completed },
            { id: 'all', label: 'Semua', count: tabCounts.all },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`ue-tab ${activeTab === tab.id ? 'active' : ''}`}
            >
              <span>{tab.label}</span>
              <span className="ue-tab-count">{tab.count}</span>
            </button>
          ))}
        </div>

        <div className="ue-search-pill">
          <Search size={15} color="#64748B" />
          <input
            type="text"
            placeholder="Cari ID, klien, tema..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#94A3B8', display: 'flex' }}
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {/* TABLE */}
      <div className="ue-card">
        {loading ? (
          <div style={{ padding: '32px', textAlign: 'center', color: '#94A3B8', fontSize: '13px' }}>
            Memuat…
          </div>
        ) : currentList.length === 0 ? (
          <div style={{ padding: '32px', textAlign: 'center', color: '#94A3B8', fontSize: '13px' }}>
            Tidak ada pesanan.
          </div>
        ) : (
          <div className="ue-table-wrap">
            <table className="ue-table">
              <thead>
                <tr>
                  <th>ID & Platform</th>
                  <th>Klien</th>
                  <th>Tema</th>
                  <th>Tenggat</th>
                  <th style={{ textAlign: 'right' }}>Nominal</th>
                  <th style={{ textAlign: 'right' }}>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {currentList.map((o) => {
                  const ch = getChannelMeta(o.channel);
                  const status = normalizeOrderStatus(o.status);
                  const paid = isOrderPaid(o);
                  const isManual = o.source === 'admin_manual' || Boolean(o.accessToken);
                  const displayPrice = paid && typeof o.paidAmount === 'number' ? o.paidAmount : o.totalPrice;

                  return (
                    <tr key={o.id}>
                      <td>
                        <div className="ue-mono" style={{ fontWeight: 600, color: '#0F172A' }}>
                          {o.id}
                        </div>
                        <div style={{ display: 'flex', gap: '4px', alignItems: 'center', marginTop: '3px' }}>
                          <span
                            className="ue-pill"
                            style={{ background: ch.bg, color: ch.color, padding: '1px 7px', fontSize: '11px' }}
                          >
                            {ch.label}
                          </span>
                          {isManual && o.showBill && (
                            <span className="ue-pill ue-pill-warn" style={{ padding: '1px 7px', fontSize: '11px' }}>
                              Bill ON
                            </span>
                          )}
                        </div>
                      </td>

                      <td>
                        <div style={{ fontWeight: 600, color: o.clientName ? '#0F172A' : '#94A3B8' }}>
                          {o.clientName || 'Belum isi form'}
                        </div>
                        <div style={{ fontSize: '11.5px', color: '#64748B' }}>
                          {o.adminNotes || (o.clientWa && o.clientWa !== 'Tanpa WA' ? o.clientWa : '—')}
                        </div>
                      </td>

                      <td style={{ color: '#334155', fontWeight: 500 }}>{o.themeName || '—'}</td>

                      <td className="ue-num" style={{ color: '#64748B', fontSize: '12.5px', whiteSpace: 'nowrap' }}>
                        {status === ORDER_STATUS.AWAITING_FORM ? 'Menunggu' : calculateDeadline(o)}
                      </td>

                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div className="ue-num" style={{ fontWeight: 600, color: '#0F172A' }}>
                          {formatRp(displayPrice)}
                        </div>
                        <span
                          className={`ue-pill ${paid ? 'ue-pill-pos' : 'ue-pill-warn'}`}
                          style={{ padding: '1px 7px', fontSize: '10.5px', marginTop: '2px' }}
                        >
                          {paid ? 'Lunas' : 'Belum Bayar'}
                        </span>
                      </td>

                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                          {isManual && o.accessToken && (
                            <button
                              type="button"
                              onClick={() => handleCopyOrderFormLink(o)}
                              className="ue-btn ue-btn-sm"
                              title="Salin link form customer"
                            >
                              {copiedOrderId === o.id ? <Check size={13} color="#166534" /> : <Link2 size={13} />}
                              <span>{copiedOrderId === o.id ? 'Tersalin' : 'Link'}</span>
                            </button>
                          )}

                          {isManual && status === ORDER_STATUS.AWAITING_FORM && (
                            <button
                              type="button"
                              onClick={() => handleOpenEditConfig(o)}
                              className="ue-icon-btn"
                              style={{ width: '31px', height: '31px' }}
                              title="Atur harga & tagihan"
                            >
                              <SlidersHorizontal size={13} />
                            </button>
                          )}

                          {!paid && (
                            <button
                              type="button"
                              onClick={() => handleConfirmPaid(o)}
                              className="ue-btn ue-btn-sm"
                              style={{ borderColor: '#A7F3D0', color: '#166534', background: '#ECFDF5' }}
                            >
                              <CheckCircle2 size={13} /> Lunas
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setDetailOrder(o);
                              setIsDetailModalOpen(true);
                            }}
                            className="ue-btn ue-btn-sm"
                          >
                            Detail
                          </button>

                          {status !== ORDER_STATUS.AWAITING_FORM && (
                            <button
                              type="button"
                              onClick={() => handleOpenKirim(o)}
                              className="ue-btn ue-btn-sm ue-btn-primary"
                            >
                              {status === ORDER_STATUS.COMPLETED ? 'Edit URL' : 'Kirim'}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleCancel(o.id)}
                            className="ue-icon-btn"
                            style={{ width: '31px', height: '31px', color: '#991B1B' }}
                            title="Hapus"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ================================================================
          MODAL: BUAT PESANAN MANUAL
         ================================================================ */}
      {isManualModalOpen && (
        <div className="ue-modal-backdrop">
          <div className="ue-modal">
            <div className="ue-modal-head">
              <h3 className="ue-modal-title">
                {generatedOrderResult ? 'Tautan Pesanan' : 'Pesanan Manual'}
              </h3>
              <button
                type="button"
                onClick={() => setIsManualModalOpen(false)}
                className="ue-icon-btn"
                style={{ width: '32px', height: '32px' }}
              >
                <X size={15} />
              </button>
            </div>

            <div className="ue-modal-body">
              {generatedOrderResult ? (
                <>
                  <div className="ue-dossier">
                    <div className="ue-dossier-row">
                      <span className="ue-dossier-label">ID</span>
                      <span className="ue-dossier-val ue-mono">{generatedOrderResult.orderId}</span>
                      <span />
                    </div>
                    <div className="ue-dossier-row">
                      <span className="ue-dossier-label">Tema</span>
                      <span className="ue-dossier-val">{generatedOrderResult.order?.themeName}</span>
                      <span />
                    </div>
                    <div className="ue-dossier-row">
                      <span className="ue-dossier-label">Platform</span>
                      <span className="ue-dossier-val">
                        {getChannelMeta(generatedOrderResult.order?.channel).label}
                      </span>
                      <span />
                    </div>
                    <div className="ue-dossier-row">
                      <span className="ue-dossier-label">Harga</span>
                      <span className="ue-dossier-val ue-num">
                        {formatRp(generatedOrderResult.order?.totalPrice)}
                      </span>
                      <span />
                    </div>
                    <div className="ue-dossier-row">
                      <span className="ue-dossier-label">Tagihan Form</span>
                      <span className="ue-dossier-val">
                        {generatedOrderResult.order?.showBill ? 'Aktif (Slide 3)' : 'Mati (Lunas)'}
                      </span>
                      <span />
                    </div>
                  </div>

                  <div className="ue-field">
                    <label>Link Formulir Customer</label>
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                      <input
                        type="text"
                        readOnly
                        className="ue-input ue-mono"
                        value={generatedOrderResult.fullUrl}
                      />
                      <CopyButton text={generatedOrderResult.fullUrl} label="Salin" />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                    <a
                      href={buildWhatsAppShareUrl(
                        generatedOrderResult.order?.clientWa,
                        generatedOrderResult.order?.themeName,
                        generatedOrderResult.fullUrl,
                        getChannelMeta(generatedOrderResult.order?.channel).label
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ue-btn ue-btn-primary"
                    >
                      <MessageCircle size={14} /> Kirim WA
                    </a>
                    <a
                      href={generatedOrderResult.fullUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ue-btn"
                    >
                      <ExternalLink size={14} /> Buka Form
                    </a>
                  </div>
                </>
              ) : (
                <form
                  onSubmit={handleCreateManualOrder}
                  style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}
                >
                  <div className="ue-field">
                    <label>Platform</label>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                      {MANUAL_CHANNELS.map((ch) => {
                        const active = manualForm.channel === ch.id;
                        return (
                          <button
                            key={ch.id}
                            type="button"
                            onClick={() => setManualForm((p) => ({ ...p, channel: ch.id }))}
                            className={`ue-btn ue-btn-sm ${active ? 'ue-btn-primary' : ''}`}
                          >
                            {ch.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="ue-field">
                    <label>Tema</label>
                    <select
                      className="ue-select"
                      value={manualForm.themeId}
                      onChange={(e) => handleSelectManualTheme(e.target.value)}
                      required
                    >
                      <option value="">Pilih tema…</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.category} · Web {formatRp(p.price)})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="ue-field">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                      <label>{manualForm.showBill ? 'Harga Dasar (Rp)' : 'Harga Lunas (Rp)'}</label>
                      {selectedThemeProduct && (
                        <span style={{ fontSize: '11.5px', color: '#64748B' }}>
                          Web: {formatRp(selectedThemeProduct.price)}
                        </span>
                      )}
                    </div>
                    <input
                      type="number"
                      min="0"
                      step="500"
                      className="ue-input ue-num"
                      value={manualForm.customPrice}
                      onChange={(e) => setManualForm((p) => ({ ...p, customPrice: e.target.value }))}
                      required
                    />
                  </div>

                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '12px',
                      padding: '12px 14px',
                      borderRadius: '11px',
                      border: '1px solid #E2E8F0',
                      background: '#F8FAFC',
                      cursor: 'pointer',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: '13px', fontWeight: 600, color: '#0F172A' }}>
                        Tampilkan Slide 3 Tagihan (Bill)
                      </div>
                      <div style={{ fontSize: '11.5px', color: '#64748B', marginTop: '2px' }}>
                        {manualForm.showBill
                          ? 'ON — Belum lunas, tagihan tampil di form'
                          : 'OFF — Lunas di luar web, Slide 3 disembunyikan'}
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={manualForm.showBill}
                      onChange={(e) => setManualForm((p) => ({ ...p, showBill: e.target.checked }))}
                      style={{ width: '18px', height: '18px', accentColor: '#0F172A', flexShrink: 0 }}
                    />
                  </label>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                    <div className="ue-field">
                      <label>Nama Klien (Opsional)</label>
                      <input
                        type="text"
                        className="ue-input"
                        value={manualForm.clientName}
                        onChange={(e) => setManualForm((p) => ({ ...p, clientName: e.target.value }))}
                        placeholder="Opsional"
                      />
                    </div>
                    <div className="ue-field">
                      <label>WhatsApp (Opsional)</label>
                      <input
                        type="text"
                        className="ue-input"
                        value={manualForm.clientWa}
                        onChange={(e) => setManualForm((p) => ({ ...p, clientWa: e.target.value }))}
                        placeholder="0812…"
                      />
                    </div>
                  </div>

                  <div className="ue-field">
                    <label>Catatan / No. Pesanan (Opsional)</label>
                    <input
                      type="text"
                      className="ue-input"
                      value={manualForm.adminNotes}
                      onChange={(e) => setManualForm((p) => ({ ...p, adminNotes: e.target.value }))}
                      placeholder="Contoh: Shopee #261202AB"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={isCreatingManual}
                    className="ue-btn ue-btn-primary"
                    style={{ width: '100%', height: '42px', marginTop: '4px' }}
                  >
                    {isCreatingManual ? 'Memproses…' : 'Buat & Generate Link'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================
          MODAL: EDIT CONFIG MANUAL ORDER
         ================================================================ */}
      {editConfigOrder && (
        <div className="ue-modal-backdrop">
          <div className="ue-modal" style={{ maxWidth: '420px' }}>
            <div className="ue-modal-head">
              <h3 className="ue-modal-title">Atur {editConfigOrder.id}</h3>
              <button
                type="button"
                onClick={() => setEditConfigOrder(null)}
                className="ue-icon-btn"
                style={{ width: '32px', height: '32px' }}
              >
                <X size={15} />
              </button>
            </div>
            <form onSubmit={handleSaveEditConfig} className="ue-modal-body">
              <div className="ue-field">
                <label>Platform</label>
                <select
                  className="ue-select"
                  value={editConfigForm.channel}
                  onChange={(e) => setEditConfigForm((p) => ({ ...p, channel: e.target.value }))}
                >
                  {MANUAL_CHANNELS.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      {ch.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="ue-field">
                <label>Harga (Rp)</label>
                <input
                  type="number"
                  min="0"
                  step="500"
                  className="ue-input ue-num"
                  value={editConfigForm.customPrice}
                  onChange={(e) => setEditConfigForm((p) => ({ ...p, customPrice: e.target.value }))}
                  required
                />
              </div>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '10px 12px',
                  borderRadius: '10px',
                  border: '1px solid #E2E8F0',
                  background: '#F8FAFC',
                  cursor: 'pointer',
                  fontSize: '13px',
                  fontWeight: 500,
                }}
              >
                <span>Tampilkan Slide 3 Tagihan</span>
                <input
                  type="checkbox"
                  checked={editConfigForm.showBill}
                  onChange={(e) => setEditConfigForm((p) => ({ ...p, showBill: e.target.checked }))}
                  style={{ width: '17px', height: '17px', accentColor: '#0F172A' }}
                />
              </label>
              <div className="ue-field">
                <label>Catatan</label>
                <input
                  type="text"
                  className="ue-input"
                  value={editConfigForm.adminNotes}
                  onChange={(e) => setEditConfigForm((p) => ({ ...p, adminNotes: e.target.value }))}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button type="button" onClick={() => setEditConfigOrder(null)} className="ue-btn">
                  Batal
                </button>
                <button type="submit" disabled={isSavingConfig} className="ue-btn ue-btn-primary">
                  {isSavingConfig ? 'Menyimpan…' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================
          MODAL: KIRIM LINK LIVE & RSVP
         ================================================================ */}
      {isModalOpen && selectedOrder && (
        <div className="ue-modal-backdrop">
          <div className="ue-modal" style={{ maxWidth: '420px' }}>
            <div className="ue-modal-head">
              <h3 className="ue-modal-title">Kirim Tautan Undangan</h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="ue-icon-btn"
                style={{ width: '32px', height: '32px' }}
              >
                <X size={15} />
              </button>
            </div>
            <div className="ue-modal-body">
              <div className="ue-field">
                <label>URL Undangan Live</label>
                <input
                  type="url"
                  className="ue-input"
                  placeholder="https://nama.dearadore.site"
                  value={linkData.previewUrl}
                  onChange={(e) => setLinkData((p) => ({ ...p, previewUrl: e.target.value }))}
                />
              </div>
              <div className="ue-field">
                <label>URL Dashboard RSVP</label>
                <input
                  type="url"
                  className="ue-input"
                  placeholder="https://..."
                  value={linkData.rsvpUrl}
                  onChange={(e) => setLinkData((p) => ({ ...p, rsvpUrl: e.target.value }))}
                />
              </div>
              <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                <button type="button" onClick={() => setIsModalOpen(false)} className="ue-btn">
                  Batal
                </button>
                <button type="button" onClick={handleSaveKirim} className="ue-btn ue-btn-primary">
                  Simpan & Selesai
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================
          MODAL: DOSSIER DETAIL PESANAN
         ================================================================ */}
      {isDetailModalOpen && detailOrder && (
        <div className="ue-modal-backdrop">
          <div className="ue-modal ue-modal-lg">
            <div className="ue-modal-head">
              <div>
                <div className="ue-eyebrow" style={{ marginBottom: '2px' }}>
                  {getChannelMeta(detailOrder.channel).label} · {detailOrder.id}
                </div>
                <h3 className="ue-modal-title">{detailOrder.clientName || 'Detail Pesanan'}</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsDetailModalOpen(false)}
                className="ue-icon-btn"
                style={{ width: '32px', height: '32px' }}
              >
                <X size={15} />
              </button>
            </div>

            <div className="ue-modal-body">
              {/* Dossier 1: Kontak & Transaksi */}
              <div className="ue-dossier">
                <div className="ue-dossier-head">Ringkasan & Kontak</div>
                <div className="ue-dossier-row">
                  <span className="ue-dossier-label">Tema</span>
                  <span className="ue-dossier-val">{detailOrder.themeName}</span>
                  <CopyButton text={detailOrder.themeName} />
                </div>
                <div className="ue-dossier-row">
                  <span className="ue-dossier-label">Nominal</span>
                  <span className="ue-dossier-val ue-num">
                    {formatRp(
                      isOrderPaid(detailOrder) && typeof detailOrder.paidAmount === 'number'
                        ? detailOrder.paidAmount
                        : detailOrder.totalPrice
                    )}{' '}
                    ({isOrderPaid(detailOrder) ? 'Lunas' : 'Belum Bayar'})
                  </span>
                  <span />
                </div>
                <div className="ue-dossier-row">
                  <span className="ue-dossier-label">WhatsApp</span>
                  <span className="ue-dossier-val">{detailOrder.clientWa || '—'}</span>
                  <CopyButton text={detailOrder.clientWa || ''} />
                </div>
                {detailOrder.clientEmail && detailOrder.clientEmail !== 'Tanpa Email' && (
                  <div className="ue-dossier-row">
                    <span className="ue-dossier-label">Email</span>
                    <span className="ue-dossier-val">{detailOrder.clientEmail}</span>
                    <CopyButton text={detailOrder.clientEmail} />
                  </div>
                )}
                {detailOrder.adminNotes && (
                  <div className="ue-dossier-row">
                    <span className="ue-dossier-label">Catatan</span>
                    <span className="ue-dossier-val">{detailOrder.adminNotes}</span>
                    <CopyButton text={detailOrder.adminNotes} />
                  </div>
                )}
                {detailOrder.accessToken && (
                  <div className="ue-dossier-row">
                    <span className="ue-dossier-label">Link Form</span>
                    <span className="ue-dossier-val ue-mono" style={{ fontSize: '11.5px' }}>
                      {buildManualFormUrl(detailOrder.id, detailOrder.accessToken)}
                    </span>
                    <CopyButton text={buildManualFormUrl(detailOrder.id, detailOrder.accessToken)} />
                  </div>
                )}
              </div>

              {/* Dossier 2: Data Esensial */}
              {detailOrder.packageData?.essentialFeatures ? (
                <div className="ue-dossier">
                  <div className="ue-dossier-head">Data Acara</div>
                  <div className="ue-dossier-row">
                    <span className="ue-dossier-label">Nama Acara</span>
                    <span className="ue-dossier-val">
                      {detailOrder.packageData.essentialFeatures.acara?.eventName}
                    </span>
                    <CopyButton text={detailOrder.packageData.essentialFeatures.acara?.eventName} />
                  </div>
                  <div className="ue-dossier-row">
                    <span className="ue-dossier-label">Jenis</span>
                    <span className="ue-dossier-val">
                      {detailOrder.packageData.essentialFeatures.acara?.eventType}
                    </span>
                    <CopyButton text={detailOrder.packageData.essentialFeatures.acara?.eventType} />
                  </div>
                  <div className="ue-dossier-row">
                    <span className="ue-dossier-label">Pemilik Acara</span>
                    <span className="ue-dossier-val">
                      {detailOrder.packageData.essentialFeatures.acara?.eventHosts?.join(' & ')}
                    </span>
                    <CopyButton
                      text={detailOrder.packageData.essentialFeatures.acara?.eventHosts?.join(' & ')}
                    />
                  </div>
                  <div className="ue-dossier-row">
                    <span className="ue-dossier-label">Sapaan</span>
                    <span className="ue-dossier-val">
                      {detailOrder.packageData.essentialFeatures.pesanUndangan?.guestGreetingFormat}
                    </span>
                    <CopyButton
                      text={detailOrder.packageData.essentialFeatures.pesanUndangan?.guestGreetingFormat}
                    />
                  </div>
                  <div className="ue-dossier-row">
                    <span className="ue-dossier-label">Kutipan</span>
                    <span className="ue-dossier-val">
                      {detailOrder.packageData.essentialFeatures.pesanUndangan?.quotesMessage}
                    </span>
                    <CopyButton
                      text={detailOrder.packageData.essentialFeatures.pesanUndangan?.quotesMessage}
                    />
                  </div>
                  <div className="ue-dossier-row">
                    <span className="ue-dossier-label">Jadwal</span>
                    <span className="ue-dossier-val">
                      {detailOrder.packageData.essentialFeatures.detailAcara?.eventDate} ·{' '}
                      {detailOrder.packageData.essentialFeatures.detailAcara?.eventTime}
                    </span>
                    <CopyButton
                      text={`${detailOrder.packageData.essentialFeatures.detailAcara?.eventDate} ${detailOrder.packageData.essentialFeatures.detailAcara?.eventTime}`}
                    />
                  </div>
                  <div className="ue-dossier-row">
                    <span className="ue-dossier-label">Venue</span>
                    <span className="ue-dossier-val">
                      {detailOrder.packageData.essentialFeatures.detailAcara?.eventVenue}
                    </span>
                    <CopyButton
                      text={detailOrder.packageData.essentialFeatures.detailAcara?.eventVenue}
                    />
                  </div>
                  <div className="ue-dossier-row">
                    <span className="ue-dossier-label">Alamat</span>
                    <span className="ue-dossier-val">
                      {detailOrder.packageData.essentialFeatures.detailAcara?.eventAddress}
                    </span>
                    <CopyButton
                      text={detailOrder.packageData.essentialFeatures.detailAcara?.eventAddress}
                    />
                  </div>
                  <div className="ue-dossier-row">
                    <span className="ue-dossier-label">Maps</span>
                    <span className="ue-dossier-val">
                      {detailOrder.packageData.essentialFeatures.detailAcara?.eventMapsUrl}
                    </span>
                    <CopyButton
                      text={detailOrder.packageData.essentialFeatures.detailAcara?.eventMapsUrl}
                    />
                  </div>
                  <div className="ue-dossier-row">
                    <span className="ue-dossier-label">Musik</span>
                    <span className="ue-dossier-val">
                      {detailOrder.packageData.essentialFeatures.musik?.linkUrl ||
                        `${detailOrder.packageData.essentialFeatures.musik?.title} - ${detailOrder.packageData.essentialFeatures.musik?.artist}`}
                    </span>
                    <CopyButton
                      text={
                        detailOrder.packageData.essentialFeatures.musik?.linkUrl ||
                        `${detailOrder.packageData.essentialFeatures.musik?.title} - ${detailOrder.packageData.essentialFeatures.musik?.artist}`
                      }
                    />
                  </div>
                  {detailOrder.packageData.videoUrl && (
                    <div className="ue-dossier-row">
                      <span className="ue-dossier-label">Video</span>
                      <span className="ue-dossier-val">{detailOrder.packageData.videoUrl}</span>
                      <CopyButton text={detailOrder.packageData.videoUrl} />
                    </div>
                  )}
                </div>
              ) : (
                <div className="ue-dossier">
                  <span style={{ color: '#64748B', fontSize: '12.5px' }}>
                    Formulir belum diisi oleh klien.
                  </span>
                </div>
              )}

              {/* Dossier 3: Fitur Tambahan Aktif */}
              {detailOrder.packageData?.additionalFeatures &&
                Object.values(detailOrder.packageData.additionalFeatures).some(
                  (f) => f?.active || f?.enabled
                ) && (
                  <div className="ue-dossier">
                    <div className="ue-dossier-head">Fitur Tambahan</div>

                    {detailOrder.packageData.additionalFeatures.countdownTimer?.active && (
                      <div className="ue-dossier-row">
                        <span className="ue-dossier-label">Countdown</span>
                        <span className="ue-dossier-val">
                          {detailOrder.packageData.additionalFeatures.countdownTimer.title} ·{' '}
                          {detailOrder.packageData.additionalFeatures.countdownTimer.targetDate}
                        </span>
                        <CopyButton
                          text={detailOrder.packageData.additionalFeatures.countdownTimer.targetDate || ''}
                        />
                      </div>
                    )}

                    {detailOrder.packageData.additionalFeatures.gift?.active && (
                      <div className="ue-dossier-row">
                        <span className="ue-dossier-label">Amplop</span>
                        <span className="ue-dossier-val">
                          {detailOrder.packageData.additionalFeatures.gift.bankName}{' '}
                          {detailOrder.packageData.additionalFeatures.gift.accountNumber} a.n{' '}
                          {detailOrder.packageData.additionalFeatures.gift.accountHolder}
                          {detailOrder.packageData.additionalFeatures.gift.physicalAddress
                            ? ` · Alamat: ${detailOrder.packageData.additionalFeatures.gift.physicalAddress}`
                            : ''}
                        </span>
                        <CopyButton
                          text={`${detailOrder.packageData.additionalFeatures.gift.bankName} ${detailOrder.packageData.additionalFeatures.gift.accountNumber} ${detailOrder.packageData.additionalFeatures.gift.accountHolder}`}
                        />
                      </div>
                    )}

                    {detailOrder.packageData.additionalFeatures.dressCode?.active && (
                      <div className="ue-dossier-row">
                        <span className="ue-dossier-label">Dress Code</span>
                        <span className="ue-dossier-val">
                          {detailOrder.packageData.additionalFeatures.dressCode.text} (
                          {detailOrder.packageData.additionalFeatures.dressCode.colors
                            ?.map((c) => c.name)
                            .join(', ') || '—'}
                          )
                        </span>
                        <CopyButton
                          text={detailOrder.packageData.additionalFeatures.dressCode.text || ''}
                        />
                      </div>
                    )}

                    {detailOrder.packageData.additionalFeatures.gallery?.active && (
                      <div className="ue-dossier-row">
                        <span className="ue-dossier-label">Galeri</span>
                        <span className="ue-dossier-val">
                          {detailOrder.clientPhotos?.length || 0} foto
                          {detailOrder.clientPhotos?.length > 0 && (
                            <span style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '4px' }}>
                              {detailOrder.clientPhotos.map((photo, i) => (
                                <a
                                  key={i}
                                  href={photo.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  style={{ color: '#0F172A', textDecoration: 'underline', fontSize: '12px' }}
                                >
                                  {photo.isMain ? 'Utama' : `Foto ${i + 1}`}
                                </a>
                              ))}
                            </span>
                          )}
                        </span>
                        <CopyButton
                          text={detailOrder.clientPhotos?.map((p) => p.url).join('\n') || ''}
                        />
                      </div>
                    )}

                    {detailOrder.packageData.additionalFeatures.menuSelection?.active && (
                      <div className="ue-dossier-row">
                        <span className="ue-dossier-label">Menu</span>
                        <span className="ue-dossier-val">
                          {detailOrder.packageData.additionalFeatures.menuSelection.options || '—'}
                        </span>
                        <CopyButton
                          text={detailOrder.packageData.additionalFeatures.menuSelection.options || ''}
                        />
                      </div>
                    )}

                    {detailOrder.packageData.additionalFeatures.liveStreaming?.active && (
                      <div className="ue-dossier-row">
                        <span className="ue-dossier-label">Streaming</span>
                        <span className="ue-dossier-val">
                          {detailOrder.packageData.additionalFeatures.liveStreaming.platform}:{' '}
                          {detailOrder.packageData.additionalFeatures.liveStreaming.url}
                        </span>
                        <CopyButton
                          text={detailOrder.packageData.additionalFeatures.liveStreaming.url || ''}
                        />
                      </div>
                    )}

                    {detailOrder.packageData.additionalFeatures.qrCheckin?.active && (
                      <div className="ue-dossier-row">
                        <span className="ue-dossier-label">QR Check-in</span>
                        <span className="ue-dossier-val">Aktif</span>
                        <span />
                      </div>
                    )}

                    {detailOrder.packageData.additionalFeatures.customDomain?.active && (
                      <div className="ue-dossier-row">
                        <span className="ue-dossier-label">Domain</span>
                        <span className="ue-dossier-val">
                          {detailOrder.packageData.additionalFeatures.customDomain.domainName}
                        </span>
                        <CopyButton
                          text={detailOrder.packageData.additionalFeatures.customDomain.domainName || ''}
                        />
                      </div>
                    )}
                  </div>
                )}

              {detailOrder.packageData && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <CopyButton
                    text={JSON.stringify(detailOrder.packageData, null, 2)}
                    label="Salin JSON mentah"
                  />
                  <button
                    type="button"
                    onClick={() => setIsDetailModalOpen(false)}
                    className="ue-btn"
                  >
                    Tutup
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
