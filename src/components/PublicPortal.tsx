import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Lock,
  QrCode,
  Search,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { FaqItem, JobVacancy, ModuleKey, PermissionAction, SafeUser, SiteSettings, TrainingProgram } from '../types/gcc';
import { signInWithGoogle } from '../lib/firebase';
import { syncFirebaseUserSession } from '../services/firestoreAdapter';
import { apiRequest, formatDateID } from '../services/api';
import { DEFAULT_SITE_SETTINGS, getEffectiveLogoUrl, resolveSiteSettings } from '../utils/siteSettings';
import { PWAInstallButton } from './PWAInstallButton';

interface PublicOverview {
  stats: { participants: number; companies: number; openJobs: number; certificates: number };
  jobs: JobVacancy[];
  trainings: TrainingProgram[];
  faqs: FaqItem[];
  siteSettings?: SiteSettings;
}

export const PublicPortal: React.FC<{
  initialVerifyCode?: string;
  siteSettings?: SiteSettings;
  onSiteSettingsChange?: (settings: SiteSettings) => void;
  onAuthenticated: (user: SafeUser, permissions: Partial<Record<ModuleKey, PermissionAction[]>>) => void;
}> = ({ initialVerifyCode = '', siteSettings, onSiteSettingsChange, onAuthenticated }) => {
  const [overview, setOverview] = useState<PublicOverview | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [openFaqId, setOpenFaqId] = useState<string | null>(null);

  // Public Certificate Verifier
  const [certQuery, setCertQuery] = useState(initialVerifyCode);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyResult, setVerifyResult] = useState<any | null>(null);
  const [verifyError, setVerifyError] = useState('');

  // Auth state
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const ov = await apiRequest<PublicOverview>('/api/public/overview');
        setOverview(ov);
        if (ov?.siteSettings && onSiteSettingsChange) {
          onSiteSettingsChange(resolveSiteSettings(ov.siteSettings));
        }
      } catch {
        // leave empty graceful state
      }
    })();
  }, []);

  useEffect(() => {
    if (initialVerifyCode) {
      setCertQuery(initialVerifyCode);
      void runVerify(initialVerifyCode);
      document.getElementById('verifikasi')?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [initialVerifyCode]);

  const runVerify = async (codeOverride?: string) => {
    const code = (codeOverride ?? certQuery).trim();
    if (!code) {
      setVerifyError('Masukkan nomor sertifikat terlebih dahulu.');
      return;
    }
    setVerifyBusy(true);
    setVerifyError('');
    setVerifyResult(null);
    try {
      const data = await apiRequest(`/api/public/verify/${encodeURIComponent(code)}`);
      setVerifyResult(data);
    } catch (err: any) {
      setVerifyError(err.message || 'Sertifikat tidak ditemukan.');
    } finally {
      setVerifyBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthError('');
    setAuthBusy(true);
    try {
      const cred = await signInWithGoogle();
      const session = await syncFirebaseUserSession(cred.user);
      setAuthModalOpen(false);
      onAuthenticated(session.user, session.permissions);
    } catch (err: any) {
      const code = String(err?.code || '');
      if (code === 'auth/popup-closed-by-user') {
        setAuthError('Jendela login Google ditutup sebelum selesai.');
      } else if (code === 'auth/popup-blocked') {
        setAuthError('Pop-up login diblokir oleh browser. Izinkan pop-up untuk situs ini lalu coba lagi.');
      } else {
        setAuthError(err?.message || 'Gagal masuk dengan akun Google.');
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const brand = resolveSiteSettings(overview?.siteSettings || siteSettings || DEFAULT_SITE_SETTINGS);
  const logoSrc = getEffectiveLogoUrl(brand);

  return (
    <div className="min-h-screen bg-[#F4F6F9] text-[#0F2240]">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-8 border-b border-slate-200 bg-white/95 px-6 lg:px-10 h-16 backdrop-blur-sm">
        <a href="#top" className="inline-flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-[#0F2240] whitespace-nowrap shrink-0">
          <img
            src={logoSrc}
            alt={`Logo ${brand.brandName}`}
            referrerPolicy="no-referrer"
            className="h-8 w-8 rounded-lg object-cover shrink-0 border border-[#C59A3D]/40 bg-[#0F2240]"
          />
          <span>{brand.brandShortName}</span>
        </a>
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
          <a href="#lowongan" className="hover:text-[#0F2240] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0">Lowongan</a>
          <a href="#pelatihan" className="hover:text-[#0F2240] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0">Pelatihan</a>
          <a href="#verifikasi" className="hover:text-[#0F2240] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0">Verifikasi</a>
          <a href="#bantuan" className="hover:text-[#0F2240] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0">Bantuan</a>
        </nav>
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => { setAuthError(''); setAuthModalOpen(true); }}
            className="rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white hover:bg-[#173056] transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
          >
            Masuk Portal
          </button>
        </div>
      </header>

      {/* Hero Split */}
      <section id="top" className="mx-auto max-w-[1280px] px-6 lg:px-10 pt-10 pb-10 lg:pt-14 lg:pb-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-xs font-semibold text-[#9E771E]">{brand.heroEyebrow}</p>
            <h1 className="mt-3 font-display text-[clamp(2rem,3.6vw,3.15rem)] font-bold leading-[1.12] tracking-tight text-[#0F2240] [text-wrap:balance]">
              {brand.heroTitle}
            </h1>
            <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-slate-600 whitespace-pre-line">
              {brand.heroDescription}
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => { setAuthError(''); setAuthModalOpen(true); }}
                className="inline-flex items-center gap-2 rounded-lg bg-[#0F2240] px-5 py-3 text-sm font-semibold text-white hover:bg-[#173056] transition-colors min-h-[44px]"
              >
                <span>Mulai Sekarang</span>
                <ArrowRight className="h-4 w-4 text-[#D8B565]" />
              </button>
              <PWAInstallButton variant="compact" />
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-64 sm:h-80 lg:h-full min-h-[300px] overflow-hidden rounded-xl border border-slate-200 bg-[#0F2240]">
              <img
                src="/src/assets/images/gcc_hero_campus_1797645496590.jpg"
                alt={`Ruang kolaborasi ${brand.brandName}`}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#091529]/75 via-[#091529]/15 to-transparent" />
              <div className="absolute bottom-4 left-5 right-5 text-white">
                <p className="text-xs font-medium text-[#D8B565]">{brand.heroImageCaptionTitle}</p>
                <p className="mt-0.5 text-sm font-semibold">{brand.heroImageCaption}</p>
              </div>
            </div>
          </div>
        </div>

        {/* Full-Width 4-Column KPI Strip Below Hero Split */}
        <div className="mt-8 grid grid-cols-2 lg:grid-cols-4 gap-4 border-t border-b border-slate-200 py-6">
          <div>
            <p className="text-xs text-slate-500">Peserta & Alumni Terdata</p>
            <p className="mt-1 font-display text-2xl sm:text-3xl font-bold text-[#0F2240] tabular-nums">
              {overview?.stats.participants ?? 0}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Perusahaan Mitra Terverifikasi</p>
            <p className="mt-1 font-display text-2xl sm:text-3xl font-bold text-[#0F2240] tabular-nums">
              {overview?.stats.companies ?? 0}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Lowongan Kerja Aktif</p>
            <p className="mt-1 font-display text-2xl sm:text-3xl font-bold text-[#0F2240] tabular-nums">
              {overview?.stats.openJobs ?? 0}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Sertifikat Digital Sah</p>
            <p className="mt-1 font-display text-2xl sm:text-3xl font-bold text-[#0F2240] tabular-nums">
              {overview?.stats.certificates ?? 0}
            </p>
          </div>
        </div>
      </section>

      {/* Lowongan & Pelatihan Preview */}
      <section id="lowongan" className="mx-auto max-w-[1280px] px-6 lg:px-10 py-10">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#0F2240]">Lowongan Kerja Terbuka</h2>
            <p className="mt-1 text-sm text-slate-600">Daftar posisi terbaru dari perusahaan mitra terverifikasi BKK.</p>
          </div>
          <button
            type="button"
            onClick={() => { setAuthError(''); setAuthModalOpen(true); }}
            className="text-xs font-semibold text-[#9E771E] hover:underline whitespace-nowrap shrink-0"
          >
            Masuk untuk melamar →
          </button>
        </div>

        <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {(overview?.jobs || []).length === 0 ? (
            <div className="md:col-span-2 lg:col-span-3 rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              Belum ada lowongan publik yang dibuka. Administrator atau perusahaan mitra dapat mempublikasikan lowongan setelah masuk portal.
            </div>
          ) : (
            (overview?.jobs || []).map((job) => (
              <div key={job.id} className="rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col justify-between hover:border-[#0F2240]/30 transition-colors">
                {job.imageDataUrl && (
                  <img
                    src={job.imageDataUrl}
                    alt={`Poster lowongan ${job.title}`}
                    className="h-36 w-full object-cover border-b border-slate-100"
                  />
                )}
                <div className="p-5 flex-1 flex flex-col justify-between">
                  <div>
                    <p className="text-xs text-slate-500">
                      {job.category} · {job.employmentType}
                    </p>
                    <h3 className="mt-1.5 text-base font-semibold text-[#0F2240]">{job.title}</h3>
                    <p className="mt-1 text-xs font-medium text-[#9E771E]">{job.companyName}</p>
                    <p className="mt-2.5 text-xs text-slate-600 line-clamp-2 leading-relaxed">{job.description}</p>
                  </div>
                  <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                    <span className="truncate">{job.location}</span>
                    <span className="tabular-nums shrink-0 ml-2">Batas {formatDateID(job.deadline)}</span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Pelatihan & Mentoring Editorial Split */}
      <section id="pelatihan" className="bg-white border-t border-b border-slate-200 py-12">
        <div className="mx-auto max-w-[1280px] px-6 lg:px-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-5">
            <div className="h-64 lg:h-full min-h-[260px] overflow-hidden rounded-xl border border-slate-200">
              <img
                src="/src/assets/images/gcc_mentoring_scene_1797645494977.jpg"
                alt="Sesi konsultasi karier dan simulasi wawancara alumni"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            </div>
          </div>
          <div className="lg:col-span-7 flex flex-col justify-center">
            <p className="text-xs font-semibold text-[#9E771E]">Peningkatan Kompetensi & Konsultasi</p>
            <h2 className="mt-2 font-display text-2xl font-bold text-[#0F2240]">Program Pelatihan & Kesiapan Kerja</h2>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              Peserta mendapatkan rekomendasi pelatihan berdasarkan kesenjangan kompetensi industri, konsultasi karier terjadwal, serta simulasi wawancara kerja interaktif.
            </p>
            <div className="mt-5 divide-y divide-slate-200 border-t border-b border-slate-200">
              {(overview?.trainings || []).length === 0 ? (
                <p className="py-4 text-xs text-slate-500">Belum ada jadwal pelatihan aktif saat ini.</p>
              ) : (
                (overview?.trainings || []).slice(0, 3).map((t) => (
                  <div key={t.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {t.imageDataUrl && (
                        <img
                          src={t.imageDataUrl}
                          alt={`Foto pelatihan ${t.title}`}
                          className="h-12 w-16 rounded-lg object-cover border border-slate-200 shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#0F2240] truncate">{t.title}</p>
                        <p className="text-xs text-slate-500">
                          {t.mode} · {t.location} · {formatDateID(t.startDate)}
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-medium text-[#9E771E] tabular-nums shrink-0">
                      {t.enrolledUserIds.length}/{t.quota} peserta
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Public Certificate Verification (Module 10) */}
      <section id="verifikasi" className="mx-auto max-w-[1280px] px-6 lg:px-10 py-12">
        <div className="rounded-xl bg-[#0F2240] text-white p-6 sm:p-10">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#D8B565]">
              <QrCode className="h-4 w-4" />
              <span>Verifikasi Sertifikat Publik</span>
            </div>
            <h2 className="mt-2 font-display text-2xl font-bold">Cek Keaslian Sertifikat Digital GCC</h2>
            <p className="mt-2 text-sm text-white/75 leading-relaxed">
              Masukkan nomor sertifikat (contoh format: GCC-CERT-2026-0001) untuk memvalidasi keaslian dokumen yang diterbitkan BKK SMA Negeri 1 Subah.
            </p>
            <div className="mt-5 flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={certQuery}
                  onChange={(e) => setCertQuery(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && void runVerify()}
                  placeholder="Masukkan nomor sertifikat..."
                  className="w-full rounded-lg bg-white py-2.5 pl-10 pr-4 text-sm text-[#0F2240] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#C59A3D]"
                />
              </div>
              <button
                type="button"
                onClick={() => void runVerify()}
                disabled={verifyBusy}
                className="rounded-lg bg-[#C59A3D] px-5 py-2.5 text-sm font-semibold text-[#091529] hover:bg-[#D8B565] transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 min-h-[44px]"
              >
                {verifyBusy ? 'Memeriksa...' : 'Verifikasi'}
              </button>
            </div>
          </div>

          {verifyError && (
            <div className="mt-5 flex items-center gap-2.5 rounded-lg border border-rose-400/40 bg-rose-950/50 px-4 py-3 text-xs text-rose-100 max-w-2xl">
              <XCircle className="h-4 w-4 shrink-0 text-rose-400" />
              <span>{verifyError}</span>
            </div>
          )}

          {verifyResult && (
            <div className="mt-6 rounded-xl bg-white text-[#0F2240] p-5 max-w-2xl">
              <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-3">
                <div>
                  <p className="text-xs font-mono text-slate-500">{verifyResult.certNumber}</p>
                  <h3 className="mt-0.5 text-base font-bold text-[#0F2240]">{verifyResult.title}</h3>
                </div>
                <span className={`inline-flex items-center gap-1.5 text-xs font-semibold shrink-0 ${verifyResult.valid ? 'text-emerald-700' : 'text-rose-700'}`}>
                  {verifyResult.valid ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
                  <span>{verifyResult.valid ? 'Sah & Valid' : 'Dicabut'}</span>
                </span>
              </div>
              <dl className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div><dt className="text-slate-500">Nama Penerima</dt><dd className="mt-0.5 font-semibold">{verifyResult.holderName}</dd></div>
                <div><dt className="text-slate-500">Penerbit</dt><dd className="mt-0.5 font-semibold">{verifyResult.issuer}</dd></div>
                <div><dt className="text-slate-500">Tanggal Terbit</dt><dd className="mt-0.5 font-semibold tabular-nums">{formatDateID(verifyResult.issueDate)}</dd></div>
                <div><dt className="text-slate-500">Kode Integritas</dt><dd className="mt-0.5 font-mono font-medium">{verifyResult.verificationHash}</dd></div>
              </dl>
            </div>
          )}
        </div>
      </section>

      {/* FAQ Accordion */}
      <section id="bantuan" className="mx-auto max-w-[1280px] px-6 lg:px-10 pb-14">
        <div className="border-b border-slate-200 pb-3">
          <h2 className="font-display text-2xl font-bold text-[#0F2240]">Pertanyaan Umum</h2>
          <p className="mt-1 text-sm text-slate-600">Panduan singkat penggunaan {brand.brandName} bagi peserta dan mitra.</p>
        </div>
        <div className="mt-4 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white overflow-hidden">
          {(overview?.faqs || []).map((faq) => {
            const open = openFaqId === faq.id;
            return (
              <div key={faq.id}>
                <button
                  type="button"
                  onClick={() => setOpenFaqId(open ? null : faq.id)}
                  className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left hover:bg-slate-50 transition-colors"
                >
                  <div>
                    <span className="block text-[11px] font-medium text-[#9E771E]">{faq.category}</span>
                    <span className="text-sm font-semibold text-[#0F2240]">{faq.question}</span>
                  </div>
                  <ChevronDown className={`h-4 w-4 text-slate-500 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
                </button>
                {open && <p className="px-5 pb-4 text-xs sm:text-sm text-slate-600 leading-relaxed">{faq.answer}</p>}
              </div>
            );
          })}
        </div>
      </section>

      {/* Clean Footer */}
      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto max-w-[1280px] px-6 lg:px-10 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <span>© {new Date().getFullYear()} {brand.footerTagline}</span>
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-[#9E771E]" />
            <span>Perlindungan Privasi & Verifikasi Sertifikat Digital</span>
          </span>
        </div>
      </footer>

      {/* Auth Modal (Firebase Google Sign-In) */}
      {authModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#091529]/65 p-0 sm:p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md rounded-t-2xl sm:rounded-xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
            <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={logoSrc}
                  alt={`Logo ${brand.brandName}`}
                  referrerPolicy="no-referrer"
                  className="h-9 w-9 rounded-lg object-cover shrink-0 border border-[#C59A3D]/40 bg-[#0F2240]"
                />
                <div className="min-w-0">
                  <h3 className="font-display text-lg font-bold text-[#0F2240]">
                    Masuk ke Portal GCC
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 truncate">{brand.brandName}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAuthModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-[#0F2240]"
                aria-label="Tutup form masuk"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <p className="text-sm text-slate-600 leading-relaxed">
                Gunakan akun Google terverifikasi Anda untuk masuk atau mendaftar otomatis. Data tersimpan aman pada database cloud <strong>Firebase Firestore</strong>.
              </p>

              {authError && (
                <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                  {authError}
                </p>
              )}

              <button
                type="button"
                disabled={authBusy}
                onClick={() => void handleGoogleSignIn()}
                className="w-full inline-flex items-center justify-center gap-2.5 rounded-lg border border-slate-300 bg-white py-3 px-4 text-sm font-semibold text-[#0F2240] hover:bg-slate-50 transition-colors disabled:opacity-60 min-h-[46px] shadow-xs"
              >
                <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
                  <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
                  <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
                  <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
                </svg>
                <span>{authBusy ? 'Menghubungkan ke Google...' : 'Masuk dengan Google'}</span>
              </button>

              <div className="flex items-start gap-2 rounded-lg bg-[#F4F6F9] px-3.5 py-2.5 text-[11px] text-slate-600 leading-relaxed">
                <Lock className="h-3.5 w-3.5 text-[#9E771E] shrink-0 mt-0.5" />
                <span>
                  Akun baru otomatis terdaftar sebagai <strong>Peserta / Alumni</strong>. Akses Administrator BKK diatur melalui akun resmi yang telah diverifikasi.
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
