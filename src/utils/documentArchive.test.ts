import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildParticipantDocEntries,
  crc32,
  createZipBuffer,
  decodeSafeDocumentDataUrl,
  extractFilenameFromContentDisposition,
  normalizeAllowedMime,
  sanitizeDownloadFilename,
} from './documentArchive';

const SAMPLE_PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const SAMPLE_PDF_B64 = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF').toString('base64');

test('normalizeAllowedMime normalizes image/jpg and rejects unsafe types', () => {
  assert.equal(normalizeAllowedMime('image/jpg'), 'image/jpeg');
  assert.equal(normalizeAllowedMime('IMAGE/PNG'), 'image/png');
  assert.equal(normalizeAllowedMime('application/pdf'), 'application/pdf');
  assert.equal(normalizeAllowedMime('text/html'), null);
  assert.equal(normalizeAllowedMime('image/svg+xml'), null);
});

test('decodeSafeDocumentDataUrl supports image/jpg, uppercase MIME, and rejects HTML/SVG', () => {
  const fromJpg = decodeSafeDocumentDataUrl(`data:image/jpg;base64,${SAMPLE_PNG_B64}`);
  assert.ok(fromJpg);
  assert.equal(fromJpg.mimeType, 'image/jpeg');
  assert.ok(fromJpg.buffer.length > 0);

  const fromUpper = decodeSafeDocumentDataUrl(`  data:APPLICATION/PDF;base64,${SAMPLE_PDF_B64}  `);
  assert.ok(fromUpper);
  assert.equal(fromUpper.mimeType, 'application/pdf');
  assert.ok(fromUpper.buffer.toString('utf8').startsWith('%PDF-1.4'));

  assert.equal(decodeSafeDocumentDataUrl('data:text/html;base64,PHNjcmlwdD4='), null);
  assert.equal(decodeSafeDocumentDataUrl('javascript:alert(1)'), null);
  assert.equal(decodeSafeDocumentDataUrl('data:image/png;base64,'), null);
});

test('sanitizeDownloadFilename prevents traversal and keeps valid extensions', () => {
  assert.equal(
    sanitizeDownloadFilename('../../etc/passwd.pdf', 'application/pdf', 'fallback'),
    'etc_passwd.pdf',
  );
  assert.equal(
    sanitizeDownloadFilename('ijazah tanpa ekstensi', 'application/pdf', 'Ijazah'),
    'ijazah_tanpa_ekstensi.pdf',
  );
  assert.equal(
    sanitizeDownloadFilename('script.html', 'image/png', 'Foto'),
    'script.png',
  );
  assert.equal(
    sanitizeDownloadFilename('', 'image/jpeg', 'Anisa_KTP'),
    'Anisa_KTP.jpg',
  );
});

test('buildParticipantDocEntries creates ordered unique paths including training certs', () => {
  const entries = buildParticipantDocEntries('Anisa Rahmawati', {
    ijazah: { fileName: 'ijazah.pdf', dataUrl: `data:application/pdf;base64,${SAMPLE_PDF_B64}` },
    fotoMerah: { fileName: 'pasfoto.JPG', dataUrl: `data:image/jpg;base64,${SAMPLE_PNG_B64}` },
    trainingCertificates: [
      { id: '1', name: 'K3 Industri', jp: '40JP', fileName: 'k3.pdf', dataUrl: `data:application/pdf;base64,${SAMPLE_PDF_B64}` },
      { id: '2', name: 'K3 Industri', jp: '40JP', fileName: 'k3.pdf', dataUrl: `data:application/pdf;base64,${SAMPLE_PDF_B64}` },
    ],
  });
  assert.equal(entries.length, 4);
  assert.equal(entries[0].archivePath, '01_Ijazah_Anisa_Rahmawati.pdf');
  assert.equal(entries[1].archivePath, '03_Foto_Background_Merah_Anisa_Rahmawati.jpg');
  assert.equal(entries[2].archivePath, 'Sertifikat_Pelatihan/01_K3_Industri_40JP.pdf');
  assert.equal(entries[3].archivePath, 'Sertifikat_Pelatihan/02_K3_Industri_40JP.pdf');
});

test('createZipBuffer emits valid ZIP signatures, entry counts, and CRC32', () => {
  assert.equal(crc32(Buffer.from('123456789', 'utf8')), 0xcbf43926);

  const entries = [
    { name: '01_Ijazah.pdf', data: Buffer.from('%PDF-1.4\nhello', 'utf8') },
    { name: 'Sertifikat_Pelatihan/01_K3.png', data: Buffer.from(SAMPLE_PNG_B64, 'base64') },
  ];
  const zip = createZipBuffer(entries, new Date('2026-12-18T10:30:00Z'));

  // Local header magic
  assert.equal(zip.readUInt32LE(0), 0x04034b50);
  // End of central directory magic (at end of archive, no comment)
  const eocdOffset = zip.length - 22;
  assert.equal(zip.readUInt32LE(eocdOffset), 0x06054b50);
  assert.equal(zip.readUInt16LE(eocdOffset + 8), 2);
  assert.equal(zip.readUInt16LE(eocdOffset + 10), 2);
  // Entry names appear inside archive
  assert.ok(zip.includes(Buffer.from('01_Ijazah.pdf', 'utf8')));
  assert.ok(zip.includes(Buffer.from('Sertifikat_Pelatihan/01_K3.png', 'utf8')));
});

test('extractFilenameFromContentDisposition handles UTF-8 and quoted filenames', () => {
  assert.equal(
    extractFilenameFromContentDisposition(`attachment; filename="berkas.zip"; filename*=UTF-8''berkas-Anisa%20Rahmawati.zip`),
    'berkas-Anisa Rahmawati.zip',
  );
  assert.equal(
    extractFilenameFromContentDisposition('attachment; filename="KTP_Anisa.jpg"'),
    'KTP_Anisa.jpg',
  );
  assert.equal(extractFilenameFromContentDisposition(null), null);
});
