export type { SiteSettings } from '../utils/siteSettings';

export type UserRole = 'super_admin' | 'admin_bkk' | 'konselor' | 'perusahaan' | 'peserta';

export type ModuleKey =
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

export type PermissionAction = 'view' | 'create' | 'edit' | 'delete' | 'approve' | 'export';

export type RolePermissionMatrix = Record<UserRole, Partial<Record<ModuleKey, PermissionAction[]>>>;

export type HrRole = 'hrd_manager' | 'hrd_recruitment' | 'hrd_admin';

export interface SafeUser {
  id: string;
  email: string;
  username?: string;
  fullName: string;
  role: UserRole;
  hrRole?: HrRole;
  phone?: string;
  companyId?: string;
  status: 'active' | 'pending' | 'suspended';
  createdAt: string;
  lastLoginAt?: string;
  isSampleData?: boolean;
}

export interface CareerProfile {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  phone: string;
  nisn?: string;
  graduationYear: number;
  schoolOrigin: string;
  major: string;
  employmentStatus: 'Mencari Kerja' | 'Bekerja' | 'Wirausaha' | 'Kuliah' | 'Pelatihan';
  currentCompany?: string;
  currentPosition?: string;
  location: string;
  headline: string;
  summary: string;
  skills: string[];
  preferredCategories: string[];
  education: Array<{ school: string; degree: string; year: string; note?: string }>;
  experience: Array<{ title: string; company: string; period: string; description: string }>;
  languages: string[];
  photoDataUrl?: string;
  documents?: ParticipantDocuments;
  docsMeta?: ParticipantDocsMeta;
  requiredDocsComplete?: boolean;
  consentShareWithCompany: boolean;
  consentUpdatedAt?: string;
  completionScore: number;
  updatedAt: string;
  isSampleData?: boolean;
}

export interface ParticipantDocsMeta {
  hasIjazah: boolean;
  hasKtp: boolean;
  hasFotoMerah: boolean;
  hasBpjsKesehatan: boolean;
  hasBpjsKetenagakerjaan: boolean;
  hasNpwp: boolean;
  requiredCount: number;
  optionalCount: number;
  certCount: number;
  certSummary: string;
}

export interface UploadedDocFile {
  fileName: string;
  mimeType: string;
  dataUrl: string;
  uploadedAt: string;
}

export interface ParticipantTrainingCert {
  id: string;
  name: string;
  jp: string;
  fileName: string;
  mimeType: string;
  dataUrl: string;
  uploadedAt: string;
}

export interface ParticipantDocuments {
  ijazah?: UploadedDocFile | null;
  ktp?: UploadedDocFile | null;
  fotoMerah?: UploadedDocFile | null;
  bpjsKesehatan?: UploadedDocFile | null;
  bpjsKetenagakerjaan?: UploadedDocFile | null;
  npwp?: UploadedDocFile | null;
  trainingCertificates: ParticipantTrainingCert[];
}

export interface PortfolioItem {
  id: string;
  userId: string;
  ownerName: string;
  title: string;
  category: string;
  year: number;
  description: string;
  skillsUsed: string[];
  projectUrl?: string;
  imageDataUrl?: string;
  featured: boolean;
  visibility: 'public' | 'partner_only' | 'private';
  createdAt: string;
  isSampleData?: boolean;
}

export interface CompanyContact {
  id: string;
  companyId: string;
  name: string;
  position: string;
  email: string;
  phone: string;
  isPrimary: boolean;
  createdAt: string;
}

export interface CompanyLegalityDoc {
  id: string;
  docType: 'NIB / SIUP' | 'NPWP Perusahaan' | 'Akta Pendirian' | 'Surat Domisili' | 'MoU' | 'Lainnya';
  label: string;
  fileName: string;
  mimeType: string;
  dataUrl: string;
  uploadedAt: string;
}

export interface CompanyPartner {
  id: string;
  userId?: string;
  name: string;
  industry: string;
  city: string;
  address?: string;
  website?: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  picPosition?: string;
  description: string;
  status: 'pending' | 'verified' | 'suspended';
  partnershipStatus?: 'Aktif' | 'Dalam Pengajuan' | 'Perpanjangan' | 'Berakhir' | 'Nonaktif';
  partnershipYear: number;
  requiredCompetencies: string[];
  logoDataUrl?: string;
  bannerDataUrl?: string;
  legalityDocs?: CompanyLegalityDoc[];
  createdAt: string;
  updatedAt?: string;
  isSampleData?: boolean;
}

export interface TrainingProgram {
  id: string;
  title: string;
  category: string;
  organizer: string;
  mode: 'Luring' | 'Daring' | 'Hybrid';
  location: string;
  startDate: string;
  endDate: string;
  quota: number;
  enrolledUserIds: string[];
  competencies: string[];
  description: string;
  status: 'draft' | 'open' | 'ongoing' | 'completed';
  imageDataUrl?: string;
  createdAt: string;
  isSampleData?: boolean;
}

export interface JobVacancy {
  id: string;
  companyId: string;
  companyName: string;
  title: string;
  category: string;
  location: string;
  employmentType: 'Penuh Waktu' | 'Magang' | 'Kontrak' | 'Freelance';
  salaryRange?: string;
  facilities?: string;
  minEducation?: string;
  deadline: string;
  quota: number;
  description: string;
  requirements: string[];
  requiredCompetencies: string[];
  schoolTargets: string[];
  status: 'pending' | 'open' | 'closed' | 'archived';
  imageDataUrl?: string;
  createdAt: string;
  updatedAt?: string;
  isSampleData?: boolean;
}

export type ApplicationStage =
  | 'Lamaran masuk'
  | 'Seleksi administrasi'
  | 'Lolos administrasi'
  | 'Tes kompetensi'
  | 'Wawancara'
  | 'Diterima'
  | 'Tidak diterima'
  | 'Menunggu konfirmasi mulai bekerja'
  // Legacy compatibility labels
  | 'Diajukan'
  | 'Seleksi Administrasi'
  | 'Tes Kompetensi'
  | 'Tidak Lolos';

export interface ApplicationHistoryEntry {
  stage: string;
  note?: string;
  changedBy: string;
  changedByRole: string;
  changedAt: string;
}

export interface JobApplication {
  id: string;
  jobId: string;
  jobTitle: string;
  companyId: string;
  companyName: string;
  userId: string;
  applicantName: string;
  applicantMajor: string;
  applicantYear: number;
  stage: ApplicationStage;
  notes?: string;
  consentGranted: boolean;
  matchScore: number;
  history?: ApplicationHistoryEntry[];
  submittedAt: string;
  updatedAt: string;
  // Populated conditionally only if caller is authorized & consentGranted
  contactEmail?: string;
  contactPhone?: string;
  skills?: string[];
  schoolOrigin?: string;
  location?: string;
  docsMeta?: ParticipantDocsMeta;
  requiredDocsComplete?: boolean;
  isSampleData?: boolean;
}

export interface InterviewInvitation {
  id: string;
  applicationId: string;
  jobId: string;
  jobTitle: string;
  companyId: string;
  companyName: string;
  userId: string;
  candidateName: string;
  scheduleType?: 'Tes Kompetensi' | 'Wawancara';
  scheduledDate: string;
  scheduledTime: string;
  mode: 'Tatap Muka' | 'Daring (Video)' | 'Telepon';
  locationOrLink: string;
  instructions: string;
  rsvpStatus: 'Menunggu' | 'Diterima' | 'Reschedule' | 'Ditolak';
  candidateNote?: string;
  resultNote?: string;
  googleCalendarSynced?: boolean;
  updatedAt?: string;
  createdAt: string;
  isSampleData?: boolean;
}

export interface CareerJourneyEvent {
  id: string;
  userId: string;
  date: string;
  type: 'Pendaftaran' | 'Profil' | 'Pelatihan' | 'Lamaran' | 'Wawancara' | 'Sertifikat' | 'Penempatan' | 'Konsultasi' | 'Portofolio';
  title: string;
  description: string;
  relatedId?: string;
  createdAt: string;
  isSampleData?: boolean;
}

export interface DigitalCertificate {
  id: string;
  certNumber: string;
  userId: string;
  holderName: string;
  title: string;
  category: 'Pelatihan' | 'Kompetensi' | 'Magang' | 'Penghargaan';
  issuer: string;
  issueDate: string;
  competencies: string[];
  status: 'valid' | 'revoked';
  verificationHash: string;
  createdAt: string;
  isSampleData?: boolean;
}

export interface ApprovalRequest {
  id: string;
  entityType: 'company' | 'job' | 'certificate' | 'user' | 'consultation' | 'program' | 'partnership';
  entityId: string;
  title: string;
  requestedByName: string;
  summary: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewerNote?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
  isSampleData?: boolean;
}

export interface ReminderItem {
  id: string;
  title: string;
  category: 'Pelatihan' | 'Lowongan' | 'Wawancara' | 'Tracer Study' | 'Laporan' | 'Sistem';
  dueDate: string;
  targetRole: 'all' | UserRole;
  priority: 'Tinggi' | 'Sedang' | 'Rendah';
  status: 'active' | 'sent' | 'done';
  message: string;
  createdAt: string;
  isSampleData?: boolean;
}

export interface ScheduledReport {
  id: string;
  name: string;
  reportType: 'Keterserapan Alumni' | 'Statistik Pelatihan' | 'Status Rekrutmen' | 'Kualitas Data' | 'Evaluasi BKK';
  cadence: 'Mingguan' | 'Bulanan' | 'Triwulanan';
  recipientEmail: string;
  format: 'CSV' | 'JSON';
  lastRunAt?: string;
  nextRunDate: string;
  active: boolean;
  createdAt: string;
}

export interface ConsultationSession {
  id: string;
  userId: string;
  participantName: string;
  topic: string;
  category: 'Karier' | 'CV & Portofolio' | 'Wawancara' | 'Studi Lanjut' | 'Wirausaha';
  preferredDate: string;
  preferredTime: string;
  notes: string;
  counselorNote?: string;
  status: 'Menunggu' | 'Dijadwalkan' | 'Selesai' | 'Dibatalkan';
  createdAt: string;
  isSampleData?: boolean;
}

export interface FaqItem {
  id: string;
  category: 'Akun & Keamanan' | 'CV & Portofolio' | 'Lamaran & Rekrutmen' | 'Sertifikat QR' | 'Perusahaan Mitra' | 'PWA & Mobile';
  question: string;
  answer: string;
  order: number;
}

export interface NotificationItem {
  id: string;
  userId: string; // 'all' or specific userId or 'role:admin_bkk'
  title: string;
  message: string;
  category: 'pendaftaran' | 'pelatihan' | 'seleksi' | 'lowongan' | 'jadwal' | 'pengumuman' | 'sertifikat' | 'penempatan' | 'sistem';
  isReadBy: string[];
  linkModule?: ModuleKey;
  createdAt: string;
}

export interface AuditLogItem {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  detail: string;
  timestamp: string;
}

export interface BackupRecord {
  id: string;
  label: string;
  createdBy: string;
  createdAt: string;
  recordCount: number;
  sizeBytes: number;
}

export interface CalendarEvent {
  id: string;
  title: string;
  date: string;
  type: 'Pelatihan' | 'Wawancara' | 'Batas Lowongan' | 'Pengingat';
  module: ModuleKey;
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  cached?: boolean;
}

export interface DashboardSummary {
  totals: {
    participants: number;
    alumniEmployed: number;
    companiesVerified: number;
    openJobs: number;
    openTrainings: number;
    applications: number;
    interviews: number;
    certificates: number;
    pendingApprovals: number;
    unreadNotifications: number;
    absorptionRate: number;
  };
  alumniGrowth: Array<{ year: string; total: number; bekerja: number; kuliah: number; wirausaha: number; mencari: number }>;
  applicationStatusChart: Array<{ stage: string; count: number }>;
  trainingParticipantsChart: Array<{ name: string; peserta: number; kuota: number }>;
  competencyDemand: Array<{ skill: string; demand: number; supply: number; gap: number }>;
  recentActivities: AuditLogItem[];
  calendarEvents: CalendarEvent[];
  filterOptions: {
    years: number[];
    categories: string[];
    schools: string[];
    statuses: string[];
  };
  hasSampleData: boolean;
  cachedAt: string;
}

export interface PartnershipRecord {
  id: string;
  companyId: string;
  companyName: string;
  type: 'MoU' | 'Rekrutmen Khusus' | 'Magang & PKL' | 'Pelatihan Industri' | 'Kunjungan Industri' | 'Lainnya';
  title: string;
  mouNumber: string;
  startDate: string;
  endDate: string;
  status: 'Diajukan' | 'Aktif' | 'Perpanjangan' | 'Berakhir' | 'Ditolak';
  evaluationScore?: number;
  evaluationNote?: string;
  activities: Array<{ id: string; date: string; title: string; note: string }>;
  documentFile?: UploadedDocFile | null;
  createdAt: string;
  updatedAt: string;
}

export interface PlacementRecord {
  id: string;
  companyId: string;
  companyName: string;
  userId?: string;
  applicationId?: string;
  jobId?: string;
  candidateName: string;
  position: string;
  startDate: string;
  location: string;
  employmentType: 'Penuh Waktu' | 'Magang' | 'Kontrak' | 'Freelance';
  placementStatus: 'Menunggu Konfirmasi' | 'Terkonfirmasi' | 'Selesai' | 'Mengundurkan Diri';
  activeWorking: boolean;
  proofFile?: UploadedDocFile | null;
  confirmedAt?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CompanyCompetencyProgram {
  id: string;
  companyId: string;
  companyName: string;
  type:
    | 'Pelatihan Khusus'
    | 'Program Magang'
    | 'Kunjungan Industri'
    | 'Praktik Kerja'
    | 'Rekrutmen Khusus'
    | 'Pengembangan Kompetensi';
  title: string;
  targetAudience: string;
  startDate: string;
  endDate: string;
  quota: number;
  description: string;
  status: 'pending' | 'approved' | 'rejected' | 'completed';
  linkedTrainingId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TalentPoolCandidate {
  id: string;
  userId: string;
  fullName: string;
  schoolOrigin: string;
  major: string;
  graduationYear: number;
  employmentStatus: string;
  location: string;
  headline: string;
  summary: string;
  skills: string[];
  preferredCategories: string[];
  education: Array<{ school: string; degree: string; year: string; note?: string }>;
  experience: Array<{ title: string; company: string; period: string; description: string }>;
  certificatesCount: number;
  certificateTitles: string[];
  portfolioCount: number;
  consentShareWithCompany: boolean;
  contactEmail?: string;
  contactPhone?: string;
  matchScore: number;
  bestJobTitle?: string;
  isFavorite: boolean;
  favoriteNote?: string;
  completionScore: number;
}

export interface CompanyMessage {
  id: string;
  companyId: string;
  senderId: string;
  senderName: string;
  senderRole: string;
  recipientScope: 'bkk' | 'company';
  subject: string;
  body: string;
  createdAt: string;
}

export interface CompanyPortalOverview {
  company: CompanyPartner;
  stats: {
    totalJobs: number;
    activeJobs: number;
    pendingJobs: number;
    archivedJobs: number;
    totalApplicants: number;
    newApplicants: number;
    inSelection: number;
    interviewsScheduled: number;
    acceptedCandidates: number;
    confirmedPlacements: number;
  };
  stageBreakdown: Array<{ stage: string; count: number }>;
  monthlyTrend: Array<{ month: string; pelamar: number; wawancara: number; diterima: number; penempatan: number }>;
  competencyDemand: Array<{ skill: string; demand: number; supply: number; gap: number }>;
  recentActivities: AuditLogItem[];
  notifications: NotificationItem[];
  reminders: Array<{ id: string; title: string; date: string; category: string; detail: string }>;
}
