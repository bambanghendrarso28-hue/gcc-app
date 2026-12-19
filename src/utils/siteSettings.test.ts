import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_LOGO_URL,
  DEFAULT_SITE_SETTINGS,
  getEffectiveLogoUrl,
  resolveSiteSettings,
  sanitizeSiteSettingsInput,
  validateLogoDataUrl,
} from './siteSettings.ts';

test('validateLogoDataUrl accepts PNG/JPEG/WebP, normalizes image/jpg, and rejects SVG/HTML/oversized/URLs', () => {
  assert.equal(validateLogoDataUrl('').valid, true);
  assert.equal(validateLogoDataUrl('data:image/png;base64,iVBORw0KGgo=').valid, true);
  const jpg = validateLogoDataUrl('data:image/jpg;base64,/9j/4AAQ');
  assert.equal(jpg.valid, true);
  assert.equal(jpg.value, 'data:image/jpeg;base64,/9j/4AAQ');

  assert.equal(validateLogoDataUrl('data:image/svg+xml;base64,PHN2Zz4=').valid, false);
  assert.equal(validateLogoDataUrl('https://evil.example/logo.png').valid, false);
  assert.equal(validateLogoDataUrl('data:text/html;base64,PHNjcmlwdD4=').valid, false);
  assert.equal(validateLogoDataUrl('data:image/png;base64,' + 'A'.repeat(2_500_010)).valid, false);
});

test('resolveSiteSettings safely merges partial or missing stored values with defaults', () => {
  const empty = resolveSiteSettings(undefined);
  assert.deepEqual(empty, DEFAULT_SITE_SETTINGS);
  assert.equal(getEffectiveLogoUrl(empty), DEFAULT_LOGO_URL);

  const partial = resolveSiteSettings({
    brandName: 'GCC Baru',
    logoDataUrl: 'data:image/svg+xml;base64,PHN2Zz4=',
  });
  assert.equal(partial.brandName, 'GCC Baru');
  assert.equal(partial.logoDataUrl, '');
  assert.equal(getEffectiveLogoUrl(partial), DEFAULT_LOGO_URL);
});

test('sanitizeSiteSettingsInput validates required fields, strips control chars, and blocks prototype keys', () => {
  const polluted = JSON.parse('{"__proto__":{"x":1},"brandName":"Test"}');
  assert.ok(sanitizeSiteSettingsInput(polluted).error);

  const emptyTitle = sanitizeSiteSettingsInput({ heroTitle: '   ' });
  assert.ok(emptyTitle.error);

  const badLogo = sanitizeSiteSettingsInput({ logoDataUrl: 'data:image/svg+xml;base64,PHN2Zz4=' });
  assert.ok(badLogo.error);

  const ok = sanitizeSiteSettingsInput(
    {
      brandName: 'Ganesha Career\u0000 Center Subah',
      brandShortName: 'GCC Subah',
      heroTitle: 'Portal Karier Baru SMA N 1 Subah',
      heroDescription: 'Deskripsi portal awal yang sudah diperbarui oleh admin.',
      dashboardTitle: 'Dashboard GCC 2027',
      dashboardDescription: 'Deskripsi dashboard internal yang baru.',
      logoDataUrl: 'data:image/webp;base64,UklGRh4AAABXRUJQ',
    },
    DEFAULT_SITE_SETTINGS,
    'Admin BKK',
  );
  assert.equal(ok.error, undefined);
  assert.equal(ok.settings?.brandName, 'Ganesha Career Center Subah');
  assert.equal(ok.settings?.dashboardTitle, 'Dashboard GCC 2027');
  assert.equal(ok.settings?.updatedBy, 'Admin BKK');
  assert.equal(getEffectiveLogoUrl(ok.settings), 'data:image/webp;base64,UklGRh4AAABXRUJQ');
});
