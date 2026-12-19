import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Award,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  FolderDown,
  RefreshCw,
  X,
  XCircle,
} from 'lucide-react';
import { ParticipantDocuments, UploadedDocFile } from '../types/gcc';
import { apiRequest, downloadProtectedFile, formatDateID } from '../services/api';
import { dataUrlToBlob, sanitizeSegment } from '../utils/documentArchive';
import { Modal, useToast } from './ui';

interface DocsPayload {
  owner: {
    id: string;
    userId: string;
    fullName: string;
    email: string;
    schoolOrigin: string;
    major: string;
    graduationYear: number;
  };
  documents: ParticipantDocuments;
  requiredDocsComplete: boolean;
}

interface SlotDef {
  key: keyof Omit<ParticipantDocuments, 'trainingCertificates'>;
  label: string;
  required: boolean;
}

interface PreviewTarget {
  docKey: string;
  label: string;
  fileName: string;
  mimeType: string;
  objectUrl: string;
}

const SLOTS: SlotDef[] = [
  { key: 'ijazah', label: 'Ijazah', required: true },
  { key: 'ktp', label: 'KTP', required: true },
  { key: 'fotoMerah', label: 'Foto Background Merah', required: true },
  { key: 'bpjsKesehatan', label: 'BPJS Kesehatan', required: false },
  { key: 'bpjsKetenagakerjaan', label: 'BPJS Ketenagakerjaan', required: false },
  { key: 'npwp', label: 'NPWP', required: false },
];

export const AdminParticipantDocsModal: React.FC<{
  profileId: string | null;
  participantName?: string;
  onClose: () => void;
}> = ({ profileId, participantName, onClose }) => {
  const { pushToast } = useToast();
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [payload, setPayload] = useState<DocsPayload | null>(null);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [zipBusy, setZipBusy] = useState(false);
  const [preview, setPreview] = useState<PreviewTarget | null>(null);

  const clearPreview = () => {
    setPreview((prev) => {
      if (prev?.objectUrl) URL.revokeObjectURL(prev.objectUrl);
      return null;
    });
  };

  useEffect(() => {
    return () => {
      setPreview((prev) => {
        if (prev?.objectUrl) URL.revokeObjectURL(prev.objectUrl);
        return null;
      });
    };
  }, []);

  const fetchDocuments = async (id: string) => {
    setLoading(true);
    setLoadError(null);
    clearPreview();
    try {
      const res = await apiRequest<DocsPayload>(`/api/profiles/${encodeURIComponent(id)}/documents`);
      setPayload(res);
    } catch (err: any) {
      setPayload(null);
      setLoadError(err?.message || 'Gagal memuat berkas peserta.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!profileId) {
      setPayload(null);
      setLoadError(null);
      clearPreview();
      return;
    }
    void fetchDocuments(profileId);
  }, [profileId]);

  const handleClose = () => {
    clearPreview();
    onClose();
  };

  const handlePreview = (docKey: string, label: string, file: UploadedDocFile) => {
    const blob = dataUrlToBlob(file.dataUrl);
    if (!blob) {
      pushToast('Format file tidak dapat dipratinjau secara langsung.', 'warning');
      return;
    }
    clearPreview();
    const objectUrl = URL.createObjectURL(blob);
    setPreview({
      docKey,
      label,
      fileName: file.fileName || label,
      mimeType: blob.type || file.mimeType,
      objectUrl,
    });
  };

  const handleDownloadOne = async (docKey: string, fileName: string, label?: string) => {
    if (!profileId) return;
    setDownloadingKey(docKey);
    try {
      const savedName = await downloadProtectedFile(
        `/api/admin/profiles/${encodeURIComponent(profileId)}/documents/file/${encodeURIComponent(docKey)}`,
        fileName || undefined,
      );
      pushToast(`Berhasil mengunduh ${label || savedName}.`, 'success');
    } catch (err: any) {
      pushToast(err?.message || 'Gagal mengunduh dokumen.', 'error');
    } finally {
      setDownloadingKey(null);
    }
  };

  const handleDownloadZip = async () => {
    if (!payload || !profileId) return;
    const safeName = sanitizeSegment(payload.owner.fullName, 'peserta', 40);
    setZipBusy(true);
    try {
      const savedName = await downloadProtectedFile(
        `/api/admin/profiles/${encodeURIComponent(profileId)}/documents/zip`,
        `berkas-${safeName}.zip`,
      );
      pushToast(`Arsip ${savedName} berhasil diunduh.`, 'success');
    } catch (err: any) {
      pushToast(err?.message || 'Gagal mengunduh arsip berkas peserta.', 'error');
    } finally {
      setZipBusy(false);
    }
  };

  const totalUploaded = payload
    ? SLOTS.filter((s) => Boolean((payload.documents[s.key] as UploadedDocFile | null)?.dataUrl)).length
      + (payload.documents.trainingCertificates?.filter((c) => Boolean(c?.dataUrl)).length || 0)
    : 0;

  return (
    <Modal
      open={Boolean(profileId)}
      onClose={handleClose}
      title={`Berkas Unggahan: ${payload?.owner.fullName || participantName || 'Peserta'}`}
      subtitle={
        payload
          ? `${payload.owner.schoolOrigin} · ${payload.owner.major} (${payload.owner.graduationYear}) · ${totalUploaded} berkas diunggah`
          : loadError
            ? 'Gagal memuat daftar dokumen unggahan peserta.'
            : 'Memuat daftar dokumen unggahan peserta...'
      }
      size="lg"
    >
      {loading ? (
        <div className="py-12 text-center text-xs text-slate-500">Memuat dokumen peserta...</div>
      ) : loadError || !payload ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-5 py-8 text-center space-y-3">
          <AlertCircle className="h-6 w-6 text-rose-600 mx-auto" />
          <p className="text-xs font-medium text-rose-800">{loadError || 'Data dokumen tidak tersedia.'}</p>
          {profileId && (
            <button
              type="button"
              onClick={() => void fetchDocuments(profileId)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Coba Lagi</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          {/* Header summary & single-ZIP bulk download */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:flex-nowrap justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
            <div className="min-w-0 flex-1 text-xs text-slate-600">
              Dokumen Wajib:{' '}
              <strong className={payload.requiredDocsComplete ? 'text-emerald-700' : 'text-amber-700'}>
                {payload.requiredDocsComplete ? 'Lengkap (Ijazah, KTP, Foto Merah)' : 'Belum Lengkap'}
              </strong>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Unduh satu per satu atau sekaligus dalam satu file ZIP. Semua unduhan tercatat di Audit Log.
              </p>
            </div>
            <button
              type="button"
              disabled={zipBusy || totalUploaded === 0}
              onClick={() => void handleDownloadZip()}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0F2240] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#173056] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <FolderDown className="h-3.5 w-3.5 text-[#D8B565]" />
              <span>{zipBusy ? 'Menyiapkan ZIP...' : `Unduh Semua ZIP (${totalUploaded})`}</span>
            </button>
          </div>

          {/* Inline Safe Preview Panel (Image or PDF via Blob URL) */}
          {preview && (
            <div className="rounded-xl border border-[#C59A3D]/40 bg-[#F8FAFC] overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2.5">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#0F2240] truncate">
                    Pratinjau: {preview.label}
                  </p>
                  <p className="text-[11px] text-slate-500 truncate">{preview.fileName}</p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={downloadingKey === preview.docKey}
                    onClick={() => void handleDownloadOne(preview.docKey, preview.fileName, preview.label)}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#C59A3D] px-2.5 py-1.5 text-[11px] font-semibold text-[#091529] hover:bg-[#D8B565] disabled:opacity-60 whitespace-nowrap"
                  >
                    <Download className="h-3 w-3" />
                    <span>{downloadingKey === preview.docKey ? 'Mengunduh...' : 'Unduh File'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={clearPreview}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                    aria-label="Tutup pratinjau dokumen"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>Tutup</span>
                  </button>
                </div>
              </div>
              <div className="p-3 flex justify-center bg-slate-100/80">
                {preview.mimeType.startsWith('image/') ? (
                  <img
                    src={preview.objectUrl}
                    alt={`Pratinjau ${preview.label}`}
                    className="max-h-[420px] w-auto rounded-lg border border-slate-200 bg-white object-contain"
                  />
                ) : (
                  <iframe
                    src={preview.objectUrl}
                    title={`Pratinjau PDF ${preview.label}`}
                    className="w-full h-[420px] rounded-lg border border-slate-200 bg-white"
                  />
                )}
              </div>
            </div>
          )}

          {/* Required & Optional Document Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {SLOTS.map((slot) => {
              const file = payload.documents[slot.key] as UploadedDocFile | null | undefined;
              const isImage = Boolean(file?.mimeType?.startsWith('image/'));
              return (
                <div
                  key={slot.key}
                  className={`rounded-xl border p-3.5 flex flex-col justify-between gap-3 ${
                    file ? 'border-emerald-200 bg-white' : 'border-slate-200 bg-slate-50/70'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#0F2240]">
                        {slot.label}
                        {slot.required && <span className="ml-1 text-rose-600">*</span>}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {slot.required ? 'Wajib' : 'Opsional'}
                      </p>
                    </div>
                    {file ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                    ) : (
                      <XCircle className="h-4 w-4 text-slate-300 shrink-0" />
                    )}
                  </div>

                  {file ? (
                    <>
                      {isImage ? (
                        <button
                          type="button"
                          onClick={() => handlePreview(slot.key, slot.label, file)}
                          className="block w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-50 hover:border-[#C59A3D] transition-colors"
                          aria-label={`Pratinjau ${slot.label}`}
                        >
                          <img
                            src={file.dataUrl}
                            alt={slot.label}
                            className={`h-28 w-full object-cover ${
                              slot.key === 'fotoMerah' ? 'object-top' : 'object-center'
                            }`}
                          />
                        </button>
                      ) : (
                        <div className="flex h-28 flex-col items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 text-center">
                          <FileText className="h-6 w-6 text-[#9E771E] shrink-0" />
                          <p className="w-full text-[11px] font-medium text-[#0F2240] truncate">{file.fileName}</p>
                        </div>
                      )}
                      <div className="space-y-2">
                        <p className="text-[10px] text-slate-400 truncate">
                          Diunggah: {formatDateID(file.uploadedAt)}
                        </p>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handlePreview(slot.key, slot.label, file)}
                            className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#0F2240] hover:bg-slate-50 whitespace-nowrap"
                            aria-label={`Lihat ${slot.label} milik ${payload.owner.fullName}`}
                          >
                            <Eye className="h-3 w-3 text-[#0F2240]" />
                            <span>Lihat</span>
                          </button>
                          <button
                            type="button"
                            disabled={downloadingKey === slot.key}
                            onClick={() => void handleDownloadOne(slot.key, file.fileName, slot.label)}
                            className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-[#C59A3D] px-2.5 py-1.5 text-[11px] font-semibold text-[#091529] hover:bg-[#D8B565] disabled:opacity-60 whitespace-nowrap"
                            aria-label={`Unduh ${slot.label} milik ${payload.owner.fullName}`}
                          >
                            <Download className="h-3 w-3" />
                            <span>{downloadingKey === slot.key ? '...' : 'Unduh'}</span>
                          </button>
                        </div>
                      </div>
                    </>
                  ) : (
                    <p className="py-5 text-center text-[11px] text-slate-400">Belum diunggah</p>
                  )}
                </div>
              );
            })}
          </div>

          {/* Training Certificates */}
          <div className="space-y-2.5 border-t border-slate-200 pt-4">
            <h4 className="text-xs font-semibold text-[#0F2240] inline-flex items-center gap-1.5">
              <Award className="h-4 w-4 text-[#9E771E]" />
              <span>Sertifikat Pelatihan ({payload.documents.trainingCertificates?.length || 0})</span>
            </h4>
            {(!payload.documents.trainingCertificates || payload.documents.trainingCertificates.length === 0) ? (
              <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 py-5 text-center text-xs text-slate-400">
                Belum ada sertifikat pelatihan tambahan yang diunggah peserta.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
                {payload.documents.trainingCertificates.map((cert) => (
                  <div key={cert.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#0F2240]">{cert.name}</p>
                      <p className="text-[11px] text-slate-500">
                        {cert.jp ? `${cert.jp} · ` : ''}
                        {cert.fileName} · {formatDateID(cert.uploadedAt)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handlePreview(`cert-${cert.id}`, cert.name, cert)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#0F2240] hover:bg-slate-50 whitespace-nowrap"
                        aria-label={`Lihat sertifikat ${cert.name}`}
                      >
                        <Eye className="h-3 w-3 text-[#0F2240]" />
                        <span>Lihat</span>
                      </button>
                      <button
                        type="button"
                        disabled={downloadingKey === `cert-${cert.id}`}
                        onClick={() => void handleDownloadOne(`cert-${cert.id}`, cert.fileName, cert.name)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#C59A3D] px-3 py-1.5 text-[11px] font-semibold text-[#091529] hover:bg-[#D8B565] disabled:opacity-60 whitespace-nowrap"
                        aria-label={`Unduh sertifikat ${cert.name}`}
                      >
                        <Download className="h-3 w-3" />
                        <span>{downloadingKey === `cert-${cert.id}` ? 'Mengunduh...' : 'Unduh'}</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
};
