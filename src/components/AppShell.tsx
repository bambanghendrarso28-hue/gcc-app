import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Briefcase,
  Building2,
  CalendarClock,
  CheckCheck,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Code2,
  CopyCheck,
  DatabaseBackup,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  HelpCircle,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Mic,
  QrCode,
  Route,
  Search,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { ModuleKey, NotificationItem, PermissionAction, SafeUser, SiteSettings } from '../types/gcc';
import { apiRequest, formatDateID, ROLE_LABELS } from '../services/api';
import { getEffectiveLogoUrl } from '../utils/siteSettings';
import { PWAInstallButton } from './PWAInstallButton';

interface NavEntry {
  key: ModuleKey;
  label: string;
  group: string;
  icon: React.FC<{ className?: string }>;
}

const ALL_NAV_ITEMS: NavEntry[] = [
  { key: 'dashboard', label: 'Beranda', group: 'Utama', icon: LayoutDashboard },
  { key: 'career_profile', label: 'Profil Karier', group: 'Karier Peserta', icon: UserCheck },
  { key: 'cv_builder', label: 'CV Builder PDF', group: 'Karier Peserta', icon: FileText },
  { key: 'portfolio', label: 'Portofolio Alumni', group: 'Karier Peserta', icon: Briefcase },
  { key: 'recommendations', label: 'Rekomendasi', group: 'Karier Peserta', icon: Sparkles },
  { key: 'career_journey', label: 'Career Journey', group: 'Karier Peserta', icon: Route },
  { key: 'consultations', label: 'Konsultasi Karier', group: 'Karier Peserta', icon: MessageSquare },
  { key: 'interview_sim', label: 'Simulasi Wawancara', group: 'Karier Peserta', icon: Mic },
  { key: 'trainings', label: 'Pelatihan', group: 'Layanan & Mitra', icon: GraduationCap },
  { key: 'jobs', label: 'Lowongan Kerja', group: 'Layanan & Mitra', icon: Target },
  { key: 'company_portal', label: 'Company Portal', group: 'Layanan & Mitra', icon: Building2 },
  { key: 'recruitment', label: 'Rekrutmen & Seleksi', group: 'Layanan & Mitra', icon: Users },
  { key: 'interviews', label: 'Undangan Wawancara', group: 'Layanan & Mitra', icon: CalendarClock },
  { key: 'certificates', label: 'Sertifikat Digital', group: 'Sertifikasi & Data', icon: Award },
  { key: 'verify_public', label: 'Verifikasi QR Publik', group: 'Sertifikasi & Data', icon: QrCode },
  { key: 'competency_analysis', label: 'Analisis Kompetensi', group: 'Analitik BKK', icon: TrendingUp },
  { key: 'bkk_evaluation', label: 'Evaluasi Kinerja BKK', group: 'Analitik BKK', icon: BarChart3 },
  { key: 'approval_center', label: 'Approval Center', group: 'Tata Kelola Admin', icon: CheckSquare },
  { key: 'data_quality', label: 'Kualitas Data', group: 'Tata Kelola Admin', icon: ShieldCheck },
  { key: 'duplicate_detection', label: 'Deteksi Duplikat', group: 'Tata Kelola Admin', icon: CopyCheck },
  { key: 'bulk_data', label: 'Data Massal CSV', group: 'Tata Kelola Admin', icon: FileSpreadsheet },
  { key: 'reminders', label: 'Reminder Center', group: 'Tata Kelola Admin', icon: Bell },
  { key: 'scheduled_reports', label: 'Laporan Terjadwal', group: 'Tata Kelola Admin', icon: FileText },
  { key: 'system_health', label: 'Kesehatan Sistem', group: 'Tata Kelola Admin', icon: Activity },
  { key: 'backup_restore', label: 'Backup & Restore', group: 'Tata Kelola Admin', icon: DatabaseBackup },
  { key: 'role_permissions', label: 'Matriks Hak Akses', group: 'Tata Kelola Admin', icon: ShieldCheck },
  { key: 'audit_logs', label: 'Audit Log', group: 'Tata Kelola Admin', icon: History },
  { key: 'gas_docs', label: 'Integrasi Apps Script', group: 'Tata Kelola Admin', icon: Code2 },
  { key: 'help_faq', label: 'Pusat Bantuan & FAQ', group: 'Dukungan', icon: HelpCircle },
];

export const AppShell: React.FC<{
  user: SafeUser;
  permissions: Partial<Record<ModuleKey, PermissionAction[]>>;
  siteSettings?: SiteSettings;
  activeModule: ModuleKey;
  canGoBack: boolean;
  onNavigate: (mod: ModuleKey) => void;
  onBack: () => void;
  onLogout: () => void;
  children: React.ReactNode;
}> = ({ user, permissions, siteSettings, activeModule, canGoBack, onNavigate, onBack, onLogout, children }) => {
  const logoSrc = getEffectiveLogoUrl(siteSettings);
  const brandShort = siteSettings?.brandShortName || 'Ganesha Career';
  const brandFull = siteSettings?.brandName || 'Ganesha Career Center';
  const footerText = siteSettings?.footerTagline || 'Ganesha Career Center · BKK SMA Negeri 1 Subah';
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [menuSearch, setMenuSearch] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<(NotificationItem & { read?: boolean })[]>([]);
  const [globalQuery, setGlobalQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Array<{ id: string; type: string; title: string; subtitle: string; module: ModuleKey }>>([]);
  const [searchOpen, setSearchOpen] = useState(false);

  const visibleNav = useMemo(() => {
    const q = menuSearch.trim().toLowerCase();
    return ALL_NAV_ITEMS.filter((item) => {
      const allowed = user.role === 'super_admin' || (permissions[item.key] || []).includes('view');
      if (!allowed) return false;
      if (!q) return true;
      return item.label.toLowerCase().includes(q) || item.group.toLowerCase().includes(q);
    });
  }, [user.role, permissions, menuSearch]);

  const groupedNav = useMemo(() => {
    const map = new Map<string, NavEntry[]>();
    for (const item of visibleNav) {
      map.set(item.group, [...(map.get(item.group) || []), item]);
    }
    return Array.from(map.entries());
  }, [visibleNav]);

  const activeEntry = ALL_NAV_ITEMS.find((i) => i.key === activeModule) || ALL_NAV_ITEMS[0];
  const unreadCount = notifications.filter((n) => !n.read).length;

  const fetchNotifications = async () => {
    try {
      const res = await apiRequest<{ items: (NotificationItem & { read?: boolean })[] }>('/api/notifications');
      setNotifications(res.items || []);
    } catch {
      // silent refresh error
    }
  };

  useEffect(() => {
    void fetchNotifications();
  }, [activeModule, user.id]);

  useEffect(() => {
    const q = globalQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      return;
    }
    const t = window.setTimeout(async () => {
      try {
        const res = await apiRequest<{ results: typeof searchResults }>(`/api/search?q=${encodeURIComponent(q)}`);
        setSearchResults(res.results || []);
        setSearchOpen(true);
      } catch {
        setSearchResults([]);
      }
    }, 250);
    return () => window.clearTimeout(t);
  }, [globalQuery]);

  const handleMarkAllRead = async () => {
    await apiRequest('/api/notifications/read-all', { method: 'POST' });
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  const handleMarkOneRead = async (id: string, mod?: ModuleKey) => {
    await apiRequest(`/api/notifications/${id}/read`, { method: 'POST' });
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    if (mod) {
      setNotifOpen(false);
      onNavigate(mod);
    }
  };

  const handleSelectNav = (key: ModuleKey) => {
    onNavigate(key);
    setMobileMenuOpen(false);
  };

  const isParticipant = user.role === 'peserta';
  const mobileBottomTabs: Array<{ key: ModuleKey; label: string; icon: React.FC<{ className?: string }> }> = [
    { key: 'dashboard', label: 'Beranda', icon: LayoutDashboard },
    { key: 'jobs', label: 'Lowongan', icon: Target },
    { key: 'trainings', label: 'Pelatihan', icon: GraduationCap },
    { key: 'cv_builder', label: 'CV PDF', icon: FileText },
    { key: 'career_profile', label: 'Profil', icon: UserCheck },
  ];

  const renderNavList = (compact = false) => (
    <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
      {groupedNav.map(([group, items]) => (
        <div key={group}>
          {!compact && <p className="px-2.5 pb-1.5 text-[11px] font-medium text-white/45">{group}</p>}
          <div className="space-y-0.5">
            {items.map((item) => {
              const Icon = item.icon;
              const isActive = activeModule === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => handleSelectNav(item.key)}
                  title={compact ? item.label : undefined}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors min-h-[38px] ${
                    isActive
                      ? 'bg-[#C59A3D] text-[#091529] font-semibold'
                      : 'text-white/80 hover:bg-white/10 hover:text-white'
                  } ${compact ? 'justify-center' : ''}`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {!compact && <span className="truncate whitespace-nowrap">{item.label}</span>}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen flex bg-[#F4F6F9]">
      {/* Desktop Sidebar */}
      <aside
        className={`no-print hidden lg:flex flex-col bg-[#0F2240] text-white shrink-0 transition-[width] duration-200 border-r border-white/10 ${
          sidebarOpen ? 'w-[256px]' : 'w-[72px]'
        }`}
      >
        <div className="flex items-center justify-between gap-2 px-4 py-4 border-b border-white/10">
          {sidebarOpen && (
            <button
              type="button"
              onClick={() => onNavigate('dashboard')}
              className="flex items-center gap-2.5 min-w-0 text-left"
            >
              <img
                src={logoSrc}
                alt={`Logo ${brandFull}`}
                referrerPolicy="no-referrer"
                className="h-8 w-8 rounded-lg object-cover shrink-0 border border-[#C59A3D]/40"
              />
              <span className="font-display text-sm font-bold tracking-tight text-white truncate whitespace-nowrap">
                {brandShort}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            className="rounded-lg p-1.5 text-white/70 hover:bg-white/10 hover:text-white transition-colors shrink-0"
            title={sidebarOpen ? 'Ciutkan sidebar' : 'Buka sidebar'}
            aria-label={sidebarOpen ? 'Ciutkan sidebar' : 'Buka sidebar'}
          >
            {sidebarOpen ? <ChevronLeft className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          </button>
        </div>

        {sidebarOpen && (
          <div className="px-3 pt-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-white/45" />
              <input
                type="text"
                value={menuSearch}
                onChange={(e) => setMenuSearch(e.target.value)}
                placeholder="Cari menu..."
                className="w-full rounded-lg bg-white/10 py-1.5 pl-8 pr-2.5 text-xs text-white placeholder:text-white/45 focus:bg-white/15 focus:outline-none"
              />
            </div>
          </div>
        )}

        {renderNavList(!sidebarOpen)}

        <div className="border-t border-white/10 p-3">
          {sidebarOpen && (
            <div className="mb-2 px-2">
              <p className="text-xs font-medium text-white truncate">{user.fullName}</p>
              <p className="text-[11px] text-[#D8B565] truncate">{ROLE_LABELS[user.role] || user.role}</p>
            </div>
          )}
          <button
            type="button"
            onClick={onLogout}
            className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-white/75 hover:bg-white/10 hover:text-white transition-colors ${
              sidebarOpen ? '' : 'justify-center'
            }`}
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {sidebarOpen && <span>Keluar</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-[#091529]/60 backdrop-blur-[2px]" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative z-10 flex w-[280px] max-w-[85vw] flex-col bg-[#0F2240] text-white h-full shadow-2xl">
            <div className="flex items-center justify-between px-4 py-4 border-b border-white/10">
              <div className="flex items-center gap-2.5">
                <img
                  src={logoSrc}
                  alt={`Logo ${brandFull}`}
                  referrerPolicy="no-referrer"
                  className="h-8 w-8 rounded-lg object-cover border border-[#C59A3D]/40"
                />
                <span className="font-display text-sm font-bold whitespace-nowrap">{brandShort}</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg p-2 text-white/70 hover:bg-white/10"
                aria-label="Tutup menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="px-3 pt-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-white/45" />
                <input
                  type="text"
                  value={menuSearch}
                  onChange={(e) => setMenuSearch(e.target.value)}
                  placeholder="Cari menu..."
                  className="w-full rounded-lg bg-white/10 py-2 pl-8 pr-2.5 text-xs text-white placeholder:text-white/45 focus:outline-none"
                />
              </div>
            </div>
            {renderNavList(false)}
            <div className="border-t border-white/10 p-3">
              <p className="px-2 text-xs font-medium text-white truncate">{user.fullName}</p>
              <p className="px-2 pb-2 text-[11px] text-[#D8B565] truncate">{ROLE_LABELS[user.role] || user.role}</p>
              <button
                type="button"
                onClick={onLogout}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2.5 text-xs font-medium text-white/80 hover:bg-white/10"
              >
                <LogOut className="h-4 w-4" />
                <span>Keluar</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col min-w-0">
        {/* Top Bar (Single crisp row, height <= 56px mobile) */}
        <header className="no-print sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 sm:px-6 h-14 backdrop-blur-sm">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden rounded-lg p-2 text-[#0F2240] hover:bg-slate-100 min-h-[40px] min-w-[40px] flex items-center justify-center"
              aria-label="Buka menu navigasi"
            >
              <Menu className="h-5 w-5" />
            </button>
            {canGoBack && (
              <button
                type="button"
                onClick={onBack}
                className="hidden sm:inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-[#0F2240] whitespace-nowrap shrink-0"
                title="Kembali ke halaman sebelumnya"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span>Kembali</span>
              </button>
            )}
            <div className="flex items-center gap-1.5 text-xs text-slate-500 min-w-0 truncate">
              <span className="hidden md:inline whitespace-nowrap">{activeEntry.group}</span>
              <span className="hidden md:inline" aria-hidden="true">/</span>
              <span className="font-semibold text-[#0F2240] truncate">{activeEntry.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Global Search */}
            <div className="relative hidden md:block w-56 lg:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={globalQuery}
                onChange={(e) => setGlobalQuery(e.target.value)}
                onFocus={() => globalQuery.length >= 2 && setSearchOpen(true)}
                onBlur={() => window.setTimeout(() => setSearchOpen(false), 180)}
                placeholder="Cari global..."
                className="w-full rounded-lg border border-slate-200 bg-[#F4F6F9] py-1.5 pl-8 pr-3 text-xs text-[#0F2240] placeholder:text-slate-400 focus:border-[#0F2240] focus:bg-white focus:outline-none"
              />
              {searchOpen && searchResults.length > 0 && (
                <div className="absolute right-0 mt-1.5 w-80 rounded-xl border border-slate-200 bg-white shadow-xl py-1.5 z-50 max-h-80 overflow-y-auto">
                  {searchResults.map((res) => (
                    <button
                      key={`${res.type}-${res.id}`}
                      type="button"
                      onClick={() => {
                        onNavigate(res.module);
                        setGlobalQuery('');
                        setSearchOpen(false);
                      }}
                      className="flex w-full flex-col items-start px-3.5 py-2 text-left hover:bg-slate-50 transition-colors"
                    >
                      <span className="text-[11px] font-medium text-[#9E771E]">{res.type}</span>
                      <span className="text-xs font-semibold text-[#0F2240] truncate w-full">{res.title}</span>
                      <span className="text-[11px] text-slate-500 truncate w-full">{res.subtitle}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="hidden sm:block">
              <PWAInstallButton variant="compact" />
            </div>

            {/* Notification Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() => { setNotifOpen((v) => !v); void fetchNotifications(); }}
                className="relative rounded-lg p-2 text-[#0F2240] hover:bg-slate-100 transition-colors min-h-[40px] min-w-[40px] flex items-center justify-center"
                aria-label="Pusat notifikasi"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute right-1.5 top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#C59A3D] px-1 text-[10px] font-bold text-[#091529] tabular-nums">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-xl border border-slate-200 bg-white shadow-xl z-50 overflow-hidden">
                  <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
                    <span className="text-xs font-semibold text-[#0F2240]">Notifikasi ({unreadCount} belum dibaca)</span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={() => void handleMarkAllRead()}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#9E771E] hover:underline"
                      >
                        <CheckCheck className="h-3 w-3" />
                        <span>Tandai semua</span>
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <p className="p-6 text-center text-xs text-slate-500">Belum ada notifikasi saat ini.</p>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => void handleMarkOneRead(n.id, n.linkModule)}
                          className={`block w-full px-4 py-3 text-left transition-colors hover:bg-slate-50 ${
                            n.read ? 'bg-white' : 'bg-[#F7EFE0]/45'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className={`text-xs ${n.read ? 'font-medium text-slate-700' : 'font-semibold text-[#0F2240]'}`}>
                              {n.title}
                            </span>
                            <span className="text-[10px] text-slate-400 shrink-0 tabular-nums">{formatDateID(n.createdAt)}</span>
                          </div>
                          <p className="mt-1 text-[11px] text-slate-500 leading-relaxed">{n.message}</p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Scrollable Workspace Body */}
        <main className={`flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 ${isParticipant ? 'pb-24 lg:pb-8' : 'pb-10'}`}>
          {children}
        </main>

        {/* Footer */}
        <footer className="no-print border-t border-slate-200 bg-white px-6 py-4 text-xs text-slate-500 hidden lg:flex items-center justify-between">
          <span>{footerText}</span>
          <button
            type="button"
            onClick={() => onNavigate('help_faq')}
            className="inline-flex items-center gap-1.5 text-[#0F2240] hover:underline"
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span>Pusat Bantuan</span>
          </button>
        </footer>
      </div>

      {/* Participant Mobile Bottom Tab Bar (Thumb Zone, compact height <= 60px) */}
      {isParticipant && (
        <nav className="no-print fixed bottom-0 left-0 right-0 z-40 grid grid-cols-5 items-center border-t border-slate-200 bg-white/95 backdrop-blur-md lg:hidden pb-safe h-[60px]">
          {mobileBottomTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeModule === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => handleSelectNav(tab.key)}
                className={`flex flex-col items-center justify-center gap-0.5 py-1.5 text-[10px] font-medium transition-colors min-h-[44px] ${
                  active ? 'text-[#0F2240]' : 'text-slate-400'
                }`}
              >
                <Icon className={`h-5 w-5 ${active ? 'text-[#C59A3D]' : ''}`} />
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </nav>
      )}
    </div>
  );
};
