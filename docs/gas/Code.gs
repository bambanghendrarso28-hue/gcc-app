/**
 * GANESHA CAREER CENTER (GCC) — BKK SMA Negeri 1 Subah
 * Optimized Google Apps Script Adapter (Code.gs)
 *
 * Strategi Performa & Keamanan:
 * 1. Pembacaan Spreadsheet secara batch (getValues 1x per sheet, bukan getRange di dalam loop).
 * 2. CacheService (public/reference/stats) dengan invalidasi otomatis saat mutasi data.
 * 3. LockService pada operasi tulis untuk mencegah race condition & data ganda.
 * 4. PropertiesService untuk konfigurasi (Spreadsheet ID, Drive Folder ID, App Secret).
 * 5. Pagination & pencarian berbasis ID agar payload ke frontend selalu ringan.
 * 6. Audit Log wajib untuk setiap Create / Update / Delete / Approval.
 */

const CACHE_TTL_SEC = 300; // 5 menit
const SHEETS = {
  USERS: 'Users',
  PROFILES: 'CareerProfiles',
  COMPANIES: 'Companies',
  TRAININGS: 'Trainings',
  JOBS: 'JobVacancies',
  APPLICATIONS: 'JobApplications',
  INTERVIEWS: 'Interviews',
  CERTIFICATES: 'Certificates',
  PORTFOLIOS: 'Portfolios',
  JOURNEY: 'CareerJourney',
  APPROVALS: 'Approvals',
  REMINDERS: 'Reminders',
  NOTIFICATIONS: 'Notifications',
  AUDIT_LOGS: 'AuditLogs',
  CONSULTATIONS: 'Consultations',
};

function getSpreadsheet_() {
  const id = PropertiesService.getScriptProperties().getProperty('GCC_SPREADSHEET_ID');
  return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
}

function getCacheKey_(name) {
  return 'GCC_V1_' + name;
}

function invalidateCache_(keys) {
  const cache = CacheService.getScriptCache();
  cache.removeAll(keys.map(getCacheKey_));
}

function readSheetRowsBatch_(sheetName, useCache) {
  const cache = CacheService.getScriptCache();
  const key = getCacheKey_(sheetName);
  if (useCache) {
    const cached = cache.get(key);
    if (cached) {
      return JSON.parse(cached);
    }
  }
  const sheet = getSpreadsheet_().getSheetByName(sheetName);
  if (!sheet) return [];
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  if (lastRow < 2 || lastCol < 1) return [];

  // Single batch read (menghindari getRange berulang)
  const values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  const headers = values[0];
  const rows = [];
  for (let i = 1; i < values.length; i++) {
    const obj = {};
    for (let c = 0; c < headers.length; c++) {
      obj[String(headers[c])] = values[i][c];
    }
    rows.push(obj);
  }
  // Hanya cache data non-PII publik/referensi
  const publicSheets = [SHEETS.TRAININGS, SHEETS.JOBS, SHEETS.COMPANIES];
  if (useCache && publicSheets.indexOf(sheetName) !== -1) {
    const json = JSON.stringify(rows);
    if (json.length < 95000) {
      cache.put(key, json, CACHE_TTL_SEC);
    }
  }
  return rows;
}

function getPaginatedData(sheetName, page, pageSize, search) {
  const p = Math.max(1, Number(page) || 1);
  const size = Math.min(100, Math.max(5, Number(pageSize) || 15));
  const q = String(search || '').trim().toLowerCase();

  let rows = readSheetRowsBatch_(sheetName, !q);
  if (q) {
    rows = rows.filter(function (row) {
      return Object.keys(row).some(function (k) {
        if (k === 'nik' || k === 'passwordHash') return false;
        return String(row[k] || '').toLowerCase().indexOf(q) !== -1;
      });
    });
  }
  const total = rows.length;
  const start = (p - 1) * size;
  return {
    items: rows.slice(start, start + size),
    total: total,
    page: p,
    pageSize: size,
    totalPages: Math.max(1, Math.ceil(total / size)),
  };
}

function findRowIndexById_(sheet, id) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return -1;
  const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) {
    if (String(ids[i][0]) === String(id)) return i + 2;
  }
  return -1;
}

function appendAuditLog_(actorId, actorRole, action, entityType, entityId, detail) {
  const sheet = getSpreadsheet_().getSheetByName(SHEETS.AUDIT_LOGS);
  if (!sheet) return;
  const logId = 'AUD-' + Utilities.getUuid().slice(0, 8).toUpperCase();
  sheet.appendRow([logId, new Date().toISOString(), actorId, actorRole, action, entityType, entityId, detail]);
}

function upsertRecordLocked_(sheetName, record, actorId, actorRole) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = getSpreadsheet_().getSheetByName(sheetName);
    if (!sheet) throw new Error('Sheet tidak ditemukan: ' + sheetName);
    const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
    if (!record.id) {
      record.id = sheetName.slice(0, 3).toUpperCase() + '-' + Utilities.getUuid().slice(0, 8).toUpperCase();
    }
    const rowValues = headers.map(function (h) {
      const val = record[h];
      return typeof val === 'object' ? JSON.stringify(val) : (val === undefined ? '' : val);
    });
    const idx = findRowIndexById_(sheet, record.id);
    if (idx > 0) {
      sheet.getRange(idx, 1, 1, rowValues.length).setValues([rowValues]);
      appendAuditLog_(actorId, actorRole, 'UPDATE', sheetName, record.id, 'Memperbarui data');
    } else {
      sheet.appendRow(rowValues);
      appendAuditLog_(actorId, actorRole, 'CREATE', sheetName, record.id, 'Menambah data baru');
    }
    invalidateCache_([sheetName, 'DASHBOARD_STATS']);
    return { ok: true, id: record.id };
  } finally {
    lock.releaseLock();
  }
}

function verifyPublicCertificate(certNumber) {
  const code = String(certNumber || '').trim().toUpperCase();
  if (!code) return { valid: false, message: 'Nomor sertifikat wajib diisi.' };
  const certs = readSheetRowsBatch_(SHEETS.CERTIFICATES, false);
  const found = certs.find(function (c) {
    return String(c.certNumber || '').toUpperCase() === code;
  });
  if (!found) return { valid: false, message: 'Sertifikat tidak ditemukan.' };
  return {
    valid: found.status === 'valid',
    certNumber: found.certNumber,
    holderName: found.holderName,
    title: found.title,
    issuer: found.issuer,
    issueDate: found.issueDate,
    status: found.status,
  };
}

function getDashboardStatsCached_() {
  const cache = CacheService.getScriptCache();
  const cached = cache.get(getCacheKey_('DASHBOARD_STATS'));
  if (cached) return JSON.parse(cached);
  const stats = {
    participants: readSheetRowsBatch_(SHEETS.PROFILES, false).length,
    openJobs: readSheetRowsBatch_(SHEETS.JOBS, true).filter(function (j) { return j.status === 'open'; }).length,
    openTrainings: readSheetRowsBatch_(SHEETS.TRAININGS, true).filter(function (t) { return t.status === 'open'; }).length,
    certificates: readSheetRowsBatch_(SHEETS.CERTIFICATES, false).length,
    cachedAt: new Date().toISOString(),
  };
  cache.put(getCacheKey_('DASHBOARD_STATS'), JSON.stringify(stats), CACHE_TTL_SEC);
  return stats;
}

function doGet(e) {
  const action = (e && e.parameter && e.parameter.action) || 'stats';
  let result;
  if (action === 'verify') {
    result = verifyPublicCertificate(e.parameter.cert);
  } else if (action === 'stats') {
    result = getDashboardStatsCached_();
  } else if (action === 'list') {
    result = getPaginatedData(e.parameter.sheet, e.parameter.page, e.parameter.pageSize, e.parameter.q);
  } else {
    result = { error: 'Action tidak dikenali' };
  }
  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
}
