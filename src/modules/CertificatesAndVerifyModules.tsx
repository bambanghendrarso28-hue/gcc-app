import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { jsPDF } from 'jspdf';
import { CheckCircle2, Download, Plus, QrCode, Search, XCircle } from 'lucide-react';
import { DigitalCertificate, SafeUser } from '../types/gcc';
import { apiRequest, formatDateID } from '../services/api';
import { DataTable, Modal, SectionHeader, useToast } from '../components/ui';

// ---------------------------------------------------------------------------
// Module 9: Digital Certificates with QR Code
// ---------------------------------------------------------------------------
export const CertificatesModule: React.FC<{ user: SafeUser }> = ({ user }) => {
  const { pushToast } = useToast();
  const [items, setItems] = useState<DigitalCertificate[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [previewCert, setPreviewCert] = useState<DigitalCertificate | null>(null);
  const [qrUrl, setQrUrl] = useState('');
  const [form, setForm] = useState({
    holderName: '',
    userId: '',
    title: '',
    category: 'Pelatihan',
    issuer: 'BKK SMA Negeri 1 Subah',
    issueDate: new Date().toISOString().slice(0, 10),
    competencies: '',
  });

  const isStaff = user.role === 'super_admin' || user.role === 'admin_bkk';

  const load = async () => {
    setLoading(true);
    try { setItems((await apiRequest<{ items: DigitalCertificate[] }>('/api/certificates')).items || []); }
    catch (e: any) { pushToast(e.message, 'error'); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);

  useEffect(() => {
    if (!previewCert) { setQrUrl(''); return; }
    const verifyLink = `${window.location.origin}/?verify=${encodeURIComponent(previewCert.certNumber)}`;
    void QRCode.toDataURL(verifyLink, { width: 220, margin: 1, color: { dark: '#0F2240', light: '#FFFFFF' } })
      .then((url) => setQrUrl(url))
      .catch(() => setQrUrl(''));
  }, [previewCert]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/certificates', {
        method: 'POST',
        body: JSON.stringify({ ...form, competencies: form.competencies.split(',').map((s) => s.trim()).filter(Boolean) }),
      });
      pushToast('Sertifikat digital dengan QR Code berhasil diterbitkan.');
      setCreateOpen(false);
      await load();
    } catch (e: any) { pushToast(e.message, 'error'); }
  };

  const toggleStatus = async (cert: DigitalCertificate) => {
    const next = cert.status === 'valid' ? 'revoked' : 'valid';
    try {
      await apiRequest(`/api/certificates/${cert.id}/status`, { method: 'PUT', body: JSON.stringify({ status: next }) });
      pushToast(`Status sertifikat diubah menjadi ${next === 'valid' ? 'Sah' : 'Dicabut'}.`);
      await load();
    } catch (e: any) { pushToast(e.message, 'error'); }
  };

  const downloadCertPdf = async (cert: DigitalCertificate) => {
    const verifyLink = `${window.location.origin}/?verify=${encodeURIComponent(cert.certNumber)}`;
    const qrData = await QRCode.toDataURL(verifyLink, { width: 180, margin: 1, color: { dark: '#0F2240', light: '#FFFFFF' } });
    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    doc.setFillColor(15, 34, 64);
    doc.rect(0, 0, 842, 595, 'F');
    doc.setFillColor(255, 255, 255);
    doc.rect(24, 24, 794, 547, 'F');
    doc.setDrawColor(197, 154, 61);
    doc.setLineWidth(3);
    doc.rect(36, 36, 770, 523);

    doc.setTextColor(158, 119, 30);
    doc.setFontSize(12);
    doc.text('GANESHA CAREER CENTER · BKK SMA NEGERI 1 SUBAH', 421, 98, { align: 'center' });
    doc.setTextColor(15, 34, 64);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(34);
    doc.text('SERTIFIKAT DIGITAL', 421, 148, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(12);
    doc.setTextColor(100, 116, 139);
    doc.text(`Nomor: ${cert.certNumber}`, 421, 174, { align: 'center' });
    doc.text('Diberikan dengan bangga kepada:', 421, 224, { align: 'center' });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(28);
    doc.setTextColor(15, 34, 64);
    doc.text(cert.holderName, 421, 268, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(13);
    doc.setTextColor(71, 85, 105);
    doc.text(`Atas pencapaian pada ${cert.category}:`, 421, 314, { align: 'center' });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(17);
    doc.setTextColor(15, 34, 64);
    doc.text(cert.title, 421, 346, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(11);
    doc.setTextColor(100, 116, 139);
    doc.text(`Diterbitkan oleh ${cert.issuer}`, 90, 466);
    doc.text(`Tanggal Terbit: ${formatDateID(cert.issueDate)}`, 90, 486);
    doc.text(`Hash Verifikasi: ${cert.verificationHash}`, 90, 506);

    doc.addImage(qrData, 'PNG', 640, 412, 104, 104);
    doc.setFontSize(8.5);
    doc.text('Pindai QR untuk verifikasi publik', 692, 530, { align: 'center' });

    doc.save(`${cert.certNumber}.pdf`);
    pushToast('Sertifikat PDF berhasil diunduh.');
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Sertifikat Digital dengan QR Code"
        subtitle="Setiap sertifikat memiliki kode unik dan QR Code yang terhubung langsung ke halaman verifikasi publik."
        actions={isStaff && (
          <button type="button" onClick={() => setCreateOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white">
            <Plus className="h-3.5 w-3.5" />
            <span>Terbitkan Sertifikat</span>
          </button>
        )}
      />

      <DataTable
        data={items}
        loading={loading}
        searchPlaceholder="Cari nomor sertifikat, nama, program..."
        exportFilename="gcc-sertifikat.csv"
        onRefresh={() => void load()}
        filterKey="status"
        filterOptions={['valid', 'revoked']}
        columns={[
          { key: 'certNumber', label: 'Nomor Sertifikat', render: (r) => <span className="font-mono text-[11px] font-medium text-[#0F2240]">{r.certNumber}</span> },
          { key: 'holderName', label: 'Penerima', sortable: true },
          { key: 'title', label: 'Judul Sertifikat', sortable: true },
          { key: 'issueDate', label: 'Tanggal Terbit', sortable: true, render: (r) => formatDateID(r.issueDate) },
          { key: 'status', label: 'Status', render: (r) => r.status === 'valid' ? 'Sah' : 'Dicabut' },
        ]}
        actions={(r) => (
          <div className="inline-flex items-center gap-1.5">
            <button type="button" onClick={() => setPreviewCert(r)} className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-[#0F2240] hover:bg-slate-50">
              <QrCode className="h-3 w-3" />
              <span>QR</span>
            </button>
            <button type="button" onClick={() => void downloadCertPdf(r)} className="rounded bg-[#0F2240] px-2.5 py-1 text-[11px] font-medium text-white">PDF</button>
            {isStaff && (
              <button type="button" onClick={() => void toggleStatus(r)} className="rounded border border-slate-200 px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-50">
                {r.status === 'valid' ? 'Cabut' : 'Aktifkan'}
              </button>
            )}
          </div>
        )}
      />

      <Modal open={Boolean(previewCert)} onClose={() => setPreviewCert(null)} title="Pratinjau Sertifikat & QR Code" subtitle={previewCert?.certNumber} size="md">
        {previewCert && (
          <div className="space-y-4">
            <div className="rounded-xl border-2 border-[#C59A3D] bg-white p-6 text-center">
              <p className="text-[11px] font-semibold tracking-wider text-[#9E771E]">BKK SMA NEGERI 1 SUBAH</p>
              <h3 className="mt-1 font-display text-lg font-bold text-[#0F2240]">{previewCert.title}</h3>
              <p className="mt-2 text-sm font-semibold text-[#0F2240]">{previewCert.holderName}</p>
              <p className="text-xs text-slate-500 mt-0.5">Terbit {formatDateID(previewCert.issueDate)} · Hash {previewCert.verificationHash}</p>
              {qrUrl && <img src={qrUrl} alt={`QR Code ${previewCert.certNumber}`} className="mx-auto mt-4 h-36 w-36 rounded-lg border border-slate-200 p-1" />}
              <p className="mt-2 text-[11px] text-slate-500">Pindai QR Code untuk memvalidasi keaslian secara publik.</p>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setPreviewCert(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs">Tutup</button>
              <button type="button" onClick={() => void downloadCertPdf(previewCert)} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white">
                <Download className="h-3.5 w-3.5" />
                <span>Unduh PDF</span>
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Terbitkan Sertifikat Digital Baru">
        <form onSubmit={handleCreate} className="space-y-3">
          <div><label className="text-xs font-medium text-slate-700">Nama Penerima *</label><input required value={form.holderName} onChange={(e) => setForm({ ...form, holderName: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          <div><label className="text-xs font-medium text-slate-700">Judul Sertifikat *</label><input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-xs font-medium text-slate-700">Kategori</label><select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white"><option>Pelatihan</option><option>Kompetensi</option><option>Magang</option><option>Penghargaan</option></select></div>
            <div><label className="text-xs font-medium text-slate-700">Tanggal Terbit *</label><input required type="date" value={form.issueDate} onChange={(e) => setForm({ ...form, issueDate: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          </div>
          <div><label className="text-xs font-medium text-slate-700">Kompetensi (koma)</label><input value={form.competencies} onChange={(e) => setForm({ ...form, competencies: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          <div><label className="text-xs font-medium text-slate-700">User ID Peserta (opsional, untuk relasi akun)</label><input value={form.userId} onChange={(e) => setForm({ ...form, userId: e.target.value })} placeholder="USR-..." className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono" /></div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs">Batal</button>
            <button type="submit" className="rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white">Terbitkan</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Module 10: Public Certificate Verification Module
// ---------------------------------------------------------------------------
export const PublicVerifyModule: React.FC = () => {
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<any | null>(null);
  const [error, setError] = useState('');

  const verify = async () => {
    if (!query.trim()) return;
    setBusy(true);
    setError('');
    setResult(null);
    try { setResult(await apiRequest(`/api/public/verify/${encodeURIComponent(query.trim())}`)); }
    catch (e: any) { setError(e.message); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-5">
      <SectionHeader title="Verifikasi Sertifikat Publik" subtitle="Periksa keaslian sertifikat digital GCC tanpa membuka informasi pribadi sensitif." />
      <div className="rounded-xl border border-slate-200 bg-white p-6 max-w-2xl">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void verify()} placeholder="Contoh: GCC-CERT-2026-0001" className="w-full rounded-lg border border-slate-200 py-2.5 pl-9 pr-3 text-sm" />
          </div>
          <button type="button" disabled={busy} onClick={() => void verify()} className="rounded-lg bg-[#0F2240] px-5 py-2.5 text-xs font-semibold text-white">
            {busy ? 'Memeriksa...' : 'Verifikasi'}
          </button>
        </div>
        {error && (
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
            <XCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {result && (
          <div className="mt-5 rounded-xl border border-slate-200 bg-[#F8FAFC] p-5">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <p className="font-mono text-xs text-slate-500">{result.certNumber}</p>
                <h3 className="text-base font-bold text-[#0F2240]">{result.title}</h3>
              </div>
              <span className={`inline-flex items-center gap-1 text-xs font-semibold ${result.valid ? 'text-emerald-700' : 'text-rose-700'}`}>
                {result.valid ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
                <span>{result.valid ? 'Sah & Valid' : 'Dicabut'}</span>
              </span>
            </div>
            <dl className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div><dt className="text-slate-500">Nama Penerima</dt><dd className="font-semibold text-[#0F2240]">{result.holderName}</dd></div>
              <div><dt className="text-slate-500">Penerbit</dt><dd className="font-semibold text-[#0F2240]">{result.issuer}</dd></div>
              <div><dt className="text-slate-500">Tanggal Terbit</dt><dd className="font-semibold tabular-nums">{formatDateID(result.issueDate)}</dd></div>
              <div><dt className="text-slate-500">Kode Hash</dt><dd className="font-mono">{result.verificationHash}</dd></div>
            </dl>
          </div>
        )}
      </div>
    </div>
  );
};
