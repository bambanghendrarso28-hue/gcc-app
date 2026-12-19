import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Bell,
  Briefcase,
  Building2,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  GraduationCap,
  Handshake,
  LayoutDashboard,
  ShieldAlert,
  UserCheck,
  Users,
  UsersRound,
} from 'lucide-react';
import { CompanyPartner, SafeUser } from '../../types/gcc';
import { apiRequest, formatPhoneID, HR_ROLE_LABELS } from '../../services/api';
import { EmptyState, ModuleSkeleton, SectionHeader, useToast } from '../../components/ui';
import { CompanyOverviewTab } from './CompanyOverviewTab';
import { CompanyProfileTab } from './CompanyProfileTab';
import { CompanyJobsTab } from './CompanyJobsTab';
import { CompanyTalentPoolTab } from './CompanyTalentPoolTab';
import { CompanyAtsTab } from './CompanyAtsTab';
import { CompanyScheduleTab } from './CompanyScheduleTab';
import { CompanyProgramsTab } from './CompanyProgramsTab';
import { CompanyPartnershipsTab } from './CompanyPartnershipsTab';
import { CompanyPlacementsTab } from './CompanyPlacementsTab';
import { CompanyAnalyticsTab } from './CompanyAnalyticsTab';
import { CompanyCommsTab, CompanyTeamTab } from './CompanyTeamAndCommsTab';

type CompanyTabKey =
  | 'overview'
  | 'profile'
  | 'jobs'
  | 'talent_pool'
  | 'ats'
  | 'schedules'
  | 'programs'
  | 'partnerships'
  | 'placements'
  | 'analytics'
  | 'team'
  | 'comms';

interface CompanyOption {
  id: string;
  name: string;
  industry: string;
  city: string;
  status: 'pending' | 'verified' | 'suspended';
  partnershipStatus: string;
}

const PORTAL_TABS: Array<{ key: CompanyTabKey; label: string; icon: React.FC<{ className?: string }> }> = [
  { key: 'overview', label: 'Overview', icon: LayoutDashboard },
  { key: 'profile', label: 'Profil & Legalitas', icon: Building2 },
  { key: 'jobs', label: 'Lowongan Kerja', icon: Briefcase },
  { key: 'talent_pool', label: 'Talent Pool', icon: Users },
  { key: 'ats', label: 'Pelamar (ATS)', icon: ClipboardCheck },
  { key: 'schedules', label: 'Jadwal Seleksi', icon: CalendarClock },
  { key: 'programs', label: 'Program Kompetensi', icon: GraduationCap },
  { key: 'partnerships', label: 'Kemitraan & MoU', icon: Handshake },
  { key: 'placements', label: 'Penempatan Kerja', icon: UserCheck },
  { key: 'analytics', label: 'Analitik & Laporan', icon: BarChart3 },
  { key: 'team', label: 'Tim HRD', icon: UsersRound },
  { key: 'comms', label: 'Notifikasi & Pesan', icon: Bell },
];

export const CompanyPortalModule: React.FC<{ user: SafeUser }> = ({ user }) => {
  const { pushToast } = useToast();
  const isAdmin = user.role === 'super_admin' || user.role === 'admin_bkk';
  const hrRole = user.hrRole || 'hrd_manager';
  const canEditCompany = isAdmin || hrRole === 'hrd_manager' || hrRole === 'hrd_admin';
  const canManageRecruitment = isAdmin || hrRole === 'hrd_manager' || hrRole === 'hrd_recruitment';
  const canDeleteJobs = isAdmin || hrRole === 'hrd_manager';
  const canManageTeam = isAdmin || hrRole === 'hrd_manager';
  const canViewTeam = isAdmin || hrRole === 'hrd_manager' || hrRole === 'hrd_admin';

  const [companies, setCompanies] = useState<CompanyOption[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<CompanyTabKey>('overview');

  // Register company onboarding form (if no company exists yet)
  const [regForm, setRegForm] = useState({
    name: '',
    industry: '',
    city: 'Batang',
    address: '',
    website: '',
    contactName: user.fullName,
    contactEmail: user.email,
    contactPhone: user.phone || '',
    picPosition: 'HRD Manager',
    description: '',
  });
  const [registering, setRegistering] = useState(false);

  const loadCompanies = async (keepId?: string) => {
    setLoading(true);
    try {
      const res = await apiRequest<{ items: CompanyOption[] }>('/api/company-portal/companies-list');
      const list = res.items || [];
      setCompanies(list);
      if (keepId && list.some((c) => c.id === keepId)) {
        setSelectedId(keepId);
      } else if (list.length > 0) {
        setSelectedId(list[0].id);
      } else {
        setSelectedId('');
      }
    } catch (e: any) {
      pushToast(e.message || 'Gagal memuat daftar perusahaan.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadCompanies();
  }, [user.id]);

  const activeCompany = companies.find((c) => c.id === selectedId) || null;
  const isVerified = isAdmin || activeCompany?.status === 'verified';

  const handleRegisterCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegistering(true);
    try {
      const created = await apiRequest<CompanyPartner>('/api/company-portal/register-company', {
        method: 'POST',
        body: JSON.stringify(regForm),
      });
      pushToast('Profil perusahaan berhasil didaftarkan.');
      await loadCompanies(created.id);
    } catch (err: any) {
      pushToast(err.message, 'error');
    } finally {
      setRegistering(false);
    }
  };

  if (loading) return <ModuleSkeleton />;

  if (!isAdmin && user.role !== 'perusahaan') {
    return (
      <EmptyState
        title="Akses Khusus Perusahaan Mitra & BKK"
        description="Modul Company Portal hanya dapat diakses oleh akun Perusahaan Mitra dan Administrator BKK."
      />
    );
  }

  if (!activeCompany) {
    return (
      <div className="space-y-5">
        <SectionHeader
          title="Company Portal — Registrasi Perusahaan"
          subtitle="Daftarkan profil perusahaan Anda untuk mulai bermitra dan mengelola rekrutmen dengan BKK SMA Negeri 1 Subah."
        />
        <form onSubmit={handleRegisterCompany} className="max-w-2xl rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="text-xs font-medium text-slate-700">Nama Perusahaan *</label>
              <input required value={regForm.name} onChange={(e) => setRegForm({ ...regForm, name: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">Bidang Usaha / Industri *</label>
              <input required value={regForm.industry} onChange={(e) => setRegForm({ ...regForm, industry: e.target.value })} placeholder="Manufaktur / Logistik / IT" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">Kota / Kabupaten</label>
              <input value={regForm.city} onChange={(e) => setRegForm({ ...regForm, city: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div className="sm:col-span-2">
              <label className="text-xs font-medium text-slate-700">Alamat Lengkap</label>
              <input value={regForm.address} onChange={(e) => setRegForm({ ...regForm, address: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">Website</label>
              <input value={regForm.website} onChange={(e) => setRegForm({ ...regForm, website: e.target.value })} placeholder="https://..." className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">Telepon HRD / PIC</label>
              <input value={regForm.contactPhone} onChange={(e) => setRegForm({ ...regForm, contactPhone: formatPhoneID(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">Nama HRD / PIC</label>
              <input value={regForm.contactName} onChange={(e) => setRegForm({ ...regForm, contactName: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">Email PIC</label>
              <input type="email" value={regForm.contactEmail} onChange={(e) => setRegForm({ ...regForm, contactEmail: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div className="sm:col-span-2">
              <label className="text-xs font-medium text-slate-700">Deskripsi Singkat Perusahaan</label>
              <textarea rows={3} value={regForm.description} onChange={(e) => setRegForm({ ...regForm, description: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
          </div>
          <button type="submit" disabled={registering} className="rounded-lg bg-[#0F2240] px-5 py-2.5 text-xs font-semibold text-white disabled:opacity-60">
            {registering ? 'Mendaftarkan...' : 'Daftarkan Perusahaan'}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Company Portal"
        subtitle={`Pusat manajemen rekrutmen, pencarian kandidat, kerja sama industri & penempatan kerja — ${activeCompany.name}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && companies.length > 0 && (
              <select
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-[#0F2240]"
                aria-label="Pilih Perusahaan Mitra"
              >
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.status})
                  </option>
                ))}
              </select>
            )}
            {user.role === 'perusahaan' && (
              <span className="text-[11px] font-semibold text-[#9E771E] whitespace-nowrap">
                {HR_ROLE_LABELS[hrRole] || 'HRD'}
              </span>
            )}
          </div>
        }
      />

      {/* Verification Gate Banner */}
      {activeCompany.status !== 'verified' ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-900">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Menunggu Verifikasi Administrator BKK</p>
              <p className="mt-0.5">
                Status perusahaan saat ini: <strong>{activeCompany.status}</strong>. Fitur rekrutmen penuh (lowongan, Talent Pool, ATS, jadwal, program, penempatan, dan tim HRD) aktif setelah diverifikasi BKK. Silakan lengkapi profil dan dokumen legalitas terlebih dahulu.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-amber-900 whitespace-nowrap shrink-0"
          >
            Lengkapi Legalitas
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 px-1">
          <span className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Perusahaan Terverifikasi · Kemitraan: {activeCompany.partnershipStatus}
          </span>
          <span className="text-slate-400">ID: {activeCompany.id}</span>
        </div>
      )}

      {/* Internal Responsive Sidebar + Main Content */}
      <div className="grid grid-cols-1 lg:grid-cols-[220px_1fr] gap-5 items-start">
        <nav className="rounded-xl border border-slate-200 bg-white p-2 flex lg:flex-col gap-1 overflow-x-auto lg:overflow-visible">
          {PORTAL_TABS.filter((t) => (t.key === 'team' ? canViewTeam : true)).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#0F2240] text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Icon className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-[#D8B565]' : 'text-slate-400'}`} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="min-w-0">
          {activeTab === 'overview' && (
            <CompanyOverviewTab companyId={activeCompany.id} onNavigateTab={(t) => setActiveTab(t as CompanyTabKey)} />
          )}
          {activeTab === 'profile' && (
            <CompanyProfileTab
              companyId={activeCompany.id}
              user={user}
              canEdit={canEditCompany}
              onCompanyUpdated={(updated) => {
                setCompanies((prev) =>
                  prev.map((c) =>
                    c.id === updated.id
                      ? {
                          ...c,
                          name: updated.name,
                          industry: updated.industry,
                          city: updated.city,
                          status: updated.status,
                          partnershipStatus: updated.partnershipStatus || c.partnershipStatus,
                        }
                      : c,
                  ),
                );
              }}
            />
          )}
          {activeTab === 'jobs' && (
            <CompanyJobsTab
              companyId={activeCompany.id}
              canManage={canEditCompany}
              canDelete={canDeleteJobs}
              isVerified={isVerified}
            />
          )}
          {activeTab === 'talent_pool' && (
            <CompanyTalentPoolTab companyId={activeCompany.id} isVerified={isVerified} />
          )}
          {activeTab === 'ats' && (
            <CompanyAtsTab
              companyId={activeCompany.id}
              canManage={canManageRecruitment}
              isVerified={isVerified}
            />
          )}
          {activeTab === 'schedules' && (
            <CompanyScheduleTab
              companyId={activeCompany.id}
              canManage={canManageRecruitment}
              isVerified={isVerified}
            />
          )}
          {activeTab === 'programs' && (
            <CompanyProgramsTab
              companyId={activeCompany.id}
              canManage={canEditCompany}
              isVerified={isVerified}
            />
          )}
          {activeTab === 'partnerships' && (
            <CompanyPartnershipsTab
              companyId={activeCompany.id}
              canManage={canEditCompany}
            />
          )}
          {activeTab === 'placements' && (
            <CompanyPlacementsTab
              companyId={activeCompany.id}
              canManage={canEditCompany}
              isVerified={isVerified}
            />
          )}
          {activeTab === 'analytics' && <CompanyAnalyticsTab companyId={activeCompany.id} />}
          {activeTab === 'team' && canViewTeam && (
            <CompanyTeamTab
              companyId={activeCompany.id}
              canManageTeam={canManageTeam}
              isVerified={isVerified}
              currentUserId={user.id}
            />
          )}
          {activeTab === 'comms' && <CompanyCommsTab companyId={activeCompany.id} />}
        </div>
      </div>
    </div>
  );
};
