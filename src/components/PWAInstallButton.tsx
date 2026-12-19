import React, { useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ variant?: 'light' | 'navy' | 'compact' }> = ({ variant = 'light' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  const baseClass =
    variant === 'navy'
      ? 'bg-white/10 text-white hover:bg-white/20 border border-white/20'
      : variant === 'compact'
        ? 'bg-[#F4F6F9] text-[#0F2240] hover:bg-[#E2E8F0] border border-[#CBD5E1]'
        : 'bg-[#0F2240] text-white hover:bg-[#173056]';

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${baseClass}`}
        title="Pasang Ganesha Career Center sebagai aplikasi"
      >
        <Download className="h-3.5 w-3.5" />
        <span>Pasang Aplikasi</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowIOSGuide(true)}
        className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${baseClass}`}
        title="Panduan pasang aplikasi di HP"
      >
        <Smartphone className="h-3.5 w-3.5" />
        <span>Pasang PWA</span>
      </button>
      {showIOSGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#091529]/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-xl bg-white p-6 shadow-xl border border-slate-200">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-base font-semibold text-[#0F2240]">Pasang GCC di Layar Utama</h3>
                <p className="mt-1 text-xs text-slate-500">Akses cepat seperti aplikasi mobile dengan dukungan offline.</p>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                aria-label="Tutup panduan"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-sm text-slate-700 leading-relaxed">
              {isIOS ? (
                <>
                  <p>1. Ketuk ikon <strong>Bagikan</strong> di bilah Safari.</p>
                  <p>2. Gulir ke bawah lalu pilih <strong>Tambah ke Layar Utama</strong>.</p>
                  <p>3. Ketuk <strong>Tambah</strong> untuk menyimpan pintasan GCC Subah.</p>
                </>
              ) : (
                <>
                  <p>1. Buka menu browser (ikon titik tiga) di Chrome atau Edge.</p>
                  <p>2. Pilih <strong>Instal aplikasi</strong> atau <strong>Tambahkan ke layar utama</strong>.</p>
                  <p>3. Setelah terpasang, GCC berjalan penuh dalam mode aplikasi.</p>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-5 w-full rounded-lg bg-[#0F2240] py-2.5 text-sm font-medium text-white hover:bg-[#173056] transition-colors"
            >
              Mengerti
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;
  return (
    <div className="fixed bottom-20 left-4 z-50 md:bottom-4 inline-flex items-center gap-2 rounded-lg bg-[#9E771E] px-3.5 py-2 text-xs font-medium text-white shadow-lg">
      <WifiOff className="h-3.5 w-3.5" />
      <span>Mode offline aktif — menampilkan data tersimpan sementara.</span>
    </div>
  );
};
