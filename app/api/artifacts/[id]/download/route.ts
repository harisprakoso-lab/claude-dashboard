import { ensureSchema, q } from '@/lib/db';
import { jsonError, slug } from '@/lib/http';
import { buildPdf } from '@/lib/pdf';
import { buildPptx } from '@/lib/pptx';
import { normalizeDeck, normalizeDoc } from '@/lib/schemas';
import { buildDocx } from '@/lib/word';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;
type Ctx = { params: Promise<{ id: string }> };

const MIME = {
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pdf: 'application/pdf',
} as const;

export async function GET(req: Request, { params }: Ctx) {
  const { id } = await params;
  const format = new URL(req.url).searchParams.get('format') || '';
  await ensureSchema();
  const r = await q('select kind, title, data from artifacts where id = $1', [id]);
  if (!r.length) return jsonError('Tidak ditemukan', 404);
  const { kind, title, data } = r[0];

  let buf: Buffer;
  let fmt: keyof typeof MIME;
  try {
    if (kind === 'ppt' && format === 'pptx') {
      fmt = 'pptx';
      buf = await buildPptx(normalizeDeck(data));
    } else if (kind === 'doc' && (format === 'docx' || format === 'pdf')) {
      fmt = format;
      const doc = normalizeDoc(data);
      buf = format === 'docx' ? await buildDocx(doc) : await buildPdf(doc);
    } else {
      return jsonError('Format tidak sesuai dengan jenis dokumen.');
    }
  } catch (e: any) {
    return jsonError('Gagal membuat file: ' + (e?.message || 'kesalahan tak terduga'), 500);
  }
  return new Response(new Uint8Array(buf), {
    headers: {
      'Content-Type': MIME[fmt],
      'Content-Disposition': `attachment; filename="${slug(title)}.${fmt}"`,
      'Cache-Control': 'no-store',
    },
  });
}
