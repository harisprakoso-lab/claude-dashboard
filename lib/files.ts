// Membaca file unggahan (gambar, PDF, Word, Excel, PowerPoint, teks/kode) menjadi
// konten yang bisa dikirim ke Claude.
import 'server-only';

export interface Att {
  name: string;
  kind: 'image' | 'pdf' | 'text';
  mediaType: string;
  content: string; // base64 (image/pdf) atau teks hasil ekstraksi (text)
  size: number;
}

import { MAX_FILES, MAX_TOTAL_BYTES } from './accept';
const MAX_TEXT_CHARS = 120_000;

const IMAGE_TYPES: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp',
};
const TEXT_EXT = new Set([
  'txt', 'md', 'markdown', 'csv', 'tsv', 'json', 'xml', 'html', 'htm', 'log', 'yml', 'yaml', 'ini', 'toml',
  'js', 'jsx', 'ts', 'tsx', 'py', 'java', 'go', 'rs', 'rb', 'php', 'sql', 'sh', 'css', 'c', 'cpp', 'cs', 'tf',
]);

function ext(name: string): string {
  const i = name.lastIndexOf('.');
  return i >= 0 ? name.slice(i + 1).toLowerCase() : '';
}

function clip(text: string): string {
  if (text.length <= MAX_TEXT_CHARS) return text;
  return text.slice(0, MAX_TEXT_CHARS) + `\n\n[... dipotong, file terlalu panjang: ${text.length} karakter ...]`;
}

async function docxText(buf: Buffer): Promise<string> {
  const mammoth = await import('mammoth');
  const r = await mammoth.extractRawText({ buffer: buf });
  return r.value;
}

async function xlsxText(buf: Buffer): Promise<string> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as any);
  const out: string[] = [];
  wb.eachSheet((ws) => {
    out.push(`## Sheet: ${ws.name} (${ws.rowCount} baris)`);
    let n = 0;
    ws.eachRow({ includeEmpty: false }, (row) => {
      if (n++ >= 1000) return;
      const vals = (row.values as any[]).slice(1).map((v) => {
        if (v == null) return '';
        if (typeof v === 'object') {
          if ('result' in v) return String((v as any).result ?? '');
          if ('text' in v) return String((v as any).text ?? '');
          if (v instanceof Date) return v.toISOString().slice(0, 10);
          return JSON.stringify(v);
        }
        return String(v);
      });
      out.push(vals.join(' | '));
    });
    if (ws.rowCount > 1000) out.push(`[... ${ws.rowCount - 1000} baris lagi tidak ditampilkan ...]`);
  });
  return out.join('\n');
}

async function pptxText(buf: Buffer): Promise<string> {
  const JSZip = (await import('jszip')).default;
  const zip = await JSZip.loadAsync(buf);
  const slides = Object.keys(zip.files)
    .filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f))
    .sort((a, b) => Number(a.match(/(\d+)/)![1]) - Number(b.match(/(\d+)/)![1]));
  const out: string[] = [];
  for (const f of slides) {
    const xml = await zip.files[f].async('string');
    const paras = xml.split('</a:p>').map((p) =>
      [...p.matchAll(/<a:t[^>]*>([^<]*)<\/a:t>/g)].map((m) => m[1]).join(''),
    );
    const text = paras
      .map((t) => t.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").trim())
      .filter(Boolean)
      .join('\n');
    out.push(`## Slide ${out.length + 1}\n${text}`);
  }
  return out.join('\n\n');
}

export async function readUploads(form: FormData): Promise<Att[]> {
  const files = form.getAll('files').filter((f): f is File => typeof f !== 'string' && f.size > 0);
  if (files.length > MAX_FILES) throw new Error(`Maksimal ${MAX_FILES} file per pesan.`);
  const total = files.reduce((a, f) => a + f.size, 0);
  if (total > MAX_TOTAL_BYTES) {
    throw new Error(`Total ukuran file ${(total / 1048576).toFixed(1)} MB melebihi batas ${MAX_TOTAL_BYTES / 1048576} MB.`);
  }
  const out: Att[] = [];
  for (const f of files) {
    const e = ext(f.name);
    const buf = Buffer.from(await f.arrayBuffer());
    if (IMAGE_TYPES[e]) {
      out.push({ name: f.name, kind: 'image', mediaType: IMAGE_TYPES[e], content: buf.toString('base64'), size: f.size });
    } else if (e === 'pdf') {
      out.push({ name: f.name, kind: 'pdf', mediaType: 'application/pdf', content: buf.toString('base64'), size: f.size });
    } else if (e === 'docx') {
      out.push({ name: f.name, kind: 'text', mediaType: 'text/plain', content: clip(await docxText(buf)), size: f.size });
    } else if (e === 'xlsx' || e === 'xlsm') {
      out.push({ name: f.name, kind: 'text', mediaType: 'text/plain', content: clip(await xlsxText(buf)), size: f.size });
    } else if (e === 'pptx') {
      out.push({ name: f.name, kind: 'text', mediaType: 'text/plain', content: clip(await pptxText(buf)), size: f.size });
    } else if (TEXT_EXT.has(e)) {
      out.push({ name: f.name, kind: 'text', mediaType: 'text/plain', content: clip(buf.toString('utf8')), size: f.size });
    } else {
      throw new Error(
        `Format "${e || f.name}" belum didukung (${f.name}). Didukung: gambar, PDF, Word (.docx), Excel (.xlsx), PowerPoint (.pptx), CSV, dan teks/kode. File .doc/.xls/.ppt lama: simpan dulu sebagai .docx/.xlsx/.pptx.`,
      );
    }
  }
  return out;
}

/** Mengubah lampiran menjadi content block untuk Anthropic Messages API. */
export function toBlocks(atts: Att[]): any[] {
  return atts.map((a) => {
    if (a.kind === 'image') {
      return { type: 'image', source: { type: 'base64', media_type: a.mediaType, data: a.content } };
    }
    if (a.kind === 'pdf') {
      return { type: 'document', title: a.name, source: { type: 'base64', media_type: 'application/pdf', data: a.content } };
    }
    const safe = a.name.replace(/"/g, "'");
    return { type: 'text', text: `<file name="${safe}">\n${a.content}\n</file>` };
  });
}
