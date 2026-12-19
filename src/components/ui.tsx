import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Info,
  RefreshCw,
  Search,
  X,
  XCircle,
} from 'lucide-react';
import { exportRowsToCsv } from '../services/api';

// ---------------------------------------------------------------------------
// Toast Context
// ---------------------------------------------------------------------------
type ToastKind = 'success' | 'error' | 'info' | 'warning';
interface ToastItem {
  id: number;
  message: string;
  kind: ToastKind;
}

const ToastContext = createContext<{
  pushToast: (message: string, kind?: ToastKind) => void;
}>({ pushToast: () => {} });

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [items, setItems] = useState<ToastItem[]>([]);
  const pushToast = useCallback((message: string, kind: ToastKind = 'success') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setItems((prev) => [...prev.slice(-3), { id, message, kind }]);
    window.setTimeout(() => {
      setItems((prev) => prev.filter((x) => x.id !== id));
    }, 3800);
  }, []);

  return (
    <ToastContext.Provider value={{ pushToast }}>
      {children}
      <div className="fixed right-4 bottom-20 md:bottom-5 z-[80] flex flex-col gap-2 w-[calc(100vw-2rem)] max-w-sm pointer-events-none">
        {items.map((t) => (
          <div
            key={t.id}
            role="status"
            className="pointer-events-auto flex items-start gap-2.5 rounded-lg bg-[#0F2240] px-4 py-3 text-xs text-white shadow-lg border border-white/10"
          >
            {t.kind === 'success' && <CheckCircle2 className="h-4 w-4 shrink-0 text-[#D8B565] mt-0.5" />}
            {t.kind === 'error' && <XCircle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />}
            {t.kind === 'warning' && <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300 mt-0.5" />}
            {t.kind === 'info' && <Info className="h-4 w-4 shrink-0 text-sky-300 mt-0.5" />}
            <span className="leading-relaxed flex-1">{t.message}</span>
            <button
              type="button"
              onClick={() => setItems((prev) => prev.filter((x) => x.id !== t.id))}
              className="text-white/60 hover:text-white"
              aria-label="Tutup notifikasi"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
};

export function useToast() {
  return useContext(ToastContext);
}

// ---------------------------------------------------------------------------
// Modal & Confirm Modal
// ---------------------------------------------------------------------------
export const Modal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  children: React.ReactNode;
}> = ({ open, onClose, title, subtitle, size = 'md', children }) => {
  if (!open) return null;
  const maxW =
    size === 'sm' ? 'max-w-md' : size === 'lg' ? 'max-w-3xl' : size === 'xl' ? 'max-w-5xl' : 'max-w-xl';
  return (
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-[#091529]/55 p-0 sm:p-4 backdrop-blur-[2px]">
      <div className={`w-full ${maxW} max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-xl bg-white border border-slate-200 shadow-2xl`}>
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-slate-200 bg-white px-5 py-4">
          <div>
            <h3 className="text-base font-semibold text-[#0F2240]">{title}</h3>
            {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-[#0F2240] transition-colors"
            aria-label="Tutup dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
};

export const ConfirmModal: React.FC<{
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}> = ({ open, title, description, confirmLabel = 'Ya, Lanjutkan', danger = false, busy = false, onCancel, onConfirm }) => {
  return (
    <Modal open={open} onClose={onCancel} title={title} size="sm">
      <p className="text-sm text-slate-600 leading-relaxed">{description}</p>
      <div className="mt-6 flex items-center justify-end gap-2.5">
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
        >
          Batal
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={busy}
          className={`rounded-lg px-4 py-2 text-xs font-medium text-white transition-colors disabled:opacity-60 ${
            danger ? 'bg-rose-700 hover:bg-rose-800' : 'bg-[#0F2240] hover:bg-[#173056]'
          }`}
        >
          {busy ? 'Memproses...' : confirmLabel}
        </button>
      </div>
    </Modal>
  );
};

// ---------------------------------------------------------------------------
// States: Skeleton, Empty, Error, SectionHeader
// ---------------------------------------------------------------------------
export const SkeletonBlock: React.FC<{ className?: string }> = ({ className = 'h-24 w-full' }) => (
  <div className={`animate-pulse rounded-lg bg-slate-200/75 ${className}`} />
);

export const ModuleSkeleton: React.FC = () => (
  <div className="space-y-5">
    <div className="flex items-center justify-between">
      <SkeletonBlock className="h-8 w-56" />
      <SkeletonBlock className="h-9 w-28" />
    </div>
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      <SkeletonBlock className="h-24" />
      <SkeletonBlock className="h-24" />
      <SkeletonBlock className="h-24" />
      <SkeletonBlock className="h-24" />
    </div>
    <SkeletonBlock className="h-72" />
  </div>
);

export const EmptyState: React.FC<{
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ title, description, actionLabel, onAction }) => (
  <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center">
    <h4 className="text-sm font-semibold text-[#0F2240]">{title}</h4>
    <p className="mx-auto mt-1.5 max-w-md text-xs text-slate-500 leading-relaxed">{description}</p>
    {actionLabel && onAction && (
      <button
        type="button"
        onClick={onAction}
        className="mt-5 inline-flex items-center justify-center rounded-lg bg-[#0F2240] px-4 py-2.5 text-xs font-medium text-white hover:bg-[#173056] transition-colors"
      >
        {actionLabel}
      </button>
    )}
  </div>
);

export const ErrorState: React.FC<{ message: string; onRetry?: () => void }> = ({ message, onRetry }) => (
  <div className="rounded-xl border border-rose-200 bg-rose-50/70 px-5 py-6 text-center">
    <p className="text-sm font-semibold text-rose-900">Terjadi Kendala Memuat Data</p>
    <p className="mx-auto mt-1 max-w-md text-xs text-rose-800 leading-relaxed">{message}</p>
    {onRetry && (
      <button
        type="button"
        onClick={onRetry}
        className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-rose-800 px-4 py-2 text-xs font-medium text-white hover:bg-rose-900 transition-colors"
      >
        <RefreshCw className="h-3.5 w-3.5" />
        <span>Coba Lagi</span>
      </button>
    )}
  </div>
);

export const SectionHeader: React.FC<{
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}> = ({ title, subtitle, actions }) => (
  <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-slate-200 pb-4">
    <div>
      <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0F2240]">{title}</h1>
      {subtitle && <p className="mt-1 text-xs sm:text-sm text-slate-600">{subtitle}</p>}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
  </div>
);

export const KpiCard: React.FC<{
  label: string;
  value: string | number;
  icon?: React.FC<{ className?: string }>;
  subtext?: string;
  accent?: 'navy' | 'gold' | 'emerald';
}> = ({ label, value, icon: Icon, subtext, accent = 'navy' }) => {
  const accentText =
    accent === 'gold' ? 'text-[#9E771E]' : accent === 'emerald' ? 'text-emerald-700' : 'text-[#0F2240]';
  const iconColor =
    accent === 'gold' ? 'text-[#C59A3D]' : accent === 'emerald' ? 'text-emerald-600' : 'text-[#0F2240]';
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col justify-between gap-2">
      <div className="flex items-start justify-between gap-2">
        <span className="text-[11px] font-medium text-slate-600 leading-snug">{label}</span>
        {Icon && <Icon className={`h-4 w-4 shrink-0 ${iconColor}`} />}
      </div>
      <div>
        <p className={`text-2xl font-bold tabular-nums tracking-tight ${accentText}`}>{value}</p>
        {subtext && <p className="mt-0.5 text-[10px] text-slate-500">{subtext}</p>}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Reusable Professional DataTable (Debounce Search, Sort, Filter, Pagination, Mobile Cards, Export)
// ---------------------------------------------------------------------------
export interface TableColumn<T> {
  key: keyof T | string;
  label: string;
  sortable?: boolean;
  align?: 'left' | 'right';
  render?: (row: T) => React.ReactNode;
  exportValue?: (row: T) => string | number;
}

export function DataTable<T extends { id: string }>({
  data,
  columns,
  loading = false,
  searchPlaceholder = 'Cari data...',
  emptyTitle = 'Belum ada data',
  emptyDescription = 'Tambahkan data baru untuk mulai mengelola modul ini.',
  exportFilename,
  onRefresh,
  filterOptions,
  filterKey,
  actions,
}: {
  data: T[];
  columns: TableColumn<T>[];
  loading?: boolean;
  searchPlaceholder?: string;
  emptyTitle?: string;
  emptyDescription?: string;
  exportFilename?: string;
  onRefresh?: () => void;
  filterOptions?: string[];
  filterKey?: keyof T;
  actions?: (row: T) => React.ReactNode;
}) {
  const [rawSearch, setRawSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [filterVal, setFilterVal] = useState('all');
  const [sortKey, setSortKey] = useState<string>('');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(8);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedSearch(rawSearch.trim().toLowerCase());
      setPage(1);
    }, 220);
    return () => window.clearTimeout(t);
  }, [rawSearch]);

  const filtered = useMemo(() => {
    let rows = [...data];
    if (filterKey && filterVal !== 'all') {
      rows = rows.filter((r) => String(r[filterKey]) === filterVal);
    }
    if (debouncedSearch) {
      rows = rows.filter((r) =>
        Object.values(r as Record<string, any>).some((v) =>
          String(v ?? '').toLowerCase().includes(debouncedSearch),
        ),
      );
    }
    if (sortKey) {
      rows.sort((a: any, b: any) => {
        const av = String(a[sortKey] ?? '');
        const bv = String(b[sortKey] ?? '');
        const numA = Number(av);
        const numB = Number(bv);
        const cmp = !Number.isNaN(numA) && !Number.isNaN(numB) && av !== '' && bv !== '' ? numA - numB : av.localeCompare(bv);
        return sortDir === 'asc' ? cmp : -cmp;
      });
    }
    return rows;
  }, [data, filterKey, filterVal, debouncedSearch, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const toggleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const handleExport = () => {
    if (!exportFilename) return;
    const headers = columns.map((c) => c.label);
    const mapped = filtered.map((row: any) => {
      const obj: Record<string, any> = {};
      columns.forEach((c) => {
        obj[c.label] = c.exportValue ? c.exportValue(row) : row[c.key];
      });
      return obj;
    });
    exportRowsToCsv(exportFilename, headers, mapped);
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={rawSearch}
              onChange={(e) => setRawSearch(e.target.value)}
              placeholder={searchPlaceholder}
              className="w-full rounded-lg border border-slate-200 bg-[#F8FAFC] py-2 pl-9 pr-3 text-xs text-[#0F2240] placeholder:text-slate-400 focus:border-[#0F2240] focus:bg-white focus:outline-none"
            />
          </div>
          {filterOptions && filterKey && (
            <select
              value={filterVal}
              onChange={(e) => { setFilterVal(e.target.value); setPage(1); }}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-[#0F2240] focus:border-[#0F2240] focus:outline-none"
            >
              <option value="all">Semua Status</option>
              {filterOptions.map((opt) => (
                <option key={opt} value={opt}>{opt}</option>
              ))}
            </select>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
              title="Muat ulang data"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Muat Ulang</span>
            </button>
          )}
          {exportFilename && filtered.length > 0 && (
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-[#0F2240] hover:bg-slate-50 transition-colors"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Ekspor CSV</span>
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      {loading ? (
        <div className="space-y-3 p-4">
          <SkeletonBlock className="h-10" />
          <SkeletonBlock className="h-10" />
          <SkeletonBlock className="h-10" />
          <SkeletonBlock className="h-10" />
        </div>
      ) : pageItems.length === 0 ? (
        <div className="p-8 text-center">
          <p className="text-sm font-semibold text-[#0F2240]">{emptyTitle}</p>
          <p className="mt-1 text-xs text-slate-500">{emptyDescription}</p>
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-[#F8FAFC] text-slate-500">
                  {columns.map((col) => (
                    <th
                      key={String(col.key)}
                      className={`px-4 py-3 font-medium whitespace-nowrap ${col.align === 'right' ? 'text-right' : 'text-left'}`}
                    >
                      {col.sortable ? (
                        <button
                          type="button"
                          onClick={() => toggleSort(String(col.key))}
                          className="inline-flex items-center gap-1 hover:text-[#0F2240]"
                        >
                          <span>{col.label}</span>
                          {sortKey === String(col.key) &&
                            (sortDir === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
                        </button>
                      ) : (
                        col.label
                      )}
                    </th>
                  ))}
                  {actions && <th className="px-4 py-3 text-right font-medium">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pageItems.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/80 transition-colors">
                    {columns.map((col) => (
                      <td
                        key={String(col.key)}
                        className={`px-4 py-3 text-slate-700 ${col.align === 'right' ? 'text-right tabular-nums' : 'text-left'}`}
                      >
                        {col.render ? col.render(row) : String((row as any)[col.key] ?? '-')}
                      </td>
                    ))}
                    {actions && <td className="px-4 py-3 text-right whitespace-nowrap">{actions(row)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Responsive Cards (no excessive horizontal scroll) */}
          <div className="divide-y divide-slate-100 md:hidden">
            {pageItems.map((row) => (
              <div key={row.id} className="p-4 space-y-2">
                {columns.slice(0, 4).map((col, idx) => (
                  <div key={String(col.key)} className={idx === 0 ? 'font-semibold text-sm text-[#0F2240]' : 'flex items-start justify-between gap-3 text-xs'}>
                    {idx > 0 && <span className="text-slate-500 shrink-0">{col.label}</span>}
                    <span className={idx > 0 ? 'text-slate-800 text-right' : ''}>
                      {col.render ? col.render(row) : String((row as any)[col.key] ?? '-')}
                    </span>
                  </div>
                ))}
                {actions && <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">{actions(row)}</div>}
              </div>
            ))}
          </div>
        </>
      )}

      {/* Footer Pagination */}
      <div className="flex flex-col gap-3 border-t border-slate-200 bg-[#F8FAFC] px-4 py-3 text-xs text-slate-600 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3 tabular-nums">
          <span>
            Menampilkan {filtered.length === 0 ? 0 : (safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, filtered.length)} dari {filtered.length} data
          </span>
          <select
            value={pageSize}
            onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}
            className="rounded border border-slate-200 bg-white px-2 py-1 text-xs"
            aria-label="Jumlah baris"
          >
            <option value={5}>5 / hal</option>
            <option value={8}>8 / hal</option>
            <option value={15}>15 / hal</option>
            <option value={30}>30 / hal</option>
          </select>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="rounded-lg border border-slate-200 bg-white p-1.5 hover:bg-slate-50 disabled:opacity-40"
            aria-label="Halaman sebelumnya"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <span className="px-2 tabular-nums font-medium text-[#0F2240]">
            {safePage} / {totalPages}
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="rounded-lg border border-slate-200 bg-white p-1.5 hover:bg-slate-50 disabled:opacity-40"
            aria-label="Halaman berikutnya"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
