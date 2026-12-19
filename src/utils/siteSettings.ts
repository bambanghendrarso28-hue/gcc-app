export const DEFAULT_LOGO_URL = '/src/assets/images/gcc_emblem_gold_1797645496007.jpg';

export interface SiteSettings {
  brandName: string;
  brandShortName: string;
  logoDataUrl: string; // Empty string means use DEFAULT_LOGO_URL
  heroEyebrow: string;
  heroTitle: string;
  heroDescription: string;
  heroImageCaptionTitle: string;
  heroImageCaption: string;
  dashboardTitle: string;
  dashboardDescription: string;
  participantDashboardDescription: string;
  footerTagline: string;
  updatedAt?: string;
  updatedBy?: string;
}

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  brandName: 'Ganesha Career Center',
  brandShortName: 'Ganesha Career',
  logoDataUrl: '',
  heroEyebrow: 'BKK SMA Negeri 1 Subah · Kab. Batang',
  heroTitle: 'Ekosistem Layanan Karier Terpadu untuk Alumni dan Mitra Industri',
  heroDescription:
    'Kelola profil karier, susun CV PDF otomatis, bangun portofolio digital, ikuti pelatihan kompetensi, hingga verifikasi sertifikat QR dalam satu portal yang aman dan ringan di perangkat mobile maupun komputer.',
  heroImageCaptionTitle: 'Portal Karier Resmi',
  heroImageCaption: 'Menghubungkan kompetensi lulusan langsung dengan kebutuhan industri Jawa Tengah.',
  dashboardTitle: 'Dashboard Utama Ganesha Career Center',
  dashboardDescription:
    'Ringkasan data aktual, perkembangan alumni, rekrutmen, dan aktivitas administrator BKK SMA Negeri 1 Subah.',
  participantDashboardDescription:
    'Pantau kelengkapan profil, status seleksi lamaran, pelatihan, dan sertifikat Anda.',
  footerTagline: 'Ganesha Career Center · BKK SMA Negeri 1 Subah',
};

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_LOGO_DATA_URL_LENGTH = 2_500_000;
const ALLOWED_LOGO_REGEX = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i;

function cleanText(raw: unknown, maxLen: number): string {
  return String(raw ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\r\n/g, '\n')
    .trim()
    .slice(0, maxLen);
}

/**
 * Validates that a custom logo is strictly a safe PNG/JPG/WebP base64 data URL (no SVG/HTML/remote URLs).
 */
export function validateLogoDataUrl(raw: unknown): { valid: boolean; value: string; error?: string } {
  if (raw === undefined || raw === null) {
    return { valid: true, value: '' };
  }
  if (typeof raw !== 'string') {
    return { valid: false, value: '', error: 'Format data logo tidak valid.' };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: true, value: '' };
  }
  if (trimmed.length > MAX_LOGO_DATA_URL_LENGTH) {
    return { valid: false, value: '', error: 'Ukuran logo terlalu besar. Gunakan gambar PNG, JPG, atau WebP maksimal 1,8 MB.' };
  }
  if (!ALLOWED_LOGO_REGEX.test(trimmed)) {
    return { valid: false, value: '', error: 'Format logo harus berupa gambar PNG, JPG, atau WebP (SVG/HTML tidak diizinkan).' };
  }
  // Normalize image/jpg -> image/jpeg for consistent browser rendering
  const normalized = trimmed.replace(/^data:image\/jpg;/i, 'data:image/jpeg;');
  return { valid: true, value: normalized };
}

/**
 * Resolves stored settings safely against defaults so older databases work without migration.
 */
export function resolveSiteSettings(stored?: Partial<SiteSettings> | null): SiteSettings {
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) {
    return { ...DEFAULT_SITE_SETTINGS };
  }
  const logoCheck = validateLogoDataUrl(stored.logoDataUrl);
  return {
    brandName: cleanText(stored.brandName, 80) || DEFAULT_SITE_SETTINGS.brandName,
    brandShortName: cleanText(stored.brandShortName, 40) || DEFAULT_SITE_SETTINGS.brandShortName,
    logoDataUrl: logoCheck.valid ? logoCheck.value : '',
    heroEyebrow: cleanText(stored.heroEyebrow, 100) || DEFAULT_SITE_SETTINGS.heroEyebrow,
    heroTitle: cleanText(stored.heroTitle, 140) || DEFAULT_SITE_SETTINGS.heroTitle,
    heroDescription: cleanText(stored.heroDescription, 420) || DEFAULT_SITE_SETTINGS.heroDescription,
    heroImageCaptionTitle: cleanText(stored.heroImageCaptionTitle, 60) || DEFAULT_SITE_SETTINGS.heroImageCaptionTitle,
    heroImageCaption: cleanText(stored.heroImageCaption, 200) || DEFAULT_SITE_SETTINGS.heroImageCaption,
    dashboardTitle: cleanText(stored.dashboardTitle, 120) || DEFAULT_SITE_SETTINGS.dashboardTitle,
    dashboardDescription: cleanText(stored.dashboardDescription, 320) || DEFAULT_SITE_SETTINGS.dashboardDescription,
    participantDashboardDescription:
      cleanText(stored.participantDashboardDescription, 280) || DEFAULT_SITE_SETTINGS.participantDashboardDescription,
    footerTagline: cleanText(stored.footerTagline, 120) || DEFAULT_SITE_SETTINGS.footerTagline,
    ...(typeof stored.updatedAt === 'string' && stored.updatedAt ? { updatedAt: stored.updatedAt } : {}),
    ...(typeof stored.updatedBy === 'string' && stored.updatedBy ? { updatedBy: cleanText(stored.updatedBy, 80) } : {}),
  };
}

/**
 * Returns the effective image src for the brand logo.
 */
export function getEffectiveLogoUrl(settings?: Partial<SiteSettings> | null): string {
  const logoCheck = validateLogoDataUrl(settings?.logoDataUrl);
  if (logoCheck.valid && logoCheck.value) {
    return logoCheck.value;
  }
  return DEFAULT_LOGO_URL;
}

/**
 * Validates and builds the next SiteSettings object for PUT /api/admin/site-settings.
 */
export function sanitizeSiteSettingsInput(
  raw: unknown,
  existing?: Partial<SiteSettings> | null,
  updatedBy?: string,
): { settings?: SiteSettings; error?: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { error: 'Format pengaturan tampilan tidak valid.' };
  }
  const obj = raw as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (FORBIDDEN_KEYS.has(key)) {
      return { error: 'Pengaturan mengandung kunci yang tidak diizinkan.' };
    }
  }

  const current = resolveSiteSettings(existing);
  let nextLogo = current.logoDataUrl;
  if (Object.prototype.hasOwnProperty.call(obj, 'logoDataUrl')) {
    const logoCheck = validateLogoDataUrl(obj.logoDataUrl);
    if (!logoCheck.valid) {
      return { error: logoCheck.error || 'Logo tidak valid.' };
    }
    nextLogo = logoCheck.value;
  }

  const pickText = (field: keyof SiteSettings, maxLen: number, fallback: string) => {
    if (!Object.prototype.hasOwnProperty.call(obj, field)) return fallback;
    return cleanText(obj[field], maxLen);
  };

  const brandName = pickText('brandName', 80, current.brandName);
  const brandShortName = pickText('brandShortName', 40, current.brandShortName);
  const heroTitle = pickText('heroTitle', 140, current.heroTitle);
  const heroDescription = pickText('heroDescription', 420, current.heroDescription);
  const dashboardTitle = pickText('dashboardTitle', 120, current.dashboardTitle);
  const dashboardDescription = pickText('dashboardDescription', 320, current.dashboardDescription);

  if (!brandName) return { error: 'Nama brand wajib diisi.' };
  if (!heroTitle) return { error: 'Judul utama halaman awal wajib diisi.' };
  if (!heroDescription) return { error: 'Deskripsi utama halaman awal wajib diisi.' };
  if (!dashboardTitle) return { error: 'Judul dashboard utama wajib diisi.' };
  if (!dashboardDescription) return { error: 'Deskripsi dashboard utama wajib diisi.' };

  return {
    settings: {
      brandName,
      brandShortName: brandShortName || brandName.slice(0, 40),
      logoDataUrl: nextLogo,
      heroEyebrow: pickText('heroEyebrow', 100, current.heroEyebrow) || DEFAULT_SITE_SETTINGS.heroEyebrow,
      heroTitle,
      heroDescription,
      heroImageCaptionTitle:
        pickText('heroImageCaptionTitle', 60, current.heroImageCaptionTitle) ||
        DEFAULT_SITE_SETTINGS.heroImageCaptionTitle,
      heroImageCaption:
        pickText('heroImageCaption', 200, current.heroImageCaption) || DEFAULT_SITE_SETTINGS.heroImageCaption,
      dashboardTitle,
      dashboardDescription,
      participantDashboardDescription:
        pickText('participantDashboardDescription', 280, current.participantDashboardDescription) ||
        DEFAULT_SITE_SETTINGS.participantDashboardDescription,
      footerTagline: pickText('footerTagline', 120, current.footerTagline) || DEFAULT_SITE_SETTINGS.footerTagline,
      updatedAt: new Date().toISOString(),
      ...(updatedBy ? { updatedBy: cleanText(updatedBy, 80) } : {}),
    },
  };
}
