import 'server-only';
import Anthropic from '@anthropic-ai/sdk';

export const MOCK = process.env.MOCK_AI === '1';

export const MODEL_CHOICES = {
  fast: process.env.CHAT_MODEL_FAST || 'claude-haiku-5-5',
  balanced: process.env.CHAT_MODEL_BALANCED || 'claude-sonnet-5-5',
  best: process.env.CHAT_MODEL_BEST || 'claude-opus-5-5',
} as const;
export type ModelKey = keyof typeof MODEL_CHOICES;

// Model untuk membuat file (PPT/Word/PDF) lewat code execution + Skills. Default: Sonnet (kualitas sudah baik, biaya lebih rendah).
// Ganti ke Opus lewat env GEN_MODEL=claude-opus-5-5 bila perlu.
export const GEN_MODEL = process.env.GEN_MODEL || MODEL_CHOICES.balanced;

export function resolveModel(key: unknown): string {
  return key === 'fast' || key === 'best' ? MODEL_CHOICES[key] : MODEL_CHOICES.balanced;
}

let _client: Anthropic | null = null;
export function client(): Anthropic {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error('ANTHROPIC_API_KEY belum diisi di environment variable.');
  }
  return (_client ??= new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 2 }));
}

export function friendlyError(e: unknown): string {
  const err = e as any;
  const status = err?.status;
  if (status === 401) return 'API key Claude tidak valid atau sudah dicabut.';
  if (status === 402 || /credit balance/i.test(err?.message || '')) return 'Saldo kredit Claude Platform habis. Top up di Claude Console.';
  if (status === 429) return 'Terkena batas kecepatan (rate limit) Claude. Coba lagi sebentar lagi.';
  if (status === 529 || status === 503) return 'Server Claude sedang sibuk. Coba lagi sebentar lagi.';
  if (status === 413) return 'File terlalu besar untuk dikirim ke Claude.';
  return err?.message || 'Terjadi kesalahan tak terduga.';
}
