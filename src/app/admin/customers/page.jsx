'use client';

import { useState, useEffect, useMemo } from 'react';
import { RefreshCw, Search, X } from 'lucide-react';
import { getUsers } from '../../actions/userActions';

export default function CustomerDirectoryPage() {
  const [usersList, setUsersList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');

  const fetchUsers = async () => {
    setLoading(true);
    try {
      const res = await getUsers();
      if (res.success) setUsersList(res.data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  const filteredUsers = useMemo(() => {
    return usersList.filter((u) => {
      if (roleFilter !== 'all' && (u.role || 'user') !== roleFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          (u.name || '').toLowerCase().includes(q) ||
          (u.email || '').toLowerCase().includes(q) ||
          (u.phone || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [usersList, roleFilter, searchQuery]);

  return (
    <div className="ue-page">
      <div className="ue-header">
        <div>
          <div className="ue-eyebrow">OPERASIONAL</div>
          <h1 className="ue-title">Pengguna</h1>
        </div>
        <div className="ue-actions">
          <button
            type="button"
            className="ue-icon-btn"
            onClick={fetchUsers}
            title="Segarkan"
            disabled={loading}
          >
            <RefreshCw size={15} />
          </button>
        </div>
      </div>

      <div className="ue-toolbar">
        <div className="ue-tabs">
          {[
            { id: 'all', label: 'Semua' },
            { id: 'user', label: 'Klien' },
            { id: 'admin', label: 'Admin' },
            { id: 'agent', label: 'Agent' },
            { id: 'sales', label: 'Sales' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setRoleFilter(tab.id)}
              className={`ue-tab ${roleFilter === tab.id ? 'active' : ''}`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="ue-search-pill">
          <Search size={15} color="#64748B" />
          <input
            type="text"
            placeholder="Cari nama atau email..."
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

      <div className="ue-card">
        {loading ? (
          <div style={{ padding: '32px', textAlign: 'center', color: '#94A3B8', fontSize: '13px' }}>
            Memuat…
          </div>
        ) : filteredUsers.length === 0 ? (
          <div style={{ padding: '32px', textAlign: 'center', color: '#94A3B8', fontSize: '13px' }}>
            Tidak ada pengguna.
          </div>
        ) : (
          <div className="ue-table-wrap">
            <table className="ue-table">
              <thead>
                <tr>
                  <th>Nama</th>
                  <th>Email</th>
                  <th>WhatsApp</th>
                  <th>Peran</th>
                  <th>Terdaftar</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((u) => {
                  const role = (u.role || 'user').toLowerCase();
                  const pillCls =
                    role === 'admin'
                      ? 'ue-pill-pos'
                      : role === 'agent' || role === 'finance' || role === 'sales'
                      ? 'ue-pill-warn'
                      : 'ue-pill-neutral';

                  return (
                    <tr key={u.id}>
                      <td>
                        <div style={{ fontWeight: 600, color: '#0F172A' }}>{u.name || '—'}</div>
                        <div className="ue-mono" style={{ fontSize: '11px', color: '#94A3B8' }}>
                          {u.id.slice(0, 8)}
                        </div>
                      </td>
                      <td style={{ color: '#334155' }}>{u.email || '—'}</td>
                      <td className="ue-mono" style={{ color: '#64748B' }}>
                        {u.phone || '—'}
                      </td>
                      <td>
                        <span className={`ue-pill ${pillCls}`} style={{ textTransform: 'capitalize' }}>
                          {role}
                        </span>
                      </td>
                      <td className="ue-num" style={{ color: '#64748B', whiteSpace: 'nowrap' }}>
                        {u.createdAt ? new Date(u.createdAt).toLocaleDateString('id-ID') : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
