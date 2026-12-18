'use client';
import { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { Deck, Doc } from '@/lib/schemas';
import { DocPreview, SlidePreview } from './Preview';
import { AttachButton, Chips, useFiles } from './useFiles';

interface ArtRef { id: string; kind: 'job' | 'ppt' | 'doc'; title: string; items?: number; formats?: string[]; revised?: boolean }
interface Msg {
  role: 'user' | 'assistant';
  content: string;
  files?: { name: string; kind: string }[];
  artifacts?: ArtRef[];
}
interface JobInfo {
  status: 'running' | 'done' | 'error';
  stage: string;
  error?: string | null;
  engine: string;
  tokens?: number;
  costUsd?: number;
  elapsed: number;
  formats: string[];
  files: { id: string; filename: string; size: number }[];
}
const FILE_LABEL: Record<string, string> = { pptx: 'PPTX', docx: 'Word', pdf: 'PDF', xlsx: 'Excel' };
const fmtSize = (n: number) => (n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** Kartu file yang dibuat di latar belakang: memantau progres, lalu menampilkan unduhan dan pratinjau. */
function JobCard({ a }: { a: ArtRef }) {
  const [info, setInfo] = useState<JobInfo | null>(null);
  const [err, setErr] = useState('');
  const [open, setOpen] = useState(false);
  const [, setTick] = useState(0);
  const t0 = useRef(0);

  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const r = await fetch('/api/jobs/' + a.id, { cache: 'no-store' });
        if (r.status === 404) { setErr('Data file tidak ditemukan.'); return; }
        if (r.ok) {
          const j: JobInfo = await r.json();
          if (stop) return;
          if (!t0.current) t0.current = Date.now() - j.elapsed * 1000;
          setInfo(j);
          if (j.status !== 'running') return;
        }
      } catch {}
      if (!stop) timer = setTimeout(poll, 2500);
    }
    poll();
    const clock = setInterval(() => setTick((n) => n + 1), 1000);
    return () => { stop = true; clearTimeout(timer); clearInterval(clock); };
  }, [a.id]);

  const isDeck = (a.formats || info?.formats || []).includes('pptx');
  const running = !info || info.status === 'running';
  const elapsed = t0.current ? Math.max(0, Math.round((Date.now() - t0.current) / 1000)) : 0;
  const pdf = info?.files.find((f) => f.filename.toLowerCase().endsWith('.pdf'));

  return (
    <div className="artcard">
      <div className="top">
        <div className="ic">{isDeck ? '📊' : '📄'}</div>
        <div className="ti">
          <b>{a.title}</b>
          <span>
            {running ? `${isDeck ? 'Presentasi' : 'Dokumen'} · sedang dikerjakan · ${fmtTime(elapsed)}`
              : info?.status === 'error' ? 'Gagal dibuat'
              : `${isDeck ? 'Presentasi' : 'Dokumen'} · siap diunduh${info?.engine === 'cadangan' ? ' · mode cadangan' : ''}${info?.costUsd ? ` · ≈ US$${info.costUsd.toFixed(2)}` : ''}`}
          </span>
        </div>
        {info?.status === 'done' && (
          <>
            {pdf && <button className="btn sm" onClick={() => setOpen(!open)}>{open ? 'Tutup' : '👁 Pratinjau'}</button>}
            {info.files.map((f) => (
              <a key={f.id} className="btn primary sm" href={`/api/files/${f.id}`} download title={`${f.filename} · ${fmtSize(f.size)}`}>
                ⬇ {FILE_LABEL[f.filename.split('.').pop()!.toLowerCase()] || f.filename}
              </a>
            ))}
          </>
        )}
      </div>
      {running && !err && (
        <div style={{ padding: '0 14px 12px' }}>
          <div className="small muted">{info?.stage || 'Mengantre…'}</div>
          <div className="progress"><i style={{ width: Math.min(92, 6 + elapsed * 0.5) + '%' }} /></div>
          <div className="small muted">Biasanya 2–5 menit. Anda boleh lanjut mengobrol atau menutup halaman; file tetap dikerjakan.</div>
        </div>
      )}
      {info?.status === 'done' && info.engine === 'cadangan' && info.error && (
        <div className="small muted" style={{ padding: '0 14px 12px' }}>Mode cadangan dipakai karena sandbox gagal: {info.error}</div>
      )}
      {(err || info?.status === 'error') && <div className="err" style={{ margin: '0 14px 12px' }}>{err || info?.error || 'Terjadi kesalahan.'}</div>}
      {open && pdf && (
        <div className="pv" style={{ padding: 0 }}>
          <iframe title="Pratinjau" src={`/api/files/${pdf.id}?inline=1`} style={{ width: '100%', height: 480, border: 0, display: 'block' }} />
          <div className="small muted" style={{ padding: '6px 12px' }}>
            Pratinjau tidak tampil? <a href={`/api/files/${pdf.id}?inline=1`} target="_blank" rel="noreferrer">Buka di tab baru</a>.
          </div>
        </div>
      )}
    </div>
  );
}
interface ChatItem { id: string; title: string }

const QUICK = [
  { label: '📊 Buat PPT', text: 'Buatkan presentasi (PPT) tentang ' },
  { label: '📄 Buat dokumen Word/PDF', text: 'Buatkan dokumen (Word dan PDF) berupa ' },
  { label: '🔎 Analisis file', text: 'Tolong baca dan ringkas file terlampir, lalu berikan poin-poin pentingnya.' },
];

function ArtifactCard({ a }: { a: ArtRef }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<{ theme: string; data: Deck | Doc } | null>(null);
  const [err, setErr] = useState('');

  async function toggle() {
    const next = !open;
    setOpen(next);
    if (next && !data) {
      const r = await fetch('/api/artifacts/' + a.id);
      if (r.ok) setData(await r.json()); else setErr('Tidak bisa memuat pratinjau.');
    }
  }
  const dl = (fmt: string, label: string) => (
    <a className="btn primary sm" href={`/api/artifacts/${a.id}/download?format=${fmt}`} download>⬇ {label}</a>
  );
  return (
    <div className="artcard">
      <div className="top">
        <div className="ic">{a.kind === 'ppt' ? '📊' : '📄'}</div>
        <div className="ti"><b>{a.title}</b><span>{a.kind === 'ppt' ? `Presentasi · ${a.items} slide` : `Dokumen · ${a.items} bagian`} · versi lama</span></div>
        <button className="btn sm" onClick={toggle}>{open ? 'Tutup' : '👁 Pratinjau'}</button>
        {a.kind === 'ppt' ? dl('pptx', 'PPTX') : <>{dl('docx', 'Word')}{dl('pdf', 'PDF')}</>}
      </div>
      {open && (
        <div className="pv">
          {err && <div className="err">{err}</div>}
          {!data && !err && <span className="muted small">Memuat…</span>}
          {data && (a.kind === 'ppt'
            ? <div className="slides">{(data.data as Deck).slides.map((s, i) => <div className="slidewrap" key={i}><SlidePreview slide={s} themeId={(data.data as Deck).theme} n={i + 1} /></div>)}</div>
            : <DocPreview doc={data.data as Doc} />)}
        </div>
      )}
    </div>
  );
}

export default function Chat() {
  const [chats, setChats] = useState<ChatItem[]>([]);
  const [active, setActive] = useState<string>('');
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [model, setModel] = useState('balanced');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [drag, setDrag] = useState(false);
  const f = useFiles();
  const abort = useRef<AbortController | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);

  const loadChats = () => fetch('/api/chats').then((r) => r.json()).then(setChats).catch(() => {});
  useEffect(() => { loadChats(); }, []);
  useEffect(() => { bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [msgs]);

  async function open(id: string) {
    if (busy) return;
    setActive(id); setError('');
    const r = await fetch('/api/chats/' + id);
    if (r.ok) setMsgs(await r.json());
  }
  function newChat() { if (busy) return; setActive(''); setMsgs([]); setError(''); f.clear(); }
  async function del(id: string) {
    if (!confirm('Hapus percakapan ini?')) return;
    await fetch('/api/chats/' + id, { method: 'DELETE' });
    if (active === id) newChat();
    loadChats();
  }

  const patchLast = (fn: (m: Msg) => Msg) => setMsgs((all) => { const c = [...all]; c[c.length - 1] = fn(c[c.length - 1]); return c; });

  async function send() {
    const text = input.trim();
    if ((!text && !f.files.length) || busy) return;
    setError(''); setBusy(true);
    const form = new FormData();
    form.set('message', text); form.set('chatId', active); form.set('model', model);
    f.files.forEach((file) => form.append('files', file));
    const sentFiles = f.files.map((x) => ({ name: x.name, kind: '' }));
    setMsgs((m) => [...m, { role: 'user', content: text, files: sentFiles }, { role: 'assistant', content: '' }]);
    setInput(''); f.clear();
    const ac = new AbortController(); abort.current = ac;
    try {
      const res = await fetch('/api/chat', { method: 'POST', body: form, signal: ac.signal });
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || `Gagal (${res.status}). Jika file besar, kecilkan ukurannya.`);
      }
      const id = res.headers.get('X-Chat-Id') || '';
      if (id && !active) setActive(id);
      const reader = res.body.getReader(); const dec = new TextDecoder(); let buf = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i: number;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
          if (!line) continue;
          const ev = JSON.parse(line);
          if (ev.t === 'text') patchLast((m) => ({ ...m, content: m.content + ev.v }));
          else if (ev.t === 'job') patchLast((m) => ({ ...m, artifacts: [...(m.artifacts || []), { id: ev.id, kind: 'job', title: ev.title, formats: ev.formats }] }));
          else if (ev.t === 'error') setError(ev.message);
        }
      }
      loadChats();
    } catch (e: any) {
      if (e.name !== 'AbortError') {
        setError(e.message || 'Terjadi kesalahan.');
        setMsgs((m) => { const l = m[m.length - 1]; return l?.role === 'assistant' && !l.content && !l.artifacts?.length ? m.slice(0, -1) : m; });
      }
    } finally { setBusy(false); abort.current = null; }
  }

  function quick(text: string) {
    setInput(text);
    setTimeout(() => { area.current?.focus(); area.current?.setSelectionRange(text.length, text.length); }, 0);
  }

  return (
    <div className="chat">
      <aside className="side">
        <div className="head"><button className="btn primary" style={{ width: '100%', justifyContent: 'center' }} onClick={newChat}>＋ Chat baru</button></div>
        <div className="chatlist">
          {chats.map((c) => (
            <div key={c.id} className={'chatitem' + (c.id === active ? ' on' : '')} onClick={() => open(c.id)}>
              <span className="t">{c.title}</span>
              <button className="x" onClick={(e) => { e.stopPropagation(); del(c.id); }} aria-label="Hapus">🗑</button>
            </div>
          ))}
          {!chats.length && <p className="muted small" style={{ padding: 10 }}>Belum ada percakapan.</p>}
        </div>
      </aside>
      <section className="main">
        <div className="msgs"><div className="inner">
          {!msgs.length && (
            <div className="empty"><h2>Ada yang bisa dibantu?</h2>
              <p>Tanya apa saja, lampirkan gambar atau dokumen untuk dianalisis, atau minta dibuatkan <b>PPT, Word, dan PDF</b> langsung di sini.</p>
              <div className="quick">{QUICK.map((x) => <button key={x.label} onClick={() => quick(x.text)}>{x.label}</button>)}</div>
            </div>
          )}
          {msgs.map((m, i) => {
            const last = busy && i === msgs.length - 1;
            return (
              <div key={i} className={'msg ' + m.role}>
                <div className="bubble">
                  {m.files?.length ? <div className="chips">{m.files.map((x, k) => <span className="chip" key={k}>📎 {x.name}</span>)}</div> : null}
                  {m.role === 'assistant' ? (
                    <>
                      {(m.content || (last && !m.artifacts?.length)) && (
                        <div className={'md' + (last ? ' dots' : '')}><ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown></div>
                      )}
                      {m.artifacts?.map((a) => (a.kind === 'job' ? <JobCard key={a.id} a={a} /> : <ArtifactCard key={a.id} a={a} />))}
                    </>
                  ) : m.content}
                </div>
              </div>
            );
          })}
          <div ref={bottom} />
        </div></div>
        <div className="composer"><div className="inner">
          {error && <div className="err">{error}</div>}
          {f.err && <div className="err">{f.err}</div>}
          <div className={'box' + (drag ? ' drag' : '')}
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); f.add(Array.from(e.dataTransfer.files)); }}>
            <Chips files={f.files} remove={f.remove} />
            <textarea ref={area} rows={2} value={input} placeholder="Tulis pesan, atau minta: “buatkan PPT tentang…”, “buatkan laporan Word/PDF…”. Bisa tempel atau seret file ke sini."
              onChange={(e) => setInput(e.target.value)}
              onPaste={(e) => { const fl = Array.from(e.clipboardData.files); if (fl.length) { e.preventDefault(); f.add(fl); } }}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} />
            <div className="row">
              <AttachButton onAdd={f.add} disabled={busy} />
              <select className="select" style={{ width: 'auto', padding: '4px 8px', fontSize: 13 }} value={model} onChange={(e) => setModel(e.target.value)} title="Model">
                <option value="fast">Cepat (Haiku)</option>
                <option value="balanced">Seimbang (Sonnet)</option>
                <option value="best">Terbaik (Opus)</option>
              </select>
              <span style={{ flex: 1 }} />
              {busy
                ? <button className="btn sm danger" onClick={() => abort.current?.abort()}>■ Berhenti</button>
                : <button className="btn sm primary" onClick={send} disabled={!input.trim() && !f.files.length}>Kirim ➤</button>}
            </div>
          </div>
        </div></div>
      </section>
    </div>
  );
}
