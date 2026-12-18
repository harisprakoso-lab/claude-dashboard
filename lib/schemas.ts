// Skema data terstruktur untuk Presentasi (deck) dan Dokumen (Word/PDF),
// beserta JSON schema untuk tool Claude dan fungsi normalisasi (menjaga hasil tetap valid).
import { THEME_IDS, ThemeId } from './themes';

/* ------------------------------ PRESENTASI ------------------------------ */

export const LAYOUTS = ['title', 'section', 'bullets', 'two_column', 'stats', 'quote', 'closing'] as const;
export type Layout = (typeof LAYOUTS)[number];

export interface Slide {
  layout: Layout;
  title: string;
  subtitle?: string;
  bullets?: string[];
  left_title?: string;
  left?: string[];
  right_title?: string;
  right?: string[];
  stats?: { value: string; label: string }[];
  quote?: string;
  quote_author?: string;
  notes?: string;
}

export interface Deck {
  title: string;
  theme: ThemeId;
  slides: Slide[];
}

const strArr = { type: 'array', items: { type: 'string' } };

export const DECK_TOOL = {
  name: 'create_presentation',
  description: 'Membuat file presentasi (PPT) dari isi slide terstruktur. Untuk revisi, isi revise_id dan kirim isi LENGKAP yang diperbarui.',
  input_schema: {
    type: 'object',
    properties: {
      revise_id: { type: 'string', description: 'Opsional: id artefak yang direvisi' },
      title: { type: 'string', description: 'Judul presentasi' },
      theme: { type: 'string', enum: THEME_IDS, description: 'Tema visual yang paling cocok' },
      slides: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            layout: { type: 'string', enum: [...LAYOUTS] },
            title: { type: 'string' },
            subtitle: { type: 'string' },
            bullets: strArr,
            left_title: { type: 'string' },
            left: strArr,
            right_title: { type: 'string' },
            right: strArr,
            stats: {
              type: 'array',
              items: {
                type: 'object',
                properties: { value: { type: 'string' }, label: { type: 'string' } },
                required: ['value', 'label'],
              },
            },
            quote: { type: 'string' },
            quote_author: { type: 'string' },
            notes: { type: 'string', description: 'Catatan pembicara (2-3 kalimat)' },
          },
          required: ['layout', 'title'],
        },
      },
    },
    required: ['title', 'theme', 'slides'],
  },
};

const s = (v: unknown, max = 400): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const list = (v: unknown, maxItems = 7, maxLen = 220): string[] =>
  Array.isArray(v) ? v.map((x) => s(x, maxLen)).filter(Boolean).slice(0, maxItems) : [];

export function normalizeDeck(raw: any, forceTheme?: string): Deck {
  const slidesIn: any[] = Array.isArray(raw?.slides) ? raw.slides.slice(0, 40) : [];
  const slides: Slide[] = slidesIn.map((x) => {
    const layout = (LAYOUTS as readonly string[]).includes(x?.layout) ? (x.layout as Layout) : 'bullets';
    const slide: Slide = { layout, title: s(x?.title, 140) || 'Tanpa judul' };
    const sub = s(x?.subtitle, 240);
    if (sub) slide.subtitle = sub;
    const bullets = list(x?.bullets);
    if (bullets.length) slide.bullets = bullets;
    const left = list(x?.left, 6);
    const right = list(x?.right, 6);
    if (left.length) slide.left = left;
    if (right.length) slide.right = right;
    if (s(x?.left_title, 80)) slide.left_title = s(x.left_title, 80);
    if (s(x?.right_title, 80)) slide.right_title = s(x.right_title, 80);
    if (Array.isArray(x?.stats)) {
      const stats = x.stats
        .map((t: any) => ({ value: s(t?.value, 24), label: s(t?.label, 80) }))
        .filter((t: any) => t.value)
        .slice(0, 4);
      if (stats.length) slide.stats = stats;
    }
    if (s(x?.quote, 400)) slide.quote = s(x.quote, 400);
    if (s(x?.quote_author, 100)) slide.quote_author = s(x.quote_author, 100);
    if (s(x?.notes, 900)) slide.notes = s(x.notes, 900);
    return slide;
  });
  const theme = (THEME_IDS as string[]).includes(forceTheme || '')
    ? (forceTheme as ThemeId)
    : (THEME_IDS as string[]).includes(raw?.theme)
      ? (raw.theme as ThemeId)
      : 'corporate';
  return { title: s(raw?.title, 160) || slides[0]?.title || 'Presentasi', theme, slides };
}

/* -------------------------------- DOKUMEN -------------------------------- */

export type DocBlock =
  | { type: 'heading'; level: 1 | 2 | 3; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'bullets'; items: string[] }
  | { type: 'numbered'; items: string[] }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'callout'; text: string };

export interface Doc {
  title: string;
  subtitle?: string;
  theme: ThemeId;
  blocks: DocBlock[];
}

export const DOC_TOOL = {
  name: 'create_document',
  description: 'Membuat dokumen (tersedia sebagai Word dan PDF) dari blok terstruktur. Untuk revisi, isi revise_id dan kirim isi LENGKAP yang diperbarui.',
  input_schema: {
    type: 'object',
    properties: {
      revise_id: { type: 'string', description: 'Opsional: id artefak yang direvisi' },
      title: { type: 'string' },
      subtitle: { type: 'string', description: 'Opsional: anak judul, mis. nama unit/tanggal' },
      theme: { type: 'string', enum: THEME_IDS, description: 'Warna judul/aksen' },
      blocks: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            type: { type: 'string', enum: ['heading', 'paragraph', 'bullets', 'numbered', 'table', 'callout'] },
            level: { type: 'integer', enum: [1, 2, 3], description: 'Untuk heading' },
            text: { type: 'string', description: 'Untuk heading, paragraph, callout. Boleh **tebal**.' },
            items: strArr,
            headers: strArr,
            rows: { type: 'array', items: strArr },
          },
          required: ['type'],
        },
      },
    },
    required: ['title', 'theme', 'blocks'],
  },
};

export function normalizeDoc(raw: any, forceTheme?: string): Doc {
  const blocksIn: any[] = Array.isArray(raw?.blocks) ? raw.blocks.slice(0, 300) : [];
  const blocks: DocBlock[] = [];
  for (const b of blocksIn) {
    switch (b?.type) {
      case 'heading': {
        const text = s(b.text, 200);
        if (text) blocks.push({ type: 'heading', level: [1, 2, 3].includes(b.level) ? b.level : 2, text });
        break;
      }
      case 'paragraph':
      case 'callout': {
        const text = s(b.text, 4000);
        if (text) blocks.push({ type: b.type, text });
        break;
      }
      case 'bullets':
      case 'numbered': {
        const items = list(b.items, 30, 600);
        if (items.length) blocks.push({ type: b.type, items });
        break;
      }
      case 'table': {
        const headers = list(b.headers, 8, 80);
        const rows: string[][] = Array.isArray(b.rows)
          ? b.rows.slice(0, 100).map((r: any) => (Array.isArray(r) ? r.map((c) => s(c, 300)) : []))
          : [];
        const cols = headers.length || Math.max(0, ...rows.map((r) => r.length));
        if (cols > 0 && (headers.length || rows.length)) {
          const fix = (r: string[]) => Array.from({ length: cols }, (_, i) => r[i] ?? '');
          blocks.push({ type: 'table', headers: headers.length ? fix(headers) : [], rows: rows.map(fix) });
        }
        break;
      }
    }
  }
  const theme = (THEME_IDS as string[]).includes(forceTheme || '')
    ? (forceTheme as ThemeId)
    : (THEME_IDS as string[]).includes(raw?.theme)
      ? (raw.theme as ThemeId)
      : 'corporate';
  const out: Doc = { title: s(raw?.title, 200) || 'Dokumen', theme, blocks };
  if (s(raw?.subtitle, 240)) out.subtitle = s(raw.subtitle, 240);
  return out;
}
