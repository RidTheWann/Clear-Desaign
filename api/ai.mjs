/**
 * Asisten AI ClearDesign di Vercel, memakai Google Gemini.
 *
 * Environment variable di Vercel:
 *   GOOGLE_API_KEY   wajib, dari aistudio.google.com
 *   GEMINI_MODEL     opsional, bawaannya gemini-3.8-flash
 *   AI_PENCARIAN_WEB opsional, isi "mati" supaya AI tidak memakai Google Search
 *
 * GET  /api/ai  memberi tahu halaman apakah AI sudah aktif.
 * POST /api/ai  menjawab { message, taskMode, history }.
 */
import { LAYANAN, dataPublik, teks as teksAman } from '../server/layanan.mjs';
import { alamatIp, balas, dariSitusLain } from '../server/web.mjs';

const ALAMAT_GEMINI = 'https://generativelanguage.googleapis.com/v1beta/models/';
const kunci = () => String(process.env.GOOGLE_API_KEY || process.env.google_api_key || '').trim();
/* Dipakai kalau model utama lambat, penuh, atau tidak tersedia. */
const CADANGAN = 'gemini-3.5-flash-lite';
const model = () => String(process.env.GEMINI_MODEL || 'gemini-3.8-flash').trim();
const bolehCari = () => String(process.env.AI_PENCARIAN_WEB || '').trim().toLowerCase() !== 'mati';
const rupiah = (n) => 'Rp ' + (Number(n) || 0).toLocaleString('id-ID');

/* Disimpan di memori selama fungsi masih hangat. */
let data = null;
let tanpaCariSampai = 0;
const pemakaian = new Map();

function statusAi() {
  const cari = bolehCari() && Date.now() >= tanpaCariSampai;
  return { configured: Boolean(kunci()), provider: 'gemini', providerLabel: 'Google Gemini', modelLabel: model(), supportsWebSearch: cari };
}

/* Paling banyak 20 pertanyaan per 10 menit dari satu alamat, supaya kuota tidak dihabiskan satu orang. */
function terlaluSering(request) {
  const alamat = alamatIp(request);
  const kini = Date.now();
  if (pemakaian.size > 5000) pemakaian.clear();
  const catatan = (pemakaian.get(alamat) || []).filter((w) => kini - w < 600000);
  if (catatan.length >= 20) return true;
  catatan.push(kini);
  pemakaian.set(alamat, catatan);
  return false;
}

/* Katalog dan rekening diambil dari database, lalu diingat lima menit. */
async function dataResmi() {
  if (data && Date.now() - data.waktu < 300000) return data;
  try {
    const r = await dataPublik();
    data = { waktu: Date.now(), katalog: r.catalog || [], bayar: r.paymentInfo || {} };
  } catch (e) { /* data lama dipakai kalau ada */ }
  return data || { katalog: null, bayar: {} };
}

async function infoPesanan(pesan, ip) {
  const cocok = pesan.toUpperCase().match(/\bCD-\d{6}-\d{3,}\b/);
  if (!cocok) return '';
  try {
    const r = await LAYANAN.trackOrder([cocok[0]], ip);
    if (!r.ok) return 'Kode pesanan ' + cocok[0] + ' tidak ditemukan.';
    const o = r.order;
    return 'Pesanan ' + o.kodePesanan + ': ' + o.tipePesanan + ', layanan ' + o.jenisDesain + ' (' + o.namaPaket + '), status "' + o.statusPesanan + '", harga ' + (o.totalHarga > 0 ? rupiah(o.totalHarga) : 'menunggu penawaran desainer') + ', sisa revisi ' + o.sisaRevisi + ' dari ' + o.jatahRevisiMaks + '.';
  } catch (e) {
    return 'Data pesanan ' + cocok[0] + ' sedang tidak bisa dibuka. Sarankan pelanggan membuka menu Lacak.';
  }
}

const PERAN = {
  brief_builder: `PERAN SAAT INI (ASISTEN PENYUSUN BRIEF):
Bantu pelanggan menyusun draf brief desain atau video yang siap diserahkan ke desainer. Sertakan rekomendasi paket ClearDesign yang paling cocok.
Di bagian paling akhir jawaban, WAJIB sertakan ringkasan draf siap tempel di dalam penanda tepat berikut:
[DRAF_BRIEF]
Tujuan Desain/Video: ...
Target Audiens: ...
Teks Wajib Ditampilkan: ...
Gaya Visual & Warna Dominan: ...
Ukuran / Durasi & Catatan Khusus: ...
[/DRAF_BRIEF]`,
  konsultasi: `PERAN SAAT INI (KONSULTAN PAKET & CEK PESANAN):
Bantu pelanggan memilih paket dari katalog resmi sesuai kebutuhan dan anggarannya, jelaskan perbedaan jatah revisi, arahkan ke "Request Khusus" jika kebutuhannya kustom atau gabungan, atau bantu cek status kode pesanan jika disebutkan.`,
  browsing: `PERAN SAAT INI (ASISTEN RISET DESAIN):
Bantu orang awam memahami ilmu dan tren desain grafis maupun editing video secara praktis. Beri referensi konkret seperti kode warna HEX, kombinasi font, ukuran standar cetak dan media sosial, serta tata letak, lalu kaitkan dengan cara menerapkannya ke brief pesanan.`
};

function instruksi(mode, resmi, pesanan) {
  const paket = (resmi.katalog || []).map((c) => '- [' + c.kodePaket + '] ' + c.jenisDesain + ' - ' + c.namaPaket + ': ' + rupiah(c.harga) + ', estimasi ' + c.estimasiHari + ' hari kerja, tanpa revisi konsep (1x jadi sesuai brief + 1x garansi salah ketik/brief). Fasilitas: ' + [].concat(c.fasilitas || []).join(', '));
  const daftar = resmi.katalog === null ? '- Katalog sedang tidak bisa dimuat. Jangan sebut harga, arahkan ke menu Katalog.' : (paket.join('\n') || '- Belum ada paket aktif.');
  const b = resmi.bayar;
  return `Kamu adalah Asisten AI resmi ClearDesign, layanan desain grafis dan editing video. Jawab selalu dalam Bahasa Indonesia yang jelas, ramah pemula, dengan poin yang rapi, dan akurat.

${PERAN[mode]}

DATA RESMI CLEARDESIGN:
- Daftar paket aktif (jangan mengarang harga di luar daftar):
${daftar}
${b.noRekening ? '- Pembayaran resmi: ' + b.bank + ' No. ' + b.noRekening + ' a.n. ' + b.namaRekening + '.\n' : ''}- Kebutuhan di luar paket standar diarahkan ke menu Pesan, mode Request Khusus.
${pesanan ? '- Data pesanan yang ditanyakan: ' + pesanan : ''}`;
}

/* Gemini meminta percakapan dimulai oleh pengguna dan bergantian. */
function percakapan(riwayat, pesan) {
  const isi = [];
  const lama = (Array.isArray(riwayat) ? riwayat : []).filter((x) => x && x.text);
  if (lama.length && lama[lama.length - 1].sender === 'user') lama.pop();
  lama.slice(-6).forEach((x) => {
    const role = x.sender === 'user' ? 'user' : 'model';
    const text = teksAman(x.text, 800);
    if (!isi.length && role === 'model') return;
    if (isi.length && isi[isi.length - 1].role === role) isi[isi.length - 1].parts[0].text += '\n' + text;
    else isi.push({ role, parts: [{ text }] });
  });
  if (isi.length && isi[isi.length - 1].role === 'user') isi.pop();
  isi.push({ role: 'user', parts: [{ text: pesan }] });
  return isi;
}

async function panggilGemini(nama, badan, batas) {
  /* Tingkat berpikir hanya dikenal Gemini 3 ke atas. */
  const isi = { ...badan, generationConfig: { maxOutputTokens: 4096 } };
  if (!/^gemini-[12]/.test(nama)) isi.generationConfig.thinkingConfig = { thinkingLevel: 'low' };
  try {
    const r = await fetch(ALAMAT_GEMINI + encodeURIComponent(nama) + ':generateContent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': kunci() },
      body: JSON.stringify(isi),
      signal: AbortSignal.timeout(batas)
    });
    return { kode: r.status, json: await r.json() };
  } catch (e) {
    return { kode: e && e.name === 'TimeoutError' ? 408 : 503, json: {} };
  }
}

/* Mencoba berurutan: dengan pencarian web, tanpa pencarian, lalu model cadangan. Semuanya selesai dalam 50 detik. */
async function tanyaGemini(badan, cari) {
  if (cari) {
    const h = await panggilGemini(model(), { ...badan, tools: [{ google_search: {} }] }, 14000);
    if (h.kode === 200) return { ...h, cari: true };
    if (kunciDitolak(h)) return h;
    /* Google Search tidak termasuk tier gratis Gemini 3, jadi tidak dicoba lagi selama satu jam. */
    tanpaCariSampai = Date.now() + 3600000;
  }
  const h = await panggilGemini(model(), badan, 18000);
  if (h.kode === 200 || kunciDitolak(h) || model() === CADANGAN) return h;
  const c = await panggilGemini(CADANGAN, badan, 16000);
  return c.kode === 200 ? c : h;
}
const kunciDitolak = (h) => h.kode === 401 || /api key/i.test(String((h.json.error && h.json.error.message) || ''));

function jelaskan(hasil) {
  if (kunciDitolak(hasil) || hasil.kode === 403) return 'GOOGLE_API_KEY di Vercel ditolak Google. Pengelola perlu memeriksa kuncinya.';
  if (hasil.kode === 404) return 'Model AI "' + model() + '" tidak tersedia untuk kunci ini. Pengelola bisa menggantinya lewat GEMINI_MODEL di Vercel.';
  if (hasil.kode === 408) return 'AI terlalu lama menjawab. Coba lagi sebentar.';
  if (hasil.kode === 429) return 'Kuota AI sedang habis. Coba lagi beberapa saat lagi.';
  return 'Layanan AI sedang bermasalah (kode ' + hasil.kode + '). Coba lagi sebentar.';
}

async function jawab(request) {
  if (!kunci()) return balas({ ok: false, needsSetup: true, aiStatus: statusAi(), message: 'AI belum aktif. Pengelola perlu mengisi GOOGLE_API_KEY di Vercel.' });
  if (dariSitusLain(request)) return balas({ ok: false, message: 'Permintaan harus dari situs ini.' }, 403);
  let kiriman;
  try { kiriman = await request.json(); } catch (e) { return balas({ ok: false, message: 'Permintaan tidak bisa dibaca.' }, 400); }
  const pesan = teksAman(kiriman && kiriman.message, 1200);
  if (!pesan) return balas({ ok: false, message: 'Tulis pertanyaan Anda dulu.' }, 400);
  if (terlaluSering(request)) return balas({ ok: false, message: 'Terlalu banyak pertanyaan dalam waktu singkat. Coba lagi 10 menit lagi.' }, 429);

  const mode = Object.hasOwn(PERAN, String(kiriman.taskMode)) ? String(kiriman.taskMode) : 'browsing';
  const [resmi, pesanan] = await Promise.all([dataResmi(), infoPesanan(pesan, alamatIp(request))]);
  const badan = { systemInstruction: { parts: [{ text: instruksi(mode, resmi, pesanan) }] }, contents: percakapan(kiriman.history, pesan) };
  const hasil = await tanyaGemini(badan, mode !== 'brief_builder' && statusAi().supportsWebSearch);
  if (hasil.kode !== 200) return balas({ ok: false, aiStatus: statusAi(), message: jelaskan(hasil) });

  const calon = (hasil.json.candidates || [])[0] || {};
  const reply = ((calon.content && calon.content.parts) || []).filter((p) => p.text && !p.thought).map((p) => p.text).join('').trim();
  if (!reply) return balas({ ok: false, aiStatus: statusAi(), message: 'AI tidak memberi jawaban. Coba tulis pertanyaannya dengan cara lain.' });

  const sumber = new Map();
  ((calon.groundingMetadata && calon.groundingMetadata.groundingChunks) || []).forEach((g) => {
    const w = g && g.web;
    if (w && /^https:\/\//i.test(w.uri || '') && !sumber.has(w.uri)) sumber.set(w.uri, { title: teksAman(w.title || w.uri, 120), url: w.uri });
  });
  return balas({ ok: true, mode: 'gemini', aiStatus: statusAi(), reply, sources: [...sumber.values()].slice(0, 6), webSearchUsed: Boolean(hasil.cari) && sumber.size > 0 });
}

export default {
  async fetch(request) {
    if (request.method === 'GET') return balas({ ok: true, aiStatus: statusAi() });
    if (request.method !== 'POST') return balas({ ok: false, message: 'Metode tidak didukung.' }, 405);
    try {
      return await jawab(request);
    } catch (e) {
      console.error('ai', e);
      return balas({ ok: false, message: 'AI sedang tidak bisa dihubungi. Coba lagi sebentar.' });
    }
  }
};
