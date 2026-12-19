# Dokumentasi Hubungan Antarfile & Arsitektur Data — Ganesha Career Center (GCC)

## 1. Struktur Proyek & Relasi Modul

| File / Folder | Peran Utama | Terhubung Dengan |
| --- | --- | --- |
| `server.ts` | Backend Express, API REST terproteksi RBAC, database JSON atomik (`data/gcc-database.json`), TTL cache dengan invalidasi, audit log, endpoint AI Gemini server-side (`@google/genai`), health check, backup/restore, bulk CSV/JSON | `src/types/gcc.ts`, `docs/gas/Code.gs`, seluruh layanan `src/services/api.ts` |
| `src/types/gcc.ts` | Kontrak tipe data tunggal untuk seluruh 25 modul (ID unik berprefiks `USR-`, `PRF-`, `CMP-`, `TRN-`, `JOB-`, `APP-`, `INT-`, `CRT-`, `PRT-`, `JRN-`, `APV-`, `RMD-`, `SCH-`, `CON-`, `AUD-`, `NTF-`, `BKP-`) | `server.ts`, seluruh komponen frontend |
| `src/services/api.ts` | Client HTTP dengan `Authorization: Bearer` (token di memori React, tidak disimpan di `localStorage`), cache sisi klien non-PII dengan invalidasi, helper ekspor CSV | Seluruh modul di `src/modules/` |
| `src/components/AppShell.tsx` | Navigasi sidebar lipat (desktop) & drawer (mobile), breadcrumb, tombol kembali, pencarian menu, global search, pusat notifikasi, bottom thumb-zone tab bar untuk peserta | `src/App.tsx`, `src/components/PWAInstallButton.tsx` |
| `src/components/DataTable.tsx` | Tabel profesional dengan pencarian debounce, filter, sorting kolom, pagination, pilihan jumlah baris, tampilan kartu responsif mobile, ekspor CSV, empty/loading/error state | Seluruh modul manajemen data |
| `src/components/PWAInstallButton.tsx` | Install prompt PWA in-app (`beforeinstallprompt` + panduan iOS Safari) & indikator status koneksi offline | `src/hooks/usePWAInstall.ts`, `vite.config.ts` |
| `src/modules/*` | 25 modul fungsional yang dimuat secara `React.lazy()` agar waktu buka awal ringan | `src/App.tsx`, `src/services/api.ts` |
| `docs/gas/Code.gs` | Adaptor Google Apps Script siap pakai (batch read, `CacheService`, `LockService`, `PropertiesService`, audit log, verifikasi sertifikat) | Google Spreadsheet & Google Drive |

## 2. Skema Relasi Database (ID Unik)

- `users.id` (`USR-*`) → `profiles.userId` (`PRF-*`), `portfolios.userId` (`PRT-*`), `journey.userId` (`JRN-*`), `consultations.userId` (`CON-*`)
- `companies.id` (`CMP-*`) → `users.companyId`, `jobs.companyId` (`JOB-*`), `applications.companyId` (`APP-*`), `interviews.companyId` (`INT-*`)
- `jobs.id` (`JOB-*`) → `applications.jobId` (`APP-*`), `interviews.jobId` (`INT-*`)
- `applications.id` (`APP-*`) → `interviews.applicationId` (`INT-*`)
- `certificates.certNumber` (`GCC-CERT-*`) → Endpoint publik `/api/public/verify/:certNo` (tanpa membuka data sensitif)
- `approvals.entityId` → Relasi polimorfik ke `company`, `job`, `certificate`, `user`, `consultation`
- `auditLogs` → Mencatat setiap perubahan (`CREATE`, `UPDATE`, `DELETE`, `APPROVE`, `LOGIN`, `CONSENT`, `BACKUP`, `RESTORE`) beserta `actorId`, `actorRole`, `entityType`, `entityId`, dan timestamp ISO.

## 3. Aturan Privasi & Keamanan

1. **Persetujuan Berbagi Data Pribadi**: Data kontak (`email`, `phone`, `skills`) pelamar tidak dikirim ke akun `perusahaan` apabila `consentShareWithCompany === false`.
2. **Isolasi Data Sensitif**: `passwordHash` dan `nik` tidak pernah muncul pada response API publik, global search, maupun cache.
3. **Hak Akses (RBAC)**: Seluruh mutasi diperiksa terhadap `rolePermissions` di backend Express.
4. **Sesi Aman**: Kata sandi di-hash menggunakan `crypto.scrypt` dengan salt acak per pengguna; token sesi Bearer disimpan di memori aplikasi.
5. **Konfigurasi Server Gemini**: Panggilan AI dijalankan strictly melalui backend (`/api/ai/*`) menggunakan `process.env.GEMINI_API_KEY`.
