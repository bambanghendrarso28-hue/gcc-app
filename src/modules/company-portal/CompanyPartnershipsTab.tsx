import React, { useEffect, useState } from 'react';
import { Download, Plus, Star } from 'lucide-react';
import { PartnershipRecord, UploadedDocFile } from '../../types/gcc';
import { apiRequest, downloadDataUrl, formatDateID, readDocumentAsDataUrl } from '../../services/api';
import { DataTable, Modal, useToast } from '../../components/ui';

export const CompanyPartnershipsTab: React.FC<{
  companyId: string;
  canManage: boolean;
}> = ({ companyId, canManage }) => {
  const { pushToast } = useToast();
  const [items, setItems] = useState<PartnershipRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [detailTarget, setDetailTarget] = useState<PartnershipRecord | null>(null);
  const [form, setForm] = useState<{
    type: PartnershipRecord['type'];
    title: string;
    mouNumber: string;
    startDate: string;
    endDate: string;
    documentFile: UploadedDocFile | null;
  }>({ type: 'MoU', title: '', mouNumber: '', startDate: '', endDate: '', documentFile: null });

  const [evalScore, setEvalScore] = useState(5);
  const [evalNote, setEvalNote] = useState('');
  const [actTitle, setActTitle] = useState('');
  const [actDate, setActDate] = useState('');
  const [actNote, setActNote] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ items: PartnershipRecord[] }>(
        `/api/company-portal/partnerships?companyId=${encodeURIComponent(companyId)}`,
      );
      setItems(res.items || []);
    } catch (e: any) {
      pushToast(e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [companyId]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest(`/api/company-portal/partnerships?companyId=${encodeURIComponent(companyId)}`, {
        method: 'POST',
        body: JSON.stringify({ ...form, companyId }),
      });
      pushToast('Pengajuan kerja sama / MoU berhasil dikirim.');
      setCreateOpen(false);
      setForm({ type: 'MoU', title: '', mouNumber: '', startDate: '', endDate: '', documentFile: null });
      await load();
    } catch (err: any) {
      pushToast(err.message, 'error');
    }
  };

  const handleDownload = async (id: string) => {
    try {
      const file = await apiRequest<UploadedDocFile>(
        `/api/company-portal/partnerships/${id}/document?companyId=${encodeURIComponent(companyId)}`,
      );
      downloadDataUrl(file.dataUrl, file.fileName);
    } catch (err: any) {
      pushToast(err.message, 'error');
    }
  };

  const handleUpdateDetail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailTarget) return;
    try {
      const updated = await apiRequest<PartnershipRecord>(
        `/api/company-portal/partnerships/${detailTarget.id}?companyId=${encodeURIComponent(companyId)}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            companyId,
            evaluationScore: evalScore,
            evaluationNote: evalNote,
            ...(actTitle.trim() ? { newActivity: { title: actTitle.trim(), date: actDate, note: actNote.trim() } } : {}),
          }),
        },
      );
      pushToast('Evaluasi & riwayat kegiatan kerja sama tersimpan.');
      setDetailTarget(updated);
      setActTitle('');
      setActDate('');
      setActNote('');
      await load();
    } catch (err: any) {
      pushToast(err.message, 'error');
    }
  };

  const expiryBadge = (endDate: string) => {
    const days = Math.ceil((new Date(endDate).getTime() - Date.now()) / 86400000);
    if (Number.isNaN(days)) return '-';
    if (days < 0) return <span className="text-rose-700 font-semibold">Berakhir</span>;
    if (days <= 60) return <span className="text-amber-700 font-semibold">{days} hari lagi</span>;
    return <span className="text-slate-600">{formatDateID(endDate)}</span>;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-[#0F2240]">Manajemen Kemitraan & MoU</h2>
          <p className="text-xs text-slate-500">Kelola pengajuan kerja sama, dokumen MoU, masa berlaku, pengingat perpanjangan, kegiatan, dan evaluasi.</p>
        </div>
        {canManage && (
          <button type="button" onClick={() => setCreateOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0">
            <Plus className="h-3.5 w-3.5 text-[#D8B565]" />
            <span>Ajukan Kerja Sama</span>
          </button>
        )}
      </div>

      <DataTable
        data={items}
        loading={loading}
        searchPlaceholder="Cari judul atau nomor MoU..."
        exportFilename="company-kemitraan-mou.csv"
        onRefresh={() => void load()}
        filterKey="status"
        filterOptions={['Diajukan', 'Aktif', 'Perpanjangan', 'Berakhir', 'Ditolak']}
        columns={[
          { key: 'title', label: 'Kerja Sama', sortable: true, render: (r) => (<div><p className="font-semibold text-[#0F2240]">{r.title}</p><p className="text-[11px] text-slate-500">{r.type} · No. {r.mouNumber || '-'}</p></div>) },
          { key: 'startDate', label: 'Mulai', render: (r) => formatDateID(r.startDate) },
          { key: 'endDate', label: 'Berakhir', render: (r) => expiryBadge(r.endDate) },
          { key: 'evaluationScore', label: 'Evaluasi', render: (r) => r.evaluationScore ? <span className="inline-flex items-center gap-1 font-semibold text-[#9E771E]"><Star className="h-3 w-3" fill="currentColor" />{r.evaluationScore}/5</span> : '-' },
          { key: 'status', label: 'Status' },
        ]}
        actions={(r) => (
          <div className="flex items-center justify-end gap-1">
            {r.documentFile && (
              <button type="button" onClick={() => void handleDownload(r.id)} className="rounded p-1.5 text-[#0F2240] hover:bg-slate-100" title="Unduh MoU">
                <Download className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setDetailTarget(r);
                setEvalScore(r.evaluationScore || 5);
                setEvalNote(r.evaluationNote || '');
              }}
              className="rounded border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-[#0F2240] hover:bg-slate-50"
            >
              Kelola
            </button>
          </div>
        )}
      />

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Pengajuan Kerja Sama / MoU Baru">
        <form onSubmit={handleCreate} className="space-y-3">
          <div>
            <label className="text-xs font-medium text-slate-700">Jenis Kerja Sama *</label>
            <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as PartnershipRecord['type'] })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white">
              <option>MoU</option><option>Rekrutmen Khusus</option><option>Magang & PKL</option><option>Pelatihan Industri</option><option>Kunjungan Industri</option><option>Lainnya</option>
            </select>
          </div>
          <div><label className="text-xs font-medium text-slate-700">Judul Kerja Sama *</label><input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          <div><label className="text-xs font-medium text-slate-700">Nomor MoU</label><input value={form.mouNumber} onChange={(e) => setForm({ ...form, mouNumber: e.target.value })} placeholder="421.3/BKK/2026/001" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-xs font-medium text-slate-700">Mulai Berlaku *</label><input required type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
            <div><label className="text-xs font-medium text-slate-700">Berakhir *</label><input required type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">Dokumen MoU (PDF / Gambar · maks. 500 KB)</label>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,application/pdf"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                void readDocumentAsDataUrl(f, { imageOnly: false })
                  .then((parsed) => setForm((prev) => ({ ...prev, documentFile: parsed })))
                  .catch((err) => pushToast(err.message, 'error'));
              }}
              className="mt-1 block w-full text-xs text-slate-600"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs">Batal</button>
            <button type="submit" className="rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white">Kirim Pengajuan</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(detailTarget)} onClose={() => setDetailTarget(null)} title={detailTarget?.title || 'Kelola Kerja Sama'} subtitle={detailTarget ? `${detailTarget.type} · No. ${detailTarget.mouNumber || '-'}` : ''}>
        {detailTarget && (
          <form onSubmit={handleUpdateDetail} className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-medium text-slate-700">Skor Evaluasi (1–5)</label>
                <select value={evalScore} onChange={(e) => setEvalScore(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white">
                  {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} / 5</option>)}
                </select>
              </div>
              <div className="flex items-end">
                <p className="text-[11px] text-slate-500">Berlaku s.d. {formatDateID(detailTarget.endDate)}</p>
              </div>
            </div>
            <div>
              <label className="font-medium text-slate-700">Catatan Evaluasi Kerja Sama</label>
              <textarea rows={2} value={evalNote} onChange={(e) => setEvalNote(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>

            {canManage && (
              <div className="border-t border-slate-100 pt-3 space-y-2">
                <p className="font-semibold text-[#0F2240]">Tambah Riwayat Kegiatan (opsional)</p>
                <div className="grid grid-cols-2 gap-2">
                  <input value={actTitle} onChange={(e) => setActTitle(e.target.value)} placeholder="Nama kegiatan" className="rounded-lg border border-slate-200 px-3 py-2 text-xs" />
                  <input type="date" value={actDate} onChange={(e) => setActDate(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs" />
                </div>
                <input value={actNote} onChange={(e) => setActNote(e.target.value)} placeholder="Ringkasan hasil kegiatan" className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs" />
              </div>
            )}

            {(detailTarget.activities || []).length > 0 && (
              <div className="border-t border-slate-100 pt-3">
                <p className="font-semibold text-[#0F2240] mb-1.5">Riwayat Kegiatan</p>
                <ul className="space-y-1.5">
                  {detailTarget.activities.map((a) => (
                    <li key={a.id} className="rounded border border-slate-100 p-2">
                      <p className="font-medium text-[#0F2240]">{a.title} ({formatDateID(a.date)})</p>
                      {a.note && <p className="text-slate-600">{a.note}</p>}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {canManage && (
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setDetailTarget(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs">Tutup</button>
                <button type="submit" className="rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white">Simpan</button>
              </div>
            )}
          </form>
        )}
      </Modal>
    </div>
  );
};
