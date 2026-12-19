import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileText,
  ImagePlus,
  Plus,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ParticipantDocuments, ParticipantTrainingCert, UploadedDocFile } from '../types/gcc';
import { apiRequest, downloadDataUrl, readDocumentAsDataUrl } from '../services/api';
import { useToast } from './ui';

const EMPTY_DOCS: ParticipantDocuments = {
  ijazah: null,
  ktp: null,
  fotoMerah: null,
  bpjsKesehatan: null,
  bpjsKetenagakerjaan: null,
  npwp: null,
  trainingCertificates: [],
};

interface DocSlotProps {
  label: string;
  hint: string;
  required?: boolean;
  imageOnly?: boolean;
  value?: UploadedDocFile | null;
  onChange: (file: UploadedDocFile | null) => void;
}

const DocumentUploadSlot: React.FC<DocSlotProps> = ({
  label,
  hint,
  required = false,
  imageOnly = false,
  value,
  onChange,
}) => {
  const { pushToast } = useToast();

  const handlePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = await readDocumentAsDataUrl(file, { imageOnly });
      onChange(parsed);
    } catch (err: any) {
      pushToast(err.message || 'Gagal membaca file.', 'error');
    }
  };

  const isImage = Boolean(value?.mimeType?.startsWith('image/'));
  const accept = imageOnly
    ? 'image/png,image/jpeg,image/webp'
    : 'image/png,image/jpeg,image/webp,application/pdf';

  return (
    <div
      className={`rounded-xl border p-4 bg-white flex flex-col justify-between gap-3 ${
        value ? 'border-emerald-200' : required ? 'border-slate-200' : 'border-slate-200'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-[#0F2240]">
            {label}
            {required && <span className="ml-1 text-rose-600">*</span>}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">{hint}</p>
        </div>
        {value && (
          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" aria-label="Sudah diunggah" />
        )}
      </div>

      {value ? (
        <div className="space-y-2.5">
          {isImage ? (
            <img
              src={value.dataUrl}
              alt={label}
              className={`w-full rounded-lg border border-slate-200 object-cover bg-slate-50 ${
                imageOnly ? 'h-36 object-top' : 'h-28'
              }`}
            />
          ) : (
            <div className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-3">
              <FileText className="h-5 w-5 text-[#9E771E] shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-[#0F2240] truncate">{value.fileName}</p>
                <p className="text-[10px] text-slate-500">Dokumen PDF</p>
              </div>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-1.5">
            <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#0F2240] hover:bg-slate-50 whitespace-nowrap shrink-0">
              <Upload className="h-3 w-3 text-[#9E771E]" />
              <span>Ganti</span>
              <input type="file" accept={accept} onChange={(e) => void handlePick(e)} className="sr-only" />
            </label>
            <button
              type="button"
              onClick={() => downloadDataUrl(value.dataUrl, value.fileName)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#0F2240] hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Download className="h-3 w-3 text-[#9E771E]" />
              <span>Unduh</span>
            </button>
            <button
              type="button"
              onClick={() => onChange(null)}
              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-medium text-rose-700 hover:bg-rose-100 whitespace-nowrap shrink-0"
            >
              <X className="h-3 w-3" />
              <span>Hapus</span>
            </button>
          </div>
        </div>
      ) : (
        <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50/70 px-3 py-5 text-center transition-colors hover:border-[#C59A3D] hover:bg-[#F7EFE0]/30">
          {imageOnly ? (
            <ImagePlus className="h-5 w-5 text-[#9E771E]" />
          ) : (
            <Upload className="h-5 w-5 text-[#9E771E]" />
          )}
          <span className="mt-1.5 text-xs font-semibold text-[#0F2240]">
            {imageOnly ? 'Unggah Foto' : 'Unggah Berkas'}
          </span>
          <span className="mt-0.5 text-[10px] text-slate-500">
            {imageOnly ? 'PNG / JPG / WebP · Maks. 500 KB' : 'PNG / JPG / WebP / PDF · Maks. 500 KB'}
          </span>
          <input type="file" accept={accept} onChange={(e) => void handlePick(e)} className="sr-only" />
        </label>
      )}
    </div>
  );
};

export const ParticipantDocumentsSection: React.FC<{
  initialDocuments?: ParticipantDocuments;
  mode: 'onboarding' | 'profile';
  onSaved?: (docs: ParticipantDocuments, requiredDocsComplete: boolean) => void;
}> = ({ initialDocuments, mode, onSaved }) => {
  const { pushToast } = useToast();
  const [docs, setDocs] = useState<ParticipantDocuments>({
    ...EMPTY_DOCS,
    ...(initialDocuments || {}),
    trainingCertificates: initialDocuments?.trainingCertificates || [],
  });
  const [saving, setSaving] = useState(false);

  // Draft for adding external training certificate
  const [certName, setCertName] = useState('');
  const [certJp, setCertJp] = useState('');
  const [certFile, setCertFile] = useState<UploadedDocFile | null>(null);

  const requiredCount =
    (docs.ijazah?.dataUrl ? 1 : 0) +
    (docs.ktp?.dataUrl ? 1 : 0) +
    (docs.fotoMerah?.dataUrl ? 1 : 0);
  const allRequiredReady = requiredCount === 3;

  const handleAddCert = () => {
    if (!certName.trim()) {
      pushToast('Nama pelatihan wajib diisi untuk menambahkan sertifikat.', 'warning');
      return;
    }
    if (!certFile) {
      pushToast('Pilih file sertifikat pelatihan terlebih dahulu.', 'warning');
      return;
    }
    const nextItem: ParticipantTrainingCert = {
      id: `CRT-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      name: certName.trim(),
      jp: certJp.trim(),
      ...certFile,
    };
    setDocs((prev) => ({
      ...prev,
      trainingCertificates: [nextItem, ...prev.trainingCertificates],
    }));
    setCertName('');
    setCertJp('');
    setCertFile(null);
    pushToast('Sertifikat ditambahkan ke daftar. Klik Simpan untuk menyimpan perubahan.', 'info');
  };

  const handlePickCertFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = await readDocumentAsDataUrl(file, { imageOnly: false });
      setCertFile(parsed);
    } catch (err: any) {
      pushToast(err.message || 'Gagal membaca file sertifikat.', 'error');
    }
  };

  const handleSave = async () => {
    if (mode === 'onboarding' && !allRequiredReady) {
      pushToast('Harap lengkapi 3 dokumen wajib: Ijazah, KTP, dan Foto Background Merah.', 'warning');
      return;
    }
    setSaving(true);
    try {
      const res = await apiRequest<{ documents: ParticipantDocuments; requiredDocsComplete: boolean }>(
        '/api/profiles/me/documents',
        {
          method: 'PUT',
          body: JSON.stringify({ documents: docs }),
        },
      );
      setDocs(res.documents);
      pushToast(
        mode === 'onboarding'
          ? 'Dokumen wajib tersimpan. Selamat datang di aplikasi!'
          : 'Dokumen peserta berhasil disimpan.',
        'success',
      );
      onSaved?.(res.documents, res.requiredDocsComplete);
    } catch (err: any) {
      pushToast(err.message || 'Gagal menyimpan dokumen peserta.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Dokumen Wajib */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[#0F2240]">Dokumen Wajib</h3>
            <p className="text-xs text-slate-500">
              Wajib dilengkapi sebelum masuk ke layanan pelatihan dan lowongan kerja.
            </p>
          </div>
          <span
            className={`text-xs font-semibold tabular-nums ${
              allRequiredReady ? 'text-emerald-700' : 'text-[#9E771E]'
            }`}
          >
            {requiredCount}/3 Dokumen Wajib Terunggah
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <DocumentUploadSlot
            label="Ijazah"
            hint="Scan/foto ijazah terakhir"
            required
            value={docs.ijazah}
            onChange={(val) => setDocs((prev) => ({ ...prev, ijazah: val }))}
          />
          <DocumentUploadSlot
            label="KTP"
            hint="Scan/foto KTP yang jelas"
            required
            value={docs.ktp}
            onChange={(val) => setDocs((prev) => ({ ...prev, ktp: val }))}
          />
          <DocumentUploadSlot
            label="Foto Background Merah"
            hint="Pas foto formal latar merah"
            required
            imageOnly
            value={docs.fotoMerah}
            onChange={(val) => setDocs((prev) => ({ ...prev, fotoMerah: val }))}
          />
        </div>
      </div>

      {/* Dokumen Pendukung (Opsional) */}
      <div className="space-y-3 pt-2 border-t border-slate-100">
        <div>
          <h3 className="text-sm font-semibold text-[#0F2240]">Dokumen Pendukung (Opsional)</h3>
          <p className="text-xs text-slate-500">
            Dapat diunggah sekarang atau menyusul kapan saja melalui menu Profil Karier.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <DocumentUploadSlot
            label="BPJS Kesehatan"
            hint="Opsional · Kartu/dokumen BPJS Kesehatan"
            value={docs.bpjsKesehatan}
            onChange={(val) => setDocs((prev) => ({ ...prev, bpjsKesehatan: val }))}
          />
          <DocumentUploadSlot
            label="BPJS Ketenagakerjaan"
            hint="Opsional · Kartu/dokumen BPJS Ketenagakerjaan"
            value={docs.bpjsKetenagakerjaan}
            onChange={(val) => setDocs((prev) => ({ ...prev, bpjsKetenagakerjaan: val }))}
          />
          <DocumentUploadSlot
            label="NPWP"
            hint="Opsional · Kartu/dokumen NPWP"
            value={docs.npwp}
            onChange={(val) => setDocs((prev) => ({ ...prev, npwp: val }))}
          />
        </div>
      </div>

      {/* Sertifikat Pelatihan Eksternal (Opsional) */}
      <div className="space-y-3 pt-2 border-t border-slate-100">
        <div>
          <h3 className="text-sm font-semibold text-[#0F2240]">Sertifikat Pelatihan (Opsional)</h3>
          <p className="text-xs text-slate-500">
            Unggah sertifikat pelatihan beserta nama pelatihan dan jumlah jam pelajaran (contoh: 40JP).
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-6">
              <label className="text-xs font-medium text-slate-700">Nama Pelatihan</label>
              <input
                value={certName}
                onChange={(e) => setCertName(e.target.value)}
                placeholder="Contoh: Pelatihan K3 Industri & Quality Control"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs focus:border-[#0F2240] focus:outline-none"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="text-xs font-medium text-slate-700">JP Pelatihan</label>
              <input
                value={certJp}
                onChange={(e) => setCertJp(e.target.value)}
                placeholder="Contoh: 40JP"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs focus:border-[#0F2240] focus:outline-none"
              />
            </div>
            <div className="sm:col-span-3 flex flex-col justify-end">
              <label className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-[#0F2240] hover:bg-slate-100 whitespace-nowrap shrink-0">
                <Upload className="h-3.5 w-3.5 text-[#9E771E]" />
                <span className="truncate max-w-[140px]">
                  {certFile ? certFile.fileName : 'Pilih Sertifikat'}
                </span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,application/pdf"
                  onChange={(e) => void handlePickCertFile(e)}
                  className="sr-only"
                />
              </label>
            </div>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              Format PNG, JPG, WebP, atau PDF · Maks. 500 KB per sertifikat (batas Firestore Spark)
            </span>
            <button
              type="button"
              onClick={handleAddCert}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2240] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#173056] whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5 text-[#D8B565]" />
              <span>Tambah Sertifikat</span>
            </button>
          </div>
        </div>

        {docs.trainingCertificates.length > 0 && (
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white overflow-hidden">
            {docs.trainingCertificates.map((cert) => (
              <div
                key={cert.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {cert.mimeType.startsWith('image/') ? (
                    <img
                      src={cert.dataUrl}
                      alt={cert.name}
                      className="h-10 w-14 rounded-md object-cover border border-slate-200 shrink-0"
                    />
                  ) : (
                    <div className="h-10 w-14 rounded-md border border-slate-200 bg-slate-50 flex items-center justify-center shrink-0">
                      <FileText className="h-4 w-4 text-[#9E771E]" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#0F2240] truncate">{cert.name}</p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {cert.jp ? `${cert.jp} · ` : ''}
                      {cert.fileName}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => downloadDataUrl(cert.dataUrl, cert.fileName)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#0F2240] hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    <Download className="h-3 w-3 text-[#9E771E]" />
                    <span>Unduh</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDocs((prev) => ({
                        ...prev,
                        trainingCertificates: prev.trainingCertificates.filter((c) => c.id !== cert.id),
                      }))
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-medium text-rose-700 hover:bg-rose-100 whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Hapus</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Save bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-slate-200">
        <p className="text-[11px] text-slate-500">
          {mode === 'onboarding' && !allRequiredReady
            ? 'Unggah Ijazah, KTP, dan Foto Background Merah terlebih dahulu untuk membuka akses aplikasi.'
            : 'Dokumen pribadi disimpan dengan pembatasan akses dan tidak ditampilkan ke publik.'}
        </p>
        <button
          type="button"
          disabled={saving || (mode === 'onboarding' && !allRequiredReady)}
          onClick={() => void handleSave()}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0F2240] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#173056] disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
        >
          <Save className="h-3.5 w-3.5 text-[#D8B565]" />
          <span>
            {saving
              ? 'Menyimpan...'
              : mode === 'onboarding'
                ? 'Simpan & Masuk Aplikasi'
                : 'Simpan Dokumen'}
          </span>
        </button>
      </div>
    </div>
  );
};
