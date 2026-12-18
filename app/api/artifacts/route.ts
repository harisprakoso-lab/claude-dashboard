import { ensureSchema, q } from '@/lib/db';
import { json } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const kind = new URL(req.url).searchParams.get('kind');
  await ensureSchema();
  const rows = await q(
    `select id, kind, title, theme, created_at, updated_at,
            jsonb_array_length(coalesce(data->'slides', data->'blocks', '[]'::jsonb)) as items
     from artifacts ${kind ? 'where kind = $1' : ''} order by updated_at desc limit 100`,
    kind ? [kind] : [],
  );
  return json(rows);
}
