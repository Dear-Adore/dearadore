import { redirect } from 'next/navigation';
import { getUserWithRole } from '../../lib/auth';
import AdminSidebar from '../../components/AdminSidebar';
import './admin.css';

export default async function AdminLayout({ children }) {
  const user = await getUserWithRole();

  if (!user) {
    redirect('/akun?next=/admin');
  }

  const allowedRoles = ['admin', 'agent', 'finance'];
  if (!allowedRoles.includes(user.dbRole)) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#F8FAFC', padding: '20px' }}>
        <div style={{ background: '#FFFFFF', padding: '32px', borderRadius: '16px', width: '100%', maxWidth: '400px', border: '1px solid #E2E8F0' }}>
          <div className="ue-eyebrow">DEAR ADORE — INTERNAL</div>
          <h1 style={{ fontSize: '20px', fontWeight: 600, color: '#0F172A', margin: '4px 0 8px' }}>
            Akses Terbatas
          </h1>
          <p style={{ color: '#64748B', fontSize: '13.5px', margin: '0 0 20px', lineHeight: 1.5 }}>
            Akun ini tidak terdaftar sebagai staf operasional.
          </p>
          <a href="/akun" className="ue-btn ue-btn-primary" style={{ width: '100%' }}>
            Kembali ke Akun
          </a>
        </div>
      </div>
    );
  }

  return <AdminSidebar user={user}>{children}</AdminSidebar>;
}
