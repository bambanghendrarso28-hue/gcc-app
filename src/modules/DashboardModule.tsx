import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  Award,
  Briefcase,
  Building2,
  CalendarDays,
  CheckSquare,
  Database,
  Download,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  ImagePlus,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { CareerProfile, DashboardSummary, JobApplication, ModuleKey, SafeUser, SiteSettings } from '../types/gcc';
import { apiRequest, exportRowsToCsv, exportWorkbookToExcel, formatDateID, readFileAsDataUrl } from '../services/api';
import { DEFAULT_SITE_SETTINGS, getEffectiveLogoUrl, resolveSiteSettings } from '../utils/siteSettings';
import { SiteSettingsModal } from '../components/SiteSettingsModal';
import { ErrorState, Modal, ModuleSkeleton, SectionHeader, useToast } from '../components/ui';

export const DashboardModule: React.FC<{
  user: SafeUser;
  siteSettings?: SiteSettings;
  onSiteSettingsChange?: (settings: SiteSettings) => void;
  onNavigate: (mod: ModuleKey) => void;
}> = ({ user, siteSettings, onSiteSettingsChange, onNavigate }) => {
  const { pushToast } = useToast();
  const brand = resolveSiteSettings(siteSettings || DEFAULT_SITE_SETTINGS);
  const logoSrc = getEffectiveLogoUrl(brand);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [myProfile, setMyProfile] = useState<CareerProfile | null>(null);
  const [myApps, setMyApps] = useState<JobApplication[]>([]);
  const [sampleBusy, setSampleBusy] = useState(false);
  const [downloadBusy, setDownloadBusy] = useState<string | null>(null);

  // Admin filters
  const [year, setYear] = useState('all');
  const [month, setMonth] = useState('all');
  const [status, setStatus] = useState('all');
  const [category, setCategory] = useState('all');
  const [school, setSchool] = useState('all');

  const isStaff = user.role === 'super_admin' || user.role === 'admin_bkk' || user.role === 'konselor';
  const canAddTraining = user.role === 'super_admin' || user.role === 'admin_bkk';
  const canAddJob = user.role === 'super_admin' || user.role === 'admin_bkk' || user.role === 'perusahaan';

  const initialTrainingForm = {
    title: '',
    category: 'Manufaktur',
    organizer: 'BKK SMA Negeri 1 Subah',
    mode: 'Luring',
    location: 'Aula SMAN 1 Subah',
    startDate: '',
    endDate: '',
    quota: 30,
    competencies: '',
    description: '',
    imageDataUrl: '',
    status: 'open',
  };

  const initialJobForm = {
    title: '',
    companyName: '',
    category: 'Manufaktur',
    location: 'Batang',
    employmentType: 'Penuh Waktu',
    salaryRange: '',
    deadline: '',
    quota: 5,
    requiredCompetencies: '',
    description: '',
    imageDataUrl: '',
  };

  const [trainingModalOpen, setTrainingModalOpen] = useState(false);
  const [trainingBusy, setTrainingBusy] = useState(false);
  const [trainingForm, setTrainingForm] = useState(initialTrainingForm);

  const [jobModalOpen, setJobModalOpen] = useState(false);
  const [jobBusy, setJobBusy] = useState(false);
  const [jobForm, setJobForm] = useState(initialJobForm);

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({ year, month, status, category, school }).toString();
      const s = await apiRequest<DashboardSummary>(`/api/dashboard/summary?${qs}`);
      setSummary(s);
      if (user.role === 'peserta') {
        const [p, apps] = await Promise.all([
          apiRequest<CareerProfile>('/api/profiles/me'),
          apiRequest<{ items: JobApplication[] }>('/api/applications'),
        ]);
        setMyProfile(p);
        setMyApps(apps.items || []);
      }
    } catch (err: any) {
      setError(err.message || 'Gagal memuat ringkasan dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [year, month, status, category, school, user.role]);

  const handleSampleAction = async (mode: 'load' | 'clear') => {
    setSampleBusy(true);
    try {
      const res = await apiRequest(`/api/admin/sample-data/${mode}`, { method: 'POST' });
      pushToast(res.message || 'Berhasil diperbarui.', 'success');
      await loadData();
    } catch (err: any) {
      pushToast(err.message, 'error');
    } finally {
      setSampleBusy(false);
    }
  };

  const handleQuickExport = async (kind: 'participants_xlsx' | 'trainings_xlsx' | 'applications_xlsx' | 'applications_csv') => {
    setDownloadBusy(kind);
    try {
      if (kind === 'participants_xlsx') {
        const res = await apiRequest<{ rows: Record<string, any>[] }>('/api/admin/exports/participants');
        await exportWorkbookToExcel('gcc-data-peserta-dan-dokumen.xlsx', [
          { name: 'Data Peserta', rows: res.rows || [] },
        ]);
        pushToast('Excel data peserta & status dokumen berhasil diunduh.', 'success');
      } else if (kind === 'trainings_xlsx') {
        const res = await apiRequest<{ participantsRows: Record<string, any>[]; summaryRows: Record<string, any>[] }>(
          '/api/admin/exports/training-participants',
        );
        await exportWorkbookToExcel('gcc-peserta-pelatihan.xlsx', [
          { name: 'Peserta Pelatihan', rows: res.participantsRows || [] },
          { name: 'Rekap Pelatihan', rows: res.summaryRows || [] },
        ]);
        pushToast('Excel peserta pelatihan berhasil diunduh.', 'success');
      } else if (kind === 'applications_xlsx') {
        const res = await apiRequest<{ rows: Record<string, any>[]; summaryRows: Record<string, any>[] }>(
          '/api/admin/exports/applications',
        );
        await exportWorkbookToExcel('gcc-status-lamaran-pekerjaan.xlsx', [
          { name: 'Pelamar & Status', rows: res.rows || [] },
          { name: 'Rekap Status', rows: res.summaryRows || [] },
        ]);
        pushToast('Excel pelamar & status lamaran pekerjaan berhasil diunduh.', 'success');
      } else {
        const res = await apiRequest<{ rows: Record<string, any>[] }>('/api/admin/exports/applications');
        const rows = res.rows || [];
        const headers = rows.length > 0 ? Object.keys(rows[0]) : ['Keterangan'];
        exportRowsToCsv(
          'gcc-status-lamaran-pekerjaan.csv',
          headers,
          rows.length > 0 ? rows : [{ Keterangan: 'Belum ada data lamaran pekerjaan.' }],
        );
        pushToast('CSV status lamaran pekerjaan berhasil diunduh.', 'success');
      }
    } catch (err: any) {
      pushToast(err.message || 'Gagal mengunduh file laporan.', 'error');
    } finally {
      setDownloadBusy(null);
    }
  };


  const handleTrainingPhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setTrainingForm((prev) => ({ ...prev, imageDataUrl: dataUrl }));
    } catch (err: any) {
      pushToast(err.message || 'Gagal membaca foto pelatihan.', 'error');
    }
  };

  const handleCreateTraining = async (e: React.FormEvent) => {
    e.preventDefault();
    setTrainingBusy(true);
    try {
      await apiRequest('/api/trainings', {
        method: 'POST',
        body: JSON.stringify({
          ...trainingForm,
          competencies: trainingForm.competencies.split(',').map((s) => s.trim()).filter(Boolean),
        }),
      });
      pushToast('Program pelatihan berhasil ditambahkan dan tersinkron ke dashboard.', 'success');
      setTrainingModalOpen(false);
      setTrainingForm(initialTrainingForm);
      await loadData();
    } catch (err: any) {
      pushToast(err.message || 'Gagal menambahkan program pelatihan.', 'error');
    } finally {
      setTrainingBusy(false);
    }
  };

  const handleJobPhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setJobForm((prev) => ({ ...prev, imageDataUrl: dataUrl }));
    } catch (err: any) {
      pushToast(err.message || 'Gagal membaca foto lowongan.', 'error');
    }
  };

  const handleCreateJob = async (e: React.FormEvent) => {
    e.preventDefault();
    setJobBusy(true);
    try {
      await apiRequest('/api/jobs', {
        method: 'POST',
        body: JSON.stringify({
          ...jobForm,
          requiredCompetencies: jobForm.requiredCompetencies.split(',').map((s) => s.trim()).filter(Boolean),
        }),
      });
      pushToast(
        user.role === 'perusahaan'
          ? 'Lowongan diajukan dan menunggu persetujuan Admin BKK.'
          : 'Lowongan kerja berhasil dipublikasikan dan tersinkron ke dashboard.',
        'success',
      );
      setJobModalOpen(false);
      setJobForm(initialJobForm);
      await loadData();
    } catch (err: any) {
      pushToast(err.message || 'Gagal menambahkan lowongan kerja.', 'error');
    } finally {
      setJobBusy(false);
    }
  };

  if (loading && !summary) return <ModuleSkeleton />;
  if (error) return <ErrorState message={error} onRetry={() => void loadData()} />;
  if (!summary) return null;

  // PARTICIPANT DASHBOARD
  if (user.role === 'peserta') {
    const completion = myProfile?.completionScore ?? 0;
    return (
      <div className="space-y-6">
        <SectionHeader
          title={`Halo, ${user.fullName}`}
          subtitle={brand.participantDashboardDescription}
          actions={
            <button
              type="button"
              onClick={() => onNavigate('cv_builder')}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white hover:bg-[#173056]"
            >
              <FileText className="h-3.5 w-3.5 text-[#D8B565]" />
              <span>Buka CV Builder PDF</span>
            </button>
          }
        />

        {/* Profile Completion Card */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex-1">
            <p className="text-xs text-slate-500">Status Kelengkapan Profil Karier</p>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-display text-2xl font-bold text-[#0F2240] tabular-nums">{completion}%</span>
              <span className="text-xs text-slate-500">
                {completion >= 80 ? 'Siap dilamar ke perusahaan mitra' : 'Lengkapi ringkasan, keahlian & pengalaman'}
              </span>
            </div>
            <div className="mt-3 h-2 w-full max-w-md rounded-full bg-slate-100 overflow-hidden">
              <div className="h-full rounded-full bg-[#C59A3D] transition-all" style={{ width: `${completion}%` }} />
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('career_profile')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-[#0F2240] hover:bg-slate-50 shrink-0"
          >
            <span>Lengkapi Profil</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Interactive KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Lamaran Dikirim', value: myApps.length, mod: 'recruitment' as ModuleKey, icon: Briefcase },
            { label: 'Lowongan Terbuka', value: summary.totals.openJobs, mod: 'jobs' as ModuleKey, icon: Building2 },
            { label: 'Pelatihan Aktif', value: summary.totals.openTrainings, mod: 'trainings' as ModuleKey, icon: GraduationCap },
            { label: 'Sertifikat Tersedia', value: summary.totals.certificates, mod: 'certificates' as ModuleKey, icon: Award },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.label}
                type="button"
                onClick={() => onNavigate(card.mod)}
                className="rounded-xl border border-slate-200 bg-white p-4 text-left hover:border-[#C59A3D] transition-colors"
              >
                <div className="flex items-center justify-between text-slate-500">
                  <span className="text-xs">{card.label}</span>
                  <Icon className="h-4 w-4 text-[#9E771E]" />
                </div>
                <p className="mt-2 font-display text-2xl font-bold text-[#0F2240] tabular-nums">{card.value}</p>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-semibold text-[#0F2240]">Status Lamaran Terbaru</h3>
              <button type="button" onClick={() => onNavigate('recruitment')} className="text-xs font-medium text-[#9E771E] hover:underline">
                Lihat semua
              </button>
            </div>
            <div className="divide-y divide-slate-100 mt-1">
              {myApps.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">Anda belum mengirim lamaran pekerjaan.</p>
              ) : (
                myApps.slice(0, 5).map((a) => (
                  <div key={a.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#0F2240] truncate">{a.jobTitle}</p>
                      <p className="text-[11px] text-slate-500 truncate">{a.companyName}</p>
                    </div>
                    <span className="text-xs font-medium text-[#9E771E] shrink-0">{a.stage}</span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-semibold text-[#0F2240]">Agenda & Rekomendasi Cepat</h3>
              <button type="button" onClick={() => onNavigate('recommendations')} className="text-xs font-medium text-[#9E771E] hover:underline">
                Rekomendasi
              </button>
            </div>
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {[
                { title: 'Rekomendasi Karier', desc: 'Cocokkan skill ke lowongan & pelatihan', mod: 'recommendations' as ModuleKey },
                { title: 'Portofolio Digital', desc: 'Tampilkan karya terbaik Anda', mod: 'portfolio' as ModuleKey },
                { title: 'Konsultasi Karier', desc: 'Diskusi dengan konselor BKK / AI', mod: 'consultations' as ModuleKey },
                { title: 'Simulasi Wawancara', desc: 'Latihan menjawab pertanyaan HR', mod: 'interview_sim' as ModuleKey },
              ].map((q) => (
                <button
                  key={q.title}
                  type="button"
                  onClick={() => onNavigate(q.mod)}
                  className="rounded-lg border border-slate-200 p-3 text-left hover:bg-slate-50 transition-colors"
                >
                  <p className="text-xs font-semibold text-[#0F2240]">{q.title}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500">{q.desc}</p>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ADMIN / KONSELOR / PERUSAHAAN DASHBOARD
  const kpiCards: Array<{ label: string; value: string | number; mod: ModuleKey; icon: React.FC<{ className?: string }> }> = [
    { label: 'Total Peserta & Alumni', value: summary.totals.participants, mod: 'career_profile', icon: Users },
    { label: 'Keterserapan Lulusan', value: `${summary.totals.absorptionRate}%`, mod: 'bkk_evaluation', icon: Award },
    { label: 'Mitra Terverifikasi', value: summary.totals.companiesVerified, mod: 'company_portal', icon: Building2 },
    { label: 'Lowongan Aktif', value: summary.totals.openJobs, mod: 'jobs', icon: Briefcase },
    { label: 'Pelatihan Berjalan', value: summary.totals.openTrainings, mod: 'trainings', icon: GraduationCap },
    { label: 'Menunggu Persetujuan', value: summary.totals.pendingApprovals, mod: 'approval_center', icon: CheckSquare },
  ];

  return (
    <div className="space-y-6">
      {/* Quick Menu: Tambah Pelatihan & Lowongan (tersinkron ke Dashboard) */}
      {(canAddTraining || canAddJob) && (
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-[#0F2240]">Kelola Cepat Pelatihan & Lowongan</h3>
            <p className="text-xs text-slate-500">
              Data baru langsung terhubung ke ringkasan KPI, grafik peserta, agenda kalender, dan notifikasi.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {canAddTraining && (
              <button
                type="button"
                onClick={() => setTrainingModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2240] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#173056] whitespace-nowrap shrink-0 transition-colors"
              >
                <Plus className="h-3.5 w-3.5 text-[#D8B565]" />
                <span>Tambah Pelatihan</span>
              </button>
            )}
            {canAddJob && (
              <button
                type="button"
                onClick={() => setJobModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#C59A3D] px-3.5 py-2 text-xs font-semibold text-[#091529] hover:bg-[#D8B565] whitespace-nowrap shrink-0 transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Tambah Lowongan</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('trainings')}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-[#0F2240] hover:bg-slate-50 whitespace-nowrap shrink-0 transition-colors"
            >
              <GraduationCap className="h-3.5 w-3.5 text-[#9E771E]" />
              <span>Daftar Pelatihan</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('jobs')}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-[#0F2240] hover:bg-slate-50 whitespace-nowrap shrink-0 transition-colors"
            >
              <Briefcase className="h-3.5 w-3.5 text-[#9E771E]" />
              <span>Daftar Lowongan</span>
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <img
            src={logoSrc}
            alt={`Logo ${brand.brandName}`}
            referrerPolicy="no-referrer"
            className="h-12 w-12 rounded-xl object-cover shrink-0 border border-[#C59A3D]/45 bg-[#0F2240]"
          />
          <div className="min-w-0">
            <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[#0F2240] leading-tight">
              {brand.dashboardTitle}
            </h2>
            <p className="mt-1 text-sm text-slate-600 leading-relaxed whitespace-pre-line">
              {brand.dashboardDescription}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canAddTraining && (
            <button
              type="button"
              onClick={() => setSettingsModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-[#0F2240] hover:border-[#C59A3D] hover:bg-slate-50 transition-colors"
            >
              <Pencil className="h-3.5 w-3.5 text-[#9E771E]" />
              <span>Ubah Tampilan & Logo</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadData()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Segarkan</span>
          </button>
            {isStaff && !summary.hasSampleData && (
              <button
                type="button"
                disabled={sampleBusy}
                onClick={() => void handleSampleAction('load')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#C59A3D] px-3.5 py-2 text-xs font-semibold text-[#091529] hover:bg-[#D8B565] disabled:opacity-60"
              >
                <Database className="h-3.5 w-3.5" />
                <span>{sampleBusy ? 'Memuat...' : 'Muat Data Uji Coba'}</span>
              </button>
            )}
            {isStaff && summary.hasSampleData && (
              <button
                type="button"
                disabled={sampleBusy}
                onClick={() => void handleSampleAction('clear')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800 hover:bg-rose-100 disabled:opacity-60"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Bersihkan Data Contoh</span>
              </button>
            )}
        </div>
      </div>

      {summary.hasSampleData && (
        <div className="rounded-lg border border-[#C59A3D]/40 bg-[#F7EFE0]/70 px-4 py-2.5 text-xs text-[#0F2240]">
          Sebagian catatan saat ini menggunakan dataset berlabel <strong>Data Contoh</strong> untuk pengujian fitur. Anda dapat membersihkannya kapan saja sebelum penggunaan produksi.
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3">
        <select value={year} onChange={(e) => setYear(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-[#0F2240] bg-white">
          <option value="all">Semua Tahun</option>
          {(summary.filterOptions?.years || []).map((y) => <option key={y} value={String(y)}>{y}</option>)}
        </select>
        <select value={month} onChange={(e) => setMonth(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-[#0F2240] bg-white">
          <option value="all">Semua Bulan</option>
          {['01','02','03','04','05','06','07','08','09','10','11','12'].map((m) => (
            <option key={m} value={m}>Bulan {m}</option>
          ))}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-[#0F2240] bg-white">
          <option value="all">Semua Status Alumni</option>
          {(summary.filterOptions?.statuses || []).map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select value={category} onChange={(e) => setCategory(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-[#0F2240] bg-white">
          <option value="all">Semua Kategori</option>
          {(summary.filterOptions?.categories || []).map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select value={school} onChange={(e) => setSchool(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-[#0F2240] bg-white">
          <option value="all">Semua Asal Sekolah</option>
          {(summary.filterOptions?.schools || []).map((sc) => <option key={sc} value={sc}>{sc}</option>)}
        </select>
      </div>

      {/* Interactive KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        {kpiCards.map((c) => {
          const Icon = c.icon;
          return (
            <button
              key={c.label}
              type="button"
              onClick={() => onNavigate(c.mod)}
              className="rounded-xl border border-slate-200 bg-white p-4 text-left hover:border-[#C59A3D] transition-colors"
            >
              <div className="flex items-center justify-between">
                <Icon className="h-4 w-4 text-[#9E771E]" />
                <ArrowRight className="h-3.5 w-3.5 text-slate-300" />
              </div>
              <p className="mt-3 font-display text-2xl font-bold text-[#0F2240] tabular-nums">{c.value}</p>
              <p className="mt-0.5 text-[11px] text-slate-500 leading-snug">{c.label}</p>
            </button>
          );
        })}
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-[#0F2240]">Perkembangan & Keterserapan Alumni</h3>
          <p className="text-xs text-slate-500 mb-4">Sebaran status lulusan per tahun angkatan dari database aktual.</p>
          <div className="h-64">
            {summary.alumniGrowth.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-slate-400">Belum ada data profil alumni untuk ditampilkan.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={summary.alumniGrowth}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="year" tick={{ fontSize: 12 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="bekerja" name="Bekerja" fill="#0F2240" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="wirausaha" name="Wirausaha" fill="#C59A3D" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="kuliah" name="Kuliah" fill="#476B9E" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="mencari" name="Mencari / Pelatihan" fill="#94A3B8" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-[#0F2240]">Status Lamaran Pekerjaan</h3>
          <p className="text-xs text-slate-500 mb-4">Distribusi pelamar pada setiap tahapan rekrutmen.</p>
          <div className="h-64">
            {summary.totals.applications === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-slate-400">Belum ada data lamaran pekerjaan.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={summary.applicationStatusChart} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                  <YAxis type="category" dataKey="stage" width={120} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="count" name="Jumlah" fill="#0F2240" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-[#0F2240]">Peserta Pelatihan vs Kuota</h3>
          <p className="text-xs text-slate-500 mb-4">Partisipasi program pelatihan yang sedang dibuka.</p>
          <div className="h-64">
            {summary.trainingParticipantsChart.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-slate-400">Belum ada data pelatihan.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={summary.trainingParticipantsChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="peserta" name="Peserta" fill="#C59A3D" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="kuota" name="Kuota" fill="#CBD5E1" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Calendar & Quick Actions */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-semibold text-[#0F2240] inline-flex items-center gap-2">
              <CalendarDays className="h-4 w-4 text-[#9E771E]" />
              <span>Kalender Kegiatan Terdekat</span>
            </h3>
            <span className="text-[11px] text-slate-400 tabular-nums">{(summary.calendarEvents || []).length} agenda</span>
          </div>
          <div className="divide-y divide-slate-100 flex-1 overflow-y-auto max-h-56 mt-1">
            {(summary.calendarEvents || []).length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-400">Belum ada jadwal kegiatan.</p>
            ) : (
              (summary.calendarEvents || []).map((ev) => (
                <button
                  key={`${ev.type}-${ev.id}`}
                  type="button"
                  onClick={() => onNavigate(ev.module)}
                  className="flex w-full items-center justify-between gap-3 py-2.5 text-left hover:bg-slate-50 px-1 rounded"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#0F2240] truncate">{ev.title}</p>
                    <p className="text-[11px] text-slate-500">{ev.type}</p>
                  </div>
                  <span className="text-[11px] font-mono text-[#9E771E] shrink-0">{formatDateID(ev.date)}</span>
                </button>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Pusat Unduhan Data Admin (Excel / CSV) */}
      {isStaff && (
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
            <div>
              <h3 className="text-sm font-semibold text-[#0F2240]">Pusat Unduhan Data (Excel & CSV)</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Unduh spreadsheet peserta, peserta pelatihan, status lamaran pekerjaan, serta akses berkas unggahan peserta.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('career_profile')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9E771E] hover:underline whitespace-nowrap shrink-0"
            >
              <span>Buka Berkas Unggahan Peserta</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              {
                key: 'participants_xlsx' as const,
                title: 'Data Peserta (.xlsx)',
                desc: 'Profil, status dokumen & sertifikat',
                icon: FileSpreadsheet,
              },
              {
                key: 'trainings_xlsx' as const,
                title: 'Peserta Pelatihan (.xlsx)',
                desc: 'Daftar peserta & rekap kuota',
                icon: GraduationCap,
              },
              {
                key: 'applications_xlsx' as const,
                title: 'Pelamar Kerja (.xlsx)',
                desc: 'Status seleksi & rekap lamaran',
                icon: Briefcase,
              },
              {
                key: 'applications_csv' as const,
                title: 'Status Lamaran (.csv)',
                desc: 'Format CSV untuk Google Sheets',
                icon: Download,
              },
            ].map((btn) => {
              const Icon = btn.icon;
              const busyNow = downloadBusy === btn.key;
              return (
                <button
                  key={btn.key}
                  type="button"
                  disabled={Boolean(downloadBusy)}
                  onClick={() => void handleQuickExport(btn.key)}
                  className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-left transition-colors hover:border-[#C59A3D] hover:bg-[#F7EFE0]/35 disabled:opacity-60"
                >
                  <div className="rounded-lg bg-[#0F2240] p-2 shrink-0">
                    <Icon className="h-4 w-4 text-[#D8B565]" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#0F2240]">
                      {busyNow ? 'Menyiapkan...' : btn.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500 leading-snug">{btn.desc}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Modal Tambah Program Pelatihan */}
      <Modal
        open={trainingModalOpen}
        onClose={() => setTrainingModalOpen(false)}
        title="Tambah Program Pelatihan"
        subtitle="Program akan otomatis muncul di Dashboard Utama, grafik peserta, dan kalender kegiatan."
        size="md"
      >
        <form onSubmit={handleCreateTraining} className="space-y-3">
          <div>
            <label className="text-xs font-medium text-slate-700">Judul Pelatihan *</label>
            <input
              required
              value={trainingForm.title}
              onChange={(e) => setTrainingForm({ ...trainingForm, title: e.target.value })}
              placeholder="Contoh: Pelatihan K3 & Quality Control Industri"
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0F2240] focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-slate-700">Kategori</label>
              <input
                value={trainingForm.category}
                onChange={(e) => setTrainingForm({ ...trainingForm, category: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0F2240] focus:outline-none"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">Penyelenggara</label>
              <input
                value={trainingForm.organizer}
                onChange={(e) => setTrainingForm({ ...trainingForm, organizer: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0F2240] focus:outline-none"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-slate-700">Mode</label>
              <select
                value={trainingForm.mode}
                onChange={(e) => setTrainingForm({ ...trainingForm, mode: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white focus:border-[#0F2240] focus:outline-none"
              >
                <option value="Luring">Luring</option>
                <option value="Daring">Daring</option>
                <option value="Hybrid">Hybrid</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">Kuota Peserta</label>
              <input
                type="number"
                min={1}
                value={trainingForm.quota}
                onChange={(e) => setTrainingForm({ ...trainingForm, quota: Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm tabular-nums focus:border-[#0F2240] focus:outline-none"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-slate-700">Tanggal Mulai *</label>
              <input
                required
                type="date"
                value={trainingForm.startDate}
                onChange={(e) => setTrainingForm({ ...trainingForm, startDate: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0F2240] focus:outline-none"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">Tanggal Selesai</label>
              <input
                type="date"
                value={trainingForm.endDate}
                onChange={(e) => setTrainingForm({ ...trainingForm, endDate: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0F2240] focus:outline-none"
              />
            </div>
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">Lokasi / Tautan Pertemuan</label>
            <input
              value={trainingForm.location}
              onChange={(e) => setTrainingForm({ ...trainingForm, location: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0F2240] focus:outline-none"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">Kompetensi (pisahkan koma)</label>
            <input
              value={trainingForm.competencies}
              onChange={(e) => setTrainingForm({ ...trainingForm, competencies: e.target.value })}
              placeholder="K3 Industri, Quality Control, Microsoft Excel"
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0F2240] focus:outline-none"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">Deskripsi</label>
            <textarea
              rows={3}
              value={trainingForm.description}
              onChange={(e) => setTrainingForm({ ...trainingForm, description: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0F2240] focus:outline-none"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">Foto / Poster Pelatihan (opsional)</label>
            {trainingForm.imageDataUrl ? (
              <div className="mt-1.5 rounded-lg border border-slate-200 bg-slate-50 p-2.5 flex flex-col sm:flex-row sm:items-center gap-3">
                <img
                  src={trainingForm.imageDataUrl}
                  alt="Pratinjau foto pelatihan"
                  className="h-24 w-full sm:w-36 rounded-md object-cover border border-slate-200 bg-white shrink-0"
                />
                <div className="flex-1 min-w-0 space-y-2">
                  <p className="text-xs text-slate-600">Foto siap ditampilkan di daftar pelatihan dan portal publik.</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-[#0F2240] hover:bg-slate-100 whitespace-nowrap shrink-0">
                      <Upload className="h-3.5 w-3.5 text-[#9E771E]" />
                      <span>Ganti Foto</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => void handleTrainingPhotoSelect(e)}
                        className="sr-only"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => setTrainingForm((prev) => ({ ...prev, imageDataUrl: '' }))}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 whitespace-nowrap shrink-0"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Hapus Foto</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <label className="mt-1.5 flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50/70 px-4 py-5 text-center transition-colors hover:border-[#C59A3D] hover:bg-[#F7EFE0]/30">
                <ImagePlus className="h-6 w-6 text-[#9E771E]" />
                <span className="mt-2 text-xs font-semibold text-[#0F2240]">Pilih atau unggah foto pelatihan</span>
                <span className="mt-0.5 text-[11px] text-slate-500">Format PNG, JPG, atau WebP · Maksimal 250 KB</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => void handleTrainingPhotoSelect(e)}
                  className="sr-only"
                />
              </label>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setTrainingModalOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={trainingBusy}
              className="rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white hover:bg-[#173056] disabled:opacity-60"
            >
              {trainingBusy ? 'Menyimpan...' : 'Simpan Pelatihan'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Tambah Lowongan Pekerjaan */}
      <Modal
        open={jobModalOpen}
        onClose={() => setJobModalOpen(false)}
        title="Tambah Lowongan Pekerjaan"
        subtitle={
          user.role === 'perusahaan'
            ? 'Lowongan akan masuk antrean persetujuan Admin BKK sebelum tampil ke peserta.'
            : 'Lowongan langsung dipublikasikan dan memperbarui ringkasan Dashboard Utama.'
        }
        size="md"
      >
        <form onSubmit={handleCreateJob} className="space-y-3">
          <div>
            <label className="text-xs font-medium text-slate-700">Judul Posisi *</label>
            <input
              required
              value={jobForm.title}
              onChange={(e) => setJobForm({ ...jobForm, title: e.target.value })}
              placeholder="Contoh: Operator Produksi / Staf Administrasi"
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0F2240] focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-slate-700">Nama Perusahaan</label>
              <input
                value={jobForm.companyName}
                onChange={(e) => setJobForm({ ...jobForm, companyName: e.target.value })}
                placeholder="Nama mitra industri"
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0F2240] focus:outline-none"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">Kategori</label>
              <input
                value={jobForm.category}
                onChange={(e) => setJobForm({ ...jobForm, category: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0F2240] focus:outline-none"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-slate-700">Lokasi Penempatan</label>
              <input
                value={jobForm.location}
                onChange={(e) => setJobForm({ ...jobForm, location: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0F2240] focus:outline-none"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">Batas Lamaran *</label>
              <input
                required
                type="date"
                value={jobForm.deadline}
                onChange={(e) => setJobForm({ ...jobForm, deadline: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0F2240] focus:outline-none"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-medium text-slate-700">Tipe Kerja</label>
              <select
                value={jobForm.employmentType}
                onChange={(e) => setJobForm({ ...jobForm, employmentType: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white focus:border-[#0F2240] focus:outline-none"
              >
                <option value="Penuh Waktu">Penuh Waktu</option>
                <option value="Magang">Magang</option>
                <option value="Kontrak">Kontrak</option>
                <option value="Freelance">Freelance</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">Kuota</label>
              <input
                type="number"
                min={1}
                value={jobForm.quota}
                onChange={(e) => setJobForm({ ...jobForm, quota: Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm tabular-nums focus:border-[#0F2240] focus:outline-none"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">Kisaran Gaji</label>
              <input
                value={jobForm.salaryRange}
                onChange={(e) => setJobForm({ ...jobForm, salaryRange: e.target.value })}
                placeholder="Opsional"
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0F2240] focus:outline-none"
              />
            </div>
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">Kompetensi Dibutuhkan (pisahkan koma)</label>
            <input
              value={jobForm.requiredCompetencies}
              onChange={(e) => setJobForm({ ...jobForm, requiredCompetencies: e.target.value })}
              placeholder="Microsoft Excel, Quality Control, Komunikasi"
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0F2240] focus:outline-none"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">Deskripsi Pekerjaan</label>
            <textarea
              rows={3}
              value={jobForm.description}
              onChange={(e) => setJobForm({ ...jobForm, description: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0F2240] focus:outline-none"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">Foto / Poster Lowongan (opsional)</label>
            {jobForm.imageDataUrl ? (
              <div className="mt-1.5 rounded-lg border border-slate-200 bg-slate-50 p-2.5 flex flex-col sm:flex-row sm:items-center gap-3">
                <img
                  src={jobForm.imageDataUrl}
                  alt="Pratinjau foto lowongan"
                  className="h-24 w-full sm:w-36 rounded-md object-cover border border-slate-200 bg-white shrink-0"
                />
                <div className="flex-1 min-w-0 space-y-2">
                  <p className="text-xs text-slate-600">Foto siap ditampilkan di daftar lowongan dan portal publik.</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-[#0F2240] hover:bg-slate-100 whitespace-nowrap shrink-0">
                      <Upload className="h-3.5 w-3.5 text-[#9E771E]" />
                      <span>Ganti Foto</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => void handleJobPhotoSelect(e)}
                        className="sr-only"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => setJobForm((prev) => ({ ...prev, imageDataUrl: '' }))}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 whitespace-nowrap shrink-0"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Hapus Foto</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <label className="mt-1.5 flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50/70 px-4 py-5 text-center transition-colors hover:border-[#C59A3D] hover:bg-[#F7EFE0]/30">
                <ImagePlus className="h-6 w-6 text-[#9E771E]" />
                <span className="mt-2 text-xs font-semibold text-[#0F2240]">Pilih atau unggah foto lowongan</span>
                <span className="mt-0.5 text-[11px] text-slate-500">Format PNG, JPG, atau WebP · Maksimal 250 KB</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => void handleJobPhotoSelect(e)}
                  className="sr-only"
                />
              </label>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setJobModalOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={jobBusy}
              className="rounded-lg bg-[#C59A3D] px-4 py-2 text-xs font-semibold text-[#091529] hover:bg-[#D8B565] disabled:opacity-60"
            >
              {jobBusy ? 'Menyimpan...' : user.role === 'perusahaan' ? 'Ajukan Lowongan' : 'Publikasikan Lowongan'}
            </button>
          </div>
        </form>
      </Modal>

      {canAddTraining && (
        <SiteSettingsModal
          open={settingsModalOpen}
          onClose={() => setSettingsModalOpen(false)}
          settings={brand}
          onSaved={(next) => onSiteSettingsChange?.(next)}
        />
      )}
    </div>
  );
};
