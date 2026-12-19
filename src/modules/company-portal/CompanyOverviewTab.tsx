import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Bell,
  Briefcase,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  RefreshCw,
  UserCheck,
  Users,
} from 'lucide-react';
import { CompanyPortalOverview } from '../../types/gcc';
import { apiRequest, formatDateID } from '../../services/api';
import { EmptyState, KpiCard, ModuleSkeleton, useToast } from '../../components/ui';

export const CompanyOverviewTab: React.FC<{
  companyId: string;
  onNavigateTab: (tab: string) => void;
}> = ({ companyId, onNavigateTab }) => {
  const { pushToast } = useToast();
  const [data, setData] = useState<CompanyPortalOverview | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<CompanyPortalOverview>(
        `/api/company-portal/overview?companyId=${encodeURIComponent(companyId)}`,
      );
      setData(res);
    } catch (e: any) {
      pushToast(e.message || 'Gagal memuat ringkasan Company Portal.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [companyId]);

  if (loading && !data) return <ModuleSkeleton />;
  if (!data) return <EmptyState title="Ringkasan belum tersedia" description="Coba muat ulang data perusahaan." />;

  const { stats } = data;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-[#0F2240]">Dashboard Overview Rekrutmen</h2>
          <p className="text-xs text-slate-500">Statistik aktual {data.company.name} yang terhubung langsung ke basis data GCC.</p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-[#0F2240] hover:bg-slate-50 whitespace-nowrap shrink-0"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Muat Ulang</span>
        </button>
      </div>

      {/* 8 KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <KpiCard label="Total Lowongan" value={stats.totalJobs} icon={Briefcase} subtext={`${stats.pendingJobs} menunggu · ${stats.archivedJobs} arsip`} />
        <KpiCard label="Lowongan Aktif" value={stats.activeJobs} icon={CheckCircle2} accent="gold" subtext="Tayang di portal peserta" />
        <KpiCard label="Total Pelamar" value={stats.totalApplicants} icon={Users} subtext="Seluruh posisi perusahaan" />
        <KpiCard label="Pelamar Baru" value={stats.newApplicants} icon={Clock} accent="gold" subtext="Tahap lamaran masuk" />
        <KpiCard label="Seleksi Berlangsung" value={stats.inSelection} icon={ClipboardCheck} subtext="Administrasi s.d. wawancara" />
        <KpiCard label="Jadwal Wawancara" value={stats.interviewsScheduled} icon={CalendarClock} subtext="Tes & wawancara terjadwal" />
        <KpiCard label="Kandidat Diterima" value={stats.acceptedCandidates} icon={UserCheck} accent="emerald" subtext="Termasuk menunggu mulai" />
        <KpiCard label="Penempatan Terkonfirmasi" value={stats.confirmedPlacements} icon={CheckCircle2} accent="emerald" subtext="Sudah konfirmasi mulai kerja" />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-[#0F2240]">Perkembangan Rekrutmen Bulanan</h3>
              <p className="text-[11px] text-slate-500">Pelamar, jadwal seleksi, diterima, dan penempatan terkonfirmasi</p>
            </div>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.monthlyTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="pelamar" name="Pelamar" stroke="#0F2240" strokeWidth={2} />
                <Line type="monotone" dataKey="wawancara" name="Wawancara" stroke="#C59A3D" strokeWidth={2} />
                <Line type="monotone" dataKey="diterima" name="Diterima" stroke="#2563EB" strokeWidth={2} />
                <Line type="monotone" dataKey="penempatan" name="Penempatan" stroke="#059669" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-[#0F2240]">Distribusi Tahap ATS</h3>
              <p className="text-[11px] text-slate-500">Posisi seluruh pelamar pada 8 tahapan seleksi</p>
            </div>
            <button type="button" onClick={() => onNavigateTab('ats')} className="text-[11px] font-semibold text-[#9E771E] hover:underline whitespace-nowrap shrink-0">
              Buka ATS
            </button>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.stageBreakdown} layout="vertical" margin={{ left: 10, right: 16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis type="category" dataKey="stage" width={145} tick={{ fontSize: 10, fill: '#334155' }} />
                <Tooltip />
                <Bar dataKey="count" name="Kandidat" fill="#0F2240" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Reminders, Notifications & Activities */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-[#0F2240]">Pengingat Kegiatan</h3>
            <span className="text-[11px] text-slate-500 tabular-nums">{data.reminders.length} agenda</span>
          </div>
          {data.reminders.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">Belum ada jadwal atau batas waktu mendesak.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.reminders.slice(0, 6).map((rem) => (
                <li key={rem.id} className="py-2.5 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#0F2240] truncate">{rem.title}</p>
                    <p className="text-[11px] text-slate-500 truncate">{rem.detail}</p>
                  </div>
                  <span className="text-[10px] font-semibold text-[#9E771E] whitespace-nowrap shrink-0 tabular-nums">
                    {formatDateID(rem.date)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-[#0F2240] inline-flex items-center gap-1.5">
              <Bell className="h-4 w-4 text-[#C59A3D]" />
              <span>Notifikasi Terbaru</span>
            </h3>
            <button type="button" onClick={() => onNavigateTab('comms')} className="text-[11px] font-semibold text-[#9E771E] hover:underline">
              Semua
            </button>
          </div>
          {data.notifications.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">Belum ada notifikasi baru.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.notifications.slice(0, 5).map((ntf) => (
                <li key={ntf.id} className="py-2.5">
                  <p className="text-xs font-semibold text-[#0F2240] truncate">{ntf.title}</p>
                  <p className="text-[11px] text-slate-600 line-clamp-2">{ntf.message}</p>
                  <p className="mt-0.5 text-[10px] text-slate-400">{formatDateID(ntf.createdAt)}</p>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-[#0F2240] mb-3">Aktivitas Terbaru</h3>
          {data.recentActivities.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">Belum ada riwayat aktivitas rekrutmen.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.recentActivities.slice(0, 6).map((act) => (
                <li key={act.id} className="py-2.5">
                  <p className="text-xs text-[#0F2240] font-medium line-clamp-2">{act.detail}</p>
                  <p className="mt-0.5 text-[10px] text-slate-500">
                    {act.actorName} · {formatDateID(act.timestamp)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};
