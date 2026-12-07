'use client';

import { useState, useEffect, useMemo } from 'react';
import { Plus, X, Edit2, Trash2, RefreshCw, Search, ExternalLink } from 'lucide-react';
import { addProduct, updateProduct, getProducts, deleteProduct } from '../../actions/adminActions';
import { colorOptions } from '../../../data/katalogData';
import { DEFAULT_TIER_PRICING, TIER_KEYS } from '../../../lib/pricingEngine';
import { AdoreCache } from '../../../lib/adoreCache';

const GLOBAL_FEATURES = [
  'Video',
  'Countdown Timer',
  'Dress Code',
  'Gallery',
  'Amplop Digital',
  'Menu Selection',
  'Live Streaming',
  'QR Code Check-in',
  'Custom Domain .com',
];

const AVAILABLE_TAGS = ['Wedding', 'Birthday', 'Pawiwahan', 'Mepandes', 'Ceremony'];

const emptyProductForm = {
  id: '',
  status: 'Aktif',
  name: '',
  category: 'Basic',
  useCustomPrice: false,
  customPrice: '',
  customOriginalPrice: '',
  previewImage: '',
  videoUrl: '',
  previewUrl: '',
  features: [],
  tags: [],
  colors: [],
};

export default function CatalogManagerPage() {
  const [products, setProducts] = useState([]);
  const [tierPricing, setTierPricing] = useState(DEFAULT_TIER_PRICING);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [tierFilter, setTierFilter] = useState('all');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [formData, setFormData] = useState(emptyProductForm);

  useEffect(() => {
    fetchProducts();
  }, []);

  const fetchProducts = async () => {
    setLoading(true);
    const res = await getProducts();
    if (res.success) {
      setProducts(res.data);
      if (res.tierPricing) setTierPricing(res.tierPricing);
    }
    setLoading(false);
  };

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (tierFilter !== 'all' && p.category !== tierFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          (p.name || '').toLowerCase().includes(q) ||
          (p.tags || []).some((t) => t.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [products, tierFilter, searchQuery]);

  const toggleItem = (field, item) => {
    setFormData((prev) => ({
      ...prev,
      [field]: prev[field].includes(item)
        ? prev[field].filter((i) => i !== item)
        : [...prev[field], item],
    }));
  };

  const openAddModal = () => {
    const defTier = tierPricing.Basic || DEFAULT_TIER_PRICING.Basic;
    setFormData({
      ...emptyProductForm,
      customPrice: String(defTier.price),
      customOriginalPrice: String(defTier.originalPrice),
    });
    setIsModalOpen(true);
  };

  const openEditModal = (p) => {
    const cat = p.category || 'Basic';
    const defTier = tierPricing[cat] || DEFAULT_TIER_PRICING[cat] || DEFAULT_TIER_PRICING.Basic;
    setFormData({
      id: p.id,
      status: p.status || 'Aktif',
      name: p.name || '',
      category: cat,
      useCustomPrice: Boolean(p.useCustomPrice),
      customPrice: String(p.useCustomPrice ? p.price : defTier.price),
      customOriginalPrice: String(p.useCustomPrice ? p.originalPrice || 0 : defTier.originalPrice || 0),
      previewImage: p.previewImage || '',
      videoUrl: p.videoUrl || '',
      previewUrl: p.previewUrl || '',
      features: p.features || [],
      tags: p.tags || [],
      colors: p.colors || [],
    });
    setIsModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!formData.name) return;

    const cat = formData.category || 'Basic';
    const tierCfg = tierPricing[cat] || DEFAULT_TIER_PRICING[cat] || DEFAULT_TIER_PRICING.Basic;
    const effectivePrice = formData.useCustomPrice
      ? parseInt(formData.customPrice, 10) || 0
      : tierCfg.price;
    const overridePayload = {
      useCustomPrice: Boolean(formData.useCustomPrice),
      customPrice: parseInt(formData.customPrice, 10) || 0,
      originalPrice: parseInt(formData.customOriginalPrice, 10) || 0,
    };

    setIsSaving(true);
    const res = formData.id
      ? await updateProduct(
          formData.id,
          formData.name,
          cat,
          effectivePrice,
          formData.status,
          formData.previewImage,
          formData.videoUrl,
          formData.previewUrl,
          formData.features,
          formData.tags,
          formData.colors,
          overridePayload
        )
      : await addProduct(
          formData.name,
          cat,
          effectivePrice,
          formData.previewImage,
          formData.videoUrl,
          formData.previewUrl,
          formData.features,
          formData.tags,
          formData.colors,
          overridePayload
        );
    setIsSaving(false);

    if (res.success) {
      AdoreCache.clear('katalog_products_v2');
      AdoreCache.clear('katalog_products_v3');
      AdoreCache.clear('katalog_products_v4');
      setIsModalOpen(false);
      fetchProducts();
    } else {
      alert('Gagal menyimpan: ' + res.error);
    }
  };

  const handleDelete = async (id, name) => {
    if (!confirm(`Hapus produk "${name}"?`)) return;
    const res = await deleteProduct(id);
    if (res.success) {
      AdoreCache.clear('katalog_products_v2');
      AdoreCache.clear('katalog_products_v3');
      AdoreCache.clear('katalog_products_v4');
      fetchProducts();
    } else {
      alert('Gagal menghapus: ' + res.error);
    }
  };

  const activeModalTier = tierPricing[formData.category] || DEFAULT_TIER_PRICING.Basic;

  return (
    <div className="ue-page">
      {/* HEADER */}
      <div className="ue-header">
        <div>
          <div className="ue-eyebrow">OPERASIONAL</div>
          <h1 className="ue-title">Katalog Tema</h1>
        </div>
        <div className="ue-actions">
          <button
            type="button"
            className="ue-icon-btn"
            onClick={fetchProducts}
            title="Segarkan"
            disabled={loading}
          >
            <RefreshCw size={15} />
          </button>
          <button type="button" className="ue-btn ue-btn-primary" onClick={openAddModal}>
            <Plus size={15} /> Tema Baru
          </button>
        </div>
      </div>

      {/* TOOLBAR */}
      <div className="ue-toolbar">
        <div className="ue-tabs">
          {['all', ...TIER_KEYS].map((tier) => (
            <button
              key={tier}
              type="button"
              onClick={() => setTierFilter(tier)}
              className={`ue-tab ${tierFilter === tier ? 'active' : ''}`}
            >
              {tier === 'all' ? 'Semua' : tier}
            </button>
          ))}
        </div>

        <div className="ue-search-pill">
          <Search size={15} color="#64748B" />
          <input
            type="text"
            placeholder="Cari tema atau tag..."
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
        ) : filteredProducts.length === 0 ? (
          <div style={{ padding: '32px', textAlign: 'center', color: '#94A3B8', fontSize: '13px' }}>
            Tidak ada tema.
          </div>
        ) : (
          <div className="ue-table-wrap">
            <table className="ue-table">
              <thead>
                <tr>
                  <th>Tema</th>
                  <th>Tier</th>
                  <th>Tag</th>
                  <th style={{ textAlign: 'right' }}>Harga Web</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {filteredProducts.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <div style={{ fontWeight: 600, color: '#0F172A' }}>{p.name}</div>
                      <div className="ue-mono" style={{ fontSize: '11px', color: '#94A3B8' }}>
                        {p.id.slice(0, 8)}
                      </div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                        <span className="ue-pill ue-pill-neutral">{p.category}</span>
                        {p.useCustomPrice && (
                          <span className="ue-pill ue-pill-warn" style={{ fontSize: '10.5px', padding: '1px 6px' }}>
                            Override
                          </span>
                        )}
                      </div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                        {(p.tags || []).length > 0 ? (
                          p.tags.map((t) => (
                            <span
                              key={t}
                              style={{
                                fontSize: '11px',
                                color: '#475569',
                                background: '#F8FAFC',
                                border: '1px solid #E2E8F0',
                                borderRadius: '6px',
                                padding: '1px 6px',
                              }}
                            >
                              {t}
                            </span>
                          ))
                        ) : (
                          <span style={{ color: '#94A3B8', fontSize: '12px' }}>—</span>
                        )}
                      </div>
                    </td>
                    <td className="ue-num" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <div style={{ fontWeight: 600 }}>
                        Rp {Number(p.price || 0).toLocaleString('id-ID')}
                      </div>
                      {p.hasDiscount && (
                        <div style={{ fontSize: '11px', color: '#94A3B8' }}>
                          <span style={{ textDecoration: 'line-through' }}>
                            Rp {Number(p.originalPrice).toLocaleString('id-ID')}
                          </span>{' '}
                          <span style={{ color: '#991B1B', fontWeight: 600 }}>-{p.discountPercent}%</span>
                        </div>
                      )}
                    </td>
                    <td>
                      <span
                        className={`ue-pill ${
                          p.status === 'Aktif' ? 'ue-pill-pos' : 'ue-pill-neutral'
                        }`}
                      >
                        {p.status}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                        {p.previewUrl && (
                          <a
                            href={p.previewUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="ue-icon-btn"
                            style={{ width: '31px', height: '31px' }}
                            title="Buka Demo"
                          >
                            <ExternalLink size={13} />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditModal(p)}
                          className="ue-btn ue-btn-sm"
                        >
                          <Edit2 size={12} /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(p.id, p.name)}
                          className="ue-icon-btn"
                          style={{ width: '31px', height: '31px', color: '#991B1B' }}
                          title="Hapus"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* UNIFIED ADD / EDIT MODAL */}
      {isModalOpen && (
        <div className="ue-modal-backdrop">
          <div className="ue-modal">
            <div className="ue-modal-head">
              <h3 className="ue-modal-title">
                {formData.id ? `Edit ${formData.name}` : 'Tema Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="ue-icon-btn"
                style={{ width: '32px', height: '32px' }}
              >
                <X size={15} />
              </button>
            </div>

            <form onSubmit={handleSave} className="ue-modal-body">
              <div style={{ display: 'grid', gridTemplateColumns: formData.id ? '1fr 130px' : '1fr', gap: '10px' }}>
                <div className="ue-field">
                  <label>Nama Tema</label>
                  <input
                    type="text"
                    className="ue-input"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="Royal Elegance"
                    required
                  />
                </div>
                {formData.id && (
                  <div className="ue-field">
                    <label>Status</label>
                    <select
                      className="ue-select"
                      value={formData.status}
                      onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                    >
                      <option value="Aktif">Aktif</option>
                      <option value="Draft">Draft</option>
                      <option value="Arsip">Arsip</option>
                    </select>
                  </div>
                )}
              </div>

              <div className="ue-field">
                <label>Tier</label>
                <select
                  className="ue-select"
                  value={formData.category}
                  onChange={(e) => {
                    const cat = e.target.value;
                    const tCfg = tierPricing[cat] || DEFAULT_TIER_PRICING[cat] || DEFAULT_TIER_PRICING.Basic;
                    setFormData((prev) => ({
                      ...prev,
                      category: cat,
                      customPrice: prev.useCustomPrice ? prev.customPrice : String(tCfg.price),
                      customOriginalPrice: prev.useCustomPrice
                        ? prev.customOriginalPrice
                        : String(tCfg.originalPrice),
                    }));
                  }}
                >
                  {TIER_KEYS.map((tk) => {
                    const tc = tierPricing[tk] || DEFAULT_TIER_PRICING[tk];
                    return (
                      <option key={tk} value={tk}>
                        {tk} (Rp {Number(tc.price).toLocaleString('id-ID')}
                        {tc.originalPrice > tc.price
                          ? ` · Coret Rp ${Number(tc.originalPrice).toLocaleString('id-ID')}`
                          : ''}
                        )
                      </option>
                    );
                  })}
                </select>
              </div>

              {/* OVERRIDE HARGA PER PRODUK */}
              <div
                style={{
                  border: '1px solid #E2E8F0',
                  borderRadius: '11px',
                  padding: '11px 13px',
                  background: '#F8FAFC',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                }}
              >
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    cursor: 'pointer',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '12.5px', fontWeight: 600, color: '#0F172A' }}>
                      Override Harga Khusus Tema Ini
                    </div>
                    <div style={{ fontSize: '11px', color: '#64748B' }}>
                      {formData.useCustomPrice
                        ? 'Aktif — menggunakan harga khusus di bawah'
                        : `Mati — otomatis ikut Tier ${formData.category} (Rp ${Number(activeModalTier.price).toLocaleString('id-ID')})`}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={formData.useCustomPrice}
                    onChange={(e) =>
                      setFormData((prev) => ({ ...prev, useCustomPrice: e.target.checked }))
                    }
                    style={{ width: '17px', height: '17px', accentColor: '#0F172A' }}
                  />
                </label>

                {formData.useCustomPrice && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                    <div className="ue-field">
                      <label>Harga Coret (Rp)</label>
                      <input
                        type="number"
                        min="0"
                        step="1000"
                        className="ue-input ue-num"
                        value={formData.customOriginalPrice}
                        onChange={(e) =>
                          setFormData({ ...formData, customOriginalPrice: e.target.value })
                        }
                        placeholder="0 = tanpa coret"
                      />
                    </div>
                    <div className="ue-field">
                      <label>Harga Jual Khusus (Rp)</label>
                      <input
                        type="number"
                        min="0"
                        step="1000"
                        className="ue-input ue-num"
                        value={formData.customPrice}
                        onChange={(e) => setFormData({ ...formData, customPrice: e.target.value })}
                        required={formData.useCustomPrice}
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="ue-field">
                <label>URL Thumbnail</label>
                <input
                  type="url"
                  className="ue-input"
                  value={formData.previewImage}
                  onChange={(e) => setFormData({ ...formData, previewImage: e.target.value })}
                  placeholder="https://..."
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div className="ue-field">
                  <label>URL Video Mockup (Opsional)</label>
                  <input
                    type="url"
                    className="ue-input"
                    value={formData.videoUrl}
                    onChange={(e) => setFormData({ ...formData, videoUrl: e.target.value })}
                    placeholder="https://..."
                  />
                </div>
                <div className="ue-field">
                  <label>URL Demo Live</label>
                  <input
                    type="url"
                    className="ue-input"
                    value={formData.previewUrl}
                    onChange={(e) => setFormData({ ...formData, previewUrl: e.target.value })}
                    placeholder="https://..."
                  />
                </div>
              </div>

              <div className="ue-field">
                <label>Tag Acara</label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {AVAILABLE_TAGS.map((tag) => {
                    const active = formData.tags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => toggleItem('tags', tag)}
                        className={`ue-btn ue-btn-sm ${active ? 'ue-btn-primary' : ''}`}
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="ue-field">
                <label>Warna</label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  {colorOptions.map((opt) => {
                    const active = formData.colors.includes(opt.key);
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        title={opt.label}
                        onClick={() => toggleItem('colors', opt.key)}
                        style={{
                          width: '24px',
                          height: '24px',
                          borderRadius: '50%',
                          background: opt.hex,
                          border: active ? '2px solid #0F172A' : '1px solid #CBD5E1',
                          outline: active ? '2px solid #FFFFFF' : 'none',
                          outlineOffset: '-4px',
                          cursor: 'pointer',
                          padding: 0,
                        }}
                      />
                    );
                  })}
                </div>
              </div>

              <div className="ue-field">
                <label>Fitur Tema</label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {GLOBAL_FEATURES.map((feat) => {
                    const active = formData.features.includes(feat);
                    return (
                      <button
                        key={feat}
                        type="button"
                        onClick={() => toggleItem('features', feat)}
                        className={`ue-btn ue-btn-sm ${active ? 'ue-btn-primary' : ''}`}
                      >
                        {feat}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="submit"
                disabled={isSaving}
                className="ue-btn ue-btn-primary"
                style={{ width: '100%', height: '42px', marginTop: '4px' }}
              >
                {isSaving ? 'Menyimpan…' : 'Simpan Tema'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
