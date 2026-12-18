'use client';
import { useState } from 'react';

export default function Login() {
  const [username, setU] = useState('');
  const [password, setP] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    const r = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }) });
    if (r.ok) {
      window.location.href = '/chat';
    } else {
      setErr((await r.json().catch(() => ({}))).error || 'Gagal masuk.');
      setBusy(false);
    }
  }

  return (
    <main className="login">
      <form className="card" onSubmit={submit}>
        <h1>Asisten AI</h1>
        <p className="muted" style={{ marginTop: 0 }}>Masuk untuk memakai Claude.</p>
        <label className="field"><span>Username</span>
          <input className="input" value={username} onChange={(e) => setU(e.target.value)} autoComplete="username" autoFocus />
        </label>
        <label className="field"><span>Kata sandi</span>
          <input className="input" type="password" value={password} onChange={(e) => setP(e.target.value)} autoComplete="current-password" />
        </label>
        {err && <div className="err">{err}</div>}
        <button className="btn primary" style={{ width: '100%', justifyContent: 'center' }} disabled={busy || !username || !password}>
          {busy ? 'Memeriksa…' : 'Masuk'}
        </button>
      </form>
    </main>
  );
}
