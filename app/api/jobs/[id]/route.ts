import { ensureSchema, q } from '@/lib/db';
import { json, jsonError } from '@/lib/http';
import { STALE_MS } from '@/lib/skillgen';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string }> };

/** Status pekerjaan pembuatan file; dipanggil berkala oleh kartu di chat. */
export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  await ensureSchema();
  const r = await q(
    `select id, formats, title, status, stage, steps, error, engine, in_tokens, out_tokens, cost_usd,
            extract(epoch from (now() - created_at))::float8 as age,
            extract(epoch from (now() - updated_at))::float8 as idle
       from jobs where id = $1`,
    [id],
  );
  if (!r.length) return jsonError('Tidak ditemukan', 404);
  const j = r[0];

  // Fungsi serverless bisa terputus di tengah jalan; tandai gagal bila lama tanpa kabar.
  if (j.status === 'running' && Number(j.idle) * 1000 > STALE_MS) {
    const msg = 'Pembuatan file terhenti karena melebihi batas waktu server. Coba lagi dengan permintaan yang lebih ringkas.';
    await q("update jobs set status='error', stage='Gagal', error=$2, updated_at=now() where id=$1 and status='running'", [id, msg]);
    j.status = 'error';
    j.error = msg;
  }

  const files = await q('select id, filename, mime, size from gen_files where job_id = $1 order by created_at, filename', [id]);
  return json({
    id: j.id,
    formats: String(j.formats).split(','),
    title: j.title,
    status: j.status,
    stage: j.stage,
    steps: j.steps,
    error: j.error,
    engine: j.engine,
    tokens: Number(j.in_tokens) + Number(j.out_tokens),
    costUsd: Number(j.cost_usd),
    elapsed: Math.round(Number(j.age)),
    files,
  });
}
