import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { FirestoreErrorInfo, getQuotaUpgradeUrl, isQuotaExceededMessage } from '../lib/firebase';

interface State {
  hasError: boolean;
  message: string;
  isQuota: boolean;
  operation?: string;
  path?: string | null;
}

export class FirebaseErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '', isQuota: false };
  }

  static getDerivedStateFromError(error: Error): State {
    let parsed: FirestoreErrorInfo | null = null;
    try {
      const candidate = JSON.parse(error.message);
      if (candidate && typeof candidate === 'object' && 'operationType' in candidate) {
        parsed = candidate as FirestoreErrorInfo;
      }
    } catch {
      parsed = null;
    }

    const rawMsg = parsed?.error || error.message || 'Terjadi kesalahan saat mengakses database Firestore.';
    return {
      hasError: true,
      message: rawMsg,
      isQuota: isQuotaExceededMessage(rawMsg),
      operation: parsed?.operationType,
      path: parsed?.path,
    };
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen bg-[#F4F6F9] flex items-center justify-center p-6">
        <div className="max-w-lg w-full rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-4">
          <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 border border-amber-200 text-amber-700">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-display text-xl font-bold text-[#0F2240]">
              {this.state.isQuota
                ? 'Kuota Harian Firestore Tercapai'
                : this.state.operation
                  ? 'Akses Database Dibatasi'
                  : 'Terjadi Kendala Saat Menampilkan Halaman'}
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
              {this.state.isQuota
                ? 'Kuota gratis harian Firestore Spark telah habis dan akan direset otomatis besok tengah malam waktu Pasifik. Anda dapat memantau detail kuota di konsol Firebase.'
                : this.state.operation
                  ? 'Permintaan ke Firestore tidak dapat diselesaikan karena izin akses atau kondisi jaringan.'
                  : 'Aplikasi mengalami kendala teknis saat menampilkan data. Silakan muat ulang halaman.'}
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs text-slate-600 break-words">
            {this.state.operation && (
              <p className="font-mono text-[11px] text-slate-500 mb-1">
                {this.state.operation} {this.state.path ? `· ${this.state.path}` : ''}
              </p>
            )}
            <p>{this.state.message}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white hover:bg-[#173056]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Muat Ulang Halaman</span>
            </button>
            {this.state.isQuota && (
              <a
                href={getQuotaUpgradeUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-semibold text-[#9E771E] hover:underline"
              >
                Buka Konsol Kuota Firebase →
              </a>
            )}
          </div>
        </div>
      </div>
    );
  }
}
