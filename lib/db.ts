// Akses database: Neon Postgres bila DATABASE_URL diisi.
// Tanpa DATABASE_URL (hanya untuk uji lokal) dipakai PGlite (Postgres di file lokal ./.data).
import { neon } from '@neondatabase/serverless';

type Q = (text: string, params?: unknown[]) => Promise<any[]>;

const g = globalThis as unknown as { __q?: Promise<Q>; __schema?: Promise<void> };

async function makeQ(): Promise<Q> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const sql = neon(url);
    return async (text, params = []) => (await sql.query(text, params as any[])) as any[];
  }
  if (process.env.VERCEL) {
    throw new Error('DATABASE_URL belum diisi. Hubungkan Neon di Vercel (Storage).');
  }
  const { PGlite } = await import('@electric-sql/pglite');
  const dir = process.env.PGLITE_DIR || './.data/pglite';
  (await import('node:fs')).mkdirSync(dir, { recursive: true });
  const db = new PGlite(dir);
  return async (text, params = []) => (await db.query(text, params as any[])).rows as any[];
}

export function q(text: string, params: unknown[] = []): Promise<any[]> {
  g.__q ??= makeQ();
  return g.__q.then((run) => run(text, params));
}

const SCHEMA = [
  `create table if not exists chats (
     id text primary key,
     title text not null,
     created_at timestamptz not null default now()
   )`,
  `create table if not exists messages (
     id bigserial primary key,
     chat_id text not null references chats(id) on delete cascade,
     role text not null,
     content text not null,
     created_at timestamptz not null default now()
   )`,
  `alter table messages add column if not exists artifacts jsonb`,
  `create index if not exists messages_chat_idx on messages(chat_id, id)`,
  `create table if not exists attachments (
     id bigserial primary key,
     message_id bigint not null references messages(id) on delete cascade,
     name text not null,
     kind text not null,
     media_type text not null,
     size integer not null default 0,
     content text not null
   )`,
  `create index if not exists attachments_msg_idx on attachments(message_id)`,
  `create table if not exists artifacts (
     id text primary key,
     kind text not null,
     title text not null,
     prompt text not null,
     theme text not null,
     data jsonb not null,
     created_at timestamptz not null default now(),
     updated_at timestamptz not null default now()
   )`,
  `create index if not exists artifacts_kind_idx on artifacts(kind, created_at)`,
  `create table if not exists usage (
     id bigserial primary key,
     kind text not null,
     model text not null,
     input_tokens integer not null default 0,
     output_tokens integer not null default 0,
     cost_usd numeric(12,6) not null default 0,
     created_at timestamptz not null default now()
   )`,
  `create index if not exists usage_created_idx on usage(created_at)`,
  // Pekerjaan pembuatan file (PPT/Word/PDF) yang berjalan di latar belakang.
  `create table if not exists jobs (
     id text primary key,
     chat_id text not null references chats(id) on delete cascade,
     formats text not null,
     title text not null,
     status text not null default 'running',
     stage text not null default '',
     steps integer not null default 0,
     error text,
     engine text not null default 'skills',
     created_at timestamptz not null default now(),
     updated_at timestamptz not null default now()
   )`,
  `alter table jobs add column if not exists in_tokens integer not null default 0`,
  `alter table jobs add column if not exists out_tokens integer not null default 0`,
  `alter table jobs add column if not exists cost_usd double precision not null default 0`,
  `create index if not exists jobs_chat_idx on jobs(chat_id)`,
  `create table if not exists gen_files (
     id text primary key,
     job_id text not null references jobs(id) on delete cascade,
     filename text not null,
     mime text not null,
     size integer not null default 0,
     content text not null,
     created_at timestamptz not null default now()
   )`,
  `create index if not exists gen_files_job_idx on gen_files(job_id)`,
];

/** Membuat tabel bila belum ada (sekali per proses). */
export function ensureSchema(): Promise<void> {
  g.__schema ??= (async () => {
    for (const stmt of SCHEMA) await q(stmt);
  })().catch((e) => {
    g.__schema = undefined;
    throw e;
  });
  return g.__schema;
}

export function newId(): string {
  return crypto.randomUUID();
}
