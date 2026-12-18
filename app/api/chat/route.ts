import { after } from 'next/server';
import { client, friendlyError, GEN_MODEL, MOCK, resolveModel } from '@/lib/anthropic';
import { ensureSchema, newId, q } from '@/lib/db';
import { Att, readUploads, toBlocks } from '@/lib/files';
import { jsonError } from '@/lib/http';
import { budgetBlock, logUsage } from '@/lib/pricing';
import { CHAT_SYSTEM } from '@/lib/prompts';
import { cleanFormats, createJob, FILE_TOOL, runJob } from '@/lib/skillgen';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// Pembuatan file berjalan di latar belakang (after) dan butuh waktu; beri batas selapang mungkin.
export const maxDuration = 800;

const HISTORY_LIMIT = 30;
const MAX_ROUNDS = 3;
const ATT_FOR_GEN = 6; // lampiran terbaru yang diteruskan ke desainer file

/** Rujukan file di pesan asisten. kind 'job' = file baru; 'ppt'/'doc' = artefak lama (versi template). */
interface ArtRef { id: string; kind: 'job' | 'ppt' | 'doc'; title: string; formats?: string[]; items?: number }

export async function POST(req: Request) {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return jsonError('Permintaan tidak valid atau file terlalu besar.');
  }
  const message = String(form.get('message') || '').trim();
  const chatIdIn = String(form.get('chatId') || '');
  const model = resolveModel(form.get('model'));
  let atts: Att[] = [];
  try {
    atts = await readUploads(form);
  } catch (e: any) {
    return jsonError(e.message);
  }
  if (!message && !atts.length) return jsonError('Pesan kosong.');

  await ensureSchema();
  const blocked = await budgetBlock();
  if (blocked) return jsonError(blocked, 429);

  let chatId = chatIdIn;
  if (chatId) {
    const ex = await q('select id from chats where id = $1', [chatId]);
    if (!ex.length) return jsonError('Percakapan tidak ditemukan.', 404);
  } else {
    chatId = newId();
    const title = (message || atts[0]?.name || 'Percakapan baru').replace(/\s+/g, ' ').slice(0, 60);
    await q('insert into chats(id, title) values ($1,$2)', [chatId, title]);
  }

  const ins = await q('insert into messages(chat_id, role, content) values ($1,$2,$3) returning id', [chatId, 'user', message]);
  const userMsgId = ins[0].id;
  for (const a of atts) {
    await q('insert into attachments(message_id, name, kind, media_type, size, content) values ($1,$2,$3,$4,$5,$6)', [
      userMsgId, a.name, a.kind, a.mediaType, a.size, a.content,
    ]);
  }

  /* ---------- Susun riwayat (lampiran + catatan artefak) ---------- */
  const hist = (await q('select id, role, content, artifacts from messages where chat_id = $1 order by id desc limit $2', [chatId, HISTORY_LIMIT])).reverse();
  while (hist.length && hist[0].role !== 'user') hist.shift();

  const userIds = hist.filter((m) => m.role === 'user').map((m) => m.id);
  const attRows = userIds.length
    ? await q(
        `select message_id, name, kind, media_type, size, content from attachments where message_id in (${userIds.map((_, i) => '$' + (i + 1)).join(',')}) order by id`,
        userIds,
      )
    : [];

  const messages: any[] = [];
  for (const m of hist) {
    if (m.role === 'assistant') {
      let text: string = m.content || '';
      for (const a of Array.isArray(m.artifacts) ? (m.artifacts as ArtRef[]) : []) {
        text += a.kind === 'job'
          ? `\n\n[FILE ${(a.formats || []).join('+')} sudah dibuat dan ditampilkan ke pengguna. job_id=${a.id} judul="${a.title}"]`
          : `\n\n[FILE LAMA ${a.kind === 'ppt' ? 'presentasi' : 'dokumen'} judul="${a.title}" dibuat dengan sistem lama dan tidak bisa direvisi langsung; bila diminta mengubahnya, buat file baru lewat create_file dengan brief lengkap]`;
      }
      if (text.trim()) messages.push({ role: 'assistant', content: text.trim() });
      continue;
    }
    const mine: Att[] = attRows
      .filter((r) => String(r.message_id) === String(m.id))
      .map((r) => ({ name: r.name, kind: r.kind, mediaType: r.media_type, size: r.size, content: r.content }));
    const text = m.content || (mine.length ? 'Tolong baca dan analisis file terlampir.' : '');
    messages.push({ role: 'user', content: [...toBlocks(mine), { type: 'text', text }] });
  }
  if (messages.length >= 2) {
    const prev = messages[messages.length - 2];
    if (typeof prev.content === 'string') prev.content = [{ type: 'text', text: prev.content }];
    prev.content[prev.content.length - 1].cache_control = { type: 'ephemeral' };
  }

  /* ---------- Pekerjaan file di latar belakang ---------- */
  // Pekerjaan dimulai saat stream berjalan; after() menjaga fungsi tetap hidup (di Vercel)
  // sampai semuanya selesai, meski respons chat sudah ditutup.
  const bg: Promise<unknown>[] = [];
  after(async () => { await Promise.allSettled(bg); });
  const attBlocks = toBlocks(
    attRows.slice(-ATT_FOR_GEN).map((r) => ({ name: r.name, kind: r.kind, mediaType: r.media_type, size: r.size, content: r.content }) as Att),
  );

  /* ---------- Streaming NDJSON ---------- */
  const enc = new TextEncoder();
  const ac = new AbortController();
  req.signal.addEventListener('abort', () => ac.abort());
  let full = '';
  const created: ArtRef[] = [];
  let inTok = 0;
  let outTok = 0;

  const body = new ReadableStream({
    async start(controller) {
      const send = (o: object) => {
        try { controller.enqueue(enc.encode(JSON.stringify(o) + '\n')); } catch {}
      };
      const emitText = (t: string) => { full += t; send({ t: 'text', v: t }); };

      /** Memulai pekerjaan pembuatan file; mengembalikan hasil untuk tool_result. */
      async function startFile(input: any): Promise<{ ok: boolean; text: string }> {
        const formats = cleanFormats(input?.formats);
        if (!formats.length) return { ok: false, text: 'formats harus berisi pptx, docx, atau pdf.' };
        const brief = String(input?.brief || '').trim();
        if (brief.length < 20) return { ok: false, text: 'brief terlalu singkat. Panggil lagi dengan brief lengkap.' };
        const title = String(input?.title || 'Dokumen').replace(/\s+/g, ' ').trim().slice(0, 100) || 'Dokumen';
        let reviseJobId = String(input?.revise_job_id || '');
        if (reviseJobId) {
          const ok = await q('select id from jobs where id=$1 and chat_id=$2', [reviseJobId, chatId]);
          if (!ok.length) reviseJobId = '';
        }
        const jobId = await createJob(chatId, formats, title);
        bg.push(runJob({ jobId, chatId, formats, title, brief, model: GEN_MODEL, blocks: attBlocks, reviseJobId: reviseJobId || undefined }));
        const ref: ArtRef = { id: jobId, kind: 'job', title, formats };
        created.push(ref);
        send({ t: 'job', ...ref });
        return {
          ok: true,
          text: `Pembuatan file dimulai di latar belakang (job_id=${jobId}). Pengguna melihat kartu progres dan tombol unduh akan muncul otomatis saat selesai (sekitar 2-5 menit). Balas singkat saja; jangan menulis isi file.`,
        };
      }

      try {
        if (MOCK) {
          const wantPpt = /ppt|presentasi|slide/i.test(message);
          const wantDoc = /word|pdf|dokumen|laporan|memo|surat/i.test(message);
          if (wantPpt || wantDoc) {
            await startFile({
              formats: wantPpt ? ['pptx'] : ['docx', 'pdf'],
              title: wantPpt ? 'Deck uji' : 'Dokumen uji',
              brief: message || 'contoh uji pembuatan file dari mode MOCK',
            });
            emitText(`(mode uji) ${wantPpt ? 'Presentasi' : 'Dokumen'} sedang dibuat. Lihat kartu progres di bawah.`);
          } else {
            const reply = `(mode uji) Pesan diterima: "${message}". Lampiran: ${atts.map((a) => a.name).join(', ') || 'tidak ada'}.`;
            for (const w of reply.split(' ')) { emitText(w + ' '); await new Promise((r) => setTimeout(r, 25)); }
          }
          inTok = 800; outTok = 300;
        } else {
          let msgs = messages;
          for (let round = 0; round < MAX_ROUNDS; round++) {
            if (round > 0 && full.trim()) emitText('\n\n');
            const s = client().messages.stream(
              { model, max_tokens: 12000, system: CHAT_SYSTEM(), tools: [FILE_TOOL as any], messages: msgs },
              { signal: ac.signal },
            );
            s.on('text', (t: string) => emitText(t));
            const fin = await s.finalMessage();
            const u: any = fin.usage;
            inTok += (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + Math.round((u.cache_read_input_tokens || 0) * 0.1);
            outTok += u.output_tokens || 0;

            const uses = fin.content.filter((b: any) => b.type === 'tool_use') as any[];
            if (fin.stop_reason === 'max_tokens' && uses.length) {
              emitText('\n\n⚠️ Jawaban terpotong. Coba kirim ulang permintaan dengan lebih ringkas.');
              break;
            }
            if (fin.stop_reason !== 'tool_use' || !uses.length) break;

            const results: any[] = [];
            for (const tu of uses) {
              if (tu.name !== 'create_file') { results.push({ type: 'tool_result', tool_use_id: tu.id, is_error: true, content: 'Tool tidak dikenal.' }); continue; }
              const r = await startFile(tu.input).catch((e) => ({ ok: false, text: 'Gagal memulai: ' + (e?.message || 'error') }));
              results.push({ type: 'tool_result', tool_use_id: tu.id, is_error: !r.ok, content: r.text });
            }
            const assistantContent = fin.content.map((b: any) =>
              b.type === 'text' ? { type: 'text', text: b.text } : b.type === 'tool_use' ? { type: 'tool_use', id: b.id, name: b.name, input: b.input } : b,
            );
            msgs = [...msgs, { role: 'assistant', content: assistantContent }, { role: 'user', content: results }];
          }
        }
      } catch (e) {
        if (!ac.signal.aborted) send({ t: 'error', message: friendlyError(e) });
      } finally {
        try {
          if (full.trim() || created.length) {
            await q('insert into messages(chat_id, role, content, artifacts) values ($1,$2,$3,$4::jsonb)', [
              chatId, 'assistant', full.trim(), created.length ? JSON.stringify(created) : null,
            ]);
          }
          if (inTok || outTok) await logUsage('chat', model, inTok, outTok);
        } catch {}
        try { controller.close(); } catch {}
      }
    },
    cancel() {
      ac.abort();
    },
  });

  return new Response(body, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
      'X-Chat-Id': chatId,
    },
  });
}
