import assert from 'node:assert/strict';
import test from 'node:test';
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
} from './securityHelpers.ts';

const SAMPLE_DEFAULTS = {
  super_admin: { dashboard: ['view' as const], role_permissions: ['view' as const, 'edit' as const] },
  admin_bkk: { dashboard: ['view' as const], backup_restore: ['view' as const, 'create' as const] },
  konselor: { dashboard: ['view' as const] },
  perusahaan: { dashboard: ['view' as const], company_portal: ['view' as const] },
  peserta: { dashboard: ['view' as const], jobs: ['view' as const] },
};

test('csvEscapeSafe neutralizes formula injection prefixes and quotes commas/newlines', () => {
  assert.equal(csvEscapeSafe('=cmd|"/C calc"!A0'), '"\'=cmd|""/C calc""!A0"');
  assert.equal(csvEscapeSafe('+1+2'), "'+1+2");
  assert.equal(csvEscapeSafe('-SUM(A1:A2)'), "'-SUM(A1:A2)");
  assert.equal(csvEscapeSafe('@HYPERLINK("http://x")'), '"\'@HYPERLINK(""http://x"")"');
  assert.equal(csvEscapeSafe('\tsecret'), "'\tsecret");
  assert.equal(csvEscapeSafe('Halo, dunia'), '"Halo, dunia"');
  assert.equal(csvEscapeSafe('SMA Negeri 1 Subah'), 'SMA Negeri 1 Subah');
});

test('validatePasswordStrength enforces length and letter+number complexity', () => {
  assert.equal(validatePasswordStrength('123456').valid, false);
  assert.equal(validatePasswordStrength('abcdefgh').valid, false);
  assert.equal(validatePasswordStrength('12345678').valid, false);
  assert.equal(validatePasswordStrength('Subah2026').valid, true);
  assert.equal(validatePasswordStrength('a'.repeat(129) + '1').valid, false);
});

test('isValidEmail accepts standard emails and rejects malformed values', () => {
  assert.equal(isValidEmail('bkk.smabah@gmail.com'), true);
  assert.equal(isValidEmail('user+tag@school.sch.id'), true);
  assert.equal(isValidEmail('not-an-email'), false);
  assert.equal(isValidEmail('a@b'), false);
  assert.equal(isValidEmail('bad email@example.com'), false);
});

test('sanitizeRolePermissionsMatrix blocks privilege escalation and prototype keys', () => {
  const polluted = JSON.parse('{"__proto__":{"polluted":true}}');
  assert.equal(hasForbiddenObjectKeys(polluted), true);
  assert.ok(sanitizeRolePermissionsMatrix(polluted, SAMPLE_DEFAULTS).error);

  const escalation = { peserta: { backup_restore: ['view', 'export'] } };
  assert.ok(sanitizeRolePermissionsMatrix(escalation, SAMPLE_DEFAULTS).error);

  const validUpdate = {
    admin_bkk: { dashboard: ['view'], role_permissions: ['view', 'edit'], backup_restore: ['view', 'create', 'edit', 'export'] },
    peserta: { dashboard: ['view'], jobs: ['view'] },
  };
  const res = sanitizeRolePermissionsMatrix(validUpdate, SAMPLE_DEFAULTS);
  assert.equal(res.error, undefined);
  assert.deepEqual(res.matrix?.admin_bkk.role_permissions, ['view']);
  assert.deepEqual(res.matrix?.admin_bkk.backup_restore, ['view', 'create']);
  assert.deepEqual(res.matrix?.super_admin.role_permissions, ['view', 'edit']);
});

test('maskTrainingForViewer hides other users IDs while keeping length and self enrollment', () => {
  const training = { id: 'TRN-1', title: 'K3', enrolledUserIds: ['USR-A', 'USR-B', 'USR-C'] };
  const pesertaView = maskTrainingForViewer(training, { id: 'USR-B', role: 'peserta' });
  assert.equal(pesertaView.enrolledUserIds.length, 3);
  assert.equal(pesertaView.enrolledCount, 3);
  assert.equal(pesertaView.isEnrolled, true);
  assert.equal(pesertaView.enrolledUserIds.includes('USR-B'), true);
  assert.equal(pesertaView.enrolledUserIds.includes('USR-A'), false);

  const anonView = maskTrainingForViewer(training, null);
  assert.equal(anonView.enrolledUserIds.length, 3);
  assert.equal(anonView.isEnrolled, false);
  assert.equal(anonView.enrolledUserIds.includes('USR-A'), false);

  const adminView = maskTrainingForViewer(training, { id: 'USR-ADMIN', role: 'admin_bkk' });
  assert.deepEqual(adminView.enrolledUserIds, ['USR-A', 'USR-B', 'USR-C']);
});

test('sanitizeCompanyForViewer strips legalityDocs payloads and private contacts from non-owners', () => {
  const comp = {
    id: 'CMP-1',
    userId: 'USR-HR',
    name: 'PT Uji',
    industry: 'Manufaktur',
    city: 'Batang',
    contactName: 'Budi HR',
    contactEmail: 'hr@uji.id',
    contactPhone: '081234',
    status: 'verified',
    legalityDocs: [{ id: 'LGL-1', label: 'NIB', dataUrl: 'data:application/pdf;base64,AAAA' }],
  };
  const pesertaView = sanitizeCompanyForViewer(comp, { id: 'USR-P', role: 'peserta' });
  assert.equal(pesertaView.contactEmail, '');
  assert.equal(pesertaView.contactPhone, '');
  assert.equal(pesertaView.legalityDocs, undefined);

  const ownerView = sanitizeCompanyForViewer(comp, { id: 'USR-HR', role: 'perusahaan', companyId: 'CMP-1' });
  assert.equal(ownerView.contactEmail, 'hr@uji.id');
  assert.equal(ownerView.legalityDocs[0].id, 'LGL-1');
  assert.equal(ownerView.legalityDocs[0].dataUrl, undefined);
});

test('sanitizeTextField strips control chars and clamps length', () => {
  assert.equal(sanitizeTextField('  Hello\u0000\u0007 World  ', 8), 'Hello Wo');
});

test('createRateLimiter enforces sliding window limit', () => {
  const limiter = createRateLimiter(3, 60_000);
  assert.equal(limiter.check('ip1').allowed, true);
  assert.equal(limiter.check('ip1').allowed, true);
  assert.equal(limiter.check('ip1').allowed, true);
  const blocked = limiter.check('ip1');
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec >= 1);
  assert.equal(limiter.check('ip2').allowed, true);
});

test('createLoginGuard locks after repeated failures and clears on success', () => {
  const guard = createLoginGuard(3, 10, 60_000, 60_000);
  assert.equal(guard.isLocked('1.2.3.4', 'user@a.id').locked, false);
  assert.equal(guard.recordFailure('1.2.3.4', 'user@a.id').locked, false);
  assert.equal(guard.recordFailure('1.2.3.4', 'user@a.id').locked, false);
  assert.equal(guard.recordFailure('1.2.3.4', 'user@a.id').locked, true);
  assert.equal(guard.isLocked('1.2.3.4', 'user@a.id').locked, true);
  assert.equal(guard.isLocked('9.9.9.9', 'user@a.id').locked, false);
  guard.recordSuccess('1.2.3.4', 'user@a.id');
  assert.equal(guard.isLocked('1.2.3.4', 'user@a.id').locked, false);
});
