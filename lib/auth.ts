// Autentikasi sederhana berbasis cookie bertanda tangan (HMAC-SHA256).
// Berjalan di Edge (middleware) maupun Node, karena hanya memakai Web Crypto.

export const SESSION_COOKIE = 'session';
export const SESSION_MAX_AGE = 60 * 60 * 24 * 7; // 7 hari

const enc = new TextEncoder();

function secret(): string {
  return process.env.AUTH_SECRET || '';
}

function toB64Url(buf: ArrayBuffer): string {
  let s = '';
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function hmac(data: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret()),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return toB64Url(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}

/** Perbandingan string dalam waktu konstan (lewat hash HMAC agar panjang tidak bocor). */
export async function safeEqual(a: string, b: string): Promise<boolean> {
  const [ha, hb] = await Promise.all([hmac('cmp:' + a), hmac('cmp:' + b)]);
  let diff = ha.length ^ hb.length;
  for (let i = 0; i < Math.max(ha.length, hb.length); i++) {
    diff |= (ha.charCodeAt(i) || 0) ^ (hb.charCodeAt(i) || 0);
  }
  return diff === 0;
}

export function authConfigured(): boolean {
  return Boolean(process.env.AUTH_SECRET && process.env.APP_USER && process.env.APP_PASSWORD);
}

export async function createSession(user: string): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + SESSION_MAX_AGE;
  const payload = `${encodeURIComponent(user)}.${exp}`;
  return `${payload}.${await hmac(payload)}`;
}

export async function verifySession(token: string | undefined): Promise<boolean> {
  if (!token || !secret()) return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [user, exp, sig] = parts;
  const expected = await hmac(`${user}.${exp}`);
  if (!(await safeEqual(sig, expected))) return false;
  return Number(exp) > Math.floor(Date.now() / 1000);
}
