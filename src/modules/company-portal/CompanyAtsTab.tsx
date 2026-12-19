import React, { useEffect, useState } from 'react';
import {
  CalendarClock,
  Columns3,
  History,
  List,
  ShieldAlert,
} from 'lucide-react';
import { ApplicationStage, JobApplication } from '../../types/gcc';
import { apiRequest, ATS_STAGES, formatDateID } from '../../services/api';
import { DataTable, EmptyState, Modal, ModuleSkeleton, useToast } from '../../components/ui';

export const CompanyAtsTab: React.FC<{
  companyId: string;
  canManage: boolean;
  isVerified: boolean;
  onScheduleCreated?: () => void;
}> = ({ companyId, canManage, isVerified, onScheduleCreated }) => {
  const { pushToast } = useToast();
  const [items, setItems] = useState<JobApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'kanban' | 'table'>('kanban');
  const [historyTarget, setHistoryTarget] = useState<JobApplication | null>(null);

  // Stage transition modal
  const [stageTarget, setStageTarget] = useState<JobApplication | null>(null);
  const [nextStage, setNextStage] = useState<ApplicationStage>('Seleksi administrasi');
  const [stageNote, setStageNote] = useState('');

  // Quick invite modal
  const [inviteTarget, setInviteTarget] = useState<JobApplication | null>(null);
  const [invForm, setInvForm] = useState({
    scheduleType: 'Wawancara',
    scheduledDate: '',
    scheduledTime: '09:00',
    mode: 'Tatap Muka',
    locationOrLink: '',
    instructions: '',
  });

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ items: JobApplication[] }>(
        `/api/company-portal/applications?companyId=${encodeURIComponent(companyId)}`,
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

  const openStageModal = (app: JobApplication, preset?: ApplicationStage) => {
    setStageTarget(app);
    setNextStage(preset || app.stage);
    setStageNote('');
  };

  const submitStageChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stageTarget) return;
    try {
      await apiRequest(
        `/api/company-portal/applications/${stageTarget.id}/stage?companyId=${encodeURIComponent(companyId)}`,
        {
          method: 'PUT',
          body: JSON.stringify({ stage: nextStage, note: stageNote, companyId }),
        },
      );
      pushToast(`Status ${stageTarget.applicantName} diperbarui ke "${nextStage}" dan notifikasi dikirim.`);
      setStageTarget(null);
      await load();
    } catch (err: any) {
      pushToast(err.message, 'error');
    }
  };

  const submitInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteTarget) return;
    try {
      await apiRequest(`/api/company-portal/schedules?companyId=${encodeURIComponent(companyId)}`, {
        method: 'POST',
        body: JSON.stringify({
          companyId,
          applicationId: inviteTarget.id,
          ...invForm,
        }),
      });
      pushToast(`Undangan ${invForm.scheduleType} berhasil dikirim ke ${inviteTarget.applicantName}.`);
      setInviteTarget(null);
      setInvForm({
        scheduleType: 'Wawancara',
        scheduledDate: '',
        scheduledTime: '09:00',
        mode: 'Tatap Muka',
        locationOrLink: '',
        instructions: '',
      });
      await load();
      onScheduleCreated?.();
    } catch (err: any) {
      pushToast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-[#0F2240]">Applicant Tracking System (ATS)</h2>
          <p className="text-xs text-slate-500">Kelola 8 tahapan seleksi dengan riwayat perubahan dan notifikasi otomatis kepada kandidat.</p>
        </div>
        <div className="flex rounded-lg bg-slate-200/70 p-1 shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('kanban')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${viewMode === 'kanban' ? 'bg-white text-[#0F2240] shadow-sm' : 'text-slate-600'}`}
          >
            <Columns3 className="h-3.5 w-3.5" />
            <span>Kanban</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${viewMode === 'table' ? 'bg-white text-[#0F2240] shadow-sm' : 'text-slate-600'}`}
          >
            <List className="h-3.5 w-3.5" />
            <span>Tabel</span>
          </button>
        </div>
      </div>

      {loading ? (
        <ModuleSkeleton />
      ) : items.length === 0 ? (
        <EmptyState title="Belum ada pelamar" description="Pelamar yang mengirim lamaran ke lowongan perusahaan Anda akan tampil di sini." />
      ) : viewMode === 'kanban' ? (
        <div className="overflow-x-auto pb-3">
          <div className="flex gap-3 min-w-max">
            {ATS_STAGES.map((stage) => {
              const colItems = items.filter((it) => it.stage === stage);
              return (
                <div key={stage} className="w-72 shrink-0 rounded-xl border border-slate-200 bg-[#F8FAFC] flex flex-col max-h-[680px]">
                  <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3.5 py-2.5 bg-white rounded-t-xl">
                    <span className="text-xs font-bold text-[#0F2240] truncate">{stage}</span>
                    <span className="text-[11px] font-semibold text-[#9E771E] tabular-nums shrink-0">{colItems.length}</span>
                  </div>
                  <div className="p-2.5 space-y-2.5 overflow-y-auto flex-1">
                    {colItems.length === 0 ? (
                      <p className="text-[11px] text-slate-400 text-center py-6">Kosong</p>
                    ) : (
                      colItems.map((app) => (
                        <div key={app.id} className="rounded-lg border border-slate-200 bg-white p-3 space-y-2 shadow-[0_1px_2px_rgba(15,34,64,0.03)]">
                          <div>
                            <p className="text-xs font-bold text-[#0F2240] truncate">{app.applicantName}</p>
                            <p className="text-[11px] text-slate-500 truncate">{app.jobTitle}</p>
                            <p className="text-[10px] text-slate-400">{app.applicantMajor} · {app.applicantYear} · Cocok {app.matchScore}%</p>
                          </div>
                          {!app.consentGranted && (
                            <p className="inline-flex items-center gap-1 text-[10px] text-amber-700">
                              <ShieldAlert className="h-3 w-3" />
                              <span>Izin kontak dicabut/terbatas</span>
                            </p>
                          )}
                          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100">
                            {canManage && isVerified && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openStageModal(app)}
                                  className="flex-1 rounded border border-slate-200 px-2 py-1 text-[10px] font-semibold text-[#0F2240] hover:bg-slate-50 whitespace-nowrap"
                                >
                                  Pindah Tahap
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setInviteTarget(app)}
                                  className="rounded border border-slate-200 p-1 text-[#9E771E] hover:bg-[#F7EFE0]/50"
                                  title="Jadwalkan Tes / Wawancara"
                                >
                                  <CalendarClock className="h-3.5 w-3.5" />
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => setHistoryTarget(app)}
                              className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-50"
                              title="Riwayat Status"
                            >
                              <History className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <DataTable
          data={items}
          loading={loading}
          searchPlaceholder="Cari pelamar atau posisi..."
          exportFilename="company-ats-pelamar.csv"
          onRefresh={() => void load()}
          filterKey="stage"
          filterOptions={[...ATS_STAGES]}
          columns={[
            {
              key: 'applicantName',
              label: 'Kandidat',
              sortable: true,
              render: (r) => (
                <div>
                  <p className="font-semibold text-[#0F2240]">{r.applicantName}</p>
                  <p className="text-[11px] text-slate-500">{r.applicantMajor} · {r.applicantYear}</p>
                </div>
              ),
            },
            { key: 'jobTitle', label: 'Posisi', sortable: true },
            {
              key: 'contactEmail',
              label: 'Kontak',
              render: (r) =>
                r.consentGranted ? (
                  <span>{r.contactPhone || r.contactEmail || 'Tersedia'}</span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-amber-700 text-[11px]">
                    <ShieldAlert className="h-3 w-3" /> Terbatas
                  </span>
                ),
            },
            { key: 'matchScore', label: 'Cocok', align: 'right', render: (r) => `${r.matchScore}%` },
            { key: 'stage', label: 'Tahap ATS' },
            { key: 'updatedAt', label: 'Diperbarui', render: (r) => formatDateID(r.updatedAt) },
          ]}
          actions={(r) => (
            <div className="flex items-center justify-end gap-1">
              {canManage && isVerified && (
                <>
                  <button type="button" onClick={() => openStageModal(r)} className="rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-[#0F2240] hover:bg-slate-50 whitespace-nowrap">
                    Ubah Tahap
                  </button>
                  <button type="button" onClick={() => setInviteTarget(r)} className="rounded border border-slate-200 p-1.5 text-[#9E771E] hover:bg-[#F7EFE0]/50" title="Undang Seleksi">
                    <CalendarClock className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
              <button type="button" onClick={() => setHistoryTarget(r)} className="rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50" title="Riwayat">
                <History className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        />
      )}

      {/* Stage Change Modal */}
      <Modal open={Boolean(stageTarget)} onClose={() => setStageTarget(null)} title={`Perbarui Tahap: ${stageTarget?.applicantName || ''}`} subtitle={stageTarget?.jobTitle}>
        <form onSubmit={submitStageChange} className="space-y-3">
          <div>
            <label className="text-xs font-medium text-slate-700">Tahap Baru *</label>
            <select value={nextStage} onChange={(e) => setNextStage(e.target.value as ApplicationStage)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white">
              {ATS_STAGES.map((st) => <option key={st} value={st}>{st}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">Catatan / Pesan ke Kandidat</label>
            <textarea rows={3} value={stageNote} onChange={(e) => setStageNote(e.target.value)} placeholder="Contoh: Lolos administrasi, silakan tunggu undangan tes kompetensi." className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setStageTarget(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs">Batal</button>
            <button type="submit" className="rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white">Simpan & Kirim Notifikasi</button>
          </div>
        </form>
      </Modal>

      {/* Quick Schedule Invite Modal */}
      <Modal open={Boolean(inviteTarget)} onClose={() => setInviteTarget(null)} title={`Undang Seleksi: ${inviteTarget?.applicantName || ''}`} subtitle={inviteTarget?.jobTitle}>
        <form onSubmit={submitInvite} className="space-y-3">
          <div>
            <label className="text-xs font-medium text-slate-700">Jenis Agenda</label>
            <select value={invForm.scheduleType} onChange={(e) => setInvForm({ ...invForm, scheduleType: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white">
              <option>Tes Kompetensi</option>
              <option>Wawancara</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-xs font-medium text-slate-700">Tanggal *</label><input required type="date" value={invForm.scheduledDate} onChange={(e) => setInvForm({ ...invForm, scheduledDate: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
            <div><label className="text-xs font-medium text-slate-700">Waktu *</label><input required type="time" value={invForm.scheduledTime} onChange={(e) => setInvForm({ ...invForm, scheduledTime: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">Mode</label>
            <select value={invForm.mode} onChange={(e) => setInvForm({ ...invForm, mode: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white">
              <option>Tatap Muka</option>
              <option>Daring (Video)</option>
              <option>Telepon</option>
            </select>
          </div>
          <div><label className="text-xs font-medium text-slate-700">Lokasi / Tautan *</label><input required value={invForm.locationOrLink} onChange={(e) => setInvForm({ ...invForm, locationOrLink: e.target.value })} placeholder="Ruang BKK / Google Meet" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          <div><label className="text-xs font-medium text-slate-700">Instruksi</label><textarea rows={2} value={invForm.instructions} onChange={(e) => setInvForm({ ...invForm, instructions: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setInviteTarget(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs">Batal</button>
            <button type="submit" className="rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white">Kirim Undangan</button>
          </div>
        </form>
      </Modal>

      {/* History Timeline Modal */}
      <Modal open={Boolean(historyTarget)} onClose={() => setHistoryTarget(null)} title={`Riwayat Seleksi: ${historyTarget?.applicantName || ''}`} subtitle={historyTarget?.jobTitle}>
        {historyTarget && (
          <div className="space-y-3">
            {(historyTarget.history || []).length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">Belum ada riwayat perubahan status tambahan. Status saat ini: <strong>{historyTarget.stage}</strong>.</p>
            ) : (
              <ul className="space-y-2.5 border-l-2 border-[#C59A3D]/40 pl-4">
                {(historyTarget.history || []).map((h, i) => (
                  <li key={i} className="text-xs">
                    <p className="font-bold text-[#0F2240]">{h.stage}</p>
                    {h.note && <p className="text-slate-600 mt-0.5">{h.note}</p>}
                    <p className="text-[10px] text-slate-400 mt-0.5">{h.changedBy} ({h.changedByRole}) · {formatDateID(h.changedAt)}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
};
