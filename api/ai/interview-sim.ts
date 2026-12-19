import { authorizeAiRequest, extractGeminiError, parseJsonBody } from '../_shared';

export default async function handler(req: any, res: any) {
  const ctx = await authorizeAiRequest(req, res);
  if (!ctx) return;

  const body = parseJsonBody(req);
  if (!body) {
    res.status(400).json({ error: 'Format atau ukuran permintaan tidak valid.' });
    return;
  }

  const targetRole = String(body.targetRole || '').trim().slice(0, 120);
  const companyType = String(body.companyType || 'Industri Umum').trim().slice(0, 100);
  const messages = Array.isArray(body.messages) ? body.messages.slice(-16) : [];

  if (!targetRole) {
    res.status(400).json({ error: 'Posisi tujuan wawancara wajib diisi.' });
    return;
  }

  try {
    const historyText = messages
      .map((m: any) => `${m?.sender === 'user' ? 'Kandidat' : 'Pewawancara HR'}: ${String(m?.text || '').slice(0, 1200)}`)
      .join('\n');

    const prompt = historyText
      ? `Lanjutkan simulasi wawancara kerja untuk posisi "${targetRole}" (${companyType}).\nRiwayat percakapan:\n${historyText}\nBerikan evaluasi singkat jawaban terakhir kandidat (kekuatan & saran perbaikan konkret), lalu ajukan 1 pertanyaan wawancara lanjutan yang relevan dalam Bahasa Indonesia profesional.`
      : `Mulai simulasi wawancara kerja untuk lulusan SMA/SMK pada posisi "${targetRole}" (${companyType}). Sapa kandidat dengan ramah dan ajukan 1 pertanyaan pembuka wawancara yang realistis dalam Bahasa Indonesia.`;

    const interaction = await ctx.ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      system_instruction:
        'Anda adalah Pewawancara HR profesional untuk BKK SMA Negeri 1 Subah (Ganesha Career Center). Gunakan Bahasa Indonesia yang sopan, realistis, jelas, dan membangun. Gunakan format JSON sesuai skema.',
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            reply: { type: 'string', description: 'Pertanyaan wawancara selanjutnya atau sapaan pembuka.' },
            feedback: { type: 'string', description: 'Evaluasi singkat atas jawaban terakhir kandidat (kosong jika pembuka).' },
            strengths: { type: 'array', items: { type: 'string' }, description: 'Poin kuat kandidat.' },
            improvements: { type: 'array', items: { type: 'string' }, description: 'Saran perbaikan praktis.' },
            readinessScore: {
              type: 'integer',
              description: 'Skor kesiapan 0-100 berdasarkan jawaban terakhir, atau 0 jika belum ada jawaban.',
            },
          },
          required: ['reply', 'feedback', 'strengths', 'improvements', 'readinessScore'],
        },
      },
    });

    const parsed = JSON.parse(interaction.output_text?.trim() || '{}');
    res.status(200).json(parsed);
  } catch (err) {
    const mapped = extractGeminiError(err);
    res.status(mapped.status).json({ error: mapped.message });
  }
}
