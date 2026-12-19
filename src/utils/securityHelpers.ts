export type SecurityUserRole = 'super_admin' | 'admin_bkk' | 'konselor' | 'perusahaan' | 'peserta';
export type SecurityPermissionAction = 'view' | 'create' | 'edit' | 'delete' | 'approve' | 'export';

const VALID_ROLES: SecurityUserRole[] = ['super_admin', 'admin_bkk', 'konselor', 'perusahaan', 'peserta'];
const VALID_ACTIONS = new Set<SecurityPermissionAction>(['view', 'create', 'edit', 'delete', 'approve', 'export']);
const VALID_MODULES = new Set<string>([
  'dashboard',
  'career_profile',
  'cv_builder',
  'portfolio',
  'recommendations',
  'trainings',
  'jobs',
  'company_portal',
  'recruitment',
  'interviews',
  'career_journey',
  'certificates',
  'verify_public',
  'approval_center',
  'data_quality',
  'duplicate_detection',
  'bulk_data',
  'reminders',
  'scheduled_reports',
  'system_health',
  'backup_restore',
  'role_permissions',
  'help_faq',
  'consultations',
  'interview_sim',
  'competency_analysis',
  'bkk_evaluation',
  'audit_logs',
  'gas_docs',
]);

// Modules restricted exclusively to administrator roles (super_admin / admin_bkk)
const ADMIN_ONLY_MODULES = new Set<string>([
  'approval_center',
  'data_quality',
  'duplicate_detection',
  'bulk_data',
  'scheduled_reports',
  'system_health',
  'backup_restore',
  'role_permissions',
  'audit_logs',
  'gas_docs',
]);

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Escapes CSV values and neutralizes spreadsheet formula injection prefixes (=, +, -, @, tab, CR).
 */
export function csvEscapeSafe(value: unknown): string {
  let s = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * Validates password strength for new accounts and password resets.
 * Does NOT apply to login so existing accounts remain accessible.
 */
export function validatePasswordStrength(password: unknown, minLen = 8): { valid: boolean; error?: string } {
  const s = String(password ?? '');
  if (s.length < minLen) {
    return { valid: false, error: `Kata sandi minimal ${minLen} karakter.` };
  }
  if (s.length > 128) {
    return { valid: false, error: 'Kata sandi maksimal 128 karakter.' };
  }
  if (!/[a-zA-Z]/.test(s) || !/[0-9]/.test(s)) {
    return { valid: false, error: 'Kata sandi harus mengandung kombinasi huruf dan angka.' };
  }
  return { valid: true };
}

/**
 * Basic strict email validation rejecting control characters, spaces, and malformed domains.
 */
export function isValidEmail(raw: unknown): boolean {
  const email = String(raw ?? '').trim().toLowerCase();
  if (email.length < 5 || email.length > 254) return false;
  if (/[\s\r\n\0]/.test(email)) return false;
  return /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(email);
}

/**
 * Returns true if an object contains dangerous prototype-pollution keys at its own top level.
 */
export function hasForbiddenObjectKeys(obj: unknown): boolean {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
  for (const key of Object.keys(obj as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.has(key)) return true;
  }
  return false;
}

/**
 * Clamps and strips control characters from free-text fields imported in bulk.
 */
export function sanitizeTextField(raw: unknown, maxLen = 200): string {
  return String(raw ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

/**
 * Strict allowlist sanitizer for Role Permission Matrix updates.
 * - Rejects prototype-pollution keys, unknown roles, unknown modules, and unknown actions.
 * - Forces super_admin to retain its immutable default matrix.
 * - Blocks non-admin roles (konselor, perusahaan, peserta) from receiving privileged admin modules.
 */
export function sanitizeRolePermissionsMatrix(
  raw: unknown,
  defaultMatrix: Record<SecurityUserRole, Partial<Record<string, SecurityPermissionAction[]>>>,
): { matrix?: Record<SecurityUserRole, Partial<Record<string, SecurityPermissionAction[]>>>; error?: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { error: 'Format matriks hak akses tidak valid.' };
  }
  const input = raw as Record<string, unknown>;
  if (hasForbiddenObjectKeys(input)) {
    return { error: 'Matriks hak akses mengandung kunci yang tidak diizinkan.' };
  }

  const next: Record<SecurityUserRole, Partial<Record<string, SecurityPermissionAction[]>>> = {
    super_admin: structuredClone(defaultMatrix.super_admin),
    admin_bkk: {},
    konselor: {},
    perusahaan: {},
    peserta: {},
  };

  for (const role of VALID_ROLES) {
    if (role === 'super_admin') continue;
    const rawRolePerms = Object.prototype.hasOwnProperty.call(input, role) ? input[role] : undefined;
    if (rawRolePerms === undefined) {
      next[role] = structuredClone(defaultMatrix[role] || {});
      continue;
    }
    if (!rawRolePerms || typeof rawRolePerms !== 'object' || Array.isArray(rawRolePerms)) {
      return { error: `Format izin untuk peran ${role} tidak valid.` };
    }
    if (hasForbiddenObjectKeys(rawRolePerms)) {
      return { error: `Izin peran ${role} mengandung kunci yang tidak diizinkan.` };
    }
    const roleObj = rawRolePerms as Record<string, unknown>;
    const sanitizedRole: Partial<Record<string, SecurityPermissionAction[]>> = {};

    for (const [modKey, actions] of Object.entries(roleObj)) {
      if (FORBIDDEN_KEYS.has(modKey) || !VALID_MODULES.has(modKey)) {
        return { error: `Modul tidak dikenal dalam matriks hak akses: ${modKey}.` };
      }
      if (role !== 'admin_bkk' && ADMIN_ONLY_MODULES.has(modKey)) {
        return { error: `Peran ${role} tidak diizinkan mengakses modul administratif ${modKey}.` };
      }
      if (!Array.isArray(actions)) {
        return { error: `Daftar aksi untuk modul ${modKey} harus berupa array.` };
      }
      const uniqueActions = new Set<SecurityPermissionAction>();
      for (const act of actions) {
        if (typeof act !== 'string' || !VALID_ACTIONS.has(act as SecurityPermissionAction)) {
          return { error: `Aksi izin tidak valid pada modul ${modKey}.` };
        }
        uniqueActions.add(act as SecurityPermissionAction);
      }
      if (role === 'admin_bkk' && modKey === 'role_permissions') {
        // Only super_admin can edit role permissions
        uniqueActions.delete('edit');
        uniqueActions.delete('delete');
        uniqueActions.delete('create');
      }
      if (role === 'admin_bkk' && modKey === 'backup_restore') {
        // Only super_admin can restore or export full backups
        uniqueActions.delete('edit');
        uniqueActions.delete('delete');
        uniqueActions.delete('export');
      }
      sanitizedRole[modKey] = Array.from(uniqueActions);
    }
    next[role] = sanitizedRole;
  }

  return { matrix: next };
}

/**
 * Masks other participants' real user IDs in training objects for non-staff viewers
 * while preserving exact enrollment count (`enrolledUserIds.length`) and viewer's own enrollment flag.
 */
export function maskTrainingForViewer<T extends { enrolledUserIds?: string[] }>(
  training: T,
  viewer: { id?: string; role?: string } | null | undefined,
): T & { enrolledCount: number; isEnrolled: boolean } {
  const rawIds = Array.isArray(training.enrolledUserIds) ? training.enrolledUserIds : [];
  const isStaff = viewer?.role === 'super_admin' || viewer?.role === 'admin_bkk' || viewer?.role === 'konselor';
  const isEnrolled = Boolean(viewer?.id && rawIds.includes(viewer.id));
  if (isStaff) {
    return {
      ...training,
      enrolledUserIds: rawIds,
      enrolledCount: rawIds.length,
      isEnrolled,
    };
  }
  const masked = rawIds.map((uid, idx) => (viewer?.id && uid === viewer.id ? viewer.id : `__masked_${idx}__`));
  return {
    ...training,
    enrolledUserIds: masked,
    enrolledCount: rawIds.length,
    isEnrolled,
  };
}

/**
 * Sanitizes a company record for list endpoints according to caller role/ownership.
 */
export function sanitizeCompanyForViewer(
  company: Record<string, any>,
  viewer: { id?: string; role?: string; companyId?: string },
): Record<string, any> {
  const isAdmin = viewer.role === 'super_admin' || viewer.role === 'admin_bkk';
  const isOwner =
    viewer.role === 'perusahaan' &&
    ((viewer.companyId && company.id === viewer.companyId) || (viewer.id && company.userId === viewer.id));

  // Never include raw base64 legality document payloads on list responses
  const safeLegalityMeta = Array.isArray(company.legalityDocs)
    ? company.legalityDocs.map((doc: any) => {
        if (!doc || typeof doc !== 'object') return null;
        const { dataUrl: _omit, ...meta } = doc;
        return meta;
      }).filter(Boolean)
    : undefined;

  if (isAdmin || isOwner) {
    return {
      ...company,
      ...(safeLegalityMeta ? { legalityDocs: safeLegalityMeta } : {}),
    };
  }

  return {
    id: company.id,
    name: company.name,
    industry: company.industry,
    city: company.city,
    website: company.website || '',
    description: company.description || '',
    status: company.status,
    partnershipStatus: company.partnershipStatus,
    partnershipYear: company.partnershipYear,
    requiredCompetencies: Array.isArray(company.requiredCompetencies) ? company.requiredCompetencies : [],
    logoDataUrl: company.logoDataUrl,
    bannerDataUrl: company.bannerDataUrl,
    createdAt: company.createdAt,
    isSampleData: company.isSampleData,
    // Hide private PIC contact info and legality documents from other users/peserta
    contactName: '',
    contactEmail: '',
    contactPhone: '',
  };
}

/**
 * In-memory sliding-window rate limiter with bounded map size and periodic pruning.
 */
export interface RateLimiter {
  check(key: string): { allowed: boolean; retryAfterSec: number; remaining: number };
  reset(): void;
}

export function createRateLimiter(maxRequests: number, windowMs: number, maxEntries = 5000): RateLimiter {
  const buckets = new Map<string, number[]>();

  function prune(now: number) {
    for (const [k, timestamps] of buckets.entries()) {
      const valid = timestamps.filter((t) => now - t < windowMs);
      if (valid.length === 0) buckets.delete(k);
      else buckets.set(k, valid);
    }
    if (buckets.size > maxEntries) {
      const overflow = buckets.size - maxEntries;
      let removed = 0;
      for (const k of buckets.keys()) {
        buckets.delete(k);
        removed++;
        if (removed >= overflow) break;
      }
    }
  }

  return {
    check(key: string) {
      const now = Date.now();
      if (buckets.size > Math.min(maxEntries, 500)) {
        prune(now);
      }
      const existing = (buckets.get(key) || []).filter((t) => now - t < windowMs);
      if (existing.length >= maxRequests) {
        const oldest = existing[0] ?? now;
        const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
        buckets.set(key, existing);
        return { allowed: false, retryAfterSec, remaining: 0 };
      }
      existing.push(now);
      buckets.set(key, existing);
      return { allowed: true, retryAfterSec: 0, remaining: Math.max(0, maxRequests - existing.length) };
    },
    reset() {
      buckets.clear();
    },
  };
}

/**
 * Brute-force login lockout tracker (tracks per IP+identifier and per identifier).
 */
export interface LoginGuard {
  isLocked(ip: string, identifier: string): { locked: boolean; retryAfterSec: number };
  recordFailure(ip: string, identifier: string): { locked: boolean; retryAfterSec: number; attempts: number };
  recordSuccess(ip: string, identifier: string): void;
  reset(): void;
}

export function createLoginGuard(
  maxAttemptsPerPair = 5,
  maxAttemptsPerAccount = 12,
  lockoutMs = 15 * 60 * 1000,
  windowMs = 15 * 60 * 1000,
): LoginGuard {
  interface AttemptEntry {
    count: number;
    firstAt: number;
    lockedUntil: number;
  }

  const pairMap = new Map<string, AttemptEntry>();
  const acctMap = new Map<string, AttemptEntry>();

  function getStatus(map: Map<string, AttemptEntry>, key: string, now: number) {
    const entry = map.get(key);
    if (!entry) return { locked: false, retryAfterSec: 0 };
    if (entry.lockedUntil > now) {
      return { locked: true, retryAfterSec: Math.max(1, Math.ceil((entry.lockedUntil - now) / 1000)) };
    }
    if (now - entry.firstAt > windowMs) {
      map.delete(key);
    }
    return { locked: false, retryAfterSec: 0 };
  }

  function bump(map: Map<string, AttemptEntry>, key: string, limit: number, now: number) {
    let entry = map.get(key);
    if (!entry || now - entry.firstAt > windowMs || (entry.lockedUntil > 0 && entry.lockedUntil <= now)) {
      entry = { count: 0, firstAt: now, lockedUntil: 0 };
    }
    entry.count++;
    if (entry.count >= limit) {
      entry.lockedUntil = now + lockoutMs;
    }
    map.set(key, entry);
    return {
      locked: entry.lockedUntil > now,
      retryAfterSec: entry.lockedUntil > now ? Math.max(1, Math.ceil((entry.lockedUntil - now) / 1000)) : 0,
      attempts: entry.count,
    };
  }

  return {
    isLocked(ip: string, identifier: string) {
      const now = Date.now();
      const normId = identifier.trim().toLowerCase();
      const pair = getStatus(pairMap, `${ip}|${normId}`, now);
      if (pair.locked) return pair;
      return getStatus(acctMap, normId, now);
    },
    recordFailure(ip: string, identifier: string) {
      const now = Date.now();
      const normId = identifier.trim().toLowerCase();
      const pairRes = bump(pairMap, `${ip}|${normId}`, maxAttemptsPerPair, now);
      const acctRes = bump(acctMap, normId, maxAttemptsPerAccount, now);
      if (pairRes.locked || acctRes.locked) {
        return {
          locked: true,
          retryAfterSec: Math.max(pairRes.retryAfterSec, acctRes.retryAfterSec),
          attempts: Math.max(pairRes.attempts, acctRes.attempts),
        };
      }
      return pairRes;
    },
    recordSuccess(ip: string, identifier: string) {
      const normId = identifier.trim().toLowerCase();
      pairMap.delete(`${ip}|${normId}`);
      acctMap.delete(normId);
    },
    reset() {
      pairMap.clear();
      acctMap.clear();
    },
  };
}
