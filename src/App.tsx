/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { lazy, Suspense, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { ModuleKey, ParticipantDocuments, PermissionAction, SafeUser, SiteSettings } from './types/gcc';
import { auth, logOutFirebase } from './lib/firebase';
import { clearCachedFirestoreUser, syncFirebaseUserSession } from './services/firestoreAdapter';
import { apiRequest, setAuthToken } from './services/api';
import { DEFAULT_SITE_SETTINGS, resolveSiteSettings } from './utils/siteSettings';
import { AppShell } from './components/AppShell';
import { FirebaseErrorBoundary } from './components/FirebaseErrorBoundary';
import { PublicPortal } from './components/PublicPortal';
import { ParticipantOnboardingGate } from './components/ParticipantOnboardingGate';
import { OfflineIndicator } from './components/PWAInstallButton';
import { ModuleSkeleton, ToastProvider, useToast } from './components/ui';

// Lazy-loaded modules for optimal initial load performance
const DashboardModule = lazy(() =>
  import('./modules/DashboardModule').then((m) => ({ default: m.DashboardModule })),
);
const CareerProfileModule = lazy(() =>
  import('./modules/CareerAndPortfolioModules').then((m) => ({ default: m.CareerProfileModule })),
);
const CvBuilderModule = lazy(() =>
  import('./modules/CareerAndPortfolioModules').then((m) => ({ default: m.CvBuilderModule })),
);
const PortfolioModule = lazy(() =>
  import('./modules/CareerAndPortfolioModules').then((m) => ({ default: m.PortfolioModule })),
);
const TrainingsModule = lazy(() =>
  import('./modules/CoreEcosystemModules').then((m) => ({ default: m.TrainingsModule })),
);
const JobsModule = lazy(() =>
  import('./modules/CoreEcosystemModules').then((m) => ({ default: m.JobsModule })),
);
const RecommendationsModule = lazy(() =>
  import('./modules/CoreEcosystemModules').then((m) => ({ default: m.RecommendationsModule })),
);
const CompanyPortalModule = lazy(() =>
  import('./modules/company-portal/CompanyPortalModule').then((m) => ({ default: m.CompanyPortalModule })),
);
const RecruitmentModule = lazy(() =>
  import('./modules/CoreEcosystemModules').then((m) => ({ default: m.RecruitmentModule })),
);
const InterviewsModule = lazy(() =>
  import('./modules/CoreEcosystemModules').then((m) => ({ default: m.InterviewsModule })),
);
const CareerJourneyModule = lazy(() =>
  import('./modules/CoreEcosystemModules').then((m) => ({ default: m.CareerJourneyModule })),
);
const CertificatesModule = lazy(() =>
  import('./modules/CertificatesAndVerifyModules').then((m) => ({ default: m.CertificatesModule })),
);
const PublicVerifyModule = lazy(() =>
  import('./modules/CertificatesAndVerifyModules').then((m) => ({ default: m.PublicVerifyModule })),
);
const HelpFaqModule = lazy(() =>
  import('./modules/CoachingAndAnalyticsModules').then((m) => ({ default: m.HelpFaqModule })),
);
const CareerConsultationModule = lazy(() =>
  import('./modules/CoachingAndAnalyticsModules').then((m) => ({ default: m.CareerConsultationModule })),
);
const InterviewSimModule = lazy(() =>
  import('./modules/CoachingAndAnalyticsModules').then((m) => ({ default: m.InterviewSimModule })),
);
const CompetencyAnalysisModule = lazy(() =>
  import('./modules/CoachingAndAnalyticsModules').then((m) => ({ default: m.CompetencyAnalysisModule })),
);
const BkkEvaluationModule = lazy(() =>
  import('./modules/CoachingAndAnalyticsModules').then((m) => ({ default: m.BkkEvaluationModule })),
);
const ApprovalCenterModule = lazy(() =>
  import('./modules/AdminGovernanceModules').then((m) => ({ default: m.ApprovalCenterModule })),
);
const DataQualityModule = lazy(() =>
  import('./modules/AdminGovernanceModules').then((m) => ({ default: m.DataQualityModule })),
);
const DuplicateDetectionModule = lazy(() =>
  import('./modules/AdminGovernanceModules').then((m) => ({ default: m.DuplicateDetectionModule })),
);
const BulkDataModule = lazy(() =>
  import('./modules/AdminGovernanceModules').then((m) => ({ default: m.BulkDataModule })),
);
const ReminderCenterModule = lazy(() =>
  import('./modules/AdminGovernanceModules').then((m) => ({ default: m.ReminderCenterModule })),
);
const ScheduledReportsModule = lazy(() =>
  import('./modules/AdminGovernanceModules').then((m) => ({ default: m.ScheduledReportsModule })),
);
const SystemHealthModule = lazy(() =>
  import('./modules/AdminGovernanceModules').then((m) => ({ default: m.SystemHealthModule })),
);
const BackupRestoreModule = lazy(() =>
  import('./modules/AdminGovernanceModules').then((m) => ({ default: m.BackupRestoreModule })),
);
const RolePermissionsModule = lazy(() =>
  import('./modules/AdminGovernanceModules').then((m) => ({ default: m.RolePermissionsModule })),
);
const AuditLogsModule = lazy(() =>
  import('./modules/AdminGovernanceModules').then((m) => ({ default: m.AuditLogsModule })),
);
const GasDocsModule = lazy(() =>
  import('./modules/AdminGovernanceModules').then((m) => ({ default: m.GasDocsModule })),
);

function AppContent() {
  const { pushToast } = useToast();
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<SafeUser | null>(null);
  const [permissions, setPermissions] = useState<Partial<Record<ModuleKey, PermissionAction[]>>>({});
  const [history, setHistory] = useState<ModuleKey[]>(['dashboard']);
  const [initialVerifyCode, setInitialVerifyCode] = useState('');
  const [docsCheckLoading, setDocsCheckLoading] = useState(false);
  const [docsComplete, setDocsComplete] = useState(true);
  const [initialDocs, setInitialDocs] = useState<ParticipantDocuments | undefined>(undefined);
  const [siteSettings, setSiteSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const certCode = params.get('verify');
    if (certCode) {
      setInitialVerifyCode(certCode);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!active) return;
      if (!fbUser) {
        clearCachedFirestoreUser();
        setUser(null);
        setPermissions({});
        setAuthReady(true);
        return;
      }
      try {
        const session = await syncFirebaseUserSession(fbUser);
        if (!active) return;
        setUser(session.user);
        setPermissions(session.permissions || {});
        void checkParticipantDocs(session.user);
      } catch (err) {
        console.error('Gagal menyinkronkan akun Google dengan Firestore:', err);
        if (active) {
          pushToast('Gagal memuat profil akun dari Firestore Spark.', 'error');
        }
      } finally {
        if (active) setAuthReady(true);
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const res = await apiRequest<{ settings: SiteSettings }>('/api/public/site-settings');
        if (active && res?.settings) {
          setSiteSettings(resolveSiteSettings(res.settings));
        }
      } catch {
        // Keep defaults gracefully
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    document.title = `${siteSettings.brandName} — BKK SMA Negeri 1 Subah`;
  }, [siteSettings.brandName]);

  const activeModule = history[history.length - 1] || 'dashboard';

  const navigate = (mod: ModuleKey) => {
    setHistory((prev) => (prev[prev.length - 1] === mod ? prev : [...prev.slice(-15), mod]));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const goBack = () => {
    setHistory((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
  };

  const checkParticipantDocs = async (u: SafeUser) => {
    if (u.role !== 'peserta') {
      setDocsComplete(true);
      setInitialDocs(undefined);
      setDocsCheckLoading(false);
      return;
    }
    setDocsCheckLoading(true);
    try {
      const res = await apiRequest<{ documents: ParticipantDocuments; requiredDocsComplete: boolean }>(
        '/api/profiles/me/documents',
      );
      setInitialDocs(res.documents);
      setDocsComplete(Boolean(res.requiredDocsComplete));
    } catch {
      setInitialDocs(undefined);
      setDocsComplete(false);
    } finally {
      setDocsCheckLoading(false);
    }
  };

  const handleAuthenticated = (nextUser: SafeUser, nextPerms: Partial<Record<ModuleKey, PermissionAction[]>>) => {
    setUser(nextUser);
    setPermissions(nextPerms || {});
    setHistory(['dashboard']);
    pushToast(`Selamat datang, ${nextUser.fullName}.`);
    void checkParticipantDocs(nextUser);
  };

  const handleLogout = async () => {
    try {
      await logOutFirebase();
    } catch {
      // ignore signOut errors
    }
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // clear locally regardless
    }
    clearCachedFirestoreUser();
    setAuthToken(null);
    setUser(null);
    setPermissions({});
    setHistory(['dashboard']);
    setDocsCheckLoading(false);
    setDocsComplete(true);
    setInitialDocs(undefined);
    pushToast('Anda telah keluar dari portal.', 'info');
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F4F6F9]">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-10">
          <ModuleSkeleton />
        </div>
        <OfflineIndicator />
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <PublicPortal
          initialVerifyCode={initialVerifyCode}
          siteSettings={siteSettings}
          onSiteSettingsChange={(next) => setSiteSettings(resolveSiteSettings(next))}
          onAuthenticated={handleAuthenticated}
        />
        <OfflineIndicator />
      </>
    );
  }

  if (user.role === 'peserta' && docsCheckLoading) {
    return (
      <div className="min-h-screen bg-[#F4F6F9]">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-10">
          <ModuleSkeleton />
        </div>
        <OfflineIndicator />
      </div>
    );
  }

  if (user.role === 'peserta' && !docsComplete) {
    return (
      <>
        <ParticipantOnboardingGate
          user={user}
          siteSettings={siteSettings}
          initialDocuments={initialDocs}
          onComplete={(savedDocs) => {
            setInitialDocs(savedDocs);
            setDocsComplete(true);
          }}
          onLogout={() => void handleLogout()}
        />
        <OfflineIndicator />
      </>
    );
  }

  const renderActiveModule = () => {
    switch (activeModule) {
      case 'dashboard':
        return (
          <DashboardModule
            user={user}
            siteSettings={siteSettings}
            onSiteSettingsChange={(next) => setSiteSettings(resolveSiteSettings(next))}
            onNavigate={navigate}
          />
        );
      case 'career_profile':
        return <CareerProfileModule user={user} />;
      case 'cv_builder':
        return <CvBuilderModule />;
      case 'portfolio':
        return <PortfolioModule user={user} />;
      case 'recommendations':
        return <RecommendationsModule />;
      case 'trainings':
        return <TrainingsModule user={user} />;
      case 'jobs':
        return <JobsModule user={user} />;
      case 'company_portal':
        return <CompanyPortalModule user={user} />;
      case 'recruitment':
        return <RecruitmentModule user={user} />;
      case 'interviews':
        return <InterviewsModule user={user} />;
      case 'career_journey':
        return <CareerJourneyModule />;
      case 'certificates':
        return <CertificatesModule user={user} />;
      case 'verify_public':
        return <PublicVerifyModule />;
      case 'approval_center':
        return <ApprovalCenterModule />;
      case 'data_quality':
        return <DataQualityModule />;
      case 'duplicate_detection':
        return <DuplicateDetectionModule />;
      case 'bulk_data':
        return <BulkDataModule />;
      case 'reminders':
        return <ReminderCenterModule />;
      case 'scheduled_reports':
        return <ScheduledReportsModule />;
      case 'system_health':
        return <SystemHealthModule />;
      case 'backup_restore':
        return <BackupRestoreModule />;
      case 'role_permissions':
        return <RolePermissionsModule />;
      case 'audit_logs':
        return <AuditLogsModule />;
      case 'gas_docs':
        return <GasDocsModule />;
      case 'help_faq':
        return <HelpFaqModule user={user} />;
      case 'consultations':
        return <CareerConsultationModule user={user} />;
      case 'interview_sim':
        return <InterviewSimModule />;
      case 'competency_analysis':
        return <CompetencyAnalysisModule />;
      case 'bkk_evaluation':
        return <BkkEvaluationModule />;
      default:
        return (
          <DashboardModule
            user={user}
            siteSettings={siteSettings}
            onSiteSettingsChange={(next) => setSiteSettings(resolveSiteSettings(next))}
            onNavigate={navigate}
          />
        );
    }
  };

  return (
    <>
      <AppShell
        user={user}
        permissions={permissions}
        siteSettings={siteSettings}
        activeModule={activeModule}
        canGoBack={history.length > 1}
        onNavigate={navigate}
        onBack={goBack}
        onLogout={() => void handleLogout()}
      >
        <Suspense fallback={<ModuleSkeleton />}>{renderActiveModule()}</Suspense>
      </AppShell>
      <OfflineIndicator />
    </>
  );
}

export default function App() {
  return (
    <FirebaseErrorBoundary>
      <ToastProvider>
        <AppContent />
      </ToastProvider>
    </FirebaseErrorBoundary>
  );
}
