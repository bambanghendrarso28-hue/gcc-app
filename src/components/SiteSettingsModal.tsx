import React, { useEffect, useState } from 'react';
import { ImagePlus, RotateCcw, Save, Undo2 } from 'lucide-react';
import { SiteSettings } from '../types/gcc';
import { apiRequest } from '../services/api';
import { compressImageFileToDataUrl, FIRESTORE_LOGO_MAX_CHARS } from '../utils/firebaseHelpers';
import { DEFAULT_LOGO_URL, getEffectiveLogoUrl } from '../utils/siteSettings';
import { ConfirmModal, Modal, useToast } from './ui';

export const SiteSettingsModal: React.FC<{
  open: boolean;
  onClose: () => void;
  settings: SiteSettings;
  onSaved: (next: SiteSettings) => void;
}> = ({ open, onClose, settings, onSaved }) => {
  const { pushToast } = useToast();
  const [form, setForm] = useState<SiteSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setForm(settings);
      setError('');
      setConfirmResetOpen(false);
    }
  }, [open, settings]);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    try {
      const allowed = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
      if (!allowed.includes((file.type || '').toLowerCase())) {
        setError('Format logo harus PNG, JPG, atau WebP.');
        return;
      }
      const compressed = await compressImageFileToDataUrl(file, {
        maxDimension: 512,
        quality: 0.85,
        maxChars: FIRESTORE_LOGO_MAX_CHARS,
      });
      setForm((prev) => ({ ...prev, logoDataUrl: compressed }));
    } catch (err: any) {
      setError(err?.message || 'Gagal membaca file logo.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const res = await apiRequest<{ settings: SiteSettings }>('/api/admin/site-settings', {
        method: 'PUT',
        body: JSON.stringify(form),
      });
      onSaved(res.settings);
      pushToast('Tampilan dashboard awal, logo, dan deskripsi berhasil diperbarui.', 'success');
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Gagal menyimpan perubahan tampilan.');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setResetting(true);
    setError('');
    try {
      const res = await apiRequest<{ settings: SiteSettings }>('/api/admin/site-settings/reset', {
        method: 'POST',
      });
      onSaved(res.settings);
      pushToast('Logo dan deskripsi dashboard dikembalikan ke bawaan.', 'success');
      setConfirmResetOpen(false);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Gagal mereset tampilan.');
      setConfirmResetOpen(false);
    } finally {
      setResetting(false);
    }
  };

  const previewLogo = getEffectiveLogoUrl(form);

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title="Ubah Tampilan Dashboard & Logo"
        subtitle="Sesuaikan logo Ganesha Career Center, isi halaman awal publik, dan deskripsi dashboard internal."
        size="lg"
      >
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-6">
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
              {error}
            </div>
          )}

          {/* Logo & Identitas Brand */}
          <section className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-4">
            <div>
              <h4 className="text-sm font-semibold text-[#0F2240]">Logo & Identitas Portal</h4>
              <p className="text-xs text-slate-500">
                Ditampilkan pada header halaman awal, sidebar aplikasi, dashboard, dan layar verifikasi peserta.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              <div className="flex items-center gap-3 shrink-0">
                <img
                  src={previewLogo}
                  alt={`Pratinjau logo ${form.brandName}`}
                  referrerPolicy="no-referrer"
                  className="h-16 w-16 rounded-xl object-cover border border-[#C59A3D]/50 bg-[#0F2240]"
                />
                {form.logoDataUrl ? (
                  <span className="text-[11px] font-medium text-emerald-700">Logo kustom aktif</span>
                ) : (
                  <span className="text-[11px] text-slate-500">Logo bawaan</span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#0F2240] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#173056] transition-colors">
                  <ImagePlus className="h-3.5 w-3.5 text-[#D8B565]" />
                  <span>Unggah Logo Baru</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => void handleLogoUpload(e)}
                    className="sr-only"
                  />
                </label>
                {form.logoDataUrl && (
                  <button
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, logoDataUrl: '' }))}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                  >
                    <Undo2 className="h-3.5 w-3.5" />
                    <span>Gunakan Logo Default</span>
                  </button>
                )}
                <p className="w-full text-[11px] text-slate-500">
                  Format PNG, JPG, atau WebP persegi disarankan (dikompresi otomatis untuk Firestore Spark, maks. ~480 KB).
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="ss-brand-name" className="block text-xs font-medium text-[#0F2240] mb-1">
                  Nama Brand Lengkap
                </label>
                <input
                  id="ss-brand-name"
                  type="text"
                  required
                  maxLength={80}
                  value={form.brandName}
                  onChange={(e) => setForm((prev) => ({ ...prev, brandName: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-[#0F2240] focus:border-[#C59A3D] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="ss-brand-short" className="block text-xs font-medium text-[#0F2240] mb-1">
                  Nama Singkat Header / Sidebar
                </label>
                <input
                  id="ss-brand-short"
                  type="text"
                  maxLength={40}
                  value={form.brandShortName}
                  onChange={(e) => setForm((prev) => ({ ...prev, brandShortName: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-[#0F2240] focus:border-[#C59A3D] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="ss-footer" className="block text-xs font-medium text-[#0F2240] mb-1">
                Teks Footer
              </label>
              <input
                id="ss-footer"
                type="text"
                maxLength={120}
                value={form.footerTagline}
                onChange={(e) => setForm((prev) => ({ ...prev, footerTagline: e.target.value }))}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-[#0F2240] focus:border-[#C59A3D] focus:outline-none"
              />
            </div>
          </section>

          {/* Halaman Awal Publik */}
          <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            <div>
              <h4 className="text-sm font-semibold text-[#0F2240]">Dashboard Awal (Halaman Utama Publik)</h4>
              <p className="text-xs text-slate-500">Tampil kepada pengunjung dan peserta sebelum masuk ke portal.</p>
            </div>

            <div>
              <label htmlFor="ss-hero-eyebrow" className="block text-xs font-medium text-[#0F2240] mb-1">
                Label Kecil Atas (Instansi / Lokasi)
              </label>
              <input
                id="ss-hero-eyebrow"
                type="text"
                maxLength={100}
                value={form.heroEyebrow}
                onChange={(e) => setForm((prev) => ({ ...prev, heroEyebrow: e.target.value }))}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-[#0F2240] focus:border-[#C59A3D] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="ss-hero-title" className="block text-xs font-medium text-[#0F2240] mb-1">
                Judul Utama Halaman Awal
              </label>
              <input
                id="ss-hero-title"
                type="text"
                required
                maxLength={140}
                value={form.heroTitle}
                onChange={(e) => setForm((prev) => ({ ...prev, heroTitle: e.target.value }))}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-[#0F2240] focus:border-[#C59A3D] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="ss-hero-desc" className="block text-xs font-medium text-[#0F2240] mb-1">
                Deskripsi Halaman Awal
              </label>
              <textarea
                id="ss-hero-desc"
                required
                rows={3}
                maxLength={420}
                value={form.heroDescription}
                onChange={(e) => setForm((prev) => ({ ...prev, heroDescription: e.target.value }))}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-[#0F2240] focus:border-[#C59A3D] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="ss-cap-title" className="block text-xs font-medium text-[#0F2240] mb-1">
                  Label Caption Gambar Hero
                </label>
                <input
                  id="ss-cap-title"
                  type="text"
                  maxLength={60}
                  value={form.heroImageCaptionTitle}
                  onChange={(e) => setForm((prev) => ({ ...prev, heroImageCaptionTitle: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-[#0F2240] focus:border-[#C59A3D] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="ss-cap-text" className="block text-xs font-medium text-[#0F2240] mb-1">
                  Teks Caption Gambar Hero
                </label>
                <input
                  id="ss-cap-text"
                  type="text"
                  maxLength={200}
                  value={form.heroImageCaption}
                  onChange={(e) => setForm((prev) => ({ ...prev, heroImageCaption: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-[#0F2240] focus:border-[#C59A3D] focus:outline-none"
                />
              </div>
            </div>
          </section>

          {/* Dashboard Internal */}
          <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            <div>
              <h4 className="text-sm font-semibold text-[#0F2240]">Teks Dashboard Internal</h4>
              <p className="text-xs text-slate-500">Ditampilkan pada halaman Beranda setelah pengguna masuk ke portal.</p>
            </div>

            <div>
              <label htmlFor="ss-dash-title" className="block text-xs font-medium text-[#0F2240] mb-1">
                Judul Dashboard Utama (Admin / Staf / Mitra)
              </label>
              <input
                id="ss-dash-title"
                type="text"
                required
                maxLength={120}
                value={form.dashboardTitle}
                onChange={(e) => setForm((prev) => ({ ...prev, dashboardTitle: e.target.value }))}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-[#0F2240] focus:border-[#C59A3D] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="ss-dash-desc" className="block text-xs font-medium text-[#0F2240] mb-1">
                Deskripsi Dashboard Utama (Admin / Staf / Mitra)
              </label>
              <textarea
                id="ss-dash-desc"
                required
                rows={2}
                maxLength={320}
                value={form.dashboardDescription}
                onChange={(e) => setForm((prev) => ({ ...prev, dashboardDescription: e.target.value }))}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-[#0F2240] focus:border-[#C59A3D] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="ss-part-desc" className="block text-xs font-medium text-[#0F2240] mb-1">
                Deskripsi Dashboard Peserta
              </label>
              <textarea
                id="ss-part-desc"
                rows={2}
                maxLength={280}
                value={form.participantDashboardDescription}
                onChange={(e) => setForm((prev) => ({ ...prev, participantDashboardDescription: e.target.value }))}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-[#0F2240] focus:border-[#C59A3D] focus:outline-none"
              />
            </div>
          </section>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              disabled={saving || resetting}
              onClick={() => setConfirmResetOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-800 hover:bg-rose-100 disabled:opacity-60 transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset Bawaan</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={saving || resetting}
                onClick={onClose}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving || resetting}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white hover:bg-[#173056] disabled:opacity-60 transition-colors"
              >
                <Save className="h-3.5 w-3.5 text-[#D8B565]" />
                <span>{saving ? 'Menyimpan...' : 'Simpan Perubahan'}</span>
              </button>
            </div>
          </div>

          {settings.updatedAt && (
            <p className="text-[11px] text-slate-400">
              Terakhir diperbarui {new Date(settings.updatedAt).toLocaleString('id-ID')}
              {settings.updatedBy ? ` oleh ${settings.updatedBy}` : ''}. Logo bawaan tersimpan di{' '}
              <span className="font-mono text-[10px]">{DEFAULT_LOGO_URL.split('/').pop()}</span>.
            </p>
          )}
        </form>
      </Modal>

      <ConfirmModal
        open={confirmResetOpen}
        title="Reset Tampilan ke Bawaan?"
        description="Logo kustom, judul halaman awal, dan deskripsi dashboard akan dikembalikan ke pengaturan awal Ganesha Career Center."
        confirmLabel="Ya, Reset"
        danger
        busy={resetting}
        onCancel={() => setConfirmResetOpen(false)}
        onConfirm={() => void handleReset()}
      />
    </>
  );
};
