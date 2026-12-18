'use client';
import type { CSSProperties } from 'react';
import type { Deck, Doc, Slide } from '@/lib/schemas';
import { docPalette, getTheme } from '@/lib/themes';

const c = (h: string) => '#' + h;

function Bul({ items }: { items?: string[] }) {
  return <ul>{(items || []).map((b, i) => <li key={i}>{b}</li>)}</ul>;
}

export function SlidePreview({ slide, themeId, n }: { slide: Slide; themeId: string; n: number }) {
  const t = getTheme(themeId);
  const hero = slide.layout === 'title' || slide.layout === 'closing' || slide.layout === 'section';
  const bg = hero ? (t.dark ? t.bg : t.primary) : t.bg;
  const fg = hero ? (t.dark ? t.text : 'FFFFFF') : t.text;
  const style: CSSProperties = { background: c(bg), color: c(fg) };

  if (hero) {
    return (
      <div className="sp" style={style}>
        <div className="bar" style={{ background: c(t.accent) }} />
        <div className="hero-t" style={{ fontFamily: t.titleFont }}>{slide.title}</div>
        <div className="hero-r" style={{ background: c(t.accent) }} />
        {slide.subtitle && <div className="hero-s" style={{ color: t.dark ? c(t.muted) : '#E2E8F0' }}>{slide.subtitle}</div>}
      </div>
    );
  }
  if (slide.layout === 'quote') {
    return (
      <div className="sp" style={style}>
        <div className="pad">
          <div className="qm" style={{ color: c(t.accent) }}>“</div>
          <div className="q" style={{ color: c(t.primary), fontFamily: t.titleFont }}>{slide.quote || slide.title}</div>
          {slide.quote_author && <div style={{ marginTop: '2cqw', fontSize: '1.7cqw', color: c(t.muted), fontWeight: 700 }}>— {slide.quote_author}</div>}
        </div>
        <span className="num" style={{ color: c(t.muted) }}>{n}</span>
      </div>
    );
  }
  return (
    <div className="sp" style={style}>
      <div className="pad">
        <h3 style={{ color: c(t.primary), fontFamily: t.titleFont }}>{slide.title}</h3>
        <div className="rule" style={{ background: c(t.accent) }} />
        {slide.layout === 'two_column' ? (
          <div className="cols">
            {[{ h: slide.left_title, i: slide.left }, { h: slide.right_title, i: slide.right }].map((col, k) => (
              <div className="panel" key={k} style={{ background: c(t.surface) }}>
                {col.h && <b style={{ color: c(t.accent) }}>{col.h}</b>}<Bul items={col.i} />
              </div>
            ))}
          </div>
        ) : slide.layout === 'stats' && slide.stats?.length ? (
          <>
            <div className="stats">
              {slide.stats.map((s, k) => (
                <div className="stat" key={k} style={{ background: c(t.surface), borderColor: c(t.accent) }}>
                  <b style={{ color: c(t.primary) }}>{s.value}</b><span style={{ color: c(t.muted) }}>{s.label}</span>
                </div>
              ))}
            </div>
            {slide.bullets && <div style={{ marginTop: '2cqw' }}><Bul items={slide.bullets} /></div>}
          </>
        ) : <Bul items={slide.bullets?.length ? slide.bullets : slide.subtitle ? [slide.subtitle] : []} />}
      </div>
      <span className="num" style={{ color: c(t.muted) }}>{n}</span>
    </div>
  );
}

const inline = (text: string) =>
  text.split(/(\*\*.+?\*\*)/g).map((p, i) => (p.startsWith('**') && p.endsWith('**') ? <strong key={i}>{p.slice(2, -2)}</strong> : <span key={i}>{p}</span>));

export function DocPreview({ doc }: { doc: Doc }) {
  const p = docPalette(getTheme(doc.theme));
  return (
    <div className="docprev" style={{ color: c(p.text) }}>
      <h1 style={{ color: c(p.heading), fontFamily: p.titleFont }}>{doc.title}</h1>
      {doc.subtitle && <div style={{ color: c(p.muted), fontSize: 16 }}>{doc.subtitle}</div>}
      <div className="rule" style={{ background: c(p.accent) }} />
      {doc.blocks.map((b, i) => {
        switch (b.type) {
          case 'heading': { const H = (['h2', 'h3', 'h4'] as const)[b.level - 1]; return <H key={i} style={{ color: c(p.heading) }}>{b.text}</H>; }
          case 'paragraph': return <p key={i}>{inline(b.text)}</p>;
          case 'bullets': return <ul key={i}>{b.items.map((t, k) => <li key={k}>{inline(t)}</li>)}</ul>;
          case 'numbered': return <ol key={i}>{b.items.map((t, k) => <li key={k}>{inline(t)}</li>)}</ol>;
          case 'callout': return <div key={i} className="callout" style={{ background: c(p.surface), borderColor: c(p.accent) }}>{inline(b.text)}</div>;
          case 'table': return (
            <table key={i}>
              {b.headers.length > 0 && <thead><tr>{b.headers.map((h, k) => <th key={k} style={{ background: c(p.heading), color: '#fff' }}>{h}</th>)}</tr></thead>}
              <tbody>{b.rows.map((r, k) => <tr key={k} style={{ background: k % 2 ? c(p.surface) : undefined }}>{r.map((x, j) => <td key={j}>{inline(x)}</td>)}</tr>)}</tbody>
            </table>
          );
        }
      })}
    </div>
  );
}

export type { Deck };
