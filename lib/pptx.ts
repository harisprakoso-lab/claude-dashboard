import 'server-only';
import PptxGenJS from 'pptxgenjs';
import { Deck, Slide } from './schemas';
import { getTheme, Theme } from './themes';

const W = 13.333;
const H = 7.5;
const MX = 0.75; // margin kiri/kanan

function bulletSize(items: string[], base = 24): number {
  const n = items.length;
  const avg = items.reduce((a, b) => a + b.length, 0) / Math.max(1, n);
  let size = n <= 3 ? base : n === 4 ? base - 2 : n === 5 ? base - 4 : base - 6;
  if (avg > 90) size -= 2;
  return Math.max(14, size);
}

function bulletRuns(items: string[], t: Theme, size: number): PptxGenJS.TextProps[] {
  return items.map((text) => ({
    text,
    options: {
      bullet: { indent: 22 },
      breakLine: true,
      paraSpaceAfter: 12,
      color: t.text,
      fontSize: size,
      fontFace: t.bodyFont,
    },
  }));
}

function addHero(pptx: PptxGenJS, s: Slide, t: Theme, big: boolean) {
  const slide = pptx.addSlide();
  const bg = t.dark ? t.bg : t.primary;
  const fg = t.dark ? t.text : 'FFFFFF';
  slide.background = { color: bg };
  slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 0.35, h: H, fill: { color: t.accent }, line: { color: t.accent, width: 0 } });
  slide.addText(s.title, {
    x: MX + 0.3, y: big ? 1.5 : 2.0, w: W - 2 * MX - 0.6, h: big ? 2.3 : 2.0,
    fontFace: t.titleFont, fontSize: big ? 46 : 40, bold: true, color: fg, valign: 'bottom', margin: 0, fit: 'shrink',
  });
  slide.addShape(pptx.ShapeType.rect, { x: MX + 0.3, y: big ? 4.0 : 4.2, w: 1.3, h: 0.08, fill: { color: t.accent }, line: { color: t.accent, width: 0 } });
  if (s.subtitle) {
    slide.addText(s.subtitle, {
      x: MX + 0.3, y: big ? 4.3 : 4.5, w: W - 2 * MX - 0.6, h: 1.4,
      fontFace: t.bodyFont, fontSize: 22, color: t.dark ? t.muted : 'E2E8F0', valign: 'top', margin: 0, fit: 'shrink',
    });
  }
  if (s.notes) slide.addNotes(s.notes);
}

function contentSlide(pptx: PptxGenJS, s: Slide, t: Theme) {
  const slide = pptx.addSlide();
  slide.background = { color: t.bg };
  slide.addText(s.title, {
    x: MX, y: 0.45, w: W - 2 * MX, h: 1.0,
    fontFace: t.titleFont, fontSize: 30, bold: true, color: t.primary, valign: 'middle', margin: 0, fit: 'shrink',
  });
  slide.addShape(pptx.ShapeType.rect, { x: MX, y: 1.5, w: 0.9, h: 0.06, fill: { color: t.accent }, line: { color: t.accent, width: 0 } });
  slide.slideNumber = { x: W - 1.2, y: H - 0.5, w: 0.6, h: 0.3, fontSize: 11, color: t.muted, fontFace: t.bodyFont, align: 'right' };
  if (s.notes) slide.addNotes(s.notes);
  return slide;
}

function addBullets(pptx: PptxGenJS, s: Slide, t: Theme) {
  const slide = contentSlide(pptx, s, t);
  const items = s.bullets?.length ? s.bullets : s.subtitle ? [s.subtitle] : [];
  slide.addText(bulletRuns(items, t, bulletSize(items)), {
    x: MX, y: 1.85, w: W - 2 * MX, h: H - 2.7, valign: 'top', margin: 0, fit: 'shrink',
  });
}

function addTwoColumn(pptx: PptxGenJS, s: Slide, t: Theme) {
  const slide = contentSlide(pptx, s, t);
  const gap = 0.4;
  const colW = (W - 2 * MX - gap) / 2;
  const cols = [
    { x: MX, title: s.left_title, items: s.left ?? [] },
    { x: MX + colW + gap, title: s.right_title, items: s.right ?? [] },
  ];
  for (const c of cols) {
    slide.addShape(pptx.ShapeType.roundRect, { x: c.x, y: 1.85, w: colW, h: H - 2.75, fill: { color: t.surface }, line: { color: t.surface, width: 0 }, rectRadius: 0.08 });
    let y = 2.05;
    if (c.title) {
      slide.addText(c.title, { x: c.x + 0.3, y, w: colW - 0.6, h: 0.55, fontFace: t.titleFont, fontSize: 22, bold: true, color: t.accent, margin: 0, valign: 'middle' });
      y += 0.7;
    }
    slide.addText(bulletRuns(c.items, t, Math.min(bulletSize(c.items, 20), 20)), {
      x: c.x + 0.3, y, w: colW - 0.6, h: H - 2.75 - (y - 1.85) - 0.25, valign: 'top', margin: 0, fit: 'shrink',
    });
  }
}

function addStats(pptx: PptxGenJS, s: Slide, t: Theme) {
  const slide = contentSlide(pptx, s, t);
  const stats = s.stats ?? [];
  const n = Math.max(1, stats.length);
  const gap = 0.35;
  const cw = (W - 2 * MX - gap * (n - 1)) / n;
  const hasBullets = !!s.bullets?.length;
  const ch = hasBullets ? 2.6 : 3.4;
  stats.forEach((st, i) => {
    const x = MX + i * (cw + gap);
    slide.addShape(pptx.ShapeType.roundRect, { x, y: 2.0, w: cw, h: ch, fill: { color: t.surface }, line: { color: t.surface, width: 0 }, rectRadius: 0.08 });
    slide.addShape(pptx.ShapeType.rect, { x, y: 2.0, w: cw, h: 0.09, fill: { color: t.accent }, line: { color: t.accent, width: 0 } });
    slide.addText(st.value, { x: x + 0.15, y: 2.35, w: cw - 0.3, h: ch * 0.5, fontFace: t.titleFont, fontSize: n > 3 ? 38 : 48, bold: true, color: t.primary, align: 'center', valign: 'middle', margin: 0, fit: 'shrink' });
    slide.addText(st.label, { x: x + 0.2, y: 2.35 + ch * 0.5, w: cw - 0.4, h: ch * 0.35, fontFace: t.bodyFont, fontSize: 16, color: t.muted, align: 'center', valign: 'top', margin: 0, fit: 'shrink' });
  });
  if (hasBullets) {
    slide.addText(bulletRuns(s.bullets!.slice(0, 3), t, 18), { x: MX, y: 2.0 + ch + 0.3, w: W - 2 * MX, h: H - (2.0 + ch + 0.3) - 0.6, valign: 'top', margin: 0, fit: 'shrink' });
  }
}

function addQuote(pptx: PptxGenJS, s: Slide, t: Theme) {
  const slide = pptx.addSlide();
  slide.background = { color: t.bg };
  slide.addText('“', { x: MX, y: 0.7, w: 2, h: 1.8, fontFace: 'Georgia', fontSize: 120, bold: true, color: t.accent, margin: 0, valign: 'top' });
  slide.addText(s.quote || s.title, {
    x: MX + 0.9, y: 1.9, w: W - 2 * MX - 1.2, h: 3.2,
    fontFace: t.titleFont, fontSize: 30, italic: true, color: t.primary, valign: 'middle', margin: 0, fit: 'shrink',
  });
  if (s.quote_author) {
    slide.addText('— ' + s.quote_author, { x: MX + 0.9, y: 5.3, w: W - 2 * MX - 1.2, h: 0.6, fontFace: t.bodyFont, fontSize: 18, bold: true, color: t.muted, margin: 0 });
  }
  if (s.quote) {
    slide.addText(s.title, { x: MX, y: 0.35, w: W - 2 * MX, h: 0.4, fontFace: t.bodyFont, fontSize: 13, color: t.muted, charSpacing: 2, margin: 0 });
  }
  slide.slideNumber = { x: W - 1.2, y: H - 0.5, w: 0.6, h: 0.3, fontSize: 11, color: t.muted, fontFace: t.bodyFont, align: 'right' };
  if (s.notes) slide.addNotes(s.notes);
}

export async function buildPptx(deck: Deck): Promise<Buffer> {
  const t = getTheme(deck.theme);
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE'; // 13.333 x 7.5 inci (16:9)
  pptx.title = deck.title;
  pptx.company = '';
  for (const s of deck.slides) {
    switch (s.layout) {
      case 'title': addHero(pptx, s, t, true); break;
      case 'closing': addHero(pptx, s, t, true); break;
      case 'section': addHero(pptx, s, t, false); break;
      case 'two_column': addTwoColumn(pptx, s, t); break;
      case 'stats': s.stats?.length ? addStats(pptx, s, t) : addBullets(pptx, s, t); break;
      case 'quote': addQuote(pptx, s, t); break;
      default: addBullets(pptx, s, t);
    }
  }
  const out = await pptx.write({ outputType: 'nodebuffer' });
  return Buffer.from(out as Buffer);
}
