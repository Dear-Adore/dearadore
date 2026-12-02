'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { RefreshCcw, Plus, ShoppingCart, Clock, CheckCircle, Wallet } from 'lucide-react';
import { getOrders } from '../actions/orderActions';
import {
  ORDER_STATUS,
  normalizeOrderStatus,
  isOrderCompleted,
  isOrderDraft,
  isOrderPaid,
  getSettledAmount,
} from '../../lib/orderSchema';

export default function AdminPage() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchOrders = async () => {
    setLoading(true);
    const res = await getOrders();
    if (res.success) {
      setOrders(res.data.filter((o) => !isOrderDraft(o)));
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchOrders();
  }, []);

  const awaitingOrProcessing = orders.filter((o) => {
    const st = normalizeOrderStatus(o.status);
    return st === ORDER_STATUS.AWAITING_FORM || st === ORDER_STATUS.PROCESSING;
  });
  const completedCount = orders.filter((o) => isOrderCompleted(o)).length;
  const totalSettledRevenue = orders
    .filter((o) => isOrderPaid(o))
    .reduce((sum, o) => sum + getSettledAmount(o), 0);

  return (
    <div className="admin-page-container">
      <div className="admin-page-header">
        <div className="admin-page-title-section">
          <div className="admin-breadcrumb">
            <span className="tag-icon">📦</span> Command Center
          </div>
          <h1 className="admin-page-title">Manajemen Pesanan</h1>
        </div>
        <div className="admin-header-actions">
          <button className="admin-btn secondary" onClick={fetchOrders} disabled={loading}>
            <RefreshCcw size={14} /> {loading ? 'Memuat...' : 'Sinkronisasi'}
          </button>
          <Link href="/admin/orders" className="admin-btn primary" style={{ textDecoration: 'none' }}>
            <Plus size={14} /> Pesanan Manual
          </Link>
        </div>
      </div>

      <div className="admin-dashboard-grid">
        <div className="admin-card stats-card">
          <div className="card-header">
            <h3>Ringkasan Pesanan</h3>
          </div>
          <div className="stats-grid">
            <div className="stat-box">
              <div className="stat-title"><ShoppingCart size={14} className="icon-purple" /> Total Pesanan</div>
              <div className="stat-value">{orders.length}</div>
              <div className="stat-trend normal">web & multi-platform</div>
            </div>
            <div className="stat-box">
              <div className="stat-title"><Clock size={14} className="icon-purple" /> Menunggu / Proses</div>
              <div className="stat-value">{awaitingOrProcessing.length}</div>
              <div className="stat-trend normal">antrean aktif</div>
            </div>
            <div className="stat-box">
              <div className="stat-title"><CheckCircle size={14} className="icon-green" /> Selesai</div>
              <div className="stat-value">{completedCount}</div>
              <div className="stat-trend normal">pesanan rampung</div>
            </div>
            <div className="stat-box">
              <div className="stat-title"><Wallet size={14} className="icon-green" /> Pendapatan Lunas</div>
              <div className="stat-value" style={{ fontSize: '1.35rem' }}>
                Rp {totalSettledRevenue.toLocaleString('id-ID')}
              </div>
              <div className="stat-trend positive">termasuk Shopee & WA</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
