export const ALLOWED_DOCUMENT_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
]);

const MIME_EXT_MAP: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'application/pdf': '.pdf',
};

export interface DecodedDocument {
  mimeType: string;
  buffer: Buffer;
}

export interface RawUploadedDoc {
  fileName?: string;
  mimeType?: string;
  dataUrl?: string;
  uploadedAt?: string;
}

export interface RawParticipantDocs {
  ijazah?: RawUploadedDoc | null;
  ktp?: RawUploadedDoc | null;
  fotoMerah?: RawUploadedDoc | null;
  bpjsKesehatan?: RawUploadedDoc | null;
  bpjsKetenagakerjaan?: RawUploadedDoc | null;
  npwp?: RawUploadedDoc | null;
  trainingCertificates?: Array<RawUploadedDoc & { id?: string; name?: string; jp?: string }>;
}

export interface ZipEntry {
  name: string;
  data: Buffer;
}

export interface ParticipantArchiveEntry {
  key: string;
  label: string;
  archivePath: string;
  mimeType: string;
  buffer: Buffer;
}

export function normalizeAllowedMime(rawMime: string): string | null {
  const lower = String(rawMime || '').trim().toLowerCase();
  const normalized = lower === 'image/jpg' ? 'image/jpeg' : lower;
  return ALLOWED_DOCUMENT_MIMES.has(normalized) ? normalized : null;
}

export function sanitizeSegment(raw: unknown, fallback = 'dokumen', maxLen = 40): string {
  const cleaned = String(raw || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/_+/g, '_')
    .slice(0, maxLen);
  return cleaned || fallback;
}

export function sanitizeDownloadFilename(rawName: unknown, mimeType: string, fallbackBase: string): string {
  const normMime = normalizeAllowedMime(mimeType) || mimeType.toLowerCase();
  const fallbackExt = MIME_EXT_MAP[normMime] || '';
  const safeFallback = sanitizeSegment(fallbackBase, 'dokumen', 64);
  const raw = String(rawName || '')
    .replace(/[\r\n\t/\\:*?"<>|]/g, '_')
    .replace(/\.{2,}/g, '.')
    .replace(/\s+/g, '_')
    .replace(/^\.+/, '')
    .trim();

  if (!raw) return `${safeFallback}${fallbackExt}`;

  const lastDot = raw.lastIndexOf('.');
  if (lastDot > 0 && lastDot < raw.length - 1) {
    const base = raw.slice(0, lastDot).replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^[._]+|[._]+$/g, '').slice(0, 80) || safeFallback;
    const ext = raw.slice(lastDot).toLowerCase().replace(/[^a-z0-9.]+/g, '');
    const validExt = /^\.(png|jpe?g|webp|pdf|zip|csv|xlsx)$/i.test(ext) ? ext : fallbackExt;
    return `${base}${validExt}`;
  }

  const base = raw.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^[._]+|[._]+$/g, '').slice(0, 80) || safeFallback;
  return `${base}${fallbackExt}`;
}

export function decodeSafeDocumentDataUrl(dataUrl: string, maxBytes = 6 * 1024 * 1024): DecodedDocument | null {
  const trimmed = String(dataUrl || '').trim();
  const match = /^data:(image\/(?:png|jpeg|jpg|webp)|application\/pdf);base64,([A-Za-z0-9+/=\s]+)$/i.exec(trimmed);
  if (!match) return null;
  const mimeType = normalizeAllowedMime(match[1]);
  if (!mimeType) return null;
  const base64Body = match[2].replace(/\s+/g, '');
  if (!base64Body) return null;
  const buffer = Buffer.from(base64Body, 'base64');
  if (buffer.length === 0 || buffer.length > maxBytes) return null;
  return { mimeType, buffer };
}

export function buildParticipantDocEntries(
  participantName: string,
  documents: RawParticipantDocs | null | undefined,
): ParticipantArchiveEntry[] {
  if (!documents || typeof documents !== 'object') return [];
  const safePerson = sanitizeSegment(participantName, 'peserta', 32);
  const usedPaths = new Set<string>();

  const makeUniquePath = (preferredPath: string): string => {
    if (!usedPaths.has(preferredPath.toLowerCase())) {
      usedPaths.add(preferredPath.toLowerCase());
      return preferredPath;
    }
    const slash = preferredPath.lastIndexOf('/');
    const dir = slash >= 0 ? preferredPath.slice(0, slash + 1) : '';
    const file = slash >= 0 ? preferredPath.slice(slash + 1) : preferredPath;
    const dot = file.lastIndexOf('.');
    const base = dot > 0 ? file.slice(0, dot) : file;
    const ext = dot > 0 ? file.slice(dot) : '';
    let idx = 2;
    while (usedPaths.has(`${dir}${base}_${idx}${ext}`.toLowerCase())) idx += 1;
    const unique = `${dir}${base}_${idx}${ext}`;
    usedPaths.add(unique.toLowerCase());
    return unique;
  };

  const slots: Array<{ key: keyof Omit<RawParticipantDocs, 'trainingCertificates'>; prefix: string; label: string }> = [
    { key: 'ijazah', prefix: '01_Ijazah', label: 'Ijazah' },
    { key: 'ktp', prefix: '02_KTP', label: 'KTP' },
    { key: 'fotoMerah', prefix: '03_Foto_Background_Merah', label: 'Foto Background Merah' },
    { key: 'bpjsKesehatan', prefix: '04_BPJS_Kesehatan', label: 'BPJS Kesehatan' },
    { key: 'bpjsKetenagakerjaan', prefix: '05_BPJS_Ketenagakerjaan', label: 'BPJS Ketenagakerjaan' },
    { key: 'npwp', prefix: '06_NPWP', label: 'NPWP' },
  ];

  const entries: ParticipantArchiveEntry[] = [];

  for (const slot of slots) {
    const file = documents[slot.key];
    if (!file?.dataUrl) continue;
    const decoded = decodeSafeDocumentDataUrl(file.dataUrl);
    if (!decoded) continue;
    const ext = MIME_EXT_MAP[decoded.mimeType] || '';
    const filename = sanitizeDownloadFilename(
      `${slot.prefix}_${safePerson}${ext}`,
      decoded.mimeType,
      `${slot.prefix}_${safePerson}`,
    );
    entries.push({
      key: slot.key,
      label: slot.label,
      archivePath: makeUniquePath(filename),
      mimeType: decoded.mimeType,
      buffer: decoded.buffer,
    });
  }

  const certs = Array.isArray(documents.trainingCertificates) ? documents.trainingCertificates : [];
  certs.forEach((cert, index) => {
    if (!cert?.dataUrl) return;
    const decoded = decodeSafeDocumentDataUrl(cert.dataUrl);
    if (!decoded) return;
    const ext = MIME_EXT_MAP[decoded.mimeType] || '';
    const seq = String(index + 1).padStart(2, '0');
    const certName = sanitizeSegment(cert.name || cert.fileName || `sertifikat_${seq}`, `sertifikat_${seq}`, 42);
    const certJp = cert.jp ? `_${sanitizeSegment(cert.jp, '', 16)}` : '';
    const filename = sanitizeDownloadFilename(
      `${seq}_${certName}${certJp}${ext}`,
      decoded.mimeType,
      `${seq}_Sertifikat_${safePerson}`,
    );
    entries.push({
      key: `cert-${cert.id || index}`,
      label: cert.name || `Sertifikat ${seq}`,
      archivePath: makeUniquePath(`Sertifikat_Pelatihan/${filename}`),
      mimeType: decoded.mimeType,
      buffer: decoded.buffer,
    });
  });

  return entries;
}

const CRC32_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i += 1) {
  let c = i;
  for (let j = 0; j < 8; j += 1) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC32_TABLE[i] = c >>> 0;
}

export function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function dosDateTime(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, date.getFullYear());
  const dosDate = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  const dosTime = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  return { dosTime, dosDate };
}

/**
 * Pure zero-dependency ZIP archive builder using STORE (method 0).
 * Ideal for already-compressed binary uploads (PDF, PNG, JPEG, WebP).
 */
export function createZipBuffer(entries: ZipEntry[], now: Date = new Date()): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  const { dosTime, dosDate } = dosDateTime(now);
  let offset = 0;

  for (const entry of entries) {
    const safeName = entry.name.replace(/\\/g, '/').replace(/^\/+/, '');
    const nameBuf = Buffer.from(safeName, 'utf8');
    const dataBuf = entry.data;
    const checksum = crc32(dataBuf);

    // Local file header (30 bytes + filename)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // signature
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 flag
    localHeader.writeUInt16LE(0, 8); // method: STORE
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(dataBuf.length, 18); // compressed size
    localHeader.writeUInt32LE(dataBuf.length, 22); // uncompressed size
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra len

    localParts.push(localHeader, nameBuf, dataBuf);

    // Central directory header (46 bytes + filename)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); // signature
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 flag
    centralHeader.writeUInt16LE(0, 10); // method: STORE
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(dataBuf.length, 20);
    centralHeader.writeUInt32LE(dataBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra len
    centralHeader.writeUInt16LE(0, 32); // comment len
    centralHeader.writeUInt16LE(0, 34); // disk number
    centralHeader.writeUInt16LE(0, 36); // internal attrs
    centralHeader.writeUInt32LE(0, 38); // external attrs
    centralHeader.writeUInt32LE(offset, 42); // relative offset

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + dataBuf.length;
  }

  const centralSize = centralParts.reduce((sum, b) => sum + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); // EOCD signature
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

export function extractFilenameFromContentDisposition(header: string | null | undefined): string | null {
  if (!header) return null;
  const starMatch = /filename\*\s*=\s*UTF-8''([^;\r\n]+)/i.exec(header);
  if (starMatch) {
    try {
      return decodeURIComponent(starMatch[1].trim()).replace(/[/\\:*?"<>|\r\n]+/g, '_');
    } catch {
      // fall through to standard filename
    }
  }
  const plainMatch = /filename\s*=\s*"?([^";\r\n]+)"?/i.exec(header);
  if (plainMatch) {
    return plainMatch[1].trim().replace(/[/\\:*?"<>|\r\n]+/g, '_');
  }
  return null;
}

export function dataUrlToBlob(dataUrl: string): Blob | null {
  const trimmed = String(dataUrl || '').trim();
  const match = /^data:(image\/(?:png|jpeg|jpg|webp)|application\/pdf);base64,([A-Za-z0-9+/=\s]+)$/i.exec(trimmed);
  if (!match) return null;
  const mime = normalizeAllowedMime(match[1]);
  if (!mime) return null;
  const cleanB64 = match[2].replace(/\s+/g, '');
  try {
    const binary = atob(cleanB64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  } catch {
    return null;
  }
}
