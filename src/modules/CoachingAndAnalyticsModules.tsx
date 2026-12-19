import React, { useEffect, useState } from 'react';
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
import { ChevronDown, Download, Mic, Plus, Send, Sparkles } from 'lucide-react';
import { ConsultationSession, DashboardSummary, FaqItem, SafeUser } from '../types/gcc';
import { apiRequest, exportRowsToCsv, formatDateID } from '../services/api';
import { DataTable, Modal, SectionHeader, useToast } from '../components/ui';

// ---------------------------------------------------------------------------
// Module 21: Help Center & FAQ
// ---------------------------------------------------------------------------
export const HelpFaqModule: React.FC<{ user: SafeUser }> = ({ user }) => {
  const { pushToast } = useToast();
  const [faqs, setFaqs] = useState<FaqItem[]>([]);
  const [search, setSearch] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState({ category: 'Akun & Keamanan', question: '', answer: '' });
  const isStaff = user.role === 'super_admin' || user.role === 'admin_bkk';

  const load = async () => {
    const res = await apiRequest<{ items: FaqItem[] }>('/api/faqs');
    setFaqs(res.items || []);
  };
  useEffect(() => { void load(); }, []);

  const filtered = faqs.filter((f) => `${f.category} ${f.question} ${f.answer}`.toLowerCase().includes(search.toLowerCase()));

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/faqs', { method: 'POST', body: JSON.stringify(form) });
      pushToast('Pertanyaan FAQ ditambahkan.');
      setAddOpen(false);
      setForm({ category: 'Akun & Keamanan', question: '', answer: '' });
      await load();
    } catch (e: any) { pushToast(e.message, 'error'); }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Pusat Bantuan & FAQ"
        subtitle="Panduan penggunaan lengkap untuk peserta, alumni, perusahaan mitra, dan administrator."
        actions={isStaff && (
          <button type="button" onClick={() => setAddOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white">
            <Plus className="h-3.5 w-3.5" />
            <span>Tambah FAQ</span>
          </button>
        )}
      />
      <input
        type="text"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Cari topik bantuan (contoh: sertifikat, CV, privasi)..."
        className="w-full max-w-md rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm focus:border-[#0F2240] focus:outline-none"
      />
      <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white overflow-hidden">
        {filtered.map((f) => {
          const isOpen = openId === f.id;
          return (
            <div key={f.id}>
              <button type="button" onClick={() => setOpenId(isOpen ? null : f.id)} className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left hover:bg-slate-50">
                <div>
                  <span className="block text-[11px] font-medium text-[#9E771E]">{f.category}</span>
                  <span className="text-sm font-semibold text-[#0F2240]">{f.question}</span>
                </div>
                <ChevronDown className={`h-4 w-4 text-slate-400 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
              </button>
              {isOpen && <p className="px-5 pb-4 text-xs sm:text-sm text-slate-600 leading-relaxed">{f.answer}</p>}
            </div>
          );
        })}
      </div>
      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Tambah Pertanyaan FAQ">
        <form onSubmit={handleAdd} className="space-y-3">
          <div><label className="text-xs font-medium text-slate-700">Kategori</label><input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          <div><label className="text-xs font-medium text-slate-700">Pertanyaan *</label><input required value={form.question} onChange={(e) => setForm({ ...form, question: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          <div><label className="text-xs font-medium text-slate-700">Jawaban *</label><textarea required rows={3} value={form.answer} onChange={(e) => setForm({ ...form, answer: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAddOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs">Batal</button>
            <button type="submit" className="rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white">Simpan</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Module 22: Career Consultation (Booking + Server-side Gemini Advisor)
// ---------------------------------------------------------------------------
export const CareerConsultationModule: React.FC<{ user: SafeUser }> = ({ user }) => {
  const { pushToast } = useToast();
  const [sessions, setSessions] = useState<ConsultationSession[]>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ topic: '', category: 'Karier', preferredDate: '', preferredTime: '09:00', notes: '' });
  const [aiQuestion, setAiQuestion] = useState('');
  const [aiAdvice, setAiAdvice] = useState('');
  const [aiError, setAiError] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const isStaff = user.role === 'super_admin' || user.role === 'admin_bkk' || user.role === 'konselor';

  const load = async () => {
    try { setSessions((await apiRequest<{ items: ConsultationSession[] }>('/api/consultations')).items || []); }
    catch (e: any) { pushToast(e.message, 'error'); }
  };
  useEffect(() => { void load(); }, []);

  const handleBook = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/consultations', { method: 'POST', body: JSON.stringify(form) });
      pushToast('Permintaan konsultasi karier terkirim.');
      setOpen(false);
      await load();
    } catch (e: any) { pushToast(e.message, 'error'); }
  };

  const updateStatus = async (id: string, status: string) => {
    try {
      await apiRequest(`/api/consultations/${id}`, { method: 'PUT', body: JSON.stringify({ status }) });
      pushToast(`Status konsultasi diubah ke ${status}.`);
      await load();
    } catch (e: any) { pushToast(e.message, 'error'); }
  };

  const askAdvisor = async () => {
    if (!aiQuestion.trim()) return;
    setAiBusy(true);
    setAiError('');
    setAiAdvice('');
    try {
      const res = await apiRequest<{ advice: string }>('/api/ai/career-consult', {
        method: 'POST',
        body: JSON.stringify({ question: aiQuestion }),
      });
      setAiAdvice(res.advice);
    } catch (e: any) {
      setAiError(e.message);
    } finally {
      setAiBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Konsultasi Karier"
        subtitle="Ajukan sesi tatap muka bersama konselor BKK atau minta saran cepat berbasis profil karier Anda."
        actions={
          <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white">
            <Plus className="h-3.5 w-3.5" />
            <span>Jadwalkan Sesi Konselor</span>
          </button>
        }
      />

      {/* Quick AI Career Guidance */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#9E771E]">
          <Sparkles className="h-4 w-4" />
          <span>Asisten Saran Karier Instan</span>
        </div>
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            value={aiQuestion}
            onChange={(e) => setAiQuestion(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void askAdvisor()}
            placeholder="Contoh: Bagaimana cara menyiapkan diri untuk posisi staf administrasi gudang?"
            className="flex-1 rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm focus:border-[#0F2240] focus:outline-none"
          />
          <button type="button" disabled={aiBusy} onClick={() => void askAdvisor()} className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0F2240] px-5 py-2.5 text-xs font-semibold text-white disabled:opacity-60">
            <Send className="h-3.5 w-3.5" />
            <span>{aiBusy ? 'Memproses...' : 'Tanya Saran'}</span>
          </button>
        </div>
        {aiError && <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{aiError}</p>}
        {aiAdvice && <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-4 text-xs sm:text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">{aiAdvice}</div>}
      </div>

      <DataTable
        data={sessions}
        searchPlaceholder="Cari topik atau nama peserta..."
        columns={[
          { key: 'topic', label: 'Topik Konsultasi', sortable: true, render: (r) => (<div><p className="font-semibold text-[#0F2240]">{r.topic}</p><p className="text-[11px] text-slate-500">{r.participantName}</p></div>) },
          { key: 'category', label: 'Kategori' },
          { key: 'preferredDate', label: 'Jadwal', render: (r) => `${formatDateID(r.preferredDate)} · ${r.preferredTime}` },
          { key: 'status', label: 'Status', render: (r) => isStaff ? (
            <select value={r.status} onChange={(e) => void updateStatus(r.id, e.target.value)} className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px]">
              <option>Menunggu</option><option>Dijadwalkan</option><option>Selesai</option><option>Dibatalkan</option>
            </select>
          ) : r.status },
        ]}
      />

      <Modal open={open} onClose={() => setOpen(false)} title="Ajukan Sesi Konsultasi Karier">
        <form onSubmit={handleBook} className="space-y-3">
          <div><label className="text-xs font-medium text-slate-700">Topik *</label><input required value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-xs font-medium text-slate-700">Kategori</label><select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white"><option>Karier</option><option>CV & Portofolio</option><option>Wawancara</option><option>Studi Lanjut</option><option>Wirausaha</option></select></div>
            <div><label className="text-xs font-medium text-slate-700">Tanggal *</label><input required type="date" value={form.preferredDate} onChange={(e) => setForm({ ...form, preferredDate: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          </div>
          <div><label className="text-xs font-medium text-slate-700">Catatan</label><textarea rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs">Batal</button>
            <button type="submit" className="rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white">Kirim Permintaan</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Module 23: Interview Simulation (Server-side Gemini API)
// ---------------------------------------------------------------------------
export const InterviewSimModule: React.FC = () => {
  const [targetRole, setTargetRole] = useState('Operator Quality Control Junior');
  const [companyType, setCompanyType] = useState('Manufaktur & Industri');
  const [messages, setMessages] = useState<Array<{ sender: 'hr' | 'user'; text: string; feedback?: string; score?: number }>>([]);
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [lastTips, setLastTips] = useState<{ strengths: string[]; improvements: string[]; score: number } | null>(null);

  const sendTurn = async (nextMsgs: typeof messages) => {
    setBusy(true);
    setError('');
    try {
      const res = await apiRequest<{
        reply: string;
        feedback: string;
        strengths: string[];
        improvements: string[];
        readinessScore: number;
      }>('/api/ai/interview-sim', {
        method: 'POST',
        body: JSON.stringify({ targetRole, companyType, messages: nextMsgs }),
      });
      setMessages([...nextMsgs, { sender: 'hr', text: res.reply, feedback: res.feedback || undefined, score: res.readinessScore || undefined }]);
      if (res.strengths?.length || res.improvements?.length || res.readinessScore > 0) {
        setLastTips({ strengths: res.strengths || [], improvements: res.improvements || [], score: res.readinessScore || 0 });
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const startSession = () => {
    setMessages([]);
    setLastTips(null);
    void sendTurn([]);
  };

  const submitAnswer = () => {
    if (!answer.trim() || busy) return;
    const next = [...messages, { sender: 'user' as const, text: answer.trim() }];
    setMessages(next);
    setAnswer('');
    void sendTurn(next);
  };

  return (
    <div className="space-y-5">
      <SectionHeader title="Simulasi Wawancara Kerja" subtitle="Latih jawaban wawancara secara interaktif bersama pewawancara virtual HR dengan umpan balik langsung." />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col sm:flex-row gap-3">
            <input value={targetRole} onChange={(e) => setTargetRole(e.target.value)} placeholder="Posisi yang dilamar" className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            <input value={companyType} onChange={(e) => setCompanyType(e.target.value)} placeholder="Bidang industri" className="sm:w-52 rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            <button type="button" disabled={busy} onClick={startSession} className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0">
              <Mic className="h-3.5 w-3.5 text-[#D8B565]" />
              <span>{messages.length ? 'Ulangi Sesi' : 'Mulai Simulasi'}</span>
            </button>
          </div>

          {error && <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">{error}</div>}

          <div className="rounded-xl border border-slate-200 bg-white min-h-[340px] flex flex-col">
            <div className="flex-1 p-5 space-y-4 overflow-y-auto max-h-[460px]">
              {messages.length === 0 ? (
                <p className="text-center py-16 text-xs text-slate-400">Masukkan posisi tujuan lalu klik <strong>Mulai Simulasi</strong> untuk menerima pertanyaan pembuka dari pewawancara.</p>
              ) : messages.map((m, idx) => (
                <div key={idx} className={`flex flex-col ${m.sender === 'user' ? 'items-end' : 'items-start'}`}>
                  <span className="text-[11px] font-medium text-slate-400 mb-1">{m.sender === 'user' ? 'Jawaban Anda' : 'Pewawancara HR'}</span>
                  <div className={`max-w-[88%] rounded-xl px-4 py-3 text-sm leading-relaxed ${m.sender === 'user' ? 'bg-[#0F2240] text-white' : 'bg-[#F4F6F9] text-[#0F2240] border border-slate-200'}`}>
                    {m.feedback && <p className="mb-2 pb-2 border-b border-slate-300/70 text-xs text-[#9E771E]"><strong>Evaluasi:</strong> {m.feedback}</p>}
                    <p>{m.text}</p>
                  </div>
                </div>
              ))}
            </div>
            {messages.length > 0 && (
              <div className="border-t border-slate-200 p-3 flex gap-2">
                <input
                  value={answer}
                  onChange={(e) => setAnswer(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && submitAnswer()}
                  placeholder="Ketik jawaban wawancara Anda..."
                  className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0F2240] focus:outline-none"
                />
                <button type="button" disabled={busy || !answer.trim()} onClick={submitAnswer} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
                  <Send className="h-3.5 w-3.5" />
                  <span>Kirim</span>
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-4 rounded-xl border border-slate-200 bg-white p-5 h-fit space-y-4">
          <h3 className="text-sm font-semibold text-[#0F2240]">Ringkasan Evaluasi Terakhir</h3>
          {lastTips ? (
            <>
              <div className="border-b border-slate-100 pb-3">
                <p className="text-xs text-slate-500">Kesiapan Jawaban</p>
                <p className="font-display text-3xl font-bold text-[#0F2240] tabular-nums">{lastTips.score}/100</p>
              </div>
              <div>
                <p className="text-xs font-semibold text-emerald-800 mb-1">Poin Kuat</p>
                <ul className="space-y-1 text-xs text-slate-600 list-disc pl-4">
                  {lastTips.strengths.map((s, i) => <li key={i}>{s}</li>)}
                </ul>
              </div>
              <div>
                <p className="text-xs font-semibold text-[#9E771E] mb-1">Saran Perbaikan</p>
                <ul className="space-y-1 text-xs text-slate-600 list-disc pl-4">
                  {lastTips.improvements.map((s, i) => <li key={i}>{s}</li>)}
                </ul>
              </div>
            </>
          ) : (
            <p className="text-xs text-slate-500 leading-relaxed">Setelah Anda mengirim jawaban, poin kekuatan, saran perbaikan, dan skor kesiapan akan tampil di panel ini.</p>
          )}
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Module 24: Industry Competency Demand Analysis
// ---------------------------------------------------------------------------
export const CompetencyAnalysisModule: React.FC = () => {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [aiText, setAiText] = useState('');
  const [aiError, setAiError] = useState('');
  const [aiBusy, setAiBusy] = useState(false);

  useEffect(() => {
    void apiRequest<DashboardSummary>('/api/dashboard/summary').then(setSummary).catch(() => {});
  }, []);

  const runAi = async () => {
    setAiBusy(true); setAiError(''); setAiText('');
    try { setAiText((await apiRequest<{ analysis: string }>('/api/ai/competency-match', { method: 'POST' })).analysis); }
    catch (e: any) { setAiError(e.message); }
    finally { setAiBusy(false); }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Analisis Kebutuhan Kompetensi Industri"
        subtitle="Perbandingan kompetensi yang paling dibutuhkan mitra industri dibandingkan ketersediaan skill lulusan."
        actions={
          <button type="button" disabled={aiBusy} onClick={() => void runAi()} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white">
            <Sparkles className="h-3.5 w-3.5 text-[#D8B565]" />
            <span>{aiBusy ? 'Menganalisis...' : 'Ringkasan Rekomendasi Pelatihan'}</span>
          </button>
        }
      />

      {aiError && <p className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">{aiError}</p>}
      {aiText && <div className="rounded-xl border border-[#C59A3D]/40 bg-[#F7EFE0]/50 p-5 text-sm text-[#0F2240] whitespace-pre-wrap leading-relaxed">{aiText}</div>}

      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="h-72">
          {!summary?.competencyDemand.length ? (
            <div className="flex h-full items-center justify-center text-xs text-slate-400">Belum ada pemetaan kompetensi dari lowongan dan profil peserta.</div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={summary.competencyDemand}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="skill" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="demand" name="Kebutuhan Industri" fill="#0F2240" radius={[4, 4, 0, 0]} />
                <Bar dataKey="supply" name="Ketersediaan Alumni" fill="#C59A3D" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      <DataTable
        data={(summary?.competencyDemand || []).map((c) => ({ ...c, id: c.skill }))}
        searchPlaceholder="Cari kompetensi..."
        exportFilename="gcc-analisis-kompetensi.csv"
        columns={[
          { key: 'skill', label: 'Kompetensi', sortable: true },
          { key: 'demand', label: 'Kebutuhan Lowongan', align: 'right', sortable: true },
          { key: 'supply', label: 'Dikuasai Peserta', align: 'right', sortable: true },
          { key: 'gap', label: 'Kesenjangan', align: 'right', sortable: true },
        ]}
      />
    </div>
  );
};

// ---------------------------------------------------------------------------
// Module 25: BKK Performance Evaluation Dashboard
// ---------------------------------------------------------------------------
export const BkkEvaluationModule: React.FC = () => {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  useEffect(() => {
    void apiRequest<DashboardSummary>('/api/dashboard/summary').then(setSummary).catch(() => {});
  }, []);
  if (!summary) return <p className="text-xs text-slate-500">Memuat evaluasi kinerja BKK...</p>;

  const exportKpi = () => {
    exportRowsToCsv(
      'gcc-evaluasi-bkk.csv',
      ['Indikator', 'Nilai'],
      [
        { Indikator: 'Total Peserta & Alumni', Nilai: summary.totals.participants },
        { Indikator: 'Alumni Bekerja/Wirausaha', Nilai: summary.totals.alumniEmployed },
        { Indikator: 'Tingkat Keterserapan (%)', Nilai: summary.totals.absorptionRate },
        { Indikator: 'Perusahaan Mitra Terverifikasi', Nilai: summary.totals.companiesVerified },
        { Indikator: 'Lowongan Aktif', Nilai: summary.totals.openJobs },
        { Indikator: 'Total Lamaran', Nilai: summary.totals.applications },
        { Indikator: 'Undangan Wawancara', Nilai: summary.totals.interviews },
        { Indikator: 'Sertifikat Digital Sah', Nilai: summary.totals.certificates },
      ],
    );
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Dashboard Evaluasi Kinerja BKK"
        subtitle="Indikator kinerja utama Bursa Kerja Khusus SMA Negeri 1 Subah berdasarkan data aktual database."
        actions={
          <button type="button" onClick={exportKpi} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2240] px-4 py-2 text-xs font-semibold text-white">
            <Download className="h-3.5 w-3.5 text-[#D8B565]" />
            <span>Ekspor Laporan KPI</span>
          </button>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Tingkat Keterserapan', value: `${summary.totals.absorptionRate}%`, note: `${summary.totals.alumniEmployed} dari ${summary.totals.participants} lulusan` },
          { label: 'Rasio Lowongan / Mitra', value: summary.totals.companiesVerified ? (summary.totals.openJobs / summary.totals.companiesVerified).toFixed(1) : '0.0', note: `${summary.totals.openJobs} lowongan aktif` },
          { label: 'Konversi ke Wawancara', value: summary.totals.applications ? `${Math.round((summary.totals.interviews / summary.totals.applications) * 100)}%` : '0%', note: `${summary.totals.interviews} dari ${summary.totals.applications} lamaran` },
          { label: 'Sertifikasi Terbit', value: summary.totals.certificates, note: 'Tersedia verifikasi QR publik' },
        ].map((k) => (
          <div key={k.label} className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs text-slate-500">{k.label}</p>
            <p className="mt-2 font-display text-3xl font-bold text-[#0F2240] tabular-nums">{k.value}</p>
            <p className="mt-1 text-[11px] text-[#9E771E]">{k.note}</p>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-semibold text-[#0F2240] mb-4">Keterserapan Alumni per Tahun Angkatan</h3>
        <div className="h-72">
          {summary.alumniGrowth.length === 0 ? (
            <div className="flex h-full items-center justify-center text-xs text-slate-400">Belum ada data alumni.</div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={summary.alumniGrowth}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="year" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="bekerja" name="Bekerja" fill="#0F2240" radius={[4, 4, 0, 0]} />
                <Bar dataKey="wirausaha" name="Wirausaha" fill="#C59A3D" radius={[4, 4, 0, 0]} />
                <Bar dataKey="kuliah" name="Kuliah" fill="#476B9E" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
    </div>
  );
};
