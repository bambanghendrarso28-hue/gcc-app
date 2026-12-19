import { authorizeAiRequest, extractGeminiError, parseJsonBody } from '../_shared';

export default async function handler(req: any, res: any) {
  const ctx = await authorizeAiRequest(req, res);
  if (!ctx) return;

  const body = parseJsonBody(req);
  if (!body) {
    res.status(400).json({ error: 'Format atau ukuran permintaan tidak valid.' });
    return;
  }

  const demandList = Array.isArray(body.competencyDemand) ? body.competencyDemand.slice(0, 20) : [];
  const totalParticipants = Math.max(0, Math.min(100_000, Math.round(Number(body.participants || 0))));
  const openJobs = Math.max(0, Math.min(100_000, Math.round(Number(body.openJobs || 0))));

  const dataSummary = demandList.length > 0
    ? `Data kebutuhan kompetensi industri vs ketersediaan skill lulusan: ${JSON.stringify(demandList)}. Total peserta: ${totalParticipants}, lowongan aktif: ${openJobs}.`
    : 'Belum ada tabel angka kebutuhan kompetensi yang dikirim; berikan panduan umum prioritas pelatihan kerja lulusan SMA/SMK tanpa mengarang statistik.';

  try {
    const interaction = await ctx.ai.interactions.create({
      model: 'gemini-helium',
      input: `${dataSummary} Berikan ringkasan eksekutif 3 rekomendasi pelatihan prioritas untuk BKK SMA Negeri 1 Subah dalam Bahasa Indonesia.`,
      system_instruction:
        'Anda adalah analis kurikulum & penyerapan tenaga kerja BKK SMA Negeri 1 Subah. Jawab ringkas, berbasis data yang diberikan, tanpa mengarang statistik.',
      store: false,
    });

    res.status(200).json({ analysis: interaction.output_text?.trim() || '' });
  } catch (err) {
    const mapped = extractGeminiError(err);
    res.status(mapped.status).json({ error: mapped.message });
  }
}
