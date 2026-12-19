import React, { useEffect, useState } from 'react';
import {
  BellRing,
  Check,
  Database,
  Download,
  FileCode2,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  ApprovalRequest,
  AuditLogItem,
  BackupRecord,
  ModuleKey,
  PermissionAction,
  ReminderItem,
  RolePermissionMatrix,
  ScheduledReport,
  UserRole,
} from '../types/gcc';
import { apiRequest, downloadProtectedFile, formatBytes, formatDateID, ROLE_LABELS } from '../services/api';
import { ConfirmModal, DataTable, EmptyState, Modal, SectionHeader, useToast } from '../components/ui';

// ---------------------------------------------------------------------------
// Module 11: Approval Center
// ---------------------------------------------------------------------------
export const ApprovalCenterModule: React.FC = () => {
  const { pushToast } = useToast();
  const [items, setItems] = useState<ApprovalRequest[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try { setItems((await apiRequest<{ items: ApprovalRequest[] }>('/api/approvals')).items || []); }
    catch (e: any) { pushToast(e.message, 'error'); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);

  const decide = async (id: string, decision: 'approved' | 'rejected') => {
    try {
      await apiRequest(`/api/approvals/${id}/decide`, { method: 'POST', body: JSON.stringify({ decision }) });
      pushToast(decision === 'approved' ? 'Pengajuan disetujui.' : 'Pengajuan ditolak.');
      await load();
    } catch (e: any) { pushToast(e.message, 'error'); }
  };

  return (
    <div className="space-y-5">
      <SectionHeader title="Approval Center Administrator" subtitle="Tinjau dan setujui pendaftaran perusahaan mitra serta publikasi lowongan baru." />
      <DataTable
        data={items}
        loading={loading}
        filterKey="status"
        filterOptions={['pending', 'approved', 'rejected']}
        onRefresh={() => void load()}
        columns={[
          { key: 'title', label: 'Pengajuan', sortable: true, render: (r) => (<div><p className="font-semibold text-[#0F2240]">{r.title}</p><p className="text-[11px] text-slate-500">{r.summary}</p></div>) },
          { key: 'entityType', label: 'Jenis' },
          { key: 'requestedByName', label: 'Pemohon' },
          { key: 'createdAt', label: 'Tanggal', render: (r) => formatDateID(r.createdAt) },
          { key: 'status', label: 'Status' },
        ]}
        actions={(r) => r.status === 'pending' ? (
          <div className="inline-flex items-center gap-1.5">
            <button type="button" onClick={() => void decide(r.id, 'approved')} className="inline-flex items-center gap-1 rounded bg-[#0F2240] px-2.5 py-1 text-[11px] text-white"><Check className="h-3 w-3" />Setujui</button>
            <button type="button" onClick={() => void decide(r.id, 'rejected')} className="inline-flex items-center gap-1 rounded border border-rose-200 px-2.5 py-1 text-[11px] text-rose-700"><X className="h-3 w-3" />Tolak</button>
          </div>
        ) : <span className="text-[11px] text-slate-400">{r.reviewedBy || '-'}</span>}
      />
    </div>
  );
};

// ---------------------------------------------------------------------------
// Module 12: Data Quality Monitor
// ---------------------------------------------------------------------------
export const DataQualityModule: React.FC = () => {
  const [report, setReport] = useState<{ totalRecords: number; avgProfileCompletion: number; issuesCount: number; issues: any[] } | null>(null);
  const load = async () => { setReport(await apiRequest('/api/admin/data-quality')); };
  useEffect(() => { void load(); }, []);
  return (
    <div className="space-y-5">
      <SectionHeader title="Data Quality Monitor" subtitle="Pemantauan otomatis kelengkapan data profil, kontak perusahaan, dan pemetaan kompetensi." actions={<button type="button" onClick={() => void load()} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"><RefreshCw className="h-3.5 w-3.5" />Pindai Ulang</button>} />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5"><p className="text-xs text-slate-500">Total Entitas Terpindai</p><p className="mt-1 font-display text-2xl font-bold text-[#0F2240] tabular-nums">{report?.totalRecords ?? 0}</p></div>
        <div className="rounded-xl border border-slate-200 bg-white p-5"><p className="text-xs text-slate-500">Rata-rata Kelengkapan Profil</p><p className="mt-1 font-display text-2xl font-bold text-[#0F2240] tabular-nums">{report?.avgProfileCompletion ?? 0}%</p></div>
        <div className="rounded-xl border border-slate-200 bg-white p-5"><p className="text-xs text-slate-500">Temuan Perlu Perbaikan</p><p className="mt-1 font-display text-2xl font-bold text-[#9E771E] tabular-nums">{report?.issuesCount ?? 0}</p></div>
      </div>
      <DataTable
        data={report?.issues || []}
        emptyTitle="Kualitas data sangat baik"
        emptyDescription="Tidak ditemukan kekurangan kolom wajib pada database saat ini."
        columns={[
          { key: 'entity', label: 'Modul', sortable: true },
          { key: 'name', label: 'Nama Data', sortable: true },
          { key: 'severity', label: 'Prioritas', sortable: true },
          { key: 'issue', label: 'Temuan' },
        ]}
      />
    </div>
  );
};

// ---------------------------------------------------------------------------
// Module 13: Duplicate Detection
// ---------------------------------------------------------------------------
export const DuplicateDetectionModule: React.FC = () => {
  const { pushToast } = useToast();
  const [groups, setGroups] = useState<Array<{ key: string; type: string; reason: string; records: any[] }>>([]);
  const load = async () => { setGroups((await apiRequest<{ groups: any[] }>('/api/admin/duplicates')).groups || []); };
  useEffect(() => { void load(); }, []);

  const removeDup = async (entityType: string, removeId: string) => {
    try {
      await apiRequest('/api/admin/duplicates/resolve', { method: 'POST', body: JSON.stringify({ entityType, removeId }) });
      pushToast('Entri duplikat berhasil dibersihkan.');
      await load();
    } catch (e: any) { pushToast(e.message, 'error'); }
  };

  return (
    <div className="space-y-5">
      <SectionHeader title="Duplicate Detection" subtitle="Deteksi otomatis email ganda, nama dan tahun lulus identik, serta perusahaan duplikat." actions={<button type="button" onClick={() => void load()} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"><RefreshCw className="h-3.5 w-3.5" />Periksa Ulang</button>} />
      {groups.length === 0 ? (
        <EmptyState title="Tidak ada data ganda terdeteksi" description="Seluruh profil peserta dan perusahaan mitra saat ini unik." />
      ) : (
        <div className="space-y-4">
          {groups.map((g) => (
            <div key={g.key} className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-xs font-semibold text-[#9E771E]">{g.type} · {g.reason}</p>
              <div className="mt-3 divide-y divide-slate-100">
                {g.records.map((rec) => (
                  <div key={rec.id} className="py-2.5 flex items-center justify-between text-xs">
                    <div><span className="font-mono text-slate-400 mr-2">{rec.id}</span><strong className="text-[#0F2240]">{rec.fullName || rec.name}</strong></div>
                    <button type="button" onClick={() => void removeDup(g.type, rec.id)} className="inline-flex items-center gap-1 rounded border border-rose-200 px-2.5 py-1 text-rose-700 hover:bg-rose-50"><Trash2 className="h-3 w-3" />Hapus</button>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Module 14: Bulk Data Management (CSV Import / Export)
// ---------------------------------------------------------------------------
export const BulkDataModule: React.FC = () => {
  const { pushToast } = useToast();
  const [target, setTarget] = useState<'profiles' | 'companies'>('profiles');
  const [csvText, setCsvText] = useState('');
  const [busy, setBusy] = useState(false);

  const parseCsv = (text: string) => {
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2) return [];
    const headers = lines[0].split(',').map((h) => h.trim());
    return lines.slice(1).map((line) => {
      const vals = line.split(',').map((v) => v.trim());
      const obj: Record<string, string> = {};
      headers.forEach((h, i) => { obj[h] = vals[i] || ''; });
      return obj;
    });
  };

  const handleImport = async () => {
    const rows = parseCsv(csvText);
    if (rows.length === 0) { pushToast('Tempelkan CSV minimal 1 baris header dan 1 baris data.', 'warning'); return; }
    setBusy(true);
    try {
      const res = await apiRequest<{ created: number; skipped: number }>('/api/admin/bulk/import', {
        method: 'POST',
        body: JSON.stringify({ target, rows }),
      });
      pushToast(`Impor selesai: ${res.created} ditambahkan, ${res.skipped} dilewati.`);
      setCsvText('');
    } catch (e: any) { pushToast(e.message, 'error'); }
    finally { setBusy(false); }
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCsvText(await file.text());
  };

  return (
    <div className="space-y-6">
      <SectionHeader title="Bulk Data Management" subtitle="Impor dan ekspor data massal dalam format CSV dengan pemeriksaan duplikasi otomatis." />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#0F2240]">Impor CSV Massal</h3>
          <div className="flex flex-wrap items-center gap-3">
            <select value={target} onChange={(e) => setTarget(e.target.value as 'profiles' | 'companies')} className="rounded-lg border border-slate-200 px-3 py-2 text-xs bg-white">
              <option value="profiles">Peserta / Alumni</option>
              <option value="companies">Perusahaan Mitra</option>
            </select>
            <label className="inline-flex items-center gap-1.5 cursor-pointer rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-[#0F2240] hover:bg-slate-50">
              <Upload className="h-3.5 w-3.5" />
              <span>Pilih Berkas CSV</span>
              <input type="file" accept=".csv,text/csv" onChange={handleFile} className="sr-only" />
            </label>
          </div>
          <p className="text-[11px] text-slate-500 font-mono">
            Header {target === 'profiles' ? 'profiles: fullName,email,phone,graduationYear,schoolOrigin,major,employmentStatus' : 'companies: name,industry,city,contactName,contactEmail,contactPhone'}
          </p>
          <textarea rows={7} value={csvText} onChange={(e) => setCsvText(e.target.value)} placeholder="Tempelkan isi CSV di sini..." className="w-full rounded-lg border border-slate-200 p-3 text-xs font-mono" />
          <button type="button" disabled={busy} onClick={() => void handleImport()} className="rounded-lg bg-[#0F2240] px-5 py-2.5 text-xs font-semibold text-white disabled:opacity-50">
            {busy ? 'Mengimpor...' : 'Jalankan Impor'}
          </button>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 h-fit">
          <h3 className="text-sm font-semibold text-[#0F2240]">Ekspor CSV Resmi</h3>
          <p className="text-xs text-slate-500">Unduh salinan tabel terkini langsung dari server.</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
            {[
              { id: 'profiles', label: 'Data Peserta & Alumni' },
              { id: 'companies', label: 'Perusahaan Mitra' },
              { id: 'jobs', label: 'Lowongan Kerja' },
              { id: 'certificates', label: 'Sertifikat Digital' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => void downloadProtectedFile(`/api/admin/bulk/export/${item.id}`, `gcc-${item.id}.csv`).catch((e) => pushToast(e.message, 'error'))}
                className="inline-flex items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2.5 text-xs font-medium text-[#0F2240] hover:bg-slate-50"
              >
                <span>{item.label}</span>
                <Download className="h-3.5 w-3.5 text-[#9E771E]" />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Module 15: Reminder Center
// ---------------------------------------------------------------------------
export const ReminderCenterModule: React.FC = () => {
  const { pushToast } = useToast();
  const [items, setItems] = useState<ReminderItem[]>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ title: '', category: 'Tracer Study', dueDate: '', targetRole: 'all', priority: 'Sedang', message: '' });

  const load = async () => { setItems((await apiRequest<{ items: ReminderItem[] }>('/api/reminders')).items || []); };
  useEffect(() => { void load(); }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/reminders', { method: 'POST', body: JSON.stringify(form) });
      pushToast('Pengingat baru ditambahkan.');
      setOpen(false);
      await load();
    } catch (e: any) { pushToast(e.message, 'error'); }
  };

  const dispatch = async (id: string) => {
    try {
      await apiRequest(`/api/reminders/${id}/dispatch`, { method: 'POST' });
      pushToast('Pengingat dikirim ke Pusat Notifikasi.');
      await load();
    } catch (e: any) { pushToast(e.message, 'error'); }
  };

  return (
    <div className="space-y-5">
      <SectionHeader title="Reminder Center" subtitle="Jadwalkan pengingat tracer study, pelatihan, dan laporan lalu kirimkan ke notifikasi terpadu." actions={<button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white"><Plus className="h-3.5 w-3.5" />Tambah Pengingat</button>} />
      <DataTable
        data={items}
        columns={[
          { key: 'title', label: 'Pengingat', sortable: true, render: (r) => (<div><p className="font-semibold text-[#0F2240]">{r.title}</p><p className="text-[11px] text-slate-500">{r.message}</p></div>) },
          { key: 'category', label: 'Kategori' },
          { key: 'dueDate', label: 'Jatuh Tempo', sortable: true, render: (r) => formatDateID(r.dueDate) },
          { key: 'priority', label: 'Prioritas' },
          { key: 'status', label: 'Status' },
        ]}
        actions={(r) => r.status !== 'sent' ? (
          <button type="button" onClick={() => void dispatch(r.id)} className="inline-flex items-center gap-1 rounded bg-[#0F2240] px-2.5 py-1 text-[11px] text-white"><BellRing className="h-3 w-3" />Kirim</button>
        ) : <span className="text-[11px] text-slate-400">Terkirim</span>}
      />
      <Modal open={open} onClose={() => setOpen(false)} title="Buat Pengingat Baru">
        <form onSubmit={handleCreate} className="space-y-3">
          <div><label className="text-xs font-medium text-slate-700">Judul *</label><input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-xs font-medium text-slate-700">Tanggal Jatuh Tempo *</label><input required type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
            <div><label className="text-xs font-medium text-slate-700">Target Peran</label><select value={form.targetRole} onChange={(e) => setForm({ ...form, targetRole: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white"><option value="all">Semua Pengguna</option><option value="peserta">Peserta / Alumni</option><option value="admin_bkk">Admin BKK</option><option value="perusahaan">Perusahaan</option></select></div>
          </div>
          <div><label className="text-xs font-medium text-slate-700">Pesan</label><textarea rows={2} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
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
// Module 16: Scheduled Reports
// ---------------------------------------------------------------------------
export const ScheduledReportsModule: React.FC = () => {
  const { pushToast } = useToast();
  const [items, setItems] = useState<ScheduledReport[]>([]);
  const [open, setOpen] = useState(false);
  const [snapshot, setSnapshot] = useState<any | null>(null);
  const [form, setForm] = useState({ name: '', reportType: 'Evaluasi BKK', cadence: 'Bulanan', recipientEmail: '', format: 'CSV', nextRunDate: '' });

  const load = async () => { setItems((await apiRequest<{ items: ScheduledReport[] }>('/api/scheduled-reports')).items || []); };
  useEffect(() => { void load(); }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/scheduled-reports', { method: 'POST', body: JSON.stringify(form) });
      pushToast('Jadwal laporan tersimpan.');
      setOpen(false);
      await load();
    } catch (e: any) { pushToast(e.message, 'error'); }
  };

  const runNow = async (id: string) => {
    try {
      const res = await apiRequest(`/api/scheduled-reports/${id}/run`, { method: 'POST' });
      setSnapshot(res);
      pushToast('Snapshot laporan berhasil dihasilkan.');
      await load();
    } catch (e: any) { pushToast(e.message, 'error'); }
  };

  return (
    <div className="space-y-5">
      <SectionHeader title="Scheduled Reports" subtitle="Kelola jadwal laporan periodik BKK dan hasilkan snapshot kapan saja." actions={<button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white"><Plus className="h-3.5 w-3.5" />Jadwalkan Laporan</button>} />
      <DataTable
        data={items}
        columns={[
          { key: 'name', label: 'Nama Laporan', sortable: true },
          { key: 'reportType', label: 'Jenis' },
          { key: 'cadence', label: 'Periode' },
          { key: 'recipientEmail', label: 'Penerima' },
          { key: 'lastRunAt', label: 'Terakhir Dijalankan', render: (r) => r.lastRunAt ? formatDateID(r.lastRunAt) : 'Belum pernah' },
        ]}
        actions={(r) => (
          <button type="button" onClick={() => void runNow(r.id)} className="inline-flex items-center gap-1 rounded bg-[#0F2240] px-2.5 py-1 text-[11px] text-white"><Play className="h-3 w-3" />Jalankan</button>
        )}
      />
      {snapshot && (
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-semibold text-[#9E771E]">Hasil Snapshot: {snapshot.report.name}</p>
          <pre className="mt-2 overflow-x-auto rounded-lg bg-[#F8FAFC] p-3 text-xs font-mono">{JSON.stringify(snapshot.snapshot, null, 2)}</pre>
        </div>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title="Jadwalkan Laporan Baru">
        <form onSubmit={handleCreate} className="space-y-3">
          <div><label className="text-xs font-medium text-slate-700">Nama Laporan *</label><input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-xs font-medium text-slate-700">Jenis</label><select value={form.reportType} onChange={(e) => setForm({ ...form, reportType: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white"><option>Evaluasi BKK</option><option>Keterserapan Alumni</option><option>Statistik Pelatihan</option><option>Status Rekrutmen</option></select></div>
            <div><label className="text-xs font-medium text-slate-700">Frekuensi</label><select value={form.cadence} onChange={(e) => setForm({ ...form, cadence: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white"><option>Mingguan</option><option>Bulanan</option><option>Triwulanan</option></select></div>
          </div>
          <div><label className="text-xs font-medium text-slate-700">Email Penerima *</label><input required type="email" value={form.recipientEmail} onChange={(e) => setForm({ ...form, recipientEmail: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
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
// Module 17: System Health Monitoring
// ---------------------------------------------------------------------------
export const SystemHealthModule: React.FC = () => {
  const { pushToast } = useToast();
  const [health, setHealth] = useState<any | null>(null);
  const load = async () => { setHealth(await apiRequest('/api/admin/health')); };
  useEffect(() => { void load(); }, []);

  const clearCache = async () => {
    await apiRequest('/api/admin/cache/clear', { method: 'POST' });
    pushToast('Seluruh cache server berhasil dibersihkan.');
    await load();
  };

  if (!health) return <p className="text-xs text-slate-500">Memeriksa kondisi sistem...</p>;
  return (
    <div className="space-y-5">
      <SectionHeader
        title="System Health Monitoring"
        subtitle="Pantau penggunaan memori, efektivitas cache, ukuran database, dan kesiapan layanan server."
        actions={
          <>
            <button type="button" onClick={() => void clearCache()} className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-[#0F2240]">Bersihkan Cache</button>
            <button type="button" onClick={() => void load()} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2240] px-3.5 py-2 text-xs font-semibold text-white"><RefreshCw className="h-3.5 w-3.5" />Perbarui</button>
          </>
        }
      />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Status Server</p><p className="mt-1 font-display text-xl font-bold text-emerald-700 capitalize">{health.status}</p></div>
        <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Cache Hit Rate</p><p className="mt-1 font-display text-xl font-bold text-[#0F2240] tabular-nums">{health.cache?.hitRate ?? 0}%</p></div>
        <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Ukuran Database</p><p className="mt-1 font-display text-xl font-bold text-[#0F2240] tabular-nums">{formatBytes(health.dbSizeBytes || 0)}</p></div>
        <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Memori Proses</p><p className="mt-1 font-display text-xl font-bold text-[#0F2240] tabular-nums">{health.memoryMb ?? 0} MB</p></div>
        <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Waktu Aktif</p><p className="mt-1 font-display text-xl font-bold text-[#0F2240] tabular-nums">{health.uptimeSeconds ?? 0}s</p></div>
        <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Permintaan Dilayani</p><p className="mt-1 font-display text-xl font-bold text-[#0F2240] tabular-nums">{health.requestsServed ?? 0}</p></div>
        <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Sesi Aktif</p><p className="mt-1 font-display text-xl font-bold text-[#0F2240] tabular-nums">{health.activeSessions ?? 0}</p></div>
        <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Layanan AI Gemini</p><p className="mt-1 font-display text-xl font-bold text-[#0F2240]">{health.geminiConfigured ? 'Terkonfigurasi' : 'Belum Aktif'}</p></div>
      </div>
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-semibold text-[#0F2240] mb-3">Ringkasan Koleksi Database</h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          {Object.entries(health.collections || {}).map(([k, v]) => (
            <div key={k} className="flex justify-between border-b border-slate-100 py-1.5"><span className="text-slate-500 capitalize">{k}</span><span className="font-mono font-semibold text-[#0F2240] tabular-nums">{String(v)}</span></div>
          ))}
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Module 18: Backup & Restore
// ---------------------------------------------------------------------------
export const BackupRestoreModule: React.FC = () => {
  const { pushToast } = useToast();
  const [items, setItems] = useState<BackupRecord[]>([]);
  const [label, setLabel] = useState('');
  const [restoreTarget, setRestoreTarget] = useState<BackupRecord | null>(null);

  const load = async () => { setItems((await apiRequest<{ items: BackupRecord[] }>('/api/admin/backups')).items || []); };
  useEffect(() => { void load(); }, []);

  const createBackup = async () => {
    try {
      await apiRequest('/api/admin/backups', { method: 'POST', body: JSON.stringify({ label: label.trim() || undefined }) });
      pushToast('Cadangan database berhasil dibuat.');
      setLabel('');
      await load();
    } catch (e: any) { pushToast(e.message, 'error'); }
  };

  const restore = async () => {
    if (!restoreTarget) return;
    try {
      await apiRequest(`/api/admin/backups/${restoreTarget.id}/restore`, { method: 'POST' });
      pushToast('Database berhasil dipulihkan dari cadangan.');
      setRestoreTarget(null);
      await load();
    } catch (e: any) { pushToast(e.message, 'error'); }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Backup & Restore Database"
        subtitle="Buat titik cadangan sebelum perubahan besar dan unduh salinan JSON aman kapan saja."
        actions={
          <button type="button" onClick={() => void downloadProtectedFile('/api/admin/backups/export-json', 'gcc-backup.json').catch((e) => pushToast(e.message, 'error'))} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-[#0F2240]">
            <Download className="h-3.5 w-3.5" />
            <span>Ekspor JSON</span>
          </button>
        }
      />
      <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col sm:flex-row gap-2.5">
        <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Label cadangan (opsional, contoh: Sebelum Impor Angkatan 2026)" className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm" />
        <button type="button" onClick={() => void createBackup()} className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0F2240] px-5 py-2 text-xs font-semibold text-white">
          <Database className="h-3.5 w-3.5 text-[#D8B565]" />
          <span>Buat Cadangan</span>
        </button>
      </div>
      <DataTable
        data={items}
        emptyTitle="Belum ada titik cadangan"
        emptyDescription="Buat cadangan pertama agar data mudah dipulihkan kapan saja."
        columns={[
          { key: 'id', label: 'ID Backup', render: (r) => <span className="font-mono text-[11px]">{r.id}</span> },
          { key: 'label', label: 'Label', sortable: true },
          { key: 'recordCount', label: 'Jumlah Data', align: 'right' },
          { key: 'sizeBytes', label: 'Ukuran', align: 'right', render: (r) => formatBytes(r.sizeBytes) },
          { key: 'createdAt', label: 'Dibuat', render: (r) => formatDateID(r.createdAt) },
        ]}
        actions={(r) => (
          <button type="button" onClick={() => setRestoreTarget(r)} className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-[#0F2240] hover:bg-slate-50"><RotateCcw className="h-3 w-3" />Pulihkan</button>
        )}
      />
      <ConfirmModal
        open={Boolean(restoreTarget)}
        title="Pulihkan Database?"
        description={`Seluruh data aktif akan diganti dengan cadangan "${restoreTarget?.label || ''}". Tindakan ini dicatat di Audit Log.`}
        danger
        confirmLabel="Pulihkan Sekarang"
        onCancel={() => setRestoreTarget(null)}
        onConfirm={() => void restore()}
      />
    </div>
  );
};

// ---------------------------------------------------------------------------
// Module 19: Role Permission Matrix
// ---------------------------------------------------------------------------
const MATRIX_ROLES: UserRole[] = ['admin_bkk', 'konselor', 'perusahaan', 'peserta'];
const MATRIX_MODULES: ModuleKey[] = ['career_profile', 'cv_builder', 'portfolio', 'trainings', 'jobs', 'company_portal', 'recruitment', 'interviews', 'certificates', 'approval_center', 'data_quality', 'bulk_data', 'backup_restore', 'audit_logs'];
const ACTIONS: PermissionAction[] = ['view', 'create', 'edit', 'delete', 'approve', 'export'];

export const RolePermissionsModule: React.FC = () => {
  const { pushToast } = useToast();
  const [matrix, setMatrix] = useState<RolePermissionMatrix | null>(null);
  const [role, setRole] = useState<UserRole>('admin_bkk');

  useEffect(() => {
    void apiRequest<{ matrix: RolePermissionMatrix }>('/api/admin/permissions').then((r) => setMatrix(r.matrix)).catch(() => {});
  }, []);

  const toggle = (mod: ModuleKey, act: PermissionAction) => {
    if (!matrix) return;
    const current = matrix[role]?.[mod] || [];
    const next = current.includes(act) ? current.filter((a) => a !== act) : [...current, act];
    setMatrix({ ...matrix, [role]: { ...matrix[role], [mod]: next } });
  };

  const save = async () => {
    if (!matrix) return;
    try {
      await apiRequest('/api/admin/permissions', { method: 'PUT', body: JSON.stringify({ matrix }) });
      pushToast('Matriks hak akses berhasil disimpan.');
    } catch (e: any) { pushToast(e.message, 'error'); }
  };

  if (!matrix) return <p className="text-xs text-slate-500">Memuat matriks hak akses...</p>;
  return (
    <div className="space-y-5">
      <SectionHeader
        title="Role Permission Matrix"
        subtitle="Atur hak akses setiap peran terhadap seluruh modul (Super Admin selalu memiliki akses penuh)."
        actions={<button type="button" onClick={() => void save()} className="rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white">Simpan Matriks</button>}
      />
      <div className="flex flex-wrap gap-1.5 bg-slate-200/70 p-1 rounded-lg w-fit">
        {MATRIX_ROLES.map((r) => (
          <button key={r} type="button" onClick={() => setRole(r)} className={`rounded-md px-3.5 py-1.5 text-xs font-medium ${role === r ? 'bg-white text-[#0F2240] shadow-sm' : 'text-slate-600'}`}>
            {ROLE_LABELS[r]}
          </button>
        ))}
      </div>
      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-[#F8FAFC] text-slate-500">
              <th className="px-4 py-3 text-left font-medium">Modul</th>
              {ACTIONS.map((a) => <th key={a} className="px-3 py-3 text-center font-medium capitalize">{a}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {MATRIX_MODULES.map((m) => (
              <tr key={m}>
                <td className="px-4 py-2.5 font-medium text-[#0F2240] capitalize">{m.replace(/_/g, ' ')}</td>
                {ACTIONS.map((a) => {
                  const checked = (matrix[role]?.[m] || []).includes(a);
                  return (
                    <td key={a} className="px-3 py-2.5 text-center">
                      <input type="checkbox" checked={checked} onChange={() => toggle(m, a)} className="h-4 w-4 accent-[#0F2240]" />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Audit Logs Module
// ---------------------------------------------------------------------------
export const AuditLogsModule: React.FC = () => {
  const [items, setItems] = useState<AuditLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const load = async () => {
    setLoading(true);
    try { setItems((await apiRequest<{ items: AuditLogItem[] }>('/api/admin/audit-logs')).items || []); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);
  return (
    <div className="space-y-5">
      <SectionHeader title="Audit Log Aktivitas" subtitle="Rekam jejak seluruh perubahan data, persetujuan, login, dan ekspor untuk keamanan dan akuntabilitas." />
      <DataTable
        data={items}
        loading={loading}
        exportFilename="gcc-audit-log.csv"
        onRefresh={() => void load()}
        columns={[
          { key: 'timestamp', label: 'Waktu', sortable: true, render: (r) => <span className="font-mono text-[11px]">{new Date(r.timestamp).toLocaleString('id-ID')}</span> },
          { key: 'actorName', label: 'Pengguna', render: (r) => `${r.actorName} (${r.actorRole})` },
          { key: 'action', label: 'Aksi', sortable: true },
          { key: 'entityType', label: 'Entitas' },
          { key: 'detail', label: 'Rincian' },
        ]}
      />
    </div>
  );
};

// ---------------------------------------------------------------------------
// Google Apps Script Integration & Documentation Module
// ---------------------------------------------------------------------------
export const GasDocsModule: React.FC = () => {
  const { pushToast } = useToast();
  const [bundle, setBundle] = useState<{ codeGs: string; relationshipsMd: string } | null>(null);
  const [tab, setTab] = useState<'gas' | 'docs'>('gas');

  useEffect(() => {
    void apiRequest<{ codeGs: string; relationshipsMd: string }>('/api/admin/gas-bundle').then(setBundle).catch(() => {});
  }, []);

  const downloadFile = (name: string, content: string) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; a.click();
    URL.revokeObjectURL(url);
    pushToast(`${name} diunduh.`);
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Adaptor Google Apps Script & Dokumentasi"
        subtitle="Kode Code.gs teroptimasi (batch read, CacheService, LockService, PropertiesService) dan peta hubungan antarfile."
        actions={bundle && (
          <button
            type="button"
            onClick={() => downloadFile(tab === 'gas' ? 'Code.gs' : 'RELATIONSHIPS.md', tab === 'gas' ? bundle.codeGs : bundle.relationshipsMd)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white"
          >
            <Download className="h-3.5 w-3.5 text-[#D8B565]" />
            <span>Unduh {tab === 'gas' ? 'Code.gs' : 'RELATIONSHIPS.md'}</span>
          </button>
        )}
      />
      <div className="flex gap-1.5 bg-slate-200/70 p-1 rounded-lg w-fit">
        <button type="button" onClick={() => setTab('gas')} className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium ${tab === 'gas' ? 'bg-white text-[#0F2240] shadow-sm' : 'text-slate-600'}`}><FileCode2 className="h-3.5 w-3.5" />Code.gs</button>
        <button type="button" onClick={() => setTab('docs')} className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium ${tab === 'docs' ? 'bg-white text-[#0F2240] shadow-sm' : 'text-slate-600'}`}>Dokumentasi Relasi</button>
      </div>
      <div className="rounded-xl border border-slate-200 bg-[#091529] text-slate-100 p-4 overflow-x-auto max-h-[540px]">
        <pre className="text-[11px] font-mono leading-relaxed whitespace-pre">
          {bundle ? (tab === 'gas' ? bundle.codeGs : bundle.relationshipsMd) : 'Memuat berkas...'}
        </pre>
      </div>
    </div>
  );
};
