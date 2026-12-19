import React, { useEffect, useState } from 'react';
import {
  Archive,
  Eye,
  ImagePlus,
  Pencil,
  Plus,
  Power,
  Trash2,
} from 'lucide-react';
import { JobVacancy } from '../../types/gcc';
import { apiRequest, formatDateID, readFileAsDataUrl } from '../../services/api';
import { ConfirmModal, DataTable, Modal, useToast } from '../../components/ui';

type CompanyJobRow = JobVacancy & { applicantCount?: number };

const EMPTY_JOB = {
  title: '',
  category: 'Manufaktur',
  location: 'Batang',
  employmentType: 'Penuh Waktu' as JobVacancy['employmentType'],
  salaryRange: '',
  facilities: '',
  minEducation: 'SMA / SMK',
  deadline: '',
  quota: 1,
  description: '',
  requirements: '',
  requiredCompetencies: '',
  imageDataUrl: '',
};

export const CompanyJobsTab: React.FC<{
  companyId: string;
  canManage: boolean;
  canDelete: boolean;
  isVerified: boolean;
}> = ({ companyId, canManage, canDelete, isVerified }) => {
  const { pushToast } = useToast();
  const [items, setItems] = useState<CompanyJobRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CompanyJobRow | null>(null);
  const [detailTarget, setDetailTarget] = useState<CompanyJobRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CompanyJobRow | null>(null);
  const [form, setForm] = useState(EMPTY_JOB);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ items: CompanyJobRow[] }>(
        `/api/company-portal/jobs?companyId=${encodeURIComponent(companyId)}`,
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

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_JOB);
    setModalOpen(true);
  };

  const openEdit = (job: CompanyJobRow) => {
    setEditing(job);
    setForm({
      title: job.title,
      category: job.category,
      location: job.location,
      employmentType: job.employmentType,
      salaryRange: job.salaryRange || '',
      facilities: job.facilities || '',
      minEducation: job.minEducation || 'SMA / SMK',
      deadline: job.deadline,
      quota: job.quota,
      description: job.description || '',
      requirements: (job.requirements || []).join('\n'),
      requiredCompetencies: (job.requiredCompetencies || []).join(', '),
      imageDataUrl: job.imageDataUrl || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const payload = {
      ...form,
      companyId,
      quota: Number(form.quota) || 1,
      requirements: form.requirements.split('\n').map((s) => s.trim()).filter(Boolean),
      requiredCompetencies: form.requiredCompetencies.split(',').map((s) => s.trim()).filter(Boolean),
    };
    try {
      if (editing) {
        await apiRequest(`/api/company-portal/jobs/${editing.id}?companyId=${encodeURIComponent(companyId)}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        pushToast('Lowongan berhasil diperbarui.');
      } else {
        await apiRequest(`/api/company-portal/jobs?companyId=${encodeURIComponent(companyId)}`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        pushToast('Lowongan dibuat dan menunggu persetujuan publikasi BKK bila diperlukan.');
      }
      setModalOpen(false);
      await load();
    } catch (err: any) {
      pushToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (job: CompanyJobRow, status: JobVacancy['status']) => {
    try {
      await apiRequest(`/api/company-portal/jobs/${job.id}/status?companyId=${encodeURIComponent(companyId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, companyId }),
      });
      pushToast(`Status lowongan diubah menjadi ${status}.`);
      await load();
    } catch (err: any) {
      pushToast(err.message, 'error');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiRequest(`/api/company-portal/jobs/${deleteTarget.id}?companyId=${encodeURIComponent(companyId)}`, {
        method: 'DELETE',
      });
      pushToast('Lowongan berhasil dihapus.');
      setDeleteTarget(null);
      await load();
    } catch (err: any) {
      pushToast(err.message, 'error');
    }
  };

  const statusLabel = (s: string) => {
    if (s === 'open') return <span className="text-emerald-700 font-semibold">Aktif</span>;
    if (s === 'pending') return <span className="text-amber-700 font-semibold">Menunggu BKK</span>;
    if (s === 'archived') return <span className="text-slate-500 font-semibold">Diarsipkan</span>;
    return <span className="text-rose-700 font-semibold">Nonaktif</span>;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-[#0F2240]">Manajemen Lowongan Pekerjaan</h2>
          <p className="text-xs text-slate-500">Kelola publikasi, poster, kuota, fasilitas, persyaratan, penutupan, dan arsip lowongan.</p>
        </div>
        {canManage && isVerified && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white hover:bg-[#173056] whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5 text-[#D8B565]" />
            <span>Tambah Lowongan</span>
          </button>
        )}
      </div>

      <DataTable
        data={items}
        loading={loading}
        searchPlaceholder="Cari judul, lokasi, pendidikan..."
        exportFilename="company-lowongan.csv"
        onRefresh={() => void load()}
        filterKey="status"
        filterOptions={['open', 'pending', 'closed', 'archived']}
        columns={[
          {
            key: 'title',
            label: 'Lowongan',
            sortable: true,
            render: (r) => (
              <div className="flex items-center gap-2.5 min-w-0">
                {r.imageDataUrl && <img src={r.imageDataUrl} alt="" className="h-9 w-9 rounded object-cover border border-slate-200 shrink-0" />}
                <div className="min-w-0">
                  <p className="font-semibold text-[#0F2240] truncate">{r.title}</p>
                  <p className="text-[11px] text-slate-500 truncate">{r.employmentType} · {r.minEducation || 'SMA / SMK'}</p>
                </div>
              </div>
            ),
          },
          { key: 'location', label: 'Lokasi' },
          { key: 'quota', label: 'Kuota', align: 'right', sortable: true },
          { key: 'applicantCount', label: 'Pelamar', align: 'right', render: (r) => r.applicantCount || 0 },
          { key: 'deadline', label: 'Batas', render: (r) => formatDateID(r.deadline) },
          { key: 'status', label: 'Status', render: (r) => statusLabel(r.status) },
        ]}
        actions={(r) => (
          <div className="flex items-center justify-end gap-1">
            <button type="button" onClick={() => setDetailTarget(r)} className="rounded p-1.5 text-[#0F2240] hover:bg-slate-100" title="Detail">
              <Eye className="h-3.5 w-3.5" />
            </button>
            {canManage && isVerified && (
              <>
                <button type="button" onClick={() => openEdit(r)} className="rounded p-1.5 text-[#0F2240] hover:bg-slate-100" title="Edit">
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                {r.status === 'open' ? (
                  <button type="button" onClick={() => void handleStatusChange(r, 'closed')} className="rounded p-1.5 text-amber-700 hover:bg-amber-50" title="Nonaktifkan">
                    <Power className="h-3.5 w-3.5" />
                  </button>
                ) : r.status === 'closed' ? (
                  <button type="button" onClick={() => void handleStatusChange(r, 'open')} className="rounded p-1.5 text-emerald-700 hover:bg-emerald-50" title="Aktifkan">
                    <Power className="h-3.5 w-3.5" />
                  </button>
                ) : null}
                {r.status !== 'archived' && (
                  <button type="button" onClick={() => void handleStatusChange(r, 'archived')} className="rounded p-1.5 text-slate-600 hover:bg-slate-100" title="Arsipkan">
                    <Archive className="h-3.5 w-3.5" />
                  </button>
                )}
              </>
            )}
            {canDelete && isVerified && (
              <button type="button" onClick={() => setDeleteTarget(r)} className="rounded p-1.5 text-rose-700 hover:bg-rose-50" title="Hapus">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}
      />

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Lowongan Pekerjaan' : 'Tambah Lowongan Baru'} size="lg">
        <form onSubmit={handleSave} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="text-xs font-medium text-slate-700">Judul Posisi *</label>
              <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">Kategori</label>
              <input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">Lokasi Kerja *</label>
              <input required value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">Jenis Pekerjaan</label>
              <select value={form.employmentType} onChange={(e) => setForm({ ...form, employmentType: e.target.value as JobVacancy['employmentType'] })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white">
                <option>Penuh Waktu</option>
                <option>Magang</option>
                <option>Kontrak</option>
                <option>Freelance</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">Pendidikan Minimal</label>
              <select value={form.minEducation} onChange={(e) => setForm({ ...form, minEducation: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white">
                <option>SMA / SMK</option>
                <option>D3</option>
                <option>S1</option>
                <option>Semua Jenjang</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">Jumlah Kebutuhan (Kuota) *</label>
              <input required type="number" min={1} value={form.quota} onChange={(e) => setForm({ ...form, quota: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">Batas Pendaftaran *</label>
              <input required type="date" value={form.deadline} onChange={(e) => setForm({ ...form, deadline: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">Kisaran Gaji</label>
              <input value={form.salaryRange} onChange={(e) => setForm({ ...form, salaryRange: e.target.value })} placeholder="Rp 3.000.000 – Rp 4.500.000" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">Fasilitas / Tunjangan</label>
              <input value={form.facilities} onChange={(e) => setForm({ ...form, facilities: e.target.value })} placeholder="BPJS, Makan Siang, Mess" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
          </div>

          <div>
            <label className="text-xs font-medium text-slate-700">Kompetensi Dibutuhkan (pisahkan koma)</label>
            <input value={form.requiredCompetencies} onChange={(e) => setForm({ ...form, requiredCompetencies: e.target.value })} placeholder="Microsoft Excel, Quality Control, K3 Industri" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">Persyaratan (satu poin per baris)</label>
            <textarea rows={3} value={form.requirements} onChange={(e) => setForm({ ...form, requirements: e.target.value })} placeholder="Usia maksimal 24 tahun&#10;Bersedia bekerja shift&#10;Disiplin dan teliti" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">Deskripsi Pekerjaan</label>
            <textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
          </div>

          <div className="flex items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-[#0F2240] hover:bg-slate-50">
              <ImagePlus className="h-3.5 w-3.5 text-[#9E771E]" />
              <span>{form.imageDataUrl ? 'Ganti Poster' : 'Upload Poster'}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f) return;
                  void readFileAsDataUrl(f)
                    .then((url) => setForm((prev) => ({ ...prev, imageDataUrl: url })))
                    .catch((err) => pushToast(err.message, 'error'));
                }}
              />
            </label>
            {form.imageDataUrl && (
              <div className="flex items-center gap-2">
                <img src={form.imageDataUrl} alt="Preview poster" className="h-12 w-12 rounded object-cover border border-slate-200" />
                <button type="button" onClick={() => setForm({ ...form, imageDataUrl: '' })} className="text-[11px] text-rose-700 hover:underline">Hapus</button>
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs">Batal</button>
            <button type="submit" disabled={saving} className="rounded-lg bg-[#0F2240] px-5 py-2 text-xs font-semibold text-white disabled:opacity-60">
              {saving ? 'Menyimpan...' : editing ? 'Simpan Perubahan' : 'Ajukan Lowongan'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(detailTarget)} onClose={() => setDetailTarget(null)} title={detailTarget?.title || 'Detail Lowongan'} subtitle={detailTarget?.companyName}>
        {detailTarget && (
          <div className="space-y-3 text-xs text-slate-700">
            {detailTarget.imageDataUrl && (
              <img src={detailTarget.imageDataUrl} alt={detailTarget.title} className="w-full max-h-60 object-cover rounded-lg border border-slate-200" />
            )}
            <div className="grid grid-cols-2 gap-2">
              <p><strong>Lokasi:</strong> {detailTarget.location}</p>
              <p><strong>Tipe:</strong> {detailTarget.employmentType}</p>
              <p><strong>Pendidikan Min.:</strong> {detailTarget.minEducation || 'SMA / SMK'}</p>
              <p><strong>Kuota:</strong> {detailTarget.quota} orang</p>
              <p><strong>Gaji:</strong> {detailTarget.salaryRange || '-'}</p>
              <p><strong>Batas:</strong> {formatDateID(detailTarget.deadline)}</p>
            </div>
            {detailTarget.facilities && <p><strong>Fasilitas:</strong> {detailTarget.facilities}</p>}
            {detailTarget.description && <p className="leading-relaxed whitespace-pre-line">{detailTarget.description}</p>}
            {(detailTarget.requiredCompetencies || []).length > 0 && (
              <p><strong>Kompetensi:</strong> {detailTarget.requiredCompetencies.join(', ')}</p>
            )}
            {(detailTarget.requirements || []).length > 0 && (
              <div>
                <strong>Persyaratan:</strong>
                <ul className="list-disc pl-5 mt-1 space-y-0.5">
                  {detailTarget.requirements.map((req, idx) => <li key={idx}>{req}</li>)}
                </ul>
              </div>
            )}
          </div>
        )}
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Hapus Lowongan?"
        description={`Lowongan "${deleteTarget?.title || ''}" akan dihapus permanen.`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
      />
    </div>
  );
};
