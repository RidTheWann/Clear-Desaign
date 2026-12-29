/** Aturan pesanan ClearDesign: pelanggan, desainer, gambar, dan pengaman. */
import { randomInt, randomUUID, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { q, BelumSiap, PAKET_AWAL } from './db.mjs';

const STATUS = ['Menunggu Penawaran', 'Menunggu Pembayaran', 'Menunggu Pemeriksaan', 'Sedang Dikerjakan', 'Menunggu Tinjauan', 'Koreksi Brief Diajukan', 'Revisi Diajukan', 'Selesai'];
const gagal = (message, lain) => ({ ok: false, message, ...lain });
export const teks = (v, batas) => String(v === null || v === undefined ? '' : v).replace(/\u0000/g, '').trim().slice(0, batas);
const angka = (v, cadangan) => { const n = parseInt(String(v === null || v === undefined ? '' : v).replace(/[^\d-]/g, ''), 10); return Number.isFinite(n) && Math.abs(n) <= 2000000000 ? n : cadangan; };
const tautan = (v) => { const t = teks(v, 500); return /^https?:\/\//i.test(t) ? t : ''; };
const rupiah = (n) => 'Rp ' + (Number(n) || 0).toLocaleString('id-ID');
const kodeRapi = (v) => teks(v, 30).toUpperCase();
const urlGambar = (id) => (id ? '/api/gambar?id=' + id : '');
const WAKTU = (k) => `to_char(${k} at time zone 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI:SS')`;

/* ---------- Pengaman ---------- */

async function lewatBatas(kunci, maks) {
  const [b] = await q('select jumlah from batas where kunci = $1 and sampai > now()', [kunci]);
  return Boolean(b && b.jumlah >= maks);
}
async function catatGagal(kunci) {
  await q(`insert into batas (kunci, jumlah, sampai) values ($1, 1, now() + interval '10 minutes')
    on conflict (kunci) do update set jumlah = case when batas.sampai > now() then batas.jumlah + 1 else 1 end,
    sampai = case when batas.sampai > now() then batas.sampai else excluded.sampai end`, [kunci]);
}

const sidik = (pin, garam) => scryptSync(pin, garam, 32).toString('hex');
function sama(a, b) { const x = Buffer.from(a); const y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); }

/** Mengembalikan null kalau PIN benar, atau jawaban galat. */
async function tolakPin(pin, ip) {
  const kunci = 'pin:' + ip;
  if (await lewatBatas(kunci, 8) || await lewatBatas('pin:semua', 200)) return gagal('Terlalu banyak PIN salah. Tunggu 10 menit, lalu coba lagi.');
  const isi = teks(pin, 40);
  const [r] = await q("select nilai from pengaturan where kunci = 'PIN'");
  let cocok = false;
  if (r) {
    const [garam, hasil] = r.nilai.split(':');
    cocok = sama(sidik(isi, garam), hasil);
  } else {
    const awal = teks(process.env.PIN_DESAINER, 40);
    if (awal.length < 4) return gagal('PIN desainer belum diatur. Tambahkan PIN_DESAINER di Environment Variables Vercel, lalu deploy ulang.');
    cocok = sama(isi, awal);
  }
  if (cocok) return null;
  await Promise.all([catatGagal(kunci), catatGagal('pin:semua')]);
  return gagal('PIN Desainer tidak cocok. Periksa kembali PIN Anda.', { unauthorized: true });
}

/* ---------- Gambar ---------- */

async function simpanGambar(dataUrl) {
  const m = String(dataUrl || '').trim().match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/i);
  if (!m) throw new Pesan('Format gambar tidak valid. Gunakan JPG, PNG, atau WEBP.');
  const isi = Buffer.from(m[2], 'base64');
  if (isi.length > 4 * 1024 * 1024) throw new Pesan('Ukuran gambar terlalu besar. Maksimal 4 MB.');
  const png = isi.subarray(0, 4).toString('hex') === '89504e47';
  const jpg = isi.subarray(0, 3).toString('hex') === 'ffd8ff';
  const webp = isi.subarray(0, 4).toString() === 'RIFF' && isi.subarray(8, 12).toString() === 'WEBP';
  if (!png && !jpg && !webp) throw new Pesan('Isi file bukan gambar. Gunakan JPG, PNG, atau WEBP.');
  const id = randomUUID();
  await q("insert into gambar (id, jenis, isi) values ($1, $2, decode($3, 'base64'))", [id, png ? 'image/png' : jpg ? 'image/jpeg' : 'image/webp', isi.toString('base64')]);
  return id;
}
export async function bacaGambar(id) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(id))) return null;
  const [g] = await q("select jenis, encode(isi, 'base64') as isi from gambar where id = $1", [id]);
  return g ? { jenis: g.jenis, isi: Buffer.from(g.isi, 'base64') } : null;
}

/** Pesan yang aman ditampilkan ke pengunjung. */
export class Pesan extends Error {}

/* ---------- Bentuk data ---------- */

const KOLOM = `kode, ${WAKTU('dibuat')} as dibuat, ${WAKTU('diubah')} as diubah, nama, wa, kode_paket, jenis, nama_paket, harga, revisi_maks, revisi_pakai, deskripsi, tipe, detail, status, catatan, gambar_referensi, gambar_bukti, gambar_pratinjau, tautan_video`;

function pesananLengkap(r) {
  return {
    kodePesanan: r.kode, tanggalPesan: r.dibuat, namaPelanggan: r.nama, noWhatsApp: r.wa, kodePaket: r.kode_paket, jenisDesain: r.jenis, namaPaket: r.nama_paket,
    totalHarga: r.harga, jatahRevisiMaks: r.revisi_maks, revisiTerpakai: r.revisi_pakai, sisaRevisi: Math.max(0, r.revisi_maks - r.revisi_pakai),
    deskripsiKebutuhan: r.deskripsi, idBuktiBayar: r.gambar_bukti ? 'ada' : '', idPratinjau: r.gambar_pratinjau ? 'ada' : '', idReferensi: r.gambar_referensi ? 'ada' : '',
    statusPesanan: r.status, catatanDesainer: r.catatan, terakhirDiperbarui: r.diubah, tipePesanan: r.tipe, detailTambahan: r.detail, tautanPratinjauVideo: r.tautan_video
  };
}
/* Nomor WhatsApp tidak dikirim ke halaman publik karena empat angka terakhirnya dipakai untuk memverifikasi pemesan. */
function pesananPublik(r) { const { noWhatsApp, ...sisa } = pesananLengkap(r); return sisa; }

function paketRapi(r) {
  const fasilitas = r.fasilitas.split(';').map((x) => x.trim()).filter(Boolean);
  return { kodePaket: r.kode, jenisDesain: r.jenis, namaPaket: r.nama, harga: r.harga, estimasiHari: r.hari, jatahRevisi: 0, fasilitasText: fasilitas.join(';'), fasilitas, statusAktif: r.status };
}
async function pengaturan() {
  const baris = await q("select kunci, nilai from pengaturan where kunci <> 'PIN'");
  const s = Object.fromEntries(baris.map((b) => [b.kunci, b.nilai]));
  return { bank: s.BANK || '', noRekening: s.NO_REKENING || '', namaRekening: s.NAMA_REKENING || '', waDesainer: s.WA_DESAINER || '' };
}
async function ambilPesanan(kode) {
  const [r] = await q(`select ${KOLOM} from pesanan where kode = $1`, [kodeRapi(kode)]);
  return r || null;
}
async function riwayatDari(kode) {
  const baris = await q(`select id, versi, pengirim, komentar, gambar, ${WAKTU('waktu')} as waktu from riwayat where kode_pesanan = $1 order by id`, [kode]);
  /* Catatan lama masih memakai istilah sebelumnya. */
  const istilah = (t) => t.replace(/^\[Minta penyesuaian penawaran /, '[Minta penyesuaian harga ');
  return baris.map((h) => ({ kodeRevisi: 'REV-' + h.id, kodePesanan: kode, versiKe: h.versi, pengirim: h.pengirim, komentar: istilah(h.komentar), adaLampiran: Boolean(h.gambar), waktu: h.waktu }));
}
/* Mengubah pesanan dan mencatat riwayat dalam satu perintah. Kalau statusnya sudah berubah oleh orang lain, tidak ada yang ditulis. */
async function ubahDanCatat(r, set, nilai, catatan) {
  const n = nilai.length;
  const hasil = await q(`with u as (update pesanan set ${set}, diubah = now() where kode = $${n + 1} and status = $${n + 2} and revisi_pakai = $${n + 3} returning kode)
    insert into riwayat (kode_pesanan, versi, pengirim, komentar) select kode, $${n + 4}::int, $${n + 5}::text, $${n + 6}::text from u returning id`,
  nilai.concat([r.kode, r.status, r.revisi_pakai, catatan.versi, catatan.pengirim, catatan.komentar]));
  if (!hasil.length) throw new Pesan('Pesanan ini baru saja berubah. Muat ulang, lalu coba lagi.');
}
async function hasilUbah(kode, message) {
  const r = await ambilPesanan(kode);
  return { ok: true, message, order: pesananPublik(r), history: await riwayatDari(r.kode) };
}

/* ---------- Pelanggan ---------- */

export async function dataPublik() {
  try {
    const [paket, bayar] = await Promise.all([q("select * from paket where status = 'Aktif' order by id"), pengaturan()]);
    return { ok: true, catalog: paket.map(paketRapi), paymentInfo: bayar };
  } catch (e) {
    if (!(e instanceof BelumSiap)) throw e;
    /* Sebelum database disambungkan, pengunjung tetap bisa melihat katalog awal. */
    const awal = PAKET_AWAL.map(([kode, jenis, nama, harga, hari, fasilitas]) => ({ kode, jenis, nama, harga, hari, fasilitas, status: 'Aktif' }));
    return { ok: true, catalog: awal.map(paketRapi), paymentInfo: { bank: '', noRekening: '', namaRekening: '', waDesainer: '' } };
  }
}
const getInitialPublicData = () => dataPublik();

async function createOrder([d = {}], ip) {
  const khusus = teks(d.tipePesanan, 40) === 'Request Khusus';
  const nama = teks(d.namaPelanggan, 100);
  const wa = teks(d.noWhatsApp, 30);
  const deskripsi = teks(d.deskripsiKebutuhan, 2000);
  if (nama.length < 2) return gagal('Nama pelanggan wajib diisi minimal 2 huruf.');
  if (wa.replace(/\D/g, '').length < 9) return gagal('Nomor WhatsApp wajib diisi dengan benar (minimal 9 digit).');
  if (deskripsi.length < 10) return gagal('Deskripsi kebutuhan wajib diisi minimal 10 karakter agar desainer paham konsep Anda.');
  const isi = { kode: 'CUSTOM', jenis: teks(d.jenisKhusus, 80), nama: 'Request Khusus Sesuai Kebutuhan', harga: 0, revisi: 2, status: 'Menunggu Penawaran' };
  if (khusus) {
    if (!isi.jenis) return gagal('Tuliskan atau pilih kategori kebutuhan khusus Anda (misal: Video Reels + Poster).');
  } else {
    if (d.agreeFinalBrief !== true) return gagal('Silakan centang kotak persetujuan brief final sebelum membuat pesanan Katalog.');
    const [p] = await q("select * from paket where kode = $1 and status = 'Aktif'", [teks(d.kodePaket, 30)]);
    if (!p) return gagal('Paket layanan yang dipilih tidak ditemukan atau sedang nonaktif.');
    Object.assign(isi, { kode: p.kode, jenis: p.jenis, nama: p.nama, harga: p.harga, revisi: 0, status: 'Menunggu Pembayaran' });
  }
  if (await lewatBatas('pesan:' + ip, 15)) return gagal('Terlalu banyak pesanan dalam waktu singkat. Coba lagi 10 menit lagi.');
  await catatGagal('pesan:' + ip);
  const detail = [['Ukuran/Durasi', teks(d.ukuranDurasi, 120)], ['Tenggat', teks(d.tenggatWaktu, 60)], ['Anggaran Pelanggan', teks(d.estimasiAnggaran, 60)], ['Usulan Kuota Revisi', teks(d.usulanRevisi, 80)], ['Tautan Referensi', tautan(d.tautanReferensi)]]
    .filter((x) => x[1]).map((x) => x.join(': ')).join(' | ');
  const referensi = d.referensiDataUrl ? await simpanGambar(d.referensiDataUrl) : null;
  /* Enam angka acak, supaya kode pesanan orang lain tidak bisa ditebak dengan mengurutkan angka. */
  const bulan = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 7).replace('-', '');
  for (let coba = 0; coba < 6; coba++) {
    const kode = 'CD-' + bulan + '-' + randomInt(100000, 1000000);
    const baru = await q(`insert into pesanan (kode, nama, wa, kode_paket, jenis, nama_paket, harga, revisi_maks, deskripsi, tipe, detail, status, gambar_referensi)
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) on conflict (kode) do nothing returning ${KOLOM}`,
    [kode, nama, wa, isi.kode, isi.jenis, isi.nama, isi.harga, isi.revisi, deskripsi, khusus ? 'Request Khusus' : 'Paket Standar', detail, isi.status, referensi]);
    if (baru.length) {
      return { ok: true, message: khusus ? 'Request khusus berhasil dikirim dengan kode ' + kode + '. Desainer akan meninjau kebutuhan Anda dan mengonfirmasi harganya.' : 'Pesanan berhasil dibuat dengan kode ' + kode, order: pesananPublik(baru[0]), paymentInfo: await pengaturan() };
    }
  }
  return gagal('Kode pesanan gagal dibuat. Coba kirim sekali lagi.');
}

async function uploadPaymentProof([d = {}]) {
  if (!d.buktiDataUrl) return gagal('Silakan pilih foto bukti transfer terlebih dahulu.');
  const r = await ambilPesanan(d.kodePesanan);
  if (!r) return gagal('Pesanan dengan kode ' + kodeRapi(d.kodePesanan) + ' tidak ditemukan.');
  if (r.status === 'Menunggu Penawaran') return gagal('Harga Request Khusus ini belum dikonfirmasi desainer. Tunggu dulu sebelum membayar.');
  if (r.status === 'Selesai') return gagal('Pesanan ini sudah selesai.');
  if (r.status !== 'Menunggu Pembayaran' && r.status !== 'Menunggu Pemeriksaan') return gagal('Pembayaran pesanan ini sudah diverifikasi.');
  const id = await simpanGambar(d.buktiDataUrl);
  const [baru] = await q(`update pesanan set gambar_bukti = $1, status = 'Menunggu Pemeriksaan', diubah = now() where kode = $2 and status = $3 returning ${KOLOM}`, [id, r.kode, r.status]);
  if (!baru) return gagal('Pesanan ini baru saja berubah. Muat ulang, lalu coba lagi.');
  return { ok: true, message: 'Bukti pembayaran berhasil dikirim. Desainer akan segera memverifikasi pesanan Anda.', order: pesananPublik(baru) };
}

async function trackOrder([kodeMentah], ip) {
  const kode = kodeRapi(kodeMentah);
  if (!kode) return gagal('Masukkan Kode Pesanan Anda terlebih dahulu.');
  if (await lewatBatas('lacak:' + ip, 20)) return gagal('Terlalu banyak kode yang salah. Tunggu 10 menit, lalu coba lagi.');
  const r = await ambilPesanan(kode);
  if (!r) {
    await catatGagal('lacak:' + ip);
    return gagal('Kode Pesanan "' + kode + '" tidak ditemukan. Periksa kembali penulisan kode Anda.');
  }
  const [history, bayar] = await Promise.all([riwayatDari(r.kode), pengaturan()]);
  return { ok: true, order: pesananPublik(r), previewImage: urlGambar(r.gambar_pratinjau), referenceImage: urlGambar(r.gambar_referensi), history, paymentInfo: bayar };
}

async function submitRevision([d = {}]) {
  const komentar = teks(d.komentar, 1500);
  const alasan = teks(d.claimReason, 100);
  const r = await ambilPesanan(d.kodePesanan);
  if (!r) return gagal('Pesanan tidak ditemukan.');
  if (['Menunggu Penawaran', 'Menunggu Pembayaran', 'Menunggu Pemeriksaan'].includes(r.status)) return gagal('Tindakan belum dapat diajukan sebelum pembayaran diverifikasi dan pratinjau dikirim.');
  if (r.status === 'Selesai') return gagal('Pesanan ini sudah disetujui selesai sehingga tidak dapat diubah lagi.');
  if (!r.gambar_pratinjau && !r.tautan_video) return gagal('Belum ada pratinjau desain atau video dari desainer.');
  if (r.tipe === 'Paket Standar' || r.revisi_maks <= 0) {
    if (!d.isWarrantyClaim) return gagal('Paket Katalog dikerjakan 1x jadi sesuai brief (tanpa revisi konsep). Gunakan formulir Klaim Garansi jika ada salah ketik atau ketidaksesuaian brief.');
    if (!alasan) return gagal('Pilih alasan klaim garansi koreksi brief terlebih dahulu.');
    if (komentar.length < 10) return gagal('Jelaskan detail salah ketik / bagian yang tidak sesuai brief minimal 10 karakter.');
    if (r.revisi_pakai >= 1) return gagal('Hak 1x Klaim Garansi Koreksi Brief untuk pesanan ini sudah pernah digunakan.');
    await ubahDanCatat(r, "revisi_pakai = 1, status = 'Koreksi Brief Diajukan'", [], { versi: 1, pengirim: 'Klaim Garansi Pelanggan', komentar: '[' + alasan + '] ' + komentar });
    return hasilUbah(r.kode, 'Klaim Garansi Koreksi Brief berhasil dikirim ke desainer untuk diperiksa terhadap brief awal.');
  }
  if (komentar.length < 5) return gagal('Tuliskan catatan revisi minimal 5 karakter agar desainer mengetahui bagian yang perlu diperbaiki.');
  if (r.revisi_pakai >= r.revisi_maks) return gagal('Jatah revisi untuk pesanan ini sudah habis (' + r.revisi_maks + 'x).');
  const ke = r.revisi_pakai + 1;
  await ubahDanCatat(r, "revisi_pakai = $1, status = 'Revisi Diajukan'", [ke], { versi: ke, pengirim: 'Pelanggan', komentar });
  return hasilUbah(r.kode, 'Permintaan revisi ke-' + ke + ' berhasil dikirim ke desainer.');
}

async function approveDesign([kode]) {
  const r = await ambilPesanan(kode);
  if (!r) return gagal('Pesanan tidak ditemukan.');
  if (!r.gambar_pratinjau && !r.tautan_video) return gagal('Belum ada pratinjau desain atau video yang dapat disetujui.');
  if (r.status === 'Selesai') return gagal('Pesanan ini sudah berstatus Selesai.');
  await ubahDanCatat(r, "status = 'Selesai'", [], { versi: r.revisi_pakai, pengirim: 'Pelanggan', komentar: 'Pelanggan menyetujui hasil akhir (Pesanan Selesai).' });
  return hasilUbah(r.kode, 'Terima kasih! Pesanan telah disetujui dan berstatus Selesai.');
}

async function getRevisionImage([kode, kodeRevisi]) {
  const id = angka(teks(kodeRevisi, 30).replace(/^REV-/i, ''), 0);
  const [h] = await q('select gambar from riwayat where kode_pesanan = $1 and id = $2', [kodeRapi(kode), id]);
  return h && h.gambar ? { ok: true, kodeRevisi: 'REV-' + id, image: urlGambar(h.gambar) } : gagal('Versi ini tidak memiliki gambar pratinjau.');
}

async function requestQuoteChange([d = {}], ip) {
  const komentar = teks(d.komentar, 1000);
  const waAkhir = teks(d.waAkhir, 10).replace(/\D/g, '');
  if (komentar.length < 10) return gagal('Jelaskan penyesuaian yang Anda minta, minimal 10 karakter.');
  if (await lewatBatas('wa:' + ip, 10)) return gagal('Terlalu banyak percobaan. Tunggu 10 menit, lalu coba lagi.');
  const r = await ambilPesanan(d.kodePesanan);
  if (!r) return gagal('Pesanan tidak ditemukan.');
  if (r.tipe !== 'Request Khusus') return gagal('Harga paket katalog sudah tetap. Penyesuaian hanya untuk Request Khusus.');
  if (r.status !== 'Menunggu Pembayaran' || r.gambar_bukti) return gagal('Harga hanya bisa ditinjau ulang sebelum Anda mengirim bukti pembayaran.');
  if (waAkhir.length !== 4 || r.wa.replace(/\D/g, '').slice(-4) !== waAkhir) {
    await catatGagal('wa:' + ip);
    return gagal('Empat angka terakhir WhatsApp tidak cocok dengan nomor pemesan.', { needsVerification: true });
  }
  await ubahDanCatat(r, "status = 'Menunggu Penawaran'", [], { versi: r.revisi_pakai, pengirim: 'Pelanggan', komentar: '[Minta penyesuaian harga ' + rupiah(r.harga) + '] ' + komentar });
  return hasilUbah(r.kode, 'Permintaan penyesuaian terkirim. Desainer akan meninjau harganya lagi.');
}

/* ---------- Desainer (dilindungi PIN) ---------- */

const verifyDesignerPin = async ([pin], ip) => (await tolakPin(pin, ip)) || { ok: true, message: 'Berhasil masuk ke Halaman Desainer.' };

async function getOrdersForDesigner([d = {}], ip) {
  const tolak = await tolakPin(d.pin, ip);
  if (tolak) return tolak;
  const batas = Math.max(1, Math.min(50, angka(d.limit, 10)));
  const mulai = Math.max(0, angka(d.offset, 0));
  const kata = teks(d.keyword, 100).toLowerCase();
  const status = teks(d.status, 50);
  const daftar = status === 'Semua Revisi' ? ['Revisi Diajukan', 'Koreksi Brief Diajukan'] : status && status !== 'Semua' ? [status] : STATUS;
  const SARING = "status = any($1::text[]) and ($2 = '' or position($2 in lower(concat_ws(' ', kode, nama, wa, jenis, nama_paket, tipe))) > 0)";
  const [hitung, jumlah, baris] = await Promise.all([
    q('select status, count(*)::int as n from pesanan group by status'),
    q('select count(*)::int as n from pesanan where ' + SARING, [daftar, kata]),
    q(`select ${KOLOM} from pesanan where ${SARING} order by id desc limit $3 offset $4`, [daftar, kata, batas, mulai])
  ]);
  const n = (...s) => hitung.filter((h) => s.includes(h.status)).reduce((a, h) => a + h.n, 0);
  return {
    ok: true, items: baris.map(pesananLengkap), totalFiltered: jumlah[0].n, offset: mulai, limit: batas, hasMore: mulai + baris.length < jumlah[0].n,
    summary: { total: n(...STATUS), menungguPenawaran: n('Menunggu Penawaran'), menungguPembayaran: n('Menunggu Pembayaran'), menungguPemeriksaan: n('Menunggu Pemeriksaan'), sedangDikerjakan: n('Sedang Dikerjakan'), menungguTinjauan: n('Menunggu Tinjauan'), revisiDiajukan: n('Revisi Diajukan', 'Koreksi Brief Diajukan'), selesai: n('Selesai') }
  };
}

async function getDesignerOrderDetail([pin, kode], ip) {
  const tolak = await tolakPin(pin, ip);
  if (tolak) return tolak;
  const r = await ambilPesanan(kode);
  if (!r) return gagal('Pesanan tidak ditemukan.');
  return { ok: true, order: pesananLengkap(r), referenceImage: urlGambar(r.gambar_referensi), paymentProofImage: urlGambar(r.gambar_bukti), previewImage: urlGambar(r.gambar_pratinjau), history: await riwayatDari(r.kode) };
}

async function designerUpdateOrder([d = {}], ip) {
  const tolak = await tolakPin(d.pin, ip);
  if (tolak) return tolak;
  const status = teks(d.statusPesanan, 40);
  if (!STATUS.includes(status)) return gagal('Status pesanan tidak dikenali.');
  const r = await ambilPesanan(d.kodePesanan);
  if (!r) return gagal('Pesanan tidak ditemukan.');
  const catatan = teks(d.catatanDesainer, 1500);
  const video = d.tautanPratinjauVideo === undefined ? r.tautan_video : tautan(d.tautanPratinjauVideo);
  const harga = d.totalHarga === undefined || d.totalHarga === '' ? r.harga : angka(d.totalHarga, -1);
  const maks = d.jatahRevisiMaks === undefined || d.jatahRevisiMaks === '' ? r.revisi_maks : angka(d.jatahRevisiMaks, -1);
  if (harga < 0 || maks < 0) return gagal('Harga dan jatah revisi harus berupa angka yang valid.');
  const gambar = d.previewDataUrl ? await simpanGambar(d.previewDataUrl) : null;
  const adaCatatan = Boolean(gambar || (video && video !== r.tautan_video) || catatan);
  const pesan = catatan || (gambar ? 'Desainer mengunggah pratinjau desain terbaru.' : 'Desainer mengirimkan tautan pratinjau video terbaru.');
  const nilai = [status, catatan || r.catatan, video, harga, maks, gambar || r.gambar_pratinjau, r.kode];
  const UBAH = `update pesanan set status = $1, catatan = $2, tautan_video = $3, harga = $4, revisi_maks = $5, gambar_pratinjau = $6, diubah = now() where kode = $7 returning kode, revisi_pakai`;
  if (adaCatatan) await q(`with u as (${UBAH}) insert into riwayat (kode_pesanan, versi, pengirim, komentar, gambar) select kode, revisi_pakai, 'Desainer', $8::text, $9::uuid from u`, nilai.concat([pesan, gambar]));
  else await q(UBAH, nilai);
  const baru = await ambilPesanan(r.kode);
  return { ok: true, message: 'Pembaruan pesanan ' + r.kode + ' berhasil disimpan.', order: pesananLengkap(baru), previewImage: urlGambar(baru.gambar_pratinjau), history: await riwayatDari(r.kode) };
}

async function getDesignerCatalogAndSettings([pin], ip) {
  const tolak = await tolakPin(pin, ip);
  if (tolak) return tolak;
  const [paket, settings] = await Promise.all([q('select * from paket order by id'), pengaturan()]);
  return { ok: true, catalog: paket.map(paketRapi), settings };
}

async function saveDesignerPackage([d = {}], ip) {
  const tolak = await tolakPin(d.pin, ip);
  if (tolak) return tolak;
  const jenis = teks(d.jenisDesain, 80);
  const nama = teks(d.namaPaket, 80);
  const harga = angka(d.harga, -1);
  if (!jenis || !nama) return gagal('Jenis layanan dan nama paket wajib diisi.');
  if (harga < 0) return gagal('Harga paket harus berupa angka valid.');
  const nilai = [jenis, nama, harga, Math.max(1, angka(d.estimasiHari, 1)), teks(d.fasilitasText, 500), teks(d.statusAktif, 20) === 'Nonaktif' ? 'Nonaktif' : 'Aktif'];
  let kode = teks(d.kodePaket, 30);
  if (kode) {
    const ubah = await q('update paket set jenis = $1, nama = $2, harga = $3, hari = $4, fasilitas = $5, status = $6 where kode = $7 returning kode', nilai.concat([kode]));
    if (!ubah.length) return gagal('Paket ' + kode + ' tidak ditemukan.');
  } else {
    const [baru] = await q(`insert into paket (jenis, nama, harga, hari, fasilitas, status, kode)
      select $1::text, $2::text, $3::int, $4::int, $5::text, $6::text, 'PKT-' || lpad((coalesce(max(substring(kode from '^PKT-(\\d+)$')::int), 0) + 1)::text, 3, '0') from paket on conflict (kode) do nothing returning kode`, nilai);
    if (!baru) return gagal('Paket gagal disimpan. Coba sekali lagi.');
    kode = baru.kode;
  }
  return { ok: true, message: 'Paket ' + nama + ' (' + kode + ') berhasil disimpan.' };
}

async function saveDesignerSettings([d = {}], ip) {
  const tolak = await tolakPin(d.pin, ip);
  if (tolak) return tolak;
  const ubah = { BANK: teks(d.bank, 100), NO_REKENING: teks(d.noRekening, 60), NAMA_REKENING: teks(d.namaRekening, 100), WA_DESAINER: teks(d.waDesainer, 30).replace(/\D/g, '') };
  const pin = teks(d.newPin, 20);
  if (pin) {
    if (pin.length < 4) return gagal('PIN baru minimal 4 karakter.');
    if (pin !== teks(d.confirmNewPin, 20)) return gagal('Konfirmasi PIN baru tidak cocok.');
    const garam = randomBytes(16).toString('hex');
    ubah.PIN = garam + ':' + sidik(pin, garam);
  }
  await q('insert into pengaturan (kunci, nilai) select * from unnest($1::text[], $2::text[]) on conflict (kunci) do update set nilai = excluded.nilai', [Object.keys(ubah), Object.values(ubah)]);
  return { ok: true, pinChanged: Boolean(pin), message: 'Pengaturan ClearDesign berhasil diperbarui.' };
}

export const LAYANAN = {
  getInitialPublicData, createOrder, uploadPaymentProof, trackOrder, submitRevision, approveDesign, getRevisionImage, requestQuoteChange,
  verifyDesignerPin, getOrdersForDesigner, getDesignerOrderDetail, designerUpdateOrder, getDesignerCatalogAndSettings, saveDesignerPackage, saveDesignerSettings
};
