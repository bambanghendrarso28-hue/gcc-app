import React, { useEffect, useState } from 'react';
import { jsPDF } from 'jspdf';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { apiRequest, exportRowsToCsv, exportRowsToExcel } from '../../services/api';
import { EmptyState, KpiCard, ModuleSkeleton, useToast } from '../../components/ui';

interface AnalyticsData {
  companyName: string;
  totals: {
    totalJobs: number;
    totalApplicants: number;
    inSelection: number;
    accepted: number;
    rejected: number;
    confirmedPlacements: number;
    pendingPlacements: number;
  };
  stageStats: Array<{ stage: string; count: number }>;
  competencyGap: Array<{ skill: string; demand: number; supply: number; gap: number }>;
  historyRows: Array<Record<string, any>>;
}

export const CompanyAnalyticsTab: React.FC<{ companyId: string }> = ({ companyId }) => {
  const { pushToast } = useToast();
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void (async () => {
      setLoading(true);
      try {
        const res = await apiRequest<AnalyticsData>(
          `/api/company-portal/analytics?companyId=${encodeURIComponent(companyId)}`,
        );
        setData(res);
      } catch (e: any) {
        pushToast(e.message, 'error');
      } finally {
        setLoading(false);
      }
    })();
  }, [companyId]);

  const exportPdf = () => {
    if (!data) return;
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    doc.setFillColor(15, 34, 64);
    doc.rect(0, 0, 595, 76, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(16);
    doc.text(`Laporan Rekrutmen — ${data.companyName}`, 40, 38);
    doc.setFontSize(10);
    doc.setTextColor(216, 181, 101);
    doc.text(`Ganesha Career Center · BKK SMA Negeri 1 Subah · ${new Date().toLocaleDateString('id-ID')}`, 40, 56);

    let y = 108;
    doc.setTextColor(15, 34, 64);
    doc.setFontSize(12);
    doc.text('Ringkasan Statistik', 40, y);
    y += 18;
    doc.setTextColor(51, 65, 85);
    doc.setFontSize(10);
    const t = data.totals;
    [
      `Total Lowongan: ${t.totalJobs}`,
      `Total Pelamar: ${t.totalApplicants}`,
      `Dalam Seleksi: ${t.inSelection}`,
      `Diterima / Menunggu Mulai: ${t.accepted}`,
      `Tidak Diterima: ${t.rejected}`,
      `Penempatan Terkonfirmasi: ${t.confirmedPlacements}`,
      `Penempatan Menunggu Konfirmasi: ${t.pendingPlacements}`,
    ].forEach((line) => {
      doc.text(line, 40, y);
      y += 15;
    });

    y += 12;
    doc.setTextColor(15, 34, 64);
    doc.setFontSize(12);
    doc.text('Riwayat Rekrutmen (Terbaru)', 40, y);
    y += 16;
    doc.setFontSize(9);
    doc.setTextColor(51, 65, 85);
    data.historyRows.slice(0, 22).forEach((r) => {
      if (y > 780) { doc.addPage(); y = 40; }
      doc.text(`${r.tanggal} | ${r.kandidat} | ${r.posisi} | ${r.tahap} | ${r.kecocokan}`, 40, y);
      y += 13;
    });

    doc.save(`laporan-rekrutmen-${data.companyName.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`);
    pushToast('Laporan PDF berhasil diunduh.');
  };

  const handleExcel = async () => {
    if (!data) return;
    await exportRowsToExcel(
      `rekrutmen-${data.companyName.replace(/[^a-zA-Z0-9_-]/g, '_')}.xlsx`,
      'Riwayat Rekrutmen',
      data.historyRows.length ? data.historyRows : [{ info: 'Belum ada data rekrutmen' }],
    );
    pushToast('Ekspor Excel (.xlsx) berhasil diunduh.');
  };

  const handleCsv = () => {
    if (!data) return;
    exportRowsToCsv(
      `rekrutmen-${data.companyName.replace(/[^a-zA-Z0-9_-]/g, '_')}.csv`,
      ['id', 'tanggal', 'kandidat', 'jurusan', 'tahunLulus', 'posisi', 'tahap', 'kecocokan'],
      data.historyRows,
    );
    pushToast('Ekspor CSV berhasil diunduh.');
  };

  if (loading) return <ModuleSkeleton />;
  if (!data) return <EmptyState title="Analitik belum tersedia" description="Muat ulang halaman untuk mencoba kembali." />;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-[#0F2240]">Analitik & Laporan Rekrutmen</h2>
          <p className="text-xs text-slate-500">Statistik seleksi, penerimaan, penempatan, kesenjangan kompetensi, dan ekspor PDF/Excel/CSV.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={exportPdf} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2240] px-3 py-2 text-xs font-semibold text-white">
            <FileText className="h-3.5 w-3.5 text-[#D8B565]" />
            <span>PDF</span>
          </button>
          <button type="button" onClick={() => void handleExcel()} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-[#0F2240] hover:bg-slate-50">
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
            <span>Excel</span>
          </button>
          <button type="button" onClick={handleCsv} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-[#0F2240] hover:bg-slate-50">
            <Download className="h-3.5 w-3.5" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="Total Pelamar" value={data.totals.totalApplicants} />
        <KpiCard label="Dalam Seleksi" value={data.totals.inSelection} accent="gold" />
        <KpiCard label="Diterima" value={data.totals.accepted} accent="emerald" />
        <KpiCard label="Terkonfirmasi Kerja" value={data.totals.confirmedPlacements} accent="emerald" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-[#0F2240] mb-3">Corong Tahap Seleksi</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.stageStats}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="stage" tick={{ fontSize: 9, fill: '#475569' }} interval={0} angle={-18} textAnchor="end" height={58} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip />
                <Bar dataKey="count" name="Kandidat" fill="#0F2240" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-[#0F2240] mb-3">Analisis Kebutuhan vs Ketersediaan Kompetensi</h3>
          {data.competencyGap.length === 0 ? (
            <p className="text-xs text-slate-500 py-16 text-center">Tambahkan kompetensi dibutuhkan pada lowongan untuk melihat analisis gap.</p>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.competencyGap}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="skill" tick={{ fontSize: 10, fill: '#475569' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="demand" name="Kebutuhan" fill="#0F2240" />
                  <Bar dataKey="supply" name="Tersedia (Consent)" fill="#C59A3D" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
