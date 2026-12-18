import { ensureSchema, q } from '@/lib/db';
import { json } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function GET() {
  await ensureSchema();
  const rows = await q(
    `select c.id, c.title, c.created_at from chats c
     order by coalesce((select max(m.id) from messages m where m.chat_id = c.id), 0) desc limit 100`,
  );
  return json(rows);
}
