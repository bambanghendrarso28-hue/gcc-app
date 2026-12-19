import React, { useEffect, useState } from 'react';
import { CheckCircle2, Download, Plus } from 'lucide-react';
import { PlacementRecord, UploadedDocFile } from '../../types/gcc';
import { apiRequest, downloadDataUrl, formatDateID, readDocumentAsDataUrl } from '../../services/api';
import { DataTable, Modal, useToast } from '../../components/ui';

export const CompanyPlacementsTab: React.FC<{
  companyId: string;
  canManage: boolean;
  isVerified: boolean;
}> = ({ companyId, canManage, isVerified }) => {
  const { pushToast } = useToast();
  const [items, setItems] = useState<PlacementRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [confirmTarget, setConfirmTarget] = useState<PlacementRecord | null>(null);
  const [proofFile, setProofFile] = useState<UploadedDocFile | null>(null);
  const [confirmNotes, setConfirmNotes] = useState('');

  const [form, setForm] = useState<{
    candidateName: string;
    position: string;
    startDate: string;
    location: string;
    employmentType: PlacementRecord['employmentType'];
    placementStatus: PlacementRecord['placementStatus'];
    notes: string;
    proofFile: UploadedDocFile | null;
  }>({
    candidateName: '',
    position: '',
    startDate: '',
    location: 'Batang',
    employmentType: 'Penuh Waktu',
    placementStatus: 'Menunggu Konfirmasi',
    notes: '',
    proofFile: null,
  });

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ items: PlacementRecord[] }>(
        `/api/company-portal/placements?companyId=${encodeURIComponent(companyId)}`,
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
      await apiRequest(`/api/company-portal/placements?companyId=${encodeURIComponent(companyId)}`, {
        method: 'POST',
        body: JSON.stringify({ ...form, companyId }),
      });
      pushToast('Laporan penempatan kerja berhasil disimpan.');
      setCreateOpen(false);
      setForm({
        candidateName: '',
        position: '',
        startDate: '',
        location: 'Batang',
        employmentType: 'Penuh Waktu',
        placementStatus: 'Menunggu Konfirmasi',
        notes: '',
        proofFile: null,
      });
      await load();
    } catch (err: any) {
      pushToast(err.message, 'error');
    }
  };

  const handleConfirmWorking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmTarget) return;
    try {
      await apiRequest(`/api/company-portal/placements/${confirmTarget.id}?companyId=${encodeURIComponent(companyId)}`, {
        method: 'PUT',
        body: JSON.stringify({
          companyId,
          placementStatus: 'Terkonfirmasi',
          activeWorking: true,
          notes: confirmNotes || confirmTarget.notes,
          ...(proofFile ? { proofFile } : {}),
        }),
      });
      pushToast(`Penempatan ${confirmTarget.candidateName} resmi terkonfirmasi.`);
      setConfirmTarget(null);
      setProofFile(null);
      setConfirmNotes('');
      await load();
    } catch (err: any) {
      pushToast(err.message, 'error');
    }
  };

  const handleDownloadProof = async (id: string) => {
    try {
      const file = await apiRequest<UploadedDocFile>(
        `/api/company-portal/placements/${id}/proof?companyId=${encodeURIComponent(companyId)}`,
      );
      downloadDataUrl(file.dataUrl, file.fileName);
    } catch (err: any) {
      pushToast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-[#0F2240]">Data Penempatan Kerja</h2>
          <p className="text-xs text-slate-500">
            Penempatan baru dihitung sebagai <strong>terkonfirmasi</strong> setelah perusahaan mengonfirmasi mulai bekerja atau melampirkan bukti penempatan.
          </p>
        </div>
        {canManage && isVerified && (
          <button type="button" onClick={() => setCreateOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0">
            <Plus className="h-3.5 w-3.5 text-[#D8B565]" />
            <span>Laporkan Penempatan</span>
          </button>
        )}
      </div>

      <DataTable
        data={items}
        loading={loading}
        searchPlaceholder="Cari nama kandidat atau posisi..."
        exportFilename="company-penempatan-kerja.csv"
        onRefresh={() => void load()}
        filterKey="placementStatus"
        filterOptions={['Menunggu Konfirmasi', 'Terkonfirmasi', 'Selesai', 'Mengundurkan Diri']}
        columns={[
          { key: 'candidateName', label: 'Kandidat', sortable: true, render: (r) => (<div><p className="font-semibold text-[#0F2240]">{r.candidateName}</p><p className="text-[11px] text-slate-500">{r.position}</p></div>) },
          { key: 'employmentType', label: 'Jenis & Lokasi', render: (r) => `${r.employmentType} · ${r.location}` },
          { key: 'startDate', label: 'Mulai Kerja', render: (r) => formatDateID(r.startDate) },
          { key: 'placementStatus', label: 'Status Penempatan', render: (r) => (
            <span className={r.placementStatus === 'Terkonfirmasi' ? 'text-emerald-700 font-semibold' : r.placementStatus === 'Menunggu Konfirmasi' ? 'text-amber-700 font-semibold' : 'text-slate-600 font-medium'}>
              {r.placementStatus}
            </span>
          ) },
          { key: 'activeWorking', label: 'Aktif Bekerja', render: (r) => r.activeWorking ? 'Ya' : 'Belum' },
        ]}
        actions={(r) => (
          <div className="flex items-center justify-end gap-1">
            {r.proofFile && (
              <button type="button" onClick={() => void handleDownloadProof(r.id)} className="rounded p-1.5 text-[#0F2240] hover:bg-slate-100" title="Unduh Bukti">
                <Download className="h-3.5 w-3.5" />
              </button>
            )}
            {canManage && isVerified && r.placementStatus === 'Menunggu Konfirmasi' && (
              <button
                type="button"
                onClick={() => {
                  setConfirmTarget(r);
                  setConfirmNotes(r.notes || '');
                  setProofFile(null);
                }}
                className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 whitespace-nowrap"
              >
                <CheckCircle2 className="h-3 w-3" />
                <span>Konfirmasi</span>
              </button>
            )}
          </div>
        )}
      />

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Laporkan Penempatan Kerja">
        <form onSubmit={handleCreate} className="space-y-3">
          <div><label className="text-xs font-medium text-slate-700">Nama Kandidat *</label><input required value={form.candidateName} onChange={(e) => setForm({ ...form, candidateName: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          <div><label className="text-xs font-medium text-slate-700">Posisi Pekerjaan *</label><input required value={form.position} onChange={(e) => setForm({ ...form, position: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-xs font-medium text-slate-700">Tanggal Mulai *</label><input required type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
            <div><label className="text-xs font-medium text-slate-700">Lokasi Kerja</label><input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-slate-700">Jenis Pekerjaan</label>
              <select value={form.employmentType} onChange={(e) => setForm({ ...form, employmentType: e.target.value as PlacementRecord['employmentType'] })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white">
                <option>Penuh Waktu</option><option>Magang</option><option>Kontrak</option><option>Freelance</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">Status Penempatan</label>
              <select value={form.placementStatus} onChange={(e) => setForm({ ...form, placementStatus: e.target.value as PlacementRecord['placementStatus'] })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white">
                <option>Menunggu Konfirmasi</option><option>Terkonfirmasi</option>
              </select>
            </div>
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">Bukti Penempatan / Surat Kontrak (opsional, PDF/Gambar)</label>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,application/pdf"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                void readDocumentAsDataUrl(f, { imageOnly: false })
                  .then((parsed) => setForm((prev) => ({ ...prev, proofFile: parsed })))
                  .catch((err) => pushToast(err.message, 'error'));
              }}
              className="mt-1 block w-full text-xs text-slate-600"
            />
          </div>
          <div><label className="text-xs font-medium text-slate-700">Catatan</label><textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs">Batal</button>
            <button type="submit" className="rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white">Simpan</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(confirmTarget)} onClose={() => setConfirmTarget(null)} title={`Konfirmasi Mulai Bekerja: ${confirmTarget?.candidateName || ''}`} subtitle={confirmTarget?.position}>
        <form onSubmit={handleConfirmWorking} className="space-y-3">
          <p className="text-xs text-slate-600">Dengan mengonfirmasi, kandidat akan dihitung sebagai <strong>penempatan terkonfirmasi</strong> pada statistik perusahaan dan BKK.</p>
          <div>
            <label className="text-xs font-medium text-slate-700">Unggah Bukti Mulai Bekerja (opsional, PDF/Gambar)</label>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,application/pdf"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                void readDocumentAsDataUrl(f, { imageOnly: false })
                  .then((parsed) => setProofFile(parsed))
                  .catch((err) => pushToast(err.message, 'error'));
              }}
              className="mt-1 block w-full text-xs text-slate-600"
            />
          </div>
          <div><label className="text-xs font-medium text-slate-700">Catatan</label><textarea rows={2} value={confirmNotes} onChange={(e) => setConfirmNotes(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setConfirmTarget(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs">Batal</button>
            <button type="submit" className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white">Konfirmasi Mulai Bekerja</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
