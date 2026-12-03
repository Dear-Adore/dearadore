'use client';

import { useState, useEffect } from 'react';
import { Copy, Check, RefreshCw } from 'lucide-react';
import { getSalesStats } from '../../actions/userActions';

const SCRIPTS = [
  {
    title: 'Penyelamatan Klien Organik',
    body: 'Halo Kak! Betul harga resminya segitu. Khusus transaksi hari ini, aku bisa bantu input kode voucher internal supaya dapat potongan 20%. Mau aku amankan vouchernya sekarang Kak?',
  },
  {
    title: 'Soft Selling Relasi',
    body: 'Halo [Nama]! Lancar terus persiapannya ya! Kalau belum ada vendor undangan digital, kebetulan aku ada kode VIP Partner Dear Adore dengan potongan 20%.',
  },
  {
    title: 'Upsell Exclusive',
    body: 'Saran aku sekalian ambil Exclusive Kak — selisih tipis tapi semua fitur lengkap sudah terbuka.',
  },
];

export default function SalesHubPage() {
  const [activeTab, setActiveTab] = useState('leaderboard');
  const [agents, setAgents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [copiedIdx, setCopiedIdx] = useState(null);

  const loadStats = async () => {
    setLoading(true);
    try {
      const res = await getSalesStats();
      if (res?.success) setAgents(res.data);
    } catch (e) {
      console.error(e);
    }
    setLoading(false);
  };

  useEffect(() => {
    loadStats();
  }, []);

  const copyScript = (text, idx) => {
    navigator.clipboard.writeText(text);
    setCopiedIdx(idx);
    setTimeout(() => setCopiedIdx(null), 1800);
  };

  const totalPesanan = agents.reduce((acc, a) => acc + (a.sales || 0), 0);
  const totalLunas = agents.reduce((acc, a) => acc + (a.lunas || 0), 0);
  const totalKomisi = agents.reduce((acc, a) => acc + (a.commission || 0), 0);

  return (
    <div className="ue-page">
      <div className="ue-header">
        <div>
          <div className="ue-eyebrow">OPERASIONAL</div>
          <h1 className="ue-title">Agen Sales</h1>
        </div>
        <div className="ue-actions">
          <div className="ue-tabs">
            <button
              type="button"
              onClick={() => setActiveTab('leaderboard')}
              className={`ue-tab ${activeTab === 'leaderboard' ? 'active' : ''}`}
            >
              Performa
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('playbook')}
              className={`ue-tab ${activeTab === 'playbook' ? 'active' : ''}`}
            >
              Skrip
            </button>
          </div>
          <button
            type="button"
            className="ue-icon-btn"
            onClick={loadStats}
            title="Segarkan"
            disabled={loading}
          >
            <RefreshCw size={15} />
          </button>
        </div>
      </div>

      <div className="ue-kpis">
        <div className="ue-kpi">
          <div className="ue-kpi-label">Agen Terdaftar</div>
          <div className="ue-kpi-val">{loading ? '—' : agents.length}</div>
        </div>
        <div className="ue-kpi">
          <div className="ue-kpi-label">Pesanan Agen</div>
          <div className="ue-kpi-val">{loading ? '—' : totalPesanan}</div>
          <div className="ue-kpi-sub">
            <span className="ue-pill ue-pill-pos">{totalLunas} lunas</span>
          </div>
        </div>
        <div className="ue-kpi">
          <div className="ue-kpi-label">Total Komisi</div>
          <div className="ue-kpi-val">
            {loading ? '—' : `Rp ${totalKomisi.toLocaleString('id-ID')}`}
          </div>
        </div>
      </div>

      {activeTab === 'leaderboard' ? (
        <div className="ue-card">
          {loading ? (
            <div style={{ padding: '32px', textAlign: 'center', color: '#94A3B8', fontSize: '13px' }}>
              Memuat…
            </div>
          ) : agents.length === 0 ? (
            <div style={{ padding: '32px', textAlign: 'center', color: '#94A3B8', fontSize: '13px' }}>
              Belum ada agen terdaftar.
            </div>
          ) : (
            <div className="ue-table-wrap">
              <table className="ue-table">
                <thead>
                  <tr>
                    <th style={{ width: '60px' }}>#</th>
                    <th>Agen</th>
                    <th>Kode</th>
                    <th>Tier</th>
                    <th style={{ textAlign: 'right' }}>Penjualan</th>
                    <th style={{ textAlign: 'right' }}>Komisi</th>
                  </tr>
                </thead>
                <tbody>
                  {agents.map((a, i) => (
                    <tr key={a.id}>
                      <td className="ue-num" style={{ fontWeight: 600, color: '#64748B' }}>
                        {i + 1}
                      </td>
                      <td style={{ fontWeight: 600 }}>{a.name}</td>
                      <td className="ue-mono" style={{ color: '#475569' }}>
                        {a.code}
                      </td>
                      <td>
                        <span className="ue-pill ue-pill-neutral">{a.tier}</span>
                      </td>
                      <td className="ue-num" style={{ textAlign: 'right' }}>
                        {a.sales} paket
                      </td>
                      <td
                        className="ue-num"
                        style={{ textAlign: 'right', fontWeight: 600, color: '#166534' }}
                      >
                        Rp {Number(a.commission || 0).toLocaleString('id-ID')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '14px' }}>
          {SCRIPTS.map((s, idx) => (
            <div key={s.title} className="ue-card ue-card-pad" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: '13.5px', color: '#0F172A' }}>{s.title}</strong>
                <button
                  type="button"
                  onClick={() => copyScript(s.body, idx)}
                  className="ue-btn ue-btn-sm"
                >
                  {copiedIdx === idx ? <Check size={12} color="#166534" /> : <Copy size={12} />}
                  <span>{copiedIdx === idx ? 'Tersalin' : 'Salin'}</span>
                </button>
              </div>
              <p style={{ margin: 0, fontSize: '12.5px', color: '#475569', lineHeight: 1.55 }}>
                “{s.body}”
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
