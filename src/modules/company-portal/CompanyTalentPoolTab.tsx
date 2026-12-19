import React, { useEffect, useState } from 'react';
import { jsPDF } from 'jspdf';
import {
  Award,
  Download,
  ExternalLink,
  Eye,
  Heart,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { DigitalCertificate, PortfolioItem, TalentPoolCandidate } from '../../types/gcc';
import { apiRequest, formatDateID } from '../../services/api';
import { EmptyState, Modal, ModuleSkeleton, useToast } from '../../components/ui';

export const CompanyTalentPoolTab: React.FC<{ companyId: string; isVerified: boolean }> = ({
  companyId,
  isVerified,
}) => {
  const { pushToast } = useToast();
  const [items, setItems] = useState<TalentPoolCandidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({
    q: '',
    education: '',
    year: '',
    major: '',
    skill: '',
    cert: '',
    location: '',
    hasExperience: false,
    favoritesOnly: false,
  });
  const [options, setOptions] = useState<{ years: number[]; majors: string[]; locations: string[] }>({
    years: [],
    majors: [],
    locations: [],
  });
  const [detail, setDetail] = useState<{
    candidate: TalentPoolCandidate;
    portfolios: PortfolioItem[];
    certificates: DigitalCertificate[];
    trainingCerts: Array<{ id: string; name: string; jp: string; fileName: string; uploadedAt: string }>;
  } | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);

  const load = async () => {
    if (!isVerified) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const qs = new URLSearchParams({ companyId });
      if (filters.q) qs.set('q', filters.q);
      if (filters.education) qs.set('education', filters.education);
      if (filters.year) qs.set('year', filters.year);
      if (filters.major) qs.set('major', filters.major);
      if (filters.skill) qs.set('skill', filters.skill);
      if (filters.cert) qs.set('cert', filters.cert);
      if (filters.location) qs.set('location', filters.location);
      if (filters.hasExperience) qs.set('hasExperience', 'true');
      if (filters.favoritesOnly) qs.set('favoritesOnly', 'true');

      const res = await apiRequest<{
        items: TalentPoolCandidate[];
        filterOptions: { years: number[]; majors: string[]; locations: string[] };
      }>(`/api/company-portal/talent-pool?${qs.toString()}`);
      setItems(res.items || []);
      setOptions(res.filterOptions || { years: [], majors: [], locations: [] });
    } catch (e: any) {
      pushToast(e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [companyId, isVerified]);

  const toggleFavorite = async (userId: string) => {
    try {
      const res = await apiRequest<{ isFavorite: boolean }>(
        `/api/company-portal/favorites/${userId}?companyId=${encodeURIComponent(companyId)}`,
        { method: 'POST', body: JSON.stringify({ companyId }) },
      );
      setItems((prev) => prev.map((it) => (it.userId === userId ? { ...it, isFavorite: res.isFavorite } : it)));
      if (detail?.candidate.userId === userId) {
        setDetail({ ...detail, candidate: { ...detail.candidate, isFavorite: res.isFavorite } });
      }
      pushToast(res.isFavorite ? 'Kandidat disimpan ke favorit.' : 'Kandidat dihapus dari favorit.', 'info');
    } catch (e: any) {
      pushToast(e.message, 'error');
    }
  };

  const openDetail = async (userId: string) => {
    try {
      const res = await apiRequest<any>(
        `/api/company-portal/talent-pool/${userId}?companyId=${encodeURIComponent(companyId)}`,
      );
      setDetail(res);
      setDetailOpen(true);
    } catch (e: any) {
      pushToast(e.message, 'error');
    }
  };

  const downloadCvPdf = (c: TalentPoolCandidate, certs: DigitalCertificate[]) => {
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    doc.setFillColor(15, 34, 64);
    doc.rect(0, 0, 595, 92, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(20);
    doc.text(c.fullName, 40, 42);
    doc.setFontSize(11);
    doc.setTextColor(216, 181, 101);
    doc.text(c.headline || `${c.schoolOrigin} · ${c.major} (${c.graduationYear})`, 40, 62);
    doc.setTextColor(220, 228, 240);
    doc.setFontSize(9);
    doc.text(`${c.contactEmail || '-'} | ${c.contactPhone || '-'} | ${c.location || '-'}`, 40, 78);

    let y = 120;
    doc.setTextColor(15, 34, 64);
    doc.setFontSize(12);
    doc.text('Ringkasan Profesional', 40, y);
    y += 16;
    doc.setTextColor(51, 65, 85);
    doc.setFontSize(10);
    const sumLines = doc.splitTextToSize(c.summary || 'Belum ada ringkasan.', 515);
    doc.text(sumLines, 40, y);
    y += sumLines.length * 13 + 16;

    doc.setTextColor(15, 34, 64);
    doc.setFontSize(12);
    doc.text('Keahlian & Kompetensi', 40, y);
    y += 16;
    doc.setTextColor(51, 65, 85);
    doc.setFontSize(10);
    const skLines = doc.splitTextToSize((c.skills || []).join(', ') || '-', 515);
    doc.text(skLines, 40, y);
    y += skLines.length * 13 + 16;

    doc.setTextColor(15, 34, 64);
    doc.setFontSize(12);
    doc.text('Pengalaman', 40, y);
    y += 16;
    doc.setTextColor(51, 65, 85);
    doc.setFontSize(10);
    if (c.experience.length === 0) {
      doc.text('-', 40, y);
      y += 16;
    } else {
      c.experience.forEach((ex) => {
        doc.text(`${ex.title} — ${ex.company} (${ex.period})`, 40, y);
        y += 14;
      });
    }
    y += 12;

    doc.setTextColor(15, 34, 64);
    doc.setFontSize(12);
    doc.text('Sertifikasi GCC', 40, y);
    y += 16;
    doc.setTextColor(51, 65, 85);
    doc.setFontSize(10);
    if (certs.length === 0) {
      doc.text('-', 40, y);
    } else {
      certs.slice(0, 8).forEach((ct) => {
        doc.text(`• ${ct.title} (${ct.certNumber})`, 40, y);
        y += 14;
      });
    }

    doc.save(`CV-${c.fullName.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`);
  };

  if (!isVerified) {
    return (
      <EmptyState
        title="Talent Pool Terkunci"
        description="Akses pencarian kandidat hanya dibuka setelah perusahaan Anda diverifikasi oleh Administrator BKK."
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-[#0F2240]">Talent Pool Kandidat</h2>
          <p className="text-xs text-slate-500">
            Hanya menampilkan kandidat yang menyetujui berbagi data. NIK, KTP, Ijazah, BPJS, dan NPWP tidak pernah ditampilkan dalam pencarian.
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-700">
          <ShieldCheck className="h-4 w-4" />
          <span>Consent-Protected</span>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={filters.q}
              onChange={(e) => setFilters({ ...filters, q: e.target.value })}
              placeholder="Cari nama, skill, sekolah..."
              className="w-full rounded-lg border border-slate-200 pl-8 pr-3 py-2 text-xs"
            />
          </div>
          <input value={filters.skill} onChange={(e) => setFilters({ ...filters, skill: e.target.value })} placeholder="Filter keterampilan" className="rounded-lg border border-slate-200 px-3 py-2 text-xs" />
          <select value={filters.major} onChange={(e) => setFilters({ ...filters, major: e.target.value })} className="rounded-lg border border-slate-200 px-3 py-2 text-xs bg-white">
            <option value="">Semua Jurusan</option>
            {options.majors.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
          <select value={filters.year} onChange={(e) => setFilters({ ...filters, year: e.target.value })} className="rounded-lg border border-slate-200 px-3 py-2 text-xs bg-white">
            <option value="">Semua Tahun Lulus</option>
            {options.years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
          <input value={filters.education} onChange={(e) => setFilters({ ...filters, education: e.target.value })} placeholder="Pendidikan / Asal sekolah" className="rounded-lg border border-slate-200 px-3 py-2 text-xs" />
          <input value={filters.cert} onChange={(e) => setFilters({ ...filters, cert: e.target.value })} placeholder="Filter sertifikasi" className="rounded-lg border border-slate-200 px-3 py-2 text-xs" />
          <select value={filters.location} onChange={(e) => setFilters({ ...filters, location: e.target.value })} className="rounded-lg border border-slate-200 px-3 py-2 text-xs bg-white">
            <option value="">Semua Lokasi</option>
            {options.locations.map((loc) => <option key={loc} value={loc}>{loc}</option>)}
          </select>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => void load()} className="flex-1 rounded-lg bg-[#0F2240] px-3 py-2 text-xs font-semibold text-white">
              Terapkan Filter
            </button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700 pt-1">
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={filters.hasExperience} onChange={(e) => setFilters({ ...filters, hasExperience: e.target.checked })} />
            <span>Berpengalaman</span>
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={filters.favoritesOnly} onChange={(e) => setFilters({ ...filters, favoritesOnly: e.target.checked })} />
            <span>Hanya Favorit</span>
          </label>
          <span className="ml-auto text-[11px] text-slate-500 tabular-nums">{items.length} kandidat sesuai</span>
        </div>
      </div>

      {loading ? (
        <ModuleSkeleton />
      ) : items.length === 0 ? (
        <EmptyState title="Belum ada kandidat cocok" description="Coba perluas filter pencarian atau tunggu peserta mengaktifkan persetujuan berbagi data." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {items.map((c) => (
            <div key={c.userId} className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col justify-between gap-3">
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#0F2240] truncate">{c.fullName}</p>
                    <p className="text-[11px] text-slate-500 truncate">{c.schoolOrigin} · {c.major} ({c.graduationYear})</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void toggleFavorite(c.userId)}
                    className={`rounded-lg p-1.5 border ${c.isFavorite ? 'border-rose-200 bg-rose-50 text-rose-600' : 'border-slate-200 text-slate-400 hover:text-rose-600'}`}
                    title={c.isFavorite ? 'Hapus dari favorit' : 'Simpan ke favorit'}
                  >
                    <Heart className="h-3.5 w-3.5" fill={c.isFavorite ? 'currentColor' : 'none'} />
                  </button>
                </div>
                {c.headline && <p className="text-xs text-slate-600 line-clamp-2">{c.headline}</p>}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600">
                  <span className="font-semibold text-[#9E771E]">Cocok {c.matchScore}%</span>
                  {c.bestJobTitle && <span className="truncate">({c.bestJobTitle})</span>}
                </div>
                <p className="text-[11px] text-slate-500">
                  {c.skills.slice(0, 4).join(', ') || 'Belum ada keahlian'}
                </p>
                <div className="flex items-center gap-3 text-[11px] text-slate-500 pt-1">
                  <span>{c.certificatesCount} sertifikat</span>
                  <span>·</span>
                  <span>{c.portfolioCount} portofolio</span>
                  <span>·</span>
                  <span>{c.location || '-'}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void openDetail(c.userId)}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 py-2 text-xs font-semibold text-[#0F2240] hover:bg-slate-50"
              >
                <Eye className="h-3.5 w-3.5" />
                <span>Lihat Detail, CV & Portofolio</span>
              </button>
            </div>
          ))}
        </div>
      )}

      <Modal open={detailOpen} onClose={() => setDetailOpen(false)} title={detail?.candidate.fullName || 'Profil Kandidat'} subtitle={detail ? `${detail.candidate.schoolOrigin} · ${detail.candidate.major} (${detail.candidate.graduationYear})` : ''} size="lg">
        {detail && (
          <div className="space-y-4 text-xs text-slate-700">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <p className="font-semibold text-[#0F2240]">{detail.candidate.headline || detail.candidate.employmentStatus}</p>
                <p className="text-slate-500">
                  {detail.candidate.contactEmail || 'Email terlindungi'} · {detail.candidate.contactPhone || 'HP terlindungi'} · {detail.candidate.location}
                </p>
              </div>
              <button
                type="button"
                onClick={() => downloadCvPdf(detail.candidate, detail.certificates)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2240] px-3 py-1.5 text-xs font-semibold text-white"
              >
                <Download className="h-3.5 w-3.5 text-[#D8B565]" />
                <span>Unduh CV PDF</span>
              </button>
            </div>

            {detail.candidate.summary && (
              <div>
                <h4 className="font-semibold text-[#0F2240] mb-1">Ringkasan</h4>
                <p className="leading-relaxed">{detail.candidate.summary}</p>
              </div>
            )}

            <div>
              <h4 className="font-semibold text-[#0F2240] mb-1">Keahlian</h4>
              <p>{detail.candidate.skills.join(', ') || '-'}</p>
            </div>

            <div>
              <h4 className="font-semibold text-[#0F2240] mb-1">Pengalaman</h4>
              {detail.candidate.experience.length === 0 ? (
                <p className="text-slate-500">Belum ada pengalaman tercatat.</p>
              ) : (
                <ul className="space-y-1.5">
                  {detail.candidate.experience.map((ex, i) => (
                    <li key={i} className="rounded-lg border border-slate-100 p-2.5">
                      <p className="font-semibold text-[#0F2240]">{ex.title} — {ex.company}</p>
                      <p className="text-[11px] text-slate-500">{ex.period}</p>
                      {ex.description && <p className="mt-1">{ex.description}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <h4 className="font-semibold text-[#0F2240] mb-1 inline-flex items-center gap-1">
                <Award className="h-3.5 w-3.5 text-[#C59A3D]" />
                <span>Sertifikasi ({detail.certificates.length + detail.trainingCerts.length})</span>
              </h4>
              {detail.certificates.length === 0 && detail.trainingCerts.length === 0 ? (
                <p className="text-slate-500">Belum ada sertifikasi publik.</p>
              ) : (
                <ul className="space-y-1">
                  {detail.certificates.map((ct) => (
                    <li key={ct.id} className="flex items-center justify-between border-b border-slate-100 py-1">
                      <span>{ct.title} ({ct.issuer})</span>
                      <span className="text-[11px] text-slate-500">{ct.certNumber}</span>
                    </li>
                  ))}
                  {detail.trainingCerts.map((tc) => (
                    <li key={tc.id} className="flex items-center justify-between border-b border-slate-100 py-1">
                      <span>{tc.name} {tc.jp ? `(${tc.jp})` : ''}</span>
                      <span className="text-[11px] text-slate-500">{formatDateID(tc.uploadedAt)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <h4 className="font-semibold text-[#0F2240] mb-1">Portofolio ({detail.portfolios.length})</h4>
              {detail.portfolios.length === 0 ? (
                <p className="text-slate-500">Belum ada karya portofolio yang dibagikan.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {detail.portfolios.map((pf) => (
                    <div key={pf.id} className="rounded-lg border border-slate-200 p-2.5">
                      <p className="font-semibold text-[#0F2240]">{pf.title}</p>
                      <p className="text-[11px] text-slate-500">{pf.category} · {pf.year}</p>
                      <p className="mt-1 line-clamp-2">{pf.description}</p>
                      {pf.projectUrl && (
                        <a href={pf.projectUrl} target="_blank" rel="noopener noreferrer" className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-[#9E771E] hover:underline">
                          <span>Buka Tautan</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
