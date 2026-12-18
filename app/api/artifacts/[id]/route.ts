import { ensureSchema, q } from '@/lib/db';
import { json, jsonError } from '@/lib/http';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  await ensureSchema();
  const r = await q('select id, kind, title, prompt, theme, data, created_at, updated_at from artifacts where id = $1', [id]);
  if (!r.length) return jsonError('Tidak ditemukan', 404);
  return json(r[0]);
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const { id } = await params;
  await ensureSchema();
  await q('delete from artifacts where id = $1', [id]);
  return json({ ok: true });
}
