import React, { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { CompanyCompetencyProgram } from '../../types/gcc';
import { apiRequest, formatDateID } from '../../services/api';
import { DataTable, Modal, useToast } from '../../components/ui';

export const CompanyProgramsTab: React.FC<{
  companyId: string;
  canManage: boolean;
  isVerified: boolean;
}> = ({ companyId, canManage, isVerified }) => {
  const { pushToast } = useToast();
  const [items, setItems] = useState<CompanyCompetencyProgram[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    type: 'Pelatihan Khusus' as CompanyCompetencyProgram['type'],
    title: '',
    targetAudience: 'Siswa & Alumni SMA Negeri 1 Subah',
    startDate: '',
    endDate: '',
    quota: 25,
    description: '',
  });

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ items: CompanyCompetencyProgram[] }>(
        `/api/company-portal/programs?companyId=${encodeURIComponent(companyId)}`,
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest(`/api/company-portal/programs?companyId=${encodeURIComponent(companyId)}`, {
        method: 'POST',
        body: JSON.stringify({ ...form, companyId, quota: Number(form.quota) || 20 }),
      });
      pushToast('Pengajuan program pengembangan kompetensi berhasil dikirim ke BKK.');
      setOpen(false);
      setForm({
        type: 'Pelatihan Khusus',
        title: '',
        targetAudience: 'Siswa & Alumni SMA Negeri 1 Subah',
        startDate: '',
        endDate: '',
        quota: 25,
        description: '',
      });
      await load();
    } catch (err: any) {
      pushToast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-[#0F2240]">Program Pengembangan Kompetensi</h2>
          <p className="text-xs text-slate-500">Ajukan pelatihan khusus, magang, kunjungan industri, praktik kerja, atau rekrutmen khusus bersama BKK.</p>
        </div>
        {canManage && isVerified && (
          <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0">
            <Plus className="h-3.5 w-3.5 text-[#D8B565]" />
            <span>Ajukan Program</span>
          </button>
        )}
      </div>

      <DataTable
        data={items}
        loading={loading}
        searchPlaceholder="Cari judul atau jenis program..."
        exportFilename="company-program-kompetensi.csv"
        onRefresh={() => void load()}
        filterKey="status"
        filterOptions={['pending', 'approved', 'rejected', 'completed']}
        columns={[
          { key: 'title', label: 'Program', sortable: true, render: (r) => (<div><p className="font-semibold text-[#0F2240]">{r.title}</p><p className="text-[11px] text-slate-500">{r.type}</p></div>) },
          { key: 'targetAudience', label: 'Sasaran' },
          { key: 'startDate', label: 'Jadwal', render: (r) => `${formatDateID(r.startDate)} – ${formatDateID(r.endDate)}` },
          { key: 'quota', label: 'Kuota', align: 'right' },
          { key: 'status', label: 'Status', render: (r) => (
            <span className={r.status === 'approved' ? 'text-emerald-700 font-semibold' : r.status === 'rejected' ? 'text-rose-700 font-semibold' : 'text-amber-700 font-semibold'}>
              {r.status === 'approved' ? 'Disetujui (Tayang)' : r.status === 'rejected' ? 'Ditolak' : r.status === 'completed' ? 'Selesai' : 'Menunggu BKK'}
            </span>
          ) },
        ]}
      />

      <Modal open={open} onClose={() => setOpen(false)} title="Ajukan Program Industri / Kompetensi">
        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="text-xs font-medium text-slate-700">Jenis Program *</label>
            <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as CompanyCompetencyProgram['type'] })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white">
              <option>Pelatihan Khusus</option>
              <option>Program Magang</option>
              <option>Kunjungan Industri</option>
              <option>Praktik Kerja</option>
              <option>Rekrutmen Khusus</option>
              <option>Pengembangan Kompetensi</option>
            </select>
          </div>
          <div><label className="text-xs font-medium text-slate-700">Judul Program *</label><input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-xs font-medium text-slate-700">Tanggal Mulai *</label><input required type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
            <div><label className="text-xs font-medium text-slate-700">Tanggal Selesai</label><input type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-xs font-medium text-slate-700">Sasaran Peserta</label><input value={form.targetAudience} onChange={(e) => setForm({ ...form, targetAudience: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
            <div><label className="text-xs font-medium text-slate-700">Kuota</label><input type="number" min={1} value={form.quota} onChange={(e) => setForm({ ...form, quota: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          </div>
          <div><label className="text-xs font-medium text-slate-700">Deskripsi & Silabus Singkat</label><textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs">Batal</button>
            <button type="submit" className="rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white">Kirim Pengajuan</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
