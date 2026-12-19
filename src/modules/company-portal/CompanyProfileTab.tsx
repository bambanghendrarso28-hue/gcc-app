import React, { useEffect, useState } from 'react';
import {
  Building2,
  Download,
  FileText,
  ImagePlus,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { CompanyContact, CompanyLegalityDoc, CompanyPartner, SafeUser } from '../../types/gcc';
import {
  apiRequest,
  downloadDataUrl,
  formatDateID,
  formatPhoneID,
  readDocumentAsDataUrl,
  readFileAsDataUrl,
} from '../../services/api';
import { ConfirmModal, Modal, ModuleSkeleton, useToast } from '../../components/ui';

export const CompanyProfileTab: React.FC<{
  companyId: string;
  user: SafeUser;
  canEdit: boolean;
  onCompanyUpdated: (comp: CompanyPartner) => void;
}> = ({ companyId, user, canEdit, onCompanyUpdated }) => {
  const { pushToast } = useToast();
  const [company, setCompany] = useState<CompanyPartner | null>(null);
  const [contacts, setContacts] = useState<CompanyContact[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [compSkills, setCompSkills] = useState('');

  // Contact modal
  const [contactOpen, setContactOpen] = useState(false);
  const [contactForm, setContactForm] = useState({ name: '', position: 'HRD', email: '', phone: '', isPrimary: false });

  // Legality upload modal
  const [docOpen, setDocOpen] = useState(false);
  const [docForm, setDocForm] = useState<{
    docType: CompanyLegalityDoc['docType'];
    label: string;
    file: { fileName: string; mimeType: string; dataUrl: string; uploadedAt: string } | null;
  }>({ docType: 'NIB / SIUP', label: '', file: null });
  const [deleteDocId, setDeleteDocId] = useState<string | null>(null);

  const isAdmin = user.role === 'super_admin' || user.role === 'admin_bkk';

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ company: CompanyPartner; contacts: CompanyContact[] }>(
        `/api/company-portal/profile?companyId=${encodeURIComponent(companyId)}`,
      );
      setCompany(res.company);
      setContacts(res.contacts || []);
      setCompSkills((res.company.requiredCompetencies || []).join(', '));
    } catch (e: any) {
      pushToast(e.message || 'Gagal memuat profil perusahaan.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [companyId]);

  const handleImagePick = async (field: 'logoDataUrl' | 'bannerDataUrl', e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !company) return;
    try {
      const url = await readFileAsDataUrl(file);
      setCompany({ ...company, [field]: url });
      pushToast(`${field === 'logoDataUrl' ? 'Logo' : 'Banner'} siap disimpan.`);
    } catch (err: any) {
      pushToast(err.message, 'error');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!company) return;
    setSaving(true);
    try {
      const updated = await apiRequest<CompanyPartner>(
        `/api/company-portal/profile?companyId=${encodeURIComponent(companyId)}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            ...company,
            companyId,
            requiredCompetencies: compSkills.split(',').map((s) => s.trim()).filter(Boolean),
          }),
        },
      );
      setCompany(updated);
      onCompanyUpdated(updated);
      pushToast('Profil perusahaan berhasil diperbarui.');
    } catch (err: any) {
      pushToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest(`/api/company-portal/contacts?companyId=${encodeURIComponent(companyId)}`, {
        method: 'POST',
        body: JSON.stringify({ ...contactForm, companyId }),
      });
      pushToast('Kontak HRD/PIC ditambahkan.');
      setContactOpen(false);
      setContactForm({ name: '', position: 'HRD', email: '', phone: '', isPrimary: false });
      await load();
    } catch (err: any) {
      pushToast(err.message, 'error');
    }
  };

  const handleDeleteContact = async (id: string) => {
    try {
      await apiRequest(`/api/company-portal/contacts/${id}?companyId=${encodeURIComponent(companyId)}`, {
        method: 'DELETE',
      });
      pushToast('Kontak PIC dihapus.');
      await load();
    } catch (err: any) {
      pushToast(err.message, 'error');
    }
  };

  const handleUploadLegality = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docForm.file) {
      pushToast('Pilih berkas dokumen legalitas terlebih dahulu.', 'warning');
      return;
    }
    try {
      await apiRequest(`/api/company-portal/legality?companyId=${encodeURIComponent(companyId)}`, {
        method: 'POST',
        body: JSON.stringify({ ...docForm, companyId }),
      });
      pushToast('Dokumen legalitas berhasil diunggah.');
      setDocOpen(false);
      setDocForm({ docType: 'NIB / SIUP', label: '', file: null });
      await load();
    } catch (err: any) {
      pushToast(err.message, 'error');
    }
  };

  const handleDownloadLegality = async (docId: string) => {
    try {
      const full = await apiRequest<CompanyLegalityDoc>(
        `/api/company-portal/legality/${docId}/download?companyId=${encodeURIComponent(companyId)}`,
      );
      downloadDataUrl(full.dataUrl, full.fileName);
    } catch (err: any) {
      pushToast(err.message, 'error');
    }
  };

  const handleDeleteLegality = async () => {
    if (!deleteDocId) return;
    try {
      await apiRequest(`/api/company-portal/legality/${deleteDocId}?companyId=${encodeURIComponent(companyId)}`, {
        method: 'DELETE',
      });
      pushToast('Dokumen legalitas dihapus.');
      setDeleteDocId(null);
      await load();
    } catch (err: any) {
      pushToast(err.message, 'error');
    }
  };

  if (loading || !company) return <ModuleSkeleton />;

  return (
    <div className="space-y-6">
      {/* Banner & Logo Header */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="relative h-36 sm:h-44 bg-[#0F2240]">
          {company.bannerDataUrl && (
            <img src={company.bannerDataUrl} alt="Banner perusahaan" className="h-full w-full object-cover" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#0F2240]/75 to-transparent" />
          {canEdit && (
            <label className="absolute right-4 bottom-3 inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-white/95 px-3 py-1.5 text-[11px] font-semibold text-[#0F2240] hover:bg-white">
              <ImagePlus className="h-3.5 w-3.5 text-[#9E771E]" />
              <span>Ubah Banner</span>
              <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => void handleImagePick('bannerDataUrl', e)} />
            </label>
          )}
        </div>
        <div className="px-6 pb-5 pt-3 flex flex-col sm:flex-row sm:items-end justify-between gap-4 -mt-10 relative">
          <div className="flex items-end gap-4">
            <div className="h-20 w-20 rounded-xl border-2 border-white bg-[#F4F6F9] shadow-sm overflow-hidden flex items-center justify-center shrink-0">
              {company.logoDataUrl ? (
                <img src={company.logoDataUrl} alt={company.name} className="h-full w-full object-cover" />
              ) : (
                <Building2 className="h-8 w-8 text-[#0F2240]" />
              )}
            </div>
            <div className="pt-8">
              <h2 className="font-display text-lg font-bold text-[#0F2240]">{company.name}</h2>
              <p className="text-xs text-slate-600">{company.industry} · {company.city}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className={`font-semibold ${company.status === 'verified' ? 'text-emerald-700' : company.status === 'suspended' ? 'text-rose-700' : 'text-amber-700'}`}>
              Verifikasi: {company.status === 'verified' ? 'Terverifikasi' : company.status === 'suspended' ? 'Ditangguhkan' : 'Menunggu BKK'}
            </span>
            <span className="text-slate-300">|</span>
            <span className="font-semibold text-[#0F2240]">
              Kemitraan: {company.partnershipStatus || (company.status === 'verified' ? 'Aktif' : 'Dalam Pengajuan')}
            </span>
            {canEdit && (
              <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-[#0F2240] hover:bg-slate-50">
                <Upload className="h-3 w-3" />
                <span>Logo</span>
                <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => void handleImagePick('logoDataUrl', e)} />
              </label>
            )}
          </div>
        </div>
      </div>

      {/* Main Profile Form */}
      <form onSubmit={handleSave} className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h3 className="text-sm font-semibold text-[#0F2240]">Identitas & Informasi Perusahaan</h3>
          {canEdit && (
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white hover:bg-[#173056] disabled:opacity-60"
            >
              <Save className="h-3.5 w-3.5 text-[#D8B565]" />
              <span>{saving ? 'Menyimpan...' : 'Simpan Profil'}</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="text-xs font-medium text-slate-700">Nama Perusahaan *</label>
            <input disabled={!canEdit} required value={company.name} onChange={(e) => setCompany({ ...company, name: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm disabled:bg-slate-50" />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">Bidang Usaha / Industri *</label>
            <input disabled={!canEdit} required value={company.industry} onChange={(e) => setCompany({ ...company, industry: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm disabled:bg-slate-50" />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">Kota / Kabupaten</label>
            <input disabled={!canEdit} value={company.city} onChange={(e) => setCompany({ ...company, city: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm disabled:bg-slate-50" />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">Website Resmi</label>
            <input disabled={!canEdit} value={company.website || ''} onChange={(e) => setCompany({ ...company, website: e.target.value })} placeholder="https://perusahaan.co.id" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm disabled:bg-slate-50" />
          </div>
          <div className="md:col-span-2">
            <label className="text-xs font-medium text-slate-700">Alamat Lengkap</label>
            <input disabled={!canEdit} value={company.address || ''} onChange={(e) => setCompany({ ...company, address: e.target.value })} placeholder="Kawasan Industri / Jalan, Kecamatan, Kabupaten" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm disabled:bg-slate-50" />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">Nama HRD / PIC Utama</label>
            <input disabled={!canEdit} value={company.contactName} onChange={(e) => setCompany({ ...company, contactName: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm disabled:bg-slate-50" />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">Jabatan PIC</label>
            <input disabled={!canEdit} value={company.picPosition || ''} onChange={(e) => setCompany({ ...company, picPosition: e.target.value })} placeholder="HRD Manager" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm disabled:bg-slate-50" />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">Email HRD / PIC</label>
            <input disabled={!canEdit} type="email" value={company.contactEmail} onChange={(e) => setCompany({ ...company, contactEmail: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm disabled:bg-slate-50" />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">Telepon / WhatsApp HRD</label>
            <input disabled={!canEdit} value={company.contactPhone} onChange={(e) => setCompany({ ...company, contactPhone: formatPhoneID(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm disabled:bg-slate-50" />
          </div>
          {isAdmin && (
            <>
              <div>
                <label className="text-xs font-medium text-slate-700">Status Verifikasi (Admin BKK)</label>
                <select value={company.status} onChange={(e) => setCompany({ ...company, status: e.target.value as CompanyPartner['status'] })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white">
                  <option value="pending">pending (Menunggu)</option>
                  <option value="verified">verified (Terverifikasi)</option>
                  <option value="suspended">suspended (Ditangguhkan)</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700">Status Kemitraan (Admin BKK)</label>
                <select value={company.partnershipStatus || 'Aktif'} onChange={(e) => setCompany({ ...company, partnershipStatus: e.target.value as CompanyPartner['partnershipStatus'] })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white">
                  <option value="Dalam Pengajuan">Dalam Pengajuan</option>
                  <option value="Aktif">Aktif</option>
                  <option value="Perpanjangan">Perpanjangan</option>
                  <option value="Berakhir">Berakhir</option>
                  <option value="Nonaktif">Nonaktif</option>
                </select>
              </div>
            </>
          )}
          <div className="md:col-span-2">
            <label className="text-xs font-medium text-slate-700">Kompetensi Prioritas (pisahkan koma)</label>
            <input disabled={!canEdit} value={compSkills} onChange={(e) => setCompSkills(e.target.value)} placeholder="K3 Industri, Quality Control, Microsoft Excel" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm disabled:bg-slate-50" />
          </div>
          <div className="md:col-span-2">
            <label className="text-xs font-medium text-slate-700">Deskripsi Perusahaan</label>
            <textarea disabled={!canEdit} rows={3} value={company.description} onChange={(e) => setCompany({ ...company, description: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm disabled:bg-slate-50" />
          </div>
        </div>
      </form>

      {/* Contacts & Legality Docs Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#0F2240]">Kontak HRD / PIC Perusahaan</h3>
            {canEdit && (
              <button type="button" onClick={() => setContactOpen(true)} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-medium text-[#0F2240] hover:bg-slate-50">
                <Plus className="h-3 w-3" />
                <span>Tambah PIC</span>
              </button>
            )}
          </div>
          {contacts.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">Belum ada daftar kontak PIC tambahan.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {contacts.map((ct) => (
                <li key={ct.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#0F2240] truncate">
                      {ct.name} {ct.isPrimary && <span className="text-[#9E771E] font-medium">(Utama)</span>}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">{ct.position} · {ct.email} · {ct.phone || '-'}</p>
                  </div>
                  {canEdit && (
                    <button type="button" onClick={() => void handleDeleteContact(ct.id)} className="rounded p-1.5 text-rose-700 hover:bg-rose-50" title="Hapus PIC">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#0F2240] inline-flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-[#C59A3D]" />
              <span>Dokumen Legalitas Perusahaan</span>
            </h3>
            {canEdit && (
              <button type="button" onClick={() => setDocOpen(true)} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-medium text-[#0F2240] hover:bg-slate-50">
                <Upload className="h-3 w-3" />
                <span>Unggah</span>
              </button>
            )}
          </div>
          {(company.legalityDocs || []).length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">Belum ada dokumen legalitas (NIB/SIUP/NPWP/Akta).</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {(company.legalityDocs || []).map((d) => (
                <li key={d.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FileText className="h-4 w-4 text-[#0F2240] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#0F2240] truncate">{d.label}</p>
                      <p className="text-[11px] text-slate-500 truncate">{d.docType} · {formatDateID(d.uploadedAt)}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button type="button" onClick={() => void handleDownloadLegality(d.id)} className="rounded p-1.5 text-[#0F2240] hover:bg-slate-100" title="Unduh">
                      <Download className="h-3.5 w-3.5" />
                    </button>
                    {canEdit && (
                      <button type="button" onClick={() => setDeleteDocId(d.id)} className="rounded p-1.5 text-rose-700 hover:bg-rose-50" title="Hapus">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Add PIC Modal */}
      <Modal open={contactOpen} onClose={() => setContactOpen(false)} title="Tambah Kontak HRD / PIC">
        <form onSubmit={handleAddContact} className="space-y-3">
          <div><label className="text-xs font-medium text-slate-700">Nama Lengkap *</label><input required value={contactForm.name} onChange={(e) => setContactForm({ ...contactForm, name: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          <div><label className="text-xs font-medium text-slate-700">Jabatan</label><input value={contactForm.position} onChange={(e) => setContactForm({ ...contactForm, position: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-xs font-medium text-slate-700">Email *</label><input required type="email" value={contactForm.email} onChange={(e) => setContactForm({ ...contactForm, email: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
            <div><label className="text-xs font-medium text-slate-700">No. Telepon</label><input value={contactForm.phone} onChange={(e) => setContactForm({ ...contactForm, phone: formatPhoneID(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input type="checkbox" checked={contactForm.isPrimary} onChange={(e) => setContactForm({ ...contactForm, isPrimary: e.target.checked })} />
            <span>Jadikan sebagai kontak utama perusahaan</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setContactOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs">Batal</button>
            <button type="submit" className="rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white">Simpan</button>
          </div>
        </form>
      </Modal>

      {/* Upload Legality Modal */}
      <Modal open={docOpen} onClose={() => setDocOpen(false)} title="Unggah Dokumen Legalitas">
        <form onSubmit={handleUploadLegality} className="space-y-3">
          <div>
            <label className="text-xs font-medium text-slate-700">Jenis Dokumen *</label>
            <select value={docForm.docType} onChange={(e) => setDocForm({ ...docForm, docType: e.target.value as CompanyLegalityDoc['docType'] })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white">
              <option>NIB / SIUP</option>
              <option>NPWP Perusahaan</option>
              <option>Akta Pendirian</option>
              <option>Surat Domisili</option>
              <option>MoU</option>
              <option>Lainnya</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">Label / Keterangan Dokumen</label>
            <input value={docForm.label} onChange={(e) => setDocForm({ ...docForm, label: e.target.value })} placeholder="Contoh: NIB Tahun 2026" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">File (PDF / PNG / JPG / WebP · maks. 500 KB) *</label>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,application/pdf"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                void readDocumentAsDataUrl(f, { imageOnly: false })
                  .then((parsed) => setDocForm((prev) => ({ ...prev, file: parsed })))
                  .catch((err) => pushToast(err.message, 'error'));
              }}
              className="mt-1 block w-full text-xs text-slate-600"
            />
            {docForm.file && <p className="mt-1 text-[11px] text-emerald-700">Siap diunggah: {docForm.file.fileName}</p>}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setDocOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs">Batal</button>
            <button type="submit" className="rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white">Unggah Dokumen</button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteDocId)}
        title="Hapus Dokumen Legalitas?"
        description="Dokumen akan dihapus dari profil perusahaan dan tercatat pada audit log."
        onCancel={() => setDeleteDocId(null)}
        onConfirm={() => void handleDeleteLegality()}
      />
    </div>
  );
};
