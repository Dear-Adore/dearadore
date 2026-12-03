'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import {
  Plus,
  ChevronRight,
  ShoppingCart,
  Clock,
  TrendingUp,
  Image as ImageIcon,
  AlertTriangle,
  ArrowUpRight,
} from 'lucide-react';
import { getOrders } from '../actions/orderActions';
import { getProducts, getExpenses, getReviews } from '../actions/adminActions';
import {
  ORDER_STATUS,
  normalizeOrderStatus,
  isOrderDraft,
  isOrderPaid,
  getSettledAmount,
  getChannelMeta,
} from '../../lib/orderSchema';

export default function AdminPage() {
  const [orders, setOrders] = useState([]);
  const [products, setProducts] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      setLoading(true);
      const [ordRes, prodRes, expRes, revRes] = await Promise.all([
        getOrders(),
        getProducts(),
        getExpenses(),
        getReviews(),
      ]);
      if (ordRes.success) setOrders(ordRes.data.filter((o) => !isOrderDraft(o)));
      if (prodRes.success) setProducts(prodRes.data);
      if (expRes.success) setExpenses(expRes.data);
      if (revRes.success) setReviews(revRes.data);
      setLoading(false);
    }
    load();
  }, []);

  const metrics = useMemo(() => {
    const now = new Date();
    const curMonth = now.getMonth();
    const curYear = now.getFullYear();

    const monthOrders = orders.filter((o) => {
      if (!o.createdAt) return false;
      const d = new Date(o.createdAt);
      return d.getMonth() === curMonth && d.getFullYear() === curYear;
    }).length;

    const awaitingForm = orders.filter(
      (o) => normalizeOrderStatus(o.status) === ORDER_STATUS.AWAITING_FORM
    ).length;
    const processing = orders.filter(
      (o) => normalizeOrderStatus(o.status) === ORDER_STATUS.PROCESSING
    ).length;
    const unpaid = orders.filter((o) => !isOrderPaid(o)).length;

    const totalRevenue = orders
      .filter((o) => isOrderPaid(o))
      .reduce((sum, o) => sum + getSettledAmount(o), 0);
    const totalExpenses = expenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
    const netBalance = totalRevenue - totalExpenses;
    const totalVolume = Math.max(1, totalRevenue + totalExpenses);
    const inflowPct = Math.round((totalRevenue / totalVolume) * 100);

    const activeProducts = products.filter((p) => p.status === 'Aktif').length;
    const pendingReviews = reviews.filter((r) => r.status !== 'Approved' && r.status !== 'Rejected').length;

    return {
      totalOrders: orders.length,
      monthOrders,
      awaitingForm,
      processing,
      unpaid,
      totalRevenue,
      totalExpenses,
      netBalance,
      inflowPct,
      outflowPct: 100 - inflowPct,
      activeProducts,
      totalProducts: products.length,
      pendingReviews,
      totalReviews: reviews.length,
    };
  }, [orders, products, expenses, reviews]);

  const hour = new Date().getHours();
  const greeting =
    hour < 11 ? 'Selamat pagi' : hour < 15 ? 'Selamat siang' : hour < 19 ? 'Selamat sore' : 'Selamat malam';

  const hasAlerts = metrics.processing > 0 || metrics.unpaid > 0 || metrics.awaitingForm > 0;

  return (
    <div className="ue-page">
      {/* 1. HEADER */}
      <div className="ue-header">
        <div>
          <div className="ue-eyebrow">RINGKASAN</div>
          <h1 className="ue-title">{greeting}, Admin</h1>
        </div>

        <div className="ue-actions">
          <Link href="/admin/revenue" className="ue-btn">
            Analitik Kas
          </Link>
          <Link href="/admin/orders?new=1" className="ue-btn ue-btn-primary">
            <Plus size={15} /> Pesanan Manual
          </Link>
        </div>
      </div>

      {/* 2. ACTION RADAR */}
      {!loading && hasAlerts && (
        <div
          style={{
            background: '#FFFDF8',
            border: '1px solid #FDE68A',
            borderRadius: '14px',
            padding: '14px 18px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '14px',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <div
              style={{
                width: '34px',
                height: '34px',
                borderRadius: '9px',
                background: '#FEF3C7',
                color: '#B45309',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <AlertTriangle size={16} />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '13px', fontWeight: 600, color: '#0F172A' }}>Prioritas:</span>
              {metrics.processing > 0 && (
                <Link href="/admin/orders" className="ue-pill ue-pill-pos" style={{ textDecoration: 'none' }}>
                  {metrics.processing} siap dikerjakan
                </Link>
              )}
              {metrics.awaitingForm > 0 && (
                <Link href="/admin/orders" className="ue-pill ue-pill-warn" style={{ textDecoration: 'none' }}>
                  {metrics.awaitingForm} menunggu form
                </Link>
              )}
              {metrics.unpaid > 0 && (
                <Link href="/admin/orders" className="ue-pill ue-pill-neg" style={{ textDecoration: 'none' }}>
                  {metrics.unpaid} belum lunas
                </Link>
              )}
            </div>
          </div>

          <Link href="/admin/orders" className="ue-btn ue-btn-sm ue-btn-primary">
            Kelola <ChevronRight size={13} />
          </Link>
        </div>
      )}

      {/* 3. KPI CARDS */}
      <div className="ue-kpis">
        <div className="ue-kpi">
          <div className="ue-kpi-label">
            <span>Pesanan</span>
            <ShoppingCart size={15} color="#64748B" />
          </div>
          <div className="ue-kpi-val">{loading ? '—' : metrics.totalOrders}</div>
          <div className="ue-kpi-sub">
            <span className="ue-pill ue-pill-pos">+{metrics.monthOrders}</span>
            <span>bulan ini</span>
          </div>
        </div>

        <div className="ue-kpi">
          <div className="ue-kpi-label">
            <span>Antrean Aktif</span>
            <Clock size={15} color="#64748B" />
          </div>
          <div className="ue-kpi-val">{loading ? '—' : metrics.processing}</div>
          <div className="ue-kpi-sub">
            <span className="ue-pill ue-pill-neutral">{metrics.awaitingForm} form</span>
            <span>menunggu klien</span>
          </div>
        </div>

        <div className="ue-kpi">
          <div className="ue-kpi-label">
            <span>Kas Bersih</span>
            <TrendingUp size={15} color="#64748B" />
          </div>
          <div
            className="ue-kpi-val"
            style={{ color: metrics.netBalance >= 0 ? '#0F172A' : '#991B1B', fontSize: '22px' }}
          >
            {loading ? '—' : `Rp ${metrics.netBalance.toLocaleString('id-ID')}`}
          </div>
          <div className="ue-kpi-sub">
            <span className="ue-pill ue-pill-pos">
              Rp {metrics.totalRevenue.toLocaleString('id-ID')}
            </span>
            <span>masuk</span>
          </div>
        </div>

        <div className="ue-kpi">
          <div className="ue-kpi-label">
            <span>Katalog Aktif</span>
            <ImageIcon size={15} color="#64748B" />
          </div>
          <div className="ue-kpi-val">{loading ? '—' : metrics.activeProducts}</div>
          <div className="ue-kpi-sub">
            <span className="ue-pill ue-pill-neutral">{metrics.totalProducts} tema</span>
            <span>terdaftar</span>
          </div>
        </div>
      </div>

      {/* 4. SPLIT WORKSPACE (PESANAN TERKINI + PANEL KANAN) */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
          gap: '20px',
          alignItems: 'start',
        }}
      >
        {/* LEFT: PESANAN TERKINI */}
        <div className="ue-card" style={{ gridColumn: 'span 1' }}>
          <div className="ue-card-head">
            <h2 className="ue-card-title">Pesanan Terkini</h2>
            <Link
              href="/admin/orders"
              style={{
                fontSize: '12.5px',
                fontWeight: 600,
                color: '#0F172A',
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '3px',
              }}
            >
              Semua <ChevronRight size={14} />
            </Link>
          </div>

          {loading ? (
            <div style={{ padding: '28px', textAlign: 'center', color: '#94A3B8', fontSize: '13px' }}>
              Memuat…
            </div>
          ) : orders.length === 0 ? (
            <div style={{ padding: '28px', textAlign: 'center', color: '#94A3B8', fontSize: '13px' }}>
              Belum ada pesanan.
            </div>
          ) : (
            <div className="ue-table-wrap">
              <table className="ue-table">
                <thead>
                  <tr>
                    <th>Klien</th>
                    <th>Tema</th>
                    <th style={{ textAlign: 'right' }}>Nominal</th>
                    <th style={{ textAlign: 'center' }} aria-label="Aksi" />
                  </tr>
                </thead>
                <tbody>
                  {orders.slice(0, 7).map((o) => {
                    const paid = isOrderPaid(o);
                    const ch = getChannelMeta(o.channel);
                    const amount = paid && typeof o.paidAmount === 'number' ? o.paidAmount : o.totalPrice || 0;

                    return (
                      <tr key={o.id}>
                        <td>
                          <div style={{ fontWeight: 600, fontSize: '13px', color: '#0F172A' }}>
                            {o.clientName || 'Menunggu form'}
                          </div>
                          <div style={{ fontSize: '11.5px', color: '#64748B' }}>
                            {ch.label} · <span className="ue-mono">{o.id}</span>
                          </div>
                        </td>
                        <td style={{ color: '#334155', fontSize: '12.5px' }}>{o.themeName || '—'}</td>
                        <td
                          className="ue-num"
                          style={{
                            textAlign: 'right',
                            fontWeight: 600,
                            color: paid ? '#166534' : '#B45309',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          Rp {Number(amount).toLocaleString('id-ID')}
                        </td>
                        <td style={{ textAlign: 'center', width: '44px' }}>
                          <Link
                            href="/admin/orders"
                            className="ue-icon-btn"
                            style={{ width: '30px', height: '30px' }}
                            title="Buka Pesanan"
                          >
                            <ArrowUpRight size={13} />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* RIGHT: ARUS KAS & TUGAS */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* ARUS KAS */}
          <div className="ue-card ue-card-pad">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <h2 className="ue-card-title">Arus Kas</h2>
              <Link
                href="/admin/revenue"
                style={{
                  fontSize: '12px',
                  fontWeight: 600,
                  color: '#0F172A',
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '3px',
                }}
              >
                Detail <ChevronRight size={13} />
              </Link>
            </div>

            <div style={{ display: 'flex', gap: '4px', height: '7px', borderRadius: '999px', overflow: 'hidden', margin: '10px 0 14px' }}>
              <div style={{ width: `${Math.max(8, metrics.inflowPct)}%`, background: '#0F172A', borderRadius: '999px' }} />
              <div style={{ width: `${Math.max(8, metrics.outflowPct)}%`, background: '#CBD5E1', borderRadius: '999px' }} />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '9px', fontSize: '12.5px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', color: '#334155' }}>
                  <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#0F172A' }} />
                  Kas Masuk
                </span>
                <strong className="ue-num">Rp {metrics.totalRevenue.toLocaleString('id-ID')}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', color: '#334155' }}>
                  <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#CBD5E1' }} />
                  Pengeluaran
                </span>
                <strong className="ue-num">Rp {metrics.totalExpenses.toLocaleString('id-ID')}</strong>
              </div>
              <div
                style={{
                  borderTop: '1px solid #F1F5F9',
                  paddingTop: '9px',
                  marginTop: '2px',
                  display: 'flex',
                  justifyContent: 'space-between',
                }}
              >
                <span style={{ fontWeight: 600, color: '#64748B' }}>Saldo Bersih</span>
                <strong
                  className="ue-num"
                  style={{ color: metrics.netBalance >= 0 ? '#166534' : '#991B1B' }}
                >
                  Rp {metrics.netBalance.toLocaleString('id-ID')}
                </strong>
              </div>
            </div>
          </div>

          {/* TUGAS OPERASIONAL */}
          <div className="ue-card">
            <div className="ue-card-head">
              <h2 className="ue-card-title">Status Operasional</h2>
            </div>
            <div>
              {[
                { label: 'Siap Dikerjakan', count: metrics.processing, href: '/admin/orders', cls: 'ue-pill-pos' },
                { label: 'Menunggu Form Klien', count: metrics.awaitingForm, href: '/admin/orders', cls: 'ue-pill-warn' },
                { label: 'Menunggu Pembayaran', count: metrics.unpaid, href: '/admin/orders', cls: 'ue-pill-neg' },
                { label: 'Moderasi Ulasan', count: metrics.pendingReviews, href: '/admin/reviews', cls: 'ue-pill-neutral' },
              ].map((row, i) => (
                <Link
                  key={row.label}
                  href={row.href}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '12px 20px',
                    borderBottom: i < 3 ? '1px solid #F8FAFC' : 'none',
                    textDecoration: 'none',
                    color: '#0F172A',
                    fontSize: '13px',
                  }}
                >
                  <span style={{ fontWeight: 500 }}>{row.label}</span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <span className={`ue-pill ${row.cls} ue-num`}>{row.count}</span>
                    <ChevronRight size={14} color="#CBD5E1" />
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
