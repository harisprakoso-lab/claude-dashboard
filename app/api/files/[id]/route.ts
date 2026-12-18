import { ensureSchema, q } from '@/lib/db';
import { jsonError } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string }> };

/** Mengunduh file hasil. Tambahkan ?inline=1 untuk menampilkan (mis. pratinjau PDF) di browser. */
export async function GET(req: Request, { params }: Ctx) {
  const { id } = await params;
  await ensureSchema();
  const r = await q('select filename, mime, content from gen_files where id = $1', [id]);
  if (!r.length) return jsonError('File tidak ditemukan', 404);
  const { filename, mime, content } = r[0];
  const inline = new URL(req.url).searchParams.get('inline') === '1' && mime === 'application/pdf';
  const buf = Buffer.from(content, 'base64');
  const ascii = String(filename).replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return new Response(new Uint8Array(buf), {
    headers: {
      'Content-Type': mime,
      'Content-Length': String(buf.length),
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
      'Cache-Control': 'private, max-age=3600',
    },
  });
}
