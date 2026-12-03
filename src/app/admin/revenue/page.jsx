'use client';

import { useState, useEffect, useMemo } from 'react';
import { RefreshCw } from 'lucide-react';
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
  const [filterType, setFilterType] = useState('monthly');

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
      const key =
        filterType === 'daily'
          ? d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })
          : filterType === 'monthly'
          ? d.toLocaleDateString('id-ID', { month: 'short', year: '2-digit' })
          : d.getFullYear().toString();

      if (!grouped[key]) grouped[key] = { name: key, revenue: 0 };
      grouped[key].revenue += getSettledAmount(order);
    });

    return Object.values(grouped);
  }, [paidOrders, filterType]);

  return (
    <div className="ue-page">
      <div className="ue-header">
        <div>
          <div className="ue-eyebrow">SENTRAL</div>
          <h1 className="ue-title">Analitik Kas</h1>
        </div>
        <div className="ue-actions">
          <div className="ue-tabs">
            {[
              { id: 'daily', label: 'Harian' },
              { id: 'monthly', label: 'Bulanan' },
              { id: 'yearly', label: 'Tahunan' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilterType(opt.id)}
                className={`ue-tab ${filterType === opt.id ? 'active' : ''}`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="ue-icon-btn"
            onClick={fetchData}
            title="Segarkan"
            disabled={loading}
          >
            <RefreshCw size={15} />
          </button>
        </div>
      </div>

      <div className="ue-kpis">
        <div className="ue-kpi">
          <div className="ue-kpi-label">Kas Masuk (Lunas)</div>
          <div className="ue-kpi-val">
            {loading ? '—' : `Rp ${totalRevenue.toLocaleString('id-ID')}`}
          </div>
          <div className="ue-kpi-sub">
            <span className="ue-pill ue-pill-pos">{paidOrders.length} lunas</span>
          </div>
        </div>

        <div className="ue-kpi">
          <div className="ue-kpi-label">Rata-rata Transaksi</div>
          <div className="ue-kpi-val">
            {loading ? '—' : `Rp ${Math.round(avgOrderValue).toLocaleString('id-ID')}`}
          </div>
          <div className="ue-kpi-sub">per pesanan lunas</div>
        </div>

        <div className="ue-kpi">
          <div className="ue-kpi-label">Total Pesanan</div>
          <div className="ue-kpi-val">{loading ? '—' : orders.length}</div>
          <div className="ue-kpi-sub">
            <span className="ue-pill ue-pill-warn">{orders.length - paidOrders.length} belum bayar</span>
          </div>
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: channelBreakdown.length > 0 ? 'repeat(auto-fit, minmax(320px, 1fr))' : '1fr',
          gap: '20px',
          alignItems: 'start',
        }}
      >
        {/* CHART */}
        <div className="ue-card ue-card-pad">
          <div style={{ marginBottom: '16px' }}>
            <h2 className="ue-card-title">Tren Pendapatan</h2>
          </div>

          <div style={{ height: '300px', width: '100%' }}>
            {loading ? (
              <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94A3B8' }}>
                Memuat…
              </div>
            ) : chartData.length === 0 ? (
              <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94A3B8', fontSize: '13px' }}>
                Belum ada transaksi lunas.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 10, right: 16, left: 8, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                  <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#64748B', fontSize: 12 }} dy={8} />
                  <YAxis
                    tickFormatter={(val) =>
                      val >= 1000000 ? `${(val / 1000000).toFixed(1)}jt` : `${(val / 1000).toFixed(0)}rb`
                    }
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#64748B', fontSize: 12 }}
                  />
                  <Tooltip
                    formatter={(value) => [`Rp ${value.toLocaleString('id-ID')}`, 'Kas Masuk']}
                    contentStyle={{ borderRadius: '10px', border: '1px solid #E2E8F0' }}
                    cursor={{ fill: '#F8FAFC' }}
                  />
                  <Bar dataKey="revenue" fill="#0F172A" radius={[6, 6, 0, 0]} maxBarSize={44} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* PER PLATFORM */}
        {channelBreakdown.length > 0 && (
          <div className="ue-card">
            <div className="ue-card-head">
              <h2 className="ue-card-title">Per Platform</h2>
            </div>
            <div className="ue-table-wrap">
              <table className="ue-table">
                <thead>
                  <tr>
                    <th>Platform</th>
                    <th style={{ textAlign: 'right' }}>Pesanan</th>
                    <th style={{ textAlign: 'right' }}>Kas Masuk</th>
                  </tr>
                </thead>
                <tbody>
                  {channelBreakdown.map((ch) => (
                    <tr key={ch.id}>
                      <td>
                        <span
                          className="ue-pill"
                          style={{ background: ch.bg, color: ch.color }}
                        >
                          {ch.label}
                        </span>
                      </td>
                      <td className="ue-num" style={{ textAlign: 'right', color: '#64748B' }}>
                        {ch.count}
                      </td>
                      <td className="ue-num" style={{ textAlign: 'right', fontWeight: 600 }}>
                        Rp {ch.revenue.toLocaleString('id-ID')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
