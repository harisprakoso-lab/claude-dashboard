import 'server-only';
import PDFDocument from 'pdfkit';
import { Doc } from './schemas';
import { docPalette, getTheme } from './themes';
import { parseInline, stripInline } from './inline';

const MARGIN = 57; // ~2 cm
const hex = (c: string) => '#' + c;

export function buildPdf(doc: Doc): Promise<Buffer> {
  const t = getTheme(doc.theme);
  const p = docPalette(t);
  const pdf = new PDFDocument({
    size: 'A4',
    margins: { top: MARGIN, bottom: MARGIN + 10, left: MARGIN, right: MARGIN },
    bufferPages: true,
    info: { Title: doc.title },
  });
  const chunks: Buffer[] = [];
  pdf.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    pdf.on('error', reject);
  });

  const left = MARGIN;
  const width = pdf.page.width - 2 * MARGIN;
  const bottom = () => pdf.page.height - pdf.page.margins.bottom;

  const height = (text: string, size: number, w: number, bold = false) => {
    pdf.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size);
    return pdf.heightOfString(stripInline(text), { width: w }) * 1.03;
  };
  const ensure = (h: number) => {
    if (pdf.y + h > bottom()) pdf.addPage();
  };
  const rich = (text: string, x: number, y: number, w: number, size: number, color: string, extra: any = {}) => {
    const segs = parseInline(text);
    segs.forEach((s, i) => {
      pdf.font(s.bold || extra.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size).fillColor(hex(color));
      const o = { width: w, lineGap: 3, continued: i < segs.length - 1, ...extra.opts };
      if (i === 0) pdf.text(s.text, x, y, o);
      else pdf.text(s.text, o);
    });
  };

  // Judul
  pdf.font('Helvetica-Bold').fontSize(26).fillColor(hex(p.heading)).text(doc.title, left, MARGIN, { width, lineGap: 2 });
  if (doc.subtitle) {
    pdf.moveDown(0.3).font('Helvetica').fontSize(13).fillColor(hex(p.muted)).text(doc.subtitle, { width });
  }
  pdf.moveDown(0.5);
  pdf.rect(left, pdf.y, width, 2.5).fill(hex(p.accent));
  pdf.y += 16;

  for (const b of doc.blocks) {
    switch (b.type) {
      case 'heading': {
        const size = b.level === 1 ? 18 : b.level === 2 ? 14.5 : 12;
        ensure(height(b.text, size, width, true) + 40);
        pdf.y += b.level === 1 ? 12 : 8;
        pdf.font('Helvetica-Bold').fontSize(size).fillColor(hex(p.heading)).text(stripInline(b.text), left, pdf.y, { width });
        pdf.y += 5;
        break;
      }
      case 'paragraph': {
        ensure(Math.min(height(b.text, 11, width), 80));
        rich(b.text, left, pdf.y, width, 11, p.text);
        pdf.y += 8;
        break;
      }
      case 'bullets':
      case 'numbered': {
        b.items.forEach((it, i) => {
          const iw = width - 20;
          ensure(Math.min(height(it, 11, iw), 60));
          const y = pdf.y;
          pdf.font('Helvetica-Bold').fontSize(11).fillColor(hex(p.accent));
          pdf.text(b.type === 'bullets' ? '•' : `${i + 1}.`, left + 2, y, { width: 18 });
          rich(it, left + 20, y, iw, 11, p.text);
          pdf.y += 3;
        });
        pdf.y += 6;
        break;
      }
      case 'callout': {
        const iw = width - 28;
        const h = height(b.text, 11, iw) + 20;
        ensure(h + 6);
        const y = pdf.y + 4;
        pdf.rect(left, y, width, h).fill(hex(p.surface));
        pdf.rect(left, y, 4, h).fill(hex(p.accent));
        rich(b.text, left + 16, y + 10, iw, 11, p.text);
        pdf.y = y + h + 10;
        break;
      }
      case 'table': {
        const cols = b.headers.length || b.rows[0]?.length || 1;
        const cw = width / cols;
        const pad = 6;
        const rowH = (cells: string[], bold: boolean) =>
          Math.max(...cells.map((c) => height(c, 10, cw - 2 * pad, bold))) + 2 * pad;
        const drawRow = (cells: string[], header: boolean, shade: boolean) => {
          const h = rowH(cells, header);
          const y = pdf.y;
          if (header) pdf.rect(left, y, width, h).fill(hex(p.heading));
          else if (shade) pdf.rect(left, y, width, h).fill(hex(p.surface));
          cells.forEach((c, i) => {
            const x = left + i * cw;
            pdf.rect(x, y, cw, h).lineWidth(0.5).strokeColor('#D1D5DB').stroke();
            rich(c, x + pad, y + pad, cw - 2 * pad, 10, header ? 'FFFFFF' : p.text, { bold: header, opts: { lineGap: 1 } });
          });
          pdf.y = y + h;
        };
        pdf.y += 4;
        if (b.headers.length) {
          ensure(rowH(b.headers, true) + (b.rows[0] ? rowH(b.rows[0], false) : 0));
          drawRow(b.headers, true, false);
        }
        b.rows.forEach((r, i) => {
          const h = rowH(r, false);
          if (pdf.y + h > bottom()) {
            pdf.addPage();
            if (b.headers.length) drawRow(b.headers, true, false);
          }
          drawRow(r, false, i % 2 === 1);
        });
        pdf.y += 12;
        break;
      }
    }
  }

  // Nomor halaman
  const range = pdf.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    pdf.switchToPage(i);
    const oldBottom = pdf.page.margins.bottom;
    pdf.page.margins.bottom = 0;
    pdf.font('Helvetica').fontSize(9).fillColor(hex(p.muted));
    pdf.text(`${i + 1} / ${range.count}`, 0, pdf.page.height - 36, { width: pdf.page.width, align: 'center', lineBreak: false });
    pdf.page.margins.bottom = oldBottom;
  }
  pdf.end();
  return done;
}
