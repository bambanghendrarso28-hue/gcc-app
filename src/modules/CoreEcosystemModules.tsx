import React, { useEffect, useState } from 'react';
import { CalendarClock, CheckCircle2, Download, FileSpreadsheet, FolderOpen, ImagePlus, Pencil, Plus, Send, ShieldAlert, Trash2, Upload, Users, X } from 'lucide-react';
import {
  ApplicationStage,
  CareerJourneyEvent,
  CompanyPartner,
  InterviewInvitation,
  JobApplication,
  JobVacancy,
  SafeUser,
  TrainingProgram,
} from '../types/gcc';
import { apiRequest, exportRowsToCsv, exportWorkbookToExcel, formatDateID, readFileAsDataUrl } from '../services/api';
import { ConfirmModal, DataTable, EmptyState, ErrorState, Modal, SectionHeader, useToast } from '../components/ui';
import { AdminParticipantDocsModal } from '../components/AdminParticipantDocsModal';

// ---------------------------------------------------------------------------
// Module: Trainings
// ---------------------------------------------------------------------------
export const TrainingsModule: React.FC<{ user: SafeUser }> = ({ user }) => {
  const { pushToast } = useToast();
  const [items, setItems] = useState<TrainingProgram[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTraining, setEditingTraining] = useState<TrainingProgram | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TrainingProgram | null>(null);
  const [photoTarget, setPhotoTarget] = useState<TrainingProgram | null>(null);
  const [photoDraft, setPhotoDraft] = useState('');
  const [participantsTarget, setParticipantsTarget] = useState<TrainingProgram | null>(null);
  const [participantsRows, setParticipantsRows] = useState<Record<string, any>[]>([]);
  const [participantsSummary, setParticipantsSummary] = useState<Record<string, any>[]>([]);
  const [participantsLoading, setParticipantsLoading] = useState(false);
  const [docsTarget, setDocsTarget] = useState<{ id: string; name: string } | null>(null);
  const [exportBusy, setExportBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const canDownloadDocs = user.role === 'super_admin' || user.role === 'admin_bkk';
  const initialForm = {
    title: '',
    category: 'Manufaktur',
    organizer: 'BKK SMA Negeri 1 Subah',
    mode: 'Luring' as TrainingProgram['mode'],
    location: 'Aula SMAN 1 Subah',
    startDate: '',
    endDate: '',
    quota: 30,
    competencies: '',
    description: '',
    imageDataUrl: '',
    status: 'open' as TrainingProgram['status'],
  };
  const [form, setForm] = useState(initialForm);

  const isSuperAdmin = user.role === 'super_admin';
  const isStaff = isSuperAdmin || user.role === 'admin_bkk';

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<{ items: TrainingProgram[] }>('/api/trainings');
      setItems(res.items || []);
    } catch (e: any) { setError(e.message); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);

  const handleSelectPhoto = async (e: React.ChangeEvent<HTMLInputElement>, target: 'create' | 'edit') => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await readFileAsDataUrl(file);
      if (target === 'create') setForm((prev) => ({ ...prev, imageDataUrl: dataUrl }));
      else setPhotoDraft(dataUrl);
    } catch (err: any) {
      pushToast(err.message || 'Gagal membaca foto pelatihan.', 'error');
    }
  };

  const handleSavePhoto = async () => {
    if (!photoTarget) return;
    setBusy(true);
    try {
      await apiRequest(`/api/trainings/${photoTarget.id}/photo`, {
        method: 'PATCH',
        body: JSON.stringify({ imageDataUrl: photoDraft }),
      });
      pushToast(photoDraft ? 'Foto pelatihan berhasil diperbarui.' : 'Foto pelatihan dihapus.');
      setPhotoTarget(null);
      setPhotoDraft('');
      await load();
    } catch (e: any) {
      pushToast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const openCreateModal = () => {
    setEditingTraining(null);
    setForm(initialForm);
    setModalOpen(true);
  };

  const openEditModal = (item: TrainingProgram) => {
    setEditingTraining(item);
    setForm({
      title: item.title,
      category: item.category,
      organizer: item.organizer,
      mode: item.mode,
      location: item.location,
      startDate: item.startDate,
      endDate: item.endDate,
      quota: item.quota,
      competencies: (item.competencies || []).join(', '),
      description: item.description || '',
      imageDataUrl: item.imageDataUrl || '',
      status: item.status,
    });
    setModalOpen(true);
  };

  const handleSubmitTraining = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = {
        ...form,
        competencies: form.competencies.split(',').map((s) => s.trim()).filter(Boolean),
      };
      if (editingTraining) {
        await apiRequest(`/api/trainings/${editingTraining.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        pushToast('Program pelatihan berhasil diperbarui.');
      } else {
        await apiRequest('/api/trainings', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        pushToast('Program pelatihan berhasil ditambahkan.');
      }
      setModalOpen(false);
      setEditingTraining(null);
      setForm(initialForm);
      await load();
    } catch (e: any) { pushToast(e.message, 'error'); }
    finally { setBusy(false); }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await apiRequest(`/api/trainings/${deleteTarget.id}`, { method: 'DELETE' });
      pushToast(`Program pelatihan "${deleteTarget.title}" berhasil dihapus.`);
      setDeleteTarget(null);
      await load();
    } catch (e: any) {
      pushToast(e.message || 'Gagal menghapus program pelatihan.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleEnroll = async (id: string) => {
    try {
      await apiRequest(`/api/trainings/${id}/enroll`, { method: 'POST' });
      pushToast('Berhasil mendaftar pelatihan.');
      await load();
    } catch (e: any) { pushToast(e.message, 'error'); }
  };

  const handleExportAllTrainings = async (format: 'xlsx' | 'csv') => {
    setExportBusy(true);
    try {
      const res = await apiRequest<{
        participantsRows: Record<string, any>[];
        summaryRows: Record<string, any>[];
      }>('/api/admin/exports/training-participants');
      if (format === 'xlsx') {
        await exportWorkbookToExcel('gcc-peserta-pelatihan.xlsx', [
          { name: 'Peserta Pelatihan', rows: res.participantsRows || [] },
          { name: 'Rekap Pelatihan', rows: res.summaryRows || [] },
        ]);
      } else {
        const rows = res.participantsRows || [];
        const headers = rows.length > 0 ? Object.keys(rows[0]) : ['Keterangan'];
        exportRowsToCsv('gcc-peserta-pelatihan.csv', headers, rows.length > 0 ? rows : [{ Keterangan: 'Belum ada peserta pelatihan.' }]);
      }
      pushToast(`Spreadsheet peserta pelatihan (${format.toUpperCase()}) berhasil diunduh.`, 'success');
    } catch (e: any) {
      pushToast(e.message || 'Gagal mengekspor data peserta pelatihan.', 'error');
    } finally {
      setExportBusy(false);
    }
  };

  const openParticipantsModal = async (t: TrainingProgram) => {
    setParticipantsTarget(t);
    setParticipantsRows([]);
    setParticipantsSummary([]);
    setParticipantsLoading(true);
    try {
      const res = await apiRequest<{
        participantsRows: Record<string, any>[];
        summaryRows: Record<string, any>[];
      }>(`/api/admin/exports/training-participants?trainingId=${encodeURIComponent(t.id)}`);
      setParticipantsRows(res.participantsRows || []);
      setParticipantsSummary(res.summaryRows || []);
    } catch (e: any) {
      pushToast(e.message || 'Gagal memuat daftar peserta pelatihan.', 'error');
    } finally {
      setParticipantsLoading(false);
    }
  };

  const handleExportSingleTraining = async (format: 'xlsx' | 'csv') => {
    if (!participantsTarget) return;
    const slug = participantsTarget.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'pelatihan';
    if (format === 'xlsx') {
      await exportWorkbookToExcel(`peserta-${slug}.xlsx`, [
        { name: 'Peserta Pelatihan', rows: participantsRows },
        { name: 'Info Program', rows: participantsSummary },
      ]);
    } else {
      const headers = participantsRows.length > 0 ? Object.keys(participantsRows[0]) : ['Keterangan'];
      exportRowsToCsv(`peserta-${slug}.csv`, headers, participantsRows.length > 0 ? participantsRows : [{ Keterangan: 'Belum ada peserta terdaftar.' }]);
    }
    pushToast(`Daftar peserta "${participantsTarget.title}" berhasil diunduh.`, 'success');
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Program Pelatihan & Sertifikasi"
        subtitle="Tingkatkan kompetensi kerja melalui program resmi BKK dan mitra industri."
        actions={isStaff && (
          <>
            <button
              type="button"
              disabled={exportBusy}
              onClick={() => void handleExportAllTrainings('xlsx')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-[#0F2240] hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-[#9E771E]" />
              <span>{exportBusy ? 'Menyiapkan...' : 'Excel Peserta'}</span>
            </button>
            <button
              type="button"
              disabled={exportBusy}
              onClick={() => void handleExportAllTrainings('csv')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-[#0F2240] hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5 text-[#9E771E]" />
              <span>CSV</span>
            </button>
            <button type="button" onClick={openCreateModal} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white hover:bg-[#173056] whitespace-nowrap shrink-0">
              <Plus className="h-3.5 w-3.5" />
              <span>Tambah Pelatihan</span>
            </button>
          </>
        )}
      />
      {error ? <ErrorState message={error} onRetry={() => void load()} /> : (
        <DataTable
          data={items}
          loading={loading}
          searchPlaceholder="Cari judul pelatihan atau kategori..."
          exportFilename="gcc-pelatihan.csv"
          onRefresh={() => void load()}
          filterKey="status"
          filterOptions={['open', 'ongoing', 'completed', 'draft']}
          columns={[
            {
              key: 'title',
              label: 'Program Pelatihan',
              sortable: true,
              render: (r) => (
                <div className="flex items-center gap-3 min-w-0">
                  {r.imageDataUrl ? (
                    <img
                      src={r.imageDataUrl}
                      alt={`Foto ${r.title}`}
                      className="h-10 w-14 rounded-md object-cover border border-slate-200 shrink-0"
                    />
                  ) : (
                    <div className="h-10 w-14 rounded-md border border-dashed border-slate-200 bg-slate-50 flex items-center justify-center shrink-0">
                      <ImagePlus className="h-4 w-4 text-slate-300" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="font-semibold text-[#0F2240] truncate">{r.title}</p>
                    <p className="text-[11px] text-slate-500 truncate">{r.organizer}</p>
                  </div>
                </div>
              ),
            },
            { key: 'category', label: 'Kategori', sortable: true },
            { key: 'mode', label: 'Mode', render: (r) => `${r.mode} · ${r.location}` },
            { key: 'startDate', label: 'Mulai', sortable: true, render: (r) => formatDateID(r.startDate) },
            { key: 'enrolledUserIds', label: 'Peserta', align: 'right', render: (r) => `${r.enrolledUserIds.length}/${r.quota}` },
            { key: 'status', label: 'Status' },
          ]}
          actions={(r) => {
            const enrolled = r.enrolledUserIds.includes(user.id);
            if (isStaff) {
              return (
                <div className="flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => void openParticipantsModal(r)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#0F2240] hover:bg-slate-50 whitespace-nowrap shrink-0"
                    title="Lihat & unduh Excel peserta pelatihan ini"
                  >
                    <Users className="h-3 w-3 text-[#9E771E]" />
                    <span>Peserta</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { setPhotoTarget(r); setPhotoDraft(r.imageDataUrl || ''); }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#0F2240] hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    <Upload className="h-3 w-3 text-[#9E771E]" />
                    <span>{r.imageDataUrl ? 'Foto' : 'Upload Foto'}</span>
                  </button>
                  {isSuperAdmin && (
                    <>
                      <button
                        type="button"
                        onClick={() => openEditModal(r)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#0F2240] hover:bg-slate-50 whitespace-nowrap shrink-0"
                      >
                        <Pencil className="h-3 w-3 text-[#9E771E]" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(r)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-medium text-rose-700 hover:bg-rose-100 whitespace-nowrap shrink-0"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Hapus</span>
                      </button>
                    </>
                  )}
                </div>
              );
            }
            return user.role === 'peserta' ? (
              <button
                type="button"
                disabled={enrolled || r.enrolledUserIds.length >= r.quota}
                onClick={() => void handleEnroll(r.id)}
                className="rounded-lg bg-[#0F2240] px-3 py-1.5 text-[11px] font-medium text-white hover:bg-[#173056] disabled:opacity-45"
              >
                {enrolled ? 'Terdaftar' : 'Daftar'}
              </button>
            ) : null;
          }}
        />
      )}
      <Modal
        open={modalOpen}
        onClose={() => { setModalOpen(false); setEditingTraining(null); }}
        title={editingTraining ? 'Edit Program Pelatihan' : 'Tambah Program Pelatihan'}
        subtitle={editingTraining ? `ID: ${editingTraining.id}` : undefined}
        size="md"
      >
        <form onSubmit={handleSubmitTraining} className="space-y-3">
          <div><label className="text-xs font-medium text-slate-700">Judul Pelatihan *</label><input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div><label className="text-xs font-medium text-slate-700">Kategori</label><input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
            <div><label className="text-xs font-medium text-slate-700">Penyelenggara</label><input value={form.organizer} onChange={(e) => setForm({ ...form, organizer: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div><label className="text-xs font-medium text-slate-700">Mode</label><select value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value as TrainingProgram['mode'] })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white"><option value="Luring">Luring</option><option value="Daring">Daring</option><option value="Hybrid">Hybrid</option></select></div>
            <div><label className="text-xs font-medium text-slate-700">Status</label><select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as TrainingProgram['status'] })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white"><option value="open">Dibuka (open)</option><option value="ongoing">Berjalan (ongoing)</option><option value="completed">Selesai (completed)</option><option value="draft">Draf (draft)</option></select></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-xs font-medium text-slate-700">Tanggal Mulai *</label><input required type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
            <div><label className="text-xs font-medium text-slate-700">Tanggal Selesai</label><input type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-xs font-medium text-slate-700">Lokasi / Tautan</label><input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
            <div><label className="text-xs font-medium text-slate-700">Kuota</label><input type="number" min={Math.max(1, editingTraining?.enrolledUserIds.length || 1)} value={form.quota} onChange={(e) => setForm({ ...form, quota: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          </div>
          <div><label className="text-xs font-medium text-slate-700">Kompetensi (pisahkan koma)</label><input value={form.competencies} onChange={(e) => setForm({ ...form, competencies: e.target.value })} placeholder="K3 Industri, Quality Control" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          <div><label className="text-xs font-medium text-slate-700">Deskripsi</label><textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          <div>
            <label className="text-xs font-medium text-slate-700">Foto / Poster Pelatihan (opsional)</label>
            {form.imageDataUrl ? (
              <div className="mt-1.5 rounded-lg border border-slate-200 bg-slate-50 p-2.5 flex items-center gap-3">
                <img src={form.imageDataUrl} alt="Pratinjau foto pelatihan" className="h-20 w-28 rounded-md object-cover border border-slate-200 bg-white shrink-0" />
                <div className="flex flex-wrap gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-[#0F2240] hover:bg-slate-100">
                    <Upload className="h-3.5 w-3.5 text-[#9E771E]" />
                    <span>Ganti Foto</span>
                    <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => void handleSelectPhoto(e, 'create')} className="sr-only" />
                  </label>
                  <button type="button" onClick={() => setForm((prev) => ({ ...prev, imageDataUrl: '' }))} className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100">
                    <X className="h-3.5 w-3.5" />
                    <span>Hapus</span>
                  </button>
                </div>
              </div>
            ) : (
              <label className="mt-1.5 flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50/70 px-4 py-4 text-center hover:border-[#C59A3D] hover:bg-[#F7EFE0]/30">
                <ImagePlus className="h-5 w-5 text-[#9E771E]" />
                <span className="mt-1.5 text-xs font-semibold text-[#0F2240]">Pilih atau unggah foto pelatihan</span>
                <span className="text-[11px] text-slate-500">PNG, JPG, WebP · Maks 250 KB</span>
                <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => void handleSelectPhoto(e, 'create')} className="sr-only" />
              </label>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => { setModalOpen(false); setEditingTraining(null); }} className="rounded-lg border border-slate-200 px-4 py-2 text-xs">Batal</button>
            <button type="submit" disabled={busy} className="rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white">{busy ? 'Menyimpan...' : editingTraining ? 'Simpan Perubahan' : 'Simpan'}</button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(photoTarget)}
        onClose={() => { setPhotoTarget(null); setPhotoDraft(''); }}
        title="Kelola Foto Pelatihan"
        subtitle={photoTarget?.title}
        size="sm"
      >
        <div className="space-y-4">
          {photoDraft ? (
            <div className="space-y-2">
              <img src={photoDraft} alt="Pratinjau foto pelatihan" className="w-full h-48 rounded-lg object-cover border border-slate-200" />
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-[#0F2240] hover:bg-slate-50">
                  <Upload className="h-3.5 w-3.5 text-[#9E771E]" />
                  <span>Ganti Foto</span>
                  <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => void handleSelectPhoto(e, 'edit')} className="sr-only" />
                </label>
                <button type="button" onClick={() => setPhotoDraft('')} className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100">
                  <X className="h-3.5 w-3.5" />
                  <span>Hapus Foto</span>
                </button>
              </div>
            </div>
          ) : (
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50/70 px-4 py-8 text-center hover:border-[#C59A3D] hover:bg-[#F7EFE0]/30">
              <ImagePlus className="h-7 w-7 text-[#9E771E]" />
              <span className="mt-2 text-xs font-semibold text-[#0F2240]">Unggah Foto / Poster Pelatihan</span>
              <span className="mt-0.5 text-[11px] text-slate-500">Format PNG, JPG, atau WebP · Maksimal 250 KB</span>
              <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => void handleSelectPhoto(e, 'edit')} className="sr-only" />
            </label>
          )}
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button type="button" onClick={() => { setPhotoTarget(null); setPhotoDraft(''); }} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">Batal</button>
            <button type="button" disabled={busy} onClick={() => void handleSavePhoto()} className="rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white hover:bg-[#173056] disabled:opacity-60">
              {busy ? 'Menyimpan...' : 'Simpan Foto'}
            </button>
          </div>
        </div>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Hapus Program Pelatihan"
        description={
          deleteTarget
            ? `Apakah Anda yakin ingin menghapus program pelatihan "${deleteTarget.title}"? Tindakan ini akan tercatat di audit log dan memperbarui ringkasan Dashboard Utama.${deleteTarget.enrolledUserIds.length > 0 ? ` Saat ini terdapat ${deleteTarget.enrolledUserIds.length} peserta terdaftar.` : ''}`
            : ''
        }
        confirmLabel="Ya, Hapus Pelatihan"
        danger
        busy={busy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />

      <Modal
        open={Boolean(participantsTarget)}
        onClose={() => setParticipantsTarget(null)}
        title={`Peserta Pelatihan: ${participantsTarget?.title || ''}`}
        subtitle={participantsTarget ? `${participantsRows.length} terdaftar dari kuota ${participantsTarget.quota} peserta` : ''}
        size="lg"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
            <span className="text-xs text-slate-600">
              Unduh daftar peserta beserta kontak, asal sekolah, status dokumen, dan sertifikat.
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={participantsLoading}
                onClick={() => void handleExportSingleTraining('xlsx')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2240] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#173056] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-[#D8B565]" />
                <span>Unduh Excel</span>
              </button>
              <button
                type="button"
                disabled={participantsLoading}
                onClick={() => void handleExportSingleTraining('csv')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-[#0F2240] hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5 text-[#9E771E]" />
                <span>Unduh CSV</span>
              </button>
            </div>
          </div>

          {participantsLoading ? (
            <div className="py-10 text-center text-xs text-slate-500">Memuat peserta pelatihan...</div>
          ) : participantsRows.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/70 py-10 text-center text-xs text-slate-500">
              Belum ada peserta yang mendaftar pada pelatihan ini.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-3.5 py-2.5 font-medium">No</th>
                    <th className="px-3.5 py-2.5 font-medium">Nama Peserta</th>
                    <th className="px-3.5 py-2.5 font-medium">Kontak</th>
                    <th className="px-3.5 py-2.5 font-medium">Sekolah / Jurusan</th>
                    <th className="px-3.5 py-2.5 font-medium">Dokumen Wajib</th>
                    {canDownloadDocs && <th className="px-3.5 py-2.5 font-medium text-right">Berkas</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {participantsRows.map((p, i) => (
                    <tr key={`${p['ID Peserta']}-${i}`} className="hover:bg-slate-50/70">
                      <td className="px-3.5 py-2.5 tabular-nums text-slate-500">{p.No}</td>
                      <td className="px-3.5 py-2.5">
                        <p className="font-semibold text-[#0F2240]">{p['Nama Peserta']}</p>
                        <p className="text-[11px] text-slate-500">{p.Username !== '-' ? p.Username : ''}</p>
                      </td>
                      <td className="px-3.5 py-2.5 text-slate-600">
                        <p>{p.Email}</p>
                        <p className="text-[11px] text-slate-500">{p['No. HP / WA']}</p>
                      </td>
                      <td className="px-3.5 py-2.5 text-slate-600">
                        {p['Asal Sekolah']} · {p.Jurusan} ({p['Tahun Lulus']})
                      </td>
                      <td className="px-3.5 py-2.5">
                        <span className={`font-medium ${String(p['Dokumen Wajib Lengkap']).startsWith('Lengkap') ? 'text-emerald-700' : 'text-amber-700'}`}>
                          {p['Dokumen Wajib Lengkap']}
                        </span>
                      </td>
                      {canDownloadDocs && (
                        <td className="px-3.5 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => setDocsTarget({ id: String(p['ID Peserta']), name: String(p['Nama Peserta']) })}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#0F2240] hover:bg-slate-50 whitespace-nowrap"
                            aria-label={`Unduh berkas ${p['Nama Peserta']}`}
                          >
                            <FolderOpen className="h-3 w-3 text-[#9E771E]" />
                            <span>Berkas</span>
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Modal>
      <AdminParticipantDocsModal
        profileId={docsTarget?.id || null}
        participantName={docsTarget?.name}
        onClose={() => setDocsTarget(null)}
      />
    </div>
  );
};

// ---------------------------------------------------------------------------
// Module: Jobs (with Consent-Gated Application)
// ---------------------------------------------------------------------------
export const JobsModule: React.FC<{ user: SafeUser }> = ({ user }) => {
  const { pushToast } = useToast();
  const [items, setItems] = useState<JobVacancy[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [editingJob, setEditingJob] = useState<JobVacancy | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<JobVacancy | null>(null);
  const [photoTarget, setPhotoTarget] = useState<JobVacancy | null>(null);
  const [photoDraft, setPhotoDraft] = useState('');
  const [applyTarget, setApplyTarget] = useState<JobVacancy | null>(null);
  const [consentChecked, setConsentChecked] = useState(false);
  const [applyNote, setApplyNote] = useState('');
  const [busy, setBusy] = useState(false);
  const initialForm = {
    title: '', companyName: '', category: 'Manufaktur', location: 'Batang', employmentType: 'Penuh Waktu' as JobVacancy['employmentType'],
    salaryRange: '', deadline: '', quota: 5, requiredCompetencies: '', description: '', imageDataUrl: '', status: 'open' as JobVacancy['status'],
  };
  const [form, setForm] = useState(initialForm);

  const isSuperAdmin = user.role === 'super_admin';
  const isAdmin = isSuperAdmin || user.role === 'admin_bkk';
  const canCreate = isAdmin || user.role === 'perusahaan';

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<{ items: JobVacancy[] }>('/api/jobs');
      setItems(res.items || []);
    } catch (e: any) { setError(e.message); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);

  const handleSelectPhoto = async (e: React.ChangeEvent<HTMLInputElement>, target: 'create' | 'edit') => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await readFileAsDataUrl(file);
      if (target === 'create') setForm((prev) => ({ ...prev, imageDataUrl: dataUrl }));
      else setPhotoDraft(dataUrl);
    } catch (err: any) {
      pushToast(err.message || 'Gagal membaca foto lowongan.', 'error');
    }
  };

  const handleSavePhoto = async () => {
    if (!photoTarget) return;
    setBusy(true);
    try {
      await apiRequest(`/api/jobs/${photoTarget.id}/photo`, {
        method: 'PATCH',
        body: JSON.stringify({ imageDataUrl: photoDraft }),
      });
      pushToast(photoDraft ? 'Foto lowongan berhasil diperbarui.' : 'Foto lowongan dihapus.');
      setPhotoTarget(null);
      setPhotoDraft('');
      await load();
    } catch (e: any) {
      pushToast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const openCreateModal = () => {
    setEditingJob(null);
    setForm(initialForm);
    setCreateOpen(true);
  };

  const openEditModal = (job: JobVacancy) => {
    setEditingJob(job);
    setForm({
      title: job.title,
      companyName: job.companyName,
      category: job.category,
      location: job.location,
      employmentType: job.employmentType,
      salaryRange: job.salaryRange || '',
      deadline: job.deadline,
      quota: job.quota,
      requiredCompetencies: (job.requiredCompetencies || []).join(', '),
      description: job.description || '',
      imageDataUrl: job.imageDataUrl || '',
      status: job.status,
    });
    setCreateOpen(true);
  };

  const handleSubmitJob = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = {
        ...form,
        requiredCompetencies: form.requiredCompetencies.split(',').map((s) => s.trim()).filter(Boolean),
      };
      if (editingJob) {
        await apiRequest(`/api/jobs/${editingJob.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        pushToast('Lowongan pekerjaan berhasil diperbarui.');
      } else {
        await apiRequest('/api/jobs', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        pushToast(user.role === 'perusahaan' ? 'Lowongan diajukan dan menunggu persetujuan Admin BKK.' : 'Lowongan kerja berhasil dipublikasikan.');
      }
      setCreateOpen(false);
      setEditingJob(null);
      setForm(initialForm);
      await load();
    } catch (e: any) { pushToast(e.message, 'error'); }
    finally { setBusy(false); }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await apiRequest(`/api/jobs/${deleteTarget.id}`, { method: 'DELETE' });
      pushToast(`Lowongan "${deleteTarget.title}" berhasil dihapus.`);
      setDeleteTarget(null);
      await load();
    } catch (e: any) {
      pushToast(e.message || 'Gagal menghapus lowongan pekerjaan.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleApply = async () => {
    if (!applyTarget) return;
    if (!consentChecked) {
      pushToast('Harap setujui pembagian data profil kepada perusahaan sebelum melamar.', 'warning');
      return;
    }
    setBusy(true);
    try {
      await apiRequest('/api/applications', {
        method: 'POST',
        body: JSON.stringify({ jobId: applyTarget.id, consentGranted: consentChecked, notes: applyNote }),
      });
      pushToast(`Lamaran ke ${applyTarget.companyName} berhasil dikirim.`);
      setApplyTarget(null);
      setConsentChecked(false);
      setApplyNote('');
    } catch (e: any) { pushToast(e.message, 'error'); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Lowongan Kerja"
        subtitle="Peluang karier terbaru dengan persetujuan privasi transparan sebelum data dikirim ke perusahaan."
        actions={canCreate && (
          <button type="button" onClick={openCreateModal} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white hover:bg-[#173056] whitespace-nowrap shrink-0">
            <Plus className="h-3.5 w-3.5" />
            <span>Buat Lowongan</span>
          </button>
        )}
      />
      {error ? <ErrorState message={error} onRetry={() => void load()} /> : (
        <DataTable
          data={items}
          loading={loading}
          searchPlaceholder="Cari posisi, perusahaan, lokasi..."
          exportFilename="gcc-lowongan.csv"
          onRefresh={() => void load()}
          filterKey="status"
          filterOptions={['open', 'pending', 'closed']}
          columns={[
            {
              key: 'title',
              label: 'Posisi',
              sortable: true,
              render: (r) => (
                <div className="flex items-center gap-3 min-w-0">
                  {r.imageDataUrl ? (
                    <img
                      src={r.imageDataUrl}
                      alt={`Poster ${r.title}`}
                      className="h-10 w-14 rounded-md object-cover border border-slate-200 shrink-0"
                    />
                  ) : (
                    <div className="h-10 w-14 rounded-md border border-dashed border-slate-200 bg-slate-50 flex items-center justify-center shrink-0">
                      <ImagePlus className="h-4 w-4 text-slate-300" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="font-semibold text-[#0F2240] truncate">{r.title}</p>
                    <p className="text-[11px] text-[#9E771E] truncate">{r.companyName}</p>
                  </div>
                </div>
              ),
            },
            { key: 'category', label: 'Kategori', sortable: true },
            { key: 'location', label: 'Lokasi' },
            { key: 'deadline', label: 'Batas Lamar', sortable: true, render: (r) => formatDateID(r.deadline) },
            { key: 'quota', label: 'Kuota', align: 'right' },
            { key: 'status', label: 'Status' },
          ]}
          actions={(r) => {
            const canEditPhoto = isAdmin || (user.role === 'perusahaan' && Boolean(user.companyId) && r.companyId === user.companyId);
            if (canEditPhoto) {
              return (
                <div className="flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => { setPhotoTarget(r); setPhotoDraft(r.imageDataUrl || ''); }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#0F2240] hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    <Upload className="h-3 w-3 text-[#9E771E]" />
                    <span>{r.imageDataUrl ? 'Foto' : 'Upload Foto'}</span>
                  </button>
                  {isSuperAdmin && (
                    <>
                      <button
                        type="button"
                        onClick={() => openEditModal(r)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#0F2240] hover:bg-slate-50 whitespace-nowrap shrink-0"
                      >
                        <Pencil className="h-3 w-3 text-[#9E771E]" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(r)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-medium text-rose-700 hover:bg-rose-100 whitespace-nowrap shrink-0"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Hapus</span>
                      </button>
                    </>
                  )}
                </div>
              );
            }
            return user.role === 'peserta' && r.status === 'open' ? (
              <button type="button" onClick={() => { setApplyTarget(r); setConsentChecked(false); }} className="rounded-lg bg-[#0F2240] px-3 py-1.5 text-[11px] font-medium text-white hover:bg-[#173056]">
                Lamar
              </button>
            ) : null;
          }}
        />
      )}

      {/* Create / Edit Job Modal */}
      <Modal
        open={createOpen}
        onClose={() => { setCreateOpen(false); setEditingJob(null); }}
        title={editingJob ? 'Edit Lowongan Kerja' : 'Buat Lowongan Kerja'}
        subtitle={editingJob ? `ID: ${editingJob.id}` : undefined}
      >
        <form onSubmit={handleSubmitJob} className="space-y-3">
          <div><label className="text-xs font-medium text-slate-700">Judul Posisi *</label><input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-xs font-medium text-slate-700">Nama Perusahaan</label><input value={form.companyName} onChange={(e) => setForm({ ...form, companyName: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
            <div><label className="text-xs font-medium text-slate-700">Kategori</label><input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-xs font-medium text-slate-700">Lokasi</label><input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
            <div><label className="text-xs font-medium text-slate-700">Batas Lamaran *</label><input required type="date" value={form.deadline} onChange={(e) => setForm({ ...form, deadline: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div><label className="text-xs font-medium text-slate-700">Tipe</label><select value={form.employmentType} onChange={(e) => setForm({ ...form, employmentType: e.target.value as JobVacancy['employmentType'] })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white"><option value="Penuh Waktu">Penuh Waktu</option><option value="Magang">Magang</option><option value="Kontrak">Kontrak</option><option value="Freelance">Freelance</option></select></div>
            <div><label className="text-xs font-medium text-slate-700">Kuota</label><input type="number" min={1} value={form.quota} onChange={(e) => setForm({ ...form, quota: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
            <div><label className="text-xs font-medium text-slate-700">Kisaran Gaji</label><input value={form.salaryRange} onChange={(e) => setForm({ ...form, salaryRange: e.target.value })} placeholder="Opsional" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          </div>
          {editingJob && isAdmin && (
            <div>
              <label className="text-xs font-medium text-slate-700">Status Lowongan</label>
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as JobVacancy['status'] })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white">
                <option value="open">Dibuka (open)</option>
                <option value="pending">Menunggu Persetujuan (pending)</option>
                <option value="closed">Ditutup (closed)</option>
              </select>
            </div>
          )}
          <div><label className="text-xs font-medium text-slate-700">Kompetensi Dibutuhkan (koma)</label><input value={form.requiredCompetencies} onChange={(e) => setForm({ ...form, requiredCompetencies: e.target.value })} placeholder="Microsoft Excel, Quality Control" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          <div><label className="text-xs font-medium text-slate-700">Deskripsi Pekerjaan</label><textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          <div>
            <label className="text-xs font-medium text-slate-700">Foto / Poster Lowongan (opsional)</label>
            {form.imageDataUrl ? (
              <div className="mt-1.5 rounded-lg border border-slate-200 bg-slate-50 p-2.5 flex items-center gap-3">
                <img src={form.imageDataUrl} alt="Pratinjau foto lowongan" className="h-20 w-28 rounded-md object-cover border border-slate-200 bg-white shrink-0" />
                <div className="flex flex-wrap gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-[#0F2240] hover:bg-slate-100">
                    <Upload className="h-3.5 w-3.5 text-[#9E771E]" />
                    <span>Ganti Foto</span>
                    <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => void handleSelectPhoto(e, 'create')} className="sr-only" />
                  </label>
                  <button type="button" onClick={() => setForm((prev) => ({ ...prev, imageDataUrl: '' }))} className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100">
                    <X className="h-3.5 w-3.5" />
                    <span>Hapus</span>
                  </button>
                </div>
              </div>
            ) : (
              <label className="mt-1.5 flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50/70 px-4 py-4 text-center hover:border-[#C59A3D] hover:bg-[#F7EFE0]/30">
                <ImagePlus className="h-5 w-5 text-[#9E771E]" />
                <span className="mt-1.5 text-xs font-semibold text-[#0F2240]">Pilih atau unggah foto lowongan</span>
                <span className="text-[11px] text-slate-500">PNG, JPG, WebP · Maks 250 KB</span>
                <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => void handleSelectPhoto(e, 'create')} className="sr-only" />
              </label>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => { setCreateOpen(false); setEditingJob(null); }} className="rounded-lg border border-slate-200 px-4 py-2 text-xs">Batal</button>
            <button type="submit" disabled={busy} className="rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white">{busy ? 'Menyimpan...' : editingJob ? 'Simpan Perubahan' : 'Publikasikan'}</button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(photoTarget)}
        onClose={() => { setPhotoTarget(null); setPhotoDraft(''); }}
        title="Kelola Foto Lowongan"
        subtitle={photoTarget ? `${photoTarget.title} · ${photoTarget.companyName}` : undefined}
        size="sm"
      >
        <div className="space-y-4">
          {photoDraft ? (
            <div className="space-y-2">
              <img src={photoDraft} alt="Pratinjau foto lowongan" className="w-full h-48 rounded-lg object-cover border border-slate-200" />
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-[#0F2240] hover:bg-slate-50">
                  <Upload className="h-3.5 w-3.5 text-[#9E771E]" />
                  <span>Ganti Foto</span>
                  <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => void handleSelectPhoto(e, 'edit')} className="sr-only" />
                </label>
                <button type="button" onClick={() => setPhotoDraft('')} className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100">
                  <X className="h-3.5 w-3.5" />
                  <span>Hapus Foto</span>
                </button>
              </div>
            </div>
          ) : (
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50/70 px-4 py-8 text-center hover:border-[#C59A3D] hover:bg-[#F7EFE0]/30">
              <ImagePlus className="h-7 w-7 text-[#9E771E]" />
              <span className="mt-2 text-xs font-semibold text-[#0F2240]">Unggah Foto / Poster Lowongan</span>
              <span className="mt-0.5 text-[11px] text-slate-500">Format PNG, JPG, atau WebP · Maksimal 250 KB</span>
              <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => void handleSelectPhoto(e, 'edit')} className="sr-only" />
            </label>
          )}
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button type="button" onClick={() => { setPhotoTarget(null); setPhotoDraft(''); }} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">Batal</button>
            <button type="button" disabled={busy} onClick={() => void handleSavePhoto()} className="rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white hover:bg-[#173056] disabled:opacity-60">
              {busy ? 'Menyimpan...' : 'Simpan Foto'}
            </button>
          </div>
        </div>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Hapus Lowongan Pekerjaan"
        description={
          deleteTarget
            ? `Apakah Anda yakin ingin menghapus lowongan "${deleteTarget.title}" dari ${deleteTarget.companyName}? Tindakan ini tercatat di audit log dan langsung memperbarui Dashboard Utama serta portal publik.`
            : ''
        }
        confirmLabel="Ya, Hapus Lowongan"
        danger
        busy={busy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />

      {/* Apply with Explicit Privacy Consent */}
      <Modal open={Boolean(applyTarget)} onClose={() => setApplyTarget(null)} title={`Lamar: ${applyTarget?.title || ''}`} subtitle={applyTarget?.companyName}>
        <div className="space-y-4">
          <div className="rounded-lg border border-[#C59A3D]/40 bg-[#F7EFE0]/60 p-3.5 text-xs text-[#0F2240] leading-relaxed">
            <strong>Perlindungan Data Pribadi:</strong> Perusahaan mitra hanya dapat melihat kontak email, nomor HP, dan daftar keahlian Anda apabila Anda memberikan persetujuan di bawah ini.
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">Catatan singkat untuk HR (opsional)</label>
            <textarea rows={3} value={applyNote} onChange={(e) => setApplyNote(e.target.value)} placeholder="Tuliskan minat atau pengalaman relevan Anda..." className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
            <input type="checkbox" checked={consentChecked} onChange={(e) => setConsentChecked(e.target.checked)} className="mt-0.5 rounded border-slate-300" />
            <span>Saya menyetujui profil karier, keahlian, email, dan nomor telepon saya dibagikan kepada <strong>{applyTarget?.companyName}</strong> khusus untuk proses seleksi lowongan ini.</span>
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setApplyTarget(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs">Batal</button>
            <button type="button" disabled={busy || !consentChecked} onClick={() => void handleApply()} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white disabled:opacity-45">
              <Send className="h-3.5 w-3.5" />
              <span>{busy ? 'Mengirim...' : 'Kirim Lamaran'}</span>
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Module 4: Recommendations
// ---------------------------------------------------------------------------
export const RecommendationsModule: React.FC = () => {
  const { pushToast } = useToast();
  const [data, setData] = useState<{ skills: string[]; jobs: any[]; trainings: any[] } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void (async () => {
      try { setData(await apiRequest('/api/recommendations')); }
      catch (e: any) { pushToast(e.message, 'error'); }
      finally { setLoading(false); }
    })();
  }, []);

  if (loading) return <div className="p-8 text-center text-xs text-slate-500">Menghitung rekomendasi berbasis kompetensi...</div>;
  return (
    <div className="space-y-6">
      <SectionHeader title="Rekomendasi Pelatihan & Pekerjaan" subtitle="Dipetakan secara otomatis dari keahlian pada Profil Karier Anda terhadap kebutuhan mitra industri." />
      <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600">
        <strong>Keahlian terdata Anda:</strong> {data?.skills.length ? data.skills.join(' · ') : 'Belum diisi — lengkapi di menu Profil Karier agar hasil lebih akurat.'}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-[#0F2240] mb-3">Kecocokan Lowongan Kerja</h3>
          <div className="divide-y divide-slate-100">
            {(data?.jobs || []).length === 0 ? <p className="py-6 text-xs text-slate-500">Belum ada lowongan aktif.</p> : data!.jobs.map((j) => (
              <div key={j.id} className="py-3 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-[#0F2240]">{j.title}</p>
                  <p className="text-xs text-slate-500">{j.companyName} · {j.location}</p>
                </div>
                <span className="font-mono text-sm font-bold text-[#9E771E] tabular-nums">{j.matchScore}%</span>
              </div>
            ))}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-[#0F2240] mb-3">Rekomendasi Pelatihan Penutup Kesenjangan</h3>
          <div className="divide-y divide-slate-100">
            {(data?.trainings || []).length === 0 ? <p className="py-6 text-xs text-slate-500">Belum ada pelatihan aktif.</p> : data!.trainings.map((t) => (
              <div key={t.id} className="py-3">
                <p className="text-sm font-semibold text-[#0F2240]">{t.title}</p>
                <p className="text-xs text-slate-500 mt-0.5">{t.mode} · {formatDateID(t.startDate)}</p>
                {t.recommendedForGap?.length > 0 && (
                  <p className="text-[11px] text-[#9E771E] mt-1">Menambah kompetensi: {t.recommendedForGap.join(', ')}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Module 5: Company Portal
// ---------------------------------------------------------------------------
export const CompanyPortalModule: React.FC<{ user: SafeUser }> = ({ user }) => {
  const { pushToast } = useToast();
  const [items, setItems] = useState<CompanyPartner[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: '', industry: '', city: 'Batang', contactName: '', contactEmail: '', contactPhone: '', website: '', description: '', requiredCompetencies: '' });

  const load = async () => {
    setLoading(true);
    try { setItems((await apiRequest<{ items: CompanyPartner[] }>('/api/companies')).items || []); }
    catch (e: any) { pushToast(e.message, 'error'); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/companies', {
        method: 'POST',
        body: JSON.stringify({ ...form, requiredCompetencies: form.requiredCompetencies.split(',').map((s) => s.trim()).filter(Boolean) }),
      });
      pushToast('Data perusahaan mitra tersimpan.');
      setOpen(false);
      await load();
    } catch (e: any) { pushToast(e.message, 'error'); }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Portal Perusahaan Mitra"
        subtitle="Daftar industri mitra resmi BKK SMA Negeri 1 Subah beserta kompetensi prioritas."
        actions={(user.role === 'super_admin' || user.role === 'admin_bkk' || user.role === 'perusahaan') && (
          <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white">
            <Plus className="h-3.5 w-3.5" />
            <span>Tambah Perusahaan</span>
          </button>
        )}
      />
      <DataTable
        data={items}
        loading={loading}
        searchPlaceholder="Cari nama perusahaan atau industri..."
        exportFilename="gcc-perusahaan-mitra.csv"
        onRefresh={() => void load()}
        filterKey="status"
        filterOptions={['verified', 'pending', 'suspended']}
        columns={[
          { key: 'name', label: 'Perusahaan', sortable: true, render: (r) => (<div><p className="font-semibold text-[#0F2240]">{r.name}</p><p className="text-[11px] text-slate-500">{r.city}</p></div>) },
          { key: 'industry', label: 'Industri', sortable: true },
          { key: 'contactName', label: 'PIC / HR' },
          { key: 'partnershipYear', label: 'Mitra Sejak', align: 'right', sortable: true },
          { key: 'status', label: 'Status' },
        ]}
      />
      <Modal open={open} onClose={() => setOpen(false)} title="Tambah Perusahaan Mitra">
        <form onSubmit={handleSave} className="space-y-3">
          <div><label className="text-xs font-medium text-slate-700">Nama Perusahaan *</label><input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-xs font-medium text-slate-700">Industri *</label><input required value={form.industry} onChange={(e) => setForm({ ...form, industry: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
            <div><label className="text-xs font-medium text-slate-700">Kota</label><input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-xs font-medium text-slate-700">Nama Kontak</label><input value={form.contactName} onChange={(e) => setForm({ ...form, contactName: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
            <div><label className="text-xs font-medium text-slate-700">Email Kontak</label><input type="email" value={form.contactEmail} onChange={(e) => setForm({ ...form, contactEmail: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          </div>
          <div><label className="text-xs font-medium text-slate-700">Kompetensi Prioritas (koma)</label><input value={form.requiredCompetencies} onChange={(e) => setForm({ ...form, requiredCompetencies: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          <div><label className="text-xs font-medium text-slate-700">Deskripsi</label><textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs">Batal</button>
            <button type="submit" className="rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white">Simpan</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Module 6: Recruitment & Selection
// ---------------------------------------------------------------------------
const STAGES: ApplicationStage[] = [
  'Lamaran masuk',
  'Seleksi administrasi',
  'Lolos administrasi',
  'Tes kompetensi',
  'Wawancara',
  'Diterima',
  'Tidak diterima',
  'Menunggu konfirmasi mulai bekerja',
];

export const RecruitmentModule: React.FC<{ user: SafeUser }> = ({ user }) => {
  const { pushToast } = useToast();
  const [items, setItems] = useState<JobApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [inviteTarget, setInviteTarget] = useState<JobApplication | null>(null);
  const [docsTarget, setDocsTarget] = useState<{ id: string; name: string } | null>(null);
  const [invForm, setInvForm] = useState({ scheduledDate: '', scheduledTime: '09:00', mode: 'Tatap Muka', locationOrLink: '', instructions: '' });

  const isStaff = user.role === 'super_admin' || user.role === 'admin_bkk' || user.role === 'konselor';
  const canDownloadDocs = user.role === 'super_admin' || user.role === 'admin_bkk';
  const canManage = user.role === 'super_admin' || user.role === 'admin_bkk' || user.role === 'perusahaan';
  const [exportBusy, setExportBusy] = useState(false);

  const load = async () => {
    setLoading(true);
    try { setItems((await apiRequest<{ items: JobApplication[] }>('/api/applications')).items || []); }
    catch (e: any) { pushToast(e.message, 'error'); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);

  const updateStage = async (id: string, stage: ApplicationStage) => {
    try {
      await apiRequest(`/api/applications/${id}/stage`, { method: 'PUT', body: JSON.stringify({ stage }) });
      pushToast(`Tahap seleksi diperbarui menjadi ${stage}.`);
      await load();
    } catch (e: any) { pushToast(e.message, 'error'); }
  };

  const sendInterview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteTarget) return;
    try {
      await apiRequest('/api/interviews', {
        method: 'POST',
        body: JSON.stringify({ applicationId: inviteTarget.id, ...invForm }),
      });
      pushToast('Undangan wawancara berhasil dikirim ke kandidat.');
      setInviteTarget(null);
      await load();
    } catch (e: any) { pushToast(e.message, 'error'); }
  };

  const handleExportApplications = async (format: 'xlsx' | 'csv') => {
    setExportBusy(true);
    try {
      const res = await apiRequest<{ rows: Record<string, any>[]; summaryRows: Record<string, any>[] }>(
        '/api/admin/exports/applications',
      );
      if (format === 'xlsx') {
        await exportWorkbookToExcel('gcc-status-lamaran-pekerjaan.xlsx', [
          { name: 'Pelamar & Status', rows: res.rows || [] },
          { name: 'Rekap Status', rows: res.summaryRows || [] },
        ]);
      } else {
        const rows = res.rows || [];
        const headers = rows.length > 0 ? Object.keys(rows[0]) : ['Keterangan'];
        exportRowsToCsv(
          'gcc-status-lamaran-pekerjaan.csv',
          headers,
          rows.length > 0 ? rows : [{ Keterangan: 'Belum ada data lamaran pekerjaan.' }],
        );
      }
      pushToast(`Data status lamaran pekerjaan (${format.toUpperCase()}) berhasil diunduh.`, 'success');
    } catch (e: any) {
      pushToast(e.message || 'Gagal mengekspor data lamaran.', 'error');
    } finally {
      setExportBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Sistem Rekrutmen & Seleksi"
        subtitle="Pantau progres pelamar dari pengajuan hingga penempatan kerja dengan batas persetujuan privasi."
        actions={isStaff && (
          <>
            <button
              type="button"
              disabled={exportBusy}
              onClick={() => void handleExportApplications('xlsx')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2240] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#173056] disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-[#D8B565]" />
              <span>{exportBusy ? 'Menyiapkan...' : 'Unduh Excel Lamaran'}</span>
            </button>
            <button
              type="button"
              disabled={exportBusy}
              onClick={() => void handleExportApplications('csv')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-[#0F2240] hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5 text-[#9E771E]" />
              <span>Unduh CSV</span>
            </button>
          </>
        )}
      />
      <DataTable
        data={items}
        loading={loading}
        searchPlaceholder="Cari pelamar atau posisi..."
        exportFilename="gcc-rekrutmen.csv"
        onRefresh={() => void load()}
        filterKey="stage"
        filterOptions={STAGES}
        columns={[
          { key: 'applicantName', label: 'Kandidat', sortable: true, render: (r) => (<div><p className="font-semibold text-[#0F2240]">{r.applicantName}</p><p className="text-[11px] text-slate-500">{r.applicantMajor} · {r.applicantYear}</p></div>) },
          { key: 'jobTitle', label: 'Posisi', sortable: true, render: (r) => (<div><p className="font-medium text-[#0F2240]">{r.jobTitle}</p><p className="text-[11px] text-slate-500">{r.companyName}</p></div>) },
          { key: 'contactEmail', label: 'Kontak (Izin Data)', render: (r) => r.consentGranted ? (r.contactPhone || r.contactEmail || 'Tersedia') : <span className="inline-flex items-center gap-1 text-amber-700"><ShieldAlert className="h-3 w-3" />Belum Disetujui</span> },
          ...(isStaff ? [{
            key: 'requiredDocsComplete',
            label: 'Dokumen',
            render: (r: JobApplication) => {
              const reqCount = r.docsMeta?.requiredCount ?? (r.requiredDocsComplete ? 3 : 0);
              const optCount = r.docsMeta?.optionalCount ?? 0;
              return (
                <div className="text-[11px]">
                  <p className={`font-semibold ${reqCount === 3 ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {reqCount}/3 Wajib
                  </p>
                  <p className="text-slate-500">{optCount > 0 ? `+${optCount} tambahan` : 'Belum ada tambahan'}</p>
                </div>
              );
            },
          }] : []),
          { key: 'matchScore', label: 'Kecocokan', align: 'right', render: (r) => `${r.matchScore}%` },
          { key: 'stage', label: 'Tahap', render: (r) => canManage ? (
            <select value={r.stage} onChange={(e) => void updateStage(r.id, e.target.value as ApplicationStage)} className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px]">
              {STAGES.map((st) => <option key={st} value={st}>{st}</option>)}
            </select>
          ) : r.stage },
        ]}
        actions={(r) => canManage ? (
          <div className="flex items-center justify-end gap-1.5">
            {canDownloadDocs && (
              <button
                type="button"
                onClick={() => setDocsTarget({ id: r.userId, name: r.applicantName })}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#0F2240] hover:bg-slate-50 whitespace-nowrap"
                title={`Lihat & unduh berkas ${r.applicantName}`}
                aria-label={`Lihat dan unduh berkas ${r.applicantName}`}
              >
                <FolderOpen className="h-3 w-3 text-[#9E771E]" />
                <span>Berkas</span>
              </button>
            )}
            <button type="button" onClick={() => setInviteTarget(r)} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-medium text-[#0F2240] hover:bg-slate-50">
              <CalendarClock className="h-3 w-3" />
              <span>Undang</span>
            </button>
          </div>
        ) : null}
      />
      <Modal open={Boolean(inviteTarget)} onClose={() => setInviteTarget(null)} title={`Undang Wawancara: ${inviteTarget?.applicantName || ''}`} subtitle={inviteTarget?.jobTitle}>
        <form onSubmit={sendInterview} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-xs font-medium text-slate-700">Tanggal *</label><input required type="date" value={invForm.scheduledDate} onChange={(e) => setInvForm({ ...invForm, scheduledDate: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
            <div><label className="text-xs font-medium text-slate-700">Waktu *</label><input required type="time" value={invForm.scheduledTime} onChange={(e) => setInvForm({ ...invForm, scheduledTime: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          </div>
          <div><label className="text-xs font-medium text-slate-700">Mode</label><select value={invForm.mode} onChange={(e) => setInvForm({ ...invForm, mode: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white"><option>Tatap Muka</option><option>Daring (Video)</option><option>Telepon</option></select></div>
          <div><label className="text-xs font-medium text-slate-700">Lokasi / Tautan *</label><input required value={invForm.locationOrLink} onChange={(e) => setInvForm({ ...invForm, locationOrLink: e.target.value })} placeholder="Ruang BKK / tautan Google Meet" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          <div><label className="text-xs font-medium text-slate-700">Instruksi Persiapan</label><textarea rows={2} value={invForm.instructions} onChange={(e) => setInvForm({ ...invForm, instructions: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setInviteTarget(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs">Batal</button>
            <button type="submit" className="rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white">Kirim Undangan</button>
          </div>
        </form>
      </Modal>
      <AdminParticipantDocsModal
        profileId={docsTarget?.id || null}
        participantName={docsTarget?.name}
        onClose={() => setDocsTarget(null)}
      />
    </div>
  );
};

// ---------------------------------------------------------------------------
// Module 7: Interview Invitations
// ---------------------------------------------------------------------------
export const InterviewsModule: React.FC<{ user: SafeUser }> = ({ user }) => {
  const { pushToast } = useToast();
  const [items, setItems] = useState<InterviewInvitation[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try { setItems((await apiRequest<{ items: InterviewInvitation[] }>('/api/interviews')).items || []); }
    catch (e: any) { pushToast(e.message, 'error'); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);

  const respond = async (id: string, rsvpStatus: string) => {
    try {
      await apiRequest(`/api/interviews/${id}/rsvp`, { method: 'PUT', body: JSON.stringify({ rsvpStatus }) });
      pushToast(`Konfirmasi kehadiran: ${rsvpStatus}.`);
      await load();
    } catch (e: any) { pushToast(e.message, 'error'); }
  };

  return (
    <div className="space-y-5">
      <SectionHeader title="Undangan Wawancara" subtitle="Jadwal resmi wawancara kerja dan konfirmasi kehadiran kandidat." />
      <DataTable
        data={items}
        loading={loading}
        emptyTitle="Belum ada undangan wawancara"
        emptyDescription="Undangan yang dikirim perusahaan atau BKK akan tampil di halaman ini."
        columns={[
          { key: 'jobTitle', label: 'Posisi', sortable: true, render: (r) => (<div><p className="font-semibold text-[#0F2240]">{r.jobTitle}</p><p className="text-[11px] text-slate-500">{r.companyName}</p></div>) },
          { key: 'candidateName', label: 'Kandidat' },
          { key: 'scheduledDate', label: 'Jadwal', sortable: true, render: (r) => `${formatDateID(r.scheduledDate)} · ${r.scheduledTime}` },
          { key: 'mode', label: 'Mode & Lokasi', render: (r) => `${r.mode} (${r.locationOrLink})` },
          { key: 'rsvpStatus', label: 'RSVP' },
        ]}
        actions={(r) => user.role === 'peserta' ? (
          <div className="inline-flex items-center gap-1.5">
            <button type="button" onClick={() => void respond(r.id, 'Diterima')} className="rounded bg-[#0F2240] px-2.5 py-1 text-[11px] text-white">Hadir</button>
            <button type="button" onClick={() => void respond(r.id, 'Reschedule')} className="rounded border border-slate-200 px-2.5 py-1 text-[11px] text-slate-700">Jadwal Ulang</button>
          </div>
        ) : null}
      />
    </div>
  );
};

// ---------------------------------------------------------------------------
// Module 8: Career Journey Timeline
// ---------------------------------------------------------------------------
export const CareerJourneyModule: React.FC = () => {
  const [items, setItems] = useState<CareerJourneyEvent[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void (async () => {
      try { setItems((await apiRequest<{ items: CareerJourneyEvent[] }>('/api/journey')).items || []); }
      finally { setLoading(false); }
    })();
  }, []);

  return (
    <div className="space-y-5">
      <SectionHeader title="Career Journey Peserta" subtitle="Rekam jejak kronologis pelatihan, lamaran, wawancara, sertifikasi, dan penempatan kerja." />
      {loading ? <p className="text-xs text-slate-500">Memuat perjalanan karier...</p> : items.length === 0 ? (
        <EmptyState title="Belum ada tonggak perjalanan" description="Setiap kali Anda memperbarui profil, mengikuti pelatihan, melamar pekerjaan, atau menerima sertifikat, jejak akan tercatat otomatis di sini." />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
          {items.map((ev) => (
            <div key={ev.id} className="p-4 sm:p-5 flex items-start gap-4">
              <CheckCircle2 className="h-5 w-5 text-[#C59A3D] shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-[#0F2240]">{ev.title}</p>
                  <span className="text-xs font-mono text-slate-400 tabular-nums">{formatDateID(ev.date)}</span>
                </div>
                <p className="text-xs text-[#9E771E] mt-0.5">{ev.type}</p>
                <p className="text-xs text-slate-600 mt-1">{ev.description}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
