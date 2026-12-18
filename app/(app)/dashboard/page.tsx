import { ensureSchema, q } from '@/lib/db';

export const dynamic = 'force-dynamic';

const nf = new Intl.NumberFormat('id-ID');
const usd = (n: number) => 'US$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default async function Dashboard() {
  await ensureSchema();
  const idr = Number(process.env.USD_IDR || 0);
  const budget = Number(process.env.MONTHLY_BUDGET_USD || 0);
  const money = (n: number) => usd(n) + (idr ? ` (≈ Rp${nf.format(Math.round(n * idr))})` : '');

  const [month, all, days, models, counts, recent] = await Promise.all([
    q(`select coalesce(sum(cost_usd),0)::float8 c, coalesce(sum(input_tokens),0)::float8 i, coalesce(sum(output_tokens),0)::float8 o, count(*)::int n
       from usage where created_at >= date_trunc('month', now())`),
    q(`select coalesce(sum(cost_usd),0)::float8 c, coalesce(sum(input_tokens),0)::float8 i, coalesce(sum(output_tokens),0)::float8 o, count(*)::int n from usage`),
    q(`select to_char(created_at at time zone 'Asia/Jakarta','YYYY-MM-DD') d, sum(cost_usd)::float8 c, sum(input_tokens+output_tokens)::float8 t
       from usage where created_at >= now() - interval '14 days' group by 1 order by 1`),
    q(`select model, kind, count(*)::int n, sum(input_tokens)::float8 i, sum(output_tokens)::float8 o, sum(cost_usd)::float8 c
       from usage group by model, kind order by c desc`),
    q(`select (select count(*) from chats)::int chats, (select count(*) from messages where role='user')::int msgs,
              (select count(*) from artifacts where kind='ppt')::int ppt, (select count(*) from artifacts where kind='doc')::int doc`),
    q(`select id, kind, title, updated_at from artifacts order by updated_at desc limit 8`),
  ]);

  const m = month[0], a = all[0], c = counts[0];
  const map = new Map<string, { c: number; t: number }>(days.map((r) => [r.d, { c: Number(r.c), t: Number(r.t) }]));
  const series: { d: string; c: number; t: number }[] = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000 + 7 * 3600000).toISOString().slice(0, 10);
    series.push({ d, c: map.get(d)?.c || 0, t: map.get(d)?.t || 0 });
  }
  const maxT = Math.max(1, ...series.map((s) => s.t));
  const pct = budget ? Math.min(100, (Number(m.c) / budget) * 100) : 0;

  return (
    <div className="page">
      <h2 style={{ marginTop: 0 }}>Dashboard pemakaian</h2>
      <div className="grid4">
        <div className="card kpi"><div className="l">Estimasi biaya bulan ini</div><div className="v">{usd(Number(m.c))}</div><div className="s">{idr ? `≈ Rp${nf.format(Math.round(Number(m.c) * idr))} · ` : ''}{nf.format(m.n)} permintaan</div></div>
        <div className="card kpi"><div className="l">Token bulan ini</div><div className="v">{nf.format(Math.round((Number(m.i) + Number(m.o)) / 1000))}K</div><div className="s">masuk {nf.format(Math.round(Number(m.i) / 1000))}K · keluar {nf.format(Math.round(Number(m.o) / 1000))}K</div></div>
        <div className="card kpi"><div className="l">Total sejak awal</div><div className="v">{usd(Number(a.c))}</div><div className="s">{nf.format(Math.round((Number(a.i) + Number(a.o)) / 1000))}K token</div></div>
        <div className="card kpi"><div className="l">Aktivitas</div><div className="v">{c.chats} chat</div><div className="s">{c.msgs} pesan · {c.ppt} PPT · {c.doc} dokumen</div></div>
      </div>

      {budget > 0 && (
        <div className="card" style={{ marginBottom: 18 }}>
          <div className="row"><b>Anggaran bulanan</b><span className="spacer" style={{ flex: 1 }} /><span className="muted small">{money(Number(m.c))} dari {money(budget)}</span></div>
          <div className="meter" style={{ marginTop: 8 }}><i style={{ width: pct + '%', background: pct > 85 ? '#dc2626' : pct > 60 ? '#d97706' : undefined }} /></div>
        </div>
      )}

      <div className="card" style={{ marginBottom: 18 }}>
        <b>Token per hari (14 hari terakhir)</b>
        <div className="bars">
          {series.map((s) => (
            <div className="b" key={s.d} title={`${s.d}: ${nf.format(s.t)} token, ${usd(s.c)}`}>
              <i style={{ height: Math.max(2, (s.t / maxT) * 100) + '%' }} />
              <span>{s.d.slice(8)}</span>
            </div>
          ))}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(380px,1fr))', gap: 18 }}>
        <div className="card">
          <b>Per model</b>
          <table className="t"><thead><tr><th>Model</th><th>Jenis</th><th>Req</th><th>Token</th><th>Biaya</th></tr></thead>
            <tbody>
              {models.map((r, i) => <tr key={i}><td>{r.model}</td><td><span className="badge">{r.kind}</span></td><td>{r.n}</td><td>{nf.format(Math.round((Number(r.i) + Number(r.o)) / 1000))}K</td><td>{usd(Number(r.c))}</td></tr>)}
              {!models.length && <tr><td colSpan={5} className="muted">Belum ada pemakaian.</td></tr>}
            </tbody></table>
        </div>
        <div className="card">
          <b>Dokumen terbaru</b>
          <table className="t"><thead><tr><th>Judul</th><th>Jenis</th><th>Unduh</th></tr></thead>
            <tbody>
              {recent.map((r) => (
                <tr key={r.id}><td>{r.title}</td><td><span className="badge">{r.kind === 'ppt' ? 'PPT' : 'Dokumen'}</span></td>
                  <td>{r.kind === 'ppt'
                    ? <a href={`/api/artifacts/${r.id}/download?format=pptx`}>PPTX</a>
                    : <><a href={`/api/artifacts/${r.id}/download?format=docx`}>Word</a> · <a href={`/api/artifacts/${r.id}/download?format=pdf`}>PDF</a></>}</td></tr>
              ))}
              {!recent.length && <tr><td colSpan={3} className="muted">Belum ada.</td></tr>}
            </tbody></table>
        </div>
      </div>
      <p className="muted small" style={{ marginTop: 16 }}>Biaya adalah estimasi berdasarkan jumlah token dan daftar harga di aplikasi. Tagihan resmi ada di Claude Console.</p>
    </div>
  );
}
