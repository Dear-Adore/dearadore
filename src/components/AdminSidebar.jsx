'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutGrid,
  ShoppingCart,
  Image as ImageIcon,
  Tag,
  MessageSquare,
  Users,
  TrendingUp,
  Wallet,
  CreditCard,
  Award,
  LogOut,
  Menu,
  X,
  ArrowUpRight,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import { signOut } from 'firebase/auth';
import { clearSessionCookies } from '../lib/clientSession';

const DEPARTMENTS = [
  { id: 'overview', label: 'Ringkasan', href: '/admin', icon: LayoutGrid, group: 'Sentral' },
  { id: 'revenue', label: 'Analitik Kas', href: '/admin/revenue', icon: TrendingUp, group: 'Sentral' },
  { id: 'orders', label: 'Pesanan', href: '/admin/orders', icon: ShoppingCart, group: 'Operasional' },
  { id: 'catalog', label: 'Katalog', href: '/admin/catalog', icon: ImageIcon, group: 'Operasional' },
  { id: 'pricing', label: 'Harga & Promo', href: '/admin/pricing', icon: Tag, group: 'Operasional' },
  { id: 'reviews', label: 'Ulasan', href: '/admin/reviews', icon: MessageSquare, group: 'Operasional' },
  { id: 'customers', label: 'Pengguna', href: '/admin/customers', icon: Users, group: 'Operasional' },
  { id: 'sales', label: 'Agen Sales', href: '/admin/sales', icon: Award, group: 'Operasional' },
  { id: 'payouts', label: 'Penarikan', href: '/admin/payouts', icon: Wallet, group: 'Operasional' },
  { id: 'expenses', label: 'Pengeluaran', href: '/admin/expenses', icon: CreditCard, group: 'Operasional' },
];

const ROLE_PERMISSIONS = {
  admin: ['*'],
  agent: ['overview', 'orders', 'catalog', 'reviews', 'customers', 'sales'],
  finance: ['overview', 'revenue', 'pricing', 'payouts', 'expenses', 'sales'],
  sales: ['overview', 'orders', 'sales'],
  user: [],
};

export default function AdminSidebar({ user, children }) {
  const pathname = usePathname();
  const router = useRouter();
  const [isMobileOpen, setIsMobileOpen] = useState(false);

  useEffect(() => {
    setIsMobileOpen(false);
  }, [pathname]);

  const activeRole = user?.dbRole || 'user';
  const displayName = user?.dbName || user?.email?.split('@')[0] || 'Admin';
  const initials = displayName
    .trim()
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase() || 'DA';

  const allowedIds = ROLE_PERMISSIONS[activeRole] || [];
  const visibleItems = DEPARTMENTS.filter(
    (d) => allowedIds.includes('*') || allowedIds.includes(d.id)
  );
  const groups = ['Sentral', 'Operasional'];

  const handleLogout = async () => {
    await signOut(auth);
    clearSessionCookies();
    router.push('/akun');
    router.refresh();
  };

  return (
    <div className="admin-shell">
      <div
        className={`admin-overlay ${isMobileOpen ? 'open' : ''}`}
        onClick={() => setIsMobileOpen(false)}
      />

      {/* SIDEBAR */}
      <aside className={`admin-side ${isMobileOpen ? 'open' : ''}`}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 8px' }}>
          <Link href="/admin" style={{ display: 'flex', alignItems: 'center', gap: '11px', textDecoration: 'none' }}>
            <img
              src="/favicon.ico"
              alt="Dear Adore"
              style={{ width: '36px', height: '36px', borderRadius: '9px', objectFit: 'contain', flexShrink: 0 }}
            />
            <div>
              <div style={{ fontWeight: 600, fontSize: '15px', color: '#0F172A', lineHeight: 1.2 }}>
                Dear Adore
              </div>
              <div style={{ fontSize: '11.5px', color: '#64748B' }}>Manajemen</div>
            </div>
          </Link>

          <button
            type="button"
            onClick={() => setIsMobileOpen(false)}
            className="admin-mobile-toggle ue-icon-btn"
            style={{ width: '32px', height: '32px' }}
            aria-label="Tutup navigasi"
          >
            <X size={15} />
          </button>
        </div>

        <nav style={{ display: 'flex', flexDirection: 'column', gap: '18px', flex: 1, overflowY: 'auto' }}>
          {groups.map((groupName) => {
            const items = visibleItems.filter((d) => d.group === groupName);
            if (items.length === 0) return null;

            return (
              <div key={groupName} className="ue-nav-group">
                <div className="ue-nav-label">{groupName}</div>
                {items.map((item) => {
                  const Icon = item.icon;
                  const isActive =
                    item.href === '/admin'
                      ? pathname === '/admin'
                      : pathname?.startsWith(item.href);

                  return (
                    <Link
                      key={item.id}
                      href={item.href}
                      aria-current={isActive ? 'page' : undefined}
                      className="ue-nav-item"
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: '11px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        <Icon size={17} style={{ flexShrink: 0, opacity: isActive ? 1 : 0.75 }} />
                        <span>{item.label}</span>
                      </span>
                    </Link>
                  );
                })}
              </div>
            );
          })}
        </nav>

        <div style={{ borderTop: '1px solid #E2E8F0', paddingTop: '12px', display: 'flex', alignItems: 'center', gap: '10px', paddingLeft: '4px', paddingRight: '4px' }}>
          <div className="ue-avatar">{initials}</div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: '13px', fontWeight: 500, color: '#0F172A', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {displayName}
            </div>
            <div style={{ fontSize: '11px', color: '#64748B', textTransform: 'capitalize' }}>
              {activeRole}
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Keluar sesi"
            className="ue-icon-btn"
            style={{ width: '34px', height: '34px' }}
          >
            <LogOut size={15} />
          </button>
        </div>
      </aside>

      {/* TOP BAR */}
      <header className="admin-top">
        <button
          type="button"
          onClick={() => setIsMobileOpen(true)}
          className="admin-mobile-toggle ue-icon-btn"
          aria-label="Buka navigasi"
        >
          <Menu size={17} />
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginLeft: 'auto' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: '#64748B' }}>
            <span style={{ width: '7px', height: '7px', borderRadius: '999px', background: '#22C55E' }} />
            <span>Aktif</span>
          </div>
          <Link href="/katalog" target="_blank" className="ue-btn ue-btn-sm">
            <span>Katalog Publik</span>
            <ArrowUpRight size={13} />
          </Link>
        </div>
      </header>

      {/* WORKSPACE */}
      <main className="admin-work">{children}</main>
    </div>
  );
}
