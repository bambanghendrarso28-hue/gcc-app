import type { CareerProfile, ParticipantDocsMeta, ParticipantDocuments, RolePermissionMatrix, UserRole } from '../types/gcc';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'bambang.hendrarso28@guru.sma.belajar.id';

export const FIRESTORE_LOGO_MAX_CHARS = 650_000;
export const FIRESTORE_DOC_MAX_CHARS = 700_000;
export const FIRESTORE_MEDIA_MAX_CHARS = 350_000;

export const DEFAULT_ROLE_PERMISSIONS: RolePermissionMatrix = {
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
    help_faq: ['view', 'create', 'edit'],
    consultations: ['view', 'edit'],
    competency_analysis: ['view', 'export'],
    bkk_evaluation: ['view', 'export'],
    audit_logs: ['view'],
    gas_docs: ['view'],
  },
  konselor: {
    dashboard: ['view'],
    career_profile: ['view', 'edit'],
    portfolio: ['view'],
    recommendations: ['view'],
    trainings: ['view'],
    jobs: ['view'],
    recruitment: ['view'],
    interviews: ['view', 'create', 'edit'],
    career_journey: ['view'],
    certificates: ['view'],
    verify_public: ['view'],
    data_quality: ['view'],
    reminders: ['view', 'create'],
    help_faq: ['view'],
    consultations: ['view', 'edit'],
    interview_sim: ['view', 'create'],
    competency_analysis: ['view'],
    bkk_evaluation: ['view'],
  },
  perusahaan: {
    dashboard: ['view'],
    company_portal: ['view', 'create', 'edit', 'export'],
    jobs: ['view', 'create', 'edit'],
    recruitment: ['view', 'edit', 'approve'],
    interviews: ['view', 'create', 'edit'],
    trainings: ['view'],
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
    trainings: ['view'],
    jobs: ['view'],
    recruitment: ['view', 'create'],
    interviews: ['view', 'edit'],
    career_journey: ['view'],
    certificates: ['view'],
    verify_public: ['view'],
    help_faq: ['view'],
    consultations: ['view', 'create'],
    interview_sim: ['view', 'create'],
    competency_analysis: ['view'],
  },
};

export function isAdminRole(role?: UserRole | string): boolean {
  return role === 'super_admin' || role === 'admin_bkk';
}

export function sanitizeDocId(raw: string, prefix = 'DOC'): string {
  const cleaned = String(raw || '')
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 120);
  if (cleaned.length >= 1) return cleaned;
  return `${prefix}-${Date.now().toString(36).toUpperCase()}`;
}

export function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  return sanitizeDocId(`${prefix}-${Date.now().toString(36).toUpperCase()}-${rand}`, prefix);
}

export function tsToIso(value: unknown): string {
  if (!value) return new Date().toISOString();
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && value !== null) {
    if ('toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
      return (value as { toDate: () => Date }).toDate().toISOString();
    }
    if ('seconds' in value && typeof (value as { seconds: number }).seconds === 'number') {
      return new Date((value as { seconds: number }).seconds * 1000).toISOString();
    }
  }
  return new Date().toISOString();
}

export function validateFirestoreDataUrlSize(
  dataUrl: string,
  maxChars: number,
  label = 'Berkas',
): { valid: boolean; error?: string } {
  if (!dataUrl) return { valid: true };
  if (dataUrl.length > maxChars) {
    const approxKb = Math.round((maxChars * 0.75) / 1024);
    return {
      valid: false,
      error: `${label} melebihi batas Firestore Spark (~${approxKb} KB per dokumen). Perkecil ukuran atau gunakan format WebP/JPG terkompresi.`,
    };
  }
  return { valid: true };
}

export function computeDocsMeta(docs: Partial<ParticipantDocuments>): ParticipantDocsMeta {
  const hasIjazah = Boolean(docs.ijazah?.dataUrl);
  const hasKtp = Boolean(docs.ktp?.dataUrl);
  const hasFotoMerah = Boolean(docs.fotoMerah?.dataUrl);
  const hasBpjsKesehatan = Boolean(docs.bpjsKesehatan?.dataUrl);
  const hasBpjsKetenagakerjaan = Boolean(docs.bpjsKetenagakerjaan?.dataUrl);
  const hasNpwp = Boolean(docs.npwp?.dataUrl);
  const certs = Array.isArray(docs.trainingCertificates) ? docs.trainingCertificates : [];
  return {
    hasIjazah,
    hasKtp,
    hasFotoMerah,
    hasBpjsKesehatan,
    hasBpjsKetenagakerjaan,
    hasNpwp,
    requiredCount: [hasIjazah, hasKtp, hasFotoMerah].filter(Boolean).length,
    optionalCount: [hasBpjsKesehatan, hasBpjsKetenagakerjaan, hasNpwp].filter(Boolean).length,
    certCount: certs.length,
    certSummary: certs.map((c) => `${c.name}${c.jp ? ` (${c.jp} JP)` : ''}`).join(', '),
  };
}

export function computeProfileCompletion(profile: Partial<CareerProfile>): number {
  let score = 0;
  if (profile.fullName) score += 10;
  if (profile.phone) score += 10;
  if (profile.schoolOrigin) score += 10;
  if (profile.major) score += 10;
  if (profile.headline) score += 10;
  if (profile.summary) score += 10;
  if (Array.isArray(profile.skills) && profile.skills.length > 0) score += 15;
  if (Array.isArray(profile.education) && profile.education.length > 0) score += 10;
  if (profile.requiredDocsComplete) score += 15;
  return Math.min(100, score);
}

export function computeSkillMatch(userSkills: string[], requiredSkills: string[]): number {
  if (!requiredSkills.length) return 65;
  const userSet = new Set(userSkills.map((s) => s.trim().toLowerCase()).filter(Boolean));
  if (userSet.size === 0) return 20;
  let hits = 0;
  for (const req of requiredSkills) {
    const token = req.trim().toLowerCase();
    if (!token) continue;
    if (userSet.has(token) || Array.from(userSet).some((u) => u.includes(token) || token.includes(u))) {
      hits += 1;
    }
  }
  return Math.min(100, Math.round((hits / requiredSkills.length) * 100));
}

export async function compressImageFileToDataUrl(
  file: File,
  opts: { maxDimension?: number; quality?: number; maxChars?: number } = {},
): Promise<string> {
  const { maxDimension = 512, quality = 0.85, maxChars = FIRESTORE_LOGO_MAX_CHARS } = opts;
  const raw = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(file);
  });

  if (typeof document === 'undefined' || raw.length <= maxChars) {
    return raw.replace(/^data:image\/jpg;/i, 'data:image/jpeg;');
  }

  return new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxDimension / Math.max(img.width || 1, img.height || 1));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Browser tidak mendukung kompresi gambar otomatis.'));
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const outType = file.type === 'image/png' ? 'image/webp' : 'image/jpeg';
      let result = canvas.toDataURL(outType, quality);
      if (result.length > maxChars) {
        result = canvas.toDataURL('image/jpeg', 0.65);
      }
      if (result.length > maxChars) {
        reject(new Error('Ukuran gambar masih melebihi batas Firestore (~480 KB). Pilih gambar yang lebih kecil.'));
        return;
      }
      resolve(result);
    };
    img.onerror = () => reject(new Error('Berkas gambar tidak dapat diproses.'));
    img.src = raw;
  });
}
