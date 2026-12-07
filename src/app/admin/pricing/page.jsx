'use client';

import { useState, useEffect } from 'react';
import { Plus, X, RefreshCw, Check } from 'lucide-react';
import {
  addPromocode,
  getPromocodes,
  getTierPricing,
  updateTierPricing,
} from '../../actions/adminActions';
import { DEFAULT_TIER_PRICING, TIER_KEYS } from '../../../lib/pricingEngine';
import { AdoreCache } from '../../../lib/adoreCache';

const emptyPromo = {
  code: '',
  promoType: 'percentage',
  discountPercent: '',
  discountAmount: '',
  maxDiscountAmount: '',
  quota: '',
  assignedEmail: '',
};

export default function PricingEnginePage() {
  const [tierConfig, setTierConfig] = useState(DEFAULT_TIER_PRICING);
  const [savingTiers, setSavingTiers] = useState(false);
  const [tierSaved, setTierSaved] = useState(false);

  const [promos, setPromos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [promoFormData, setPromoFormData] = useState(emptyPromo);

  useEffect(() => {
    fetchAll();
  }, []);

  const fetchAll = async () => {
    setLoading(true);
    const [tierRes, promoRes] = await Promise.all([getTierPricing(), getPromocodes()]);
    if (tierRes.success && tierRes.data) setTierConfig(tierRes.data);
    if (promoRes.success) setPromos(promoRes.data);
    setLoading(false);
  };

  const handleTierField = (tier, field, val) => {
    setTierConfig((prev) => ({
      ...prev,
      [tier]: {
        ...prev[tier],
        [field]: val,
      },
    }));
  };

  const handleSaveTiers = async (e) => {
    e.preventDefault();
    setSavingTiers(true);
    const res = await updateTierPricing(tierConfig);
    setSavingTiers(false);

    if (res.success) {
      setTierConfig(res.data);
      AdoreCache.clear('katalog_products_v2');
      AdoreCache.clear('katalog_products_v3');
      AdoreCache.clear('katalog_products_v4');
      setTierSaved(true);
      setTimeout(() => setTierSaved(false), 2000);
    } else {
      alert('Gagal menyimpan: ' + res.error);
    }
  };

  const handleAddPromo = async (e) => {
    e.preventDefault();
    if (!promoFormData.code) return;

    const res = await addPromocode(
      promoFormData.code,
      promoFormData.promoType,
      parseInt(promoFormData.discountPercent, 10) || 0,
      parseInt(promoFormData.discountAmount, 10) || 0,
      parseInt(promoFormData.maxDiscountAmount, 10) || 0,
      parseInt(promoFormData.quota, 10) || 1,
      promoFormData.assignedEmail || ''
    );
    if (res.success) {
      setIsModalOpen(false);
      setPromoFormData(emptyPromo);
      fetchAll();
    } else {
      alert('Gagal: ' + res.error);
    }
  };

  return (
    <div className="ue-page">
      <div className="ue-header">
        <div>
          <div className="ue-eyebrow">OPERASIONAL</div>
          <h1 className="ue-title">Harga & Promo</h1>
        </div>
        <div className="ue-actions">
          <button
            type="button"
            className="ue-icon-btn"
            onClick={fetchAll}
            title="Segarkan"
            disabled={loading}
          >
            <RefreshCw size={15} />
          </button>
          <button
            type="button"
            className="ue-btn ue-btn-primary"
            onClick={() => setIsModalOpen(true)}
          >
            <Plus size={15} /> Promo Baru
          </button>
        </div>
      </div>

      {/* SECTION 1: HARGA TIER & DISKON CORET */}
      <form onSubmit={handleSaveTiers} className="ue-card">
        <div className="ue-card-head">
          <h2 className="ue-card-title">Harga Tier & Diskon Coret</h2>
          <button type="submit" disabled={savingTiers} className="ue-btn ue-btn-sm ue-btn-primary">
            {tierSaved ? (
              <>
                <Check size={13} /> Tersimpan
              </>
            ) : savingTiers ? (
              'Menyimpan…'
            ) : (
              'Simpan Tier'
            )}
          </button>
        </div>

        <div className="ue-table-wrap">
          <table className="ue-table">
            <thead>
              <tr>
                <th>Tier</th>
                <th>Harga Coret / Normal (Rp)</th>
                <th>Harga Jual Aktif (Rp)</th>
                <th>Status Diskon</th>
              </tr>
            </thead>
            <tbody>
              {TIER_KEYS.map((tier) => {
                const orig = Number(tierConfig?.[tier]?.originalPrice) || 0;
                const sale = Number(tierConfig?.[tier]?.price) || 0;
                const pct = orig > sale && orig > 0 ? Math.round(((orig - sale) / orig) * 100) : 0;

                return (
                  <tr key={tier}>
                    <td style={{ fontWeight: 600 }}>{tier}</td>
                    <td style={{ maxWidth: '200px' }}>
                      <input
                        type="number"
                        min="0"
                        step="1000"
                        className="ue-input ue-num"
                        style={{ height: '36px' }}
                        value={tierConfig?.[tier]?.originalPrice ?? ''}
                        onChange={(e) => handleTierField(tier, 'originalPrice', e.target.value)}
                        placeholder="0 = tanpa coret"
                      />
                    </td>
                    <td style={{ maxWidth: '200px' }}>
                      <input
                        type="number"
                        min="0"
                        step="1000"
                        className="ue-input ue-num"
                        style={{ height: '36px' }}
                        value={tierConfig?.[tier]?.price ?? ''}
                        onChange={(e) => handleTierField(tier, 'price', e.target.value)}
                        required
                      />
                    </td>
                    <td>
                      {pct > 0 ? (
                        <span className="ue-pill ue-pill-neg ue-num">Hemat {pct}%</span>
                      ) : (
                        <span className="ue-pill ue-pill-neutral">Harga Normal</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div
          style={{
            padding: '12px 20px',
            borderTop: '1px solid #F1F5F9',
            background: '#F8FAFC',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            flexWrap: 'wrap',
          }}
        >
          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '12.5px',
              fontWeight: 500,
              color: '#334155',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={Boolean(tierConfig.allowPromoOnDiscounted)}
              onChange={(e) =>
                setTierConfig((prev) => ({
                  ...prev,
                  allowPromoOnDiscounted: e.target.checked,
                }))
              }
              style={{ width: '16px', height: '16px', accentColor: '#0F172A' }}
            />
            <span>Izinkan kode promo digabung di atas tema diskon coret</span>
          </label>
          <span style={{ fontSize: '11.5px', color: '#64748B' }}>
            Bisa di-override per tema di menu Katalog
          </span>
        </div>
      </form>

      {/* SECTION 2: KODE PROMO */}
      <div className="ue-card">
        <div className="ue-card-head">
          <h2 className="ue-card-title">Kode Promo</h2>
        </div>

        {loading ? (
          <div style={{ padding: '32px', textAlign: 'center', color: '#94A3B8', fontSize: '13px' }}>
            Memuat…
          </div>
        ) : promos.length === 0 ? (
          <div style={{ padding: '32px', textAlign: 'center', color: '#94A3B8', fontSize: '13px' }}>
            Belum ada kode promo.
          </div>
        ) : (
          <div className="ue-table-wrap">
            <table className="ue-table">
              <thead>
                <tr>
                  <th>Kode</th>
                  <th>Skema</th>
                  <th>Potongan</th>
                  <th style={{ textAlign: 'right' }}>Pemakaian</th>
                  <th>Target</th>
                </tr>
              </thead>
              <tbody>
                {promos.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <strong className="ue-mono" style={{ fontSize: '13px' }}>
                        {p.code}
                      </strong>
                    </td>
                    <td>
                      <span className="ue-pill ue-pill-neutral">
                        {p.promoType === 'fixed'
                          ? 'Nominal'
                          : p.promoType === 'percentage_capped'
                          ? 'Persen + Batas'
                          : 'Persentase'}
                      </span>
                    </td>
                    <td className="ue-num" style={{ fontWeight: 600 }}>
                      {p.promoType === 'fixed'
                        ? `Rp ${(p.discountAmount || 0).toLocaleString('id-ID')}`
                        : p.promoType === 'percentage_capped'
                        ? `${p.discountPercent}% (Maks Rp ${(p.maxDiscountAmount || 0).toLocaleString('id-ID')})`
                        : `${p.discountPercent || 0}%`}
                    </td>
                    <td className="ue-num" style={{ textAlign: 'right', color: '#334155' }}>
                      {p.used || 0} / {p.quota}
                    </td>
                    <td style={{ color: p.assignedEmail ? '#0F172A' : '#94A3B8', fontSize: '12.5px' }}>
                      {p.assignedEmail || 'Publik'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {isModalOpen && (
        <div className="ue-modal-backdrop">
          <div className="ue-modal" style={{ maxWidth: '420px' }}>
            <div className="ue-modal-head">
              <h3 className="ue-modal-title">Promo Baru</h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="ue-icon-btn"
                style={{ width: '32px', height: '32px' }}
              >
                <X size={15} />
              </button>
            </div>
            <form onSubmit={handleAddPromo} className="ue-modal-body">
              <div className="ue-field">
                <label>Kode</label>
                <input
                  type="text"
                  className="ue-input ue-mono"
                  value={promoFormData.code}
                  onChange={(e) =>
                    setPromoFormData({ ...promoFormData, code: e.target.value.toUpperCase() })
                  }
                  placeholder="DISKON20"
                  required
                />
              </div>

              <div className="ue-field">
                <label>Tipe Potongan</label>
                <select
                  className="ue-select"
                  value={promoFormData.promoType}
                  onChange={(e) => setPromoFormData({ ...promoFormData, promoType: e.target.value })}
                >
                  <option value="percentage">Persentase (%)</option>
                  <option value="fixed">Nominal (Rp)</option>
                  <option value="percentage_capped">Persentase + Maksimal (Rp)</option>
                </select>
              </div>

              {(promoFormData.promoType === 'percentage' ||
                promoFormData.promoType === 'percentage_capped') && (
                <div className="ue-field">
                  <label>Persentase (%)</label>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    className="ue-input ue-num"
                    value={promoFormData.discountPercent}
                    onChange={(e) =>
                      setPromoFormData({ ...promoFormData, discountPercent: e.target.value })
                    }
                    placeholder="20"
                    required
                  />
                </div>
              )}

              {promoFormData.promoType === 'fixed' && (
                <div className="ue-field">
                  <label>Nominal Diskon (Rp)</label>
                  <input
                    type="number"
                    min="1"
                    className="ue-input ue-num"
                    value={promoFormData.discountAmount}
                    onChange={(e) =>
                      setPromoFormData({ ...promoFormData, discountAmount: e.target.value })
                    }
                    placeholder="50000"
                    required
                  />
                </div>
              )}

              {promoFormData.promoType === 'percentage_capped' && (
                <div className="ue-field">
                  <label>Batas Maksimal (Rp)</label>
                  <input
                    type="number"
                    min="1"
                    className="ue-input ue-num"
                    value={promoFormData.maxDiscountAmount}
                    onChange={(e) =>
                      setPromoFormData({ ...promoFormData, maxDiscountAmount: e.target.value })
                    }
                    placeholder="100000"
                    required
                  />
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', gap: '10px' }}>
                <div className="ue-field">
                  <label>Kuota</label>
                  <input
                    type="number"
                    min="1"
                    className="ue-input ue-num"
                    value={promoFormData.quota}
                    onChange={(e) => setPromoFormData({ ...promoFormData, quota: e.target.value })}
                    placeholder="50"
                    required
                  />
                </div>
                <div className="ue-field">
                  <label>Email Khusus (Opsional)</label>
                  <input
                    type="email"
                    className="ue-input"
                    value={promoFormData.assignedEmail}
                    onChange={(e) =>
                      setPromoFormData({ ...promoFormData, assignedEmail: e.target.value })
                    }
                    placeholder="Publik jika kosong"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="ue-btn ue-btn-primary"
                style={{ width: '100%', height: '42px', marginTop: '4px' }}
              >
                Simpan Promo
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
