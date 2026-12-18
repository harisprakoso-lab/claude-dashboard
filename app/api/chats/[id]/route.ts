import { ensureSchema, q } from '@/lib/db';
import { json, jsonError } from '@/lib/http';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  await ensureSchema();
  const msgs = await q('select id, role, content, artifacts, created_at from messages where chat_id = $1 order by id', [id]);
  if (!msgs.length) {
    const ex = await q('select id from chats where id = $1', [id]);
    if (!ex.length) return jsonError('Tidak ditemukan', 404);
  }
  const atts = await q(
    `select a.message_id, a.name, a.kind from attachments a join messages m on m.id = a.message_id where m.chat_id = $1 order by a.id`,
    [id],
  );
  return json(
    msgs.map((m) => ({
      role: m.role,
      content: m.content,
      artifacts: Array.isArray(m.artifacts) ? m.artifacts : [],
      files: atts.filter((a) => String(a.message_id) === String(m.id)).map((a) => ({ name: a.name, kind: a.kind })),
    })),
  );
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const { id } = await params;
  await ensureSchema();
  await q('delete from chats where id = $1', [id]);
  return json({ ok: true });
}
