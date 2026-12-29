/**
 * Asisten AI ClearDesign di Vercel, memakai Google Gemini.
 *
 * Environment variable di Vercel:
 *   GOOGLE_API_KEY   wajib, dari aistudio.google.com
 *   GEMINI_MODEL     opsional, bawaannya gemini-3.5-flash-lite karena paling cepat menjawab
 *   AI_PENCARIAN_WEB opsional, isi "aktif" kalau key Anda berbayar dan ingin AI mencari di web
 *
 * GET  /api/ai  memberi tahu halaman apakah AI sudah aktif.
 * POST /api/ai  menjawab { message, taskMode, history, alir }.
 *   alir: true  jawaban dikirim sedikit demi sedikit, satu baris JSON per potongan: {"t":"..."}, lalu {"akhir":{...}}.
 */
import { LAYANAN, dataPublik, teks as teksAman } from '../server/layanan.mjs';
import { alamatIp, balas, dariSitusLain } from '../server/web.mjs';

const ALAMAT_GEMINI = 'https://generativelanguage.googleapis.com/v1beta/models/';
const kunci = () => String(process.env.GOOGLE_API_KEY || process.env.google_api_key || '').trim();
/* Model kedua ikut dipanggil kalau yang pertama belum bersuara dalam JEDA_CADANGAN. Yang lebih dulu menjawab yang dipakai. */
const CEPAT = 'gemini-3.5-flash-lite';
const PINTAR = 'gemini-3.8-flash';
const JEDA_CADANGAN = 3500;
const model = () => String(process.env.GEMINI_MODEL || CEPAT).trim();
const lawan = (nama) => (nama === CEPAT ? PINTAR : CEPAT);
const bolehCari = () => String(process.env.AI_PENCARIAN_WEB || '').trim().toLowerCase() === 'aktif';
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
    return 'Pesanan ' + o.kodePesanan + ': ' + o.tipePesanan + ', layanan ' + o.jenisDesain + ' (' + o.namaPaket + '), status "' + (o.statusPesanan === 'Menunggu Penawaran' ? 'Menunggu Konfirmasi Harga' : o.statusPesanan) + '", harga ' + (o.totalHarga > 0 ? rupiah(o.totalHarga) : 'menunggu konfirmasi desainer') + ', sisa revisi ' + o.sisaRevisi + ' dari ' + o.jatahRevisiMaks + '.';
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
  return `Kamu adalah Asisten AI resmi ClearDesign, layanan desain grafis dan editing video. Jawab selalu dalam Bahasa Indonesia yang jelas, ramah pemula, dan akurat.
Langsung ke isi jawaban, tanpa salam atau perkenalan. Jawab ringkas, paling banyak sekitar 130 kata, dengan poin pendek bila perlu. Draf brief dan permintaan yang jelas-jelas minta penjelasan panjang boleh lebih.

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

/* Memanggil satu model dan menunggu sampai potongan teks pertamanya datang. */
async function mulaiModel(nama, badan, cari, pemutus) {
  const isi = { ...badan, generationConfig: { maxOutputTokens: 2600 } };
  if (cari) isi.tools = [{ google_search: {} }];
  /* Tingkat berpikir hanya dikenal Gemini 3 ke atas, dan "minimal" hanya oleh keluarga Flash-Lite. */
  if (!/^gemini-[12]/.test(nama)) isi.generationConfig.thinkingConfig = { thinkingLevel: /lite/.test(nama) ? 'minimal' : 'low' };
  const r = await fetch(ALAMAT_GEMINI + encodeURIComponent(nama) + ':streamGenerateContent?alt=sse', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': kunci() },
    body: JSON.stringify(isi),
    signal: pemutus.signal
  });
  if (!r.ok) throw Object.assign(new Error('Gemini ' + r.status), { kode: r.status, json: await r.json().catch(() => ({})) });
  const aliran = bacaAliran(r.body);
  const pertama = await aliran.next();
  if (pertama.done || !pertama.value.teks) throw Object.assign(new Error('Gemini kosong'), { kode: 204, json: {} });
  return { nama, cari, aliran, pertama: pertama.value, pemutus };
}

/* Mengubah aliran SSE Gemini menjadi potongan { teks, sumber, alasan }. Alasan berisi sebab berhenti dari Gemini, misalnya STOP. */
async function* bacaAliran(badan) {
  const baca = badan.pipeThrough(new TextDecoderStream()).getReader();
  let sisa = '';
  for (;;) {
    const { done, value } = await baca.read();
    sisa += done ? '\n' : value;
    const baris = sisa.split(/\r?\n/);
    sisa = baris.pop();
    for (const b of baris) {
      if (!b.startsWith('data:')) continue;
      let calon;
      try { calon = (JSON.parse(b.slice(5)).candidates || [])[0] || {}; } catch (e) { continue; }
      const teks = ((calon.content && calon.content.parts) || []).filter((x) => x.text && !x.thought).map((x) => x.text).join('');
      const sumber = ((calon.groundingMetadata && calon.groundingMetadata.groundingChunks) || []).map((g) => g && g.web).filter((w) => w && /^https:\/\//i.test(w.uri || ''));
      const alasan = calon.finishReason || '';
      if (teks || sumber.length || alasan) yield { teks, sumber, alasan };
    }
    if (done) return;
  }
}

/* Memulai model utama. Kalau gagal atau belum bersuara, model cadangan ikut berlomba. */
function tanyaGemini(badan, cari, utama = model()) {
  return new Promise((selesai, gagal) => {
    const jalan = [];
    const galat = [];
    let menang = false;
    let sudahCadangan = false;
    const lari = (nama, pakaiCari) => {
      const pemutus = new AbortController();
      jalan.push(pemutus);
      mulaiModel(nama, badan, pakaiCari, pemutus).then((h) => {
        if (menang) { pemutus.abort(); return; }
        menang = true;
        bersih();
        jalan.forEach((x) => { if (x !== pemutus) x.abort(); });
        selesai(h);
      }, (e) => {
        if (menang) return;
        galat.push(e);
        if (pakaiCari) tanpaCariSampai = Date.now() + 3600000;
        if (kunciDitolak(e)) { menang = true; bersih(); gagal(e); return; }
        if (!sudahCadangan) lariCadangan();
        else if (galat.length === jalan.length) { menang = true; bersih(); gagal(galat[0]); }
      });
    };
    const lariCadangan = () => { if (!menang && !sudahCadangan) { sudahCadangan = true; lari(cari ? utama : lawan(utama), false); } };
    const jeda = setTimeout(lariCadangan, cari ? 9000 : JEDA_CADANGAN);
    const habis = setTimeout(() => { if (!menang) { menang = true; jalan.forEach((x) => x.abort()); gagal(Object.assign(new Error('lama'), { kode: 408, json: {} })); } }, 25000);
    const bersih = () => { clearTimeout(jeda); clearTimeout(habis); };
    lari(utama, cari);
  });
}
const kunciDitolak = (h) => h.kode === 401 || /api key/i.test(String((h.json && h.json.error && h.json.error.message) || ''));

/* Meneruskan potongan sambil menjaga supaya aliran yang berhenti di tengah tidak ditunggu selamanya. */
async function* potongan(h) {
  yield h.pertama;
  if (h.pertama.alasan) return;
  for (;;) {
    let jeda;
    const batas = new Promise((ok) => { jeda = setTimeout(() => ok({ done: true, terputus: true }), 12000); });
    const p = await Promise.race([h.aliran.next(), batas]);
    clearTimeout(jeda);
    if (p.done) { if (p.terputus) h.pemutus.abort(); return; }
    yield p.value;
    if (p.value.alasan) return;
  }
}

/* Jawaban dianggap terpotong kalau Gemini tidak berhenti wajar, atau berhenti di tengah kalimat pendek. */
function terpotong(reply, alasan) {
  if (alasan !== 'STOP' && alasan !== 'MAX_TOKENS') return true;
  const t = reply.trim();
  return t.length < 300 && !/[.!?:;)\]"'*`\u201d\d]$/.test(t);
}

function jelaskan(hasil) {
  if (kunciDitolak(hasil) || hasil.kode === 403) return 'GOOGLE_API_KEY di Vercel ditolak Google. Pengelola perlu memeriksa kuncinya.';
  if (hasil.kode === 404) return 'Model AI "' + model() + '" tidak tersedia untuk kunci ini. Pengelola bisa menggantinya lewat GEMINI_MODEL di Vercel.';
  if (hasil.kode === 408) return 'AI terlalu lama menjawab. Coba lagi sebentar.';
  if (hasil.kode === 204) return 'AI tidak memberi jawaban. Coba tulis pertanyaannya dengan cara lain.';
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
  let hasil;
  try {
    hasil = await tanyaGemini(badan, mode !== 'brief_builder' && statusAi().supportsWebSearch);
  } catch (e) {
    return balas({ ok: false, aiStatus: statusAi(), message: jelaskan(e) });
  }
  const sumber = new Map();
  let reply = '';
  let alasan = '';
  const catat = (p) => { reply += p.teks; if (p.alasan) alasan = p.alasan; p.sumber.forEach((w) => { if (!sumber.has(w.uri)) sumber.set(w.uri, { title: teksAman(w.title || w.uri, 120), url: w.uri }); }); };
  const akhir = () => ({ ok: true, mode: 'gemini', model: hasil.nama, aiStatus: statusAi(), sources: [...sumber.values()].slice(0, 6), webSearchUsed: Boolean(hasil.cari) && sumber.size > 0 });

  /* Mengalirkan jawaban. Kalau terpotong, ditulis ulang oleh model yang sama, lalu oleh model lain. */
  const jalankan = async (saatTeks, saatUlang) => {
    for (let ke = 0; ; ke++) {
      for await (const p of potongan(hasil)) { catat(p); if (p.teks) saatTeks(p.teks); }
      if (ke >= 2 || !terpotong(reply, alasan)) return;
      console.warn('ai terpotong', hasil.nama, alasan || 'tanpa alasan', reply.length);
      const baru = await tanyaGemini(badan, false, ke ? lawan(hasil.nama) : hasil.nama).catch(() => null);
      if (!baru) return;
      hasil = baru;
      reply = '';
      alasan = '';
      saatUlang();
    }
  };

  if (kiriman.alir !== true) {
    await jalankan(() => {}, () => {});
    if (!reply.trim()) return balas({ ok: false, aiStatus: statusAi(), message: 'AI tidak memberi jawaban. Coba tulis pertanyaannya dengan cara lain.' });
    return balas({ ...akhir(), reply: reply.trim() });
  }
  const sandi = new TextEncoder();
  const keluar = new ReadableStream({
    async start(k) {
      const tulis = (isi) => k.enqueue(sandi.encode(JSON.stringify(isi) + '\n'));
      try {
        await jalankan((t) => tulis({ t }), () => tulis({ ulang: true }));
        tulis({ akhir: { ...akhir(), alasan } });
      } catch (e) {
        console.error('ai aliran', e);
        tulis({ akhir: { ...akhir(), terputus: true } });
      }
      k.close();
    },
    cancel() { hasil.pemutus.abort(); }
  });
  return new Response(keluar, { headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store, no-transform', 'X-Accel-Buffering': 'no' } });
}

export default {
  async fetch(request) {
    /* Halaman memanggil ini saat dibuka, sekalian menyiapkan data katalog supaya pertanyaan pertama tidak menunggu. */
    if (request.method === 'GET') { if (kunci()) await dataResmi(); return balas({ ok: true, aiStatus: statusAi() }); }
    if (request.method !== 'POST') return balas({ ok: false, message: 'Metode tidak didukung.' }, 405);
    try {
      return await jawab(request);
    } catch (e) {
      console.error('ai', e);
      return balas({ ok: false, message: 'AI sedang tidak bisa dihubungi. Coba lagi sebentar.' });
    }
  }
};
