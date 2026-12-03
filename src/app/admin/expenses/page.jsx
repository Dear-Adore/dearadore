'use client';

import { useState, useEffect, useMemo } from 'react';
import { Plus, X, RefreshCw } from 'lucide-react';
import { createExpense, getExpenses } from '../../actions/adminActions';

export default function ExpensesPage() {
  const [expenses, setExpenses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [formData, setFormData] = useState({ title: '', amount: '', category: 'Operasional' });

  useEffect(() => {
    fetchExpenses();
  }, []);

  const fetchExpenses = async () => {
    setLoading(true);
    const res = await getExpenses();
    if (res.success) setExpenses(res.data);
    setLoading(false);
  };

  const totalOutflow = useMemo(
    () => expenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0),
    [expenses]
  );

  const handleAddExpense = async (e) => {
    e.preventDefault();
    if (!formData.title || !formData.amount || !formData.category) return;

    const res = await createExpense(
      formData.title,
      parseInt(formData.amount, 10),
      formData.category
    );
    if (res.success) {
      setIsModalOpen(false);
      setFormData({ title: '', amount: '', category: 'Operasional' });
      fetchExpenses();
    } else {
      alert('Gagal: ' + res.error);
    }
  };

  return (
    <div className="ue-page">
      <div className="ue-header">
        <div>
          <div className="ue-eyebrow">OPERASIONAL</div>
          <h1 className="ue-title">Pengeluaran</h1>
        </div>
        <div className="ue-actions">
          <span className="ue-pill ue-pill-neutral ue-num" style={{ height: '36px', padding: '0 12px' }}>
            Total: Rp {totalOutflow.toLocaleString('id-ID')}
          </span>
          <button
            type="button"
            className="ue-icon-btn"
            onClick={fetchExpenses}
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
            <Plus size={15} /> Catat
          </button>
        </div>
      </div>

      <div className="ue-card">
        {loading ? (
          <div style={{ padding: '32px', textAlign: 'center', color: '#94A3B8', fontSize: '13px' }}>
            Memuat…
          </div>
        ) : expenses.length === 0 ? (
          <div style={{ padding: '32px', textAlign: 'center', color: '#94A3B8', fontSize: '13px' }}>
            Belum ada catatan pengeluaran.
          </div>
        ) : (
          <div className="ue-table-wrap">
            <table className="ue-table">
              <thead>
                <tr>
                  <th>Tanggal</th>
                  <th>Keterangan</th>
                  <th>Kategori</th>
                  <th style={{ textAlign: 'right' }}>Nominal</th>
                </tr>
              </thead>
              <tbody>
                {expenses.map((e) => (
                  <tr key={e.id}>
                    <td className="ue-num" style={{ color: '#64748B', whiteSpace: 'nowrap' }}>
                      {new Date(e.createdAt).toLocaleDateString('id-ID', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </td>
                    <td style={{ fontWeight: 500 }}>{e.title}</td>
                    <td>
                      <span className="ue-pill ue-pill-neutral">{e.category}</span>
                    </td>
                    <td className="ue-num" style={{ textAlign: 'right', fontWeight: 600 }}>
                      Rp {Number(e.amount || 0).toLocaleString('id-ID')}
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
          <div className="ue-modal" style={{ maxWidth: '400px' }}>
            <div className="ue-modal-head">
              <h3 className="ue-modal-title">Catat Pengeluaran</h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="ue-icon-btn"
                style={{ width: '32px', height: '32px' }}
              >
                <X size={15} />
              </button>
            </div>
            <form onSubmit={handleAddExpense} className="ue-modal-body">
              <div className="ue-field">
                <label>Keterangan</label>
                <input
                  type="text"
                  className="ue-input"
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  placeholder="Domain / Hosting / Iklan"
                  required
                />
              </div>
              <div className="ue-field">
                <label>Nominal (Rp)</label>
                <input
                  type="number"
                  min="1"
                  className="ue-input ue-num"
                  value={formData.amount}
                  onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                  placeholder="150000"
                  required
                />
              </div>
              <div className="ue-field">
                <label>Kategori</label>
                <select
                  className="ue-select"
                  value={formData.category}
                  onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                >
                  <option value="Operasional">Operasional</option>
                  <option value="Marketing">Marketing</option>
                  <option value="Software">Software & Hosting</option>
                  <option value="Aset">Aset</option>
                  <option value="Lainnya">Lainnya</option>
                </select>
              </div>
              <button
                type="submit"
                className="ue-btn ue-btn-primary"
                style={{ width: '100%', height: '42px', marginTop: '4px' }}
              >
                Simpan
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
