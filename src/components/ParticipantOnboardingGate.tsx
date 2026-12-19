import React from 'react';
import { LogOut, ShieldCheck } from 'lucide-react';
import { ParticipantDocuments, SafeUser, SiteSettings } from '../types/gcc';
import { getEffectiveLogoUrl } from '../utils/siteSettings';
import { ParticipantDocumentsSection } from './ParticipantDocumentsSection';

export const ParticipantOnboardingGate: React.FC<{
  user: SafeUser;
  siteSettings?: SiteSettings;
  initialDocuments?: ParticipantDocuments;
  onComplete: (docs: ParticipantDocuments) => void;
  onLogout: () => void;
}> = ({ user, siteSettings, initialDocuments, onComplete, onLogout }) => {
  const logoSrc = getEffectiveLogoUrl(siteSettings);
  const brandName = siteSettings?.brandName || 'Ganesha Career Center';
  return (
    <div className="min-h-screen bg-[#F4F6F9] text-[#0F2240]">
      <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-6 lg:px-10 h-16 backdrop-blur-sm">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src={logoSrc}
            alt={`Logo ${brandName}`}
            referrerPolicy="no-referrer"
            className="h-8 w-8 rounded-lg object-cover shrink-0 border border-[#C59A3D]/40"
          />
          <div className="min-w-0">
            <p className="font-display text-base font-bold tracking-tight text-[#0F2240] truncate">
              {brandName}
            </p>
            <p className="text-[11px] text-slate-500 truncate">Kelengkapan Dokumen Peserta · {user.fullName}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-[#0F2240] hover:bg-slate-50 whitespace-nowrap shrink-0"
        >
          <LogOut className="h-3.5 w-3.5 text-slate-500" />
          <span>Keluar</span>
        </button>
      </header>

      <main className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-8">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 space-y-6">
          <div className="border-b border-slate-100 pb-5">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#9E771E]">
              <ShieldCheck className="h-4 w-4" />
              <span>Verifikasi Berkas Awal Peserta</span>
            </div>
            <h1 className="mt-2 font-display text-2xl font-bold text-[#0F2240]">
              Lengkapi Dokumen Sebelum Masuk ke Aplikasi
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 leading-relaxed max-w-3xl">
              Halo <strong>{user.fullName}</strong>, silakan unggah <strong>Ijazah</strong>, <strong>KTP</strong>, dan{' '}
              <strong>Foto Background Merah</strong> untuk mengaktifkan akses penuh ke pelatihan dan lowongan pekerjaan.
              Sertifikat pelatihan (beserta nama &amp; JP), BPJS Kesehatan, BPJS Ketenagakerjaan, serta NPWP bersifat opsional dan juga dapat diperbarui nanti di menu Profil Karier.
            </p>
          </div>

          <ParticipantDocumentsSection
            initialDocuments={initialDocuments}
            mode="onboarding"
            onSaved={(savedDocs, complete) => {
              if (complete) onComplete(savedDocs);
            }}
          />
        </div>
      </main>
    </div>
  );
};
