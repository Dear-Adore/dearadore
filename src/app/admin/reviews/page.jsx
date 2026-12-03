'use client';

import { useState, useEffect } from 'react';
import { RefreshCw, Check, X } from 'lucide-react';
import { getReviews, updateReviewStatus } from '../../actions/adminActions';

export default function ReviewAndTestimonialsPage() {
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchReviews();
  }, []);

  const fetchReviews = async () => {
    setLoading(true);
    const res = await getReviews();
    if (res.success) setReviews(res.data);
    setLoading(false);
  };

  const handleStatusChange = async (id, status) => {
    await updateReviewStatus(id, status);
    fetchReviews();
  };

  return (
    <div className="ue-page">
      <div className="ue-header">
        <div>
          <div className="ue-eyebrow">OPERASIONAL</div>
          <h1 className="ue-title">Ulasan Klien</h1>
        </div>
        <div className="ue-actions">
          <button
            type="button"
            className="ue-icon-btn"
            onClick={fetchReviews}
            title="Segarkan"
            disabled={loading}
          >
            <RefreshCw size={15} />
          </button>
        </div>
      </div>

      <div className="ue-card">
        {loading ? (
          <div style={{ padding: '32px', textAlign: 'center', color: '#94A3B8', fontSize: '13px' }}>
            Memuat…
          </div>
        ) : reviews.length === 0 ? (
          <div style={{ padding: '32px', textAlign: 'center', color: '#94A3B8', fontSize: '13px' }}>
            Belum ada ulasan masuk.
          </div>
        ) : (
          <div className="ue-table-wrap">
            <table className="ue-table">
              <thead>
                <tr>
                  <th>Klien</th>
                  <th>Ulasan</th>
                  <th>Nilai</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {reviews.map((r) => (
                  <tr key={r.id}>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <div style={{ fontWeight: 600 }}>{r.clientName}</div>
                      <div style={{ fontSize: '11.5px', color: '#64748B' }}>{r.themeName}</div>
                    </td>
                    <td style={{ maxWidth: '420px', color: '#334155', lineHeight: 1.5 }}>
                      “{r.comment}”
                    </td>
                    <td className="ue-num" style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>
                      {Number(r.rating || 5).toFixed(1)} / 5
                    </td>
                    <td>
                      <span
                        className={`ue-pill ${
                          r.status === 'Approved'
                            ? 'ue-pill-pos'
                            : r.status === 'Rejected'
                            ? 'ue-pill-neg'
                            : 'ue-pill-warn'
                        }`}
                      >
                        {r.status === 'Approved'
                          ? 'Tampil'
                          : r.status === 'Rejected'
                          ? 'Ditolak'
                          : 'Menunggu'}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'inline-flex', gap: '6px' }}>
                        {r.status !== 'Approved' && (
                          <button
                            type="button"
                            className="ue-btn ue-btn-sm ue-btn-primary"
                            onClick={() => handleStatusChange(r.id, 'Approved')}
                          >
                            <Check size={12} /> Setujui
                          </button>
                        )}
                        {r.status !== 'Rejected' && (
                          <button
                            type="button"
                            className="ue-btn ue-btn-sm"
                            onClick={() => handleStatusChange(r.id, 'Rejected')}
                          >
                            <X size={12} /> Tolak
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
