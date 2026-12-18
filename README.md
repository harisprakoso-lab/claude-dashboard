# Asisten AI (Claude) — Chat, PPT, Word, PDF

Aplikasi web internal: chat dengan Claude, upload gambar/dokumen untuk dianalisis, membuat **PPT / Word / PDF**,
dan **dashboard** pemakaian token. Memakai API key Claude Platform milik Anda.

Stack: Next.js 15 · Anthropic SDK · Neon Postgres · pptxgenjs · docx · pdfkit.

## Fitur
Semua dalam **satu halaman chat** ("Asisten"):
- **Tanya jawab** (streaming, riwayat tersimpan). Pilih model: Cepat (Haiku) / Seimbang (Sonnet) / Terbaik (Opus).
- **Upload file** (klik 📎, seret, atau tempel): gambar, PDF, Word (.docx), Excel (.xlsx), PowerPoint (.pptx), CSV, teks/kode — dibaca dan dianalisis.
- **Buat PPT / Word / PDF lewat chat**: cukup minta, mis. "buatkan PPT 8 slide tentang migrasi cloud" atau "buatkan memo resmi Word dan PDF…".
  Hasil muncul sebagai kartu di chat dengan **pratinjau** dan tombol unduh (PPTX / Word / PDF). Revisi juga lewat chat ("ringkas slide 3", "buat lebih formal").
  File lampiran bisa dijadikan bahan ("buat PPT dari laporan terlampir").
- **Dashboard** (menu terpisah): token, estimasi biaya, per hari, per model, anggaran bulanan, dokumen terbaru.
- Login (cookie bertanda tangan), pembatas percobaan login, batas anggaran bulanan opsional.

## Jalankan lokal
```bash
npm install
cp .env.example .env.local     # lalu isi ANTHROPIC_API_KEY, AUTH_SECRET, APP_USER, APP_PASSWORD
npm run dev                    # http://localhost:3000
```
Tanpa `DATABASE_URL`, mode lokal memakai database file di `./.data` (PGlite) — hanya untuk uji, tidak aktif di Vercel.
`MOCK_AI=1` menjalankan aplikasi tanpa memanggil Claude (data contoh) untuk uji tampilan.

## Deploy ke Vercel + Neon
1. Push folder ini ke repo GitHub (`.env.local` sudah di-ignore).
2. Vercel → **Add New → Project** → pilih repo.
3. Tab **Storage** (atau Marketplace) → hubungkan **Neon** (pilih region Singapore). `DATABASE_URL` terisi otomatis.
4. **Settings → Environment Variables**: isi
   - `ANTHROPIC_API_KEY` (Claude Console → API keys; sebaiknya key khusus aplikasi ini)
   - `AUTH_SECRET` (acak panjang, mis. `openssl rand -hex 32`)
   - `APP_USER`, `APP_PASSWORD` (**gunakan kata sandi kuat**; aplikasi ini menghabiskan token Anda)
   - opsional: `MONTHLY_BUDGET_USD`, `USD_IDR`
5. Deploy. Tabel database dibuat otomatis saat pertama dipakai.

## Catatan penting
- **Batas upload ±4,5 MB per permintaan** (batas fungsi serverless Vercel). File lebih besar perlu Vercel Blob (belum dibuat).
- **Durasi fungsi**: rute chat/PPT memakai `maxDuration = 300` detik. Bila deploy menolak di paket Hobby,
  turunkan ke `60` di `app/api/chat/route.ts` dan `app/api/gen/route.ts`.
- Pembuatan PPT/Word/PDF memakai library di server (tanpa sandbox). PDF memakai font standar (Latin); karakter non-Latin/emoji tidak tampil.
- Estimasi biaya di dashboard memakai tabel harga di `lib/pricing.ts` — sesuaikan bila harga berubah. Tagihan resmi di Claude Console.
- Isi file yang diunggah diperlakukan sebagai data, bukan perintah (ada instruksi di system prompt), tetapi tetap jangan unggah file dari sumber tak tepercaya.
- ID model diatur lewat env (`CHAT_MODEL_FAST/BALANCED/BEST`, `PPT_MODEL`); default: `claude-haiku-5-5`, `claude-sonnet-5-5`, `claude-opus-5-5`.

## Jalankan dengan Docker
```bash
cp .env.example .env      # isi ANTHROPIC_API_KEY, AUTH_SECRET, APP_USER, APP_PASSWORD (baris DATABASE_URL biarkan/hapus)
docker compose up --build
```
Buka http://localhost:3100 (ubah lewat APP_PORT di .env). Data tersimpan di volume Docker `appdata`. Hentikan dengan `Ctrl+C` atau `docker compose down`.
