import { dataUrlToBlob, extractFilenameFromContentDisposition } from '../utils/documentArchive';
import { auth } from '../lib/firebase';
import { dispatchFirestoreRequest } from './firestoreAdapter';

// Client HTTP helper with in-memory Bearer token (never persisted in localStorage/sessionStorage)
let memoryToken: string | null = null;
const clientCache = new Map<string, { value: any; expiresAt: number }>();

export function setAuthToken(token: string | null) {
  memoryToken = token;
  if (!token) clientCache.clear();
}

export function getAuthToken(): string | null {
  return memoryToken;
}

export function invalidateClientCache(prefixes: string[]) {
  for (const k of Array.from(clientCache.keys())) {
    if (prefixes.some((p) => k.startsWith(p))) {
      clientCache.delete(k);
    }
  }
}

export async function apiRequest<T = any>(
  url: string,
  options: RequestInit & { useCache?: boolean; cacheTtlMs?: number } = {},
): Promise<T> {
  const { useCache = false, cacheTtlMs = 20_000, headers, ...rest } = options;
  const method = (rest.method || 'GET').toUpperCase();

  if (method === 'GET' && useCache) {
    const hit = clientCache.get(url);
    if (hit && hit.expiresAt > Date.now()) {
      return hit.value as T;
    }
  }

  // Primary path: Firebase Firestore Spark (client SDK + hardened firestore.rules)
  if (url.startsWith('/api/') && !url.startsWith('/api/ai/')) {
    const fsRes = await dispatchFirestoreRequest(url, rest);
    if (fsRes.handled) {
      if (method === 'GET' && useCache) {
        clientCache.set(url, { value: fsRes.data, expiresAt: Date.now() + cacheTtlMs });
      }
      if (method !== 'GET') {
        clientCache.clear();
      }
      return fsRes.data as T;
    }
  }

  const finalHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((headers as Record<string, string>) || {}),
  };
  let bearer = memoryToken;
  if (!bearer && auth.currentUser) {
    try {
      bearer = await auth.currentUser.getIdToken();
    } catch {
      bearer = null;
    }
  }
  if (bearer) {
    finalHeaders.Authorization = `Bearer ${bearer}`;
  }

  const res = await fetch(url, {
    ...rest,
    headers: finalHeaders,
  });

  if (res.headers.get('content-type')?.includes('text/csv')) {
    if (!res.ok) throw new Error('Gagal mengunduh berkas CSV.');
    return (await res.text()) as unknown as T;
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || data?.message || `Permintaan gagal (${res.status})`);
  }

  if (method === 'GET' && useCache) {
    clientCache.set(url, { value: data, expiresAt: Date.now() + cacheTtlMs });
  }
  if (method !== 'GET') {
    clientCache.clear();
  }

  return data as T;
}

export async function downloadProtectedFile(url: string, fallbackFilename?: string): Promise<string> {
  const headers: Record<string, string> = {};
  if (memoryToken) headers.Authorization = `Bearer ${memoryToken}`;
  const res = await fetch(url, { headers });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error || 'Gagal mengunduh dokumen.');
  }
  const serverFilename = extractFilenameFromContentDisposition(res.headers.get('content-disposition'));
  const resolvedName = (fallbackFilename || serverFilename || 'dokumen')
    .replace(/[/\\:*?"<>|\r\n]+/g, '_')
    .slice(0, 120) || 'dokumen';
  const blob = await res.blob();
  const objUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objUrl;
  a.download = resolvedName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(objUrl), 1000);
  return resolvedName;
}

export function exportRowsToCsv(filename: string, headers: string[], rows: Record<string, any>[]) {
  const esc = (v: any) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [headers.join(','), ...rows.map((r) => headers.map((h) => esc(r[h])).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function exportRowsToExcel(
  filename: string,
  sheetName: string,
  rows: Record<string, any>[],
) {
  const XLSX = await import('xlsx');
  const sanitized = rows.map((row) => {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(row)) {
      if (typeof v === 'string' && /^[=+\-@\t\r]/.test(v)) {
        out[k] = `'${v}`;
      } else {
        out[k] = v ?? '';
      }
    }
    return out;
  });
  const ws = XLSX.utils.json_to_sheet(sanitized);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function exportWorkbookToExcel(
  filename: string,
  sheets: Array<{ name: string; rows: Record<string, any>[] }>,
) {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  const sanitizeVal = (v: any) => {
    if (typeof v === 'string' && /^[=+\-@\t\r]/.test(v)) return `'${v}`;
    return v ?? '';
  };

  for (const sheet of sheets) {
    const safeRows = sheet.rows.length > 0
      ? sheet.rows.map((row) => {
          const out: Record<string, any> = {};
          for (const [k, v] of Object.entries(row)) {
            out[k] = sanitizeVal(v);
          }
          return out;
        })
      : [{ Keterangan: 'Belum ada data untuk diekspor.' }];

    const ws = XLSX.utils.json_to_sheet(safeRows);
    const headers = Object.keys(safeRows[0] || {});
    ws['!cols'] = headers.map((h) => {
      let maxLen = h.length;
      for (const r of safeRows.slice(0, 200)) {
        const len = String(r[h] ?? '').length;
        if (len > maxLen) maxLen = len;
      }
      return { wch: Math.min(48, Math.max(12, maxLen + 2)) };
    });
    const safeName = sheet.name.replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || 'Data';
    XLSX.utils.book_append_sheet(wb, ws, safeName);
  }

  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function buildGoogleCalendarUrl(opts: {
  title: string;
  date: string;
  time: string;
  details: string;
  location: string;
}): string {
  const datePart = String(opts.date || '').replace(/[^0-9]/g, '').slice(0, 8);
  const [hh = '09', mm = '00'] = String(opts.time || '09:00').split(':');
  const startH = String(Number(hh) || 9).padStart(2, '0');
  const startM = String(Number(mm) || 0).padStart(2, '0');
  const endH = String(Math.min(23, (Number(hh) || 9) + 1)).padStart(2, '0');
  const dates = datePart.length === 8 ? `${datePart}T${startH}${startM}00/${datePart}T${endH}${startM}00` : '';
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: opts.title,
    details: opts.details,
    location: opts.location,
  });
  if (dates) params.set('dates', dates);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function downloadIcsEvent(opts: {
  uid: string;
  title: string;
  date: string;
  time: string;
  details: string;
  location: string;
}) {
  const datePart = String(opts.date || '').replace(/[^0-9]/g, '').slice(0, 8);
  const [hh = '09', mm = '00'] = String(opts.time || '09:00').split(':');
  const startH = String(Number(hh) || 9).padStart(2, '0');
  const startM = String(Number(mm) || 0).padStart(2, '0');
  const endH = String(Math.min(23, (Number(hh) || 9) + 1)).padStart(2, '0');
  const esc = (s: string) => s.replace(/[\r\n]+/g, '\\n').replace(/([,;\\])/g, '\\$1');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Ganesha Career Center//Company Portal//ID',
    'BEGIN:VEVENT',
    `UID:${esc(opts.uid)}@gcc.sman1subah.sch.id`,
    `DTSTART:${datePart}T${startH}${startM}00`,
    `DTEND:${datePart}T${endH}${startM}00`,
    `SUMMARY:${esc(opts.title)}`,
    `DESCRIPTION:${esc(opts.details)}`,
    `LOCATION:${esc(opts.location)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `jadwal-${opts.uid}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function formatPhoneID(raw: string): string {
  const digits = raw.replace(/[^\d+]/g, '');
  if (digits.startsWith('+62')) return '0' + digits.slice(3);
  if (digits.startsWith('62') && digits.length > 9) return '0' + digits.slice(2);
  return digits.slice(0, 15);
}

export function formatDateID(iso?: string): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

export function readFileAsDataUrl(file: File, maxBytes = 250_000): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      reject(new Error('Format gambar harus PNG, JPG, atau WebP.'));
      return;
    }
    if (file.size > maxBytes) {
      reject(new Error('Ukuran gambar maksimal 250 KB agar sesuai batas dokumen Firestore Spark.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca berkas gambar.'));
    reader.readAsDataURL(file);
  });
}

export function readDocumentAsDataUrl(
  file: File,
  options: { imageOnly?: boolean; maxBytes?: number } = {},
): Promise<{ fileName: string; mimeType: string; dataUrl: string; uploadedAt: string }> {
  const { imageOnly = false, maxBytes = 500_000 } = options;
  const allowed = imageOnly
    ? ['image/png', 'image/jpeg', 'image/webp']
    : ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];
  return new Promise((resolve, reject) => {
    if (!allowed.includes(file.type)) {
      reject(
        new Error(
          imageOnly
            ? 'Format foto harus PNG, JPG, atau WebP.'
            : 'Format file harus PNG, JPG, WebP, atau PDF.',
        ),
      );
      return;
    }
    if (file.size > maxBytes) {
      reject(new Error('Ukuran file maksimal 500 KB agar sesuai batas dokumen Firestore Spark (1 MB).'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      resolve({
        fileName: file.name.replace(/[/\\:*?"<>|\r\n]+/g, '_').slice(0, 120) || 'dokumen',
        mimeType: file.type,
        dataUrl: String(reader.result || ''),
        uploadedAt: new Date().toISOString(),
      });
    };
    reader.onerror = () => reject(new Error('Gagal membaca berkas.'));
    reader.readAsDataURL(file);
  });
}

export function downloadDataUrl(dataUrl: string, fileName: string) {
  const blob = dataUrlToBlob(dataUrl);
  if (!blob) return;
  const objUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objUrl;
  a.download = (fileName || 'dokumen').replace(/[/\\:*?"<>|\r\n]+/g, '_').slice(0, 120);
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(objUrl), 1000);
}

export const ROLE_LABELS: Record<string, string> = {
  super_admin: 'Super Admin BKK',
  admin_bkk: 'Administrator BKK',
  konselor: 'Konselor Karier',
  perusahaan: 'Perusahaan Mitra',
  peserta: 'Peserta / Alumni',
};

export const HR_ROLE_LABELS: Record<string, string> = {
  hrd_manager: 'HRD Manager',
  hrd_recruitment: 'HRD Recruitment',
  hrd_admin: 'HRD Administrator',
};

export const ATS_STAGES = [
  'Lamaran masuk',
  'Seleksi administrasi',
  'Lolos administrasi',
  'Tes kompetensi',
  'Wawancara',
  'Diterima',
  'Tidak diterima',
  'Menunggu konfirmasi mulai bekerja',
] as const;
