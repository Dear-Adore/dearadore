'use client';

import { useState, useEffect } from 'react';
import { Upload, RefreshCw, ExternalLink } from 'lucide-react';
import { approveWithdrawal, getWithdrawals } from '../../actions/withdrawActions';

export default function WithdrawalsAdminPage() {
  const [withdrawals, setWithdrawals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploadingId, setUploadingId] = useState(null);

  useEffect(() => {
    fetchWithdrawals();
  }, []);

  const fetchWithdrawals = async () => {
    setLoading(true);
    const res = await getWithdrawals();
    if (res.success) setWithdrawals(res.data);
    setLoading(false);
  };

  const handleUploadProof = async (e, withdrawId) => {
    const file = e.target.files[0];
    if (!file) return;

    setUploadingId(withdrawId);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('upload_preset', 'dearadore_preset');
      formData.append('folder', `withdraw/${withdrawId}`);

      const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || 'dcwq2i77b';
      const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();

      if (res.ok && data.secure_url) {
        const updateRes = await approveWithdrawal(withdrawId, data.secure_url);
        if (updateRes.success) fetchWithdrawals();
        else alert('Gagal: ' + updateRes.error);
      } else {
        alert('Gagal unggah bukti.');
      }
    } catch (error) {
      alert('Terjadi kesalahan unggah.');
    }
    setUploadingId(null);
  };

  return (
    <div className="ue-page">
      <div className="ue-header">
        <div>
          <div className="ue-eyebrow">OPERASIONAL</div>
          <h1 className="ue-title">Penarikan Komisi</h1>
        </div>
        <div className="ue-actions">
          <button
            type="button"
            className="ue-icon-btn"
            onClick={fetchWithdrawals}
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
        ) : withdrawals.length === 0 ? (
          <div style={{ padding: '32px', textAlign: 'center', color: '#94A3B8', fontSize: '13px' }}>
            Belum ada permintaan penarikan.
          </div>
        ) : (
          <div className="ue-table-wrap">
            <table className="ue-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Agen</th>
                  <th>Tujuan</th>
                  <th style={{ textAlign: 'right' }}>Bersih</th>
                  <th>Tanggal</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Bukti</th>
                </tr>
              </thead>
              <tbody>
                {withdrawals.map((w) => (
                  <tr key={w.id}>
                    <td className="ue-mono" style={{ color: '#64748B' }}>
                      {w.id.slice(0, 8)}
                    </td>
                    <td style={{ fontWeight: 600 }}>{w.agentName || '—'}</td>
                    <td>
                      <div style={{ fontWeight: 500 }}>{w.paymentMethod}</div>
                      <div className="ue-mono" style={{ fontSize: '11.5px', color: '#64748B' }}>
                        {w.accountNumber}
                      </div>
                    </td>
                    <td className="ue-num" style={{ textAlign: 'right' }}>
                      <div style={{ fontWeight: 600 }}>
                        Rp {(w.amount - (w.adminFee || 2500)).toLocaleString('id-ID')}
                      </div>
                      <div style={{ fontSize: '11px', color: '#94A3B8' }}>
                        Kotor Rp {w.amount.toLocaleString('id-ID')}
                      </div>
                    </td>
                    <td className="ue-num" style={{ color: '#64748B', whiteSpace: 'nowrap' }}>
                      {new Date(w.createdAt).toLocaleDateString('id-ID')}
                    </td>
                    <td>
                      <span
                        className={`ue-pill ${
                          w.status === 'completed' ? 'ue-pill-pos' : 'ue-pill-warn'
                        }`}
                      >
                        {w.status === 'completed' ? 'Selesai' : 'Menunggu'}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      {w.status === 'completed' && w.proofUrl ? (
                        <a
                          href={w.proofUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="ue-btn ue-btn-sm"
                        >
                          Bukti <ExternalLink size={12} />
                        </a>
                      ) : (
                        <>
                          <input
                            type="file"
                            id={`upload-${w.id}`}
                            style={{ display: 'none' }}
                            onChange={(e) => handleUploadProof(e, w.id)}
                            accept="image/*"
                          />
                          <label htmlFor={`upload-${w.id}`} className="ue-btn ue-btn-sm">
                            <Upload size={12} />
                            {uploadingId === w.id ? 'Mengunggah…' : 'Unggah'}
                          </label>
                        </>
                      )}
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
