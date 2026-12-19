import React, { useEffect, useState } from 'react';
import { CalendarPlus, Download, ExternalLink, Pencil, Plus } from 'lucide-react';
import { InterviewInvitation, JobApplication } from '../../types/gcc';
import {
  apiRequest,
  buildGoogleCalendarUrl,
  downloadIcsEvent,
  formatDateID,
} from '../../services/api';
import { DataTable, Modal, useToast } from '../../components/ui';

export const CompanyScheduleTab: React.FC<{
  companyId: string;
  canManage: boolean;
  isVerified: boolean;
}> = ({ companyId, canManage, isVerified }) => {
  const { pushToast } = useToast();
  const [items, setItems] = useState<InterviewInvitation[]>([]);
  const [apps, setApps] = useState<JobApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<InterviewInvitation | null>(null);
  const [form, setForm] = useState({
    applicationId: '',
    scheduleType: 'Wawancara',
    scheduledDate: '',
    scheduledTime: '09:00',
    mode: 'Tatap Muka',
    locationOrLink: '',
    instructions: '',
    resultNote: '',
  });

  const load = async () => {
    setLoading(true);
    try {
      const [schRes, appRes] = await Promise.all([
        apiRequest<{ items: InterviewInvitation[] }>(`/api/company-portal/schedules?companyId=${encodeURIComponent(companyId)}`),
        apiRequest<{ items: JobApplication[] }>(`/api/company-portal/applications?companyId=${encodeURIComponent(companyId)}`),
      ]);
      setItems(schRes.items || []);
      setApps(appRes.items || []);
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
      await apiRequest(`/api/company-portal/schedules?companyId=${encodeURIComponent(companyId)}`, {
        method: 'POST',
        body: JSON.stringify({ ...form, companyId }),
      });
      pushToast('Jadwal seleksi berhasil dibuat dan dikirim ke kandidat.');
      setCreateOpen(false);
      setForm({ applicationId: '', scheduleType: 'Wawancara', scheduledDate: '', scheduledTime: '09:00', mode: 'Tatap Muka', locationOrLink: '', instructions: '', resultNote: '' });
      await load();
    } catch (err: any) {
      pushToast(err.message, 'error');
    }
  };

  const handleEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    try {
      await apiRequest(`/api/company-portal/schedules/${editTarget.id}?companyId=${encodeURIComponent(companyId)}`, {
        method: 'PUT',
        body: JSON.stringify({
          companyId,
          scheduledDate: form.scheduledDate,
          scheduledTime: form.scheduledTime,
          mode: form.mode,
          locationOrLink: form.locationOrLink,
          instructions: form.instructions,
          resultNote: form.resultNote,
        }),
      });
      pushToast('Jadwal & catatan hasil seleksi diperbarui.');
      setEditTarget(null);
      await load();
    } catch (err: any) {
      pushToast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-[#0F2240]">Jadwal Rekrutmen (Tes & Wawancara)</h2>
          <p className="text-xs text-slate-500">Kirim undangan, kelola perubahan jadwal, catat hasil seleksi, dan ekspor ke Google Calendar / file `.ics`.</p>
        </div>
        {canManage && isVerified && (
          <button
            type="button"
            onClick={() => {
              setForm({ applicationId: apps[0]?.id || '', scheduleType: 'Wawancara', scheduledDate: '', scheduledTime: '09:00', mode: 'Tatap Muka', locationOrLink: '', instructions: '', resultNote: '' });
              setCreateOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5 text-[#D8B565]" />
            <span>Buat Jadwal</span>
          </button>
        )}
      </div>

      <DataTable
        data={items}
        loading={loading}
        searchPlaceholder="Cari kandidat atau posisi..."
        exportFilename="company-jadwal-rekrutmen.csv"
        onRefresh={() => void load()}
        filterKey="rsvpStatus"
        filterOptions={['Menunggu', 'Diterima', 'Reschedule', 'Ditolak']}
        columns={[
          {
            key: 'candidateName',
            label: 'Kandidat',
            sortable: true,
            render: (r) => (
              <div>
                <p className="font-semibold text-[#0F2240]">{r.candidateName}</p>
                <p className="text-[11px] text-slate-500">{r.jobTitle}</p>
              </div>
            ),
          },
          { key: 'scheduleType', label: 'Agenda', render: (r) => r.scheduleType || 'Wawancara' },
          { key: 'scheduledDate', label: 'Tanggal', sortable: true, render: (r) => `${formatDateID(r.scheduledDate)} · ${r.scheduledTime}` },
          { key: 'mode', label: 'Mode & Lokasi', render: (r) => (<div><p className="font-medium">{r.mode}</p><p className="text-[11px] text-slate-500 truncate max-w-[180px]">{r.locationOrLink}</p></div>) },
          { key: 'rsvpStatus', label: 'Kehadiran' },
          { key: 'resultNote', label: 'Catatan Hasil', render: (r) => r.resultNote || '-' },
        ]}
        actions={(r) => (
          <div className="flex items-center justify-end gap-1">
            <a
              href={buildGoogleCalendarUrl({
                title: `${r.scheduleType || 'Wawancara'}: ${r.candidateName} (${r.jobTitle})`,
                date: r.scheduledDate,
                time: r.scheduledTime,
                location: r.locationOrLink,
                details: `${r.companyName}\n${r.instructions || ''}`,
              })}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded p-1.5 text-[#0F2240] hover:bg-slate-100"
              title="Tambahkan ke Google Calendar"
            >
              <CalendarPlus className="h-3.5 w-3.5" />
            </a>
            <button
              type="button"
              onClick={() =>
                downloadIcsEvent({
                  uid: r.id,
                  title: `${r.scheduleType || 'Wawancara'}: ${r.candidateName} (${r.jobTitle})`,
                  date: r.scheduledDate,
                  time: r.scheduledTime,
                  location: r.locationOrLink,
                  details: `${r.companyName} - ${r.instructions || ''}`,
                })
              }
              className="rounded p-1.5 text-slate-600 hover:bg-slate-100"
              title="Unduh .ics Kalender"
            >
              <Download className="h-3.5 w-3.5" />
            </button>
            {canManage && isVerified && (
              <button
                type="button"
                onClick={() => {
                  setEditTarget(r);
                  setForm({
                    applicationId: r.applicationId,
                    scheduleType: r.scheduleType || 'Wawancara',
                    scheduledDate: r.scheduledDate,
                    scheduledTime: r.scheduledTime,
                    mode: r.mode,
                    locationOrLink: r.locationOrLink,
                    instructions: r.instructions,
                    resultNote: r.resultNote || '',
                  });
                }}
                className="rounded p-1.5 text-[#9E771E] hover:bg-[#F7EFE0]/50"
                title="Ubah jadwal / catat hasil"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}
      />

      {/* Create Schedule */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Buat Jadwal Seleksi Baru">
        <form onSubmit={handleCreate} className="space-y-3">
          <div>
            <label className="text-xs font-medium text-slate-700">Kandidat / Lamaran *</label>
            <select required value={form.applicationId} onChange={(e) => setForm({ ...form, applicationId: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white">
              <option value="">-- Pilih pelamar --</option>
              {apps.map((a) => (
                <option key={a.id} value={a.id}>{a.applicantName} — {a.jobTitle}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">Jenis Agenda</label>
            <select value={form.scheduleType} onChange={(e) => setForm({ ...form, scheduleType: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white">
              <option>Tes Kompetensi</option>
              <option>Wawancara</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-xs font-medium text-slate-700">Tanggal *</label><input required type="date" value={form.scheduledDate} onChange={(e) => setForm({ ...form, scheduledDate: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
            <div><label className="text-xs font-medium text-slate-700">Waktu *</label><input required type="time" value={form.scheduledTime} onChange={(e) => setForm({ ...form, scheduledTime: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">Mode</label>
            <select value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white">
              <option>Tatap Muka</option><option>Daring (Video)</option><option>Telepon</option>
            </select>
          </div>
          <div><label className="text-xs font-medium text-slate-700">Lokasi / Tautan *</label><input required value={form.locationOrLink} onChange={(e) => setForm({ ...form, locationOrLink: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          <div><label className="text-xs font-medium text-slate-700">Instruksi</label><textarea rows={2} value={form.instructions} onChange={(e) => setForm({ ...form, instructions: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs">Batal</button>
            <button type="submit" className="rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white">Kirim Undangan</button>
          </div>
        </form>
      </Modal>

      {/* Edit / Reschedule / Result Note */}
      <Modal open={Boolean(editTarget)} onClose={() => setEditTarget(null)} title={`Kelola Jadwal: ${editTarget?.candidateName || ''}`} subtitle={editTarget?.jobTitle}>
        <form onSubmit={handleEdit} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-xs font-medium text-slate-700">Tanggal *</label><input required type="date" value={form.scheduledDate} onChange={(e) => setForm({ ...form, scheduledDate: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
            <div><label className="text-xs font-medium text-slate-700">Waktu *</label><input required type="time" value={form.scheduledTime} onChange={(e) => setForm({ ...form, scheduledTime: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          </div>
          <div><label className="text-xs font-medium text-slate-700">Lokasi / Tautan *</label><input required value={form.locationOrLink} onChange={(e) => setForm({ ...form, locationOrLink: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          <div><label className="text-xs font-medium text-slate-700">Catatan Hasil Seleksi</label><textarea rows={3} value={form.resultNote} onChange={(e) => setForm({ ...form, resultNote: e.target.value })} placeholder="Skor tes, catatan pewawancara, rekomendasi..." className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEditTarget(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs">Batal</button>
            <button type="submit" className="rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white">Simpan</button>
          </div>
        </form>
      </Modal>

      <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
        <ExternalLink className="h-3.5 w-3.5 text-[#9E771E]" />
        <span>Klik ikon kalender untuk membuka tautan Google Calendar atau unduh file `.ics` langsung ke perangkat Anda.</span>
      </div>
    </div>
  );
};
