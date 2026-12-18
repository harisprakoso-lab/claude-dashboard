// Harga per 1 juta token (USD). Sumber: halaman harga Claude API (Sonnet 5.5 $2/$10,
// Opus 5.5 $4/$20, Haiku 5.5 $0.10/$0.50 untuk prompt <= 100 ribu token).
// Ini ESTIMASI untuk dashboard; tagihan resmi tetap di Claude Console. Perbarui bila harga berubah.
import { q } from './db';

export const PRICES: Record<string, { in: number; out: number }> = {
  'claude-haiku-5-5': { in: 0.1, out: 0.5 },
  'claude-sonnet-5-5': { in: 2, out: 10 },
  'claude-opus-5-5': { in: 4, out: 20 },
};
const FALLBACK = PRICES['claude-sonnet-5-5'];

export function costUsd(model: string, inputTokens: number, outputTokens: number): number {
  const p = PRICES[model] ?? FALLBACK;
  return (inputTokens * p.in + outputTokens * p.out) / 1_000_000;
}

export async function logUsage(kind: string, model: string, inTok: number, outTok: number) {
  await q(
    `insert into usage(kind, model, input_tokens, output_tokens, cost_usd) values ($1,$2,$3,$4,$5)`,
    [kind, model, inTok, outTok, costUsd(model, inTok, outTok)],
  );
}

/** Mengembalikan pesan error bila estimasi biaya bulan ini sudah melewati MONTHLY_BUDGET_USD. */
export async function budgetBlock(): Promise<string | null> {
  const limit = Number(process.env.MONTHLY_BUDGET_USD || 0);
  if (!limit) return null;
  const rows = await q(
    `select coalesce(sum(cost_usd),0)::float8 as c from usage where created_at >= date_trunc('month', now())`,
  );
  const spent = Number(rows[0]?.c || 0);
  if (spent >= limit) {
    return `Batas anggaran bulanan (US$${limit}) tercapai. Hubungi admin untuk menaikkan batas.`;
  }
  return null;
}
