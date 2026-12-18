import { NextResponse } from 'next/server';
import { authConfigured, createSession, safeEqual, SESSION_COOKIE, SESSION_MAX_AGE } from '@/lib/auth';

export const runtime = 'nodejs';

// Pembatas percobaan login sederhana (best-effort; tiap instance serverless punya memori sendiri).
const fails = new Map<string, { n: number; until: number }>();

// Cookie 'Secure' hanya bila diakses lewat HTTPS (Vercel); di http://localhost atau IP lokal tetap bisa login.
const isHttps = (req: Request) =>
  req.headers.get('x-forwarded-proto') === 'https' || new URL(req.url).protocol === 'https:';

export async function POST(req: Request) {
  if (!authConfigured()) {
    return NextResponse.json({ error: 'Login belum dikonfigurasi (APP_USER, APP_PASSWORD, AUTH_SECRET).' }, { status: 500 });
  }
  const ip = (req.headers.get('x-forwarded-for') || 'local').split(',')[0].trim();
  const rec = fails.get(ip);
  if (rec && rec.until > Date.now() && rec.n >= 5) {
    return NextResponse.json({ error: 'Terlalu banyak percobaan. Coba lagi dalam 15 menit.' }, { status: 429 });
  }
  let body: any = {};
  try { body = await req.json(); } catch {}
  const okUser = await safeEqual(String(body.username || ''), process.env.APP_USER!);
  const okPass = await safeEqual(String(body.password || ''), process.env.APP_PASSWORD!);
  if (!(okUser && okPass)) {
    const n = (rec && rec.until > Date.now() ? rec.n : 0) + 1;
    fails.set(ip, { n, until: Date.now() + 15 * 60 * 1000 });
    await new Promise((r) => setTimeout(r, 600));
    return NextResponse.json({ error: 'Username atau kata sandi salah.' }, { status: 401 });
  }
  fails.delete(ip);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, await createSession(process.env.APP_USER!), {
    httpOnly: true, sameSite: 'lax', secure: isHttps(req), path: '/', maxAge: SESSION_MAX_AGE,
  });
  return res;
}
