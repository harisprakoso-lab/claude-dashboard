import 'server-only';
import {
  AlignmentType, BorderStyle, Document, Footer, HeadingLevel, LevelFormat, Packer, PageNumber,
  Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, WidthType,
} from 'docx';
import { Doc } from './schemas';
import { docPalette, getTheme } from './themes';
import { parseInline } from './inline';

const CONTENT_W = 11906 - 2 * 1134; // A4 dikurangi margin 2 cm (twips)

export async function buildDocx(doc: Doc): Promise<Buffer> {
  const t = getTheme(doc.theme);
  const p = docPalette(t);
  let numberedInstance = 0;

  const runs = (text: string, extra: { size?: number; color?: string; bold?: boolean } = {}) =>
    parseInline(text).map(
      (s) => new TextRun({ text: s.text, bold: s.bold || extra.bold, size: extra.size, color: extra.color ?? p.text }),
    );

  const children: (Paragraph | Table)[] = [];

  children.push(
    new Paragraph({
      spacing: { after: 80 },
      children: [new TextRun({ text: doc.title, bold: true, size: 52, color: p.heading, font: p.titleFont })],
    }),
  );
  if (doc.subtitle) {
    children.push(new Paragraph({ spacing: { after: 120 }, children: [new TextRun({ text: doc.subtitle, size: 26, color: p.muted })] }));
  }
  children.push(
    new Paragraph({
      spacing: { after: 240 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 18, color: p.accent, space: 4 } },
      children: [],
    }),
  );

  for (const b of doc.blocks) {
    switch (b.type) {
      case 'heading':
        children.push(
          new Paragraph({
            heading: [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3][b.level - 1],
            children: [new TextRun({ text: b.text })],
          }),
        );
        break;
      case 'paragraph':
        children.push(new Paragraph({ spacing: { after: 140, line: 300 }, children: runs(b.text) }));
        break;
      case 'bullets':
        for (const it of b.items) {
          children.push(new Paragraph({ numbering: { reference: 'bullets', level: 0 }, spacing: { after: 60, line: 288 }, children: runs(it) }));
        }
        children.push(new Paragraph({ spacing: { after: 80 }, children: [] }));
        break;
      case 'numbered': {
        const inst = ++numberedInstance;
        for (const it of b.items) {
          children.push(new Paragraph({ numbering: { reference: 'numbers', level: 0, instance: inst }, spacing: { after: 60, line: 288 }, children: runs(it) }));
        }
        children.push(new Paragraph({ spacing: { after: 80 }, children: [] }));
        break;
      }
      case 'callout':
        children.push(
          new Paragraph({
            spacing: { before: 120, after: 200, line: 300 },
            indent: { left: 200, right: 200 },
            shading: { type: ShadingType.CLEAR, color: 'auto', fill: p.surface },
            border: { left: { style: BorderStyle.SINGLE, size: 30, color: p.accent, space: 8 } },
            children: runs(b.text),
          }),
        );
        break;
      case 'table': {
        const cols = b.headers.length || b.rows[0]?.length || 1;
        const cw = Math.floor(CONTENT_W / cols);
        const border = { style: BorderStyle.SINGLE, size: 4, color: 'D1D5DB' };
        const borders = { top: border, bottom: border, left: border, right: border };
        const cell = (text: string, header: boolean, shade?: string) =>
          new TableCell({
            width: { size: cw, type: WidthType.DXA },
            borders,
            margins: { top: 70, bottom: 70, left: 110, right: 110 },
            shading: header
              ? { type: ShadingType.CLEAR, color: 'auto', fill: p.heading }
              : shade
                ? { type: ShadingType.CLEAR, color: 'auto', fill: shade }
                : undefined,
            children: [new Paragraph({ children: runs(text, header ? { bold: true, color: 'FFFFFF' } : {}) })],
          });
        const rows: TableRow[] = [];
        if (b.headers.length) rows.push(new TableRow({ tableHeader: true, children: b.headers.map((h) => cell(h, true)) }));
        b.rows.forEach((r, i) => rows.push(new TableRow({ children: r.map((c) => cell(c, false, i % 2 ? p.surface : undefined)) })));
        children.push(
          new Table({ width: { size: cw * cols, type: WidthType.DXA }, columnWidths: Array(cols).fill(cw), rows }),
          new Paragraph({ spacing: { after: 200 }, children: [] }),
        );
        break;
      }
    }
  }

  const heading = (id: string, name: string, size: number, before: number) => ({
    id, name, basedOn: 'Normal', next: 'Normal', quickFormat: true,
    run: { size, bold: true, color: p.heading, font: p.titleFont },
    paragraph: { spacing: { before, after: 120 }, keepNext: true },
  });

  const d = new Document({
    title: doc.title,
    styles: {
      default: { document: { run: { font: 'Calibri', size: 22, color: p.text } } },
      paragraphStyles: [
        heading('Heading1', 'Heading 1', 34, 360),
        heading('Heading2', 'Heading 2', 28, 280),
        heading('Heading3', 'Heading 3', 24, 220),
      ],
    },
    numbering: {
      config: [
        {
          reference: 'bullets',
          levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 540, hanging: 270 } } } }],
        },
        {
          reference: 'numbers',
          levels: [{ level: 0, format: LevelFormat.DECIMAL, text: '%1.', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 540, hanging: 360 } } } }],
        },
      ],
    },
    sections: [
      {
        properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 } } },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT], size: 18, color: p.muted })] }),
            ],
          }),
        },
        children,
      },
    ],
  });
  return Buffer.from(await Packer.toBuffer(d));
}
