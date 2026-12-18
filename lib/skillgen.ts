// Pembuatan file (PPT/Word/PDF) lewat Claude + code execution + Agent Skills.
// Cara kerja sama dengan claude.ai: Claude menulis kode di sandbox milik Anthropic, memakai skill
// pptx/docx/pdf, lalu file hasilnya diunduh lewat Files API dan disimpan ke database.
import 'server-only';
import { toFile } from '@anthropic-ai/sdk';
import { client, friendlyError, MOCK } from './anthropic';
import { newId, q } from './db';
import { mockArtifact } from './gen';
import { slug } from './http';
import { buildPdf } from './pdf';
import { buildPptx } from './pptx';
import { costUsd, logUsage } from './pricing';
import { DECK_SYSTEM, DOC_SYSTEM, GEN_PROMPT, GEN_SYSTEM } from './prompts';
import { DECK_TOOL, DOC_TOOL, normalizeDeck, normalizeDoc } from './schemas';
import { buildDocx } from './word';

export type Fmt = 'pptx' | 'docx' | 'pdf';
export const FORMATS: Fmt[] = ['pptx', 'docx', 'pdf'];

export const MIME: Record<string, string> = {
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pdf: 'application/pdf',
};

const MAX_TURNS = 5; // batas lanjutan bila Claude berhenti sementara (pause_turn)
/** Pekerjaan "running" tanpa kabar selama ini dianggap mati (fungsi serverless terputus). */
export const STALE_MS = 17 * 60 * 1000;

/** Alat yang dipanggil Claude di chat untuk memulai pembuatan file. */
export const FILE_TOOL = {
  name: 'create_file',
  description:
    'Membuat file presentasi (pptx), dokumen Word (docx), atau PDF dengan desainer AI yang bekerja di latar belakang. ' +
    'Gunakan saat pengguna meminta dibuatkan presentasi/slide/dokumen/laporan/memo/surat/proposal. ' +
    'Desainer tidak melihat percakapan ini, jadi brief harus lengkap dan mandiri.',
  input_schema: {
    type: 'object',
    properties: {
      formats: {
        type: 'array',
        items: { type: 'string', enum: FORMATS },
        minItems: 1,
        description: 'Format keluaran. pptx untuk presentasi; docx dan/atau pdf untuk dokumen.',
      },
      title: { type: 'string', description: 'Judul singkat file (maks ~80 karakter).' },
      brief: {
        type: 'string',
        description:
          'Brief lengkap: tujuan, audiens, topik, bahasa, jumlah slide/halaman bila disebut, gaya/warna yang diminta, ' +
          'dan semua fakta/angka/poin dari pesan pengguna atau lampiran yang harus dipakai.',
      },
      revise_job_id: {
        type: 'string',
        description: 'Opsional. job_id dari catatan [FILE ...] bila ini revisi dari file yang sudah dibuat.',
      },
    },
    required: ['formats', 'title', 'brief'],
  },
} as const;

export function cleanFormats(raw: unknown): Fmt[] {
  const arr = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  const out = new Set<Fmt>();
  for (const x of arr) if (FORMATS.includes(x as Fmt)) out.add(x as Fmt);
  // pptx tidak digabung dengan dokumen dalam satu pekerjaan
  if (out.has('pptx') && out.size > 1) return ['pptx'];
  return [...out];
}

export async function createJob(chatId: string, formats: Fmt[], title: string): Promise<string> {
  const id = newId();
  await q('insert into jobs(id, chat_id, formats, title, stage) values ($1,$2,$3,$4,$5)', [
    id, chatId, formats.join(','), title.slice(0, 120), 'Mengantre…',
  ]);
  return id;
}

async function touch(jobId: string, stage: string, steps?: number) {
  await q('update jobs set stage=$2, steps=coalesce($3, steps), updated_at=now() where id=$1', [jobId, stage, steps ?? null]);
}

function safeName(name: string, fallbackExt: string): string {
  const base = (name || 'file').split(/[\\/]/).pop()!.replace(/[^\w.\- ]+/g, '_').trim() || 'file';
  return /\.\w{2,5}$/.test(base) ? base : `${base}.${fallbackExt}`;
}
const extOf = (name: string) => (name.split('.').pop() || '').toLowerCase();

async function saveFile(jobId: string, filename: string, buf: Buffer) {
  const ext = extOf(filename);
  await q('insert into gen_files(id, job_id, filename, mime, size, content) values ($1,$2,$3,$4,$5,$6)', [
    newId(), jobId, safeName(filename, ext || 'bin'), MIME[ext] || 'application/octet-stream', buf.length, buf.toString('base64'),
  ]);
}

export interface JobParams {
  jobId: string;
  chatId: string;
  formats: Fmt[];
  title: string;
  brief: string;
  model: string;
  /** Blok lampiran (gambar/dokumen/teks) dari percakapan, diteruskan ke desainer. */
  blocks?: any[];
  reviseJobId?: string;
}
interface Usage { in: number; out: number }

function weigh(u: any): { i: number; o: number } {
  return {
    i: (u?.input_tokens || 0) + Math.round((u?.cache_creation_input_tokens || 0) * 1.25) + Math.round((u?.cache_read_input_tokens || 0) * 0.1),
    o: u?.output_tokens || 0,
  };
}
// Setara token input biasa (cache dibobot sesuai harga). Bila API merinci per iterasi (loop alat di server),
// dipakai jumlahnya agar tidak kurang menghitung.
function addUsage(usage: Usage, u: any) {
  let { i, o } = weigh(u);
  if (Array.isArray(u?.iterations) && u.iterations.length) {
    const sum = u.iterations.reduce((a: { i: number; o: number }, it: any) => {
      const w = weigh(it);
      return { i: a.i + w.i, o: a.o + w.o };
    }, { i: 0, o: 0 });
    i = Math.max(i, sum.i);
    o = Math.max(o, sum.o);
  }
  usage.in += i;
  usage.out += o;
}

/** Mengumpulkan semua file_id di dalam struktur hasil alat. */
function walkIds(x: any, out: string[]) {
  if (!x || typeof x !== 'object') return;
  if (typeof x.file_id === 'string') out.push(x.file_id);
  for (const v of Object.values(x)) walkIds(v, out);
}

/** Menjalankan pekerjaan sampai selesai. Tidak pernah melempar error: hasilnya ditulis ke tabel jobs. */
export async function runJob(p: JobParams): Promise<void> {
  const usage: Usage = { in: 0, out: 0 };
  try {
    try {
      if (MOCK) await mockRun(p);
      else await skillsRun(p, usage);
    } catch (e: any) {
      if (MOCK || !canFallback(e)) throw e;
      const primary = friendlyError(e);
      // Alasan sandbox gagal disimpan agar bisa dilihat di kartu (diagnosis).
      await q("update jobs set engine='cadangan', error=$2 where id=$1", [p.jobId, primary]);
      await touch(p.jobId, 'Sandbox tidak tersedia; memakai mode cadangan…');
      try {
        await legacyRun(p, usage);
      } catch (e2) {
        throw new Error(`Sandbox gagal: ${primary} — Mode cadangan juga gagal: ${friendlyError(e2)}`);
      }
    }
    const n = (await q('select count(*)::int as n from gen_files where job_id=$1', [p.jobId]))[0]?.n || 0;
    if (!n) throw new Error('Tidak ada file yang dihasilkan.');
    await q("update jobs set status='done', stage='Selesai', updated_at=now() where id=$1", [p.jobId]);
  } catch (e) {
    try {
      await q("update jobs set status='error', stage='Gagal', error=$2, updated_at=now() where id=$1", [p.jobId, friendlyError(e)]);
    } catch {}
  } finally {
    if (usage.in || usage.out) {
      try {
        await q('update jobs set in_tokens=$2, out_tokens=$3, cost_usd=$4 where id=$1', [p.jobId, usage.in, usage.out, costUsd(p.model, usage.in, usage.out)]);
      } catch {}
      try { await logUsage(p.formats.includes('pptx') ? 'ppt' : 'doc', p.model, usage.in, usage.out); } catch {}
    }
  }
}

/** Kegagalan kunci/saldo/rate limit tidak ditolong mode cadangan; selain itu coba mode cadangan. */
function canFallback(e: any): boolean {
  const s = e?.status;
  if (s === 401 || s === 402 || s === 403 || s === 429) return false;
  if (/ANTHROPIC_API_KEY/.test(e?.message || '')) return false;
  return true;
}

/* ------------------------------------------------------------------ */
/* Jalur utama: code execution + Skills (sama seperti claude.ai)        */
/* ------------------------------------------------------------------ */
async function skillsRun(p: JobParams, usage: Usage) {
  const c = client();
  const skills = p.formats.map((skill_id) => ({ type: 'anthropic' as const, skill_id, version: 'latest' }));
  const content: any[] = [];

  if (p.reviseJobId) {
    await touch(p.jobId, 'Menyiapkan file sebelumnya…');
    const rows = await q('select filename, mime, content from gen_files where job_id=$1 order by created_at', [p.reviseJobId]);
    const wanted = rows.filter((r) => p.formats.includes(extOf(r.filename) as Fmt));
    for (const r of wanted.length ? wanted : rows.filter((r) => extOf(r.filename) !== 'pdf')) {
      const up = await c.files.upload({ file: await toFile(Buffer.from(r.content, 'base64'), r.filename, { type: r.mime }) });
      content.push({ type: 'container_upload', file_id: up.id });
    }
  }
  content.push(...(p.blocks || []));
  content.push({
    type: 'text',
    text: GEN_PROMPT({ title: p.title, formats: p.formats, brief: p.brief, revising: !!p.reviseJobId }),
    cache_control: { type: 'ephemeral' }, // giliran lanjutan membaca ulang konteks dengan harga cache
  });

  let maxTokens = Number(process.env.GEN_MAX_TOKENS || 64000);
  let messages: any[] = [{ role: 'user', content }];
  let container: any = { skills };
  const ids: string[] = [];
  const trace: string[] = [];
  let nudges = 0;
  let steps = 0;
  let lastWrite = 0;

  // Pembaruan status dibatasi agar tidak membanjiri database.
  const progress = (stage: string) => {
    const now = Date.now();
    if (now - lastWrite < 1500) return;
    lastWrite = now;
    touch(p.jobId, stage, steps).catch(() => {});
  };

  for (let turn = 0; turn < MAX_TURNS; turn++) {
    await touch(p.jobId, turn === 0 ? 'Merancang dan menulis kode…' : 'Melanjutkan pekerjaan…', steps);
    // Bila batas keluaran melebihi kemampuan model, turunkan separuh lalu ulangi giliran ini.
    let fin: any;
    let rawIterations: any[] | undefined;
    for (let attempt = 0; ; attempt++) {
      const s = c.messages.stream({
        model: p.model,
        max_tokens: maxTokens,
        system: GEN_SYSTEM(),
        container,
        tools: [{ type: 'code_execution_20250825', name: 'code_execution' }],
        messages,
      } as any);
      // SDK membuang field usage yang belum dikenalnya (mis. rincian per iterasi dari loop alat di server),
      // jadi ambil dari event mentah supaya biaya tidak terhitung terlalu rendah.
      s.on('streamEvent', (ev: any) => {
        const it = ev?.usage?.iterations;
        if (ev?.type === 'message_delta' && Array.isArray(it)) rawIterations = it;
      });
      s.on('contentBlock', (b: any) => {
        if (b?.type === 'server_tool_use') {
          steps++;
          progress(/bash/.test(b.name || '') ? `Menjalankan kode (langkah ${steps})…` : `Menulis file (langkah ${steps})…`);
        } else if (typeof b?.type === 'string' && b.type.endsWith('_tool_result')) {
          progress('Memeriksa hasil…');
        }
      });
      try {
        fin = await s.finalMessage();
        break;
      } catch (e: any) {
        if (e?.status === 400 && /max_tokens/i.test(e?.message || '') && maxTokens > 8000 && attempt < 4) {
          maxTokens = Math.floor(maxTokens / 2);
          continue;
        }
        throw e;
      }
    }
    addUsage(usage, { ...fin.usage, iterations: rawIterations ?? fin.usage?.iterations });

    // Kumpulkan file_id dari SEMUA hasil alat sandbox (bash, editor teks, dst.), di kedalaman mana pun.
    trace.push(`giliran ${turn + 1}: stop=${fin.stop_reason}; blok=${(fin.content as any[]).map((x) => x.type).join(',')}`);
    for (const b of fin.content as any[]) {
      if (typeof b?.type === 'string' && b.type.endsWith('_tool_result')) {
        walkIds(b.content, ids);
        trace.push(`${b.type}: ${JSON.stringify(b.content).slice(0, 350)}`);
      }
    }
    if (fin.container?.id) container = { id: fin.container.id, skills };

    if (fin.stop_reason === 'pause_turn') {
      messages = [...messages, { role: 'assistant', content: fin.content }];
      continue;
    }
    if (fin.stop_reason === 'refusal') throw new Error('Claude menolak permintaan ini.');
    if (fin.stop_reason === 'max_tokens' && !ids.length) {
      throw new Error('Hasil terpotong karena melebihi batas token keluaran. Naikkan GEN_MAX_TOKENS di .env atau kurangi jumlah slide/halaman.');
    }
    // Selesai tanpa file: minta sekali lagi menyimpan hasil akhir di $OUTPUT_DIR.
    if (!ids.length && nudges < 1 && turn < MAX_TURNS - 1) {
      nudges++;
      messages = [
        ...messages,
        { role: 'assistant', content: fin.content },
        { role: 'user', content: [{ type: 'text', text: 'Belum ada file di $OUTPUT_DIR. Pastikan file akhir (' + p.formats.join(', ') + ') dibuat dan disimpan langsung di $OUTPUT_DIR (cek dengan ls), lalu selesaikan.' }] },
      ];
      await touch(p.jobId, 'Memastikan file tersimpan…', steps);
      continue;
    }
    break;
  }
  if (!ids.length) throw new Error('Claude tidak menghasilkan file. Rincian: ' + trace.join(' | ').slice(0, 1500));

  await touch(p.jobId, 'Mengambil file hasil…', steps);
  const byName = new Map<string, string>(); // nama file -> file_id terakhir
  for (const id of [...new Set(ids)]) {
    try {
      const m = await c.files.retrieveMetadata(id);
      // Hanya format yang diminta pengguna yang disimpan.
      if (p.formats.includes(extOf(m.filename) as Fmt)) byName.set(m.filename, id);
    } catch {}
  }
  let saved = 0;
  for (const [name, id] of byName) {
    const res = await c.files.download(id);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 200) continue;
    await saveFile(p.jobId, name, buf);
    saved++;
  }
  if (!saved) throw new Error('File hasil tidak dapat diunduh.');
}

/* ------------------------------------------------------------------ */
/* Jalur cadangan: Claude mengisi template JSON, dirender lokal         */
/* ------------------------------------------------------------------ */
async function legacyRun(p: JobParams, usage: Usage) {
  const c = client();
  const deck = p.formats.includes('pptx');
  const tool: any = deck ? DECK_TOOL : DOC_TOOL;
  const res: any = await c.messages.create({
    model: p.model,
    max_tokens: 12000,
    system: (deck ? DECK_SYSTEM() : DOC_SYSTEM()) + `\n\nWAJIB: balas dengan memanggil tool ${tool.name} satu kali; jangan menulis teks biasa.`,
    tools: [tool],
    messages: [{ role: 'user', content: [...(p.blocks || []), { type: 'text', text: `${p.title}\n\n${p.brief}` }] }],
  } as any);
  addUsage(usage, res.usage);
  const tu = (res.content as any[]).find((b) => b.type === 'tool_use');
  if (!tu) throw new Error('Claude tidak mengembalikan isi file.');
  const base = slug(p.title);
  if (deck) {
    await saveFile(p.jobId, `${base}.pptx`, await buildPptx(normalizeDeck(tu.input)));
  } else {
    const d = normalizeDoc(tu.input);
    if (p.formats.includes('docx')) await saveFile(p.jobId, `${base}.docx`, await buildDocx(d));
    if (p.formats.includes('pdf')) await saveFile(p.jobId, `${base}.pdf`, await buildPdf(d));
  }
}

/* ------------------------------------------------------------------ */
/* Mode uji (MOCK_AI=1): tanpa memanggil Claude                         */
/* ------------------------------------------------------------------ */
async function mockRun(p: JobParams) {
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  for (const [i, st] of ['Merancang dan menulis kode…', 'Menjalankan kode (langkah 1)…', 'Memeriksa hasil…'].entries()) {
    await touch(p.jobId, st, i + 1);
    await sleep(900);
  }
  const base = slug(p.title);
  if (p.formats.includes('pptx')) {
    const deck = normalizeDeck(await mockArtifact('ppt'));
    await saveFile(p.jobId, `${base}.pptx`, await buildPptx(deck));
  } else {
    const d = normalizeDoc(await mockArtifact('doc'));
    if (p.formats.includes('docx')) await saveFile(p.jobId, `${base}.docx`, await buildDocx(d));
    if (p.formats.includes('pdf')) await saveFile(p.jobId, `${base}.pdf`, await buildPdf(d));
  }
}
