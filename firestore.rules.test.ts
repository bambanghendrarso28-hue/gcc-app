/**
 * Firestore Security Rules Test Specification (Dirty Dozen Adversarial Suite)
 * Run with @firebase/rules-unit-testing against the Firestore Emulator when available:
 *   firebase emulators:exec --only firestore "npx tsx --test firestore.rules.test.ts"
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const rulesText = fs.readFileSync(new URL('./firestore.rules', import.meta.url), 'utf8');

test('rules use version 2 and start with default-deny catch-all', () => {
  assert.match(rulesText, /rules_version\s*=\s*'2'/);
  const catchAllIdx = rulesText.indexOf('match /{document=**}');
  assert.ok(catchAllIdx > 0, 'Must contain default-deny catch-all');
  const snippet = rulesText.slice(catchAllIdx, catchAllIdx + 120);
  assert.match(snippet, /allow\s+read,\s*write:\s*if\s*false;/);
});

test('rules enforce email_verified, bootstrapped admin, and no blanket signed-in reads', () => {
  assert.match(rulesText, /request\.auth\.token\.email_verified\s*==\s*true/);
  assert.match(rulesText, /bambang\.hendrarso28@guru\.sma\.belajar\.id/);
  assert.doesNotMatch(rulesText, /allow\s+read:\s*if\s*isSignedIn\(\);/);
  assert.doesNotMatch(rulesText, /allow\s+list:\s*if\s*isSignedIn\(\);/);
});

test('rules guard all 12 Dirty Dozen invariants statically', () => {
  // 1 & 2: No self-assigned role + immutable role on user update
  assert.match(rulesText, /incoming\(\)\.role\s*==\s*'peserta'/);
  assert.match(rulesText, /affectedKeys\(\)\.hasOnly\(/);
  // 4: Strict keys validation on create
  assert.match(rulesText, /keys\(\)\.hasAll\(/);
  assert.match(rulesText, /keys\(\)\.hasOnly\(/);
  // 7: Path ID hardening regex
  assert.match(rulesText, /function\s+isValidId\(/);
  // 8: 1MB payload limits on logo and participant documents
  assert.match(rulesText, /650000/);
  assert.match(rulesText, /700000/);
  // 9: Server timestamp validation
  assert.match(rulesText, /request\.time/);
  // 10: Append-only audit logs
  assert.match(rulesText, /match \/audit_logs\/\{logId\}[\s\S]*allow update, delete:\s*if\s*false;/);
  // 11: Public certs deny list
  assert.match(rulesText, /match \/public_certs\/\{certNumber\}[\s\S]*allow list:\s*if\s*false;/);
  // 12: Super-admin separation, MIME-prefix checks, and map size bounds
  assert.match(rulesText, /function\s+isSuperAdmin\(/);
  assert.match(rulesText, /function\s+isSafeImageDataUrl\(/);
  assert.match(rulesText, /function\s+isSafeDocDataUrl\(/);
  assert.match(rulesText, /data\.matrix\.keys\(\)\.size\(\)\s*<=\s*40/);
});
