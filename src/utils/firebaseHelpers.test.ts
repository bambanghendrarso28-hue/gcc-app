import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  computeDocsMeta,
  computeProfileCompletion,
  computeSkillMatch,
  FIRESTORE_DOC_MAX_CHARS,
  FIRESTORE_LOGO_MAX_CHARS,
  sanitizeDocId,
  validateFirestoreDataUrlSize,
} from './firebaseHelpers.ts';

test('sanitizeDocId enforces safe Firestore document ID pattern and max length', () => {
  assert.equal(sanitizeDocId('GCC-CERT-2026-0001'), 'GCC-CERT-2026-0001');
  assert.equal(sanitizeDocId('../../evil!id with spaces'), 'evil-id-with-spaces');
  assert.equal(sanitizeDocId('a'.repeat(200)).length, 120);
  assert.match(sanitizeDocId('', 'USR'), /^USR-/);
});

test('validateFirestoreDataUrlSize blocks oversized payloads exceeding Firestore Spark limits', () => {
  assert.equal(validateFirestoreDataUrlSize('data:image/png;base64,abc', FIRESTORE_LOGO_MAX_CHARS).valid, true);
  assert.equal(
    validateFirestoreDataUrlSize('x'.repeat(FIRESTORE_LOGO_MAX_CHARS + 1), FIRESTORE_LOGO_MAX_CHARS, 'Logo').valid,
    false,
  );
  assert.equal(
    validateFirestoreDataUrlSize('x'.repeat(FIRESTORE_DOC_MAX_CHARS + 1), FIRESTORE_DOC_MAX_CHARS, 'KTP').valid,
    false,
  );
});

test('computeDocsMeta, completion score, and skill matching calculate accurately', () => {
  const meta = computeDocsMeta({
    ijazah: { fileName: 'i.pdf', mimeType: 'application/pdf', dataUrl: 'data:application/pdf;base64,a', uploadedAt: '' },
    ktp: { fileName: 'k.jpg', mimeType: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,b', uploadedAt: '' },
    fotoMerah: { fileName: 'f.jpg', mimeType: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,c', uploadedAt: '' },
    trainingCertificates: [],
  });
  assert.equal(meta.requiredCount, 3);
  assert.equal(meta.optionalCount, 0);

  const score = computeProfileCompletion({
    fullName: 'Budi',
    phone: '0812',
    schoolOrigin: 'SMA Negeri 1 Subah',
    major: 'IPA',
    skills: ['Excel'],
    requiredDocsComplete: true,
  });
  assert.equal(score, 70);

  assert.equal(computeSkillMatch(['Excel', 'Administrasi'], ['excel', 'komunikasi']), 50);
  assert.equal(BOOTSTRAPPED_ADMIN_EMAIL, 'bambang.hendrarso28@guru.sma.belajar.id');
});
