import React, { useEffect, useState } from 'react';
import { jsPDF } from 'jspdf';
import { Download, ExternalLink, FileSpreadsheet, FolderDown, FolderOpen, Plus, Printer, Save, Trash2, Upload } from 'lucide-react';
import { CareerProfile, PortfolioItem, SafeUser } from '../types/gcc';
import { apiRequest, downloadProtectedFile, exportWorkbookToExcel, formatPhoneID, readFileAsDataUrl } from '../services/api';
import { sanitizeSegment } from '../utils/documentArchive';
import { ConfirmModal, DataTable, EmptyState, Modal, SectionHeader, useToast } from '../components/ui';
import { ParticipantDocumentsSection } from '../components/ParticipantDocumentsSection';
import { AdminParticipantDocsModal } from '../components/AdminParticipantDocsModal';
import { DEFAULT_SCHOOL_ORIGIN, SchoolOriginField } from '../components/SchoolOriginField';

// ---------------------------------------------------------------------------
// Module 1: Career Center & Profil Karier Peserta (Directory for Admin + Self-Edit Form)
// ---------------------------------------------------------------------------
export const CareerProfileModule: React.FC<{ user: SafeUser }> = ({ user }) => {
  const { pushToast } = useToast();
  const isStaff = user.role === 'super_admin' || user.role === 'admin_bkk' || user.role === 'konselor';
  const canDownloadDocs = user.role === 'super_admin' || user.role === 'admin_bkk';
  const [tab, setTab] = useState<'self' | 'directory'>(isStaff ? 'directory' : 'self');
  const [directory, setDirectory] = useState<CareerProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CareerProfile | null>(null);
  const [docsTarget, setDocsTarget] = useState<{ id: string; name: string } | null>(null);
  const [quickZipId, setQuickZipId] = useState<string | null>(null);
  const [skillInput, setSkillInput] = useState('');
  const [profile, setProfile] = useState<CareerProfile | null>(null);
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);

  // Admin add participant modal
  const [addOpen, setAddOpen] = useState(false);
  const [newRow, setNewRow] = useState({ fullName: '', email: '', phone: '', graduationYear: new Date().getFullYear(), schoolOrigin: 'SMA Negeri 1 Subah', major: 'MIPA', employmentStatus: 'Mencari Kerja' });

  const loadSelf = async () => {
    const p = await apiRequest<CareerProfile>('/api/profiles/me');
    setProfile(p);
    setDirty(false);
  };
  const loadDir = async () => {
    const res = await apiRequest<{ items: CareerProfile[] }>('/api/profiles?pageSize=100');
    setDirectory(res.items || []);
  };

  useEffect(() => {
    void (async () => {
      setLoading(true);
      try {
        if (isStaff) await loadDir();
        await loadSelf();
      } catch (e: any) { pushToast(e.message, 'error'); }
      finally { setLoading(false); }
    })();
  }, [isStaff]);

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (dirty) { e.preventDefault(); e.returnValue = ''; }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  const patch = (partial: Partial<CareerProfile>) => {
    setProfile((prev) => (prev ? { ...prev, ...partial } : prev));
    setDirty(true);
  };

  const handlePhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const url = await readFileAsDataUrl(file);
      patch({ photoDataUrl: url });
      pushToast('Foto profil siap disimpan.');
    } catch (err: any) { pushToast(err.message, 'error'); }
  };

  const handleSave = async () => {
    if (!profile) return;
    if (!profile.fullName.trim() || !profile.email.trim()) {
      pushToast('Nama lengkap dan email wajib diisi.', 'warning');
      return;
    }
    if (!profile.schoolOrigin.trim()) {
      pushToast('Asal sekolah wajib diisi.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const updated = await apiRequest<CareerProfile>('/api/profiles/me', {
        method: 'PUT',
        body: JSON.stringify(profile),
      });
      setProfile(updated);
      setDirty(false);
      pushToast(`Profil karier tersimpan (kelengkapan ${updated.completionScore}%).`);
    } catch (e: any) { pushToast(e.message, 'error'); }
    finally { setBusy(false); }
  };

  const handleAddParticipant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRow.schoolOrigin.trim()) {
      pushToast('Asal sekolah wajib diisi.', 'warning');
      return;
    }
    try {
      await apiRequest('/api/profiles', { method: 'POST', body: JSON.stringify(newRow) });
      pushToast('Peserta/alumni baru berhasil ditambahkan.');
      setAddOpen(false);
      setNewRow({ fullName: '', email: '', phone: '', graduationYear: new Date().getFullYear(), schoolOrigin: DEFAULT_SCHOOL_ORIGIN, major: 'MIPA', employmentStatus: 'Mencari Kerja' });
      await loadDir();
    } catch (e: any) { pushToast(e.message, 'error'); }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiRequest(`/api/profiles/${deleteTarget.id}`, { method: 'DELETE' });
      pushToast('Profil berhasil dihapus.');
      setDeleteTarget(null);
      await loadDir();
    } catch (e: any) { pushToast(e.message, 'error'); }
  };

  const handleExportParticipantsExcel = async () => {
    setExportBusy(true);
    try {
      const res = await apiRequest<{ rows: Record<string, any>[] }>('/api/admin/exports/participants');
      await exportWorkbookToExcel('gcc-data-peserta-dan-dokumen.xlsx', [
        { name: 'Data Peserta', rows: res.rows || [] },
      ]);
      pushToast('File Excel data peserta & status dokumen berhasil diunduh.', 'success');
    } catch (e: any) {
      pushToast(e.message || 'Gagal mengekspor Excel data peserta.', 'error');
    } finally {
      setExportBusy(false);
    }
  };

  const handleQuickDownloadZip = async (row: CareerProfile) => {
    setQuickZipId(row.id);
    try {
      const safeName = sanitizeSegment(row.fullName, 'peserta', 40);
      const savedName = await downloadProtectedFile(
        `/api/admin/profiles/${encodeURIComponent(row.id)}/documents/zip`,
        `berkas-${safeName}.zip`,
      );
      pushToast(`Arsip ${savedName} berhasil diunduh.`, 'success');
    } catch (e: any) {
      pushToast(e?.message || 'Gagal mengunduh berkas peserta.', 'error');
    } finally {
      setQuickZipId(null);
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Career Center & Profil Karier"
        subtitle={isStaff ? 'Kelola data alumni/peserta, pantau kelengkapan profil, serta unduh berkas yang diunggah peserta.' : 'Lengkapi identitas, kompetensi, riwayat pendidikan/pengalaman, dan pengaturan privasi Anda.'}
        actions={isStaff && (
          <>
            <div className="flex rounded-lg bg-slate-200/70 p-1">
              <button type="button" onClick={() => setTab('directory')} className={`rounded-md px-3 py-1.5 text-xs font-medium ${tab === 'directory' ? 'bg-white text-[#0F2240] shadow-sm' : 'text-slate-600'}`}>Direktori Peserta</button>
              <button type="button" onClick={() => setTab('self')} className={`rounded-md px-3 py-1.5 text-xs font-medium ${tab === 'self' ? 'bg-white text-[#0F2240] shadow-sm' : 'text-slate-600'}`}>Profil Saya</button>
            </div>
            {tab === 'directory' && (
              <>
                <button
                  type="button"
                  disabled={exportBusy}
                  onClick={() => void handleExportParticipantsExcel()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F2240] hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-[#9E771E]" />
                  <span>{exportBusy ? 'Menyiapkan...' : 'Unduh Excel'}</span>
                </button>
                <button type="button" onClick={() => setAddOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2240] px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0">
                  <Plus className="h-3.5 w-3.5" />
                  <span>Tambah Alumni</span>
                </button>
              </>
            )}
          </>
        )}
      />

      {tab === 'directory' && isStaff ? (
        <DataTable
          data={directory}
          loading={loading}
          searchPlaceholder="Cari nama, sekolah, jurusan, HP..."
          exportFilename="gcc-peserta-alumni.csv"
          onRefresh={() => void loadDir()}
          filterKey="employmentStatus"
          filterOptions={['Mencari Kerja', 'Bekerja', 'Wirausaha', 'Kuliah', 'Pelatihan']}
          columns={[
            { key: 'fullName', label: 'Nama', sortable: true, render: (r) => (<div><p className="font-semibold text-[#0F2240]">{r.fullName}</p><p className="text-[11px] text-slate-500">{r.email}</p></div>) },
            { key: 'schoolOrigin', label: 'Asal Sekolah', render: (r) => `${r.schoolOrigin} (${r.major})` },
            { key: 'graduationYear', label: 'Lulus', align: 'right', sortable: true },
            { key: 'employmentStatus', label: 'Status' },
            {
              key: 'requiredDocsComplete',
              label: 'Dokumen',
              render: (r) => {
                const reqCount = r.docsMeta?.requiredCount ?? (r.requiredDocsComplete ? 3 : 0);
                const optCount = r.docsMeta?.optionalCount ?? 0;
                return (
                  <div className="text-[11px]">
                    <p className={`font-semibold ${reqCount === 3 ? 'text-emerald-700' : 'text-amber-700'}`}>
                      {reqCount}/3 Wajib
                    </p>
                    <p className="text-slate-500">{optCount > 0 ? `+${optCount} tambahan` : 'Belum ada tambahan'}</p>
                  </div>
                );
              },
            },
            { key: 'completionScore', label: 'Profil', align: 'right', render: (r) => `${r.completionScore}%` },
          ]}
          actions={(r) => {
            const totalFiles = (r.docsMeta?.requiredCount ?? 0) + (r.docsMeta?.optionalCount ?? 0);
            return (
              <div className="flex items-center justify-end gap-1.5">
                {canDownloadDocs && (
                  <>
                    <button
                      type="button"
                      onClick={() => setDocsTarget({ id: r.id, name: r.fullName })}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#0F2240] hover:bg-slate-50 whitespace-nowrap shrink-0"
                      title="Lihat & unduh berkas unggahan peserta"
                      aria-label={`Lihat dan unduh berkas ${r.fullName}`}
                    >
                      <FolderOpen className="h-3 w-3 text-[#9E771E]" />
                      <span>{totalFiles > 0 ? `Berkas (${totalFiles})` : 'Berkas'}</span>
                    </button>
                    {totalFiles > 0 && (
                      <button
                        type="button"
                        disabled={quickZipId === r.id}
                        onClick={() => void handleQuickDownloadZip(r)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#C59A3D] px-2.5 py-1.5 text-[11px] font-semibold text-[#091529] hover:bg-[#D8B565] disabled:opacity-60 whitespace-nowrap shrink-0"
                        title={`Unduh semua berkas ${r.fullName} (ZIP)`}
                        aria-label={`Unduh ZIP berkas ${r.fullName}`}
                      >
                        <FolderDown className="h-3 w-3" />
                        <span>{quickZipId === r.id ? '...' : 'ZIP'}</span>
                      </button>
                    )}
                  </>
                )}
                {user.role === 'super_admin' && (
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(r)}
                    className="rounded p-1.5 text-rose-700 hover:bg-rose-50"
                    title="Hapus profil"
                    aria-label={`Hapus profil ${r.fullName}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            );
          }}
        />
      ) : profile ? (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          {/* Stepper */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-[#F8FAFC] px-5 py-3">
            <div className="flex flex-wrap items-center gap-2">
              {[
                { n: 1 as const, label: '1. Identitas & Status' },
                { n: 2 as const, label: '2. Keahlian & Ringkasan' },
                { n: 3 as const, label: '3. Pengalaman & Privasi' },
                { n: 4 as const, label: '4. Dokumen & Sertifikat' },
              ].map((s) => (
                <button
                  key={s.n}
                  type="button"
                  onClick={() => setStep(s.n)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${step === s.n ? 'bg-[#0F2240] text-white' : 'text-slate-600 hover:bg-slate-200/60'}`}
                >
                  {s.label}
                </button>
              ))}
            </div>
            <span className="text-xs font-semibold text-[#9E771E] tabular-nums whitespace-nowrap">Kelengkapan: {profile.completionScore}%</span>
          </div>

          <div className="p-5 sm:p-6 space-y-5">
            {step === 1 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="md:col-span-2 flex items-center gap-4">
                  <div className="h-16 w-16 rounded-xl border border-slate-200 bg-[#F4F6F9] overflow-hidden shrink-0 flex items-center justify-center text-xs font-bold text-[#0F2240]">
                    {profile.photoDataUrl ? <img src={profile.photoDataUrl} alt="Foto profil" className="h-full w-full object-cover" /> : profile.fullName.slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-[#0F2240] hover:bg-slate-50">
                      <Upload className="h-3.5 w-3.5" />
                      <span>Unggah Foto (PNG/JPG/WebP)</span>
                      <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={handlePhoto} />
                    </label>
                    <p className="mt-1 text-[11px] text-slate-500">Maksimal 150 KB (PNG/JPG/WebP). Tampil otomatis pada CV PDF.</p>
                  </div>
                </div>
                <div><label className="text-xs font-medium text-slate-700">Nama Lengkap *</label><input value={profile.fullName} onChange={(e) => patch({ fullName: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
                <div><label className="text-xs font-medium text-slate-700">Email *</label><input type="email" value={profile.email} onChange={(e) => patch({ email: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
                <div><label className="text-xs font-medium text-slate-700">Nomor HP / WhatsApp</label><input value={profile.phone} onChange={(e) => patch({ phone: formatPhoneID(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
                <div>
                  <SchoolOriginField
                    value={profile.schoolOrigin}
                    onChange={(val) => patch({ schoolOrigin: val })}
                    labelClassName="text-xs font-medium text-slate-700"
                    inputClassName="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0F2240] focus:outline-none"
                    required
                  />
                </div>
                <div><label className="text-xs font-medium text-slate-700">Jurusan / Peminatan</label><input value={profile.major} onChange={(e) => patch({ major: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
                <div><label className="text-xs font-medium text-slate-700">Tahun Lulus</label><input type="number" value={profile.graduationYear} onChange={(e) => patch({ graduationYear: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
                <div>
                  <label className="text-xs font-medium text-slate-700">Status Saat Ini</label>
                  <select value={profile.employmentStatus} onChange={(e) => patch({ employmentStatus: e.target.value as CareerProfile['employmentStatus'] })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white">
                    <option>Mencari Kerja</option><option>Bekerja</option><option>Wirausaha</option><option>Kuliah</option><option>Pelatihan</option>
                  </select>
                </div>
                <div><label className="text-xs font-medium text-slate-700">Domisili</label><input value={profile.location} onChange={(e) => patch({ location: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-4">
                <div><label className="text-xs font-medium text-slate-700">Headline Karier</label><input value={profile.headline} onChange={(e) => patch({ headline: e.target.value })} placeholder="Contoh: Lulusan MIPA terampil administrasi data & K3" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
                <div><label className="text-xs font-medium text-slate-700">Ringkasan Profesional</label><textarea rows={4} value={profile.summary} onChange={(e) => patch({ summary: e.target.value })} placeholder="Ceritakan keunggulan, pengalaman organisasi/magang, dan tujuan karier Anda..." className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
                <div>
                  <label className="text-xs font-medium text-slate-700">Keahlian / Kompetensi</label>
                  <div className="mt-1 flex gap-2">
                    <input
                      value={skillInput}
                      onChange={(e) => setSkillInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && skillInput.trim()) {
                          e.preventDefault();
                          patch({ skills: Array.from(new Set([...profile.skills, skillInput.trim()])) });
                          setSkillInput('');
                        }
                      }}
                      placeholder="Ketik keahlian lalu klik Tambah"
                      className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!skillInput.trim()) return;
                        patch({ skills: Array.from(new Set([...(profile.skills || []), skillInput.trim()])) });
                        setSkillInput('');
                      }}
                      className="rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white"
                    >
                      Tambah
                    </button>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-3 text-xs text-[#0F2240]">
                    {(profile.skills || []).map((sk) => (
                      <button
                        key={sk}
                        type="button"
                        onClick={() => patch({ skills: (profile.skills || []).filter((s) => s !== sk) })}
                        className="inline-flex items-center gap-1 border-b border-slate-300 pb-0.5 hover:text-rose-700 hover:border-rose-400"
                        title="Klik untuk menghapus"
                      >
                        <span>{sk}</span>
                        <span className="text-slate-400">×</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-5">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold text-[#0F2240]">Riwayat Pengalaman / Organisasi</span>
                    <button
                      type="button"
                      onClick={() => patch({ experience: [...(profile.experience || []), { title: '', company: '', period: '', description: '' }] })}
                      className="text-xs font-medium text-[#9E771E] hover:underline"
                    >
                      + Tambah Pengalaman
                    </button>
                  </div>
                  <div className="space-y-3">
                    {(profile.experience || []).map((ex, i) => (
                      <div key={i} className="grid grid-cols-1 sm:grid-cols-3 gap-2 border border-slate-200 rounded-lg p-3">
                        <input value={ex.title} onChange={(e) => { const next = [...(profile.experience || [])]; next[i] = { ...ex, title: e.target.value }; patch({ experience: next }); }} placeholder="Posisi / Peran" className="rounded border border-slate-200 px-2.5 py-1.5 text-xs" />
                        <input value={ex.company} onChange={(e) => { const next = [...(profile.experience || [])]; next[i] = { ...ex, company: e.target.value }; patch({ experience: next }); }} placeholder="Instansi / Perusahaan" className="rounded border border-slate-200 px-2.5 py-1.5 text-xs" />
                        <input value={ex.period} onChange={(e) => { const next = [...(profile.experience || [])]; next[i] = { ...ex, period: e.target.value }; patch({ experience: next }); }} placeholder="2024–2025" className="rounded border border-slate-200 px-2.5 py-1.5 text-xs" />
                        <textarea value={ex.description} onChange={(e) => { const next = [...(profile.experience || [])]; next[i] = { ...ex, description: e.target.value }; patch({ experience: next }); }} placeholder="Uraian singkat pencapaian..." rows={2} className="sm:col-span-3 rounded border border-slate-200 px-2.5 py-1.5 text-xs" />
                      </div>
                    ))}
                  </div>
                </div>

                {/* Privacy Consent */}
                <div className="rounded-lg border border-[#C59A3D]/40 bg-[#F7EFE0]/55 p-4">
                  <label className="flex items-start gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={profile.consentShareWithCompany}
                      onChange={(e) => patch({ consentShareWithCompany: e.target.checked })}
                      className="mt-1"
                    />
                    <div>
                      <p className="text-xs font-semibold text-[#0F2240]">Persetujuan Berbagi Data dengan Perusahaan Mitra</p>
                      <p className="mt-0.5 text-xs text-slate-600 leading-relaxed">
                        Jika diaktifkan, perusahaan tempat Anda melamar dapat melihat email, nomor HP, dan daftar kompetensi Anda. Anda dapat mencabut izin ini kapan saja.
                      </p>
                    </div>
                  </label>
                </div>
              </div>
            )}

            {step === 4 && (
              <ParticipantDocumentsSection
                initialDocuments={profile.documents}
                mode="profile"
                onSaved={(savedDocs, complete) => {
                  setProfile((prev) =>
                    prev
                      ? {
                          ...prev,
                          documents: savedDocs,
                          requiredDocsComplete: complete,
                          photoDataUrl: prev.photoDataUrl || savedDocs.fotoMerah?.dataUrl || prev.photoDataUrl,
                        }
                      : prev,
                  );
                }}
              />
            )}

            <div className="flex items-center justify-between border-t border-slate-200 pt-4">
              <div className="flex gap-2">
                {step > 1 && <button type="button" onClick={() => setStep((s) => (s - 1) as 1 | 2 | 3 | 4)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs">Sebelumnya</button>}
                {step < 4 && <button type="button" onClick={() => setStep((s) => (s + 1) as 1 | 2 | 3 | 4)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-[#0F2240]">Lanjut</button>}
              </div>
              {step !== 4 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSave()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2240] px-5 py-2 text-xs font-semibold text-white hover:bg-[#173056] disabled:opacity-60"
                >
                  <Save className="h-3.5 w-3.5 text-[#D8B565]" />
                  <span>{busy ? 'Menyimpan...' : dirty ? 'Simpan Perubahan' : 'Simpan Profil'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      ) : null}

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Tambah Data Peserta / Alumni">
        <form onSubmit={handleAddParticipant} className="space-y-3">
          <div><label className="text-xs font-medium text-slate-700">Nama Lengkap *</label><input required value={newRow.fullName} onChange={(e) => setNewRow({ ...newRow, fullName: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-xs font-medium text-slate-700">Email *</label><input required type="email" value={newRow.email} onChange={(e) => setNewRow({ ...newRow, email: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
            <div><label className="text-xs font-medium text-slate-700">No. HP</label><input value={newRow.phone} onChange={(e) => setNewRow({ ...newRow, phone: formatPhoneID(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          </div>
          <SchoolOriginField
            value={newRow.schoolOrigin}
            onChange={(val) => setNewRow({ ...newRow, schoolOrigin: val })}
            labelClassName="text-xs font-medium text-slate-700"
            inputClassName="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0F2240] focus:outline-none"
            required
          />
          <div className="grid grid-cols-3 gap-3">
            <div><label className="text-xs font-medium text-slate-700">Jurusan</label><input value={newRow.major} onChange={(e) => setNewRow({ ...newRow, major: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
            <div><label className="text-xs font-medium text-slate-700">Lulus</label><input type="number" value={newRow.graduationYear} onChange={(e) => setNewRow({ ...newRow, graduationYear: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
            <div><label className="text-xs font-medium text-slate-700">Status</label><select value={newRow.employmentStatus} onChange={(e) => setNewRow({ ...newRow, employmentStatus: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white"><option>Mencari Kerja</option><option>Bekerja</option><option>Wirausaha</option><option>Kuliah</option><option>Pelatihan</option></select></div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAddOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs">Batal</button>
            <button type="submit" className="rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white">Simpan</button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Hapus Profil Peserta?"
        description={`Profil milik ${deleteTarget?.fullName || ''} akan dihapus secara permanen dan dicatat di Audit Log.`}
        danger
        confirmLabel="Hapus"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
      />

      <AdminParticipantDocsModal
        profileId={docsTarget?.id || null}
        participantName={docsTarget?.name}
        onClose={() => setDocsTarget(null)}
      />
    </div>
  );
};

// ---------------------------------------------------------------------------
// Module 2: Automatic CV Builder with PDF Export (jsPDF + Print A4)
// ---------------------------------------------------------------------------
export const CvBuilderModule: React.FC = () => {
  const { pushToast } = useToast();
  const [profile, setProfile] = useState<CareerProfile | null>(null);
  const [template, setTemplate] = useState<'executive' | 'minimal'>('executive');

  useEffect(() => {
    void (async () => {
      try { setProfile(await apiRequest<CareerProfile>('/api/profiles/me')); }
      catch (e: any) { pushToast(e.message, 'error'); }
    })();
  }, []);

  const downloadPdf = () => {
    if (!profile) return;
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    const left = 48;
    const width = 595 - left * 2;
    let y = 52;

    if (template === 'executive') {
      doc.setFillColor(15, 34, 64);
      doc.rect(0, 0, 595, 118, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(22);
      doc.text(profile.fullName || 'Nama Lengkap', left, 56);
      doc.setTextColor(216, 181, 101);
      doc.setFontSize(11);
      doc.text(profile.headline || `${profile.schoolOrigin} · ${profile.major}`, left, 78);
      doc.setTextColor(226, 232, 240);
      doc.setFontSize(9.5);
      doc.text(`${profile.email}  |  ${profile.phone || '-'}  |  ${profile.location || '-'}`, left, 98);
      y = 148;
    } else {
      doc.setTextColor(15, 34, 64);
      doc.setFontSize(22);
      doc.text(profile.fullName || 'Nama Lengkap', left, y); y += 20;
      doc.setFontSize(11);
      doc.setTextColor(100, 116, 139);
      doc.text(profile.headline || `${profile.schoolOrigin} · ${profile.major}`, left, y); y += 16;
      doc.setFontSize(9.5);
      doc.text(`${profile.email}  |  ${profile.phone || '-'}  |  ${profile.location || '-'}`, left, y); y += 16;
      doc.setDrawColor(197, 154, 61);
      doc.line(left, y, left + width, y); y += 26;
    }

    const addSection = (title: string) => {
      doc.setTextColor(15, 34, 64);
      doc.setFontSize(11);
      doc.setFont('helvetica', 'bold');
      doc.text(title.toUpperCase(), left, y);
      y += 6;
      doc.setDrawColor(203, 213, 225);
      doc.line(left, y, left + width, y);
      y += 16;
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(51, 65, 85);
      doc.setFontSize(10);
    };

    if (profile.summary) {
      addSection('Ringkasan Profesional');
      const lines = doc.splitTextToSize(profile.summary, width);
      doc.text(lines, left, y);
      y += lines.length * 14 + 14;
    }

    addSection('Pendidikan');
    (profile.education || [{ school: profile.schoolOrigin, degree: profile.major, year: String(profile.graduationYear) }]).forEach((ed) => {
      doc.setFont('helvetica', 'bold');
      doc.text(`${ed.school} — ${ed.degree}`, left, y);
      doc.setFont('helvetica', 'normal');
      doc.text(String(ed.year), left + width, y, { align: 'right' });
      y += 18;
    });
    y += 10;

    if (profile.experience?.length) {
      addSection('Pengalaman & Organisasi');
      profile.experience.forEach((ex) => {
        doc.setFont('helvetica', 'bold');
        doc.text(`${ex.title} · ${ex.company}`, left, y);
        doc.setFont('helvetica', 'normal');
        doc.text(String(ex.period || ''), left + width, y, { align: 'right' });
        y += 14;
        if (ex.description) {
          const lines = doc.splitTextToSize(ex.description, width);
          doc.text(lines, left, y);
          y += lines.length * 13 + 8;
        }
      });
      y += 8;
    }

    addSection('Keahlian & Kompetensi');
    const skillText = (profile.skills || []).length ? (profile.skills || []).join('  •  ') : 'Belum ditambahkan pada Profil Karier.';
    const skLines = doc.splitTextToSize(skillText, width);
    doc.text(skLines, left, y);

    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text('Dibuat melalui Ganesha Career Center — BKK SMA Negeri 1 Subah', left, 810);

    doc.save(`CV-${(profile.fullName || 'GCC').replace(/\s+/g, '-')}.pdf`);
    pushToast('CV PDF berhasil diunduh.');
  };

  if (!profile) return <p className="text-xs text-slate-500">Menyiapkan data CV dari Profil Karier...</p>;

  return (
    <div className="space-y-5">
      <SectionHeader
        title="CV Builder Otomatis"
        subtitle="Data diambil langsung dari Profil Karier Anda. Pilih gaya tampilan lalu ekspor menjadi berkas PDF siap kirim."
        actions={
          <div className="no-print flex flex-wrap items-center gap-2">
            <select value={template} onChange={(e) => setTemplate(e.target.value as 'executive' | 'minimal')} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs">
              <option value="executive">Gaya Eksekutif (Navy & Gold)</option>
              <option value="minimal">Gaya Minimalis (Klasik)</option>
            </select>
            <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-[#0F2240]">
              <Printer className="h-3.5 w-3.5" />
              <span>Cetak</span>
            </button>
            <button type="button" onClick={downloadPdf} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white hover:bg-[#173056]">
              <Download className="h-3.5 w-3.5 text-[#D8B565]" />
              <span>Unduh PDF</span>
            </button>
          </div>
        }
      />

      {/* A4 Preview Sheet */}
      <div className="print-sheet mx-auto max-w-[760px] rounded-xl border border-slate-200 bg-white overflow-hidden shadow-sm">
        <div className={template === 'executive' ? 'bg-[#0F2240] text-white px-8 py-7' : 'border-b-2 border-[#C59A3D] px-8 py-7'}>
          <div className="flex items-center gap-5">
            {profile.photoDataUrl && (
              <img src={profile.photoDataUrl} alt={profile.fullName} className="h-16 w-16 rounded-lg object-cover border border-[#C59A3D]/60 shrink-0" />
            )}
            <div>
              <h2 className={`font-display text-2xl font-bold ${template === 'executive' ? 'text-white' : 'text-[#0F2240]'}`}>{profile.fullName}</h2>
              <p className={`text-sm mt-0.5 ${template === 'executive' ? 'text-[#D8B565]' : 'text-slate-600'}`}>{profile.headline || `${profile.schoolOrigin} · ${profile.major}`}</p>
              <p className={`text-xs mt-2 ${template === 'executive' ? 'text-white/75' : 'text-slate-500'}`}>
                {profile.email} · {profile.phone || '-'} · {profile.location || '-'}
              </p>
            </div>
          </div>
        </div>
        <div className="px-8 py-7 space-y-6 text-sm">
          <div>
            <h3 className="text-xs font-bold tracking-wider uppercase text-[#0F2240] border-b border-slate-200 pb-1.5">Ringkasan Profesional</h3>
            <p className="mt-2.5 text-slate-700 leading-relaxed">{profile.summary || 'Belum ada ringkasan. Lengkapi pada menu Profil Karier agar CV terlihat lebih kuat.'}</p>
          </div>
          <div>
            <h3 className="text-xs font-bold tracking-wider uppercase text-[#0F2240] border-b border-slate-200 pb-1.5">Pendidikan</h3>
            <div className="mt-2.5 space-y-2">
              {(profile.education || []).map((ed, idx) => (
                <div key={idx} className="flex justify-between gap-4">
                  <span className="font-semibold text-[#0F2240]">{ed.school} — <span className="font-normal text-slate-600">{ed.degree}</span></span>
                  <span className="text-xs font-mono text-slate-500 shrink-0">{ed.year}</span>
                </div>
              ))}
            </div>
          </div>
          {(profile.experience || []).length > 0 && (
            <div>
              <h3 className="text-xs font-bold tracking-wider uppercase text-[#0F2240] border-b border-slate-200 pb-1.5">Pengalaman & Organisasi</h3>
              <div className="mt-2.5 space-y-3">
                {(profile.experience || []).map((ex, idx) => (
                  <div key={idx}>
                    <div className="flex justify-between gap-4">
                      <span className="font-semibold text-[#0F2240]">{ex.title} · {ex.company}</span>
                      <span className="text-xs font-mono text-slate-500 shrink-0">{ex.period}</span>
                    </div>
                    {ex.description && <p className="text-xs text-slate-600 mt-1">{ex.description}</p>}
                  </div>
                ))}
              </div>
            </div>
          )}
          <div>
            <h3 className="text-xs font-bold tracking-wider uppercase text-[#0F2240] border-b border-slate-200 pb-1.5">Keahlian & Kompetensi</h3>
            <p className="mt-2.5 text-slate-700">{(profile.skills || []).length ? (profile.skills || []).join(' · ') : 'Belum ditambahkan.'}</p>
          </div>
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Module 3: Digital Alumni Portfolio
// ---------------------------------------------------------------------------
export const PortfolioModule: React.FC<{ user: SafeUser }> = ({ user }) => {
  const { pushToast } = useToast();
  const [items, setItems] = useState<PortfolioItem[]>([]);
  const [open, setOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<PortfolioItem | null>(null);
  const [form, setForm] = useState({ title: '', category: 'Desain & Konten', year: new Date().getFullYear(), description: '', skillsUsed: '', projectUrl: '', visibility: 'public', imageDataUrl: '' });

  const load = async () => {
    try { setItems((await apiRequest<{ items: PortfolioItem[] }>('/api/portfolios')).items || []); }
    catch (e: any) { pushToast(e.message, 'error'); }
  };
  useEffect(() => { void load(); }, []);

  const handleImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try { setForm({ ...form, imageDataUrl: await readFileAsDataUrl(f) }); }
    catch (err: any) { pushToast(err.message, 'error'); }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/portfolios', {
        method: 'POST',
        body: JSON.stringify({ ...form, skillsUsed: form.skillsUsed.split(',').map((s) => s.trim()).filter(Boolean) }),
      });
      pushToast('Karya portofolio berhasil dipublikasikan.');
      setOpen(false);
      setForm({ title: '', category: 'Desain & Konten', year: new Date().getFullYear(), description: '', skillsUsed: '', projectUrl: '', visibility: 'public', imageDataUrl: '' });
      await load();
    } catch (e: any) { pushToast(e.message, 'error'); }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiRequest(`/api/portfolios/${deleteTarget.id}`, { method: 'DELETE' });
      pushToast('Portofolio dihapus.');
      setDeleteTarget(null);
      await load();
    } catch (e: any) { pushToast(e.message, 'error'); }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Portofolio Digital Alumni"
        subtitle="Etalase karya, proyek praktik, dan pencapaian alumni yang dapat ditinjau perusahaan mitra."
        actions={
          <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white">
            <Plus className="h-3.5 w-3.5" />
            <span>Tambah Karya</span>
          </button>
        }
      />

      {items.length === 0 ? (
        <EmptyState title="Belum ada karya portofolio" description="Tambahkan proyek, sertifikat lomba, atau karya terbaik Anda untuk memperkuat daya saing saat melamar kerja." actionLabel="Tambah Karya Pertama" onAction={() => setOpen(true)} />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {items.map((item) => {
            const canDelete = item.userId === user.id || user.role === 'super_admin' || user.role === 'admin_bkk';
            return (
              <div key={item.id} className="rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col">
                <div className="h-40 bg-[#0F2240] relative flex items-center justify-center">
                  {item.imageDataUrl ? (
                    <img src={item.imageDataUrl} alt={item.title} className="h-full w-full object-cover" />
                  ) : (
                    <div className="text-center px-4">
                      <p className="text-xs text-[#D8B565] font-medium">{item.category}</p>
                      <p className="mt-1 font-display text-sm font-semibold text-white">{item.title}</p>
                    </div>
                  )}
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between">
                  <div>
                    <p className="text-[11px] text-slate-500">{item.ownerName} · {item.year} · {item.visibility === 'public' ? 'Publik' : item.visibility === 'partner_only' ? 'Mitra Saja' : 'Privat'}</p>
                    <h3 className="mt-1 text-sm font-semibold text-[#0F2240]">{item.title}</h3>
                    <p className="mt-1.5 text-xs text-slate-600 line-clamp-3 leading-relaxed">{item.description}</p>
                    {item.skillsUsed.length > 0 && <p className="mt-2.5 text-[11px] text-[#9E771E]">{item.skillsUsed.join(' · ')}</p>}
                  </div>
                  <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                    {item.projectUrl ? (
                      <a href={item.projectUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-[#0F2240] hover:underline">
                        <span>Lihat Tautan</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : <span className="text-slate-400">Tanpa tautan</span>}
                    {canDelete && (
                      <button type="button" onClick={() => setDeleteTarget(item)} className="text-rose-700 hover:underline text-[11px]">Hapus</button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Tambah Karya Portofolio">
        <form onSubmit={handleCreate} className="space-y-3">
          <div><label className="text-xs font-medium text-slate-700">Judul Karya *</label><input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-xs font-medium text-slate-700">Kategori</label><input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
            <div><label className="text-xs font-medium text-slate-700">Tahun</label><input type="number" value={form.year} onChange={(e) => setForm({ ...form, year: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          </div>
          <div><label className="text-xs font-medium text-slate-700">Deskripsi *</label><textarea required rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          <div><label className="text-xs font-medium text-slate-700">Keahlian Digunakan (koma)</label><input value={form.skillsUsed} onChange={(e) => setForm({ ...form, skillsUsed: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-xs font-medium text-slate-700">Tautan Proyek (https://)</label><input type="url" value={form.projectUrl} onChange={(e) => setForm({ ...form, projectUrl: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
            <div><label className="text-xs font-medium text-slate-700">Visibilitas</label><select value={form.visibility} onChange={(e) => setForm({ ...form, visibility: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white"><option value="public">Publik</option><option value="partner_only">Mitra Industri</option><option value="private">Privat</option></select></div>
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700 block mb-1">Gambar Pratinjau (opsional)</label>
            <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleImage} className="text-xs" />
            {form.imageDataUrl && <img src={form.imageDataUrl} alt="Preview" className="mt-2 h-24 rounded-lg object-cover border border-slate-200" />}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs">Batal</button>
            <button type="submit" className="rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white">Simpan Karya</button>
          </div>
        </form>
      </Modal>

      <ConfirmModal open={Boolean(deleteTarget)} title="Hapus Portofolio?" description={`Karya "${deleteTarget?.title || ''}" akan dihapus dari etalase.`} danger confirmLabel="Hapus" onCancel={() => setDeleteTarget(null)} onConfirm={() => void handleDelete()} />
    </div>
  );
};
