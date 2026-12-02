'use client';

import { useState, useEffect, useMemo } from 'react';
import { TrendingUp } from 'lucide-react';
import { getOrders } from '../../actions/orderActions';
import {
  isOrderPaid,
  isOrderDraft,
  getSettledAmount,
  getChannelMeta,
} from '../../../lib/orderSchema';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';

export default function RevenueDeskPage() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState('monthly'); // 'daily', 'monthly', 'yearly'

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    setLoading(true);
    const res = await getOrders();
    if (res.success) {
      setOrders(res.data.filter((o) => !isOrderDraft(o)));
    }
    setLoading(false);
  };

  // Single source of truth: revenue counts all settled (paid) orders using paidAmount || totalPrice
  const paidOrders = useMemo(() => orders.filter((o) => isOrderPaid(o)), [orders]);
  const totalRevenue = useMemo(
    () => paidOrders.reduce((sum, o) => sum + getSettledAmount(o), 0),
    [paidOrders]
  );
  const avgOrderValue = paidOrders.length > 0 ? totalRevenue / paidOrders.length : 0;

  const channelBreakdown = useMemo(() => {
    const map = {};
    paidOrders.forEach((o) => {
      const chId = o.channel || 'website';
      if (!map[chId]) {
        const meta = getChannelMeta(chId);
        map[chId] = { id: chId, label: meta.label, color: meta.color, bg: meta.bg, count: 0, revenue: 0 };
      }
      map[chId].count += 1;
      map[chId].revenue += getSettledAmount(o);
    });
    return Object.values(map).sort((a, b) => b.revenue - a.revenue);
  }, [paidOrders]);

  const chartData = useMemo(() => {
    const validOrders = [...paidOrders].sort(
      (a, b) => new Date(a.paidAt || a.createdAt) - new Date(b.paidAt || b.createdAt)
    );
    const grouped = {};

    validOrders.forEach((order) => {
      const d = new Date(order.paidAt || order.createdAt);
      let key = '';
      if (filterType === 'daily') {
        key = d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
      } else if (filterType === 'monthly') {
        key = d.toLocaleDateString('id-ID', { month: 'short', year: '2-digit' });
      } else {
        key = d.getFullYear().toString();
      }

      if (!grouped[key]) grouped[key] = { name: key, revenue: 0 };
      grouped[key].revenue += getSettledAmount(order);
    });

    return Object.values(grouped);
  }, [paidOrders, filterType]);

  return (
    <div className="admin-page-container">
      <div className="admin-page-header" style={{ marginBottom: '1.5rem' }}>
        <div className="admin-page-title-section">
          <div className="admin-breadcrumb">
            <span className="tag-icon">📈</span> Revenue Desk
          </div>
          <h1 className="admin-page-title">Revenue Desk</h1>
          <p style={{ color: '#6B7280', fontSize: '0.85rem', marginTop: '0.5rem', maxWidth: '640px' }}>
            Laporan pendapatan dari seluruh pesanan berstatus Lunas (Website, Shopee, WhatsApp, dan platform lainnya) berdasarkan harga lunas aktual di database.
          </p>
        </div>
        <div className="admin-header-actions">
          <button className="admin-btn primary" onClick={fetchData}>
            <TrendingUp size={14} /> Refresh Data
          </button>
        </div>
      </div>

      {loading ? (
        <p>Memuat data...</p>
      ) : (
        <>
          <div className="admin-dashboard-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
            <div className="admin-card stats-card">
              <div className="card-header">
                <h3>Total Pendapatan Lunas</h3>
              </div>
              <div style={{ fontSize: '1.5rem', fontWeight: 800 }}>
                Rp {totalRevenue.toLocaleString('id-ID')}
              </div>
              <div style={{ color: '#10B981', fontSize: '0.8rem' }}>
                Dari {paidOrders.length} pesanan lunas
              </div>
            </div>
            <div className="admin-card stats-card">
              <div className="card-header">
                <h3>Rata-rata Order Value</h3>
              </div>
              <div style={{ fontSize: '1.5rem', fontWeight: 800 }}>
                Rp {Math.round(avgOrderValue).toLocaleString('id-ID')}
              </div>
            </div>
            <div className="admin-card stats-card">
              <div className="card-header">
                <h3>Total Keseluruhan Order</h3>
              </div>
              <div style={{ fontSize: '1.5rem', fontWeight: 800 }}>{orders.length}</div>
              <div style={{ color: '#6B7280', fontSize: '0.8rem' }}>
                {orders.length - paidOrders.length} belum bayar
              </div>
            </div>
          </div>

          {channelBreakdown.length > 0 && (
            <div className="admin-card" style={{ marginTop: '1.25rem' }}>
              <div className="card-header">
                <h3>Pendapatan per Platform</h3>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem' }}>
                {channelBreakdown.map((ch) => (
                  <div
                    key={ch.id}
                    style={{
                      padding: '0.85rem 1rem',
                      borderRadius: '10px',
                      border: '1px solid #E5E7EB',
                      background: '#F9FAFB',
                    }}
                  >
                    <span
                      style={{
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        padding: '0.15rem 0.5rem',
                        borderRadius: '9999px',
                        background: ch.bg,
                        color: ch.color,
                      }}
                    >
                      {ch.label}
                    </span>
                    <div style={{ fontSize: '1.1rem', fontWeight: 800, color: '#111827', marginTop: '0.45rem' }}>
                      Rp {ch.revenue.toLocaleString('id-ID')}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: '#6B7280' }}>{ch.count} pesanan lunas</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="admin-card product-table-card" style={{ marginTop: '1.5rem', paddingBottom: '2rem' }}>
            <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3>Grafik Pendapatan</h3>
              <div style={{ display: 'flex', gap: '0.5rem', background: '#F3F4F6', padding: '0.2rem', borderRadius: '8px' }}>
                {[
                  { id: 'daily', label: 'Harian' },
                  { id: 'monthly', label: 'Bulanan' },
                  { id: 'yearly', label: 'Tahunan' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    onClick={() => setFilterType(opt.id)}
                    style={{
                      padding: '0.4rem 0.8rem',
                      borderRadius: '6px',
                      fontSize: '0.8rem',
                      fontWeight: 600,
                      border: 'none',
                      cursor: 'pointer',
                      background: filterType === opt.id ? '#FFFFFF' : 'transparent',
                      color: filterType === opt.id ? '#111827' : '#6B7280',
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ height: '350px', width: '100%', marginTop: '2rem' }}>
              {chartData.length === 0 ? (
                <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#6B7280' }}>
                  Tidak ada data untuk ditampilkan.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" />
                    <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#6B7280', fontSize: 12 }} dy={10} />
                    <YAxis
                      tickFormatter={(val) =>
                        val >= 1000000 ? `Rp ${(val / 1000000).toFixed(1)}M` : `Rp ${(val / 1000).toFixed(0)}k`
                      }
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: '#6B7280', fontSize: 12 }}
                      dx={-10}
                    />
                    <Tooltip
                      formatter={(value) => [`Rp ${value.toLocaleString('id-ID')}`, 'Pendapatan']}
                      contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}
                      cursor={{ fill: '#F3F4F6' }}
                    />
                    <Bar dataKey="revenue" fill="#111827" radius={[4, 4, 0, 0]} maxBarSize={50} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
