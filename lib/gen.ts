// Hanya data contoh untuk mode uji (MOCK_AI=1).
/* ---- Mode uji tanpa memanggil Claude (MOCK_AI=1) ---- */
export async function mockArtifact(kind: 'ppt' | 'doc', onProgress?: (n: number) => void): Promise<any> {
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  if (kind === 'ppt') {
    const slides = [
      { layout: 'title', title: 'Strategi Keandalan Layanan 2027', subtitle: 'Tim SRE — Contoh hasil uji', notes: 'Pembukaan.' },
      { layout: 'bullets', title: 'Ketersediaan 99,9% dicapai lewat tiga pilar', bullets: ['Observabilitas end-to-end dengan alert yang bisa ditindaklanjuti', 'Deploy bertahap dengan rollback otomatis', 'Latihan insiden rutin dan postmortem tanpa menyalahkan', 'Tinjauan kapasitas setiap kuartal'], notes: 'Jelaskan tiap pilar.' },
      { layout: 'two_column', title: 'Sebelum vs sesudah otomatisasi', left_title: 'Sebelum', left: ['Deploy manual', 'Alert berisik', 'MTTR tinggi'], right_title: 'Sesudah', right: ['Pipeline otomatis', 'Alert terkurasi', 'MTTR turun'], notes: 'Bandingkan.' },
      { layout: 'stats', title: 'Angka kunci (contoh)', stats: [{ value: '99,9%', label: 'Target ketersediaan' }, { value: '5', label: 'Layanan produksi' }, { value: '[isi]', label: 'MTTR bulan ini' }], notes: 'Angka contoh.' },
      { layout: 'quote', title: 'Prinsip', quote: 'Keandalan adalah fitur pertama dari setiap produk.', quote_author: 'Prinsip SRE', notes: 'Kutipan.' },
      { layout: 'section', title: 'Rencana Eksekusi', subtitle: 'Tiga kuartal ke depan' },
      { layout: 'closing', title: 'Terima kasih', subtitle: 'Pertanyaan dan diskusi', notes: 'Penutup.' },
    ];
    for (let i = 1; i <= slides.length; i++) {
      await sleep(150);
      onProgress?.(i);
    }
    return { title: 'Strategi Keandalan Layanan 2027', theme: 'corporate', slides };
  }
  const blocks = [
    { type: 'heading', level: 1, text: 'Ringkasan Eksekutif' },
    { type: 'paragraph', text: 'Dokumen ini adalah **contoh uji** untuk memastikan pembuatan Word dan PDF berjalan baik, termasuk karakter Indonesia seperti é, – dan “kutip”.' },
    { type: 'callout', text: 'Catatan penting: angka dalam dokumen ini hanya contoh.' },
    { type: 'heading', level: 2, text: 'Temuan Utama' },
    { type: 'bullets', items: ['Ketersediaan layanan stabil', 'Biaya infrastruktur terkendali', '**Risiko**: ketergantungan pada satu vendor'] },
    { type: 'numbered', items: ['Audit konfigurasi', 'Perbaiki alert', 'Latihan insiden'] },
    { type: 'table', headers: ['Layanan', 'Target', 'Aktual'], rows: [['Pembayaran', '99,9%', '99,95%'], ['Notifikasi', '99,5%', '99,7%'], ['Pelaporan', '99,0%', '[isi]']] },
    { type: 'paragraph', text: 'Paragraf penutup yang cukup panjang untuk menguji pembungkusan baris pada PDF dan Word. '.repeat(6) },
  ];
  for (let i = 1; i <= blocks.length; i++) {
    await sleep(120);
    onProgress?.(i);
  }
  return { title: 'Laporan Contoh Keandalan', subtitle: 'Uji pembuatan dokumen', theme: 'corporate', blocks };
}
