import { authorizeAiRequest, extractGeminiError, parseJsonBody } from '../_shared';

export default async function handler(req: any, res: any) {
  const ctx = await authorizeAiRequest(req, res);
  if (!ctx) return;

  const body = parseJsonBody(req);
  if (!body) {
    res.status(400).json({ error: 'Format atau ukuran permintaan tidak valid.' });
    return;
  }

  const question = String(body.question || '').trim().slice(0, 1500);
  if (question.length < 5) {
    res.status(400).json({ error: 'Tuliskan pertanyaan karier Anda terlebih dahulu.' });
    return;
  }

  const major = String(body.major || '').trim().slice(0, 80);
  const graduationYear = body.graduationYear ? String(body.graduationYear).slice(0, 8) : '';
  const status = String(body.employmentStatus || '').trim().slice(0, 40);
  const skills = Array.isArray(body.skills)
    ? body.skills.slice(0, 15).map((s: any) => String(s).slice(0, 40)).join(', ')
    : '';

  const context = major || graduationYear || status || skills
    ? `Konteks peserta: jurusan ${major || '-'}, lulus ${graduationYear || '-'}, status ${status || '-'}, keahlian: ${skills || 'belum diisi'}.`
    : 'Peserta belum menyertakan detail profil karier.';

  try {
    const interaction = await ctx.ai.interactions.create({
      model: 'gemini-helium',
      input: `${context}\n\nPertanyaan konsultasi: ${question}`,
      system_instruction:
        'Anda adalah Konselor Karier resmi Ganesha Career Center BKK SMA Negeri 1 Subah. Berikan panduan praktis, terstruktur, realistis, dan ramah bagi lulusan SMA/SMK dalam Bahasa Indonesia. Gunakan paragraf singkat atau poin yang mudah dibaca.',
      store: false,
    });

    res.status(200).json({ advice: interaction.output_text?.trim() || 'Belum ada jawaban yang dihasilkan.' });
  } catch (err) {
    const mapped = extractGeminiError(err);
    res.status(mapped.status).json({ error: mapped.message });
  }
}
