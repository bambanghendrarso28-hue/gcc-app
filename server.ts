import crypto from 'crypto';
import dotenv from 'dotenv';
import express, { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import {
  buildParticipantDocEntries,
  createZipBuffer,
  decodeSafeDocumentDataUrl,
  normalizeAllowedMime,
  sanitizeDownloadFilename,
  sanitizeSegment,
} from './src/utils/documentArchive';
import {
  createLoginGuard,
  createRateLimiter,
  csvEscapeSafe,
  hasForbiddenObjectKeys,
  isValidEmail,
  maskTrainingForViewer,
  sanitizeCompanyForViewer,
  sanitizeRolePermissionsMatrix,
  sanitizeTextField,
  validatePasswordStrength,
} from './src/utils/securityHelpers';
import {
  DEFAULT_SITE_SETTINGS,
  resolveSiteSettings,
  sanitizeSiteSettingsInput,
  SiteSettings,
} from './src/utils/siteSettings';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(__dirname, 'data');
const DB_FILE = path.resolve(DATA_DIR, 'gcc-database.json');
const BACKUP_DIR = path.resolve(DATA_DIR, 'backups');

fs.mkdirSync(BACKUP_DIR, { recursive: true });

// ---------------------------------------------------------------------------
// Types (Mirrors src/types/gcc.ts for server isolation)
// ---------------------------------------------------------------------------
type UserRole = 'super_admin' | 'admin_bkk' | 'konselor' | 'perusahaan' | 'peserta';
type ModuleKey =
  | 'dashboard'
  | 'career_profile'
  | 'cv_builder'
  | 'portfolio'
  | 'recommendations'
  | 'trainings'
  | 'jobs'
  | 'company_portal'
  | 'recruitment'
  | 'interviews'
  | 'career_journey'
  | 'certificates'
  | 'verify_public'
  | 'approval_center'
  | 'data_quality'
  | 'duplicate_detection'
  | 'bulk_data'
  | 'reminders'
  | 'scheduled_reports'
  | 'system_health'
  | 'backup_restore'
  | 'role_permissions'
  | 'help_faq'
  | 'consultations'
  | 'interview_sim'
  | 'competency_analysis'
  | 'bkk_evaluation'
  | 'audit_logs'
  | 'gas_docs';
type PermissionAction = 'view' | 'create' | 'edit' | 'delete' | 'approve' | 'export';

type HrRole = 'hrd_manager' | 'hrd_recruitment' | 'hrd_admin';

interface StoredUser {
  id: string;
  email: string;
  username?: string;
  fullName: string;
  role: UserRole;
  hrRole?: HrRole;
  phone?: string;
  companyId?: string;
  passwordHash: string;
  status: 'active' | 'pending' | 'suspended';
  createdAt: string;
  lastLoginAt?: string;
  isSampleData?: boolean;
}

interface DatabaseSchema {
  users: StoredUser[];
  profiles: any[];
  portfolios: any[];
  companies: any[];
  companyContacts: any[];
  partnerships: any[];
  placements: any[];
  companyCompetencyPrograms: any[];
  companyFavorites: any[];
  companyMessages: any[];
  trainings: any[];
  jobs: any[];
  applications: any[];
  interviews: any[];
  journey: any[];
  certificates: any[];
  approvals: any[];
  reminders: any[];
  scheduledReports: any[];
  consultations: any[];
  faqs: any[];
  notifications: any[];
  auditLogs: any[];
  backups: any[];
  rolePermissions: Record<UserRole, Partial<Record<ModuleKey, PermissionAction[]>>>;
  siteSettings?: SiteSettings;
}

const DEFAULT_ROLE_PERMISSIONS: DatabaseSchema['rolePermissions'] = {
  super_admin: {
    dashboard: ['view', 'export'],
    career_profile: ['view', 'create', 'edit', 'delete', 'export'],
    cv_builder: ['view', 'export'],
    portfolio: ['view', 'create', 'edit', 'delete'],
    recommendations: ['view'],
    trainings: ['view', 'create', 'edit', 'delete', 'export'],
    jobs: ['view', 'create', 'edit', 'delete', 'approve', 'export'],
    company_portal: ['view', 'create', 'edit', 'delete', 'approve', 'export'],
    recruitment: ['view', 'create', 'edit', 'delete', 'approve', 'export'],
    interviews: ['view', 'create', 'edit', 'delete'],
    career_journey: ['view', 'create'],
    certificates: ['view', 'create', 'edit', 'delete', 'approve', 'export'],
    verify_public: ['view'],
    approval_center: ['view', 'approve'],
    data_quality: ['view', 'edit', 'export'],
    duplicate_detection: ['view', 'edit', 'delete'],
    bulk_data: ['view', 'create', 'export'],
    reminders: ['view', 'create', 'edit', 'delete'],
    scheduled_reports: ['view', 'create', 'edit', 'delete', 'export'],
    system_health: ['view'],
    backup_restore: ['view', 'create', 'edit', 'delete', 'export'],
    role_permissions: ['view', 'edit'],
    help_faq: ['view', 'create', 'edit', 'delete'],
    consultations: ['view', 'create', 'edit', 'delete'],
    interview_sim: ['view', 'create'],
    competency_analysis: ['view', 'export'],
    bkk_evaluation: ['view', 'export'],
    audit_logs: ['view', 'export'],
    gas_docs: ['view', 'export'],
  },
  admin_bkk: {
    dashboard: ['view', 'export'],
    career_profile: ['view', 'create', 'edit', 'export'],
    cv_builder: ['view', 'export'],
    portfolio: ['view', 'edit'],
    recommendations: ['view'],
    trainings: ['view', 'create', 'edit', 'delete', 'export'],
    jobs: ['view', 'create', 'edit', 'delete', 'approve', 'export'],
    company_portal: ['view', 'create', 'edit', 'approve', 'export'],
    recruitment: ['view', 'edit', 'approve', 'export'],
    interviews: ['view', 'create', 'edit'],
    career_journey: ['view', 'create'],
    certificates: ['view', 'create', 'edit', 'approve', 'export'],
    verify_public: ['view'],
    approval_center: ['view', 'approve'],
    data_quality: ['view', 'edit', 'export'],
    duplicate_detection: ['view', 'edit', 'delete'],
    bulk_data: ['view', 'create', 'export'],
    reminders: ['view', 'create', 'edit', 'delete'],
    scheduled_reports: ['view', 'create', 'edit', 'export'],
    system_health: ['view'],
    backup_restore: ['view', 'create', 'export'],
    role_permissions: ['view'],
    help_faq: ['view', 'create', 'edit'],
    consultations: ['view', 'edit'],
    interview_sim: ['view', 'create'],
    competency_analysis: ['view', 'export'],
    bkk_evaluation: ['view', 'export'],
    audit_logs: ['view', 'export'],
    gas_docs: ['view', 'export'],
  },
  konselor: {
    dashboard: ['view'],
    career_profile: ['view', 'edit'],
    portfolio: ['view'],
    recommendations: ['view'],
    trainings: ['view'],
    jobs: ['view'],
    recruitment: ['view'],
    interviews: ['view'],
    career_journey: ['view', 'create'],
    certificates: ['view'],
    verify_public: ['view'],
    reminders: ['view', 'create'],
    help_faq: ['view'],
    consultations: ['view', 'edit'],
    interview_sim: ['view', 'create'],
    competency_analysis: ['view'],
    bkk_evaluation: ['view'],
  },
  perusahaan: {
    dashboard: ['view'],
    company_portal: ['view', 'create', 'edit'],
    jobs: ['view', 'create', 'edit'],
    recruitment: ['view', 'edit', 'approve'],
    interviews: ['view', 'create', 'edit'],
    portfolio: ['view'],
    certificates: ['view'],
    verify_public: ['view'],
    help_faq: ['view'],
    competency_analysis: ['view'],
  },
  peserta: {
    dashboard: ['view'],
    career_profile: ['view', 'create', 'edit'],
    cv_builder: ['view', 'export'],
    portfolio: ['view', 'create', 'edit', 'delete'],
    recommendations: ['view'],
    trainings: ['view', 'create'],
    jobs: ['view'],
    recruitment: ['view', 'create'],
    interviews: ['view', 'edit'],
    career_journey: ['view'],
    certificates: ['view', 'export'],
    verify_public: ['view'],
    help_faq: ['view'],
    consultations: ['view', 'create'],
    interview_sim: ['view', 'create'],
    competency_analysis: ['view'],
  },
};

const DEFAULT_FAQS = [
  {
    id: 'FAQ-001',
    category: 'Akun & Keamanan',
    question: 'Apakah data pribadi dan nomor HP saya aman di Ganesha Career Center?',
    answer: 'Ya. Kata sandi disimpan dalam bentuk hash kriptografis (scrypt). Nomor HP dan email Anda hanya dapat dilihat oleh perusahaan mitra jika Anda mengaktifkan persetujuan berbagi data pribadi pada halaman Profil Karier.',
    order: 1,
  },
  {
    id: 'FAQ-002',
    category: 'CV & Portofolio',
    question: 'Bagaimana cara membuat dan mengunduh CV otomatis dalam format PDF?',
    answer: 'Lengkapi data Profil Karier (identitas, ringkasan, pendidikan, pengalaman, dan keahlian), lalu buka menu CV Builder. Pilih tampilan yang sesuai dan klik Unduh PDF untuk menyimpan dokumen A4 siap kirim.',
    order: 2,
  },
  {
    id: 'FAQ-003',
    category: 'Sertifikat QR',
    question: 'Bagaimana perusahaan memverifikasi keaslian sertifikat dari GCC?',
    answer: 'Setiap sertifikat digital dilengkapi nomor unik (GCC-CERT-...) dan QR Code. Pemindaian QR atau pencarian nomor pada halaman Verifikasi Sertifikat Publik akan menampilkan status keaslian tanpa membuka data sensitif peserta.',
    order: 3,
  },
  {
    id: 'FAQ-004',
    category: 'Lamaran & Rekrutmen',
    question: 'Bagaimana alur seleksi dan undangan wawancara kerja?',
    answer: 'Setelah Anda melamar lowongan, HR perusahaan akan meninjau melalui tahapan Administrasi, Tes Kompetensi, hingga Wawancara. Undangan wawancara muncul otomatis di menu Undangan Wawancara dan Pusat Notifikasi.',
    order: 4,
  },
  {
    id: 'FAQ-005',
    category: 'Perusahaan Mitra',
    question: 'Bagaimana prosedur perusahaan menjadi mitra resmi BKK SMAN 1 Subah?',
    answer: 'Perusahaan mendaftar melalui menu Portal Perusahaan Mitra dengan memilih peran Perusahaan. Setelah diverifikasi Administrator BKK melalui Approval Center, perusahaan dapat mempublikasikan lowongan dan menjadwalkan seleksi.',
    order: 5,
  },
  {
    id: 'FAQ-006',
    category: 'PWA & Mobile',
    question: 'Bagaimana cara memasang Ganesha Career Center di HP seperti aplikasi?',
    answer: 'Pada Chrome Android atau Edge, klik tombol Pasang Aplikasi di bilah atas atau menu. Pada iPhone/iPad (Safari), ketuk ikon Bagikan lalu pilih Tambah ke Layar Utama.',
    order: 6,
  },
];

function createEmptyDb(): DatabaseSchema {
  return {
    users: [],
    profiles: [],
    portfolios: [],
    companies: [],
    companyContacts: [],
    partnerships: [],
    placements: [],
    companyCompetencyPrograms: [],
    companyFavorites: [],
    companyMessages: [],
    trainings: [],
    jobs: [],
    applications: [],
    interviews: [],
    journey: [],
    certificates: [],
    approvals: [],
    reminders: [],
    scheduledReports: [],
    consultations: [],
    faqs: [...DEFAULT_FAQS],
    notifications: [],
    auditLogs: [],
    backups: [],
    rolePermissions: structuredClone(DEFAULT_ROLE_PERMISSIONS),
    siteSettings: { ...DEFAULT_SITE_SETTINGS },
  };
}

let db: DatabaseSchema = loadDatabase();
const serverBootTime = Date.now();
let requestCounter = 0;
let cacheHits = 0;
let cacheMisses = 0;

function loadDatabase(): DatabaseSchema {
  try {
    if (fs.existsSync(DB_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
      return {
        ...createEmptyDb(),
        ...parsed,
        faqs: Array.isArray(parsed.faqs) && parsed.faqs.length > 0 ? parsed.faqs : [...DEFAULT_FAQS],
        rolePermissions: parsed.rolePermissions || structuredClone(DEFAULT_ROLE_PERMISSIONS),
        siteSettings: resolveSiteSettings(parsed.siteSettings),
      };
    }
  } catch (err) {
    console.error('Failed to read DB file, starting fresh:', err);
  }
  const initial = createEmptyDb();
  persistDatabaseSync(initial);
  return initial;
}

function persistDatabaseSync(snapshot: DatabaseSchema = db) {
  fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  const tmpFile = DB_FILE + '.tmp';
  fs.writeFileSync(tmpFile, JSON.stringify(snapshot, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpFile, DB_FILE);
  try { fs.chmodSync(DB_FILE, 0o600); } catch { /* ignore on filesystems without chmod */ }
}

// ---------------------------------------------------------------------------
// TTL Cache (non-PII public/reference/dashboard aggregates only)
// ---------------------------------------------------------------------------
const CACHE_TTL_MS = 60_000;
const cacheStore = new Map<string, { value: any; expiresAt: number }>();

function getCache<T>(key: string): T | null {
  const entry = cacheStore.get(key);
  if (!entry) {
    cacheMisses++;
    return null;
  }
  if (Date.now() > entry.expiresAt) {
    cacheStore.delete(key);
    cacheMisses++;
    return null;
  }
  cacheHits++;
  return entry.value as T;
}

function setCache(key: string, value: any, ttlMs = CACHE_TTL_MS) {
  cacheStore.set(key, { value, expiresAt: Date.now() + ttlMs });
}

function invalidateCache(prefixes: string[]) {
  for (const key of Array.from(cacheStore.keys())) {
    if (prefixes.some((p) => key.startsWith(p))) {
      cacheStore.delete(key);
    }
  }
}

// ---------------------------------------------------------------------------
// Security & Auth Utilities
// ---------------------------------------------------------------------------
const sessions = new Map<string, { userId: string; role: UserRole; expiresAt: number; lastSeenAt: number }>();
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 jam absolut
const SESSION_IDLE_MS = 2 * 60 * 60 * 1000; // 2 jam tidak aktif
const MAX_SESSIONS = 5000;

function pruneSessions(now = Date.now()) {
  for (const [tok, sess] of sessions.entries()) {
    if (sess.expiresAt <= now || now - sess.lastSeenAt > SESSION_IDLE_MS) {
      sessions.delete(tok);
    }
  }
  if (sessions.size > MAX_SESSIONS) {
    const overflow = sessions.size - MAX_SESSIONS;
    let removed = 0;
    for (const tok of sessions.keys()) {
      sessions.delete(tok);
      removed++;
      if (removed >= overflow) break;
    }
  }
}

function revokeUserSessions(userId: string, exceptToken?: string) {
  for (const [tok, sess] of sessions.entries()) {
    if (sess.userId === userId && tok !== exceptToken) {
      sessions.delete(tok);
    }
  }
}

setInterval(() => pruneSessions(), 10 * 60 * 1000).unref();

// Rate limiters & brute-force login guard
const loginLimiter = createRateLimiter(20, 15 * 60 * 1000);
const registerLimiter = createRateLimiter(10, 60 * 60 * 1000);
const bootstrapLimiter = createRateLimiter(10, 60 * 60 * 1000);
const publicVerifyLimiter = createRateLimiter(40, 60 * 1000);
const searchLimiter = createRateLimiter(60, 60 * 1000);
const docDownloadLimiter = createRateLimiter(60, 60 * 1000);
const aiLimiter = createRateLimiter(20, 60 * 1000);
const loginGuard = createLoginGuard(5, 12, 15 * 60 * 1000, 15 * 60 * 1000);

function getClientIp(req: Request): string {
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  return String(ip).slice(0, 64);
}

function applyRateLimit(
  limiter: ReturnType<typeof createRateLimiter>,
  req: Request,
  res: Response,
  scopeKey?: string,
): boolean {
  const key = scopeKey || getClientIp(req);
  const check = limiter.check(key);
  if (!check.allowed) {
    res.setHeader('Retry-After', String(check.retryAfterSec));
    res.status(429).json({ error: `Terlalu banyak permintaan. Silakan coba lagi dalam ${check.retryAfterSec} detik.` });
    return false;
  }
  return true;
}

function genId(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, key] = storedHash.split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(key, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

function sanitizeUser(u: StoredUser) {
  const { passwordHash: _ignored, ...safe } = u;
  return safe;
}

function normalizeUsername(raw: unknown): string {
  return String(raw || '').trim().toLowerCase();
}

function isValidUsername(val: string): boolean {
  return /^[a-z0-9._-]{3,32}$/.test(val);
}

function safeEqualString(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

function createSession(user: StoredUser): string {
  const now = Date.now();
  pruneSessions(now);
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, { userId: user.id, role: user.role, expiresAt: now + SESSION_TTL_MS, lastSeenAt: now });
  return token;
}

function computeProfileCompletion(p: any): number {
  let score = 0;
  if (p.fullName) score += 10;
  if (p.email) score += 10;
  if (p.phone) score += 10;
  if (p.major && p.schoolOrigin) score += 15;
  if (p.headline) score += 10;
  if (p.summary && p.summary.length >= 20) score += 15;
  if (Array.isArray(p.skills) && p.skills.length >= 2) score += 10;
  if (Array.isArray(p.education) && p.education.length >= 1) score += 10;
  if (Array.isArray(p.experience) && p.experience.length >= 1) score += 10;
  return Math.min(100, score);
}

function addAudit(actor: { id: string; fullName: string; role: string }, action: string, entityType: string, entityId: string, detail: string) {
  db.auditLogs.unshift({
    id: genId('AUD'),
    actorId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    action,
    entityType,
    entityId,
    detail,
    timestamp: new Date().toISOString(),
  });
  if (db.auditLogs.length > 1000) db.auditLogs = db.auditLogs.slice(0, 1000);
}

function addNotification(userId: string, title: string, message: string, category: string, linkModule?: ModuleKey) {
  db.notifications.unshift({
    id: genId('NTF'),
    userId,
    title,
    message,
    category,
    isReadBy: [],
    linkModule,
    createdAt: new Date().toISOString(),
  });
  if (db.notifications.length > 500) db.notifications = db.notifications.slice(0, 500);
}

function addJourneyEvent(userId: string, type: string, title: string, description: string, relatedId?: string, isSampleData?: boolean) {
  db.journey.unshift({
    id: genId('JRN'),
    userId,
    date: new Date().toISOString().slice(0, 10),
    type,
    title,
    description,
    relatedId,
    createdAt: new Date().toISOString(),
    isSampleData: !!isSampleData,
  });
}

function computeSkillMatch(userSkills: string[], required: string[]): number {
  if (!Array.isArray(required) || required.length === 0) return 50;
  if (!Array.isArray(userSkills) || userSkills.length === 0) return 0;
  const userNorm = userSkills.map((s) => s.toLowerCase().trim());
  const matches = required.filter((r) => userNorm.some((us) => us.includes(r.toLowerCase()) || r.toLowerCase().includes(us)));
  return Math.round((matches.length / required.length) * 100);
}

function validateSafeUrl(url: unknown): string {
  if (typeof url !== 'string' || !url.trim()) return '';
  const trimmed = url.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return '';
}

function validateImageDataUrl(val: unknown): string {
  if (typeof val !== 'string' || !val.trim()) return '';
  const trimmed = val.trim();
  if (trimmed.length > 2_500_000) return ''; // Limit ~2.5MB base64
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) return trimmed;
  return '';
}

function sanitizeDocFileName(raw: unknown): string {
  const s = String(raw || 'dokumen').replace(/[/\\:*?"<>|\r\n]+/g, '_').trim();
  return s.slice(0, 120) || 'dokumen';
}

function validateDocumentFile(raw: unknown, imageOnly = false): { fileName: string; mimeType: string; dataUrl: string; uploadedAt: string } | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const dataUrl = typeof obj.dataUrl === 'string' ? obj.dataUrl.trim() : '';
  if (!dataUrl || dataUrl.length > 2_600_000) return null;
  const pattern = imageOnly
    ? /^data:(image\/(?:png|jpeg|jpg|webp));base64,[A-Za-z0-9+/=]+$/i
    : /^data:(image\/(?:png|jpeg|jpg|webp)|application\/pdf);base64,[A-Za-z0-9+/=]+$/i;
  const match = pattern.exec(dataUrl);
  if (!match) return null;
  const normalizedMime = normalizeAllowedMime(match[1]);
  if (!normalizedMime) return null;
  return {
    fileName: sanitizeDocFileName(obj.fileName),
    mimeType: normalizedMime,
    dataUrl,
    uploadedAt: typeof obj.uploadedAt === 'string' && obj.uploadedAt ? obj.uploadedAt : new Date().toISOString(),
  };
}

function normalizeParticipantDocs(raw: unknown): {
  ijazah: any | null;
  ktp: any | null;
  fotoMerah: any | null;
  bpjsKesehatan: any | null;
  bpjsKetenagakerjaan: any | null;
  npwp: any | null;
  trainingCertificates: any[];
} {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const rawCerts = Array.isArray(src.trainingCertificates) ? src.trainingCertificates : [];
  const certs = rawCerts
    .slice(0, 20)
    .map((c: any) => {
      const file = validateDocumentFile(c, false);
      const name = String(c?.name || '').trim().slice(0, 120);
      const jp = String(c?.jp || '').trim().slice(0, 40);
      if (!file || !name) return null;
      return {
        id: typeof c?.id === 'string' && c.id ? c.id.slice(0, 60) : genId('CRT'),
        name,
        jp,
        ...file,
      };
    })
    .filter(Boolean);

  return {
    ijazah: src.ijazah ? validateDocumentFile(src.ijazah, false) : null,
    ktp: src.ktp ? validateDocumentFile(src.ktp, false) : null,
    fotoMerah: src.fotoMerah ? validateDocumentFile(src.fotoMerah, true) : null,
    bpjsKesehatan: src.bpjsKesehatan ? validateDocumentFile(src.bpjsKesehatan, false) : null,
    bpjsKetenagakerjaan: src.bpjsKetenagakerjaan ? validateDocumentFile(src.bpjsKetenagakerjaan, false) : null,
    npwp: src.npwp ? validateDocumentFile(src.npwp, false) : null,
    trainingCertificates: certs,
  };
}

function hasRequiredParticipantDocs(docs: any): boolean {
  return Boolean(docs?.ijazah?.dataUrl && docs?.ktp?.dataUrl && docs?.fotoMerah?.dataUrl);
}

function buildDocsMeta(rawDocs: any) {
  const docs = normalizeParticipantDocs(rawDocs);
  const hasIjazah = Boolean(docs.ijazah?.dataUrl);
  const hasKtp = Boolean(docs.ktp?.dataUrl);
  const hasFotoMerah = Boolean(docs.fotoMerah?.dataUrl);
  const hasBpjsKesehatan = Boolean(docs.bpjsKesehatan?.dataUrl);
  const hasBpjsKetenagakerjaan = Boolean(docs.bpjsKetenagakerjaan?.dataUrl);
  const hasNpwp = Boolean(docs.npwp?.dataUrl);
  const requiredCount = [hasIjazah, hasKtp, hasFotoMerah].filter(Boolean).length;
  const certCount = docs.trainingCertificates.length;
  const optionalCount = [hasBpjsKesehatan, hasBpjsKetenagakerjaan, hasNpwp].filter(Boolean).length + certCount;
  const certSummary = docs.trainingCertificates
    .map((c: any) => (c.jp ? `${c.name} (${c.jp})` : c.name))
    .join('; ');
  return {
    hasIjazah,
    hasKtp,
    hasFotoMerah,
    hasBpjsKesehatan,
    hasBpjsKetenagakerjaan,
    hasNpwp,
    requiredCount,
    optionalCount,
    certCount,
    certSummary,
  };
}

// Document download/ZIP helpers are imported from ./src/utils/documentArchive

function csvEscape(value: unknown): string {
  return csvEscapeSafe(value);
}

// ---------------------------------------------------------------------------
// Auth Middleware
// ---------------------------------------------------------------------------
interface AuthRequest extends Request {
  user?: StoredUser;
}

let firebaseCertCache: { certs: Record<string, string>; expiresAt: number } = { certs: {}, expiresAt: 0 };
let cachedFirebaseProjectId: string | null = null;

function getFirebaseProjectId(): string {
  if (cachedFirebaseProjectId) return cachedFirebaseProjectId;
  try {
    const raw = fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf8');
    const parsed = JSON.parse(raw);
    cachedFirebaseProjectId = String(parsed?.projectId || '');
  } catch {
    cachedFirebaseProjectId = '';
  }
  return cachedFirebaseProjectId;
}

async function fetchGoogleSecureTokenCerts(): Promise<Record<string, string>> {
  if (Date.now() < firebaseCertCache.expiresAt && Object.keys(firebaseCertCache.certs).length > 0) {
    return firebaseCertCache.certs;
  }
  try {
    const resp = await fetch('https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com');
    if (!resp.ok) return firebaseCertCache.certs;
    const certs = (await resp.json()) as Record<string, string>;
    const cc = resp.headers.get('cache-control') || '';
    const m = cc.match(/max-age=(\d+)/);
    const ttlMs = m ? Math.min(3600, Number(m[1])) * 1000 : 1800_000;
    firebaseCertCache = { certs, expiresAt: Date.now() + ttlMs };
    return certs;
  } catch {
    return firebaseCertCache.certs;
  }
}

async function verifyFirebaseIdTokenLite(idToken: string): Promise<{ uid: string; email: string; name: string } | null> {
  const projectId = getFirebaseProjectId();
  if (!projectId) return null;
  const parts = idToken.split('.');
  if (parts.length !== 3) return null;
  try {
    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    if (header?.alg !== 'RS256' || typeof header?.kid !== 'string') return null;
    const certs = await fetchGoogleSecureTokenCerts();
    const cert = certs[header.kid];
    if (!cert) return null;
    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${parts[0]}.${parts[1]}`);
    verifier.end();
    if (!verifier.verify(cert, Buffer.from(parts[2], 'base64url'))) return null;

    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.aud !== projectId) return null;
    if (payload.iss !== `https://securetoken.google.com/${projectId}`) return null;
    if (payload.email_verified !== true) return null;
    if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return null;
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec || payload.exp > nowSec + 86400) return null;
    if (payload.auth_time !== undefined && (typeof payload.auth_time !== 'number' || payload.auth_time > nowSec + 300)) return null;
    if (typeof payload.sub !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(payload.sub)) return null;
    return {
      uid: payload.sub,
      email: String(payload.email || ''),
      name: String(payload.name || payload.email || 'Pengguna GCC'),
    };
  } catch {
    return null;
  }
}

async function parseAuth(req: AuthRequest, _res: Response, next: NextFunction) {
  requestCounter++;
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    const token = header.slice(7).trim();
    const session = sessions.get(token);
    const now = Date.now();
    if (session && session.expiresAt > now && now - session.lastSeenAt <= SESSION_IDLE_MS) {
      const user = db.users.find((u) => u.id === session.userId);
      if (user && user.status === 'active') {
        session.lastSeenAt = now;
        req.user = user;
        next();
        return;
      } else {
        sessions.delete(token);
      }
    } else if (session) {
      sessions.delete(token);
    }

    // Also support Firebase ID tokens on /api/ai/* routes (no IAM / no firebase-admin)
    if (req.path.startsWith('/api/ai/') && token.split('.').length === 3) {
      const fb = await verifyFirebaseIdTokenLite(token);
      if (fb) {
        req.user = {
          id: fb.uid,
          email: fb.email,
          fullName: fb.name,
          role: 'peserta',
          passwordHash: '',
          status: 'active',
          createdAt: new Date().toISOString(),
        };
      }
    }
  }
  next();
}

function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  if (!req.user) {
    res.status(401).json({ error: 'Silakan masuk terlebih dahulu untuk mengakses fitur ini.' });
    return;
  }
  next();
}

function hasPermission(role: UserRole, module: ModuleKey, action: PermissionAction): boolean {
  if (role === 'super_admin') return true;
  const perms = db.rolePermissions?.[role]?.[module] || [];
  return perms.includes(action);
}

function requirePermission(module: ModuleKey, action: PermissionAction) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      res.status(401).json({ error: 'Autentikasi diperlukan.' });
      return;
    }
    if (!hasPermission(req.user.role, module, action)) {
      res.status(403).json({ error: 'Peran Anda tidak memiliki izin untuk tindakan ini.' });
      return;
    }
    next();
  };
}

// ---------------------------------------------------------------------------
// Gemini AI Helper (Server-side only via Interactions API)
// ---------------------------------------------------------------------------
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function extractGeminiError(err: any): { status: number; message: string } {
  const msg = String(err?.message || err || 'Kesalahan tidak diketahui');
  const lower = msg.toLowerCase();
  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
    return { status: 403, message: 'Kunci API Gemini belum valid atau tidak memiliki izin. Silakan periksa pada Settings > Secrets.' };
  }
  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
    return { status: 429, message: 'Kuota layanan AI sedang penuh. Silakan coba beberapa saat lagi.' };
  }
  console.error('Gemini API error:', msg);
  return { status: 500, message: 'Layanan AI sedang mengalami gangguan. Silakan coba beberapa saat lagi.' };
}

// ---------------------------------------------------------------------------
// Dashboard Aggregation Helper (Cached)
// ---------------------------------------------------------------------------
function buildDashboardSummary(filters: { year?: string; month?: string; status?: string; category?: string; school?: string }) {
  const cacheKey = `dashboard:${JSON.stringify(filters)}`;
  const cached = getCache<any>(cacheKey);
  if (cached) return { ...cached, cached: true };

  let profiles = [...db.profiles];
  let jobs = [...db.jobs];
  let trainings = [...db.trainings];
  let apps = [...db.applications];

  if (filters.year && filters.year !== 'all') {
    const yr = Number(filters.year);
    profiles = profiles.filter((p) => Number(p.graduationYear) === yr);
    apps = apps.filter((a) => String(a.submittedAt || '').startsWith(filters.year!));
  }
  if (filters.month && filters.month !== 'all') {
    apps = apps.filter((a) => String(a.submittedAt || '').slice(5, 7) === filters.month);
    trainings = trainings.filter((t) => String(t.startDate || '').slice(5, 7) === filters.month);
  }
  if (filters.status && filters.status !== 'all') {
    profiles = profiles.filter((p) => p.employmentStatus === filters.status);
  }
  if (filters.category && filters.category !== 'all') {
    jobs = jobs.filter((j) => j.category === filters.category);
    trainings = trainings.filter((t) => t.category === filters.category);
  }
  if (filters.school && filters.school !== 'all') {
    profiles = profiles.filter((p) => p.schoolOrigin === filters.school);
  }

  const alumniEmployed = profiles.filter((p) => p.employmentStatus === 'Bekerja' || p.employmentStatus === 'Wirausaha').length;
  const absorptionRate = profiles.length > 0 ? Math.round((alumniEmployed / profiles.length) * 100) : 0;

  const yearMap = new Map<string, { year: string; total: number; bekerja: number; kuliah: number; wirausaha: number; mencari: number }>();
  for (const p of profiles) {
    const y = String(p.graduationYear || '2026');
    const row = yearMap.get(y) || { year: y, total: 0, bekerja: 0, kuliah: 0, wirausaha: 0, mencari: 0 };
    row.total++;
    if (p.employmentStatus === 'Bekerja') row.bekerja++;
    else if (p.employmentStatus === 'Kuliah') row.kuliah++;
    else if (p.employmentStatus === 'Wirausaha') row.wirausaha++;
    else row.mencari++;
    yearMap.set(y, row);
  }

  const stages = ['Diajukan', 'Seleksi Administrasi', 'Tes Kompetensi', 'Wawancara', 'Diterima', 'Tidak Lolos'];
  const applicationStatusChart = stages.map((stage) => ({
    stage,
    count: apps.filter((a) => a.stage === stage).length,
  }));

  const trainingParticipantsChart = trainings.slice(0, 6).map((t) => ({
    name: t.title.length > 22 ? t.title.slice(0, 20) + '…' : t.title,
    peserta: Array.isArray(t.enrolledUserIds) ? t.enrolledUserIds.length : 0,
    kuota: Number(t.quota) || 0,
  }));

  // Competency demand vs supply
  const demandMap = new Map<string, number>();
  for (const j of jobs) {
    for (const sk of j.requiredCompetencies || []) {
      demandMap.set(sk, (demandMap.get(sk) || 0) + 1);
    }
  }
  const supplyMap = new Map<string, number>();
  for (const p of profiles) {
    for (const sk of p.skills || []) {
      supplyMap.set(sk, (supplyMap.get(sk) || 0) + 1);
    }
  }
  const allSkills = Array.from(new Set([...demandMap.keys(), ...supplyMap.keys()]));
  const competencyDemand = allSkills
    .map((skill) => {
      const demand = demandMap.get(skill) || 0;
      const supply = supplyMap.get(skill) || 0;
      return { skill, demand, supply, gap: Math.max(0, demand - supply) };
    })
    .sort((a, b) => b.demand - a.demand || b.gap - a.gap)
    .slice(0, 8);

  const calendarEvents: any[] = [];
  for (const t of trainings.slice(0, 6)) {
    calendarEvents.push({ id: t.id, title: t.title, date: t.startDate, type: 'Pelatihan', module: 'trainings' });
  }
  for (const j of jobs.filter((x) => x.status === 'open').slice(0, 5)) {
    calendarEvents.push({ id: j.id, title: `Tutup Lowongan: ${j.title}`, date: j.deadline, type: 'Batas Lowongan', module: 'jobs' });
  }
  for (const r of db.reminders.filter((x) => x.status === 'active' && x.targetRole === 'all').slice(0, 5)) {
    calendarEvents.push({ id: r.id, title: r.title, date: r.dueDate, type: 'Pengingat', module: 'reminders' });
  }
  calendarEvents.sort((a, b) => String(a.date).localeCompare(String(b.date)));

  const summary = {
    totals: {
      participants: profiles.length,
      alumniEmployed,
      companiesVerified: db.companies.filter((c) => c.status === 'verified').length,
      openJobs: jobs.filter((j) => j.status === 'open').length,
      openTrainings: trainings.filter((t) => t.status === 'open' || t.status === 'ongoing').length,
      applications: apps.length,
      interviews: db.interviews.length,
      certificates: db.certificates.filter((c) => c.status === 'valid').length,
      pendingApprovals: db.approvals.filter((a) => a.status === 'pending').length,
      unreadNotifications: 0,
      absorptionRate,
    },
    alumniGrowth: Array.from(yearMap.values()).sort((a, b) => a.year.localeCompare(b.year)),
    applicationStatusChart,
    trainingParticipantsChart,
    competencyDemand,
    // Audit logs & private interviews are attached per-request based on caller role
    recentActivities: [] as any[],
    calendarEvents: calendarEvents.slice(0, 10),
    filterOptions: {
      years: Array.from(new Set(db.profiles.map((p) => Number(p.graduationYear)).filter(Boolean))).sort((a, b) => b - a),
      categories: Array.from(new Set([...db.jobs.map((j) => j.category), ...db.trainings.map((t) => t.category)].filter(Boolean))).sort(),
      schools: Array.from(new Set(db.profiles.map((p) => p.schoolOrigin).filter(Boolean))).sort(),
      statuses: ['Mencari Kerja', 'Bekerja', 'Wirausaha', 'Kuliah', 'Pelatihan'],
    },
    hasSampleData: db.profiles.some((p) => p.isSampleData) || db.jobs.some((j) => j.isSampleData),
    cachedAt: new Date().toISOString(),
  };

  setCache(cacheKey, summary);
  return summary;
}

// ---------------------------------------------------------------------------
// Explicit Sample Data Generator (Clearly tagged isSampleData: true)
// ---------------------------------------------------------------------------
function loadSampleDataset(actor: StoredUser) {
  // Prevent doubling if already loaded
  if (db.profiles.some((p) => p.isSampleData)) {
    return { added: false, message: 'Data uji coba sudah tersedia.' };
  }
  const now = new Date().toISOString();
  const sampleUsers: StoredUser[] = [
    { id: 'USR-SMP01', email: 'anisa.rahma@contoh.gcc.id', fullName: 'Anisa Rahmawati', role: 'peserta', phone: '081234560101', passwordHash: hashPassword(crypto.randomBytes(16).toString('hex')), status: 'active', createdAt: now, isSampleData: true },
    { id: 'USR-SMP02', email: 'budi.santoso@contoh.gcc.id', fullName: 'Budi Santoso', role: 'peserta', phone: '081234560102', passwordHash: hashPassword(crypto.randomBytes(16).toString('hex')), status: 'active', createdAt: now, isSampleData: true },
    { id: 'USR-SMP03', email: 'citra.dewi@contoh.gcc.id', fullName: 'Citra Dewi Lestari', role: 'peserta', phone: '081234560103', passwordHash: hashPassword(crypto.randomBytes(16).toString('hex')), status: 'active', createdAt: now, isSampleData: true },
    { id: 'USR-SMP04', email: 'dimas.pratama@contoh.gcc.id', fullName: 'Dimas Pratama', role: 'peserta', phone: '081234560104', passwordHash: hashPassword(crypto.randomBytes(16).toString('hex')), status: 'active', createdAt: now, isSampleData: true },
    { id: 'USR-SMP05', email: 'eko.wijaya@contoh.gcc.id', fullName: 'Eko Wijaya', role: 'peserta', phone: '081234560105', passwordHash: hashPassword(crypto.randomBytes(16).toString('hex')), status: 'active', createdAt: now, isSampleData: true },
  ];
  const sampleCompanies = [
    { id: 'CMP-SMP01', name: 'PT Batang Industrial Nusantara', industry: 'Manufaktur & Otomasi', city: 'Batang', website: 'https://example.com', contactName: 'Hendra Kusuma', contactEmail: 'hr@batangnusantara.example', contactPhone: '0285-441001', description: 'Perusahaan manufaktur komponen presisi kawasan industri Batang.', status: 'verified', partnershipYear: 2024, requiredCompetencies: ['Microsoft Excel', 'K3 Industri', 'Quality Control', 'Komunikasi Kerja'], createdAt: now, isSampleData: true },
    { id: 'CMP-SMP02', name: 'CV Digital Pantura Kreatif', industry: 'Teknologi & Desain Digital', city: 'Pekalongan', website: 'https://example.com', contactName: 'Nadia Putri', contactEmail: 'talent@panturakreatif.example', contactPhone: '0285-442002', description: 'Agensi pengembangan web, konten digital, dan pemasaran UMKM.', status: 'verified', partnershipYear: 2025, requiredCompetencies: ['Desain Grafis', 'Digital Marketing', 'HTML & CSS', 'Copywriting'], createdAt: now, isSampleData: true },
    { id: 'CMP-SMP03', name: 'PT Subah Agro Mandiri', industry: 'Agribisnis & Logistik', city: 'Subah, Batang', website: 'https://example.com', contactName: 'Slamet Riyadi', contactEmail: 'rekrutmen@agromandiri.example', contactPhone: '0285-443003', description: 'Distribusi komoditas pertanian modern dan administrasi ekspor.', status: 'pending', partnershipYear: 2026, requiredCompetencies: ['Administrasi Gudang', 'Microsoft Excel', 'Logistik Dasar'], createdAt: now, isSampleData: true },
  ];
  const sampleProfiles = [
    { id: 'PRF-SMP01', userId: 'USR-SMP01', fullName: 'Anisa Rahmawati', email: 'anisa.rahma@contoh.gcc.id', phone: '081234560101', graduationYear: 2025, schoolOrigin: 'SMA Negeri 1 Subah', major: 'MIPA', employmentStatus: 'Bekerja', currentCompany: 'PT Batang Industrial Nusantara', currentPosition: 'Staf Quality Control', location: 'Batang', headline: 'Lulusan MIPA terampil analisis data & mutu produksi', summary: 'Teliti, terbiasa mengelola spreadsheet produksi, dan memiliki sertifikat K3 Dasar dari BKK.', skills: ['Microsoft Excel', 'Quality Control', 'K3 Industri', 'Komunikasi Kerja'], preferredCategories: ['Manufaktur', 'Administrasi'], education: [{ school: 'SMA Negeri 1 Subah', degree: 'SMA - MIPA', year: '2022–2025' }], experience: [{ title: 'Staf Quality Control', company: 'PT Batang Industrial Nusantara', period: '2025–Sekarang', description: 'Pemeriksaan mutu harian dan pelaporan KPI produksi.' }], languages: ['Bahasa Indonesia', 'Bahasa Inggris Dasar'], consentShareWithCompany: true, consentUpdatedAt: now, completionScore: 100, updatedAt: now, isSampleData: true },
    { id: 'PRF-SMP02', userId: 'USR-SMP02', fullName: 'Budi Santoso', email: 'budi.santoso@contoh.gcc.id', phone: '081234560102', graduationYear: 2026, schoolOrigin: 'SMA Negeri 1 Subah', major: 'IPS', employmentStatus: 'Mencari Kerja', location: 'Subah, Batang', headline: 'Kandidat Administrasi & Pemasaran Digital', summary: 'Aktif berorganisasi di OSIS dan siap berkontribusi pada bidang administrasi perkantoran serta pemasaran digital.', skills: ['Digital Marketing', 'Desain Grafis', 'Microsoft Excel', 'Copywriting'], preferredCategories: ['Teknologi & Desain', 'Administrasi'], education: [{ school: 'SMA Negeri 1 Subah', degree: 'SMA - IPS', year: '2023–2026' }], experience: [{ title: 'Koordinator Media OSIS', company: 'SMA Negeri 1 Subah', period: '2024–2025', description: 'Mengelola publikasi media sosial sekolah.' }], languages: ['Bahasa Indonesia'], consentShareWithCompany: true, consentUpdatedAt: now, completionScore: 95, updatedAt: now, isSampleData: true },
    { id: 'PRF-SMP03', userId: 'USR-SMP03', fullName: 'Citra Dewi Lestari', email: 'citra.dewi@contoh.gcc.id', phone: '081234560103', graduationYear: 2024, schoolOrigin: 'SMA Negeri 1 Subah', major: 'MIPA', employmentStatus: 'Kuliah', location: 'Semarang', headline: 'Mahasiswa Sistem Informasi & Kontributor Alumni', summary: 'Melanjutkan studi di bidang teknologi informasi sekaligus mengembangkan portofolio web.', skills: ['HTML & CSS', 'Desain Grafis', 'Komunikasi Kerja'], preferredCategories: ['Teknologi & Desain'], education: [{ school: 'SMA Negeri 1 Subah', degree: 'SMA - MIPA', year: '2021–2024' }], experience: [], languages: ['Bahasa Indonesia', 'Bahasa Inggris'], consentShareWithCompany: false, completionScore: 80, updatedAt: now, isSampleData: true },
    { id: 'PRF-SMP04', userId: 'USR-SMP04', fullName: 'Dimas Pratama', email: 'dimas.pratama@contoh.gcc.id', phone: '081234560104', graduationYear: 2025, schoolOrigin: 'SMA Negeri 1 Subah', major: 'IPS', employmentStatus: 'Wirausaha', currentCompany: 'Subah Coffee & Roastery', currentPosition: 'Pemilik', location: 'Subah, Batang', headline: 'Wirausaha muda bidang F&B dan pemasaran lokal', summary: 'Membangun usaha kopi lokal dengan strategi konten digital dan manajemen stok.', skills: ['Digital Marketing', 'Administrasi Gudang', 'Copywriting'], preferredCategories: ['Wirausaha', 'Logistik'], education: [{ school: 'SMA Negeri 1 Subah', degree: 'SMA - IPS', year: '2022–2025' }], experience: [{ title: 'Pemilik', company: 'Subah Coffee & Roastery', period: '2025–Sekarang', description: 'Pengelolaan operasional dan pemasaran digital.' }], languages: ['Bahasa Indonesia'], consentShareWithCompany: true, consentUpdatedAt: now, completionScore: 95, updatedAt: now, isSampleData: true },
    { id: 'PRF-SMP05', userId: 'USR-SMP05', fullName: 'Eko Wijaya', email: 'eko.wijaya@contoh.gcc.id', phone: '081234560105', graduationYear: 2026, schoolOrigin: 'SMK Mitra Subah', major: 'TJKT', employmentStatus: 'Pelatihan', location: 'Batang', headline: 'Peserta pelatihan jaringan dan administrasi data', summary: '', skills: ['Microsoft Excel'], preferredCategories: ['Manufaktur'], education: [{ school: 'SMK Mitra Subah', degree: 'SMK - TJKT', year: '2023–2026' }], experience: [], languages: ['Bahasa Indonesia'], consentShareWithCompany: true, completionScore: 60, updatedAt: now, isSampleData: true },
  ];
  const sampleTrainings = [
    { id: 'TRN-SMP01', title: 'Pelatihan K3 & Quality Control Industri', category: 'Manufaktur', organizer: 'BKK SMAN 1 Subah x PT BIN', mode: 'Luring', location: 'Aula Ganesha SMAN 1 Subah', startDate: '2026-12-22', endDate: '2026-12-24', quota: 40, enrolledUserIds: ['USR-SMP01', 'USR-SMP05'], competencies: ['K3 Industri', 'Quality Control'], description: 'Pembekalan keselamatan kerja dan pengendalian mutu sebelum terjun ke kawasan industri.', status: 'open', createdAt: now, isSampleData: true },
    { id: 'TRN-SMP02', title: 'Bootcamp Digital Marketing & Desain Konten', category: 'Teknologi & Desain', organizer: 'GCC x CV Digital Pantura', mode: 'Hybrid', location: 'Lab Komputer & Zoom', startDate: '2027-01-08', endDate: '2027-01-12', quota: 30, enrolledUserIds: ['USR-SMP02', 'USR-SMP04'], competencies: ['Digital Marketing', 'Desain Grafis', 'Copywriting'], description: 'Praktik pembuatan konten promosi, manajemen media sosial, dan portofolio kreatif.', status: 'open', createdAt: now, isSampleData: true },
    { id: 'TRN-SMP03', title: 'Workshop Microsoft Excel untuk Administrasi & Gudang', category: 'Administrasi', organizer: 'BKK SMAN 1 Subah', mode: 'Luring', location: 'Lab Komputer 2', startDate: '2027-01-18', endDate: '2027-01-19', quota: 35, enrolledUserIds: ['USR-SMP01', 'USR-SMP02', 'USR-SMP05'], competencies: ['Microsoft Excel', 'Administrasi Gudang'], description: 'Pelatihan rumus kerja, pivot table, dan pencatatan inventaris.', status: 'open', createdAt: now, isSampleData: true },
  ];
  const sampleJobs = [
    { id: 'JOB-SMP01', companyId: 'CMP-SMP01', companyName: 'PT Batang Industrial Nusantara', title: 'Operator Quality Control Junior', category: 'Manufaktur', location: 'Kawasan Industri Terpadu Batang', employmentType: 'Penuh Waktu', salaryRange: 'Rp 2.700.000 – Rp 3.200.000', deadline: '2027-01-20', quota: 10, description: 'Melakukan pengecekan standar kualitas produk harian dan pelaporan shift.', requirements: ['Lulusan SMA/SMK sederajat', 'Teliti dan bersedia kerja shift', 'Menguasai dasar Excel'], requiredCompetencies: ['Quality Control', 'K3 Industri', 'Microsoft Excel'], schoolTargets: ['SMA Negeri 1 Subah', 'SMK Mitra Subah'], status: 'open', createdAt: now, isSampleData: true },
    { id: 'JOB-SMP02', companyId: 'CMP-SMP02', companyName: 'CV Digital Pantura Kreatif', title: 'Social Media & Content Specialist', category: 'Teknologi & Desain', location: 'Pekalongan / Hybrid', employmentType: 'Penuh Waktu', salaryRange: 'Rp 2.500.000 – Rp 3.500.000', deadline: '2027-01-15', quota: 3, description: 'Merencanakan kalender konten, desain visual promosi, dan copywriting UMKM.', requirements: ['Memiliki portofolio desain atau konten', 'Kreatif dan komunikatif'], requiredCompetencies: ['Digital Marketing', 'Desain Grafis', 'Copywriting'], schoolTargets: ['SMA Negeri 1 Subah'], status: 'open', createdAt: now, isSampleData: true },
    { id: 'JOB-SMP03', companyId: 'CMP-SMP03', companyName: 'PT Subah Agro Mandiri', title: 'Staf Administrasi Gudang & Logistik', category: 'Administrasi', location: 'Subah, Batang', employmentType: 'Kontrak', salaryRange: 'Rp 2.400.000 – Rp 2.800.000', deadline: '2027-01-28', quota: 4, description: 'Pencatatan arus barang masuk/keluar serta penyusunan laporan stok mingguan.', requirements: ['Menguasai Microsoft Excel', 'Domisili sekitar Subah'], requiredCompetencies: ['Administrasi Gudang', 'Microsoft Excel', 'Logistik Dasar'], schoolTargets: ['SMA Negeri 1 Subah'], status: 'pending', createdAt: now, isSampleData: true },
  ];
  const sampleApps = [
    { id: 'APP-SMP01', jobId: 'JOB-SMP01', jobTitle: 'Operator Quality Control Junior', companyId: 'CMP-SMP01', companyName: 'PT Batang Industrial Nusantara', userId: 'USR-SMP01', applicantName: 'Anisa Rahmawati', applicantMajor: 'MIPA', applicantYear: 2025, stage: 'Diterima', notes: 'Nilai tes kompetensi sangat baik.', consentGranted: true, matchScore: 100, submittedAt: '2026-12-01T09:00:00.000Z', updatedAt: now, isSampleData: true },
    { id: 'APP-SMP02', jobId: 'JOB-SMP02', jobTitle: 'Social Media & Content Specialist', companyId: 'CMP-SMP02', companyName: 'CV Digital Pantura Kreatif', userId: 'USR-SMP02', applicantName: 'Budi Santoso', applicantMajor: 'IPS', applicantYear: 2026, stage: 'Wawancara', notes: 'Diundang wawancara tahap akhir.', consentGranted: true, matchScore: 100, submittedAt: '2026-12-05T10:30:00.000Z', updatedAt: now, isSampleData: true },
    { id: 'APP-SMP03', jobId: 'JOB-SMP01', jobTitle: 'Operator Quality Control Junior', companyId: 'CMP-SMP01', companyName: 'PT Batang Industrial Nusantara', userId: 'USR-SMP05', applicantName: 'Eko Wijaya', applicantMajor: 'TJKT', applicantYear: 2026, stage: 'Seleksi Administrasi', notes: 'Menunggu hasil pelatihan K3.', consentGranted: true, matchScore: 33, submittedAt: '2026-12-10T11:00:00.000Z', updatedAt: now, isSampleData: true },
  ];
  const sampleInterviews = [
    { id: 'INT-SMP01', applicationId: 'APP-SMP02', jobId: 'JOB-SMP02', jobTitle: 'Social Media & Content Specialist', companyId: 'CMP-SMP02', companyName: 'CV Digital Pantura Kreatif', userId: 'USR-SMP02', candidateName: 'Budi Santoso', scheduledDate: '2026-12-23', scheduledTime: '09:30', mode: 'Daring (Video)', locationOrLink: 'https://meet.google.com/contoh-gcc', instructions: 'Siapkan portofolio 3 karya terbaik dan berpakaian rapi.', rsvpStatus: 'Diterima', createdAt: now, isSampleData: true },
  ];
  const sampleCerts = [
    { id: 'CRT-SMP01', certNumber: 'GCC-CERT-2026-0001', userId: 'USR-SMP01', holderName: 'Anisa Rahmawati', title: 'Sertifikasi K3 Dasar & Quality Control Industri', category: 'Kompetensi', issuer: 'BKK SMA Negeri 1 Subah', issueDate: '2026-12-12', competencies: ['K3 Industri', 'Quality Control'], status: 'valid', verificationHash: crypto.createHash('sha256').update('GCC-CERT-2026-0001|Anisa Rahmawati').digest('hex').slice(0, 16).toUpperCase(), createdAt: now, isSampleData: true },
    { id: 'CRT-SMP02', certNumber: 'GCC-CERT-2026-0002', userId: 'USR-SMP02', holderName: 'Budi Santoso', title: 'Pelatihan Digital Marketing & Desain Konten UMKM', category: 'Pelatihan', issuer: 'BKK SMA Negeri 1 Subah', issueDate: '2026-12-14', competencies: ['Digital Marketing', 'Desain Grafis'], status: 'valid', verificationHash: crypto.createHash('sha256').update('GCC-CERT-2026-0002|Budi Santoso').digest('hex').slice(0, 16).toUpperCase(), createdAt: now, isSampleData: true },
  ];
  const samplePortfolios = [
    { id: 'PRT-SMP01', userId: 'USR-SMP02', ownerName: 'Budi Santoso', title: 'Kampanye Digital Festival Literasi Sekolah', category: 'Desain & Konten', year: 2025, description: 'Perancangan poster, carousel edukasi, dan kalender konten Instagram yang meningkatkan partisipasi siswa.', skillsUsed: ['Desain Grafis', 'Copywriting', 'Digital Marketing'], projectUrl: 'https://example.com', featured: true, visibility: 'public', createdAt: now, isSampleData: true },
    { id: 'PRT-SMP02', userId: 'USR-SMP03', ownerName: 'Citra Dewi Lestari', title: 'Portal Direktori Alumni Sederhana', category: 'Pengembangan Web', year: 2025, description: 'Antarmuka web responsif untuk menampilkan kontak dan kisah sukses alumni lintas angkatan.', skillsUsed: ['HTML & CSS', 'Desain Grafis'], projectUrl: 'https://example.com', featured: true, visibility: 'public', createdAt: now, isSampleData: true },
  ];
  const sampleApprovals = [
    { id: 'APV-SMP01', entityType: 'company', entityId: 'CMP-SMP03', title: 'Verifikasi Mitra: PT Subah Agro Mandiri', requestedByName: 'Slamet Riyadi', summary: 'Pengajuan kemitraan BKK bidang agribisnis & logistik untuk rekrutmen lulusan 2026.', status: 'pending', createdAt: now, isSampleData: true },
    { id: 'APV-SMP02', entityType: 'job', entityId: 'JOB-SMP03', title: 'Publikasi Lowongan: Staf Administrasi Gudang', requestedByName: 'PT Subah Agro Mandiri', summary: 'Kebutuhan 4 staf administrasi kontrak untuk penempatan Subah, Batang.', status: 'pending', createdAt: now, isSampleData: true },
  ];
  const sampleReminders = [
    { id: 'RMD-SMP01', title: 'Follow-up Tracer Study Alumni Angkatan 2025', category: 'Tracer Study', dueDate: '2026-12-28', targetRole: 'admin_bkk', priority: 'Tinggi', status: 'active', message: 'Kirim pengingat pembaruan status pekerjaan untuk kelengkapan laporan keterserapan.', createdAt: now, isSampleData: true },
    { id: 'RMD-SMP02', title: 'Persiapan Ruang Aula untuk Pelatihan K3', category: 'Pelatihan', dueDate: '2026-12-21', targetRole: 'admin_bkk', priority: 'Sedang', status: 'active', message: 'Cek daftar hadir dan perangkat presentasi bersama narasumber industri.', createdAt: now, isSampleData: true },
  ];
  const sampleConsultations = [
    { id: 'CON-SMP01', userId: 'USR-SMP02', participantName: 'Budi Santoso', topic: 'Review Portofolio Sebelum Wawancara', category: 'Wawancara', preferredDate: '2026-12-22', preferredTime: '10:00', notes: 'Ingin membahas cara menjelaskan pengalaman OSIS kepada HR.', status: 'Dijadwalkan', createdAt: now, isSampleData: true },
  ];
  const sampleJourneys = [
    { id: 'JRN-SMP01', userId: 'USR-SMP01', date: '2026-12-01', type: 'Lamaran', title: 'Melamar Operator Quality Control Junior', description: 'PT Batang Industrial Nusantara', relatedId: 'APP-SMP01', createdAt: now, isSampleData: true },
    { id: 'JRN-SMP02', userId: 'USR-SMP01', date: '2026-12-12', type: 'Sertifikat', title: 'Meraih Sertifikat K3 Dasar & QC', description: 'No. GCC-CERT-2026-0001', relatedId: 'CRT-SMP01', createdAt: now, isSampleData: true },
    { id: 'JRN-SMP03', userId: 'USR-SMP01', date: '2026-12-15', type: 'Penempatan', title: 'Diterima Bekerja', description: 'Staf Quality Control di PT Batang Industrial Nusantara', relatedId: 'APP-SMP01', createdAt: now, isSampleData: true },
  ];

  db.users.push(...sampleUsers);
  db.companies.push(...sampleCompanies);
  db.profiles.push(...sampleProfiles);
  db.trainings.push(...sampleTrainings);
  db.jobs.push(...sampleJobs);
  db.applications.push(...sampleApps);
  db.interviews.push(...sampleInterviews);
  db.certificates.push(...sampleCerts);
  db.portfolios.push(...samplePortfolios);
  db.approvals.push(...sampleApprovals);
  db.reminders.push(...sampleReminders);
  db.consultations.push(...sampleConsultations);
  db.journey.push(...sampleJourneys);
  addNotification('all', 'Lowongan Baru Terbuka (Data Contoh)', 'Operator Quality Control Junior & Social Media Specialist siap dilamar.', 'lowongan', 'jobs');
  addAudit(actor, 'LOAD_SAMPLE', 'system', 'SAMPLE_DATA', 'Memuat dataset uji coba berlabel isSampleData untuk verifikasi modul.');
  invalidateCache(['dashboard:', 'public:']);
  persistDatabaseSync();
  return { added: true, message: 'Data uji coba berhasil dimuat dan diberi label Data Contoh.' };
}

function clearSampleDataset(actor: StoredUser) {
  const keep = (arr: any[]) => arr.filter((x) => !x.isSampleData);
  db.users = keep(db.users);
  db.profiles = keep(db.profiles);
  db.companies = keep(db.companies);
  db.trainings = keep(db.trainings);
  db.jobs = keep(db.jobs);
  db.applications = keep(db.applications);
  db.interviews = keep(db.interviews);
  db.certificates = keep(db.certificates);
  db.portfolios = keep(db.portfolios);
  db.approvals = keep(db.approvals);
  db.reminders = keep(db.reminders);
  db.consultations = keep(db.consultations);
  db.journey = keep(db.journey);
  addAudit(actor, 'CLEAR_SAMPLE', 'system', 'SAMPLE_DATA', 'Menghapus seluruh data uji coba berlabel isSampleData.');
  invalidateCache(['dashboard:', 'public:']);
  persistDatabaseSync();
  return { ok: true, message: 'Seluruh data uji coba telah dibersihkan.' };
}

// ---------------------------------------------------------------------------
// Express App Setup
// ---------------------------------------------------------------------------
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// HTTP security headers (iframe-compatible for AI Studio preview: no X-Frame-Options DENY)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  if (req.path.startsWith('/api/')) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
  }
  next();
});

app.use(express.json({ limit: '2mb' }));
app.use((err: any, _req: Request, res: Response, next: NextFunction) => {
  if (err && (err.type === 'entity.parse.failed' || err.type === 'entity.too.large')) {
    res.status(err.status || 400).json({ error: 'Format atau ukuran permintaan tidak valid.' });
    return;
  }
  next(err);
});
app.use(parseAuth);

// Lightweight health check (no internal details or secrets exposed)
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// Block legacy local-JSON API routes so broad public sharing relies strictly on Firestore Spark + hardened rules
app.use('/api', (req, res, next) => {
  if (
    req.path === '/health' ||
    (req.method === 'GET' && req.path === '/auth/status') ||
    req.path.startsWith('/ai/')
  ) {
    next();
    return;
  }
  res.status(410).json({
    error: 'Endpoint ini sudah dinonaktifkan karena aplikasi menggunakan Firebase Firestore dengan verifikasi aturan keamanan.',
  });
});

// --- AUTH STATUS (Firestore Spark Mode) ---
app.get('/api/auth/status', (_req, res) => {
  res.json({
    needsAdminSetup: false,
    authProvider: 'google',
    database: 'firestore-spark',
  });
});

app.post('/api/auth/bootstrap-admin', (req, res) => {
  if (!applyRateLimit(bootstrapLimiter, req, res)) return;
  const envPasscodeSet = Boolean(process.env.GCC_ADMIN_PASSCODE && process.env.GCC_ADMIN_PASSCODE.trim().length > 0);
  const hasAdmin = db.users.some((u) => u.role === 'super_admin' || u.role === 'admin_bkk');
  if (envPasscodeSet || hasAdmin) {
    res.status(409).json({ error: 'Akun administrator sudah terkonfigurasi.' });
    return;
  }
  const { fullName, email, password } = req.body || {};
  const normEmail = String(email || '').trim().toLowerCase();
  if (!fullName || !isValidEmail(normEmail)) {
    res.status(400).json({ error: 'Nama lengkap dan alamat email yang valid wajib diisi.' });
    return;
  }
  const pwCheck = validatePasswordStrength(password, 8);
  if (!pwCheck.valid) {
    res.status(400).json({ error: pwCheck.error });
    return;
  }
  const adminUser: StoredUser = {
    id: genId('USR'),
    email: normEmail,
    fullName: String(fullName).trim(),
    role: 'super_admin',
    passwordHash: hashPassword(String(password)),
    status: 'active',
    createdAt: new Date().toISOString(),
    lastLoginAt: new Date().toISOString(),
  };
  db.users.push(adminUser);
  addAudit(adminUser, 'BOOTSTRAP_ADMIN', 'users', adminUser.id, 'Setup pertama akun Super Administrator BKK.');
  persistDatabaseSync();
  const token = createSession(adminUser);
  res.status(201).json({ token, user: sanitizeUser(adminUser), permissions: db.rolePermissions[adminUser.role] });
});

app.post('/api/auth/register', (req, res) => {
  if (!applyRateLimit(registerLimiter, req, res)) return;
  const { fullName, email, username, password, phone, role, companyName, industry, city, schoolOrigin } = req.body || {};
  const normEmail = String(email || '').trim().toLowerCase();
  if (!fullName || !isValidEmail(normEmail)) {
    res.status(400).json({ error: 'Nama lengkap dan alamat email yang valid wajib diisi.' });
    return;
  }
  const pwCheck = validatePasswordStrength(password, 8);
  if (!pwCheck.valid) {
    res.status(400).json({ error: pwCheck.error });
    return;
  }
  const normUsername = normalizeUsername(username);
  if (normUsername) {
    if (!isValidUsername(normUsername)) {
      res.status(400).json({ error: 'Username harus 3–32 karakter (huruf kecil, angka, titik, garis bawah, atau strip).' });
      return;
    }
    if (db.users.some((u) => (u.username || '').toLowerCase() === normUsername)) {
      res.status(409).json({ error: 'Username tersebut sudah digunakan.' });
      return;
    }
  }
  if (db.users.some((u) => u.email && u.email.toLowerCase() === normEmail)) {
    res.status(409).json({ error: 'Email tersebut sudah terdaftar.' });
    return;
  }
  const allowedRole: UserRole = role === 'perusahaan' ? 'perusahaan' : 'peserta';
  const now = new Date().toISOString();
  const user: StoredUser = {
    id: genId('USR'),
    email: normEmail,
    ...(normUsername ? { username: normUsername } : {}),
    fullName: String(fullName).trim(),
    role: allowedRole,
    phone: String(phone || '').trim(),
    passwordHash: hashPassword(String(password)),
    status: 'active',
    createdAt: now,
    lastLoginAt: now,
  };

  if (allowedRole === 'perusahaan') {
    const compId = genId('CMP');
    user.companyId = compId;
    user.hrRole = 'hrd_manager';
    db.companies.unshift({
      id: compId,
      userId: user.id,
      name: String(companyName || fullName).trim(),
      industry: String(industry || 'Umum').trim(),
      city: String(city || 'Batang').trim(),
      address: String(city || 'Batang').trim(),
      website: '',
      contactName: user.fullName,
      contactEmail: user.email,
      contactPhone: user.phone || '',
      picPosition: 'HRD Manager',
      description: '',
      status: 'pending',
      partnershipStatus: 'Dalam Pengajuan',
      partnershipYear: new Date().getFullYear(),
      requiredCompetencies: [],
      legalityDocs: [],
      createdAt: now,
      updatedAt: now,
    });
    db.companyContacts.unshift({
      id: genId('CNT'),
      companyId: compId,
      name: user.fullName,
      position: 'HRD Manager',
      email: user.email,
      phone: user.phone || '',
      isPrimary: true,
      createdAt: now,
    });
    db.approvals.unshift({
      id: genId('APV'),
      entityType: 'company',
      entityId: compId,
      title: `Verifikasi Perusahaan: ${companyName || fullName}`,
      requestedByName: user.fullName,
      summary: `Pendaftaran perusahaan mitra baru (${industry || 'Umum'} - ${city || 'Batang'}).`,
      status: 'pending',
      createdAt: now,
    });
    addNotification('role:admin_bkk', 'Perusahaan Mitra Baru Mendaftar', `${companyName || fullName} menunggu verifikasi.`, 'pendaftaran', 'approval_center');
  } else {
    const rawSchool = schoolOrigin === undefined ? 'SMA Negeri 1 Subah' : String(schoolOrigin || '').trim().slice(0, 120);
    if (!rawSchool || rawSchool.toLowerCase() === 'lainnya') {
      res.status(400).json({ error: 'Asal sekolah wajib diisi secara lengkap.' });
      return;
    }
    const profile: any = {
      id: genId('PRF'),
      userId: user.id,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone || '',
      graduationYear: new Date().getFullYear(),
      schoolOrigin: rawSchool,
      major: 'MIPA',
      employmentStatus: 'Mencari Kerja',
      location: 'Subah, Batang',
      headline: '',
      summary: '',
      skills: [],
      preferredCategories: [],
      education: [{ school: rawSchool, degree: 'SMA', year: `${new Date().getFullYear()}` }],
      experience: [],
      languages: ['Bahasa Indonesia'],
      consentShareWithCompany: false,
      completionScore: 0,
      updatedAt: now,
    };
    profile.completionScore = computeProfileCompletion(profile);
    db.profiles.unshift(profile);
    addJourneyEvent(user.id, 'Pendaftaran', 'Akun GCC Dibuat', 'Selamat datang di Ganesha Career Center BKK SMA Negeri 1 Subah.');
    addNotification(user.id, 'Selamat Datang di GCC', 'Lengkapi profil karier Anda untuk rekomendasi pelatihan dan lowongan.', 'pendaftaran', 'career_profile');
  }

  db.users.push(user);
  addAudit(user, 'REGISTER', 'users', user.id, `Pendaftaran akun baru sebagai ${allowedRole}.`);
  invalidateCache(['dashboard:', 'public:']);
  persistDatabaseSync();
  const token = createSession(user);
  res.status(201).json({ token, user: sanitizeUser(user), permissions: db.rolePermissions[user.role] });
});

app.post('/api/auth/login', (req, res) => {
  if (!applyRateLimit(loginLimiter, req, res)) return;
  const { email, username, identifier, password } = req.body || {};
  const rawIdentifier = String(identifier || username || email || '').trim().toLowerCase();
  if (!rawIdentifier || !password) {
    res.status(400).json({ error: 'Username/email dan kata sandi wajib diisi.' });
    return;
  }
  const clientIp = getClientIp(req);
  const lockStatus = loginGuard.isLocked(clientIp, rawIdentifier);
  if (lockStatus.locked) {
    res.setHeader('Retry-After', String(lockStatus.retryAfterSec));
    res.status(429).json({ error: `Akun sementara dikunci karena terlalu banyak percobaan gagal. Coba lagi dalam ${Math.ceil(lockStatus.retryAfterSec / 60)} menit.` });
    return;
  }

  const envPass = process.env.GCC_ADMIN_PASSCODE?.trim();

  // Check optional env passcode override for admin
  if (envPass && (rawIdentifier === 'admin@gcc.id' || rawIdentifier === 'admin') && safeEqualString(String(password), envPass)) {
    let admin = db.users.find((u) => u.email === 'admin@gcc.id');
    if (!admin) {
      admin = {
        id: 'USR-ADMIN-ENV',
        email: 'admin@gcc.id',
        fullName: 'Administrator BKK',
        role: 'super_admin',
        passwordHash: hashPassword(crypto.randomBytes(16).toString('hex')),
        status: 'active',
        createdAt: new Date().toISOString(),
      };
      db.users.push(admin);
    }
    loginGuard.recordSuccess(clientIp, rawIdentifier);
    admin.lastLoginAt = new Date().toISOString();
    addAudit(admin, 'LOGIN', 'auth', admin.id, 'Masuk sebagai Administrator BKK.');
    persistDatabaseSync();
    const token = createSession(admin);
    res.json({ token, user: sanitizeUser(admin), permissions: db.rolePermissions[admin.role] });
    return;
  }

  const user = db.users.find(
    (u) =>
      (u.email && u.email.toLowerCase() === rawIdentifier) ||
      (u.username && u.username.toLowerCase() === rawIdentifier),
  );
  if (!user || !verifyPassword(String(password), user.passwordHash)) {
    const fail = loginGuard.recordFailure(clientIp, rawIdentifier);
    if (fail.locked) {
      addAudit(
        { id: 'SYSTEM', fullName: 'Sistem Keamanan', role: 'system' },
        'LOGIN_LOCKED',
        'auth',
        rawIdentifier.slice(0, 64),
        `Penguncian sementara setelah ${fail.attempts} percobaan login gagal dari ${clientIp}.`,
      );
      persistDatabaseSync();
      res.setHeader('Retry-After', String(fail.retryAfterSec));
      res.status(429).json({ error: `Terlalu banyak percobaan login gagal. Coba lagi dalam ${Math.ceil(fail.retryAfterSec / 60)} menit.` });
      return;
    }
    res.status(401).json({ error: 'Username/email atau kata sandi tidak sesuai.' });
    return;
  }
  if (user.status !== 'active') {
    res.status(403).json({ error: 'Akun Anda sedang ditangguhkan atau menunggu persetujuan.' });
    return;
  }
  loginGuard.recordSuccess(clientIp, rawIdentifier);
  user.lastLoginAt = new Date().toISOString();
  addAudit(user, 'LOGIN', 'auth', user.id, 'Pengguna berhasil masuk.');
  persistDatabaseSync();
  const token = createSession(user);
  res.json({ token, user: sanitizeUser(user), permissions: db.rolePermissions[user.role] });
});

app.post('/api/auth/logout', (req: AuthRequest, res) => {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    sessions.delete(header.slice(7).trim());
  }
  res.json({ ok: true });
});

// --- ADMIN PARTICIPANT ACCOUNTS & MANUAL PASSWORD RESET ---
app.get('/api/admin/participants', requireAuth, (req: AuthRequest, res) => {
  if (req.user!.role !== 'super_admin' && req.user!.role !== 'admin_bkk') {
    res.status(403).json({ error: 'Hanya Administrator BKK yang dapat mengelola akun peserta.' });
    return;
  }
  const q = String(req.query.q || '').trim().toLowerCase();
  const items = db.users
    .filter((u) => u.role === 'peserta')
    .map((u) => {
      const profile = db.profiles.find((p) => p.userId === u.id);
      return {
        ...sanitizeUser(u),
        schoolOrigin: profile?.schoolOrigin || 'SMA Negeri 1 Subah',
        major: profile?.major || '-',
        graduationYear: profile?.graduationYear || new Date().getFullYear(),
      };
    })
    .filter((u) => {
      if (!q) return true;
      return (
        u.fullName.toLowerCase().includes(q) ||
        (u.username || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        u.schoolOrigin.toLowerCase().includes(q) ||
        u.major.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  res.json({ items });
});

app.post('/api/admin/participants', requireAuth, (req: AuthRequest, res) => {
  if (req.user!.role !== 'super_admin' && req.user!.role !== 'admin_bkk') {
    res.status(403).json({ error: 'Hanya Administrator BKK yang dapat mendaftarkan akun peserta.' });
    return;
  }
  const b = req.body || {};
  const fullName = String(b.fullName || '').trim();
  const username = normalizeUsername(b.username);
  const email = String(b.email || '').trim().toLowerCase();
  const password = String(b.password || '');
  if (!fullName || !username) {
    res.status(400).json({ error: 'Nama lengkap dan username wajib diisi.' });
    return;
  }
  if (email && !isValidEmail(email)) {
    res.status(400).json({ error: 'Format alamat email tidak valid.' });
    return;
  }
  const pwCheck = validatePasswordStrength(password, 8);
  if (!pwCheck.valid) {
    res.status(400).json({ error: pwCheck.error });
    return;
  }
  if (!isValidUsername(username)) {
    res.status(400).json({ error: 'Username harus 3–32 karakter (huruf kecil, angka, titik, garis bawah, atau strip).' });
    return;
  }
  if (
    db.users.some(
      (u) =>
        (u.username || '').toLowerCase() === username ||
        (u.email && u.email.toLowerCase() === username),
    )
  ) {
    res.status(409).json({ error: 'Username tersebut sudah terdaftar.' });
    return;
  }
  if (email && db.users.some((u) => u.email && u.email.toLowerCase() === email)) {
    res.status(409).json({ error: 'Email tersebut sudah terdaftar.' });
    return;
  }
  const resolvedSchool = b.schoolOrigin === undefined ? 'SMA Negeri 1 Subah' : String(b.schoolOrigin || '').trim().slice(0, 120);
  if (!resolvedSchool || resolvedSchool.toLowerCase() === 'lainnya') {
    res.status(400).json({ error: 'Asal sekolah wajib diisi secara lengkap.' });
    return;
  }
  const now = new Date().toISOString();
  const gradYear = Number(b.graduationYear) || new Date().getFullYear();
  const newUser: StoredUser = {
    id: genId('USR'),
    email,
    username,
    fullName,
    role: 'peserta',
    phone: String(b.phone || '').trim(),
    passwordHash: hashPassword(password),
    status: 'active', // Directly active without approval
    createdAt: now,
  };
  const profile: any = {
    id: genId('PRF'),
    userId: newUser.id,
    fullName: newUser.fullName,
    email: newUser.email,
    phone: newUser.phone || '',
    graduationYear: gradYear,
    schoolOrigin: resolvedSchool,
    major: String(b.major || 'MIPA').trim(),
    employmentStatus: 'Mencari Kerja',
    location: 'Subah, Batang',
    headline: '',
    summary: '',
    skills: [],
    preferredCategories: [],
    education: [{ school: resolvedSchool, degree: 'SMA', year: `${gradYear}` }],
    experience: [],
    languages: ['Bahasa Indonesia'],
    consentShareWithCompany: false,
    completionScore: 0,
    updatedAt: now,
  };
  profile.completionScore = computeProfileCompletion(profile);
  db.users.push(newUser);
  db.profiles.unshift(profile);
  addJourneyEvent(newUser.id, 'Pendaftaran', 'Akun Peserta Diaktifkan Admin', 'Akun langsung aktif dan siap digunakan untuk pelatihan maupun lowongan kerja.');
  addNotification(newUser.id, 'Akun Peserta Aktif', 'Anda sudah dapat masuk untuk mengikuti pelatihan dan melamar pekerjaan.', 'pendaftaran', 'trainings');
  addAudit(req.user!, 'CREATE', 'users', newUser.id, `Mendaftarkan akun peserta aktif langsung (${newUser.username}).`);
  invalidateCache(['dashboard:', 'public:']);
  persistDatabaseSync();
  res.status(201).json({
    ...sanitizeUser(newUser),
    schoolOrigin: profile.schoolOrigin,
    major: profile.major,
    graduationYear: profile.graduationYear,
  });
});

app.post('/api/admin/users/:id/reset-password', requireAuth, (req: AuthRequest, res) => {
  if (req.user!.role !== 'super_admin' && req.user!.role !== 'admin_bkk') {
    res.status(403).json({ error: 'Hanya Administrator BKK yang dapat mereset kata sandi.' });
    return;
  }
  const target = db.users.find((u) => u.id === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'Akun pengguna tidak ditemukan.' });
    return;
  }
  if (req.user!.role !== 'super_admin' && target.role === 'super_admin') {
    res.status(403).json({ error: 'Tidak memiliki izin untuk mereset kata sandi Super Admin.' });
    return;
  }
  const newPassword = String(req.body?.newPassword || '');
  const pwCheck = validatePasswordStrength(newPassword, 8);
  if (!pwCheck.valid) {
    res.status(400).json({ error: pwCheck.error });
    return;
  }
  target.passwordHash = hashPassword(newPassword);
  if (target.role === 'peserta' && target.status === 'pending') {
    target.status = 'active';
  }
  revokeUserSessions(target.id);
  addNotification(target.id, 'Kata Sandi Diperbarui', 'Administrator BKK telah mereset kata sandi akun Anda.', 'keamanan', 'dashboard');
  addAudit(req.user!, 'RESET_PASSWORD', 'users', target.id, `Mereset kata sandi akun ${target.username || target.email || target.fullName}.`);
  persistDatabaseSync();
  res.json({ ok: true, id: target.id, username: target.username, status: target.status });
});

app.get('/api/auth/me', requireAuth, (req: AuthRequest, res) => {
  res.json({ user: sanitizeUser(req.user!), permissions: db.rolePermissions[req.user!.role] });
});

// --- PUBLIC ENDPOINTS (NO PII) ---
app.get('/api/public/overview', (_req, res) => {
  const cached = getCache<any>('public:overview');
  if (cached) {
    res.json({ ...cached, cached: true });
    return;
  }
  const openJobs = db.jobs.filter((j) => j.status === 'open').slice(0, 6);
  const openTrainings = db.trainings
    .filter((t) => t.status === 'open' || t.status === 'ongoing')
    .slice(0, 6)
    .map((t) => maskTrainingForViewer(t, null));
  const publicPortfolios = db.portfolios.filter((p) => p.visibility === 'public').slice(0, 6);
  const data = {
    stats: {
      participants: db.profiles.length,
      companies: db.companies.filter((c) => c.status === 'verified').length,
      openJobs: db.jobs.filter((j) => j.status === 'open').length,
      certificates: db.certificates.filter((c) => c.status === 'valid').length,
    },
    jobs: openJobs,
    trainings: openTrainings,
    portfolios: publicPortfolios,
    faqs: db.faqs,
    siteSettings: resolveSiteSettings(db.siteSettings),
    cachedAt: new Date().toISOString(),
  };
  setCache('public:overview', data);
  res.json(data);
});

// --- SITE SETTINGS (Customizable Initial Dashboard, Logo & Descriptions) ---
app.get('/api/public/site-settings', (_req, res) => {
  const cached = getCache<SiteSettings>('public:site-settings');
  if (cached) {
    res.json({ settings: cached, cached: true });
    return;
  }
  const settings = resolveSiteSettings(db.siteSettings);
  setCache('public:site-settings', settings);
  res.json({ settings });
});

app.put('/api/admin/site-settings', requireAuth, (req: AuthRequest, res) => {
  if (req.user!.role !== 'super_admin' && req.user!.role !== 'admin_bkk') {
    res.status(403).json({ error: 'Hanya Administrator BKK yang dapat mengubah tampilan dashboard dan logo.' });
    return;
  }
  const result = sanitizeSiteSettingsInput(req.body, db.siteSettings, req.user!.fullName);
  if (result.error || !result.settings) {
    res.status(400).json({ error: result.error || 'Pengaturan tampilan tidak valid.' });
    return;
  }
  db.siteSettings = result.settings;
  addAudit(
    req.user!,
    'UPDATE_SITE_SETTINGS',
    'site_settings',
    'BRANDING',
    `Memperbarui tampilan dashboard awal, deskripsi, atau logo (${result.settings.brandName}).`,
  );
  invalidateCache(['public:', 'dashboard:']);
  persistDatabaseSync();
  res.json({ settings: result.settings });
});

app.post('/api/admin/site-settings/reset', requireAuth, (req: AuthRequest, res) => {
  if (req.user!.role !== 'super_admin' && req.user!.role !== 'admin_bkk') {
    res.status(403).json({ error: 'Hanya Administrator BKK yang dapat mereset tampilan dashboard.' });
    return;
  }
  db.siteSettings = {
    ...DEFAULT_SITE_SETTINGS,
    updatedAt: new Date().toISOString(),
    updatedBy: req.user!.fullName,
  };
  addAudit(
    req.user!,
    'RESET_SITE_SETTINGS',
    'site_settings',
    'BRANDING',
    'Mengembalikan logo dan teks dashboard awal ke pengaturan bawaan.',
  );
  invalidateCache(['public:', 'dashboard:']);
  persistDatabaseSync();
  res.json({ settings: db.siteSettings });
});

app.get('/api/public/verify/:certNo', (req, res) => {
  if (!applyRateLimit(publicVerifyLimiter, req, res)) return;
  const code = String(req.params.certNo || '').trim().toUpperCase();
  if (!code) {
    res.status(400).json({ valid: false, message: 'Nomor sertifikat wajib diisi.' });
    return;
  }
  const cert = db.certificates.find((c) => String(c.certNumber || '').toUpperCase() === code);
  if (!cert) {
    res.status(404).json({ valid: false, message: 'Nomor sertifikat tidak ditemukan dalam basis data resmi GCC.' });
    return;
  }
  res.json({
    valid: cert.status === 'valid',
    certNumber: cert.certNumber,
    holderName: cert.holderName,
    title: cert.title,
    category: cert.category,
    issuer: cert.issuer,
    issueDate: cert.issueDate,
    competencies: cert.competencies || [],
    status: cert.status,
    verificationHash: cert.verificationHash,
  });
});

// --- DASHBOARD ---
app.get('/api/dashboard/summary', requireAuth, (req: AuthRequest, res) => {
  const summary = buildDashboardSummary({
    year: String(req.query.year || 'all'),
    month: String(req.query.month || 'all'),
    status: String(req.query.status || 'all'),
    category: String(req.query.category || 'all'),
    school: String(req.query.school || 'all'),
  });
  const unread = db.notifications.filter((n) => {
    const targeted = n.userId === 'all' || n.userId === req.user!.id || n.userId === `role:${req.user!.role}`;
    return targeted && !(n.isReadBy || []).includes(req.user!.id);
  }).length;
  const role = req.user!.role;
  const isAdmin = role === 'super_admin' || role === 'admin_bkk';
  const scopedInterviews = isAdmin
    ? db.interviews.slice(0, 6)
    : role === 'perusahaan'
      ? db.interviews.filter((iv) => iv.companyId === req.user!.companyId).slice(0, 6)
      : role === 'peserta'
        ? db.interviews.filter((iv) => iv.userId === req.user!.id).slice(0, 6)
        : db.interviews.slice(0, 6);
  const roleReminders = db.reminders
    .filter((r) => r.status === 'active' && r.targetRole === `role:${role}`)
    .slice(0, 3)
    .map((r) => ({ id: r.id, title: r.title, date: r.dueDate, type: 'Pengingat', module: 'reminders' }));
  const calendarEvents = [
    ...(summary.calendarEvents || []),
    ...scopedInterviews.map((iv) => ({
      id: iv.id,
      title: `Wawancara: ${iv.jobTitle}`,
      date: iv.scheduledDate,
      type: 'Wawancara',
      module: 'interviews',
    })),
    ...roleReminders,
  ]
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
    .slice(0, 10);

  res.json({
    ...summary,
    recentActivities: isAdmin ? db.auditLogs.slice(0, 8) : [],
    calendarEvents,
    totals: { ...summary.totals, unreadNotifications: unread },
  });
});

// --- GLOBAL SEARCH (Role-scoped, zero sensitive leaks) ---
app.get('/api/search', requireAuth, (req: AuthRequest, res) => {
  if (!applyRateLimit(searchLimiter, req, res, `search:${req.user!.id}`)) return;
  const q = String(req.query.q || '').trim().toLowerCase();
  if (!q) {
    res.json({ results: [] });
    return;
  }
  const role = req.user!.role;
  const isStaff = role === 'super_admin' || role === 'admin_bkk' || role === 'konselor';
  const results: Array<{ id: string; type: string; title: string; subtitle: string; module: ModuleKey }> = [];

  if (isStaff) {
    for (const p of db.profiles) {
      if (String(p.fullName).toLowerCase().includes(q) || String(p.phone || '').toLowerCase().includes(q) || String(p.major || '').toLowerCase().includes(q)) {
        results.push({ id: p.id, type: 'Peserta/Alumni', title: p.fullName, subtitle: `${p.schoolOrigin} · ${p.graduationYear} · ${p.employmentStatus}`, module: 'career_profile' });
      }
    }
  }
  for (const j of db.jobs) {
    if (String(j.title).toLowerCase().includes(q) || String(j.companyName).toLowerCase().includes(q) || String(j.category).toLowerCase().includes(q)) {
      results.push({ id: j.id, type: 'Lowongan', title: j.title, subtitle: `${j.companyName} · ${j.location}`, module: 'jobs' });
    }
  }
  for (const t of db.trainings) {
    if (String(t.title).toLowerCase().includes(q) || String(t.category).toLowerCase().includes(q)) {
      results.push({ id: t.id, type: 'Pelatihan', title: t.title, subtitle: `${t.mode} · ${t.startDate}`, module: 'trainings' });
    }
  }
  for (const c of db.companies) {
    if (String(c.name).toLowerCase().includes(q) || String(c.industry).toLowerCase().includes(q)) {
      results.push({ id: c.id, type: 'Perusahaan', title: c.name, subtitle: `${c.industry} · ${c.city}`, module: 'company_portal' });
    }
  }
  for (const cert of db.certificates) {
    const canSeeHolder = isStaff || cert.userId === req.user!.id;
    if (!canSeeHolder) continue;
    if (String(cert.certNumber).toLowerCase().includes(q) || String(cert.title).toLowerCase().includes(q) || String(cert.holderName).toLowerCase().includes(q)) {
      results.push({ id: cert.id, type: 'Sertifikat', title: `${cert.certNumber} — ${cert.title}`, subtitle: cert.holderName, module: 'certificates' });
    }
  }
  res.json({ results: results.slice(0, 20) });
});

// --- PROFILES (Module 1 & 2) ---
app.get('/api/profiles/me', requireAuth, (req: AuthRequest, res) => {
  let profile = db.profiles.find((p) => p.userId === req.user!.id);
  if (!profile) {
    const now = new Date().toISOString();
    profile = {
      id: genId('PRF'),
      userId: req.user!.id,
      fullName: req.user!.fullName,
      email: req.user!.email,
      phone: req.user!.phone || '',
      graduationYear: new Date().getFullYear(),
      schoolOrigin: 'SMA Negeri 1 Subah',
      major: 'MIPA',
      employmentStatus: 'Mencari Kerja',
      location: 'Subah, Batang',
      headline: '',
      summary: '',
      skills: [],
      preferredCategories: [],
      education: [{ school: 'SMA Negeri 1 Subah', degree: 'SMA', year: String(new Date().getFullYear()) }],
      experience: [],
      languages: ['Bahasa Indonesia'],
      consentShareWithCompany: false,
      completionScore: 0,
      updatedAt: now,
    };
    profile.completionScore = computeProfileCompletion(profile);
    db.profiles.unshift(profile);
    persistDatabaseSync();
  }
  const normalizedDocs = normalizeParticipantDocs(profile.documents);
  res.json({
    ...profile,
    documents: normalizedDocs,
    requiredDocsComplete: hasRequiredParticipantDocs(normalizedDocs),
  });
});

app.get('/api/profiles/me/documents', requireAuth, (req: AuthRequest, res) => {
  const profile = db.profiles.find((p) => p.userId === req.user!.id);
  const documents = normalizeParticipantDocs(profile?.documents);
  res.json({
    documents,
    requiredDocsComplete: hasRequiredParticipantDocs(documents),
  });
});

app.put('/api/profiles/me/documents', requireAuth, (req: AuthRequest, res) => {
  let profile = db.profiles.find((p) => p.userId === req.user!.id);
  const now = new Date().toISOString();
  if (!profile) {
    profile = {
      id: genId('PRF'),
      userId: req.user!.id,
      fullName: req.user!.fullName,
      email: req.user!.email || '',
      phone: req.user!.phone || '',
      graduationYear: new Date().getFullYear(),
      schoolOrigin: 'SMA Negeri 1 Subah',
      major: 'MIPA',
      employmentStatus: 'Mencari Kerja',
      location: 'Subah, Batang',
      headline: '',
      summary: '',
      skills: [],
      preferredCategories: [],
      education: [{ school: 'SMA Negeri 1 Subah', degree: 'SMA', year: String(new Date().getFullYear()) }],
      experience: [],
      languages: ['Bahasa Indonesia'],
      consentShareWithCompany: false,
      completionScore: 0,
      updatedAt: now,
    };
    db.profiles.unshift(profile);
  }
  const b = req.body?.documents || req.body || {};
  const rejectBad = (label: string) => {
    res.status(400).json({ error: `${label} harus berformat PNG, JPG, WebP, atau PDF (maks. 1,8 MB).` });
  };
  if (b.ijazah && !validateDocumentFile(b.ijazah, false)) { rejectBad('Ijazah'); return; }
  if (b.ktp && !validateDocumentFile(b.ktp, false)) { rejectBad('KTP'); return; }
  if (b.fotoMerah && !validateDocumentFile(b.fotoMerah, true)) {
    res.status(400).json({ error: 'Foto background merah harus berformat PNG, JPG, atau WebP (maks. 1,8 MB).' });
    return;
  }
  if (b.bpjsKesehatan && !validateDocumentFile(b.bpjsKesehatan, false)) { rejectBad('BPJS Kesehatan'); return; }
  if (b.bpjsKetenagakerjaan && !validateDocumentFile(b.bpjsKetenagakerjaan, false)) { rejectBad('BPJS Ketenagakerjaan'); return; }
  if (b.npwp && !validateDocumentFile(b.npwp, false)) { rejectBad('NPWP'); return; }

  const nextDocs = normalizeParticipantDocs(b);
  profile.documents = nextDocs;
  if (!profile.photoDataUrl && nextDocs.fotoMerah?.dataUrl) {
    profile.photoDataUrl = nextDocs.fotoMerah.dataUrl;
  }
  profile.updatedAt = now;
  profile.completionScore = computeProfileCompletion(profile);
  const complete = hasRequiredParticipantDocs(nextDocs);
  addAudit(
    req.user!,
    'UPDATE_DOCUMENTS',
    'profiles',
    profile.id,
    `Memperbarui dokumen peserta (wajib lengkap: ${complete ? 'Ya' : 'Belum'}, sertifikat pelatihan: ${nextDocs.trainingCertificates.length}).`,
  );
  persistDatabaseSync();
  res.json({ documents: nextDocs, requiredDocsComplete: complete });
});

app.get('/api/profiles/:id/documents', requireAuth, (req: AuthRequest, res) => {
  if (!applyRateLimit(docDownloadLimiter, req, res, `doc:${req.user!.id}`)) return;
  const profile = db.profiles.find((p) => p.id === req.params.id || p.userId === req.params.id);
  if (!profile) { res.status(404).json({ error: 'Profil tidak ditemukan.' }); return; }
  const isOwner = profile.userId === req.user!.id;
  const isAdmin = req.user!.role === 'super_admin' || req.user!.role === 'admin_bkk';
  if (!isOwner && !isAdmin) {
    res.status(403).json({ error: 'Tidak memiliki izin untuk mengakses dokumen pribadi ini.' });
    return;
  }
  const documents = normalizeParticipantDocs(profile.documents);
  if (!isOwner && isAdmin) {
    addAudit(req.user!, 'VIEW_DOCUMENTS', 'profiles', profile.id, `Membuka berkas unggahan peserta ${profile.fullName}.`);
    persistDatabaseSync();
  }
  res.json({
    owner: {
      id: profile.id,
      userId: profile.userId,
      fullName: profile.fullName,
      email: profile.email,
      schoolOrigin: profile.schoolOrigin,
      major: profile.major,
      graduationYear: profile.graduationYear,
    },
    documents,
    docsMeta: buildDocsMeta(documents),
    requiredDocsComplete: hasRequiredParticipantDocs(documents),
  });
});

app.get('/api/admin/profiles/:id/documents/file/:docKey', requireAuth, (req: AuthRequest, res) => {
  if (!applyRateLimit(docDownloadLimiter, req, res, `doc:${req.user!.id}`)) return;
  const profile = db.profiles.find((p) => p.id === req.params.id || p.userId === req.params.id);
  if (!profile) { res.status(404).json({ error: 'Profil peserta tidak ditemukan.' }); return; }
  const isOwner = profile.userId === req.user!.id;
  const isAdmin = req.user!.role === 'super_admin' || req.user!.role === 'admin_bkk';
  if (!isOwner && !isAdmin) {
    res.status(403).json({ error: 'Tidak memiliki izin mengunduh dokumen ini.' });
    return;
  }
  const documents = normalizeParticipantDocs(profile.documents);
  const docKey = String(req.params.docKey || '');
  const simpleSlots: Record<string, { file: any; label: string }> = {
    ijazah: { file: documents.ijazah, label: 'Ijazah' },
    ktp: { file: documents.ktp, label: 'KTP' },
    fotoMerah: { file: documents.fotoMerah, label: 'Foto-Background-Merah' },
    bpjsKesehatan: { file: documents.bpjsKesehatan, label: 'BPJS-Kesehatan' },
    bpjsKetenagakerjaan: { file: documents.bpjsKetenagakerjaan, label: 'BPJS-Ketenagakerjaan' },
    npwp: { file: documents.npwp, label: 'NPWP' },
  };
  let targetFile: any = null;
  let docLabel = '';
  if (Object.prototype.hasOwnProperty.call(simpleSlots, docKey)) {
    targetFile = simpleSlots[docKey].file;
    docLabel = simpleSlots[docKey].label;
  } else if (docKey.startsWith('cert-')) {
    const certId = docKey.slice(5);
    const cert = documents.trainingCertificates.find((c: any) => c.id === certId);
    if (cert) {
      targetFile = cert;
      docLabel = `Sertifikat-${cert.name}`;
    }
  } else {
    res.status(400).json({ error: 'Jenis dokumen tidak valid.' });
    return;
  }
  if (!targetFile?.dataUrl) {
    res.status(404).json({ error: 'Dokumen belum diunggah oleh peserta.' });
    return;
  }
  const decoded = decodeSafeDocumentDataUrl(targetFile.dataUrl);
  if (!decoded) {
    res.status(400).json({ error: 'Format dokumen tidak valid atau tidak didukung.' });
    return;
  }
  const safeParticipant = sanitizeSegment(profile.fullName, 'peserta', 32);
  const filename = sanitizeDownloadFilename(targetFile.fileName, decoded.mimeType, `${safeParticipant}_${docLabel}`);
  addAudit(req.user!, 'DOWNLOAD_DOCUMENT', 'profiles', profile.id, `Mengunduh dokumen ${docLabel} milik ${profile.fullName}.`);
  persistDatabaseSync();
  res.setHeader('Content-Type', decoded.mimeType);
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"; filename*=UTF-8''${encodeURIComponent(filename)}`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  res.send(decoded.buffer);
});

app.get('/api/admin/profiles/:id/documents/zip', requireAuth, (req: AuthRequest, res) => {
  if (!applyRateLimit(docDownloadLimiter, req, res, `doc:${req.user!.id}`)) return;
  const profile = db.profiles.find((p) => p.id === req.params.id || p.userId === req.params.id);
  if (!profile) { res.status(404).json({ error: 'Profil peserta tidak ditemukan.' }); return; }
  const isOwner = profile.userId === req.user!.id;
  const isAdmin = req.user!.role === 'super_admin' || req.user!.role === 'admin_bkk';
  if (!isOwner && !isAdmin) {
    res.status(403).json({ error: 'Tidak memiliki izin mengunduh arsip berkas peserta ini.' });
    return;
  }
  const documents = normalizeParticipantDocs(profile.documents);
  const docEntries = buildParticipantDocEntries(profile.fullName || 'peserta', documents);
  if (docEntries.length === 0) {
    res.status(404).json({ error: 'Belum ada berkas yang diunggah oleh peserta ini.' });
    return;
  }
  const zipBuffer = createZipBuffer(
    docEntries.map((entry) => ({ name: entry.archivePath, data: entry.buffer })),
  );
  const safeParticipant = sanitizeSegment(profile.fullName, 'peserta', 40);
  const zipFilename = sanitizeDownloadFilename(`berkas-${safeParticipant}.zip`, 'application/zip', `berkas-${safeParticipant}`);
  addAudit(
    req.user!,
    'DOWNLOAD_DOCUMENT_ZIP',
    'profiles',
    profile.id,
    `Mengunduh arsip ZIP (${docEntries.length} berkas) milik ${profile.fullName}.`,
  );
  persistDatabaseSync();
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${zipFilename}"; filename*=UTF-8''${encodeURIComponent(zipFilename)}`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Length', String(zipBuffer.length));
  res.send(zipBuffer);
});

app.put('/api/profiles/me', requireAuth, (req: AuthRequest, res) => {
  const b = req.body || {};
  let profile = db.profiles.find((p) => p.userId === req.user!.id);
  const now = new Date().toISOString();
  if (!profile) {
    profile = { id: genId('PRF'), userId: req.user!.id };
    db.profiles.unshift(profile);
  }
  const prevConsent = Boolean(profile.consentShareWithCompany);
  const nextConsent = Boolean(b.consentShareWithCompany);
  Object.assign(profile, {
    fullName: String(b.fullName || req.user!.fullName).trim(),
    email: String(b.email || req.user!.email).trim().toLowerCase(),
    phone: String(b.phone || '').trim(),
    nisn: String(b.nisn || '').trim().slice(0, 20),
    graduationYear: Number(b.graduationYear) || new Date().getFullYear(),
    schoolOrigin: String(b.schoolOrigin || 'SMA Negeri 1 Subah').trim(),
    major: String(b.major || '').trim(),
    employmentStatus: b.employmentStatus || 'Mencari Kerja',
    currentCompany: String(b.currentCompany || '').trim(),
    currentPosition: String(b.currentPosition || '').trim(),
    location: String(b.location || '').trim(),
    headline: String(b.headline || '').trim(),
    summary: String(b.summary || '').trim(),
    skills: Array.isArray(b.skills) ? b.skills.map((s: any) => String(s).trim()).filter(Boolean) : [],
    preferredCategories: Array.isArray(b.preferredCategories) ? b.preferredCategories.map((s: any) => String(s).trim()).filter(Boolean) : [],
    education: Array.isArray(b.education) ? b.education : [],
    experience: Array.isArray(b.experience) ? b.experience : [],
    languages: Array.isArray(b.languages) ? b.languages : ['Bahasa Indonesia'],
    photoDataUrl: b.photoDataUrl ? validateImageDataUrl(b.photoDataUrl) : profile.photoDataUrl || '',
    consentShareWithCompany: nextConsent,
    consentUpdatedAt: prevConsent !== nextConsent ? now : profile.consentUpdatedAt || now,
    updatedAt: now,
  });
  profile.completionScore = computeProfileCompletion(profile);
  if (prevConsent !== nextConsent) {
    addAudit(req.user!, 'CONSENT_CHANGE', 'profiles', profile.id, `Persetujuan berbagi data perusahaan: ${nextConsent ? 'Diaktifkan' : 'Dicabut'}.`);
  } else {
    addAudit(req.user!, 'UPDATE', 'profiles', profile.id, 'Memperbarui profil karier peserta.');
  }
  addJourneyEvent(req.user!.id, 'Profil', 'Profil Karier Diperbarui', `Kelengkapan profil saat ini ${profile.completionScore}%.`, profile.id);
  invalidateCache(['dashboard:']);
  persistDatabaseSync();
  res.json({
    ...profile,
    documents: normalizeParticipantDocs(profile.documents),
    requiredDocsComplete: hasRequiredParticipantDocs(profile.documents),
  });
});

app.get('/api/profiles', requirePermission('career_profile', 'view'), (req: AuthRequest, res) => {
  const role = req.user!.role;
  const isStaff = role === 'super_admin' || role === 'admin_bkk' || role === 'konselor';
  if (!isStaff) {
    const mine = db.profiles
      .filter((p) => p.userId === req.user!.id)
      .map((p) => ({
        ...p,
        requiredDocsComplete: hasRequiredParticipantDocs(p.documents),
      }));
    res.json({ items: mine, total: mine.length, page: 1, pageSize: 20, totalPages: 1 });
    return;
  }
  const q = String(req.query.q || '').trim().toLowerCase();
  const status = String(req.query.status || 'all');
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = Math.min(100, Math.max(5, Number(req.query.pageSize) || 10));

  let rows = db.profiles.map((p) => {
    const { nisn: _mask, documents: _docs, ...rest } = p;
    const docsMeta = buildDocsMeta(p.documents);
    return {
      ...rest,
      hasNisn: Boolean(p.nisn),
      docsMeta,
      requiredDocsComplete: docsMeta.requiredCount === 3,
    };
  });
  if (status !== 'all') rows = rows.filter((r) => r.employmentStatus === status);
  if (q) rows = rows.filter((r) => `${r.fullName} ${r.schoolOrigin} ${r.major} ${r.phone} ${r.email}`.toLowerCase().includes(q));
  const total = rows.length;
  res.json({
    items: rows.slice((page - 1) * pageSize, page * pageSize),
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  });
});

app.post('/api/profiles', requirePermission('career_profile', 'create'), (req: AuthRequest, res) => {
  const b = req.body || {};
  if (!b.fullName || !b.email) {
    res.status(400).json({ error: 'Nama lengkap dan email wajib diisi.' });
    return;
  }
  const now = new Date().toISOString();
  const profile: any = {
    id: genId('PRF'),
    userId: b.userId || genId('USR'),
    fullName: String(b.fullName).trim(),
    email: String(b.email).trim().toLowerCase(),
    phone: String(b.phone || '').trim(),
    nisn: String(b.nisn || '').trim(),
    graduationYear: Number(b.graduationYear) || new Date().getFullYear(),
    schoolOrigin: String(b.schoolOrigin || 'SMA Negeri 1 Subah').trim(),
    major: String(b.major || 'MIPA').trim(),
    employmentStatus: b.employmentStatus || 'Mencari Kerja',
    currentCompany: String(b.currentCompany || '').trim(),
    currentPosition: String(b.currentPosition || '').trim(),
    location: String(b.location || 'Batang').trim(),
    headline: String(b.headline || '').trim(),
    summary: String(b.summary || '').trim(),
    skills: Array.isArray(b.skills) ? b.skills : [],
    preferredCategories: Array.isArray(b.preferredCategories) ? b.preferredCategories : [],
    education: Array.isArray(b.education) ? b.education : [{ school: String(b.schoolOrigin || 'SMA Negeri 1 Subah'), degree: 'SMA', year: String(b.graduationYear || 2026) }],
    experience: Array.isArray(b.experience) ? b.experience : [],
    languages: ['Bahasa Indonesia'],
    consentShareWithCompany: Boolean(b.consentShareWithCompany),
    completionScore: 0,
    updatedAt: now,
  };
  profile.completionScore = computeProfileCompletion(profile);
  db.profiles.unshift(profile);
  addAudit(req.user!, 'CREATE', 'profiles', profile.id, `Menambah profil peserta ${profile.fullName}.`);
  invalidateCache(['dashboard:']);
  persistDatabaseSync();
  res.status(201).json(profile);
});

app.delete('/api/profiles/:id', requirePermission('career_profile', 'delete'), (req: AuthRequest, res) => {
  const idx = db.profiles.findIndex((p) => p.id === req.params.id);
  if (idx === -1) { res.status(404).json({ error: 'Profil tidak ditemukan.' }); return; }
  const removed = db.profiles.splice(idx, 1)[0];
  addAudit(req.user!, 'DELETE', 'profiles', removed.id, `Menghapus profil ${removed.fullName}.`);
  invalidateCache(['dashboard:']);
  persistDatabaseSync();
  res.json({ ok: true });
});

// --- PORTFOLIOS (Module 3) ---
app.get('/api/portfolios', requireAuth, (req: AuthRequest, res) => {
  const role = req.user!.role;
  const scope = String(req.query.scope || 'all');
  let items = db.portfolios;
  if (scope === 'mine') {
    items = items.filter((p) => p.userId === req.user!.id);
  } else if (role === 'perusahaan') {
    items = items.filter((p) => p.visibility !== 'private');
  } else if (role === 'peserta') {
    items = items.filter((p) => p.visibility === 'public' || p.userId === req.user!.id);
  }
  res.json({ items });
});

app.post('/api/portfolios', requireAuth, (req: AuthRequest, res) => {
  const b = req.body || {};
  if (!b.title || !b.description) {
    res.status(400).json({ error: 'Judul dan deskripsi karya wajib diisi.' });
    return;
  }
  const item = {
    id: genId('PRT'),
    userId: req.user!.id,
    ownerName: req.user!.fullName,
    title: String(b.title).trim(),
    category: String(b.category || 'Proyek Umum').trim(),
    year: Number(b.year) || new Date().getFullYear(),
    description: String(b.description).trim(),
    skillsUsed: Array.isArray(b.skillsUsed) ? b.skillsUsed.map((s: any) => String(s).trim()).filter(Boolean) : [],
    projectUrl: validateSafeUrl(b.projectUrl),
    imageDataUrl: validateImageDataUrl(b.imageDataUrl),
    featured: Boolean(b.featured),
    visibility: ['public', 'partner_only', 'private'].includes(b.visibility) ? b.visibility : 'public',
    createdAt: new Date().toISOString(),
  };
  db.portfolios.unshift(item);
  addJourneyEvent(req.user!.id, 'Portofolio', `Menambahkan Karya: ${item.title}`, item.category, item.id);
  addAudit(req.user!, 'CREATE', 'portfolios', item.id, `Menambahkan portofolio ${item.title}.`);
  invalidateCache(['public:']);
  persistDatabaseSync();
  res.status(201).json(item);
});

app.delete('/api/portfolios/:id', requireAuth, (req: AuthRequest, res) => {
  const idx = db.portfolios.findIndex((p) => p.id === req.params.id);
  if (idx === -1) { res.status(404).json({ error: 'Portofolio tidak ditemukan.' }); return; }
  const item = db.portfolios[idx];
  const isAdmin = req.user!.role === 'super_admin' || req.user!.role === 'admin_bkk';
  if (item.userId !== req.user!.id && !isAdmin) {
    res.status(403).json({ error: 'Anda hanya dapat menghapus karya milik sendiri.' });
    return;
  }
  db.portfolios.splice(idx, 1);
  addAudit(req.user!, 'DELETE', 'portfolios', item.id, `Menghapus portofolio ${item.title}.`);
  invalidateCache(['public:']);
  persistDatabaseSync();
  res.json({ ok: true });
});

// --- COMPANIES (Module 5) ---
app.get('/api/companies', requireAuth, (req: AuthRequest, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const isAdmin = req.user!.role === 'super_admin' || req.user!.role === 'admin_bkk';
  let rows = [...db.companies];
  if (!isAdmin) {
    rows = rows.filter((c) => {
      const isOwn = req.user!.role === 'perusahaan' && (c.id === req.user!.companyId || c.userId === req.user!.id);
      return isOwn || c.status === 'verified';
    });
  }
  if (q) rows = rows.filter((c) => `${c.name} ${c.industry} ${c.city}`.toLowerCase().includes(q));
  res.json({ items: rows.map((c) => sanitizeCompanyForViewer(c, req.user!)) });
});

app.post('/api/companies', requireAuth, (req: AuthRequest, res) => {
  const role = req.user!.role;
  if (role !== 'super_admin' && role !== 'admin_bkk' && role !== 'perusahaan') {
    res.status(403).json({ error: 'Hanya Perusahaan Mitra atau Administrator BKK yang dapat menambahkan profil perusahaan.' });
    return;
  }
  const b = req.body || {};
  if (!b.name || !b.industry) {
    res.status(400).json({ error: 'Nama perusahaan dan bidang industri wajib diisi.' });
    return;
  }
  const isAdmin = role === 'super_admin' || role === 'admin_bkk';
  const now = new Date().toISOString();
  const comp = {
    id: genId('CMP'),
    userId: req.user!.role === 'perusahaan' ? req.user!.id : undefined,
    name: String(b.name).trim(),
    industry: String(b.industry).trim(),
    city: String(b.city || 'Batang').trim(),
    website: validateSafeUrl(b.website),
    contactName: String(b.contactName || req.user!.fullName).trim(),
    contactEmail: String(b.contactEmail || req.user!.email).trim(),
    contactPhone: String(b.contactPhone || '').trim(),
    description: String(b.description || '').trim(),
    status: isAdmin ? 'verified' : 'pending',
    partnershipYear: Number(b.partnershipYear) || new Date().getFullYear(),
    requiredCompetencies: Array.isArray(b.requiredCompetencies) ? b.requiredCompetencies : [],
    logoDataUrl: validateImageDataUrl(b.logoDataUrl),
    createdAt: now,
  };
  db.companies.unshift(comp);
  if (!isAdmin) {
    db.approvals.unshift({
      id: genId('APV'),
      entityType: 'company',
      entityId: comp.id,
      title: `Verifikasi Perusahaan: ${comp.name}`,
      requestedByName: req.user!.fullName,
      summary: `${comp.industry} · ${comp.city}`,
      status: 'pending',
      createdAt: now,
    });
  }
  addAudit(req.user!, 'CREATE', 'companies', comp.id, `Menambahkan perusahaan ${comp.name}.`);
  invalidateCache(['dashboard:', 'public:']);
  persistDatabaseSync();
  res.status(201).json(comp);
});

app.put('/api/companies/:id', requireAuth, (req: AuthRequest, res) => {
  const comp = db.companies.find((c) => c.id === req.params.id);
  if (!comp) { res.status(404).json({ error: 'Perusahaan tidak ditemukan.' }); return; }
  const isAdmin = req.user!.role === 'super_admin' || req.user!.role === 'admin_bkk';
  if (!isAdmin && comp.userId !== req.user!.id && comp.id !== req.user!.companyId) {
    res.status(403).json({ error: 'Tidak memiliki hak akses mengubah data perusahaan ini.' });
    return;
  }
  const b = req.body || {};
  Object.assign(comp, {
    name: String(b.name || comp.name).trim(),
    industry: String(b.industry || comp.industry).trim(),
    city: String(b.city || comp.city).trim(),
    website: b.website !== undefined ? validateSafeUrl(b.website) : comp.website,
    contactName: String(b.contactName ?? comp.contactName).trim(),
    contactEmail: String(b.contactEmail ?? comp.contactEmail).trim(),
    contactPhone: String(b.contactPhone ?? comp.contactPhone).trim(),
    description: String(b.description ?? comp.description).trim(),
    requiredCompetencies: Array.isArray(b.requiredCompetencies) ? b.requiredCompetencies : comp.requiredCompetencies,
    status: isAdmin && b.status ? b.status : comp.status,
  });
  addAudit(req.user!, 'UPDATE', 'companies', comp.id, `Memperbarui profil perusahaan ${comp.name}.`);
  invalidateCache(['dashboard:', 'public:']);
  persistDatabaseSync();
  res.json(comp);
});

// --- TRAININGS ---
app.get('/api/trainings', requireAuth, (req: AuthRequest, res) => {
  res.json({ items: db.trainings.map((t) => maskTrainingForViewer(t, req.user!)) });
});

app.post('/api/trainings', requirePermission('trainings', 'create'), (req: AuthRequest, res) => {
  const b = req.body || {};
  if (req.user!.role === 'peserta') {
    res.status(403).json({ error: 'Peserta hanya dapat mendaftar pelatihan.' });
    return;
  }
  if (!b.title || !b.startDate) {
    res.status(400).json({ error: 'Judul dan tanggal mulai pelatihan wajib diisi.' });
    return;
  }
  const rawPhoto = typeof b.imageDataUrl === 'string' ? b.imageDataUrl.trim() : '';
  const validatedPhoto = rawPhoto ? validateImageDataUrl(rawPhoto) : '';
  if (rawPhoto && !validatedPhoto) {
    res.status(400).json({ error: 'Format foto pelatihan harus PNG, JPG, atau WebP dengan ukuran maksimal 1,8 MB.' });
    return;
  }
  const item = {
    id: genId('TRN'),
    title: String(b.title).trim(),
    category: String(b.category || 'Kompetensi Umum').trim(),
    organizer: String(b.organizer || 'BKK SMA Negeri 1 Subah').trim(),
    mode: b.mode || 'Luring',
    location: String(b.location || 'Aula SMAN 1 Subah').trim(),
    startDate: String(b.startDate),
    endDate: String(b.endDate || b.startDate),
    quota: Math.max(1, Number(b.quota) || 30),
    enrolledUserIds: [],
    competencies: Array.isArray(b.competencies) ? b.competencies : [],
    description: String(b.description || '').trim(),
    imageDataUrl: validatedPhoto,
    status: b.status || 'open',
    createdAt: new Date().toISOString(),
  };
  db.trainings.unshift(item);
  addNotification('all', 'Pelatihan Baru Dibuka', `${item.title} (${item.startDate})`, 'pelatihan', 'trainings');
  addAudit(req.user!, 'CREATE', 'trainings', item.id, `Membuat pelatihan ${item.title}.`);
  invalidateCache(['dashboard:', 'public:']);
  persistDatabaseSync();
  res.status(201).json(item);
});

app.patch('/api/trainings/:id/photo', requirePermission('trainings', 'edit'), (req: AuthRequest, res) => {
  if (req.user!.role !== 'super_admin' && req.user!.role !== 'admin_bkk') {
    res.status(403).json({ error: 'Hanya Administrator BKK yang dapat mengubah foto pelatihan.' });
    return;
  }
  const item = db.trainings.find((t) => t.id === req.params.id);
  if (!item) {
    res.status(404).json({ error: 'Program pelatihan tidak ditemukan.' });
    return;
  }
  const rawPhoto = typeof req.body?.imageDataUrl === 'string' ? req.body.imageDataUrl.trim() : '';
  if (rawPhoto) {
    const validated = validateImageDataUrl(rawPhoto);
    if (!validated) {
      res.status(400).json({ error: 'Format foto pelatihan harus PNG, JPG, atau WebP dengan ukuran maksimal 1,8 MB.' });
      return;
    }
    item.imageDataUrl = validated;
    addAudit(req.user!, 'UPDATE', 'trainings', item.id, `Memperbarui foto pelatihan ${item.title}.`);
  } else {
    item.imageDataUrl = '';
    addAudit(req.user!, 'UPDATE', 'trainings', item.id, `Menghapus foto pelatihan ${item.title}.`);
  }
  invalidateCache(['dashboard:', 'public:']);
  persistDatabaseSync();
  res.json(item);
});

app.put('/api/trainings/:id', requirePermission('trainings', 'edit'), (req: AuthRequest, res) => {
  if (req.user!.role !== 'super_admin') {
    res.status(403).json({ error: 'Hanya Super Admin yang dapat mengedit data program pelatihan.' });
    return;
  }
  const item = db.trainings.find((t) => t.id === req.params.id);
  if (!item) {
    res.status(404).json({ error: 'Program pelatihan tidak ditemukan.' });
    return;
  }
  const b = req.body || {};
  const title = typeof b.title === 'string' ? b.title.trim() : '';
  const startDate = typeof b.startDate === 'string' ? b.startDate.trim() : '';
  if (!title || !startDate) {
    res.status(400).json({ error: 'Judul dan tanggal mulai pelatihan wajib diisi.' });
    return;
  }
  const allowedModes = ['Luring', 'Daring', 'Hybrid'];
  const allowedStatuses = ['draft', 'open', 'ongoing', 'completed'];
  const nextMode = allowedModes.includes(b.mode) ? b.mode : item.mode;
  const nextStatus = allowedStatuses.includes(b.status) ? b.status : item.status;
  const nextQuota = Math.max(1, Number(b.quota) || item.quota);
  const enrolledCount = Array.isArray(item.enrolledUserIds) ? item.enrolledUserIds.length : 0;
  if (nextQuota < enrolledCount) {
    res.status(400).json({ error: `Kuota tidak boleh lebih kecil dari jumlah peserta terdaftar (${enrolledCount}).` });
    return;
  }
  if (b.imageDataUrl !== undefined) {
    const rawPhoto = typeof b.imageDataUrl === 'string' ? b.imageDataUrl.trim() : '';
    if (rawPhoto) {
      const validated = validateImageDataUrl(rawPhoto);
      if (!validated) {
        res.status(400).json({ error: 'Format foto pelatihan harus PNG, JPG, atau WebP dengan ukuran maksimal 1,8 MB.' });
        return;
      }
      item.imageDataUrl = validated;
    } else {
      item.imageDataUrl = '';
    }
  }
  item.title = title;
  item.category = String(b.category || item.category || 'Kompetensi Umum').trim();
  item.organizer = String(b.organizer || item.organizer || 'BKK SMA Negeri 1 Subah').trim();
  item.mode = nextMode;
  item.location = String(b.location || item.location || 'Aula SMAN 1 Subah').trim();
  item.startDate = startDate;
  item.endDate = String(b.endDate || startDate).trim();
  item.quota = nextQuota;
  item.competencies = Array.isArray(b.competencies)
    ? b.competencies.map((c: unknown) => String(c).trim()).filter(Boolean)
    : item.competencies;
  item.description = String(b.description ?? item.description ?? '').trim();
  item.status = nextStatus;
  addAudit(req.user!, 'UPDATE', 'trainings', item.id, `Mengedit pelatihan ${item.title}.`);
  invalidateCache(['dashboard:', 'public:']);
  persistDatabaseSync();
  res.json(item);
});

app.delete('/api/trainings/:id', requirePermission('trainings', 'delete'), (req: AuthRequest, res) => {
  if (req.user!.role !== 'super_admin') {
    res.status(403).json({ error: 'Hanya Super Admin yang dapat menghapus program pelatihan.' });
    return;
  }
  const idx = db.trainings.findIndex((t) => t.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Program pelatihan tidak ditemukan.' });
    return;
  }
  const [removed] = db.trainings.splice(idx, 1);
  addAudit(req.user!, 'DELETE', 'trainings', removed.id, `Menghapus pelatihan ${removed.title}.`);
  invalidateCache(['dashboard:', 'public:']);
  persistDatabaseSync();
  res.json({ deleted: true, id: removed.id });
});

app.post('/api/trainings/:id/enroll', requireAuth, (req: AuthRequest, res) => {
  const item = db.trainings.find((t) => t.id === req.params.id);
  if (!item) { res.status(404).json({ error: 'Pelatihan tidak ditemukan.' }); return; }
  if (!Array.isArray(item.enrolledUserIds)) item.enrolledUserIds = [];
  if (item.enrolledUserIds.includes(req.user!.id)) {
    res.status(409).json({ error: 'Anda sudah terdaftar pada pelatihan ini.' });
    return;
  }
  if (item.enrolledUserIds.length >= item.quota) {
    res.status(400).json({ error: 'Kuota peserta pelatihan sudah penuh.' });
    return;
  }
  item.enrolledUserIds.push(req.user!.id);
  addJourneyEvent(req.user!.id, 'Pelatihan', `Mendaftar: ${item.title}`, `Jadwal mulai ${item.startDate} (${item.mode}).`, item.id);
  addNotification(req.user!.id, 'Pendaftaran Pelatihan Berhasil', `Anda terdaftar di ${item.title}.`, 'pelatihan', 'trainings');
  addAudit(req.user!, 'ENROLL', 'trainings', item.id, `Peserta mendaftar pelatihan ${item.title}.`);
  invalidateCache(['dashboard:', 'public:']);
  persistDatabaseSync();
  res.json(item);
});

// --- ADMIN STRUCTURED EXPORTS (Excel / CSV Data Sources) ---
app.get('/api/admin/exports/participants', requireAuth, (req: AuthRequest, res) => {
  const role = req.user!.role;
  if (role !== 'super_admin' && role !== 'admin_bkk' && role !== 'konselor') {
    res.status(403).json({ error: 'Hanya administrator atau konselor BKK yang dapat mengekspor data peserta.' });
    return;
  }
  const rows = db.profiles.map((p, idx) => {
    const user = db.users.find((u) => u.id === p.userId);
    const meta = buildDocsMeta(p.documents);
    const joinedTrainings = db.trainings
      .filter((t) => Array.isArray(t.enrolledUserIds) && t.enrolledUserIds.includes(p.userId))
      .map((t) => t.title)
      .join('; ');
    const appCount = db.applications.filter((a) => a.userId === p.userId).length;
    return {
      No: idx + 1,
      'ID Profil': p.id,
      'Nama Lengkap': p.fullName || user?.fullName || '-',
      Username: user?.username || '-',
      Email: p.email || user?.email || '-',
      'No. HP / WA': p.phone || user?.phone || '-',
      'Asal Sekolah': p.schoolOrigin || '-',
      Jurusan: p.major || '-',
      'Tahun Lulus': p.graduationYear || '-',
      'Status Alumni': p.employmentStatus || '-',
      'Perusahaan / Usaha Saat Ini': p.currentCompany || '-',
      Jabatan: p.currentPosition || '-',
      Domisili: p.location || '-',
      Keahlian: Array.isArray(p.skills) ? p.skills.join(', ') : '-',
      'Kelengkapan Profil (%)': Number(p.completionScore) || 0,
      'Izin Berbagi Data': p.consentShareWithCompany ? 'Ya' : 'Tidak',
      'Upload Ijazah': meta.hasIjazah ? 'Sudah' : 'Belum',
      'Upload KTP': meta.hasKtp ? 'Sudah' : 'Belum',
      'Upload Foto Merah': meta.hasFotoMerah ? 'Sudah' : 'Belum',
      'Dokumen Wajib Lengkap': meta.requiredCount === 3 ? 'Lengkap (3/3)' : `Belum (${meta.requiredCount}/3)`,
      'Upload BPJS Kesehatan': meta.hasBpjsKesehatan ? 'Sudah' : 'Belum',
      'Upload BPJS Ketenagakerjaan': meta.hasBpjsKetenagakerjaan ? 'Sudah' : 'Belum',
      'Upload NPWP': meta.hasNpwp ? 'Sudah' : 'Belum',
      'Jumlah Sertifikat Pelatihan': meta.certCount,
      'Daftar Sertifikat & JP': meta.certSummary || '-',
      'Pelatihan Diikuti': joinedTrainings || '-',
      'Jumlah Lamaran Kerja': appCount,
      'Terakhir Diperbarui': p.updatedAt ? new Date(p.updatedAt).toLocaleDateString('id-ID') : '-',
    };
  });
  addAudit(req.user!, 'EXPORT_PARTICIPANTS', 'profiles', 'EXPORT', `Mengekspor ${rows.length} data peserta & status dokumen.`);
  persistDatabaseSync();
  res.json({ rows, exportedAt: new Date().toISOString() });
});

app.get('/api/admin/exports/training-participants', requireAuth, (req: AuthRequest, res) => {
  const role = req.user!.role;
  if (role !== 'super_admin' && role !== 'admin_bkk' && role !== 'konselor') {
    res.status(403).json({ error: 'Hanya administrator atau konselor BKK yang dapat mengekspor data peserta pelatihan.' });
    return;
  }
  const trainingId = String(req.query.trainingId || '').trim();
  const targetTrainings = trainingId
    ? db.trainings.filter((t) => t.id === trainingId)
    : db.trainings;
  if (trainingId && targetTrainings.length === 0) {
    res.status(404).json({ error: 'Program pelatihan tidak ditemukan.' });
    return;
  }

  const participantsRows: Record<string, any>[] = [];
  const summaryRows: Record<string, any>[] = [];
  let rowNo = 1;

  for (const t of targetTrainings) {
    const enrolledIds = Array.isArray(t.enrolledUserIds) ? t.enrolledUserIds : [];
    summaryRows.push({
      'ID Pelatihan': t.id,
      'Judul Pelatihan': t.title,
      Kategori: t.category || '-',
      Penyelenggara: t.organizer || '-',
      Mode: t.mode || '-',
      Lokasi: t.location || '-',
      'Tanggal Mulai': t.startDate || '-',
      'Tanggal Selesai': t.endDate || '-',
      'Jumlah Peserta': enrolledIds.length,
      Kuota: t.quota || 0,
      'Sisa Kuota': Math.max(0, (Number(t.quota) || 0) - enrolledIds.length),
      Status: t.status || '-',
    });

    for (const uid of enrolledIds) {
      const user = db.users.find((u) => u.id === uid);
      const profile = db.profiles.find((p) => p.userId === uid);
      const meta = buildDocsMeta(profile?.documents);
      participantsRows.push({
        No: rowNo++,
        'ID Pelatihan': t.id,
        'Judul Pelatihan': t.title,
        Kategori: t.category || '-',
        Penyelenggara: t.organizer || '-',
        Mode: t.mode || '-',
        'Tanggal Mulai': t.startDate || '-',
        'Tanggal Selesai': t.endDate || '-',
        'ID Peserta': uid,
        'Nama Peserta': profile?.fullName || user?.fullName || uid,
        Username: user?.username || '-',
        Email: profile?.email || user?.email || '-',
        'No. HP / WA': profile?.phone || user?.phone || '-',
        'Asal Sekolah': profile?.schoolOrigin || '-',
        Jurusan: profile?.major || '-',
        'Tahun Lulus': profile?.graduationYear || '-',
        'Status Alumni': profile?.employmentStatus || '-',
        'Dokumen Wajib Lengkap': meta.requiredCount === 3 ? 'Lengkap (3/3)' : `Belum (${meta.requiredCount}/3)`,
        'Upload Ijazah': meta.hasIjazah ? 'Sudah' : 'Belum',
        'Upload KTP': meta.hasKtp ? 'Sudah' : 'Belum',
        'Upload Foto Merah': meta.hasFotoMerah ? 'Sudah' : 'Belum',
        'Jumlah Sertifikat': meta.certCount,
        'Sertifikat & JP': meta.certSummary || '-',
      });
    }
  }

  addAudit(
    req.user!,
    'EXPORT_TRAINING_PARTICIPANTS',
    'trainings',
    trainingId || 'ALL',
    `Mengekspor data peserta pelatihan (${participantsRows.length} baris dari ${targetTrainings.length} program).`,
  );
  persistDatabaseSync();
  res.json({
    trainingTitle: trainingId ? targetTrainings[0]?.title || '' : 'Semua Program Pelatihan',
    participantsRows,
    summaryRows,
    exportedAt: new Date().toISOString(),
  });
});

app.get('/api/admin/exports/applications', requireAuth, (req: AuthRequest, res) => {
  const role = req.user!.role;
  if (role !== 'super_admin' && role !== 'admin_bkk' && role !== 'konselor') {
    res.status(403).json({ error: 'Hanya administrator atau konselor BKK yang dapat mengekspor data status lamaran pekerjaan.' });
    return;
  }
  const stageFilter = String(req.query.stage || 'all').trim();
  const jobIdFilter = String(req.query.jobId || 'all').trim();
  let apps = [...db.applications];
  if (stageFilter && stageFilter !== 'all') {
    apps = apps.filter((a) => a.stage === stageFilter);
  }
  if (jobIdFilter && jobIdFilter !== 'all') {
    apps = apps.filter((a) => a.jobId === jobIdFilter);
  }

  const rows = apps.map((a, idx) => {
    const user = db.users.find((u) => u.id === a.userId);
    const profile = db.profiles.find((p) => p.userId === a.userId);
    const job = db.jobs.find((j) => j.id === a.jobId);
    const meta = buildDocsMeta(profile?.documents);
    const historyStr = Array.isArray(a.stageHistory)
      ? a.stageHistory.map((h: any) => `${h.stage} (${h.at ? new Date(h.at).toLocaleDateString('id-ID') : '-'})`).join(' → ')
      : '-';
    return {
      No: idx + 1,
      'ID Lamaran': a.id,
      'Nama Pelamar': a.applicantName || profile?.fullName || user?.fullName || '-',
      Username: user?.username || '-',
      Email: profile?.email || user?.email || '-',
      'No. HP / WA': profile?.phone || user?.phone || '-',
      'Asal Sekolah': profile?.schoolOrigin || '-',
      Jurusan: a.applicantMajor || profile?.major || '-',
      'Tahun Lulus': a.applicantYear || profile?.graduationYear || '-',
      'Posisi Lowongan': a.jobTitle || job?.title || '-',
      Perusahaan: a.companyName || job?.companyName || '-',
      'Lokasi Kerja': job?.location || '-',
      'Status / Tahap Lamaran': a.stage || '-',
      'Skor Kecocokan (%)': Number(a.matchScore) || 0,
      'Izin Berbagi Data': a.consentGranted || profile?.consentShareWithCompany ? 'Ya' : 'Tidak',
      'Dokumen Wajib Lengkap': meta.requiredCount === 3 ? 'Lengkap (3/3)' : `Belum (${meta.requiredCount}/3)`,
      'Upload Ijazah': meta.hasIjazah ? 'Sudah' : 'Belum',
      'Upload KTP': meta.hasKtp ? 'Sudah' : 'Belum',
      'Upload Foto Merah': meta.hasFotoMerah ? 'Sudah' : 'Belum',
      'Sertifikat & JP': meta.certSummary || '-',
      'Tanggal Melamar': a.submittedAt ? new Date(a.submittedAt).toLocaleDateString('id-ID') : '-',
      'Terakhir Diperbarui': a.updatedAt ? new Date(a.updatedAt).toLocaleDateString('id-ID') : '-',
      Catatan: a.notes || '-',
      'Riwayat Status': historyStr,
    };
  });

  const stageCounts = new Map<string, number>();
  for (const a of apps) {
    const s = String(a.stage || 'Lainnya');
    stageCounts.set(s, (stageCounts.get(s) || 0) + 1);
  }
  const summaryRows = Array.from(stageCounts.entries()).map(([stage, count]) => ({
    'Status / Tahap Lamaran': stage,
    'Jumlah Pelamar': count,
    'Persentase (%)': apps.length > 0 ? Math.round((count / apps.length) * 1000) / 10 : 0,
  }));

  addAudit(req.user!, 'EXPORT_APPLICATIONS', 'applications', 'EXPORT', `Mengekspor ${rows.length} data status lamaran pekerjaan.`);
  persistDatabaseSync();
  res.json({ rows, summaryRows, exportedAt: new Date().toISOString() });
});

// --- JOBS ---
app.get('/api/jobs', requireAuth, (req: AuthRequest, res) => {
  const isAdmin = req.user!.role === 'super_admin' || req.user!.role === 'admin_bkk';
  const items = isAdmin
    ? db.jobs
    : req.user!.role === 'perusahaan'
      ? db.jobs.filter((j) => j.status !== 'archived' || j.companyId === req.user!.companyId)
      : db.jobs.filter((j) => j.status === 'open');
  res.json({ items });
});

app.post('/api/jobs', requireAuth, (req: AuthRequest, res) => {
  const role = req.user!.role;
  const isAdmin = role === 'super_admin' || role === 'admin_bkk';
  if (!isAdmin && role !== 'perusahaan') {
    res.status(403).json({ error: 'Hanya Administrator BKK dan Perusahaan Mitra yang dapat membuat lowongan.' });
    return;
  }
  if (role === 'perusahaan') {
    const ownedComp = db.companies.find((c) => c.id === req.user!.companyId || c.userId === req.user!.id);
    if (!ownedComp || ownedComp.status !== 'verified') {
      res.status(403).json({ error: 'Perusahaan Anda belum diverifikasi oleh Administrator BKK.' });
      return;
    }
    const hrRole: HrRole = req.user!.hrRole || 'hrd_manager';
    if (hrRole !== 'hrd_manager' && hrRole !== 'hrd_admin') {
      res.status(403).json({ error: 'Hanya HRD Manager atau HRD Administrator yang dapat membuat lowongan.' });
      return;
    }
  }
  const b = req.body || {};
  if (!b.title || !b.deadline) {
    res.status(400).json({ error: 'Judul posisi dan batas lamaran wajib diisi.' });
    return;
  }
  const rawPhoto = typeof b.imageDataUrl === 'string' ? b.imageDataUrl.trim() : '';
  const validatedPhoto = rawPhoto ? validateImageDataUrl(rawPhoto) : '';
  if (rawPhoto && !validatedPhoto) {
    res.status(400).json({ error: 'Format foto lowongan harus PNG, JPG, atau WebP dengan ukuran maksimal 1,8 MB.' });
    return;
  }
  const compId = b.companyId || req.user!.companyId || 'CMP-BKK';
  const comp = db.companies.find((c) => c.id === compId);
  const now = new Date().toISOString();
  const job = {
    id: genId('JOB'),
    companyId: compId,
    companyName: comp?.name || String(b.companyName || 'Mitra BKK SMAN 1 Subah'),
    title: String(b.title).trim(),
    category: String(b.category || 'Umum').trim(),
    location: String(b.location || 'Batang').trim(),
    employmentType: b.employmentType || 'Penuh Waktu',
    salaryRange: String(b.salaryRange || '').trim(),
    deadline: String(b.deadline),
    quota: Math.max(1, Number(b.quota) || 1),
    description: String(b.description || '').trim(),
    imageDataUrl: validatedPhoto,
    requirements: Array.isArray(b.requirements) ? b.requirements : [],
    requiredCompetencies: Array.isArray(b.requiredCompetencies) ? b.requiredCompetencies : [],
    schoolTargets: Array.isArray(b.schoolTargets) && b.schoolTargets.length ? b.schoolTargets : ['SMA Negeri 1 Subah'],
    status: isAdmin ? 'open' : 'pending',
    createdAt: now,
  };
  db.jobs.unshift(job);
  if (!isAdmin) {
    db.approvals.unshift({
      id: genId('APV'),
      entityType: 'job',
      entityId: job.id,
      title: `Publikasi Lowongan: ${job.title}`,
      requestedByName: job.companyName,
      summary: `${job.location} · Kuota ${job.quota}`,
      status: 'pending',
      createdAt: now,
    });
    addNotification('role:admin_bkk', 'Lowongan Baru Menunggu Persetujuan', `${job.title} dari ${job.companyName}`, 'lowongan', 'approval_center');
  } else {
    addNotification('all', 'Lowongan Baru Dibuka', `${job.title} — ${job.companyName}`, 'lowongan', 'jobs');
  }
  addAudit(req.user!, 'CREATE', 'jobs', job.id, `Membuat lowongan ${job.title}.`);
  invalidateCache(['dashboard:', 'public:']);
  persistDatabaseSync();
  res.status(201).json(job);
});

app.patch('/api/jobs/:id/photo', requireAuth, (req: AuthRequest, res) => {
  const job = db.jobs.find((j) => j.id === req.params.id);
  if (!job) {
    res.status(404).json({ error: 'Lowongan pekerjaan tidak ditemukan.' });
    return;
  }
  const isAdmin = req.user!.role === 'super_admin' || req.user!.role === 'admin_bkk';
  const isOwnerCompany = req.user!.role === 'perusahaan' && Boolean(req.user!.companyId) && job.companyId === req.user!.companyId;
  if (!isAdmin && !isOwnerCompany) {
    res.status(403).json({ error: 'Tidak memiliki izin untuk mengubah foto lowongan ini.' });
    return;
  }
  const rawPhoto = typeof req.body?.imageDataUrl === 'string' ? req.body.imageDataUrl.trim() : '';
  if (rawPhoto) {
    const validated = validateImageDataUrl(rawPhoto);
    if (!validated) {
      res.status(400).json({ error: 'Format foto lowongan harus PNG, JPG, atau WebP dengan ukuran maksimal 1,8 MB.' });
      return;
    }
    job.imageDataUrl = validated;
    addAudit(req.user!, 'UPDATE', 'jobs', job.id, `Memperbarui foto lowongan ${job.title}.`);
  } else {
    job.imageDataUrl = '';
    addAudit(req.user!, 'UPDATE', 'jobs', job.id, `Menghapus foto lowongan ${job.title}.`);
  }
  invalidateCache(['dashboard:', 'public:']);
  persistDatabaseSync();
  res.json(job);
});

app.put('/api/jobs/:id', requireAuth, (req: AuthRequest, res) => {
  const job = db.jobs.find((j) => j.id === req.params.id);
  if (!job) { res.status(404).json({ error: 'Lowongan tidak ditemukan.' }); return; }
  const isAdmin = req.user!.role === 'super_admin' || req.user!.role === 'admin_bkk';
  const isOwnerCompany = req.user!.role === 'perusahaan' && Boolean(req.user!.companyId) && job.companyId === req.user!.companyId;
  if (!isAdmin && !isOwnerCompany) {
    res.status(403).json({ error: 'Tidak memiliki akses mengubah lowongan ini.' });
    return;
  }
  const b = req.body || {};
  const title = b.title !== undefined ? String(b.title).trim() : job.title;
  const deadline = b.deadline !== undefined ? String(b.deadline).trim() : job.deadline;
  if (!title || !deadline) {
    res.status(400).json({ error: 'Judul posisi dan batas lamaran wajib diisi.' });
    return;
  }
  const allowedTypes = ['Penuh Waktu', 'Magang', 'Kontrak', 'Freelance'];
  const allowedStatuses = ['pending', 'open', 'closed'];
  const nextType = b.employmentType && allowedTypes.includes(b.employmentType) ? b.employmentType : job.employmentType;
  const nextStatus = isAdmin && b.status && allowedStatuses.includes(b.status)
    ? b.status
    : b.status === 'closed'
      ? 'closed'
      : job.status;
  if (b.imageDataUrl !== undefined) {
    const rawPhoto = typeof b.imageDataUrl === 'string' ? b.imageDataUrl.trim() : '';
    if (rawPhoto) {
      const validated = validateImageDataUrl(rawPhoto);
      if (!validated) {
        res.status(400).json({ error: 'Format foto lowongan harus PNG, JPG, atau WebP dengan ukuran maksimal 1,8 MB.' });
        return;
      }
      job.imageDataUrl = validated;
    } else {
      job.imageDataUrl = '';
    }
  }
  Object.assign(job, {
    title,
    companyName: b.companyName !== undefined ? String(b.companyName).trim() || job.companyName : job.companyName,
    category: b.category !== undefined ? String(b.category).trim() || job.category : job.category,
    location: b.location !== undefined ? String(b.location).trim() || job.location : job.location,
    employmentType: nextType,
    salaryRange: b.salaryRange !== undefined ? String(b.salaryRange).trim() : job.salaryRange,
    deadline,
    quota: b.quota !== undefined ? Math.max(1, Number(b.quota) || job.quota) : job.quota,
    requiredCompetencies: Array.isArray(b.requiredCompetencies)
      ? b.requiredCompetencies.map((c: unknown) => String(c).trim()).filter(Boolean)
      : job.requiredCompetencies,
    description: b.description !== undefined ? String(b.description).trim() : job.description,
    status: nextStatus,
  });
  addAudit(req.user!, 'UPDATE', 'jobs', job.id, `Memperbarui lowongan ${job.title}.`);
  invalidateCache(['dashboard:', 'public:']);
  persistDatabaseSync();
  res.json(job);
});

app.delete('/api/jobs/:id', requirePermission('jobs', 'delete'), (req: AuthRequest, res) => {
  if (req.user!.role !== 'super_admin') {
    res.status(403).json({ error: 'Hanya Super Admin yang dapat menghapus lowongan pekerjaan.' });
    return;
  }
  const idx = db.jobs.findIndex((j) => j.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Lowongan pekerjaan tidak ditemukan.' });
    return;
  }
  const [removed] = db.jobs.splice(idx, 1);
  addAudit(req.user!, 'DELETE', 'jobs', removed.id, `Menghapus lowongan ${removed.title}.`);
  invalidateCache(['dashboard:', 'public:']);
  persistDatabaseSync();
  res.json({ deleted: true, id: removed.id });
});

// --- APPLICATIONS & RECRUITMENT (Module 6) ---
app.get('/api/applications', requireAuth, (req: AuthRequest, res) => {
  const role = req.user!.role;
  let rows = [...db.applications];
  if (role === 'peserta') {
    rows = rows.filter((a) => a.userId === req.user!.id);
  } else if (role === 'perusahaan') {
    rows = rows.filter((a) => a.companyId === req.user!.companyId);
  }
  const enriched = rows.map((appItem) => {
    const profile = db.profiles.find((p) => p.userId === appItem.userId);
    const consent = Boolean(profile?.consentShareWithCompany || appItem.consentGranted);
    const isStaff = role === 'super_admin' || role === 'admin_bkk' || role === 'konselor';
    if (isStaff || role === 'peserta' || (role === 'perusahaan' && consent)) {
      const docsMeta = isStaff ? buildDocsMeta(profile?.documents) : undefined;
      return {
        ...appItem,
        consentGranted: consent,
        contactEmail: profile?.email,
        contactPhone: profile?.phone,
        skills: profile?.skills || [],
        ...(isStaff ? { docsMeta, requiredDocsComplete: docsMeta!.requiredCount === 3 } : {}),
      };
    }
    // Enforce privacy consent boundary!
    return {
      ...appItem,
      consentGranted: false,
      contactEmail: undefined,
      contactPhone: undefined,
      skills: [],
    };
  });
  res.json({ items: enriched });
});

app.post('/api/applications', requireAuth, (req: AuthRequest, res) => {
  const { jobId, consentGranted, notes } = req.body || {};
  const job = db.jobs.find((j) => j.id === jobId);
  if (!job || job.status !== 'open') {
    res.status(404).json({ error: 'Lowongan tidak ditemukan atau sudah ditutup.' });
    return;
  }
  if (!consentGranted) {
    res.status(400).json({ error: 'Persetujuan berbagi profil kepada perusahaan wajib dicentang sebelum melamar.' });
    return;
  }
  const duplicate = db.applications.find((a) => a.jobId === jobId && a.userId === req.user!.id);
  if (duplicate) {
    res.status(409).json({ error: 'Anda sudah melamar pada posisi ini.' });
    return;
  }
  const profile = db.profiles.find((p) => p.userId === req.user!.id);
  const now = new Date().toISOString();
  const appItem = {
    id: genId('APP'),
    jobId: job.id,
    jobTitle: job.title,
    companyId: job.companyId,
    companyName: job.companyName,
    userId: req.user!.id,
    applicantName: profile?.fullName || req.user!.fullName,
    applicantMajor: profile?.major || '-',
    applicantYear: profile?.graduationYear || new Date().getFullYear(),
    stage: 'Diajukan',
    notes: String(notes || '').trim(),
    consentGranted: true,
    matchScore: computeSkillMatch(profile?.skills || [], job.requiredCompetencies || []),
    submittedAt: now,
    updatedAt: now,
  };
  db.applications.unshift(appItem);
  addJourneyEvent(req.user!.id, 'Lamaran', `Melamar: ${job.title}`, `${job.companyName} · Kecocokan ${appItem.matchScore}%`, appItem.id);
  addNotification(req.user!.id, 'Lamaran Terkirim', `Lamaran untuk ${job.title} di ${job.companyName} berhasil dikirim.`, 'seleksi', 'recruitment');
  addNotification('role:admin_bkk', 'Lamaran Baru Masuk', `${appItem.applicantName} melamar ${job.title}`, 'seleksi', 'recruitment');
  addAudit(req.user!, 'APPLY', 'applications', appItem.id, `Melamar ${job.title} dengan persetujuan berbagi data.`);
  invalidateCache(['dashboard:']);
  persistDatabaseSync();
  res.status(201).json(appItem);
});

app.put('/api/applications/:id/stage', requireAuth, (req: AuthRequest, res) => {
  const role = req.user!.role;
  const isAdmin = role === 'super_admin' || role === 'admin_bkk';
  if (!isAdmin && role !== 'perusahaan') {
    res.status(403).json({ error: 'Tidak memiliki izin memperbarui tahap seleksi.' });
    return;
  }
  const appItem = db.applications.find((a) => a.id === req.params.id);
  if (!appItem) { res.status(404).json({ error: 'Lamaran tidak ditemukan.' }); return; }
  if (role === 'perusahaan') {
    const hrRole: HrRole = req.user!.hrRole || 'hrd_manager';
    if (hrRole !== 'hrd_manager' && hrRole !== 'hrd_recruitment') {
      res.status(403).json({ error: 'Hanya HRD Manager atau HRD Recruitment yang dapat mengubah tahap pelamar.' });
      return;
    }
    if (appItem.companyId !== req.user!.companyId) {
      res.status(403).json({ error: 'Lamaran ini bukan untuk perusahaan Anda.' });
      return;
    }
    const comp = db.companies.find((c) => c.id === appItem.companyId);
    if (!comp || comp.status !== 'verified') {
      res.status(403).json({ error: 'Perusahaan Anda belum diverifikasi oleh Administrator BKK.' });
      return;
    }
  }
  const { stage, notes } = req.body || {};
  const normalizedStage = normalizeAtsStage(stage || appItem.stage);
  const now = new Date().toISOString();
  appItem.stage = normalizedStage;
  if (notes !== undefined) appItem.notes = String(notes).trim();
  appItem.updatedAt = now;
  if (!Array.isArray(appItem.history)) appItem.history = [];
  appItem.history.unshift({
    stage: normalizedStage,
    note: notes !== undefined ? String(notes).trim() : '',
    changedBy: req.user!.fullName,
    changedByRole: req.user!.role === 'perusahaan' ? (req.user!.hrRole || 'hrd_manager') : req.user!.role,
    changedAt: now,
  });

  if (normalizedStage === 'Diterima' || normalizedStage === 'Menunggu konfirmasi mulai bekerja') {
    const existingPlacement = db.placements.find((pl) => pl.applicationId === appItem.id);
    if (!existingPlacement) {
      const job = db.jobs.find((j) => j.id === appItem.jobId);
      db.placements.unshift({
        id: genId('PLC'),
        companyId: appItem.companyId,
        companyName: appItem.companyName,
        userId: appItem.userId,
        applicationId: appItem.id,
        jobId: appItem.jobId,
        candidateName: appItem.applicantName,
        position: appItem.jobTitle,
        startDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
        location: job?.location || 'Batang',
        employmentType: job?.employmentType || 'Penuh Waktu',
        placementStatus: 'Menunggu Konfirmasi',
        activeWorking: false,
        proofFile: null,
        notes: 'Dibuat otomatis dari status ATS. Menunggu konfirmasi mulai bekerja dari perusahaan.',
        createdAt: now,
        updatedAt: now,
      });
    }
    if (normalizedStage === 'Diterima') {
      addJourneyEvent(appItem.userId, 'Penempatan', `Diterima: ${appItem.jobTitle}`, appItem.companyName, appItem.id);
      addNotification(appItem.userId, 'Selamat! Anda Diterima', `Status lamaran ${appItem.jobTitle} di ${appItem.companyName}: Diterima.`, 'penempatan', 'recruitment');
    } else {
      addNotification(appItem.userId, 'Menunggu Konfirmasi Mulai Bekerja', `${appItem.companyName} sedang menyiapkan konfirmasi mulai bekerja untuk posisi ${appItem.jobTitle}.`, 'penempatan', 'recruitment');
    }
  } else {
    addNotification(appItem.userId, 'Pembaruan Status Seleksi', `${appItem.jobTitle} (${appItem.companyName}): ${normalizedStage}`, 'seleksi', 'recruitment');
  }
  addAudit(req.user!, 'UPDATE_STAGE', 'applications', appItem.id, `Tahap diubah ke ${normalizedStage}.`);
  invalidateCache(['dashboard:']);
  persistDatabaseSync();
  res.json(appItem);
});

// --- INTERVIEW INVITATIONS (Module 7) ---
app.get('/api/interviews', requireAuth, (req: AuthRequest, res) => {
  const role = req.user!.role;
  let items = db.interviews;
  if (role === 'peserta') items = items.filter((i) => i.userId === req.user!.id);
  else if (role === 'perusahaan') items = items.filter((i) => i.companyId === req.user!.companyId);
  res.json({ items });
});

app.post('/api/interviews', requireAuth, (req: AuthRequest, res) => {
  const role = req.user!.role;
  if (role !== 'super_admin' && role !== 'admin_bkk' && role !== 'perusahaan') {
    res.status(403).json({ error: 'Tidak memiliki izin membuat undangan wawancara.' });
    return;
  }
  const { applicationId, scheduledDate, scheduledTime, mode, locationOrLink, instructions } = req.body || {};
  const appItem = db.applications.find((a) => a.id === applicationId);
  if (!appItem) { res.status(404).json({ error: 'Lamaran tidak ditemukan.' }); return; }
  if (role === 'perusahaan') {
    const company = resolveCompanyForRequest(req, res, {
      requireVerified: true,
      allowedHrRoles: ['hrd_manager', 'hrd_recruitment'],
      explicitCompanyId: appItem.companyId,
    });
    if (!company) return;
    if (appItem.companyId !== company.id) {
      res.status(403).json({ error: 'Anda hanya dapat menjadwalkan wawancara untuk pelamar perusahaan Anda.' });
      return;
    }
  }
  if (!scheduledDate || !scheduledTime || !locationOrLink) {
    res.status(400).json({ error: 'Tanggal, waktu, dan lokasi/tautan wawancara wajib diisi.' });
    return;
  }
  const iv = {
    id: genId('INT'),
    applicationId: appItem.id,
    jobId: appItem.jobId,
    jobTitle: appItem.jobTitle,
    companyId: appItem.companyId,
    companyName: appItem.companyName,
    userId: appItem.userId,
    candidateName: appItem.applicantName,
    scheduledDate: String(scheduledDate),
    scheduledTime: String(scheduledTime),
    mode: mode || 'Tatap Muka',
    locationOrLink: String(locationOrLink).trim(),
    instructions: String(instructions || '').trim(),
    rsvpStatus: 'Menunggu',
    createdAt: new Date().toISOString(),
  };
  db.interviews.unshift(iv);
  appItem.stage = 'Wawancara';
  addJourneyEvent(appItem.userId, 'Wawancara', `Undangan Wawancara: ${iv.jobTitle}`, `${iv.scheduledDate} ${iv.scheduledTime} (${iv.mode})`, iv.id);
  addNotification(appItem.userId, 'Undangan Wawancara Kerja', `${iv.companyName} menjadwalkan wawancara pada ${iv.scheduledDate} pukul ${iv.scheduledTime}.`, 'jadwal', 'interviews');
  addAudit(req.user!, 'CREATE', 'interviews', iv.id, `Mengirim undangan wawancara untuk ${iv.candidateName}.`);
  invalidateCache(['dashboard:']);
  persistDatabaseSync();
  res.status(201).json(iv);
});

app.put('/api/interviews/:id/rsvp', requireAuth, (req: AuthRequest, res) => {
  const iv = db.interviews.find((i) => i.id === req.params.id);
  if (!iv) { res.status(404).json({ error: 'Undangan wawancara tidak ditemukan.' }); return; }
  const isAdmin = req.user!.role === 'super_admin' || req.user!.role === 'admin_bkk';
  if (iv.userId !== req.user!.id && !isAdmin) {
    res.status(403).json({ error: 'Hanya kandidat terkait yang dapat mengonfirmasi kehadiran.' });
    return;
  }
  iv.rsvpStatus = req.body.rsvpStatus || iv.rsvpStatus;
  iv.candidateNote = String(req.body.candidateNote || '').trim();
  addAudit(req.user!, 'RSVP', 'interviews', iv.id, `Konfirmasi kehadiran: ${iv.rsvpStatus}.`);
  persistDatabaseSync();
  res.json(iv);
});

// --- CAREER JOURNEY (Module 8) ---
app.get('/api/journey', requireAuth, (req: AuthRequest, res) => {
  const isStaff = req.user!.role === 'super_admin' || req.user!.role === 'admin_bkk' || req.user!.role === 'konselor';
  const targetUserId = isStaff && req.query.userId ? String(req.query.userId) : req.user!.id;
  const items = db.journey.filter((j) => j.userId === targetUserId).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  res.json({ items });
});

// --- RECOMMENDATIONS (Module 4) ---
app.get('/api/recommendations', requireAuth, (req: AuthRequest, res) => {
  const profile = db.profiles.find((p) => p.userId === req.user!.id);
  const skills = profile?.skills || [];
  const jobs = db.jobs
    .filter((j) => j.status === 'open')
    .map((j) => ({ ...j, matchScore: computeSkillMatch(skills, j.requiredCompetencies || []) }))
    .sort((a, b) => b.matchScore - a.matchScore);
  const trainings = db.trainings
    .filter((t) => t.status === 'open' || t.status === 'ongoing')
    .map((t) => {
      const gapMatch = (t.competencies || []).filter((c: string) => !skills.some((s: string) => s.toLowerCase() === c.toLowerCase()));
      return { ...t, recommendedForGap: gapMatch, priorityScore: gapMatch.length > 0 ? 75 + gapMatch.length * 8 : 50 };
    })
    .sort((a, b) => b.priorityScore - a.priorityScore);
  res.json({ skills, jobs, trainings });
});

// --- CERTIFICATES (Module 9) ---
app.get('/api/certificates', requireAuth, (req: AuthRequest, res) => {
  const role = req.user!.role;
  const isStaff = role === 'super_admin' || role === 'admin_bkk';
  const items = isStaff ? db.certificates : role === 'peserta' ? db.certificates.filter((c) => c.userId === req.user!.id) : db.certificates.filter((c) => c.status === 'valid');
  res.json({ items });
});

app.post('/api/certificates', requirePermission('certificates', 'create'), (req: AuthRequest, res) => {
  const b = req.body || {};
  if (!b.holderName || !b.title || !b.issueDate) {
    res.status(400).json({ error: 'Nama penerima, judul sertifikat, dan tanggal terbit wajib diisi.' });
    return;
  }
  const year = String(b.issueDate).slice(0, 4) || new Date().getFullYear();
  const seq = String(db.certificates.length + 1).padStart(4, '0');
  const certNumber = `GCC-CERT-${year}-${seq}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const hash = crypto.createHash('sha256').update(`${certNumber}|${b.holderName}|${b.title}`).digest('hex').slice(0, 16).toUpperCase();
  const cert = {
    id: genId('CRT'),
    certNumber,
    userId: b.userId || '',
    holderName: String(b.holderName).trim(),
    title: String(b.title).trim(),
    category: b.category || 'Pelatihan',
    issuer: String(b.issuer || 'BKK SMA Negeri 1 Subah').trim(),
    issueDate: String(b.issueDate),
    competencies: Array.isArray(b.competencies) ? b.competencies : [],
    status: 'valid',
    verificationHash: hash,
    createdAt: new Date().toISOString(),
  };
  db.certificates.unshift(cert);
  if (cert.userId) {
    addJourneyEvent(cert.userId, 'Sertifikat', `Sertifikat Terbit: ${cert.title}`, `No. ${cert.certNumber}`, cert.id);
    addNotification(cert.userId, 'Sertifikat Digital Tersedia', `${cert.title} (${cert.certNumber}) siap diunduh.`, 'sertifikat', 'certificates');
  }
  addAudit(req.user!, 'CREATE', 'certificates', cert.id, `Menerbitkan sertifikat ${cert.certNumber} untuk ${cert.holderName}.`);
  invalidateCache(['dashboard:', 'public:']);
  persistDatabaseSync();
  res.status(201).json(cert);
});

app.put('/api/certificates/:id/status', requirePermission('certificates', 'approve'), (req: AuthRequest, res) => {
  const cert = db.certificates.find((c) => c.id === req.params.id);
  if (!cert) { res.status(404).json({ error: 'Sertifikat tidak ditemukan.' }); return; }
  cert.status = req.body.status === 'revoked' ? 'revoked' : 'valid';
  addAudit(req.user!, 'STATUS_CHANGE', 'certificates', cert.id, `Status sertifikat ${cert.certNumber} diubah menjadi ${cert.status}.`);
  invalidateCache(['dashboard:', 'public:']);
  persistDatabaseSync();
  res.json(cert);
});

// --- APPROVAL CENTER (Module 11) ---
app.get('/api/approvals', requirePermission('approval_center', 'view'), (_req, res) => {
  res.json({ items: db.approvals });
});

app.post('/api/approvals/:id/decide', requirePermission('approval_center', 'approve'), (req: AuthRequest, res) => {
  const apv = db.approvals.find((a) => a.id === req.params.id);
  if (!apv) { res.status(404).json({ error: 'Pengajuan tidak ditemukan.' }); return; }
  const { decision, reviewerNote } = req.body || {};
  if (!['approved', 'rejected'].includes(decision)) {
    res.status(400).json({ error: 'Keputusan harus approved atau rejected.' });
    return;
  }
  apv.status = decision;
  apv.reviewerNote = String(reviewerNote || '').trim();
  apv.reviewedBy = req.user!.fullName;
  apv.reviewedAt = new Date().toISOString();

  if (apv.entityType === 'company') {
    const comp = db.companies.find((c) => c.id === apv.entityId);
    if (comp) {
      comp.status = decision === 'approved' ? 'verified' : 'suspended';
      comp.partnershipStatus = decision === 'approved' ? 'Aktif' : 'Nonaktif';
      comp.updatedAt = apv.reviewedAt;
      if (comp.userId) {
        addNotification(
          comp.userId,
          decision === 'approved' ? 'Perusahaan Terverifikasi' : 'Verifikasi Perusahaan Ditolak',
          decision === 'approved'
            ? `${comp.name} telah diverifikasi BKK. Seluruh fitur rekrutmen Company Portal kini aktif.`
            : `${comp.name} belum dapat diverifikasi. ${apv.reviewerNote || 'Hubungi admin BKK.'}`,
          'pengumuman',
          'company_portal',
        );
      }
    }
  } else if (apv.entityType === 'job') {
    const job = db.jobs.find((j) => j.id === apv.entityId);
    if (job) {
      job.status = decision === 'approved' ? 'open' : 'closed';
      job.updatedAt = apv.reviewedAt;
      if (decision === 'approved') {
        addNotification('all', 'Lowongan Baru Disetujui', `${job.title} — ${job.companyName}`, 'lowongan', 'jobs');
      }
      const comp = db.companies.find((c) => c.id === job.companyId);
      if (comp?.userId) {
        addNotification(
          comp.userId,
          decision === 'approved' ? 'Lowongan Dipublikasikan' : 'Lowongan Ditolak BKK',
          `${job.title}: ${decision === 'approved' ? 'sudah tayang di portal peserta.' : apv.reviewerNote || 'perlu revisi.'}`,
          'lowongan',
          'company_portal',
        );
      }
    }
  } else if (apv.entityType === 'program') {
    const prog = db.companyCompetencyPrograms.find((p) => p.id === apv.entityId);
    if (prog) {
      prog.status = decision === 'approved' ? 'approved' : 'rejected';
      prog.updatedAt = apv.reviewedAt;
      if (decision === 'approved' && !prog.linkedTrainingId) {
        const training = {
          id: genId('TRN'),
          title: prog.title,
          category: prog.type,
          organizer: prog.companyName,
          mode: 'Hybrid',
          location: 'BKK SMA Negeri 1 Subah / Mitra Industri',
          startDate: prog.startDate,
          endDate: prog.endDate || prog.startDate,
          quota: Math.max(1, Number(prog.quota) || 20),
          enrolledUserIds: [],
          competencies: [],
          description: prog.description,
          status: 'open',
          createdAt: apv.reviewedAt,
        };
        db.trainings.unshift(training);
        prog.linkedTrainingId = training.id;
        addNotification('all', 'Program Industri Baru Dibuka', `${prog.title} oleh ${prog.companyName}`, 'pelatihan', 'trainings');
      }
    }
  } else if (apv.entityType === 'partnership') {
    const ps = db.partnerships.find((p) => p.id === apv.entityId);
    if (ps) {
      ps.status = decision === 'approved' ? 'Aktif' : 'Ditolak';
      ps.updatedAt = apv.reviewedAt;
      const comp = db.companies.find((c) => c.id === ps.companyId);
      if (comp && decision === 'approved') {
        comp.partnershipStatus = 'Aktif';
        comp.updatedAt = apv.reviewedAt;
      }
    }
  }
  addAudit(req.user!, decision === 'approved' ? 'APPROVE' : 'REJECT', 'approvals', apv.id, `${apv.title}: ${decision}.`);
  invalidateCache(['dashboard:', 'public:']);
  persistDatabaseSync();
  res.json(apv);
});

// --- DATA QUALITY MONITOR (Module 12) ---
app.get('/api/admin/data-quality', requirePermission('data_quality', 'view'), (_req, res) => {
  const issues: Array<{ id: string; entity: string; recordId: string; name: string; severity: 'Tinggi' | 'Sedang' | 'Rendah'; issue: string; module: ModuleKey }> = [];
  for (const p of db.profiles) {
    if (!p.phone) issues.push({ id: `DQ-${p.id}-ph`, entity: 'Profil', recordId: p.id, name: p.fullName, severity: 'Tinggi', issue: 'Nomor HP belum diisi', module: 'career_profile' });
    if (!p.summary || p.summary.length < 20) issues.push({ id: `DQ-${p.id}-sm`, entity: 'Profil', recordId: p.id, name: p.fullName, severity: 'Sedang', issue: 'Ringkasan karier kurang dari 20 karakter', module: 'career_profile' });
    if (!Array.isArray(p.skills) || p.skills.length === 0) issues.push({ id: `DQ-${p.id}-sk`, entity: 'Profil', recordId: p.id, name: p.fullName, severity: 'Sedang', issue: 'Daftar keahlian masih kosong', module: 'career_profile' });
  }
  for (const c of db.companies) {
    if (!c.contactEmail || !c.contactPhone) issues.push({ id: `DQ-${c.id}-ct`, entity: 'Perusahaan', recordId: c.id, name: c.name, severity: 'Sedang', issue: 'Kontak perusahaan belum lengkap', module: 'company_portal' });
  }
  for (const j of db.jobs) {
    if (!Array.isArray(j.requiredCompetencies) || j.requiredCompetencies.length === 0) {
      issues.push({ id: `DQ-${j.id}-cp`, entity: 'Lowongan', recordId: j.id, name: j.title, severity: 'Rendah', issue: 'Kompetensi yang dibutuhkan belum dipetakan', module: 'jobs' });
    }
  }
  const avgCompletion = db.profiles.length > 0 ? Math.round(db.profiles.reduce((s, p) => s + (Number(p.completionScore) || 0), 0) / db.profiles.length) : 0;
  res.json({
    totalRecords: db.profiles.length + db.companies.length + db.jobs.length + db.trainings.length + db.certificates.length,
    avgProfileCompletion: avgCompletion,
    issuesCount: issues.length,
    issues,
  });
});

// --- DUPLICATE DETECTION (Module 13) ---
app.get('/api/admin/duplicates', requirePermission('duplicate_detection', 'view'), (_req, res) => {
  const groups: Array<{ key: string; type: string; reason: string; records: any[] }> = [];
  const byEmail = new Map<string, any[]>();
  const byNameYear = new Map<string, any[]>();
  for (const p of db.profiles) {
    const em = String(p.email || '').trim().toLowerCase();
    if (em) byEmail.set(em, [...(byEmail.get(em) || []), p]);
    const ny = `${String(p.fullName || '').trim().toLowerCase()}|${p.graduationYear}`;
    if (p.fullName) byNameYear.set(ny, [...(byNameYear.get(ny) || []), p]);
  }
  for (const [em, recs] of byEmail.entries()) {
    if (recs.length > 1) groups.push({ key: `email:${em}`, type: 'Profil Peserta', reason: `Email ganda: ${em}`, records: recs });
  }
  for (const [ny, recs] of byNameYear.entries()) {
    if (recs.length > 1) groups.push({ key: `name:${ny}`, type: 'Profil Peserta', reason: `Nama & tahun lulus identik`, records: recs });
  }
  const compByName = new Map<string, any[]>();
  for (const c of db.companies) {
    const cn = String(c.name || '').trim().toLowerCase();
    compByName.set(cn, [...(compByName.get(cn) || []), c]);
  }
  for (const [cn, recs] of compByName.entries()) {
    if (recs.length > 1) groups.push({ key: `comp:${cn}`, type: 'Perusahaan', reason: `Nama perusahaan ganda`, records: recs });
  }
  res.json({ groups });
});

app.post('/api/admin/duplicates/resolve', requirePermission('duplicate_detection', 'delete'), (req: AuthRequest, res) => {
  const { entityType, removeId } = req.body || {};
  if (entityType === 'Perusahaan') {
    db.companies = db.companies.filter((c) => c.id !== removeId);
  } else {
    db.profiles = db.profiles.filter((p) => p.id !== removeId);
  }
  addAudit(req.user!, 'DEDUPLICATE', entityType || 'profiles', removeId, `Menghapus entri duplikat ${removeId}.`);
  invalidateCache(['dashboard:']);
  persistDatabaseSync();
  res.json({ ok: true });
});

// --- BULK DATA MANAGEMENT (Module 14) ---
app.post('/api/admin/bulk/import', requirePermission('bulk_data', 'create'), (req: AuthRequest, res) => {
  const { target, rows } = req.body || {};
  if (!Array.isArray(rows) || rows.length === 0) {
    res.status(400).json({ error: 'Tidak ada baris data yang dikirim.' });
    return;
  }
  if (rows.length > 500) {
    res.status(400).json({ error: 'Maksimal 500 baris per impor untuk menjaga performa.' });
    return;
  }
  let created = 0;
  let skipped = 0;
  const now = new Date().toISOString();
  if (target === 'profiles') {
    for (const r of rows) {
      if (!r || typeof r !== 'object' || hasForbiddenObjectKeys(r)) {
        skipped++;
        continue;
      }
      const fullName = sanitizeTextField(r.fullName, 120);
      const email = sanitizeTextField(r.email, 254).toLowerCase();
      if (!fullName || !isValidEmail(email) || db.profiles.some((p) => String(p.email || '').toLowerCase() === email)) {
        skipped++;
        continue;
      }
      const schoolOrigin = sanitizeTextField(r.schoolOrigin || 'SMA Negeri 1 Subah', 120);
      const gradYear = Number(r.graduationYear);
      const safeGradYear = Number.isFinite(gradYear) && gradYear >= 1980 && gradYear <= 2100 ? Math.trunc(gradYear) : new Date().getFullYear();
      const p: any = {
        id: genId('PRF'),
        userId: genId('USR'),
        fullName,
        email,
        phone: sanitizeTextField(r.phone, 32),
        graduationYear: safeGradYear,
        schoolOrigin,
        major: sanitizeTextField(r.major || 'MIPA', 60),
        employmentStatus: ['Mencari Kerja', 'Bekerja', 'Wirausaha', 'Kuliah', 'Pelatihan'].includes(r.employmentStatus) ? r.employmentStatus : 'Mencari Kerja',
        location: sanitizeTextField(r.location || 'Batang', 80),
        headline: sanitizeTextField(r.headline, 160),
        summary: sanitizeTextField(r.summary, 1000),
        skills: typeof r.skills === 'string' ? r.skills.split(';').map((s: string) => sanitizeTextField(s, 60)).filter(Boolean).slice(0, 30) : [],
        preferredCategories: [],
        education: [{ school: schoolOrigin, degree: 'SMA', year: String(safeGradYear) }],
        experience: [],
        languages: ['Bahasa Indonesia'],
        consentShareWithCompany: false,
        completionScore: 0,
        updatedAt: now,
      };
      p.completionScore = computeProfileCompletion(p);
      db.profiles.unshift(p);
      created++;
    }
  } else if (target === 'companies') {
    for (const r of rows) {
      if (!r || typeof r !== 'object' || hasForbiddenObjectKeys(r)) {
        skipped++;
        continue;
      }
      const compName = sanitizeTextField(r.name, 120);
      const contactEmail = sanitizeTextField(r.contactEmail, 254).toLowerCase();
      if (!compName || (contactEmail && !isValidEmail(contactEmail)) || db.companies.some((c) => c.name.toLowerCase() === compName.toLowerCase())) {
        skipped++;
        continue;
      }
      const pYear = Number(r.partnershipYear);
      db.companies.unshift({
        id: genId('CMP'),
        name: compName,
        industry: sanitizeTextField(r.industry || 'Umum', 80),
        city: sanitizeTextField(r.city || 'Batang', 80),
        contactName: sanitizeTextField(r.contactName, 120),
        contactEmail,
        contactPhone: sanitizeTextField(r.contactPhone, 32),
        description: sanitizeTextField(r.description, 1000),
        status: 'verified',
        partnershipYear: Number.isFinite(pYear) && pYear >= 1990 && pYear <= 2100 ? Math.trunc(pYear) : new Date().getFullYear(),
        requiredCompetencies: typeof r.requiredCompetencies === 'string' ? r.requiredCompetencies.split(';').map((s: string) => sanitizeTextField(s, 60)).filter(Boolean).slice(0, 30) : [],
        createdAt: now,
      });
      created++;
    }
  }
  addAudit(req.user!, 'BULK_IMPORT', String(target), `BATCH-${created}`, `Impor massal: ${created} ditambahkan, ${skipped} dilewati (duplikat/tidak valid).`);
  invalidateCache(['dashboard:', 'public:']);
  persistDatabaseSync();
  res.json({ created, skipped });
});

app.get('/api/admin/bulk/export/:target', requirePermission('bulk_data', 'export'), (req, res) => {
  const target = req.params.target;
  let headers: string[] = [];
  let rows: any[] = [];
  if (target === 'profiles') {
    headers = ['id', 'fullName', 'email', 'phone', 'graduationYear', 'schoolOrigin', 'major', 'employmentStatus', 'location', 'completionScore'];
    rows = db.profiles;
  } else if (target === 'companies') {
    headers = ['id', 'name', 'industry', 'city', 'contactName', 'contactEmail', 'contactPhone', 'status', 'partnershipYear'];
    rows = db.companies;
  } else if (target === 'jobs') {
    headers = ['id', 'title', 'companyName', 'category', 'location', 'employmentType', 'deadline', 'quota', 'status'];
    rows = db.jobs;
  } else if (target === 'certificates') {
    headers = ['id', 'certNumber', 'holderName', 'title', 'category', 'issuer', 'issueDate', 'status'];
    rows = db.certificates;
  } else {
    res.status(400).json({ error: 'Target ekspor tidak dikenal.' });
    return;
  }
  const csv = [headers.join(','), ...rows.map((r) => headers.map((h) => csvEscape(r[h])).join(','))].join('\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="gcc-${target}-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send(csv);
});

// --- REMINDER CENTER (Module 15) ---
app.get('/api/reminders', requireAuth, (req: AuthRequest, res) => {
  const isStaff = req.user!.role === 'super_admin' || req.user!.role === 'admin_bkk' || req.user!.role === 'konselor';
  const items = isStaff ? db.reminders : db.reminders.filter((r) => r.targetRole === 'all' || r.targetRole === req.user!.role);
  res.json({ items });
});

app.post('/api/reminders', requirePermission('reminders', 'create'), (req: AuthRequest, res) => {
  const b = req.body || {};
  if (!b.title || !b.dueDate) { res.status(400).json({ error: 'Judul dan tanggal pengingat wajib diisi.' }); return; }
  const item = {
    id: genId('RMD'),
    title: String(b.title).trim(),
    category: b.category || 'Sistem',
    dueDate: String(b.dueDate),
    targetRole: b.targetRole || 'all',
    priority: b.priority || 'Sedang',
    status: 'active',
    message: String(b.message || '').trim(),
    createdAt: new Date().toISOString(),
  };
  db.reminders.unshift(item);
  addAudit(req.user!, 'CREATE', 'reminders', item.id, `Membuat pengingat ${item.title}.`);
  invalidateCache(['dashboard:']);
  persistDatabaseSync();
  res.status(201).json(item);
});

app.post('/api/reminders/:id/dispatch', requirePermission('reminders', 'edit'), (req: AuthRequest, res) => {
  const item = db.reminders.find((r) => r.id === req.params.id);
  if (!item) { res.status(404).json({ error: 'Pengingat tidak ditemukan.' }); return; }
  item.status = 'sent';
  const target = item.targetRole === 'all' ? 'all' : `role:${item.targetRole}`;
  addNotification(target, `Pengingat: ${item.title}`, item.message || `Jatuh tempo ${item.dueDate}`, 'pengumuman', 'reminders');
  addAudit(req.user!, 'DISPATCH', 'reminders', item.id, `Mengirim notifikasi pengingat ${item.title}.`);
  persistDatabaseSync();
  res.json(item);
});

// --- SCHEDULED REPORTS (Module 16) ---
app.get('/api/scheduled-reports', requirePermission('scheduled_reports', 'view'), (_req, res) => {
  res.json({ items: db.scheduledReports });
});

app.post('/api/scheduled-reports', requirePermission('scheduled_reports', 'create'), (req: AuthRequest, res) => {
  const b = req.body || {};
  if (!b.name || !b.recipientEmail) { res.status(400).json({ error: 'Nama laporan dan email penerima wajib diisi.' }); return; }
  const item = {
    id: genId('SCH'),
    name: String(b.name).trim(),
    reportType: b.reportType || 'Evaluasi BKK',
    cadence: b.cadence || 'Bulanan',
    recipientEmail: String(b.recipientEmail).trim(),
    format: b.format === 'JSON' ? 'JSON' : 'CSV',
    nextRunDate: String(b.nextRunDate || new Date().toISOString().slice(0, 10)),
    active: true,
    createdAt: new Date().toISOString(),
  };
  db.scheduledReports.unshift(item);
  addAudit(req.user!, 'CREATE', 'scheduled_reports', item.id, `Menjadwalkan laporan ${item.name}.`);
  persistDatabaseSync();
  res.status(201).json(item);
});

app.post('/api/scheduled-reports/:id/run', requirePermission('scheduled_reports', 'export'), (req: AuthRequest, res) => {
  const item = db.scheduledReports.find((s) => s.id === req.params.id);
  if (!item) { res.status(404).json({ error: 'Jadwal laporan tidak ditemukan.' }); return; }
  item.lastRunAt = new Date().toISOString();
  addAudit(req.user!, 'RUN_REPORT', 'scheduled_reports', item.id, `Menghasilkan laporan ${item.name} (${item.format}).`);
  persistDatabaseSync();
  const summary = buildDashboardSummary({});
  res.json({ report: item, generatedAt: item.lastRunAt, snapshot: summary.totals, alumniGrowth: summary.alumniGrowth });
});

// --- SYSTEM HEALTH MONITORING (Module 17) ---
app.get('/api/admin/health', requirePermission('system_health', 'view'), (_req, res) => {
  const mem = process.memoryUsage();
  let dbSizeBytes = 0;
  try { dbSizeBytes = fs.statSync(DB_FILE).size; } catch { dbSizeBytes = 0; }
  res.json({
    status: 'sehat',
    uptimeSeconds: Math.floor((Date.now() - serverBootTime) / 1000),
    requestsServed: requestCounter,
    cache: {
      entries: cacheStore.size,
      hits: cacheHits,
      misses: cacheMisses,
      hitRate: cacheHits + cacheMisses > 0 ? Math.round((cacheHits / (cacheHits + cacheMisses)) * 100) : 0,
    },
    memoryMb: Math.round((mem.rss / 1024 / 1024) * 10) / 10,
    dbSizeBytes,
    activeSessions: sessions.size,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
    collections: {
      users: db.users.length,
      profiles: db.profiles.length,
      companies: db.companies.length,
      jobs: db.jobs.length,
      trainings: db.trainings.length,
      applications: db.applications.length,
      interviews: db.interviews.length,
      certificates: db.certificates.length,
      portfolios: db.portfolios.length,
      approvals: db.approvals.length,
      auditLogs: db.auditLogs.length,
    },
    timestamp: new Date().toISOString(),
  });
});

app.post('/api/admin/cache/clear', requirePermission('system_health', 'view'), (req: AuthRequest, res) => {
  cacheStore.clear();
  addAudit(req.user!, 'CLEAR_CACHE', 'system', 'CACHE', 'Membersihkan seluruh cache server.');
  persistDatabaseSync();
  res.json({ ok: true });
});

// --- BACKUP & RESTORE (Module 18) ---
app.get('/api/admin/backups', requirePermission('backup_restore', 'view'), (_req, res) => {
  res.json({ items: db.backups });
});

app.post('/api/admin/backups', requirePermission('backup_restore', 'create'), (req: AuthRequest, res) => {
  const label = sanitizeTextField(req.body?.label || `Backup ${new Date().toLocaleDateString('id-ID')}`, 120);
  const id = genId('BKP');
  const filePath = path.resolve(BACKUP_DIR, `${id}.json`);
  const payload = JSON.stringify(db);
  fs.writeFileSync(filePath, payload, { encoding: 'utf8', mode: 0o600 });
  const record = {
    id,
    label,
    createdBy: req.user!.fullName,
    createdAt: new Date().toISOString(),
    recordCount: db.profiles.length + db.companies.length + db.jobs.length + db.trainings.length + db.certificates.length + db.applications.length,
    sizeBytes: Buffer.byteLength(payload, 'utf8'),
  };
  db.backups.unshift(record);
  addAudit(req.user!, 'BACKUP', 'backups', id, `Membuat cadangan database: ${label}.`);
  persistDatabaseSync();
  res.status(201).json(record);
});

app.post('/api/admin/backups/:id/restore', requireAuth, (req: AuthRequest, res) => {
  if (req.user!.role !== 'super_admin') {
    res.status(403).json({ error: 'Hanya Super Admin yang dapat memulihkan database.' });
    return;
  }
  const safeId = String(req.params.id).replace(/[^A-Z0-9-]/gi, '');
  const resolved = path.resolve(BACKUP_DIR, `${safeId}.json`);
  if (!resolved.startsWith(BACKUP_DIR + path.sep) || !fs.existsSync(resolved)) {
    res.status(404).json({ error: 'File cadangan tidak ditemukan.' });
    return;
  }
  let restored: any;
  try {
    restored = JSON.parse(fs.readFileSync(resolved, 'utf8'));
  } catch {
    res.status(400).json({ error: 'File cadangan rusak atau bukan JSON valid.' });
    return;
  }
  if (!restored || typeof restored !== 'object' || Array.isArray(restored) || hasForbiddenObjectKeys(restored) || !Array.isArray(restored.users)) {
    res.status(400).json({ error: 'Struktur data cadangan tidak valid.' });
    return;
  }
  const currentBackups = db.backups;
  const sanitizedMatrix = sanitizeRolePermissionsMatrix(restored.rolePermissions, DEFAULT_ROLE_PERMISSIONS);
  db = {
    ...createEmptyDb(),
    ...restored,
    backups: currentBackups,
    rolePermissions: sanitizedMatrix.matrix || structuredClone(DEFAULT_ROLE_PERMISSIONS),
    siteSettings: resolveSiteSettings(restored.siteSettings),
  };
  const authHeader = req.headers.authorization;
  const currentToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
  revokeUserSessions(req.user!.id, currentToken);
  for (const [tok, sess] of sessions.entries()) {
    if (tok !== currentToken && sess.userId !== req.user!.id) {
      sessions.delete(tok);
    }
  }
  addAudit(req.user!, 'RESTORE', 'backups', safeId, `Memulihkan database dari cadangan ${safeId}.`);
  invalidateCache(['dashboard:', 'public:']);
  persistDatabaseSync();
  res.json({ ok: true, restoredId: safeId });
});

app.get('/api/admin/backups/export-json', requireAuth, (req: AuthRequest, res) => {
  if (req.user!.role !== 'super_admin') {
    res.status(403).json({ error: 'Hanya Super Admin yang dapat mengekspor cadangan penuh JSON.' });
    return;
  }
  const safeSnapshot = {
    ...db,
    users: db.users.map(sanitizeUser),
  };
  addAudit(req.user!, 'EXPORT_BACKUP_JSON', 'backups', 'FULL_EXPORT', 'Mengekspor salinan cadangan penuh JSON.');
  persistDatabaseSync();
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="gcc-backup-${new Date().toISOString().slice(0, 10)}.json"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  res.send(JSON.stringify(safeSnapshot, null, 2));
});

// Explicit Sample Data Toggle
app.post('/api/admin/sample-data/load', requirePermission('backup_restore', 'create'), (req: AuthRequest, res) => {
  res.json(loadSampleDataset(req.user!));
});

app.post('/api/admin/sample-data/clear', requirePermission('backup_restore', 'create'), (req: AuthRequest, res) => {
  res.json(clearSampleDataset(req.user!));
});

// --- ROLE PERMISSION MATRIX (Module 19) ---
app.get('/api/admin/permissions', requirePermission('role_permissions', 'view'), (_req, res) => {
  res.json({ matrix: db.rolePermissions });
});

app.put('/api/admin/permissions', requireAuth, (req: AuthRequest, res) => {
  if (req.user!.role !== 'super_admin') {
    res.status(403).json({ error: 'Hanya Super Admin yang dapat mengubah matriks hak akses.' });
    return;
  }
  const { matrix } = req.body || {};
  const sanitized = sanitizeRolePermissionsMatrix(matrix, DEFAULT_ROLE_PERMISSIONS);
  if (sanitized.error || !sanitized.matrix) {
    res.status(400).json({ error: sanitized.error || 'Format matriks hak akses tidak valid.' });
    return;
  }
  db.rolePermissions = sanitized.matrix as DatabaseSchema['rolePermissions'];
  addAudit(req.user!, 'UPDATE', 'role_permissions', 'MATRIX', 'Memperbarui matriks hak akses berbasis peran.');
  persistDatabaseSync();
  res.json({ matrix: db.rolePermissions });
});

// --- HELP & FAQ (Module 21) ---
app.get('/api/faqs', (_req, res) => {
  res.json({ items: db.faqs });
});

app.post('/api/faqs', requirePermission('help_faq', 'create'), (req: AuthRequest, res) => {
  const b = req.body || {};
  if (!b.question || !b.answer) { res.status(400).json({ error: 'Pertanyaan dan jawaban wajib diisi.' }); return; }
  const item = {
    id: genId('FAQ'),
    category: b.category || 'Akun & Keamanan',
    question: String(b.question).trim(),
    answer: String(b.answer).trim(),
    order: db.faqs.length + 1,
  };
  db.faqs.push(item);
  invalidateCache(['public:']);
  addAudit(req.user!, 'CREATE', 'faqs', item.id, `Menambah FAQ: ${item.question}`);
  persistDatabaseSync();
  res.status(201).json(item);
});

// --- CAREER CONSULTATIONS (Module 22) ---
app.get('/api/consultations', requireAuth, (req: AuthRequest, res) => {
  const isStaff = req.user!.role === 'super_admin' || req.user!.role === 'admin_bkk' || req.user!.role === 'konselor';
  const items = isStaff ? db.consultations : db.consultations.filter((c) => c.userId === req.user!.id);
  res.json({ items });
});

app.post('/api/consultations', requireAuth, (req: AuthRequest, res) => {
  const b = req.body || {};
  if (!b.topic || !b.preferredDate) { res.status(400).json({ error: 'Topik dan tanggal konsultasi wajib diisi.' }); return; }
  const item = {
    id: genId('CON'),
    userId: req.user!.id,
    participantName: req.user!.fullName,
    topic: String(b.topic).trim(),
    category: b.category || 'Karier',
    preferredDate: String(b.preferredDate),
    preferredTime: String(b.preferredTime || '09:00'),
    notes: String(b.notes || '').trim(),
    status: 'Menunggu',
    createdAt: new Date().toISOString(),
  };
  db.consultations.unshift(item);
  addJourneyEvent(req.user!.id, 'Konsultasi', `Pengajuan Konsultasi: ${item.topic}`, `${item.preferredDate} ${item.preferredTime}`, item.id);
  addNotification('role:konselor', 'Permintaan Konsultasi Baru', `${item.participantName} — ${item.topic}`, 'jadwal', 'consultations');
  addAudit(req.user!, 'CREATE', 'consultations', item.id, `Mengajukan konsultasi karier: ${item.topic}`);
  persistDatabaseSync();
  res.status(201).json(item);
});

app.put('/api/consultations/:id', requireAuth, (req: AuthRequest, res) => {
  const isStaff = req.user!.role === 'super_admin' || req.user!.role === 'admin_bkk' || req.user!.role === 'konselor';
  if (!isStaff) { res.status(403).json({ error: 'Hanya konselor atau admin yang dapat memperbarui status sesi.' }); return; }
  const item = db.consultations.find((c) => c.id === req.params.id);
  if (!item) { res.status(404).json({ error: 'Sesi konsultasi tidak ditemukan.' }); return; }
  item.status = req.body.status || item.status;
  if (req.body.counselorNote !== undefined) item.counselorNote = String(req.body.counselorNote);
  addNotification(item.userId, 'Pembaruan Jadwal Konsultasi', `${item.topic}: ${item.status}`, 'jadwal', 'consultations');
  addAudit(req.user!, 'UPDATE', 'consultations', item.id, `Status konsultasi diubah ke ${item.status}.`);
  persistDatabaseSync();
  res.json(item);
});

// --- NOTIFICATIONS ---
app.get('/api/notifications', requireAuth, (req: AuthRequest, res) => {
  const items = db.notifications
    .filter((n) => n.userId === 'all' || n.userId === req.user!.id || n.userId === `role:${req.user!.role}`)
    .slice(0, 60)
    .map((n) => ({
      ...n,
      read: (n.isReadBy || []).includes(req.user!.id),
    }));
  res.json({ items });
});

app.post('/api/notifications/read-all', requireAuth, (req: AuthRequest, res) => {
  for (const n of db.notifications) {
    const targeted = n.userId === 'all' || n.userId === req.user!.id || n.userId === `role:${req.user!.role}`;
    if (targeted && !(n.isReadBy || []).includes(req.user!.id)) {
      n.isReadBy = [...(n.isReadBy || []), req.user!.id];
    }
  }
  persistDatabaseSync();
  res.json({ ok: true });
});

app.post('/api/notifications/:id/read', requireAuth, (req: AuthRequest, res) => {
  const n = db.notifications.find((x) => x.id === req.params.id);
  if (!n) {
    res.status(404).json({ error: 'Notifikasi tidak ditemukan.' });
    return;
  }
  const targeted = n.userId === 'all' || n.userId === req.user!.id || n.userId === `role:${req.user!.role}`;
  if (!targeted) {
    res.status(403).json({ error: 'Tidak memiliki izin mengakses notifikasi ini.' });
    return;
  }
  if (!(n.isReadBy || []).includes(req.user!.id)) {
    n.isReadBy = [...(n.isReadBy || []), req.user!.id];
    persistDatabaseSync();
  }
  res.json({ ok: true });
});

// --- AUDIT LOGS ---
app.get('/api/admin/audit-logs', requirePermission('audit_logs', 'view'), (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const rows = q ? db.auditLogs.filter((l) => `${l.actorName} ${l.action} ${l.entityType} ${l.detail}`.toLowerCase().includes(q)) : db.auditLogs;
  res.json({ items: rows.slice(0, 150) });
});

// --- GAS DOCS BUNDLE ---
app.get('/api/admin/gas-bundle', requirePermission('gas_docs', 'view'), (_req, res) => {
  let codeGs = '';
  let relationshipsMd = '';
  try { codeGs = fs.readFileSync(path.resolve(__dirname, 'docs/gas/Code.gs'), 'utf8'); } catch { codeGs = '// File docs/gas/Code.gs tidak ditemukan.'; }
  try { relationshipsMd = fs.readFileSync(path.resolve(__dirname, 'docs/RELATIONSHIPS.md'), 'utf8'); } catch { relationshipsMd = '# Dokumentasi tidak ditemukan.'; }
  res.json({ codeGs, relationshipsMd });
});

// --- AI ENDPOINTS (Gemini Interactions API, server-side only) ---
app.post('/api/ai/interview-sim', requireAuth, async (req: AuthRequest, res) => {
  if (!applyRateLimit(aiLimiter, req, res, `ai:${req.user!.id}`)) return;
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({ error: 'Layanan AI belum aktif karena GEMINI_API_KEY belum dikonfigurasi pada Settings > Secrets.' });
    return;
  }
  const { targetRole, companyType, messages } = req.body || {};
  if (!targetRole) {
    res.status(400).json({ error: 'Posisi tujuan wawancara wajib diisi.' });
    return;
  }
  try {
    const historyText = Array.isArray(messages)
      ? messages.map((m: any) => `${m.sender === 'user' ? 'Kandidat' : 'Pewawancara HR'}: ${String(m.text || '').slice(0, 1200)}`).join('\n')
      : '';
    const prompt = historyText
      ? `Lanjutkan simulasi wawancara kerja untuk posisi "${String(targetRole)}" (${String(companyType || 'Industri Umum')}).\nRiwayat percakapan:\n${historyText}\nBerikan evaluasi singkat jawaban terakhir kandidat (kekuatan & saran perbaikan konkret), lalu ajukan 1 pertanyaan wawancara lanjutan yang relevan dalam Bahasa Indonesia profesional.`
      : `Mulai simulasi wawancara kerja untuk lulusan SMA/SMK pada posisi "${String(targetRole)}" (${String(companyType || 'Industri Umum')}). Sapa kandidat dengan ramah dan ajukan 1 pertanyaan pembuka wawancara yang realistis dalam Bahasa Indonesia.`;

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      system_instruction: 'Anda adalah Pewawancara HR profesional untuk BKK SMA Negeri 1 Subah (Ganesha Career Center). Gunakan Bahasa Indonesia yang sopan, realistis, jelas, dan membangun. Gunakan format JSON sesuai skema.',
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            reply: { type: 'string', description: 'Pertanyaan wawancara selanjutnya atau sapaan pembuka.' },
            feedback: { type: 'string', description: 'Evaluasi singkat atas jawaban terakhir kandidat (kosong jika pembuka).' },
            strengths: { type: 'array', items: { type: 'string' }, description: 'Poin kuat kandidat.' },
            improvements: { type: 'array', items: { type: 'string' }, description: 'Saran perbaikan praktis.' },
            readinessScore: { type: 'integer', description: 'Skor kesiapan 0-100 berdasarkan jawaban terakhir, atau 0 jika belum ada jawaban.' },
          },
          required: ['reply', 'feedback', 'strengths', 'improvements', 'readinessScore'],
        },
      },
    });
    const parsed = JSON.parse(interaction.output_text?.trim() || '{}');
    res.json(parsed);
  } catch (err) {
    const mapped = extractGeminiError(err);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

app.post('/api/ai/career-consult', requireAuth, async (req: AuthRequest, res) => {
  if (!applyRateLimit(aiLimiter, req, res, `ai:${req.user!.id}`)) return;
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({ error: 'Layanan AI belum aktif karena GEMINI_API_KEY belum dikonfigurasi pada Settings > Secrets.' });
    return;
  }
  const { question } = req.body || {};
  if (!question || String(question).trim().length < 5) {
    res.status(400).json({ error: 'Tuliskan pertanyaan karier Anda terlebih dahulu.' });
    return;
  }
  try {
    const profile = db.profiles.find((p) => p.userId === req.user!.id);
    const context = profile
      ? `Profil peserta: jurusan ${profile.major}, lulus ${profile.graduationYear}, status ${profile.employmentStatus}, keahlian: ${(profile.skills || []).join(', ') || 'belum diisi'}.`
      : 'Peserta belum melengkapi profil karier.';
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: `${context}\n\nPertanyaan konsultasi: ${String(question).slice(0, 1500)}`,
      system_instruction: 'Anda adalah Konselor Karier resmi Ganesha Career Center BKK SMA Negeri 1 Subah. Berikan panduan praktis, terstruktur, realistis, dan ramah bagi lulusan SMA/SMK dalam Bahasa Indonesia. Gunakan paragraf singkat atau poin yang mudah dibaca.',
      store: false,
    });
    res.json({ advice: interaction.output_text?.trim() || 'Belum ada jawaban yang dihasilkan.' });
  } catch (err) {
    const mapped = extractGeminiError(err);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

app.post('/api/ai/competency-match', requireAuth, async (req: AuthRequest, res) => {
  if (!applyRateLimit(aiLimiter, req, res, `ai:${req.user!.id}`)) return;
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({ error: 'Layanan AI belum aktif karena GEMINI_API_KEY belum dikonfigurasi pada Settings > Secrets.' });
    return;
  }
  try {
    const summary = buildDashboardSummary({});
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: `Analisis kebutuhan kompetensi industri vs ketersediaan skill lulusan saat ini: ${JSON.stringify(summary.competencyDemand)}. Total peserta: ${summary.totals.participants}, lowongan aktif: ${summary.totals.openJobs}. Berikan ringkasan eksekutif 3 rekomendasi pelatihan prioritas untuk BKK SMA Negeri 1 Subah dalam Bahasa Indonesia.`,
      system_instruction: 'Anda adalah analis kurikulum & penyerapan tenaga kerja BKK SMA Negeri 1 Subah. Jawab ringkas, berbasis angka yang diberikan, tanpa mengarang statistik.',
      store: false,
    });
    res.json({ analysis: interaction.output_text?.trim() || '' });
  } catch (err) {
    const mapped = extractGeminiError(err);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// ---------------------------------------------------------------------------
// COMPANY PORTAL (Comprehensive Partner Recruitment & Partnership Suite)
// ---------------------------------------------------------------------------
const CANONICAL_ATS_STAGES = [
  'Lamaran masuk',
  'Seleksi administrasi',
  'Lolos administrasi',
  'Tes kompetensi',
  'Wawancara',
  'Diterima',
  'Tidak diterima',
  'Menunggu konfirmasi mulai bekerja',
] as const;

function normalizeAtsStage(raw: unknown): string {
  const s = String(raw || '').trim();
  const map: Record<string, string> = {
    Diajukan: 'Lamaran masuk',
    'Seleksi Administrasi': 'Seleksi administrasi',
    'Tes Kompetensi': 'Tes kompetensi',
    'Tidak Lolos': 'Tidak diterima',
  };
  const mapped = map[s] || s;
  return (CANONICAL_ATS_STAGES as readonly string[]).includes(mapped) ? mapped : 'Lamaran masuk';
}

function getEffectiveHrRole(user: StoredUser): HrRole {
  return user.hrRole || 'hrd_manager';
}

function isStaffAdmin(user: StoredUser): boolean {
  return user.role === 'super_admin' || user.role === 'admin_bkk';
}

function resolveCompanyForRequest(
  req: AuthRequest,
  res: Response,
  opts: { requireVerified?: boolean; allowedHrRoles?: HrRole[]; explicitCompanyId?: string } = {},
): any | null {
  const user = req.user!;
  const isAdmin = isStaffAdmin(user);
  if (!isAdmin && user.role !== 'perusahaan') {
    res.status(403).json({ error: 'Hanya Perusahaan Mitra dan Administrator BKK yang dapat mengakses Company Portal.' });
    return null;
  }
  const requestedId = String(opts.explicitCompanyId || req.query.companyId || req.body?.companyId || '').trim();
  let company: any = null;
  if (isAdmin) {
    company = requestedId ? db.companies.find((c) => c.id === requestedId) : db.companies[0] || null;
  } else {
    const owned = db.companies.find((c) => c.id === user.companyId || c.userId === user.id);
    if (requestedId && owned && requestedId !== owned.id) {
      res.status(403).json({ error: 'Anda hanya dapat mengakses data perusahaan Anda sendiri.' });
      return null;
    }
    company = owned || null;
  }
  if (!company) {
    res.status(404).json({ error: 'Profil perusahaan belum terdaftar. Silakan daftarkan perusahaan terlebih dahulu.' });
    return null;
  }
  if (!isAdmin && opts.allowedHrRoles && opts.allowedHrRoles.length > 0) {
    const hrRole = getEffectiveHrRole(user);
    if (!opts.allowedHrRoles.includes(hrRole)) {
      res.status(403).json({ error: `Akses ditolak. Diperlukan peran ${opts.allowedHrRoles.join(' / ')}.` });
      return null;
    }
  }
  if (!isAdmin && opts.requireVerified && company.status !== 'verified') {
    res.status(403).json({ error: 'Perusahaan Anda belum diverifikasi oleh Administrator BKK. Fitur rekrutmen penuh aktif setelah verifikasi disetujui.' });
    return null;
  }
  return company;
}

function buildSafeTalentCandidate(p: any, companyId: string, companyJobs: any[]) {
  const consent = Boolean(p.consentShareWithCompany);
  const certs = db.certificates.filter((c) => c.userId === p.userId && c.status === 'valid');
  const portfolios = db.portfolios.filter((pf) => pf.userId === p.userId && pf.visibility !== 'private');
  let bestScore = 0;
  let bestJobTitle = '';
  for (const j of companyJobs) {
    if (j.status === 'archived') continue;
    const sc = computeSkillMatch(p.skills || [], j.requiredCompetencies || []);
    if (sc >= bestScore) {
      bestScore = sc;
      bestJobTitle = j.title;
    }
  }
  const fav = db.companyFavorites.find((f) => f.companyId === companyId && f.candidateUserId === p.userId);
  return {
    id: p.id,
    userId: p.userId,
    fullName: p.fullName,
    schoolOrigin: p.schoolOrigin || 'SMA Negeri 1 Subah',
    major: p.major || '-',
    graduationYear: p.graduationYear || new Date().getFullYear(),
    employmentStatus: p.employmentStatus || 'Mencari Kerja',
    location: p.location || '',
    headline: consent ? p.headline || '' : '',
    summary: consent ? p.summary || '' : '',
    skills: Array.isArray(p.skills) ? p.skills : [],
    preferredCategories: Array.isArray(p.preferredCategories) ? p.preferredCategories : [],
    education: consent && Array.isArray(p.education) ? p.education : [],
    experience: consent && Array.isArray(p.experience) ? p.experience : [],
    certificatesCount: certs.length,
    certificateTitles: certs.map((c) => c.title),
    portfolioCount: portfolios.length,
    consentShareWithCompany: consent,
    // Strictly mask email, phone, and NEVER include KTP/Ijazah/BPJS/NPWP/NISN!
    contactEmail: consent ? p.email : undefined,
    contactPhone: consent ? p.phone : undefined,
    matchScore: bestScore,
    bestJobTitle: bestJobTitle || undefined,
    isFavorite: Boolean(fav),
    favoriteNote: fav?.note || '',
    completionScore: p.completionScore || 0,
  };
}

// A. Overview & Companies List for Admin Switcher
app.get('/api/company-portal/companies-list', requireAuth, (req: AuthRequest, res) => {
  const user = req.user!;
  if (isStaffAdmin(user)) {
    res.json({
      items: db.companies.map((c) => ({
        id: c.id,
        name: c.name,
        industry: c.industry,
        city: c.city,
        status: c.status,
        partnershipStatus: c.partnershipStatus || (c.status === 'verified' ? 'Aktif' : 'Dalam Pengajuan'),
      })),
    });
    return;
  }
  if (user.role === 'perusahaan') {
    const owned = db.companies.filter((c) => c.id === user.companyId || c.userId === user.id);
    res.json({
      items: owned.map((c) => ({
        id: c.id,
        name: c.name,
        industry: c.industry,
        city: c.city,
        status: c.status,
        partnershipStatus: c.partnershipStatus || (c.status === 'verified' ? 'Aktif' : 'Dalam Pengajuan'),
      })),
    });
    return;
  }
  res.status(403).json({ error: 'Tidak memiliki akses ke Company Portal.' });
});

app.post('/api/company-portal/register-company', requireAuth, (req: AuthRequest, res) => {
  if (req.user!.role !== 'perusahaan' && !isStaffAdmin(req.user!)) {
    res.status(403).json({ error: 'Hanya akun Perusahaan atau Admin BKK yang dapat mendaftarkan profil perusahaan.' });
    return;
  }
  const b = req.body || {};
  if (!b.name || !b.industry) {
    res.status(400).json({ error: 'Nama perusahaan dan bidang usaha wajib diisi.' });
    return;
  }
  const now = new Date().toISOString();
  const isAdmin = isStaffAdmin(req.user!);
  const comp = {
    id: genId('CMP'),
    userId: req.user!.role === 'perusahaan' ? req.user!.id : undefined,
    name: String(b.name).trim(),
    industry: String(b.industry).trim(),
    city: String(b.city || 'Batang').trim(),
    address: String(b.address || b.city || 'Batang').trim(),
    website: validateSafeUrl(b.website),
    contactName: String(b.contactName || req.user!.fullName).trim(),
    contactEmail: String(b.contactEmail || req.user!.email).trim(),
    contactPhone: String(b.contactPhone || '').trim(),
    picPosition: String(b.picPosition || 'HRD Manager').trim(),
    description: String(b.description || '').trim(),
    status: isAdmin ? 'verified' : 'pending',
    partnershipStatus: isAdmin ? 'Aktif' : 'Dalam Pengajuan',
    partnershipYear: new Date().getFullYear(),
    requiredCompetencies: Array.isArray(b.requiredCompetencies) ? b.requiredCompetencies : [],
    logoDataUrl: validateImageDataUrl(b.logoDataUrl),
    bannerDataUrl: validateImageDataUrl(b.bannerDataUrl),
    legalityDocs: [],
    createdAt: now,
    updatedAt: now,
  };
  db.companies.unshift(comp);
  if (req.user!.role === 'perusahaan') {
    const u = db.users.find((x) => x.id === req.user!.id);
    if (u) {
      u.companyId = comp.id;
      u.hrRole = 'hrd_manager';
    }
  }
  db.companyContacts.unshift({
    id: genId('CNT'),
    companyId: comp.id,
    name: comp.contactName,
    position: comp.picPosition,
    email: comp.contactEmail,
    phone: comp.contactPhone,
    isPrimary: true,
    createdAt: now,
  });
  if (!isAdmin) {
    db.approvals.unshift({
      id: genId('APV'),
      entityType: 'company',
      entityId: comp.id,
      title: `Verifikasi Perusahaan: ${comp.name}`,
      requestedByName: req.user!.fullName,
      summary: `${comp.industry} · ${comp.city}`,
      status: 'pending',
      createdAt: now,
    });
    addNotification('role:admin_bkk', 'Perusahaan Baru Mendaftar', `${comp.name} menunggu verifikasi BKK.`, 'pendaftaran', 'approval_center');
  }
  addAudit(req.user!, 'CREATE', 'companies', comp.id, `Mendaftarkan perusahaan ${comp.name} melalui Company Portal.`);
  invalidateCache(['dashboard:', 'public:']);
  persistDatabaseSync();
  res.status(201).json(comp);
});

// B. Dashboard Overview
app.get('/api/company-portal/overview', requireAuth, (req: AuthRequest, res) => {
  const company = resolveCompanyForRequest(req, res);
  if (!company) return;

  const jobs = db.jobs.filter((j) => j.companyId === company.id);
  const apps = db.applications.filter((a) => a.companyId === company.id);
  const interviews = db.interviews.filter((i) => i.companyId === company.id);
  const placements = db.placements.filter((p) => p.companyId === company.id);
  const partnerships = db.partnerships.filter((p) => p.companyId === company.id);

  const stageCounts = new Map<string, number>();
  CANONICAL_ATS_STAGES.forEach((st) => stageCounts.set(st, 0));
  for (const a of apps) {
    const st = normalizeAtsStage(a.stage);
    stageCounts.set(st, (stageCounts.get(st) || 0) + 1);
  }

  const months: Record<string, { month: string; pelamar: number; wawancara: number; diterima: number; penempatan: number }> = {};
  const monthFmt = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return 'N/A';
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  };
  const ensureMonth = (m: string) => {
    if (!months[m]) months[m] = { month: m, pelamar: 0, wawancara: 0, diterima: 0, penempatan: 0 };
    return months[m];
  };
  const nowKey = monthFmt(new Date().toISOString());
  ensureMonth(nowKey);
  for (const a of apps) {
    const m = ensureMonth(monthFmt(a.submittedAt || a.updatedAt));
    m.pelamar += 1;
    const st = normalizeAtsStage(a.stage);
    if (st === 'Diterima' || st === 'Menunggu konfirmasi mulai bekerja') m.diterima += 1;
  }
  for (const iv of interviews) {
    ensureMonth(monthFmt(iv.scheduledDate || iv.createdAt)).wawancara += 1;
  }
  for (const pl of placements) {
    if (pl.placementStatus === 'Terkonfirmasi' || pl.placementStatus === 'Selesai') {
      ensureMonth(monthFmt(pl.confirmedAt || pl.startDate || pl.createdAt)).penempatan += 1;
    }
  }

  const demandMap = new Map<string, number>();
  const supplyMap = new Map<string, number>();
  for (const j of jobs) {
    for (const sk of (j.requiredCompetencies || [])) {
      const k = String(sk).trim();
      if (k) demandMap.set(k, (demandMap.get(k) || 0) + (Number(j.quota) || 1));
    }
  }
  for (const p of db.profiles) {
    if (!p.consentShareWithCompany) continue;
    for (const sk of (p.skills || [])) {
      const k = String(sk).trim();
      if (k) supplyMap.set(k, (supplyMap.get(k) || 0) + 1);
    }
  }
  const allSkills = Array.from(new Set([...demandMap.keys(), ...(company.requiredCompetencies || [])])).slice(0, 8);
  const competencyDemand = allSkills.map((skill) => {
    const demand = demandMap.get(skill) || 1;
    const supply = supplyMap.get(skill) || 0;
    return { skill, demand, supply, gap: Math.max(0, demand - supply) };
  });

  const reminders: Array<{ id: string; title: string; date: string; category: string; detail: string }> = [];
  const today = new Date().toISOString().slice(0, 10);
  for (const iv of interviews) {
    if (iv.scheduledDate >= today) {
      reminders.push({ id: `REM-${iv.id}`, title: `${iv.scheduleType || 'Wawancara'}: ${iv.candidateName}`, date: iv.scheduledDate, category: 'Seleksi', detail: `${iv.scheduledTime} · ${iv.jobTitle}` });
    }
  }
  for (const j of jobs) {
    if (j.status === 'open' && j.deadline >= today) {
      reminders.push({ id: `REM-${j.id}`, title: `Batas Lowongan: ${j.title}`, date: j.deadline, category: 'Lowongan', detail: `Kuota ${j.quota} orang` });
    }
  }
  for (const ps of partnerships) {
    if (ps.endDate) {
      const daysLeft = Math.ceil((new Date(ps.endDate).getTime() - Date.now()) / 86400000);
      if (daysLeft <= 60) {
        reminders.push({
          id: `REM-${ps.id}`,
          title: daysLeft < 0 ? `MoU Berakhir: ${ps.title}` : `Perpanjangan MoU (${daysLeft} hari): ${ps.title}`,
          date: ps.endDate,
          category: 'Kemitraan',
          detail: `No. ${ps.mouNumber || '-'}`,
        });
      }
    }
  }
  reminders.sort((a, b) => a.date.localeCompare(b.date));

  const compJobIds = new Set(jobs.map((j) => j.id));
  const compAppIds = new Set(apps.map((a) => a.id));
  const recentActivities = db.auditLogs
    .filter((l) => l.entityId === company.id || compJobIds.has(l.entityId) || compAppIds.has(l.entityId))
    .slice(0, 12);

  const notifications = db.notifications
    .filter((n) => n.userId === req.user!.id || n.userId === company.userId || n.userId === `company:${company.id}` || n.userId === 'all')
    .slice(0, 15);

  const stats = {
    totalJobs: jobs.length,
    activeJobs: jobs.filter((j) => j.status === 'open').length,
    pendingJobs: jobs.filter((j) => j.status === 'pending').length,
    archivedJobs: jobs.filter((j) => j.status === 'archived').length,
    totalApplicants: apps.length,
    newApplicants: stageCounts.get('Lamaran masuk') || 0,
    inSelection:
      (stageCounts.get('Seleksi administrasi') || 0) +
      (stageCounts.get('Lolos administrasi') || 0) +
      (stageCounts.get('Tes kompetensi') || 0) +
      (stageCounts.get('Wawancara') || 0),
    interviewsScheduled: interviews.length,
    acceptedCandidates:
      (stageCounts.get('Diterima') || 0) + (stageCounts.get('Menunggu konfirmasi mulai bekerja') || 0),
    confirmedPlacements: placements.filter(
      (p) => p.placementStatus === 'Terkonfirmasi' || p.placementStatus === 'Selesai',
    ).length,
  };

  res.json({
    company: {
      ...company,
      legalityDocs: (company.legalityDocs || []).map(({ dataUrl: _omit, ...meta }: any) => meta),
    },
    stats,
    stageBreakdown: Array.from(stageCounts.entries()).map(([stage, count]) => ({ stage, count })),
    monthlyTrend: Object.values(months).sort((a, b) => a.month.localeCompare(b.month)).slice(-6),
    competencyDemand,
    recentActivities,
    notifications,
    reminders: reminders.slice(0, 12),
  });
});

// A. Profile, Logo, Banner, Contacts & Legality Docs
app.get('/api/company-portal/profile', requireAuth, (req: AuthRequest, res) => {
  const company = resolveCompanyForRequest(req, res);
  if (!company) return;
  const contacts = db.companyContacts.filter((c) => c.companyId === company.id);
  res.json({
    company: {
      ...company,
      legalityDocs: (company.legalityDocs || []).map(({ dataUrl: _omit, ...meta }: any) => meta),
    },
    contacts,
  });
});

app.put('/api/company-portal/profile', requireAuth, (req: AuthRequest, res) => {
  const company = resolveCompanyForRequest(req, res, { allowedHrRoles: ['hrd_manager', 'hrd_admin'] });
  if (!company) return;
  const b = req.body || {};
  if (b.logoDataUrl !== undefined) {
    const raw = String(b.logoDataUrl || '').trim();
    if (raw) {
      const ok = validateImageDataUrl(raw);
      if (!ok) { res.status(400).json({ error: 'Logo harus PNG/JPG/WebP maksimal 1,8 MB.' }); return; }
      company.logoDataUrl = ok;
    } else company.logoDataUrl = '';
  }
  if (b.bannerDataUrl !== undefined) {
    const raw = String(b.bannerDataUrl || '').trim();
    if (raw) {
      const ok = validateImageDataUrl(raw);
      if (!ok) { res.status(400).json({ error: 'Banner harus PNG/JPG/WebP maksimal 1,8 MB.' }); return; }
      company.bannerDataUrl = ok;
    } else company.bannerDataUrl = '';
  }
  Object.assign(company, {
    name: String(b.name || company.name).trim(),
    industry: String(b.industry || company.industry).trim(),
    city: String(b.city || company.city).trim(),
    address: b.address !== undefined ? String(b.address).trim() : company.address || '',
    website: b.website !== undefined ? validateSafeUrl(b.website) : company.website,
    contactName: String(b.contactName ?? company.contactName).trim(),
    contactEmail: String(b.contactEmail ?? company.contactEmail).trim(),
    contactPhone: String(b.contactPhone ?? company.contactPhone).trim(),
    picPosition: String(b.picPosition ?? company.picPosition ?? '').trim(),
    description: String(b.description ?? company.description).trim(),
    requiredCompetencies: Array.isArray(b.requiredCompetencies)
      ? b.requiredCompetencies.map((s: any) => String(s).trim()).filter(Boolean)
      : company.requiredCompetencies,
    partnershipStatus: isStaffAdmin(req.user!) && b.partnershipStatus ? b.partnershipStatus : company.partnershipStatus,
    status: isStaffAdmin(req.user!) && b.status ? b.status : company.status,
    updatedAt: new Date().toISOString(),
  });
  addAudit(req.user!, 'UPDATE', 'companies', company.id, `Memperbarui profil Company Portal ${company.name}.`);
  invalidateCache(['dashboard:', 'public:']);
  persistDatabaseSync();
  res.json({
    ...company,
    legalityDocs: (company.legalityDocs || []).map(({ dataUrl: _omit, ...meta }: any) => meta),
  });
});

app.post('/api/company-portal/contacts', requireAuth, (req: AuthRequest, res) => {
  const company = resolveCompanyForRequest(req, res, { allowedHrRoles: ['hrd_manager', 'hrd_admin'] });
  if (!company) return;
  const b = req.body || {};
  if (!b.name || !b.email) {
    res.status(400).json({ error: 'Nama dan email PIC wajib diisi.' });
    return;
  }
  const contact = {
    id: genId('CNT'),
    companyId: company.id,
    name: String(b.name).trim(),
    position: String(b.position || 'HRD').trim(),
    email: String(b.email).trim().toLowerCase(),
    phone: String(b.phone || '').trim(),
    isPrimary: Boolean(b.isPrimary),
    createdAt: new Date().toISOString(),
  };
  if (contact.isPrimary) {
    db.companyContacts.forEach((c) => { if (c.companyId === company.id) c.isPrimary = false; });
  }
  db.companyContacts.unshift(contact);
  addAudit(req.user!, 'CREATE', 'company_contacts', contact.id, `Menambah kontak PIC ${contact.name}.`);
  persistDatabaseSync();
  res.status(201).json(contact);
});

app.delete('/api/company-portal/contacts/:id', requireAuth, (req: AuthRequest, res) => {
  const company = resolveCompanyForRequest(req, res, { allowedHrRoles: ['hrd_manager', 'hrd_admin'] });
  if (!company) return;
  const idx = db.companyContacts.findIndex((c) => c.id === req.params.id && c.companyId === company.id);
  if (idx === -1) { res.status(404).json({ error: 'Kontak PIC tidak ditemukan.' }); return; }
  const [removed] = db.companyContacts.splice(idx, 1);
  addAudit(req.user!, 'DELETE', 'company_contacts', removed.id, `Menghapus kontak PIC ${removed.name}.`);
  persistDatabaseSync();
  res.json({ ok: true });
});

app.post('/api/company-portal/legality', requireAuth, (req: AuthRequest, res) => {
  const company = resolveCompanyForRequest(req, res, { allowedHrRoles: ['hrd_manager', 'hrd_admin'] });
  if (!company) return;
  const b = req.body || {};
  const validated = validateDocumentFile(b.file, false);
  if (!validated) {
    res.status(400).json({ error: 'Dokumen legalitas harus berupa PNG, JPG, WebP, atau PDF maksimal 1,8 MB.' });
    return;
  }
  const docItem = {
    id: genId('LGL'),
    docType: b.docType || 'NIB / SIUP',
    label: String(b.label || validated.fileName).trim().slice(0, 120),
    ...validated,
  };
  if (!Array.isArray(company.legalityDocs)) company.legalityDocs = [];
  company.legalityDocs.unshift(docItem);
  company.updatedAt = new Date().toISOString();
  addAudit(req.user!, 'UPLOAD_LEGALITY', 'companies', company.id, `Mengunggah dokumen legalitas: ${docItem.docType} (${docItem.label}).`);
  persistDatabaseSync();
  const { dataUrl: _omit, ...safeMeta } = docItem;
  res.status(201).json(safeMeta);
});

app.get('/api/company-portal/legality/:docId/download', requireAuth, (req: AuthRequest, res) => {
  const company = resolveCompanyForRequest(req, res, { allowedHrRoles: ['hrd_manager', 'hrd_admin'] });
  if (!company) return;
  const docItem = (company.legalityDocs || []).find((d: any) => d.id === req.params.docId);
  if (!docItem) { res.status(404).json({ error: 'Dokumen legalitas tidak ditemukan.' }); return; }
  addAudit(req.user!, 'DOWNLOAD_LEGALITY', 'companies', company.id, `Mengunduh dokumen legalitas ${docItem.label}.`);
  persistDatabaseSync();
  res.json(docItem);
});

app.delete('/api/company-portal/legality/:docId', requireAuth, (req: AuthRequest, res) => {
  const company = resolveCompanyForRequest(req, res, { allowedHrRoles: ['hrd_manager', 'hrd_admin'] });
  if (!company) return;
  if (!Array.isArray(company.legalityDocs)) { res.status(404).json({ error: 'Dokumen tidak ditemukan.' }); return; }
  const idx = company.legalityDocs.findIndex((d: any) => d.id === req.params.docId);
  if (idx === -1) { res.status(404).json({ error: 'Dokumen legalitas tidak ditemukan.' }); return; }
  const [removed] = company.legalityDocs.splice(idx, 1);
  addAudit(req.user!, 'DELETE_LEGALITY', 'companies', company.id, `Menghapus dokumen legalitas ${removed.label}.`);
  persistDatabaseSync();
  res.json({ ok: true });
});

// C. Company Jobs Management
app.get('/api/company-portal/jobs', requireAuth, (req: AuthRequest, res) => {
  const company = resolveCompanyForRequest(req, res);
  if (!company) return;
  const items = db.jobs
    .filter((j) => j.companyId === company.id)
    .map((j) => ({
      ...j,
      applicantCount: db.applications.filter((a) => a.jobId === j.id).length,
    }));
  res.json({ items });
});

app.post('/api/company-portal/jobs', requireAuth, (req: AuthRequest, res) => {
  const company = resolveCompanyForRequest(req, res, {
    requireVerified: true,
    allowedHrRoles: ['hrd_manager', 'hrd_admin'],
  });
  if (!company) return;
  const b = req.body || {};
  if (!b.title || !b.deadline) {
    res.status(400).json({ error: 'Judul lowongan dan batas pendaftaran wajib diisi.' });
    return;
  }
  const rawPhoto = typeof b.imageDataUrl === 'string' ? b.imageDataUrl.trim() : '';
  const validatedPhoto = rawPhoto ? validateImageDataUrl(rawPhoto) : '';
  if (rawPhoto && !validatedPhoto) {
    res.status(400).json({ error: 'Poster harus PNG, JPG, atau WebP maksimal 1,8 MB.' });
    return;
  }
  const isAdmin = isStaffAdmin(req.user!);
  const now = new Date().toISOString();
  const job = {
    id: genId('JOB'),
    companyId: company.id,
    companyName: company.name,
    title: String(b.title).trim(),
    category: String(b.category || company.industry || 'Umum').trim(),
    location: String(b.location || company.city || 'Batang').trim(),
    employmentType: b.employmentType || 'Penuh Waktu',
    salaryRange: String(b.salaryRange || '').trim(),
    facilities: String(b.facilities || '').trim(),
    minEducation: String(b.minEducation || 'SMA / SMK').trim(),
    deadline: String(b.deadline),
    quota: Math.max(1, Number(b.quota) || 1),
    description: String(b.description || '').trim(),
    requirements: Array.isArray(b.requirements)
      ? b.requirements.map((x: any) => String(x).trim()).filter(Boolean)
      : [],
    requiredCompetencies: Array.isArray(b.requiredCompetencies)
      ? b.requiredCompetencies.map((x: any) => String(x).trim()).filter(Boolean)
      : [],
    schoolTargets: Array.isArray(b.schoolTargets) && b.schoolTargets.length ? b.schoolTargets : ['SMA Negeri 1 Subah'],
    imageDataUrl: validatedPhoto,
    status: isAdmin ? 'open' : 'pending',
    createdAt: now,
    updatedAt: now,
  };
  db.jobs.unshift(job);
  if (!isAdmin) {
    db.approvals.unshift({
      id: genId('APV'),
      entityType: 'job',
      entityId: job.id,
      title: `Publikasi Lowongan: ${job.title}`,
      requestedByName: company.name,
      summary: `${job.location} · Kuota ${job.quota} · ${job.minEducation}`,
      status: 'pending',
      createdAt: now,
    });
    addNotification('role:admin_bkk', 'Lowongan Perusahaan Menunggu Persetujuan', `${job.title} dari ${company.name}`, 'lowongan', 'approval_center');
  } else {
    addNotification('all', 'Lowongan Baru Dibuka', `${job.title} — ${company.name}`, 'lowongan', 'jobs');
  }
  addAudit(req.user!, 'CREATE', 'jobs', job.id, `Membuat lowongan ${job.title} (${company.name}).`);
  invalidateCache(['dashboard:', 'public:']);
  persistDatabaseSync();
  res.status(201).json(job);
});

app.put('/api/company-portal/jobs/:id', requireAuth, (req: AuthRequest, res) => {
  const company = resolveCompanyForRequest(req, res, {
    requireVerified: true,
    allowedHrRoles: ['hrd_manager', 'hrd_admin'],
  });
  if (!company) return;
  const job = db.jobs.find((j) => j.id === req.params.id && j.companyId === company.id);
  if (!job) { res.status(404).json({ error: 'Lowongan tidak ditemukan pada perusahaan ini.' }); return; }
  const b = req.body || {};
  if (b.imageDataUrl !== undefined) {
    const raw = typeof b.imageDataUrl === 'string' ? b.imageDataUrl.trim() : '';
    if (raw) {
      const ok = validateImageDataUrl(raw);
      if (!ok) { res.status(400).json({ error: 'Poster harus PNG/JPG/WebP maksimal 1,8 MB.' }); return; }
      job.imageDataUrl = ok;
    } else job.imageDataUrl = '';
  }
  const isAdmin = isStaffAdmin(req.user!);
  const nextStatus =
    b.status && ['pending', 'open', 'closed', 'archived'].includes(b.status)
      ? isAdmin || b.status === 'closed' || b.status === 'archived'
        ? b.status
        : job.status
      : job.status;
  Object.assign(job, {
    title: String(b.title || job.title).trim(),
    category: String(b.category || job.category).trim(),
    location: String(b.location || job.location).trim(),
    employmentType: b.employmentType || job.employmentType,
    salaryRange: b.salaryRange !== undefined ? String(b.salaryRange).trim() : job.salaryRange,
    facilities: b.facilities !== undefined ? String(b.facilities).trim() : job.facilities,
    minEducation: b.minEducation !== undefined ? String(b.minEducation).trim() : job.minEducation,
    deadline: String(b.deadline || job.deadline),
    quota: b.quota !== undefined ? Math.max(1, Number(b.quota) || job.quota) : job.quota,
    description: b.description !== undefined ? String(b.description).trim() : job.description,
    requirements: Array.isArray(b.requirements) ? b.requirements.map((x: any) => String(x).trim()).filter(Boolean) : job.requirements,
    requiredCompetencies: Array.isArray(b.requiredCompetencies) ? b.requiredCompetencies.map((x: any) => String(x).trim()).filter(Boolean) : job.requiredCompetencies,
    status: nextStatus,
    updatedAt: new Date().toISOString(),
  });
  addAudit(req.user!, 'UPDATE', 'jobs', job.id, `Memperbarui lowongan ${job.title}.`);
  invalidateCache(['dashboard:', 'public:']);
  persistDatabaseSync();
  res.json(job);
});

app.patch('/api/company-portal/jobs/:id/status', requireAuth, (req: AuthRequest, res) => {
  const company = resolveCompanyForRequest(req, res, {
    requireVerified: true,
    allowedHrRoles: ['hrd_manager', 'hrd_admin'],
  });
  if (!company) return;
  const job = db.jobs.find((j) => j.id === req.params.id && j.companyId === company.id);
  if (!job) { res.status(404).json({ error: 'Lowongan tidak ditemukan.' }); return; }
  const status = String(req.body?.status || '');
  if (!['open', 'closed', 'archived', 'pending'].includes(status)) {
    res.status(400).json({ error: 'Status lowongan tidak valid.' });
    return;
  }
  const isAdmin = isStaffAdmin(req.user!);
  if (!isAdmin && status === 'open' && job.status === 'pending') {
    res.status(403).json({ error: 'Lowongan masih menunggu persetujuan Administrator BKK sebelum dipublikasikan.' });
    return;
  }
  job.status = status;
  job.updatedAt = new Date().toISOString();
  addAudit(req.user!, 'STATUS_CHANGE', 'jobs', job.id, `Status lowongan ${job.title} diubah ke ${status}.`);
  invalidateCache(['dashboard:', 'public:']);
  persistDatabaseSync();
  res.json(job);
});

app.delete('/api/company-portal/jobs/:id', requireAuth, (req: AuthRequest, res) => {
  const company = resolveCompanyForRequest(req, res, {
    requireVerified: true,
    allowedHrRoles: ['hrd_manager'],
  });
  if (!company) return;
  const idx = db.jobs.findIndex((j) => j.id === req.params.id && j.companyId === company.id);
  if (idx === -1) { res.status(404).json({ error: 'Lowongan tidak ditemukan.' }); return; }
  const [removed] = db.jobs.splice(idx, 1);
  addAudit(req.user!, 'DELETE', 'jobs', removed.id, `Menghapus lowongan ${removed.title}.`);
  invalidateCache(['dashboard:', 'public:']);
  persistDatabaseSync();
  res.json({ deleted: true, id: removed.id });
});

// D. Talent Pool (STRICT consent gating & ZERO NIK/KTP/Ijazah/BPJS/NPWP exposure!)
app.get('/api/company-portal/talent-pool', requireAuth, (req: AuthRequest, res) => {
  const company = resolveCompanyForRequest(req, res, { requireVerified: true });
  if (!company) return;

  const q = String(req.query.q || '').trim().toLowerCase();
  const education = String(req.query.education || '').trim().toLowerCase();
  const year = String(req.query.year || '').trim();
  const major = String(req.query.major || '').trim().toLowerCase();
  const skill = String(req.query.skill || '').trim().toLowerCase();
  const cert = String(req.query.cert || '').trim().toLowerCase();
  const location = String(req.query.location || '').trim().toLowerCase();
  const category = String(req.query.category || '').trim().toLowerCase();
  const experienceOnly = req.query.hasExperience === 'true';
  const favoritesOnly = req.query.favoritesOnly === 'true';
  const consentOnly = req.query.consentOnly !== 'false';

  const companyJobs = db.jobs.filter((j) => j.companyId === company.id);
  let rows = db.profiles.map((p) => buildSafeTalentCandidate(p, company.id, companyJobs));

  if (consentOnly && !isStaffAdmin(req.user!)) {
    rows = rows.filter((r) => r.consentShareWithCompany);
  }
  if (favoritesOnly) rows = rows.filter((r) => r.isFavorite);
  if (year) rows = rows.filter((r) => String(r.graduationYear) === year);
  if (major) rows = rows.filter((r) => r.major.toLowerCase().includes(major));
  if (location) rows = rows.filter((r) => r.location.toLowerCase().includes(location));
  if (skill) rows = rows.filter((r) => r.skills.some((s: string) => s.toLowerCase().includes(skill)));
  if (cert) rows = rows.filter((r) => r.certificateTitles.some((t: string) => t.toLowerCase().includes(cert)));
  if (category) rows = rows.filter((r) => r.preferredCategories.some((c: string) => c.toLowerCase().includes(category)));
  if (education) {
    rows = rows.filter(
      (r) =>
        r.schoolOrigin.toLowerCase().includes(education) ||
        r.education.some((e: any) => `${e.school || ''} ${e.degree || ''}`.toLowerCase().includes(education)),
    );
  }
  if (experienceOnly) rows = rows.filter((r) => r.experience.length > 0);
  if (q) {
    rows = rows.filter((r) =>
      `${r.fullName} ${r.schoolOrigin} ${r.major} ${r.location} ${r.skills.join(' ')} ${r.headline}`.toLowerCase().includes(q),
    );
  }
  rows.sort((a, b) => b.matchScore - a.matchScore || b.completionScore - a.completionScore);

  res.json({
    items: rows,
    filterOptions: {
      years: Array.from(new Set(db.profiles.map((p) => p.graduationYear).filter(Boolean))).sort((a, b) => b - a),
      majors: Array.from(new Set(db.profiles.map((p) => p.major).filter(Boolean))).sort(),
      locations: Array.from(new Set(db.profiles.map((p) => p.location).filter(Boolean))).sort(),
    },
  });
});

app.get('/api/company-portal/talent-pool/:userId', requireAuth, (req: AuthRequest, res) => {
  const company = resolveCompanyForRequest(req, res, { requireVerified: true });
  if (!company) return;
  const profile = db.profiles.find((p) => p.userId === req.params.userId);
  if (!profile) { res.status(404).json({ error: 'Kandidat tidak ditemukan.' }); return; }
  if (!isStaffAdmin(req.user!) && !profile.consentShareWithCompany) {
    res.status(403).json({ error: 'Kandidat belum memberikan persetujuan berbagi data kepada perusahaan mitra.' });
    return;
  }
  const companyJobs = db.jobs.filter((j) => j.companyId === company.id);
  const candidate = buildSafeTalentCandidate(profile, company.id, companyJobs);
  const portfolios = db.portfolios.filter((pf) => pf.userId === profile.userId && pf.visibility !== 'private');
  const certificates = db.certificates.filter((c) => c.userId === profile.userId && c.status === 'valid');
  // Optional training certificates uploaded by participant are shown ONLY as metadata/non-ID certificates when consent granted
  const trainingCerts = profile.consentShareWithCompany
    ? (profile.documents?.trainingCertificates || []).map((tc: any) => ({
        id: tc.id,
        name: tc.name,
        jp: tc.jp,
        fileName: tc.fileName,
        mimeType: tc.mimeType,
        uploadedAt: tc.uploadedAt,
      }))
    : [];
  addAudit(req.user!, 'VIEW_CANDIDATE', 'profiles', profile.id, `Melihat detail profil kandidat ${profile.fullName} (izin berbagi data aktif).`);
  persistDatabaseSync();
  res.json({ candidate, portfolios, certificates, trainingCerts });
});

app.post('/api/company-portal/favorites/:candidateUserId', requireAuth, (req: AuthRequest, res) => {
  const company = resolveCompanyForRequest(req, res, { requireVerified: true });
  if (!company) return;
  const targetUserId = req.params.candidateUserId;
  const idx = db.companyFavorites.findIndex((f) => f.companyId === company.id && f.candidateUserId === targetUserId);
  if (idx !== -1 && req.body?.action !== 'note') {
    db.companyFavorites.splice(idx, 1);
    persistDatabaseSync();
    res.json({ isFavorite: false });
    return;
  }
  if (idx !== -1) {
    db.companyFavorites[idx].note = String(req.body?.note || '').trim();
    persistDatabaseSync();
    res.json({ isFavorite: true, note: db.companyFavorites[idx].note });
    return;
  }
  db.companyFavorites.unshift({
    id: genId('FAV'),
    companyId: company.id,
    userId: req.user!.id,
    candidateUserId: targetUserId,
    note: String(req.body?.note || '').trim(),
    createdAt: new Date().toISOString(),
  });
  addAudit(req.user!, 'FAVORITE_CANDIDATE', 'profiles', targetUserId, `Menyimpan kandidat ke daftar favorit ${company.name}.`);
  persistDatabaseSync();
  res.json({ isFavorite: true });
});

// E. ATS (8 stages, history, Table + Kanban)
app.get('/api/company-portal/applications', requireAuth, (req: AuthRequest, res) => {
  const company = resolveCompanyForRequest(req, res);
  if (!company) return;
  const apps = db.applications
    .filter((a) => a.companyId === company.id)
    .map((a) => {
      const profile = db.profiles.find((p) => p.userId === a.userId);
      const consentActive = Boolean(a.consentGranted && (profile ? profile.consentShareWithCompany !== false : true));
      return {
        ...a,
        stage: normalizeAtsStage(a.stage),
        consentGranted: consentActive,
        contactEmail: consentActive ? profile?.email : undefined,
        contactPhone: consentActive ? profile?.phone : undefined,
        skills: consentActive ? profile?.skills || [] : [],
        schoolOrigin: profile?.schoolOrigin || 'SMA Negeri 1 Subah',
        location: profile?.location || '',
        history: Array.isArray(a.history) ? a.history : [],
      };
    });
  res.json({ items: apps, stages: CANONICAL_ATS_STAGES });
});

app.put('/api/company-portal/applications/:id/stage', requireAuth, (req: AuthRequest, res) => {
  const company = resolveCompanyForRequest(req, res, {
    requireVerified: true,
    allowedHrRoles: ['hrd_manager', 'hrd_recruitment'],
  });
  if (!company) return;
  const appItem = db.applications.find((a) => a.id === req.params.id && a.companyId === company.id);
  if (!appItem) { res.status(404).json({ error: 'Lamaran tidak ditemukan pada perusahaan ini.' }); return; }
  const normalizedStage = normalizeAtsStage(req.body?.stage || appItem.stage);
  const note = String(req.body?.note ?? req.body?.notes ?? '').trim();
  const now = new Date().toISOString();
  appItem.stage = normalizedStage;
  if (note) appItem.notes = note;
  appItem.updatedAt = now;
  if (!Array.isArray(appItem.history)) appItem.history = [];
  appItem.history.unshift({
    stage: normalizedStage,
    note,
    changedBy: req.user!.fullName,
    changedByRole: req.user!.role === 'perusahaan' ? getEffectiveHrRole(req.user!) : req.user!.role,
    changedAt: now,
  });

  if (normalizedStage === 'Diterima' || normalizedStage === 'Menunggu konfirmasi mulai bekerja') {
    const existingPl = db.placements.find((pl) => pl.applicationId === appItem.id);
    if (!existingPl) {
      const job = db.jobs.find((j) => j.id === appItem.jobId);
      db.placements.unshift({
        id: genId('PLC'),
        companyId: company.id,
        companyName: company.name,
        userId: appItem.userId,
        applicationId: appItem.id,
        jobId: appItem.jobId,
        candidateName: appItem.applicantName,
        position: appItem.jobTitle,
        startDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
        location: job?.location || company.city,
        employmentType: job?.employmentType || 'Penuh Waktu',
        placementStatus: 'Menunggu Konfirmasi',
        activeWorking: false,
        proofFile: null,
        notes: 'Menunggu konfirmasi mulai bekerja dari perusahaan.',
        createdAt: now,
        updatedAt: now,
      });
    }
  }
  addNotification(
    appItem.userId,
    `Pembaruan Seleksi: ${normalizedStage}`,
    `${appItem.jobTitle} di ${company.name}${note ? ` — ${note}` : ''}`,
    normalizedStage === 'Diterima' ? 'penempatan' : 'seleksi',
    'recruitment',
  );
  addJourneyEvent(appItem.userId, 'Lamaran', `Status: ${normalizedStage}`, `${appItem.jobTitle} (${company.name})`, appItem.id);
  addAudit(req.user!, 'UPDATE_STAGE', 'applications', appItem.id, `${appItem.applicantName}: tahap diubah ke ${normalizedStage}.`);
  invalidateCache(['dashboard:']);
  persistDatabaseSync();
  res.json(appItem);
});

// F. Recruitment Schedule (Tests & Interviews)
app.get('/api/company-portal/schedules', requireAuth, (req: AuthRequest, res) => {
  const company = resolveCompanyForRequest(req, res);
  if (!company) return;
  const items = db.interviews
    .filter((i) => i.companyId === company.id)
    .sort((a, b) => String(a.scheduledDate).localeCompare(String(b.scheduledDate)));
  res.json({ items });
});

app.post('/api/company-portal/schedules', requireAuth, (req: AuthRequest, res) => {
  const company = resolveCompanyForRequest(req, res, {
    requireVerified: true,
    allowedHrRoles: ['hrd_manager', 'hrd_recruitment'],
  });
  if (!company) return;
  const b = req.body || {};
  const appItem = db.applications.find((a) => a.id === b.applicationId && a.companyId === company.id);
  if (!appItem) { res.status(404).json({ error: 'Lamaran kandidat tidak ditemukan pada perusahaan ini.' }); return; }
  if (!b.scheduledDate || !b.scheduledTime || !b.locationOrLink) {
    res.status(400).json({ error: 'Tanggal, waktu, dan lokasi/tautan wajib diisi.' });
    return;
  }
  const now = new Date().toISOString();
  const scheduleType = b.scheduleType === 'Tes Kompetensi' ? 'Tes Kompetensi' : 'Wawancara';
  const iv = {
    id: genId('INT'),
    applicationId: appItem.id,
    jobId: appItem.jobId,
    jobTitle: appItem.jobTitle,
    companyId: company.id,
    companyName: company.name,
    userId: appItem.userId,
    candidateName: appItem.applicantName,
    scheduleType,
    scheduledDate: String(b.scheduledDate),
    scheduledTime: String(b.scheduledTime),
    mode: b.mode || 'Tatap Muka',
    locationOrLink: String(b.locationOrLink).trim(),
    instructions: String(b.instructions || '').trim(),
    rsvpStatus: 'Menunggu',
    resultNote: '',
    createdAt: now,
    updatedAt: now,
  };
  db.interviews.unshift(iv);
  const nextStage = scheduleType === 'Tes Kompetensi' ? 'Tes kompetensi' : 'Wawancara';
  appItem.stage = nextStage;
  appItem.updatedAt = now;
  if (!Array.isArray(appItem.history)) appItem.history = [];
  appItem.history.unshift({
    stage: nextStage,
    note: `Dijadwalkan ${scheduleType}: ${iv.scheduledDate} ${iv.scheduledTime}`,
    changedBy: req.user!.fullName,
    changedByRole: req.user!.role === 'perusahaan' ? getEffectiveHrRole(req.user!) : req.user!.role,
    changedAt: now,
  });
  addNotification(appItem.userId, `Undangan ${scheduleType}`, `${company.name} menjadwalkan ${scheduleType} pada ${iv.scheduledDate} pukul ${iv.scheduledTime}.`, 'jadwal', 'interviews');
  addJourneyEvent(appItem.userId, 'Wawancara', `Jadwal ${scheduleType}: ${iv.jobTitle}`, `${iv.scheduledDate} ${iv.scheduledTime}`, iv.id);
  addAudit(req.user!, 'CREATE', 'interviews', iv.id, `Membuat jadwal ${scheduleType} untuk ${iv.candidateName}.`);
  invalidateCache(['dashboard:']);
  persistDatabaseSync();
  res.status(201).json(iv);
});

app.put('/api/company-portal/schedules/:id', requireAuth, (req: AuthRequest, res) => {
  const company = resolveCompanyForRequest(req, res, {
    requireVerified: true,
    allowedHrRoles: ['hrd_manager', 'hrd_recruitment'],
  });
  if (!company) return;
  const iv = db.interviews.find((i) => i.id === req.params.id && i.companyId === company.id);
  if (!iv) { res.status(404).json({ error: 'Jadwal tidak ditemukan.' }); return; }
  const b = req.body || {};
  const rescheduled = Boolean((b.scheduledDate && b.scheduledDate !== iv.scheduledDate) || (b.scheduledTime && b.scheduledTime !== iv.scheduledTime));
  Object.assign(iv, {
    scheduledDate: b.scheduledDate || iv.scheduledDate,
    scheduledTime: b.scheduledTime || iv.scheduledTime,
    mode: b.mode || iv.mode,
    locationOrLink: b.locationOrLink !== undefined ? String(b.locationOrLink).trim() : iv.locationOrLink,
    instructions: b.instructions !== undefined ? String(b.instructions).trim() : iv.instructions,
    resultNote: b.resultNote !== undefined ? String(b.resultNote).trim() : iv.resultNote || '',
    rsvpStatus: b.rsvpStatus || (rescheduled ? 'Menunggu' : iv.rsvpStatus),
    googleCalendarSynced: b.googleCalendarSynced !== undefined ? Boolean(b.googleCalendarSynced) : iv.googleCalendarSynced,
    updatedAt: new Date().toISOString(),
  });
  if (rescheduled) {
    addNotification(iv.userId, `Perubahan Jadwal ${iv.scheduleType || 'Wawancara'}`, `${company.name} memindahkan jadwal ke ${iv.scheduledDate} pukul ${iv.scheduledTime}.`, 'jadwal', 'interviews');
  }
  addAudit(req.user!, 'UPDATE', 'interviews', iv.id, `Memperbarui jadwal seleksi ${iv.candidateName}.`);
  persistDatabaseSync();
  res.json(iv);
});

// G. Competency Development Programs
app.get('/api/company-portal/programs', requireAuth, (req: AuthRequest, res) => {
  const company = resolveCompanyForRequest(req, res);
  if (!company) return;
  const items = db.companyCompetencyPrograms.filter((p) => p.companyId === company.id);
  res.json({ items });
});

app.post('/api/company-portal/programs', requireAuth, (req: AuthRequest, res) => {
  const company = resolveCompanyForRequest(req, res, {
    requireVerified: true,
    allowedHrRoles: ['hrd_manager', 'hrd_admin'],
  });
  if (!company) return;
  const b = req.body || {};
  if (!b.title || !b.startDate) {
    res.status(400).json({ error: 'Judul program dan tanggal mulai wajib diisi.' });
    return;
  }
  const now = new Date().toISOString();
  const isAdmin = isStaffAdmin(req.user!);
  const prog = {
    id: genId('PRG'),
    companyId: company.id,
    companyName: company.name,
    type: b.type || 'Pelatihan Khusus',
    title: String(b.title).trim(),
    targetAudience: String(b.targetAudience || 'Siswa & Alumni SMA Negeri 1 Subah').trim(),
    startDate: String(b.startDate),
    endDate: String(b.endDate || b.startDate),
    quota: Math.max(1, Number(b.quota) || 20),
    description: String(b.description || '').trim(),
    status: isAdmin ? 'approved' : 'pending',
    linkedTrainingId: undefined as string | undefined,
    createdAt: now,
    updatedAt: now,
  };
  if (isAdmin) {
    const training = {
      id: genId('TRN'),
      title: prog.title,
      category: prog.type,
      organizer: company.name,
      mode: 'Hybrid',
      location: 'BKK SMA Negeri 1 Subah / Mitra Industri',
      startDate: prog.startDate,
      endDate: prog.endDate,
      quota: prog.quota,
      enrolledUserIds: [],
      competencies: [],
      description: prog.description,
      status: 'open',
      createdAt: now,
    };
    db.trainings.unshift(training);
    prog.linkedTrainingId = training.id;
  } else {
    db.approvals.unshift({
      id: genId('APV'),
      entityType: 'program',
      entityId: prog.id,
      title: `Program ${prog.type}: ${prog.title}`,
      requestedByName: company.name,
      summary: `${prog.startDate} · Kuota ${prog.quota}`,
      status: 'pending',
      createdAt: now,
    });
    addNotification('role:admin_bkk', 'Pengajuan Program Industri', `${company.name} mengajukan ${prog.type}: ${prog.title}`, 'pelatihan', 'approval_center');
  }
  db.companyCompetencyPrograms.unshift(prog);
  addAudit(req.user!, 'CREATE', 'company_programs', prog.id, `Mengajukan program ${prog.type}: ${prog.title}.`);
  invalidateCache(['dashboard:']);
  persistDatabaseSync();
  res.status(201).json(prog);
});

// H. Partnership & MoU Management
app.get('/api/company-portal/partnerships', requireAuth, (req: AuthRequest, res) => {
  const company = resolveCompanyForRequest(req, res);
  if (!company) return;
  const items = db.partnerships
    .filter((p) => p.companyId === company.id)
    .map((p) => ({
      ...p,
      documentFile: p.documentFile ? (({ dataUrl: _omit, ...meta }: any) => meta)(p.documentFile) : null,
    }));
  res.json({ items });
});

app.post('/api/company-portal/partnerships', requireAuth, (req: AuthRequest, res) => {
  const company = resolveCompanyForRequest(req, res, { allowedHrRoles: ['hrd_manager', 'hrd_admin'] });
  if (!company) return;
  const b = req.body || {};
  if (!b.title || !b.startDate || !b.endDate) {
    res.status(400).json({ error: 'Judul, tanggal mulai, dan masa berakhir kerja sama wajib diisi.' });
    return;
  }
  let documentFile = null;
  if (b.documentFile) {
    documentFile = validateDocumentFile(b.documentFile, false);
    if (!documentFile) {
      res.status(400).json({ error: 'Dokumen MoU harus PNG/JPG/WebP/PDF maksimal 1,8 MB.' });
      return;
    }
  }
  const now = new Date().toISOString();
  const isAdmin = isStaffAdmin(req.user!);
  const record = {
    id: genId('MOU'),
    companyId: company.id,
    companyName: company.name,
    type: b.type || 'MoU',
    title: String(b.title).trim(),
    mouNumber: String(b.mouNumber || '').trim(),
    startDate: String(b.startDate),
    endDate: String(b.endDate),
    status: isAdmin ? 'Aktif' : 'Diajukan',
    evaluationScore: undefined,
    evaluationNote: '',
    activities: [],
    documentFile,
    createdAt: now,
    updatedAt: now,
  };
  db.partnerships.unshift(record);
  if (!isAdmin) {
    db.approvals.unshift({
      id: genId('APV'),
      entityType: 'partnership',
      entityId: record.id,
      title: `Kerja Sama / MoU: ${record.title}`,
      requestedByName: company.name,
      summary: `${record.type} · Berlaku ${record.startDate} s.d. ${record.endDate}`,
      status: 'pending',
      createdAt: now,
    });
    addNotification('role:admin_bkk', 'Pengajuan Kerja Sama Baru', `${company.name} mengajukan ${record.title}`, 'pengumuman', 'approval_center');
  } else {
    company.partnershipStatus = 'Aktif';
  }
  addAudit(req.user!, 'CREATE', 'partnerships', record.id, `Mengajukan kerja sama ${record.title}.`);
  persistDatabaseSync();
  res.status(201).json({
    ...record,
    documentFile: record.documentFile ? (({ dataUrl: _omit, ...meta }: any) => meta)(record.documentFile) : null,
  });
});

app.put('/api/company-portal/partnerships/:id', requireAuth, (req: AuthRequest, res) => {
  const company = resolveCompanyForRequest(req, res, { allowedHrRoles: ['hrd_manager', 'hrd_admin'] });
  if (!company) return;
  const record = db.partnerships.find((p) => p.id === req.params.id && p.companyId === company.id);
  if (!record) { res.status(404).json({ error: 'Data kerja sama tidak ditemukan.' }); return; }
  const b = req.body || {};
  if (b.documentFile) {
    const validated = validateDocumentFile(b.documentFile, false);
    if (!validated) { res.status(400).json({ error: 'Dokumen MoU harus PNG/JPG/WebP/PDF maksimal 1,8 MB.' }); return; }
    record.documentFile = validated;
  }
  if (b.newActivity?.title) {
    if (!Array.isArray(record.activities)) record.activities = [];
    record.activities.unshift({
      id: genId('ACT'),
      date: String(b.newActivity.date || new Date().toISOString().slice(0, 10)),
      title: String(b.newActivity.title).trim(),
      note: String(b.newActivity.note || '').trim(),
    });
  }
  if (b.evaluationScore !== undefined) {
    record.evaluationScore = Math.max(1, Math.min(5, Number(b.evaluationScore) || 5));
  }
  if (b.evaluationNote !== undefined) record.evaluationNote = String(b.evaluationNote).trim();
  if (b.status && (isStaffAdmin(req.user!) || b.status === 'Perpanjangan')) {
    record.status = b.status;
  }
  if (b.endDate) record.endDate = String(b.endDate);
  record.updatedAt = new Date().toISOString();
  addAudit(req.user!, 'UPDATE', 'partnerships', record.id, `Memperbarui kerja sama / MoU ${record.title}.`);
  persistDatabaseSync();
  res.json({
    ...record,
    documentFile: record.documentFile ? (({ dataUrl: _omit, ...meta }: any) => meta)(record.documentFile) : null,
  });
});

app.get('/api/company-portal/partnerships/:id/document', requireAuth, (req: AuthRequest, res) => {
  const company = resolveCompanyForRequest(req, res, { allowedHrRoles: ['hrd_manager', 'hrd_admin'] });
  if (!company) return;
  const record = db.partnerships.find((p) => p.id === req.params.id && p.companyId === company.id);
  if (!record || !record.documentFile) { res.status(404).json({ error: 'Dokumen MoU belum diunggah.' }); return; }
  addAudit(req.user!, 'DOWNLOAD_MOU', 'partnerships', record.id, `Mengunduh dokumen MoU ${record.title}.`);
  persistDatabaseSync();
  res.json(record.documentFile);
});

// I. Work Placements (Only counted as confirmed when placementStatus === 'Terkonfirmasi')
app.get('/api/company-portal/placements', requireAuth, (req: AuthRequest, res) => {
  const company = resolveCompanyForRequest(req, res);
  if (!company) return;
  const items = db.placements
    .filter((p) => p.companyId === company.id)
    .map((p) => ({
      ...p,
      proofFile: p.proofFile ? (({ dataUrl: _omit, ...meta }: any) => meta)(p.proofFile) : null,
    }));
  res.json({ items });
});

app.post('/api/company-portal/placements', requireAuth, (req: AuthRequest, res) => {
  const company = resolveCompanyForRequest(req, res, {
    requireVerified: true,
    allowedHrRoles: ['hrd_manager', 'hrd_admin'],
  });
  if (!company) return;
  const b = req.body || {};
  if (!b.candidateName || !b.position || !b.startDate) {
    res.status(400).json({ error: 'Nama kandidat, posisi, dan tanggal mulai bekerja wajib diisi.' });
    return;
  }
  let proofFile = null;
  if (b.proofFile) {
    proofFile = validateDocumentFile(b.proofFile, false);
    if (!proofFile) { res.status(400).json({ error: 'Bukti penempatan harus PNG/JPG/WebP/PDF maksimal 1,8 MB.' }); return; }
  }
  const now = new Date().toISOString();
  const confirmed = b.placementStatus === 'Terkonfirmasi';
  const record = {
    id: genId('PLC'),
    companyId: company.id,
    companyName: company.name,
    userId: b.userId || undefined,
    applicationId: b.applicationId || undefined,
    jobId: b.jobId || undefined,
    candidateName: String(b.candidateName).trim(),
    position: String(b.position).trim(),
    startDate: String(b.startDate),
    location: String(b.location || company.city).trim(),
    employmentType: b.employmentType || 'Penuh Waktu',
    placementStatus: confirmed ? 'Terkonfirmasi' : 'Menunggu Konfirmasi',
    activeWorking: confirmed ? Boolean(b.activeWorking ?? true) : false,
    proofFile,
    confirmedAt: confirmed ? now : undefined,
    notes: String(b.notes || '').trim(),
    createdAt: now,
    updatedAt: now,
  };
  db.placements.unshift(record);
  if (confirmed && record.userId) {
    const profile = db.profiles.find((p) => p.userId === record.userId);
    if (profile) {
      profile.employmentStatus = 'Bekerja';
      profile.currentCompany = company.name;
      profile.currentPosition = record.position;
    }
    addJourneyEvent(record.userId, 'Penempatan', `Mulai Bekerja: ${record.position}`, company.name, record.id);
    addNotification(record.userId, 'Penempatan Kerja Terkonfirmasi', `${company.name} telah mengonfirmasi mulai bekerja posisi ${record.position}.`, 'penempatan', 'career_journey');
  }
  addAudit(req.user!, 'CREATE', 'placements', record.id, `Melaporkan penempatan ${record.candidateName} (${record.placementStatus}).`);
  invalidateCache(['dashboard:']);
  persistDatabaseSync();
  res.status(201).json({
    ...record,
    proofFile: record.proofFile ? (({ dataUrl: _omit, ...meta }: any) => meta)(record.proofFile) : null,
  });
});

app.put('/api/company-portal/placements/:id', requireAuth, (req: AuthRequest, res) => {
  const company = resolveCompanyForRequest(req, res, {
    requireVerified: true,
    allowedHrRoles: ['hrd_manager', 'hrd_admin'],
  });
  if (!company) return;
  const record = db.placements.find((p) => p.id === req.params.id && p.companyId === company.id);
  if (!record) { res.status(404).json({ error: 'Data penempatan tidak ditemukan.' }); return; }
  const b = req.body || {};
  if (b.proofFile) {
    const validated = validateDocumentFile(b.proofFile, false);
    if (!validated) { res.status(400).json({ error: 'Bukti penempatan harus PNG/JPG/WebP/PDF maksimal 1,8 MB.' }); return; }
    record.proofFile = validated;
  }
  const prevStatus = record.placementStatus;
  const nextStatus = b.placementStatus || record.placementStatus;
  Object.assign(record, {
    startDate: b.startDate || record.startDate,
    location: b.location !== undefined ? String(b.location).trim() : record.location,
    employmentType: b.employmentType || record.employmentType,
    placementStatus: nextStatus,
    activeWorking: b.activeWorking !== undefined ? Boolean(b.activeWorking) : record.activeWorking,
    notes: b.notes !== undefined ? String(b.notes).trim() : record.notes,
    updatedAt: new Date().toISOString(),
  });
  if (nextStatus === 'Terkonfirmasi' && prevStatus !== 'Terkonfirmasi') {
    record.confirmedAt = record.updatedAt;
    record.activeWorking = true;
    if (record.userId) {
      const profile = db.profiles.find((p) => p.userId === record.userId);
      if (profile) {
        profile.employmentStatus = 'Bekerja';
        profile.currentCompany = company.name;
        profile.currentPosition = record.position;
      }
      addJourneyEvent(record.userId, 'Penempatan', `Penempatan Terkonfirmasi: ${record.position}`, company.name, record.id);
      addNotification(record.userId, 'Penempatan Kerja Terkonfirmasi', `Selamat mulai bekerja di ${company.name} sebagai ${record.position}.`, 'penempatan', 'career_journey');
    }
  }
  addAudit(req.user!, 'UPDATE', 'placements', record.id, `Status penempatan ${record.candidateName}: ${record.placementStatus}.`);
  invalidateCache(['dashboard:']);
  persistDatabaseSync();
  res.json({
    ...record,
    proofFile: record.proofFile ? (({ dataUrl: _omit, ...meta }: any) => meta)(record.proofFile) : null,
  });
});

app.get('/api/company-portal/placements/:id/proof', requireAuth, (req: AuthRequest, res) => {
  const company = resolveCompanyForRequest(req, res, { allowedHrRoles: ['hrd_manager', 'hrd_admin'] });
  if (!company) return;
  const record = db.placements.find((p) => p.id === req.params.id && p.companyId === company.id);
  if (!record || !record.proofFile) { res.status(404).json({ error: 'Bukti penempatan belum diunggah.' }); return; }
  addAudit(req.user!, 'DOWNLOAD_PLACEMENT_PROOF', 'placements', record.id, `Mengunduh bukti penempatan ${record.candidateName}.`);
  persistDatabaseSync();
  res.json(record.proofFile);
});

// J. Analytics & Report Data
app.get('/api/company-portal/analytics', requireAuth, (req: AuthRequest, res) => {
  const company = resolveCompanyForRequest(req, res);
  if (!company) return;
  const jobs = db.jobs.filter((j) => j.companyId === company.id);
  const apps = db.applications.filter((a) => a.companyId === company.id);
  const placements = db.placements.filter((p) => p.companyId === company.id);
  const historyRows = apps.map((a) => ({
    id: a.id,
    tanggal: String(a.submittedAt || '').slice(0, 10),
    kandidat: a.applicantName,
    jurusan: a.applicantMajor,
    tahunLulus: a.applicantYear,
    posisi: a.jobTitle,
    tahap: normalizeAtsStage(a.stage),
    kecocokan: `${a.matchScore || 0}%`,
  }));
  const stageMap = new Map<string, number>();
  CANONICAL_ATS_STAGES.forEach((s) => stageMap.set(s, 0));
  apps.forEach((a) => {
    const s = normalizeAtsStage(a.stage);
    stageMap.set(s, (stageMap.get(s) || 0) + 1);
  });
  const demandMap = new Map<string, number>();
  const supplyMap = new Map<string, number>();
  jobs.forEach((j) => (j.requiredCompetencies || []).forEach((sk: string) => {
    demandMap.set(sk, (demandMap.get(sk) || 0) + (Number(j.quota) || 1));
  }));
  db.profiles.filter((p) => p.consentShareWithCompany).forEach((p) => (p.skills || []).forEach((sk: string) => {
    supplyMap.set(sk, (supplyMap.get(sk) || 0) + 1);
  }));
  const competencyGap = Array.from(demandMap.entries()).map(([skill, demand]) => ({
    skill,
    demand,
    supply: supplyMap.get(skill) || 0,
    gap: Math.max(0, demand - (supplyMap.get(skill) || 0)),
  }));
  res.json({
    companyName: company.name,
    totals: {
      totalJobs: jobs.length,
      totalApplicants: apps.length,
      inSelection: apps.filter((a) => ['Seleksi administrasi', 'Lolos administrasi', 'Tes kompetensi', 'Wawancara'].includes(normalizeAtsStage(a.stage))).length,
      accepted: apps.filter((a) => ['Diterima', 'Menunggu konfirmasi mulai bekerja'].includes(normalizeAtsStage(a.stage))).length,
      rejected: apps.filter((a) => normalizeAtsStage(a.stage) === 'Tidak diterima').length,
      confirmedPlacements: placements.filter((p) => p.placementStatus === 'Terkonfirmasi' || p.placementStatus === 'Selesai').length,
      pendingPlacements: placements.filter((p) => p.placementStatus === 'Menunggu Konfirmasi').length,
    },
    stageStats: Array.from(stageMap.entries()).map(([stage, count]) => ({ stage, count })),
    competencyGap,
    historyRows,
  });
});

// K. HR Team Management (multi-account inside one company with backend RBAC)
app.get('/api/company-portal/team', requireAuth, (req: AuthRequest, res) => {
  const company = resolveCompanyForRequest(req, res, { allowedHrRoles: ['hrd_manager', 'hrd_admin'] });
  if (!company) return;
  const members = db.users
    .filter((u) => u.role === 'perusahaan' && u.companyId === company.id)
    .map((u) => ({
      ...sanitizeUser(u),
      hrRole: u.hrRole || 'hrd_manager',
    }));
  res.json({ items: members });
});

app.post('/api/company-portal/team', requireAuth, (req: AuthRequest, res) => {
  const company = resolveCompanyForRequest(req, res, {
    requireVerified: true,
    allowedHrRoles: ['hrd_manager'],
  });
  if (!company) return;
  const b = req.body || {};
  const fullName = String(b.fullName || '').trim();
  const email = String(b.email || '').trim().toLowerCase();
  const password = String(b.password || '');
  const hrRole: HrRole = ['hrd_manager', 'hrd_recruitment', 'hrd_admin'].includes(b.hrRole) ? b.hrRole : 'hrd_recruitment';
  if (!fullName || !isValidEmail(email)) {
    res.status(400).json({ error: 'Nama lengkap dan alamat email yang valid wajib diisi.' });
    return;
  }
  const pwCheck = validatePasswordStrength(password, 8);
  if (!pwCheck.valid) {
    res.status(400).json({ error: pwCheck.error });
    return;
  }
  if (db.users.some((u) => u.email.toLowerCase() === email)) {
    res.status(409).json({ error: 'Email tersebut sudah terdaftar.' });
    return;
  }
  const now = new Date().toISOString();
  const member: StoredUser = {
    id: genId('USR'),
    email,
    fullName,
    role: 'perusahaan',
    hrRole,
    phone: String(b.phone || '').trim(),
    companyId: company.id,
    passwordHash: hashPassword(password),
    status: 'active',
    createdAt: now,
  };
  db.users.push(member);
  addAudit(req.user!, 'CREATE', 'company_team', member.id, `Menambahkan akun tim HR (${hrRole}): ${member.email}`);
  persistDatabaseSync();
  res.status(201).json(sanitizeUser(member));
});

app.put('/api/company-portal/team/:userId', requireAuth, (req: AuthRequest, res) => {
  const company = resolveCompanyForRequest(req, res, {
    requireVerified: true,
    allowedHrRoles: ['hrd_manager'],
  });
  if (!company) return;
  const member = db.users.find((u) => u.id === req.params.userId && u.companyId === company.id && u.role === 'perusahaan');
  if (!member) { res.status(404).json({ error: 'Anggota tim HR tidak ditemukan.' }); return; }
  const b = req.body || {};
  if (b.hrRole && ['hrd_manager', 'hrd_recruitment', 'hrd_admin'].includes(b.hrRole)) member.hrRole = b.hrRole;
  if (b.status && ['active', 'suspended'].includes(b.status) && member.id !== req.user!.id) {
    member.status = b.status;
    if (b.status === 'suspended') revokeUserSessions(member.id);
  }
  if (b.newPassword) {
    const pwCheck = validatePasswordStrength(b.newPassword, 8);
    if (!pwCheck.valid) {
      res.status(400).json({ error: pwCheck.error });
      return;
    }
    member.passwordHash = hashPassword(String(b.newPassword));
    revokeUserSessions(member.id);
  }
  addAudit(req.user!, 'UPDATE', 'company_team', member.id, `Memperbarui akses tim HR ${member.email} (${member.hrRole}, ${member.status}).`);
  persistDatabaseSync();
  res.json(sanitizeUser(member));
});

app.delete('/api/company-portal/team/:userId', requireAuth, (req: AuthRequest, res) => {
  const company = resolveCompanyForRequest(req, res, {
    requireVerified: true,
    allowedHrRoles: ['hrd_manager'],
  });
  if (!company) return;
  if (req.params.userId === req.user!.id) {
    res.status(400).json({ error: 'Anda tidak dapat menghapus akun Anda sendiri.' });
    return;
  }
  const idx = db.users.findIndex((u) => u.id === req.params.userId && u.companyId === company.id && u.role === 'perusahaan');
  if (idx === -1) { res.status(404).json({ error: 'Anggota tim HR tidak ditemukan.' }); return; }
  const [removed] = db.users.splice(idx, 1);
  addAudit(req.user!, 'DELETE', 'company_team', removed.id, `Menghapus anggota tim HR ${removed.email}.`);
  persistDatabaseSync();
  res.json({ ok: true });
});

// L. Notifications & Communication Center with BKK
app.get('/api/company-portal/messages', requireAuth, (req: AuthRequest, res) => {
  const company = resolveCompanyForRequest(req, res);
  if (!company) return;
  const messages = db.companyMessages
    .filter((m) => m.companyId === company.id)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const notifications = db.notifications
    .filter((n) => n.userId === req.user!.id || n.userId === company.userId || n.userId === `company:${company.id}` || n.userId === 'all')
    .slice(0, 40);
  res.json({ messages, notifications });
});

app.post('/api/company-portal/messages', requireAuth, (req: AuthRequest, res) => {
  const company = resolveCompanyForRequest(req, res);
  if (!company) return;
  const b = req.body || {};
  const subject = String(b.subject || '').trim();
  const body = String(b.body || '').trim();
  if (!subject || !body) {
    res.status(400).json({ error: 'Subjek dan isi pesan wajib diisi.' });
    return;
  }
  const fromBkk = isStaffAdmin(req.user!);
  const msg = {
    id: genId('MSG'),
    companyId: company.id,
    senderId: req.user!.id,
    senderName: req.user!.fullName,
    senderRole: req.user!.role,
    recipientScope: fromBkk ? 'company' : 'bkk',
    subject,
    body,
    createdAt: new Date().toISOString(),
  };
  db.companyMessages.unshift(msg);
  if (fromBkk) {
    addNotification(`company:${company.id}`, `Pesan BKK: ${subject}`, body.slice(0, 140), 'pengumuman', 'company_portal');
  } else {
    addNotification('role:admin_bkk', `Pesan dari ${company.name}: ${subject}`, body.slice(0, 140), 'pengumuman', 'company_portal');
  }
  addAudit(req.user!, 'MESSAGE', 'company_messages', msg.id, `Mengirim pesan komunikasi: ${subject}.`);
  persistDatabaseSync();
  res.status(201).json(msg);
});

// Global error handler (prevents leaking stack traces or internal errors to clients)
app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
  if (err?.type === 'entity.parse.failed') {
    res.status(400).json({ error: 'Format JSON permintaan tidak valid.' });
    return;
  }
  if (err?.type === 'entity.too.large') {
    res.status(413).json({ error: 'Ukuran data permintaan melebihi batas maksimum.' });
    return;
  }
  console.error('Unhandled server error on', req.method, req.path, err?.message || err);
  if (res.headersSent) return;
  res.status(500).json({ error: 'Terjadi kesalahan pada server. Silakan coba lagi.' });
});

// ---------------------------------------------------------------------------
// Serve Frontend (Vite in dev, static dist/ in prod)
// ---------------------------------------------------------------------------
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });
    // Prevent @vite/client from opening a failing HMR WebSocket (port 24678)
    // in proxied middleware mode while preserving CSS/style injection helpers.
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) return next();
        const patched = result.code
          .replace(/await wsTransport\.connect\(handlers\);/g, 'return;')
          .replace(
            /ws\.send\(JSON\.stringify\(data\)\);/g,
            'if (ws && ws.readyState === ws.OPEN) ws.send(JSON.stringify(data));',
          );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.send(patched);
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Ganesha Career Center server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
