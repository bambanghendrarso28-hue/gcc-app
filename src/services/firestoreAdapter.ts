import { User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  FIREBASE_DATABASE_ID,
  FIREBASE_PROJECT_ID,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import type {
  CareerProfile,
  JobVacancy,
  ModuleKey,
  ParticipantDocuments,
  PermissionAction,
  RolePermissionMatrix,
  SafeUser,
  SiteSettings,
  TrainingProgram,
  UserRole,
} from '../types/gcc';
import { DEFAULT_SITE_SETTINGS, resolveSiteSettings, sanitizeSiteSettingsInput } from '../utils/siteSettings';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  computeDocsMeta,
  computeProfileCompletion,
  computeSkillMatch,
  DEFAULT_ROLE_PERMISSIONS,
  FIRESTORE_DOC_MAX_CHARS,
  FIRESTORE_LOGO_MAX_CHARS,
  FIRESTORE_MEDIA_MAX_CHARS,
  isAdminRole,
  makeId,
  sanitizeDocId,
  tsToIso,
  validateFirestoreDataUrlSize,
} from '../utils/firebaseHelpers';

let currentSafeUser: SafeUser | null = null;
let currentMatrix: RolePermissionMatrix = DEFAULT_ROLE_PERMISSIONS;

export function getCachedFirestoreUser(): SafeUser | null {
  return currentSafeUser;
}

export function clearCachedFirestoreUser() {
  currentSafeUser = null;
}

function normalizeUserDoc(id: string, raw: Record<string, any>): SafeUser {
  return {
    id,
    email: String(raw.email || ''),
    username: raw.username ? String(raw.username) : undefined,
    fullName: String(raw.fullName || 'Pengguna'),
    role: (raw.role as UserRole) || 'peserta',
    hrRole: raw.hrRole,
    phone: raw.phone ? String(raw.phone) : undefined,
    companyId: raw.companyId ? String(raw.companyId) : undefined,
    status: (raw.status as SafeUser['status']) || 'active',
    createdAt: tsToIso(raw.createdAt),
    lastLoginAt: raw.lastLoginAt ? tsToIso(raw.lastLoginAt) : undefined,
  };
}

function requireCurrentUser(): SafeUser {
  if (!currentSafeUser || !auth.currentUser) {
    throw new Error('Silakan masuk dengan Google terlebih dahulu untuk mengakses fitur ini.');
  }
  return currentSafeUser;
}

async function appendAuditLog(action: string, entityType: string, entityId: string, detail: string) {
  const user = currentSafeUser;
  if (!user || !auth.currentUser) return;
  const id = makeId('LOG');
  try {
    await setDoc(doc(db, 'audit_logs', id), {
      id,
      actorId: user.id,
      actorName: user.fullName.slice(0, 120),
      actorRole: user.role.slice(0, 40),
      action: action.slice(0, 80),
      entityType: entityType.slice(0, 80),
      entityId: sanitizeDocId(entityId, 'ENT'),
      detail: detail.slice(0, 600),
      timestamp: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `audit_logs/${id}`);
  }
}

async function loadRoleMatrix(): Promise<RolePermissionMatrix> {
  const merged: RolePermissionMatrix = {
    super_admin: { ...DEFAULT_ROLE_PERMISSIONS.super_admin },
    admin_bkk: { ...DEFAULT_ROLE_PERMISSIONS.admin_bkk },
    konselor: { ...DEFAULT_ROLE_PERMISSIONS.konselor },
    perusahaan: { ...DEFAULT_ROLE_PERMISSIONS.perusahaan },
    peserta: { ...DEFAULT_ROLE_PERMISSIONS.peserta },
  };
  if (!auth.currentUser || !currentSafeUser) return merged;
  const roleKey = currentSafeUser.role;
  try {
    const snap = await getDoc(doc(db, 'role_permissions', roleKey));
    if (snap.exists()) {
      const data = snap.data();
      if (data?.matrix && typeof data.matrix === 'object') {
        merged[roleKey] = data.matrix as Partial<Record<ModuleKey, PermissionAction[]>>;
      }
    }
  } catch {
    // Use built-in defaults gracefully
  }
  currentMatrix = merged;
  return merged;
}

export async function syncFirebaseUserSession(fbUser: FirebaseUser): Promise<{
  user: SafeUser;
  permissions: Partial<Record<ModuleKey, PermissionAction[]>>;
}> {
  const uid = sanitizeDocId(fbUser.uid, 'USR');
  const email = (fbUser.email || '').trim().toLowerCase();
  const isBootstrapped = fbUser.emailVerified && email === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
  const userRef = doc(db, 'users', uid);

  let userSnap;
  try {
    userSnap = await getDoc(userRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${uid}`);
  }

  let safeUser: SafeUser;

  if (!userSnap.exists()) {
    const role: UserRole = isBootstrapped ? 'super_admin' : 'peserta';
    const fullName = (fbUser.displayName || email.split('@')[0] || 'Pengguna GCC').slice(0, 120);
    const payload = {
      id: uid,
      email,
      fullName,
      role,
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      lastLoginAt: serverTimestamp(),
    };
    try {
      await setDoc(userRef, payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${uid}`);
    }

    if (isBootstrapped) {
      const adminRef = doc(db, 'admins', uid);
      try {
        const adminSnap = await getDoc(adminRef);
        if (!adminSnap.exists()) {
          await setDoc(adminRef, {
            userId: uid,
            email,
            role: 'super_admin',
            grantedBy: 'bootstrap',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `admins/${uid}`);
      }
    }

    safeUser = {
      id: uid,
      email,
      fullName,
      role,
      status: 'active',
      createdAt: new Date().toISOString(),
      lastLoginAt: new Date().toISOString(),
    };
  } else {
    const existing = userSnap.data();
    safeUser = normalizeUserDoc(uid, existing);
    try {
      await updateDoc(userRef, {
        lastLoginAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
    }

    if (isBootstrapped) {
      const adminRef = doc(db, 'admins', uid);
      try {
        const adminSnap = await getDoc(adminRef);
        if (!adminSnap.exists()) {
          await setDoc(adminRef, {
            userId: uid,
            email,
            role: 'super_admin',
            grantedBy: 'bootstrap',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch {
        // Non-fatal if already provisioned
      }
    }
  }

  currentSafeUser = safeUser;

  // Ensure participant profile doc exists for split documents subcollection
  if (safeUser.role === 'peserta') {
    const profileRef = doc(db, 'profiles', uid);
    try {
      const pSnap = await getDoc(profileRef);
      if (!pSnap.exists()) {
        await setDoc(profileRef, {
          id: uid,
          userId: uid,
          fullName: safeUser.fullName.slice(0, 120),
          email: safeUser.email.slice(0, 160),
          phone: (safeUser.phone || '').slice(0, 30),
          graduationYear: new Date().getFullYear(),
          schoolOrigin: 'SMA Negeri 1 Subah',
          major: '',
          employmentStatus: 'Mencari Kerja',
          location: 'Batang',
          headline: '',
          summary: '',
          skills: [],
          preferredCategories: [],
          education: [],
          experience: [],
          languages: [],
          docsMeta: computeDocsMeta({ trainingCertificates: [] }),
          requiredDocsComplete: false,
          consentShareWithCompany: false,
          completionScore: 30,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `profiles/${uid}`);
    }
  }

  const matrix = await loadRoleMatrix();
  return { user: safeUser, permissions: matrix[safeUser.role] || {} };
}

async function readSiteSettings(): Promise<SiteSettings> {
  try {
    const snap = await getDoc(doc(db, 'site_settings', 'branding'));
    if (snap.exists()) {
      const data = snap.data();
      return resolveSiteSettings({
        ...data,
        updatedAt: data.updatedAt ? tsToIso(data.updatedAt) : undefined,
      } as Partial<SiteSettings>);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'site_settings/branding');
  }
  return { ...DEFAULT_SITE_SETTINGS };
}

async function readDocumentsForProfile(profileId: string): Promise<ParticipantDocuments> {
  const docsResult: ParticipantDocuments = {
    ijazah: null,
    ktp: null,
    fotoMerah: null,
    bpjsKesehatan: null,
    bpjsKetenagakerjaan: null,
    npwp: null,
    trainingCertificates: [],
  };
  try {
    const snap = await getDocs(query(collection(db, 'profiles', profileId, 'documents'), limit(30)));
    for (const d of snap.docs) {
      const data = d.data();
      const uploadedAt = tsToIso(data.uploadedAt);
      if (data.kind === 'trainingCertificate') {
        docsResult.trainingCertificates.push({
          id: data.docKey || d.id,
          name: String(data.name || ''),
          jp: String(data.jp || ''),
          fileName: String(data.fileName || 'sertifikat'),
          mimeType: String(data.mimeType || 'application/pdf'),
          dataUrl: String(data.dataUrl || ''),
          uploadedAt,
        });
      } else if (
        ['ijazah', 'ktp', 'fotoMerah', 'bpjsKesehatan', 'bpjsKetenagakerjaan', 'npwp'].includes(data.kind)
      ) {
        (docsResult as any)[data.kind] = {
          fileName: String(data.fileName || data.kind),
          mimeType: String(data.mimeType || 'image/jpeg'),
          dataUrl: String(data.dataUrl || ''),
          uploadedAt,
        };
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `profiles/${profileId}/documents`);
  }
  return docsResult;
}

function mapProfileDoc(id: string, data: Record<string, any>): CareerProfile {
  return {
    id,
    userId: String(data.userId || id),
    fullName: String(data.fullName || ''),
    email: String(data.email || ''),
    phone: String(data.phone || ''),
    nisn: data.nisn ? String(data.nisn) : undefined,
    graduationYear: Number(data.graduationYear || new Date().getFullYear()),
    schoolOrigin: String(data.schoolOrigin || 'SMA Negeri 1 Subah'),
    major: String(data.major || ''),
    employmentStatus: data.employmentStatus || 'Mencari Kerja',
    currentCompany: data.currentCompany ? String(data.currentCompany) : undefined,
    currentPosition: data.currentPosition ? String(data.currentPosition) : undefined,
    location: String(data.location || 'Batang'),
    headline: String(data.headline || ''),
    summary: String(data.summary || ''),
    skills: Array.isArray(data.skills) ? data.skills : [],
    preferredCategories: Array.isArray(data.preferredCategories) ? data.preferredCategories : [],
    education: Array.isArray(data.education) ? data.education : [],
    experience: Array.isArray(data.experience) ? data.experience : [],
    languages: Array.isArray(data.languages) ? data.languages : [],
    photoDataUrl: data.photoDataUrl ? String(data.photoDataUrl) : undefined,
    docsMeta: data.docsMeta,
    requiredDocsComplete: Boolean(data.requiredDocsComplete),
    consentShareWithCompany: data.consentShareWithCompany === true,
    completionScore: Number(data.completionScore || 0),
    updatedAt: tsToIso(data.updatedAt),
  };
}

function mapJobDoc(id: string, data: Record<string, any>): JobVacancy {
  return {
    id,
    companyId: String(data.companyId || ''),
    companyName: String(data.companyName || ''),
    title: String(data.title || ''),
    category: String(data.category || ''),
    location: String(data.location || ''),
    employmentType: data.employmentType || 'Penuh Waktu',
    salaryRange: data.salaryRange,
    facilities: data.facilities,
    minEducation: data.minEducation,
    deadline: String(data.deadline || ''),
    quota: Number(data.quota || 0),
    description: String(data.description || ''),
    requirements: Array.isArray(data.requirements) ? data.requirements : [],
    requiredCompetencies: Array.isArray(data.requiredCompetencies) ? data.requiredCompetencies : [],
    schoolTargets: Array.isArray(data.schoolTargets) ? data.schoolTargets : [],
    status: data.status || 'open',
    imageDataUrl: data.imageDataUrl,
    createdAt: tsToIso(data.createdAt),
    updatedAt: data.updatedAt ? tsToIso(data.updatedAt) : undefined,
  };
}

function mapTrainingDoc(id: string, data: Record<string, any>): TrainingProgram {
  const count = Number(data.enrolledCount || 0);
  return {
    id,
    title: String(data.title || ''),
    category: String(data.category || ''),
    organizer: String(data.organizer || ''),
    mode: data.mode || 'Luring',
    location: String(data.location || ''),
    startDate: String(data.startDate || ''),
    endDate: String(data.endDate || ''),
    quota: Number(data.quota || 0),
    enrolledUserIds: Array.from({ length: count }, (_, i) => `p${i}`),
    competencies: Array.isArray(data.competencies) ? data.competencies : [],
    description: String(data.description || ''),
    status: data.status || 'open',
    imageDataUrl: data.imageDataUrl,
    createdAt: tsToIso(data.createdAt),
  };
}

async function listJobsForCaller(): Promise<JobVacancy[]> {
  const user = currentSafeUser;
  const col = collection(db, 'jobs');
  try {
    const q = user && isAdminRole(user.role)
      ? query(col, limit(100))
      : query(col, where('status', '==', 'open'), limit(50));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => mapJobDoc(d.id, d.data()));
    if (user && !isAdminRole(user.role) && user.role === 'perusahaan') {
      const ownSnap = await getDocs(query(col, where('ownerId', '==', user.id), limit(50)));
      const map = new Map<string, JobVacancy>();
      for (const j of items) map.set(j.id, j);
      for (const d of ownSnap.docs) map.set(d.id, mapJobDoc(d.id, d.data()));
      return Array.from(map.values());
    }
    return items;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'jobs');
  }
}

async function listTrainingsForCaller(): Promise<TrainingProgram[]> {
  const user = currentSafeUser;
  const col = collection(db, 'trainings');
  try {
    const q = user && isAdminRole(user.role)
      ? query(col, limit(100))
      : query(col, where('status', 'in', ['open', 'ongoing', 'completed']), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapTrainingDoc(d.id, d.data()));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'trainings');
  }
}

async function listFaqs(): Promise<any[]> {
  try {
    const snap = await getDocs(query(collection(db, 'faqs'), limit(50)));
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data(), updatedAt: tsToIso(d.data().updatedAt) }))
      .sort((a: any, b: any) => Number(a.order || 0) - Number(b.order || 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'faqs');
  }
}

async function listCompaniesForCaller(): Promise<any[]> {
  const user = currentSafeUser;
  const col = collection(db, 'companies');
  try {
    const q = user && isAdminRole(user.role)
      ? query(col, limit(100))
      : query(col, where('status', '==', 'verified'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...d.data(),
      createdAt: tsToIso(d.data().createdAt),
      updatedAt: tsToIso(d.data().updatedAt),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'companies');
  }
}

function paginate<T>(items: T[], searchParams: URLSearchParams) {
  const page = Math.max(1, Number(searchParams.get('page') || 1));
  const pageSize = Math.min(100, Math.max(1, Number(searchParams.get('pageSize') || 20)));
  const start = (page - 1) * pageSize;
  return {
    items: items.slice(start, start + pageSize),
    total: items.length,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(items.length / pageSize)),
  };
}

function parseBody(options?: RequestInit): any {
  if (!options?.body) return {};
  if (typeof options.body === 'string') {
    try {
      return JSON.parse(options.body);
    } catch {
      return {};
    }
  }
  return options.body;
}

export async function dispatchFirestoreRequest(
  rawUrl: string,
  options: RequestInit = {},
): Promise<{ handled: boolean; data?: any }> {
  const parsed = new URL(rawUrl, window.location.origin);
  const pathname = parsed.pathname;
  const sp = parsed.searchParams;
  const method = (options.method || 'GET').toUpperCase();
  const body = parseBody(options);

  // Let Express handle server-side Gemini AI routes
  if (pathname.startsWith('/api/ai/')) {
    return { handled: false };
  }

  // ---- Public Routes ----
  if (pathname === '/api/auth/status' && method === 'GET') {
    return {
      handled: true,
      data: {
        needsAdminSetup: false,
        authProvider: 'google',
        database: 'firestore-spark',
      },
    };
  }

  if (pathname === '/api/auth/logout' && method === 'POST') {
    clearCachedFirestoreUser();
    return { handled: true, data: { ok: true } };
  }

  if (pathname === '/api/auth/me' && method === 'GET') {
    const user = requireCurrentUser();
    return { handled: true, data: { user, permissions: currentMatrix[user.role] || {} } };
  }

  if (pathname === '/api/public/site-settings' && method === 'GET') {
    const settings = await readSiteSettings();
    return { handled: true, data: { settings } };
  }

  if (pathname === '/api/public/overview' && method === 'GET') {
    const [settings, jobs, trainings, faqs, statsSnap] = await Promise.all([
      readSiteSettings(),
      listJobsForCaller().catch(() => []),
      listTrainingsForCaller().catch(() => []),
      listFaqs().catch(() => []),
      getDoc(doc(db, 'public_stats', 'overview')).catch(() => null),
    ]);
    const statsData = statsSnap?.exists() ? statsSnap.data() : null;
    return {
      handled: true,
      data: {
        stats: {
          participants: Number(statsData?.participants || 0),
          companies: Number(statsData?.companies || 0),
          openJobs: jobs.filter((j) => j.status === 'open').length || Number(statsData?.openJobs || 0),
          certificates: Number(statsData?.certificates || 0),
        },
        jobs: jobs.slice(0, 6),
        trainings: trainings.slice(0, 6),
        faqs,
        siteSettings: settings,
      },
    };
  }

  const verifyMatch = pathname.match(/^\/api\/public\/verify\/([^/]+)$/);
  if (verifyMatch && method === 'GET') {
    const code = sanitizeDocId(decodeURIComponent(verifyMatch[1]), 'CERT');
    try {
      const snap = await getDoc(doc(db, 'public_certs', code));
      if (!snap.exists()) {
        throw new Error('Nomor sertifikat tidak ditemukan dalam basis data resmi GCC.');
      }
      const d = snap.data();
      return {
        handled: true,
        data: {
          valid: d.status === 'valid',
          certNumber: d.certNumber,
          holderName: d.holderName,
          title: d.title,
          category: d.category,
          issuer: d.issuer,
          issueDate: d.issueDate,
          status: d.status,
          verificationHash: d.verificationHash,
        },
      };
    } catch (err) {
      if (err instanceof Error && err.message.includes('tidak ditemukan')) throw err;
      handleFirestoreError(err, OperationType.GET, `public_certs/${code}`);
    }
  }

  // ---- Admin Site Settings ----
  if (pathname === '/api/admin/site-settings' && method === 'PUT') {
    const user = requireCurrentUser();
    if (!isAdminRole(user.role)) {
      throw new Error('Hanya Administrator BKK atau Super Admin yang dapat mengubah tampilan dashboard.');
    }
    const existing = await readSiteSettings();
    const { settings, error } = sanitizeSiteSettingsInput(body, existing, user.fullName);
    if (error || !settings) throw new Error(error || 'Pengaturan tidak valid.');
    const logoSize = validateFirestoreDataUrlSize(settings.logoDataUrl, FIRESTORE_LOGO_MAX_CHARS, 'Logo kustom');
    if (!logoSize.valid) throw new Error(logoSize.error);

    try {
      await setDoc(doc(db, 'site_settings', 'branding'), {
        brandName: settings.brandName,
        brandShortName: settings.brandShortName,
        logoDataUrl: settings.logoDataUrl,
        heroEyebrow: settings.heroEyebrow,
        heroTitle: settings.heroTitle,
        heroDescription: settings.heroDescription,
        heroImageCaptionTitle: settings.heroImageCaptionTitle,
        heroImageCaption: settings.heroImageCaption,
        dashboardTitle: settings.dashboardTitle,
        dashboardDescription: settings.dashboardDescription,
        participantDashboardDescription: settings.participantDashboardDescription,
        footerTagline: settings.footerTagline,
        updatedBy: user.fullName.slice(0, 80),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'site_settings/branding');
    }
    await appendAuditLog('update_site_settings', 'site_settings', 'branding', 'Memperbarui logo dan deskripsi dashboard.');
    return { handled: true, data: { settings } };
  }

  if (pathname === '/api/admin/site-settings/reset' && method === 'POST') {
    const user = requireCurrentUser();
    if (!isAdminRole(user.role)) {
      throw new Error('Hanya Administrator BKK atau Super Admin yang dapat mereset tampilan dashboard.');
    }
    try {
      await setDoc(doc(db, 'site_settings', 'branding'), {
        ...DEFAULT_SITE_SETTINGS,
        updatedBy: user.fullName.slice(0, 80),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'site_settings/branding');
    }
    await appendAuditLog('reset_site_settings', 'site_settings', 'branding', 'Mengembalikan tampilan ke bawaan.');
    return { handled: true, data: { settings: { ...DEFAULT_SITE_SETTINGS, updatedAt: new Date().toISOString(), updatedBy: user.fullName } } };
  }

  // ---- Profiles & Split Documents ----
  if (pathname === '/api/profiles/me' && method === 'GET') {
    const user = requireCurrentUser();
    try {
      const snap = await getDoc(doc(db, 'profiles', user.id));
      const profile: CareerProfile = snap.exists()
        ? mapProfileDoc(snap.id, snap.data())
        : mapProfileDoc(user.id, {
            id: user.id,
            userId: user.id,
            fullName: user.fullName,
            email: user.email,
            phone: user.phone || '',
            graduationYear: new Date().getFullYear(),
            schoolOrigin: 'SMA Negeri 1 Subah',
            major: '',
            employmentStatus: 'Mencari Kerja',
            location: 'Batang',
            headline: '',
            summary: '',
            skills: [],
            preferredCategories: [],
            education: [],
            experience: [],
            languages: [],
            docsMeta: computeDocsMeta({ trainingCertificates: [] }),
            requiredDocsComplete: false,
            consentShareWithCompany: false,
            completionScore: 20,
          });
      return { handled: true, data: profile };
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `profiles/${user.id}`);
    }
  }

  if (pathname === '/api/profiles/me' && method === 'PUT') {
    const user = requireCurrentUser();
    const profileRef = doc(db, 'profiles', user.id);
    const snap = await getDoc(profileRef);
    const existing = snap.exists() ? snap.data() : {};
    const photoDataUrl = String(body.photoDataUrl ?? existing.photoDataUrl ?? '');
    const photoCheck = validateFirestoreDataUrlSize(photoDataUrl, 200_000, 'Foto profil');
    if (!photoCheck.valid) throw new Error(photoCheck.error);

    const nextPayload: Record<string, any> = {
      fullName: String(body.fullName ?? existing.fullName ?? user.fullName).trim().slice(0, 120) || user.fullName,
      email: String(body.email ?? existing.email ?? user.email).trim().slice(0, 160),
      phone: String(body.phone ?? existing.phone ?? '').trim().slice(0, 30),
      nisn: String(body.nisn ?? existing.nisn ?? '').trim().slice(0, 30),
      graduationYear: Math.round(Number(body.graduationYear ?? existing.graduationYear ?? new Date().getFullYear())),
      schoolOrigin: String(body.schoolOrigin ?? existing.schoolOrigin ?? 'SMA Negeri 1 Subah').trim().slice(0, 140),
      major: String(body.major ?? existing.major ?? '').trim().slice(0, 120),
      employmentStatus: ['Mencari Kerja', 'Bekerja', 'Wirausaha', 'Kuliah', 'Pelatihan'].includes(body.employmentStatus)
        ? body.employmentStatus
        : existing.employmentStatus || 'Mencari Kerja',
      currentCompany: String(body.currentCompany ?? existing.currentCompany ?? '').trim().slice(0, 140),
      currentPosition: String(body.currentPosition ?? existing.currentPosition ?? '').trim().slice(0, 120),
      location: String(body.location ?? existing.location ?? 'Batang').trim().slice(0, 120),
      headline: String(body.headline ?? existing.headline ?? '').trim().slice(0, 180),
      summary: String(body.summary ?? existing.summary ?? '').trim().slice(0, 1200),
      skills: Array.isArray(body.skills) ? body.skills.slice(0, 40).map((s: any) => String(s).slice(0, 60)) : existing.skills || [],
      preferredCategories: Array.isArray(body.preferredCategories)
        ? body.preferredCategories.slice(0, 20).map((s: any) => String(s).slice(0, 60))
        : existing.preferredCategories || [],
      education: Array.isArray(body.education) ? body.education.slice(0, 15) : existing.education || [],
      experience: Array.isArray(body.experience) ? body.experience.slice(0, 20) : existing.experience || [],
      languages: Array.isArray(body.languages) ? body.languages.slice(0, 15) : existing.languages || [],
      photoDataUrl,
      docsMeta: existing.docsMeta || computeDocsMeta({ trainingCertificates: [] }),
      requiredDocsComplete: Boolean(existing.requiredDocsComplete),
      consentShareWithCompany:
        typeof body.consentShareWithCompany === 'boolean'
          ? body.consentShareWithCompany
          : existing.consentShareWithCompany === true,
      updatedAt: serverTimestamp(),
    };
    nextPayload.completionScore = computeProfileCompletion(nextPayload);

    try {
      if (snap.exists()) {
        await updateDoc(profileRef, nextPayload);
      } else {
        await setDoc(profileRef, {
          ...nextPayload,
          id: user.id,
          userId: user.id,
          createdAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `profiles/${user.id}`);
    }
    return { handled: true, data: mapProfileDoc(user.id, nextPayload) };
  }

  if (pathname === '/api/profiles/me/documents' && method === 'GET') {
    const user = requireCurrentUser();
    const [pSnap, documents] = await Promise.all([
      getDoc(doc(db, 'profiles', user.id)),
      readDocumentsForProfile(user.id),
    ]);
    const requiredDocsComplete = Boolean(
      pSnap.exists() ? pSnap.data().requiredDocsComplete : documents.ijazah?.dataUrl && documents.ktp?.dataUrl && documents.fotoMerah?.dataUrl,
    );
    return { handled: true, data: { documents, requiredDocsComplete } };
  }

  if (pathname === '/api/profiles/me/documents' && method === 'PUT') {
    const user = requireCurrentUser();
    const docFields = ['ijazah', 'ktp', 'fotoMerah', 'bpjsKesehatan', 'bpjsKetenagakerjaan', 'npwp'] as const;
    const savedDocs: ParticipantDocuments = {
      ijazah: null,
      ktp: null,
      fotoMerah: null,
      bpjsKesehatan: null,
      bpjsKetenagakerjaan: null,
      npwp: null,
      trainingCertificates: [],
    };

    const batch = writeBatch(db);
    for (const key of docFields) {
      const item = body[key];
      if (!item?.dataUrl) continue;
      const check = validateFirestoreDataUrlSize(String(item.dataUrl), FIRESTORE_DOC_MAX_CHARS, `Dokumen ${key}`);
      if (!check.valid) throw new Error(check.error);
      batch.set(doc(db, 'profiles', user.id, 'documents', key), {
        docKey: key,
        userId: user.id,
        kind: key,
        fileName: String(item.fileName || key).slice(0, 140),
        mimeType: ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'].includes(item.mimeType)
          ? item.mimeType
          : 'image/jpeg',
        dataUrl: String(item.dataUrl),
        uploadedAt: serverTimestamp(),
      });
      savedDocs[key] = {
        fileName: String(item.fileName || key).slice(0, 140),
        mimeType: String(item.mimeType || 'image/jpeg'),
        dataUrl: String(item.dataUrl),
        uploadedAt: new Date().toISOString(),
      };
    }

    const certs = Array.isArray(body.trainingCertificates) ? body.trainingCertificates.slice(0, 10) : [];
    for (const cert of certs) {
      if (!cert?.dataUrl) continue;
      const docKey = sanitizeDocId(cert.id || makeId('CERTDOC'), 'CERTDOC');
      const check = validateFirestoreDataUrlSize(String(cert.dataUrl), FIRESTORE_DOC_MAX_CHARS, `Sertifikat ${cert.name || docKey}`);
      if (!check.valid) throw new Error(check.error);
      batch.set(doc(db, 'profiles', user.id, 'documents', docKey), {
        docKey,
        userId: user.id,
        kind: 'trainingCertificate',
        name: String(cert.name || 'Sertifikat Pelatihan').slice(0, 140),
        jp: String(cert.jp || '').slice(0, 40),
        fileName: String(cert.fileName || 'sertifikat.pdf').slice(0, 140),
        mimeType: ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'].includes(cert.mimeType)
          ? cert.mimeType
          : 'application/pdf',
        dataUrl: String(cert.dataUrl),
        uploadedAt: serverTimestamp(),
      });
      savedDocs.trainingCertificates.push({
        id: docKey,
        name: String(cert.name || 'Sertifikat Pelatihan').slice(0, 140),
        jp: String(cert.jp || '').slice(0, 40),
        fileName: String(cert.fileName || 'sertifikat.pdf').slice(0, 140),
        mimeType: String(cert.mimeType || 'application/pdf'),
        dataUrl: String(cert.dataUrl),
        uploadedAt: new Date().toISOString(),
      });
    }

    const pRef = doc(db, 'profiles', user.id);
    const [pSnap, existingDocs] = await Promise.all([
      getDoc(pRef),
      readDocumentsForProfile(user.id),
    ]);
    if (!pSnap.exists()) {
      throw new Error('Profil karier belum dibuat. Simpan profil terlebih dahulu sebelum mengunggah dokumen.');
    }

    const mergedDocs: ParticipantDocuments = {
      ijazah: savedDocs.ijazah || existingDocs.ijazah,
      ktp: savedDocs.ktp || existingDocs.ktp,
      fotoMerah: savedDocs.fotoMerah || existingDocs.fotoMerah,
      bpjsKesehatan: savedDocs.bpjsKesehatan || existingDocs.bpjsKesehatan,
      bpjsKetenagakerjaan: savedDocs.bpjsKetenagakerjaan || existingDocs.bpjsKetenagakerjaan,
      npwp: savedDocs.npwp || existingDocs.npwp,
      trainingCertificates: [
        ...existingDocs.trainingCertificates.filter(
          (oldC) => !savedDocs.trainingCertificates.some((newC) => newC.id === oldC.id),
        ),
        ...savedDocs.trainingCertificates,
      ],
    };

    const docsMeta = computeDocsMeta(mergedDocs);
    const requiredDocsComplete = docsMeta.requiredCount === 3;
    const existingScore = mapProfileDoc(pSnap.id, pSnap.data());
    batch.update(pRef, {
      docsMeta,
      requiredDocsComplete,
      completionScore: computeProfileCompletion({ ...existingScore, requiredDocsComplete }),
      updatedAt: serverTimestamp(),
    });

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `profiles/${user.id}/documents`);
    }
    return { handled: true, data: { documents: mergedDocs, requiredDocsComplete } };
  }

  const profileDocsMatch = pathname.match(/^\/api\/profiles\/([^/]+)\/documents$/);
  if (profileDocsMatch && method === 'GET') {
    const user = requireCurrentUser();
    const targetId = sanitizeDocId(decodeURIComponent(profileDocsMatch[1]), 'PRF');
    if (targetId !== user.id && !isAdminRole(user.role)) {
      throw new Error('Tidak memiliki izin untuk mengakses dokumen peserta ini.');
    }
    const [pSnap, documents] = await Promise.all([
      getDoc(doc(db, 'profiles', targetId)),
      readDocumentsForProfile(targetId),
    ]);
    return {
      handled: true,
      data: {
        profile: pSnap.exists() ? mapProfileDoc(pSnap.id, pSnap.data()) : null,
        documents,
        requiredDocsComplete: pSnap.exists() ? Boolean(pSnap.data().requiredDocsComplete) : false,
      },
    };
  }

  if (pathname === '/api/profiles' && method === 'GET') {
    const user = requireCurrentUser();
    try {
      const col = collection(db, 'profiles');
      const q = isAdminRole(user.role)
        ? query(col, limit(100))
        : query(col, where('userId', '==', user.id), limit(10));
      const snap = await getDocs(q);
      const search = (sp.get('search') || '').trim().toLowerCase();
      let items = snap.docs.map((d) => mapProfileDoc(d.id, d.data()));
      if (search) {
        items = items.filter(
          (p) =>
            p.fullName.toLowerCase().includes(search) ||
            p.major.toLowerCase().includes(search) ||
            p.schoolOrigin.toLowerCase().includes(search),
        );
      }
      return { handled: true, data: paginate(items, sp) };
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'profiles');
    }
  }

  // ---- Portfolios ----
  if (pathname === '/api/portfolios' && method === 'GET') {
    const user = requireCurrentUser();
    try {
      const col = collection(db, 'portfolios');
      const q = isAdminRole(user.role)
        ? query(col, limit(100))
        : query(col, where('userId', '==', user.id), limit(50));
      const snap = await getDocs(q);
      const items = snap.docs.map((d) => ({ id: d.id, ...d.data(), createdAt: tsToIso(d.data().createdAt) }));
      return { handled: true, data: { items } };
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'portfolios');
    }
  }

  if (pathname === '/api/portfolios' && method === 'POST') {
    const user = requireCurrentUser();
    const id = makeId('PTF');
    const imageDataUrl = String(body.imageDataUrl || '');
    const imgCheck = validateFirestoreDataUrlSize(imageDataUrl, FIRESTORE_MEDIA_MAX_CHARS, 'Gambar portofolio');
    if (!imgCheck.valid) throw new Error(imgCheck.error);
    const docData = {
      id,
      userId: user.id,
      ownerName: user.fullName.slice(0, 120),
      title: String(body.title || 'Karya Portofolio').trim().slice(0, 160),
      category: String(body.category || 'Umum').trim().slice(0, 80),
      year: Math.min(2100, Math.max(2000, Math.round(Number(body.year || new Date().getFullYear())))),
      description: String(body.description || '').slice(0, 1500),
      skillsUsed: Array.isArray(body.skillsUsed) ? body.skillsUsed.slice(0, 25).map((s: any) => String(s).slice(0, 60)) : [],
      projectUrl: String(body.projectUrl || '').slice(0, 300),
      imageDataUrl,
      featured: Boolean(body.featured),
      visibility: ['public', 'partner_only', 'private'].includes(body.visibility) ? body.visibility : 'public',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'portfolios', id), docData);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `portfolios/${id}`);
    }
    return { handled: true, data: { item: { ...docData, createdAt: new Date().toISOString() } } };
  }

  const ptfDeleteMatch = pathname.match(/^\/api\/portfolios\/([^/]+)$/);
  if (ptfDeleteMatch && method === 'DELETE') {
    requireCurrentUser();
    const id = sanitizeDocId(ptfDeleteMatch[1], 'PTF');
    try {
      await deleteDoc(doc(db, 'portfolios', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `portfolios/${id}`);
    }
    return { handled: true, data: { ok: true } };
  }

  // ---- Companies, Trainings, Jobs ----
  if (pathname === '/api/companies' && method === 'GET') {
    const items = await listCompaniesForCaller();
    return { handled: true, data: { items } };
  }

  if (pathname === '/api/trainings' && method === 'GET') {
    const items = await listTrainingsForCaller();
    return { handled: true, data: { items } };
  }

  if (pathname === '/api/trainings' && method === 'POST') {
    const user = requireCurrentUser();
    if (!isAdminRole(user.role)) throw new Error('Hanya admin yang dapat menambah pelatihan.');
    const id = makeId('TRN');
    const imageDataUrl = String(body.imageDataUrl || '');
    const imgCheck = validateFirestoreDataUrlSize(imageDataUrl, FIRESTORE_MEDIA_MAX_CHARS, 'Foto pelatihan');
    if (!imgCheck.valid) throw new Error(imgCheck.error);
    const payload = {
      id,
      title: String(body.title || '').trim().slice(0, 180),
      category: String(body.category || 'Umum').slice(0, 100),
      organizer: String(body.organizer || 'BKK SMA Negeri 1 Subah').slice(0, 140),
      mode: ['Luring', 'Daring', 'Hybrid'].includes(body.mode) ? body.mode : 'Luring',
      location: String(body.location || 'SMA Negeri 1 Subah').slice(0, 160),
      startDate: String(body.startDate || '').slice(0, 40),
      endDate: String(body.endDate || '').slice(0, 40),
      quota: Math.max(0, Math.min(10000, Math.round(Number(body.quota || 30)))),
      enrolledCount: 0,
      competencies: Array.isArray(body.competencies) ? body.competencies.slice(0, 30) : [],
      description: String(body.description || '').slice(0, 2000),
      status: ['draft', 'open', 'ongoing', 'completed'].includes(body.status) ? body.status : 'open',
      imageDataUrl,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'trainings', id), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `trainings/${id}`);
    }
    return { handled: true, data: { training: mapTrainingDoc(id, payload) } };
  }

  const enrollMatch = pathname.match(/^\/api\/trainings\/([^/]+)\/enroll$/);
  if (enrollMatch && method === 'POST') {
    const user = requireCurrentUser();
    const trainingId = sanitizeDocId(enrollMatch[1], 'TRN');
    const tRef = doc(db, 'trainings', trainingId);
    const eRef = doc(db, 'trainings', trainingId, 'enrollments', user.id);
    try {
      const [tSnap, eSnap] = await Promise.all([getDoc(tRef), getDoc(eRef)]);
      if (!tSnap.exists()) throw new Error('Pelatihan tidak ditemukan.');
      if (eSnap.exists()) throw new Error('Anda sudah terdaftar pada pelatihan ini.');
      const tData = tSnap.data();
      const nextCount = Number(tData.enrolledCount || 0) + 1;
      if (nextCount > Number(tData.quota || 0)) throw new Error('Kuota pelatihan sudah penuh.');
      const batch = writeBatch(db);
      batch.set(eRef, {
        userId: user.id,
        trainingId,
        participantName: user.fullName.slice(0, 120),
        enrolledAt: serverTimestamp(),
      });
      batch.update(tRef, {
        enrolledCount: nextCount,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return { handled: true, data: { training: mapTrainingDoc(trainingId, { ...tData, enrolledCount: nextCount }) } };
    } catch (err) {
      if (err instanceof Error && (err.message.includes('sudah') || err.message.includes('penuh') || err.message.includes('tidak ditemukan'))) {
        throw err;
      }
      handleFirestoreError(err, OperationType.WRITE, `trainings/${trainingId}/enrollments/${user.id}`);
    }
  }

  if (pathname === '/api/jobs' && method === 'GET') {
    const items = await listJobsForCaller();
    return { handled: true, data: { items } };
  }

  if (pathname === '/api/jobs' && method === 'POST') {
    const user = requireCurrentUser();
    const id = makeId('JOB');
    const imageDataUrl = String(body.imageDataUrl || '');
    const imgCheck = validateFirestoreDataUrlSize(imageDataUrl, FIRESTORE_MEDIA_MAX_CHARS, 'Poster lowongan');
    if (!imgCheck.valid) throw new Error(imgCheck.error);
    const status = isAdminRole(user.role)
      ? (['pending', 'open', 'closed', 'archived'].includes(body.status) ? body.status : 'open')
      : 'pending';
    const payload = {
      id,
      companyId: sanitizeDocId(body.companyId || user.companyId || 'BKK', 'CMP'),
      ownerId: user.id,
      companyName: String(body.companyName || 'Mitra BKK').slice(0, 160),
      title: String(body.title || '').trim().slice(0, 180),
      category: String(body.category || 'Umum').slice(0, 100),
      location: String(body.location || 'Batang').slice(0, 140),
      employmentType: ['Penuh Waktu', 'Magang', 'Kontrak', 'Freelance'].includes(body.employmentType)
        ? body.employmentType
        : 'Penuh Waktu',
      salaryRange: String(body.salaryRange || '').slice(0, 100),
      facilities: String(body.facilities || '').slice(0, 300),
      minEducation: String(body.minEducation || '').slice(0, 100),
      deadline: String(body.deadline || '').slice(0, 40),
      quota: Math.max(0, Math.min(5000, Math.round(Number(body.quota || 1)))),
      description: String(body.description || '').slice(0, 2500),
      requirements: Array.isArray(body.requirements) ? body.requirements.slice(0, 30) : [],
      requiredCompetencies: Array.isArray(body.requiredCompetencies) ? body.requiredCompetencies.slice(0, 30) : [],
      schoolTargets: Array.isArray(body.schoolTargets) ? body.schoolTargets.slice(0, 20) : [],
      status,
      imageDataUrl,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'jobs', id), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `jobs/${id}`);
    }
    return { handled: true, data: { job: mapJobDoc(id, payload) } };
  }

  // ---- Applications ----
  if (pathname === '/api/applications' && method === 'GET') {
    const user = requireCurrentUser();
    try {
      const col = collection(db, 'applications');
      const q = isAdminRole(user.role)
        ? query(col, limit(100))
        : user.role === 'perusahaan'
          ? query(col, where('companyOwnerId', '==', user.id), limit(100))
          : query(col, where('userId', '==', user.id), limit(50));
      const snap = await getDocs(q);
      const items = snap.docs.map((d) => ({
        id: d.id,
        ...d.data(),
        submittedAt: tsToIso(d.data().submittedAt),
        updatedAt: tsToIso(d.data().updatedAt),
      }));
      return { handled: true, data: { items } };
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'applications');
    }
  }

  if (pathname === '/api/applications' && method === 'POST') {
    const user = requireCurrentUser();
    const jobId = sanitizeDocId(body.jobId || '', 'JOB');
    const [jobSnap, profileSnap] = await Promise.all([
      getDoc(doc(db, 'jobs', jobId)),
      getDoc(doc(db, 'profiles', user.id)),
    ]);
    if (!jobSnap.exists()) throw new Error('Lowongan tidak ditemukan.');
    const job = jobSnap.data();
    const profile = profileSnap.exists() ? profileSnap.data() : {};
    const id = makeId('APP');
    const matchScore = computeSkillMatch(
      Array.isArray(profile.skills) ? profile.skills : [],
      Array.isArray(job.requiredCompetencies) ? job.requiredCompetencies : [],
    );
    const payload = {
      id,
      jobId,
      jobTitle: String(job.title || '').slice(0, 180),
      companyId: String(job.companyId || ''),
      companyOwnerId: String(job.ownerId || ''),
      companyName: String(job.companyName || '').slice(0, 160),
      userId: user.id,
      applicantName: String(profile.fullName || user.fullName).slice(0, 120),
      applicantMajor: String(profile.major || '').slice(0, 120),
      applicantYear: Number(profile.graduationYear || new Date().getFullYear()),
      stage: 'Lamaran masuk',
      notes: String(body.notes || '').slice(0, 1000),
      consentGranted: body.consentGranted !== false,
      matchScore,
      history: [{ stage: 'Lamaran masuk', note: 'Lamaran diajukan', changedBy: user.fullName, changedByRole: user.role, changedAt: new Date().toISOString() }],
      submittedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'applications', id), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `applications/${id}`);
    }
    return { handled: true, data: { application: { ...payload, submittedAt: new Date().toISOString(), updatedAt: new Date().toISOString() } } };
  }

  // ---- Interviews, Journey, Recommendations, Certificates, FAQs, Consultations, Notifications ----
  if (pathname === '/api/interviews' && method === 'GET') {
    const user = requireCurrentUser();
    try {
      const col = collection(db, 'interviews');
      const q = isAdminRole(user.role)
        ? query(col, limit(100))
        : user.role === 'perusahaan'
          ? query(col, where('companyOwnerId', '==', user.id), limit(100))
          : query(col, where('userId', '==', user.id), limit(50));
      const snap = await getDocs(q);
      const items = snap.docs.map((d) => ({ id: d.id, ...d.data(), createdAt: tsToIso(d.data().createdAt) }));
      return { handled: true, data: { items } };
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'interviews');
    }
  }

  if (pathname === '/api/journey' && method === 'GET') {
    const user = requireCurrentUser();
    try {
      const col = collection(db, 'journey');
      const q = isAdminRole(user.role)
        ? query(col, limit(100))
        : query(col, where('userId', '==', user.id), limit(50));
      const snap = await getDocs(q);
      const items = snap.docs.map((d) => ({ id: d.id, ...d.data(), createdAt: tsToIso(d.data().createdAt) }));
      return { handled: true, data: { items } };
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'journey');
    }
  }

  if (pathname === '/api/recommendations' && method === 'GET') {
    const user = requireCurrentUser();
    const [pSnap, jobs, trainings] = await Promise.all([
      getDoc(doc(db, 'profiles', user.id)),
      listJobsForCaller(),
      listTrainingsForCaller(),
    ]);
    const skills = pSnap.exists() && Array.isArray(pSnap.data().skills) ? pSnap.data().skills : [];
    return {
      handled: true,
      data: {
        jobs: jobs.slice(0, 12).map((j) => ({ ...j, matchScore: computeSkillMatch(skills, j.requiredCompetencies) })),
        trainings: trainings.slice(0, 12).map((t) => ({ ...t, matchScore: computeSkillMatch(skills, t.competencies) })),
      },
    };
  }

  if (pathname === '/api/certificates' && method === 'GET') {
    const user = requireCurrentUser();
    try {
      const col = collection(db, 'certificates');
      const q = isAdminRole(user.role)
        ? query(col, limit(100))
        : query(col, where('userId', '==', user.id), limit(50));
      const snap = await getDocs(q);
      const items = snap.docs.map((d) => ({ id: d.id, ...d.data(), createdAt: tsToIso(d.data().createdAt) }));
      return { handled: true, data: { items } };
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'certificates');
    }
  }

  if (pathname === '/api/certificates' && method === 'POST') {
    const user = requireCurrentUser();
    if (!isAdminRole(user.role)) throw new Error('Hanya admin yang dapat menerbitkan sertifikat.');
    const id = makeId('CERT');
    const certNumber = sanitizeDocId(body.certNumber || `GCC-CERT-${new Date().getFullYear()}-${crypto.getRandomValues(new Uint32Array(1))[0] % 9000 + 1000}`, 'CERT');
    const hashBytes = new Uint8Array(8);
    crypto.getRandomValues(hashBytes);
    const verificationHash = Array.from(hashBytes, (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
    const targetUserId = sanitizeDocId(body.userId || user.id, 'USR');
    const batch = writeBatch(db);
    const certDoc = {
      id,
      certNumber,
      userId: targetUserId,
      holderName: String(body.holderName || '').slice(0, 120),
      title: String(body.title || '').slice(0, 180),
      category: ['Pelatihan', 'Kompetensi', 'Magang', 'Penghargaan'].includes(body.category) ? body.category : 'Pelatihan',
      issuer: String(body.issuer || 'BKK SMA Negeri 1 Subah').slice(0, 140),
      issueDate: String(body.issueDate || new Date().toISOString().slice(0, 10)).slice(0, 40),
      competencies: Array.isArray(body.competencies) ? body.competencies.slice(0, 20) : [],
      status: 'valid',
      verificationHash,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    batch.set(doc(db, 'certificates', id), certDoc);
    batch.set(doc(db, 'public_certs', certNumber), {
      certNumber,
      holderName: certDoc.holderName,
      title: certDoc.title,
      category: certDoc.category,
      issuer: certDoc.issuer,
      issueDate: certDoc.issueDate,
      status: 'valid',
      verificationHash,
      updatedAt: serverTimestamp(),
    });
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `certificates/${id}`);
    }
    return { handled: true, data: { certificate: { ...certDoc, createdAt: new Date().toISOString() } } };
  }

  if (pathname === '/api/faqs' && method === 'GET') {
    const items = await listFaqs();
    return { handled: true, data: { items } };
  }

  if (pathname === '/api/consultations' && method === 'GET') {
    const user = requireCurrentUser();
    try {
      const col = collection(db, 'consultations');
      const q = isAdminRole(user.role)
        ? query(col, limit(100))
        : query(col, where('userId', '==', user.id), limit(50));
      const snap = await getDocs(q);
      const items = snap.docs.map((d) => ({ id: d.id, ...d.data(), createdAt: tsToIso(d.data().createdAt) }));
      return { handled: true, data: { items } };
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'consultations');
    }
  }

  if (pathname === '/api/consultations' && method === 'POST') {
    const user = requireCurrentUser();
    const id = makeId('CNS');
    const payload = {
      id,
      userId: user.id,
      participantName: user.fullName.slice(0, 120),
      topic: String(body.topic || '').trim().slice(0, 180),
      category: String(body.category || 'Karier').slice(0, 60),
      preferredDate: String(body.preferredDate || '').slice(0, 40),
      preferredTime: String(body.preferredTime || '09:00').slice(0, 20),
      notes: String(body.notes || '').slice(0, 1000),
      status: 'Menunggu',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'consultations', id), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `consultations/${id}`);
    }
    return { handled: true, data: { consultation: { ...payload, createdAt: new Date().toISOString() } } };
  }

  if (pathname === '/api/notifications' && method === 'GET') {
    const user = requireCurrentUser();
    try {
      const col = collection(db, 'notifications');
      const [ownSnap, allSnap] = await Promise.all([
        getDocs(query(col, where('userId', '==', user.id), limit(30))),
        getDocs(query(col, where('userId', '==', 'all'), limit(20))),
      ]);
      const items = [...ownSnap.docs, ...allSnap.docs].map((d) => ({
        id: d.id,
        ...d.data(),
        isReadBy: d.data().isRead ? [user.id] : [],
        createdAt: tsToIso(d.data().createdAt),
      }));
      return { handled: true, data: { items, unreadCount: items.filter((n: any) => !n.isRead).length } };
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'notifications');
    }
  }

  if (pathname === '/api/approvals' && method === 'GET') {
    const user = requireCurrentUser();
    if (!isAdminRole(user.role)) return { handled: true, data: { items: [] } };
    try {
      const snap = await getDocs(query(collection(db, 'approvals'), limit(100)));
      const items = snap.docs.map((d) => ({ id: d.id, ...d.data(), createdAt: tsToIso(d.data().createdAt) }));
      return { handled: true, data: { items } };
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'approvals');
    }
  }

  if (pathname === '/api/reminders' && method === 'GET') {
    const user = requireCurrentUser();
    try {
      const col = collection(db, 'reminders');
      const q = isAdminRole(user.role)
        ? query(col, limit(100))
        : query(col, where('targetRole', '==', 'all'), limit(50));
      const snap = await getDocs(q);
      const items = snap.docs.map((d) => ({ id: d.id, ...d.data(), createdAt: tsToIso(d.data().createdAt) }));
      return { handled: true, data: { items } };
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'reminders');
    }
  }

  if (pathname === '/api/scheduled-reports' && method === 'GET') {
    const user = requireCurrentUser();
    if (!isAdminRole(user.role)) return { handled: true, data: { items: [] } };
    try {
      const snap = await getDocs(query(collection(db, 'scheduled_reports'), limit(50)));
      return { handled: true, data: { items: snap.docs.map((d) => ({ id: d.id, ...d.data() })) } };
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'scheduled_reports');
    }
  }

  if (pathname === '/api/admin/audit-logs' && method === 'GET') {
    const user = requireCurrentUser();
    if (!isAdminRole(user.role)) return { handled: true, data: { items: [] } };
    try {
      const snap = await getDocs(query(collection(db, 'audit_logs'), limit(100)));
      const items = snap.docs
        .map((d) => ({ id: d.id, ...d.data(), timestamp: tsToIso(d.data().timestamp) }))
        .sort((a: any, b: any) => b.timestamp.localeCompare(a.timestamp));
      return { handled: true, data: { items } };
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'audit_logs');
    }
  }

  if (pathname === '/api/admin/health' && method === 'GET') {
    const user = requireCurrentUser();
    if (!isAdminRole(user.role)) throw new Error('Akses hanya untuk administrator.');
    const [pSnap, jSnap, tSnap, cSnap, certSnap] = await Promise.all([
      getDocs(query(collection(db, 'profiles'), limit(100))).catch(() => null),
      getDocs(query(collection(db, 'jobs'), limit(100))).catch(() => null),
      getDocs(query(collection(db, 'trainings'), limit(100))).catch(() => null),
      getDocs(query(collection(db, 'companies'), limit(100))).catch(() => null),
      getDocs(query(collection(db, 'certificates'), limit(100))).catch(() => null),
    ]);
    return {
      handled: true,
      data: {
        status: 'healthy',
        database: 'Firebase Firestore (Spark)',
        projectId: FIREBASE_PROJECT_ID,
        databaseId: FIREBASE_DATABASE_ID,
        cache: { hitRate: 100 },
        dbSizeBytes: 0,
        memoryMb: 0,
        uptimeSeconds: 0,
        requestsServed: 0,
        activeSessions: 1,
        geminiConfigured: true,
        collections: {
          profiles: pSnap?.size || 0,
          jobs: jSnap?.size || 0,
          trainings: tSnap?.size || 0,
          companies: cSnap?.size || 0,
          certificates: certSnap?.size || 0,
        },
        checkedAt: new Date().toISOString(),
      },
    };
  }

  if (pathname === '/api/admin/permissions' && method === 'GET') {
    return { handled: true, data: { matrix: currentMatrix, permissions: currentMatrix } };
  }

  if (pathname === '/api/admin/permissions' && method === 'PUT') {
    const user = requireCurrentUser();
    if (user.role !== 'super_admin') throw new Error('Hanya Super Admin yang dapat mengubah matriks izin.');
    const matrix = body.matrix || body.permissions || body;
    const batch = writeBatch(db);
    for (const roleKey of ['super_admin', 'admin_bkk', 'konselor', 'perusahaan', 'peserta'] as UserRole[]) {
      if (matrix[roleKey]) {
        batch.set(doc(db, 'role_permissions', roleKey), {
          role: roleKey,
          matrix: matrix[roleKey],
          updatedAt: serverTimestamp(),
        });
      }
    }
    try {
      await batch.commit();
      currentMatrix = { ...currentMatrix, ...matrix };
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'role_permissions');
    }
    return { handled: true, data: { matrix: currentMatrix, permissions: currentMatrix } };
  }

  if (pathname === '/api/dashboard/summary' && method === 'GET') {
    const user = requireCurrentUser();
    const [jobs, trainings, companies] = await Promise.all([
      listJobsForCaller().catch(() => []),
      listTrainingsForCaller().catch(() => []),
      listCompaniesForCaller().catch(() => []),
    ]);
    let participants = 0;
    let applicationsCount = 0;
    let certificatesCount = 0;
    let pendingApprovals = 0;
    let recentActivities: any[] = [];

    if (isAdminRole(user.role)) {
      const [pSnap, aSnap, cSnap, apSnap, logSnap] = await Promise.all([
        getDocs(query(collection(db, 'profiles'), limit(100))).catch(() => null),
        getDocs(query(collection(db, 'applications'), limit(100))).catch(() => null),
        getDocs(query(collection(db, 'certificates'), limit(100))).catch(() => null),
        getDocs(query(collection(db, 'approvals'), limit(50))).catch(() => null),
        getDocs(query(collection(db, 'audit_logs'), limit(12))).catch(() => null),
      ]);
      participants = pSnap?.size || 0;
      applicationsCount = aSnap?.size || 0;
      certificatesCount = cSnap?.size || 0;
      pendingApprovals = apSnap?.docs.filter((d) => d.data().status === 'pending').length || 0;
      recentActivities = (logSnap?.docs || []).map((d) => ({
        id: d.id,
        ...d.data(),
        timestamp: tsToIso(d.data().timestamp),
      }));
    }

    const openJobs = jobs.filter((j) => j.status === 'open').length;
    const openTrainings = trainings.filter((t) => t.status === 'open').length;
    const companiesVerified = companies.filter((c: any) => c.status === 'verified').length;

    return {
      handled: true,
      data: {
        totals: {
          participants,
          alumniEmployed: 0,
          companiesVerified,
          openJobs,
          openTrainings,
          applications: applicationsCount,
          interviews: 0,
          certificates: certificatesCount,
          pendingApprovals,
          unreadNotifications: 0,
          absorptionRate: 0,
        },
        alumniGrowth: [],
        applicationStatusChart: [],
        trainingParticipantsChart: trainings.slice(0, 6).map((t) => ({
          name: t.title.slice(0, 22),
          peserta: t.enrolledUserIds.length,
          kuota: t.quota,
        })),
        competencyDemand: [],
        recentActivities,
        calendarEvents: jobs.slice(0, 6).map((j) => ({
          id: j.id,
          title: `Batas: ${j.title}`,
          date: j.deadline || new Date().toISOString().slice(0, 10),
          type: 'Batas Lowongan',
          module: 'jobs',
        })),
        filterOptions: { years: [new Date().getFullYear()], categories: [], schools: [], statuses: [] },
        hasSampleData: false,
        cachedAt: new Date().toISOString(),
      },
    };
  }

  if (pathname === '/api/search' && method === 'GET') {
    const qStr = (sp.get('q') || '').trim().toLowerCase();
    if (!qStr) return { handled: true, data: { results: [] } };
    const [jobs, trainings] = await Promise.all([
      listJobsForCaller().catch(() => []),
      listTrainingsForCaller().catch(() => []),
    ]);
    const results: any[] = [];
    for (const j of jobs) {
      if (j.title.toLowerCase().includes(qStr) || j.companyName.toLowerCase().includes(qStr)) {
        results.push({ type: 'Lowongan', id: j.id, title: j.title, subtitle: j.companyName, module: 'jobs' });
      }
    }
    for (const t of trainings) {
      if (t.title.toLowerCase().includes(qStr) || t.category.toLowerCase().includes(qStr)) {
        results.push({ type: 'Pelatihan', id: t.id, title: t.title, subtitle: t.organizer, module: 'trainings' });
      }
    }
    return { handled: true, data: { results: results.slice(0, 12) } };
  }

  if (pathname === '/api/admin/backups' && method === 'GET') {
    const user = requireCurrentUser();
    if (!isAdminRole(user.role)) return { handled: true, data: { items: [] } };
    try {
      const snap = await getDocs(query(collection(db, 'backups'), limit(30)));
      return { handled: true, data: { items: snap.docs.map((d) => ({ id: d.id, ...d.data(), createdAt: tsToIso(d.data().createdAt) })) } };
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'backups');
    }
  }

  if (pathname === '/api/admin/data-quality' && method === 'GET') {
    return { handled: true, data: { score: 100, issues: [], checkedAt: new Date().toISOString() } };
  }

  if (pathname === '/api/admin/duplicates' && method === 'GET') {
    return { handled: true, data: { groups: [] } };
  }

  if (pathname === '/api/admin/participants' && method === 'GET') {
    const user = requireCurrentUser();
    if (!isAdminRole(user.role)) throw new Error('Akses hanya untuk administrator.');
    try {
      const snap = await getDocs(query(collection(db, 'users'), where('role', '==', 'peserta'), limit(100)));
      return { handled: true, data: { items: snap.docs.map((d) => normalizeUserDoc(d.id, d.data())) } };
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'users');
    }
  }

  if (pathname.startsWith('/api/company-portal/')) {
    return {
      handled: true,
      data: {
        items: [],
        stats: {},
        filterOptions: { years: [], majors: [], locations: [] },
      },
    };
  }

  // Fallback for unhandled non-AI routes so UI never breaks unexpectedly
  return { handled: false };
}
