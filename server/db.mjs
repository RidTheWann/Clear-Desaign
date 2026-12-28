/** Sambungan ke Postgres (Neon) dan pembuatan tabel otomatis saat pertama kali dipakai. */
import { neon } from '@neondatabase/serverless';

/* Vercel mengisi DATABASE_URL saat Neon disambungkan. Awalan nama dari Vercel juga dikenali. */
function alamat() {
  const env = process.env;
  if (env.DATABASE_URL || env.POSTGRES_URL) return env.DATABASE_URL || env.POSTGRES_URL;
  const nama = Object.keys(env).find((k) => /_(DATABASE_URL|POSTGRES_URL)$/.test(k) && /^postgres/.test(env[k] || ''));
  return nama ? env[nama] : '';
}

export class BelumSiap extends Error {}

let klien = null;
let siap = null;

/** Dipakai uji otomatis untuk mengganti Neon dengan Postgres lokal. */
export function pakaiKlien(k) { klien = k; siap = null; }

function ambilKlien() {
  if (!klien) {
    const url = alamat();
    if (!url) throw new BelumSiap('Database belum tersambung. Pengelola perlu membuka Storage di Vercel, membuat database Neon, lalu deploy ulang.');
    klien = neon(url);
  }
  return klien;
}

export const PAKET_AWAL = [
  ['PKT-001', 'Desain Poster', 'Poster Hemat', 75000, 2, 'File JPG & PNG Resolusi Tinggi;Ukuran A4 / A3 siap cetak;1x Jadi Sesuai Brief + 1x Garansi Salah Ketik/Brief;Konsultasi konsep awal'],
  ['PKT-002', 'Desain Poster', 'Poster Acara Lengkap', 150000, 3, 'File JPG, PNG & PDF Siap Cetak;Penyesuaian ukuran Feeds & Story;1x Jadi Sesuai Brief + 1x Garansi Salah Ketik/Brief;Prioritas pengerjaan lebih cepat'],
  ['PKT-003', 'Desain Logo', 'Logo Pemula', 180000, 3, '1 Konsep Logo Utama;File PNG Transparan & JPG;1x Jadi Sesuai Brief + 1x Garansi Salah Ketik/Brief;Panduan warna dasar merek'],
  ['PKT-004', 'Desain Logo', 'Logo Profesional', 350000, 5, '2 Pilihan Konsep Logo Awal;File Master Vektor (SVG/PDF) + PNG;1x Jadi Sesuai Brief + 1x Garansi Salah Ketik/Brief;Mockup pratinjau merek & palet warna'],
  ['PKT-005', 'Konten Media Sosial', 'Paket 3 Desain Feed', 120000, 3, '3 Desain Feed Instagram selaras tema;File PNG siap unggah;1x Jadi Sesuai Brief + 1x Garansi Salah Ketik/Brief;Gratis penyesuaian teks promosi'],
  ['PKT-006', 'Desain & Editing Video', 'Video Reels / TikTok Promosi', 200000, 3, 'Durasi hingga 30 detik (Rasio 9:16);Teks animasi & subtitle rapi;Musik latar bebas hak cipta;1x Jadi Sesuai Brief + 1x Garansi Salah Ketik/Brief'],
  ['PKT-007', 'Desain & Editing Video', 'Video Profil / Iklan Produk', 450000, 5, 'Durasi hingga 60 detik (Full HD 1080p);Motion graphics & transisi halus;Penyesuaian warna profesional;1x Jadi Sesuai Brief + 1x Garansi Salah Ketik/Brief']
];

const SKEMA = [
  /* Kunci ini mencegah dua permintaan pertama membuat tabel bersamaan. */
  'select pg_advisory_xact_lock(481503)',
  `create table if not exists paket (
    id integer generated always as identity, kode text primary key, jenis text not null, nama text not null,
    harga integer not null, hari integer not null, fasilitas text not null default '', status text not null default 'Aktif')`,
  `create table if not exists pengaturan (kunci text primary key, nilai text not null)`,
  `create table if not exists pesanan (
    id integer generated always as identity, kode text primary key, dibuat timestamptz not null default now(), diubah timestamptz not null default now(),
    nama text not null, wa text not null, kode_paket text not null, jenis text not null, nama_paket text not null,
    harga integer not null default 0, revisi_maks integer not null default 0, revisi_pakai integer not null default 0,
    deskripsi text not null, tipe text not null, detail text not null default '', status text not null, catatan text not null default '',
    gambar_referensi uuid, gambar_bukti uuid, gambar_pratinjau uuid, tautan_video text not null default '')`,
  `create table if not exists riwayat (
    id integer generated always as identity primary key, kode_pesanan text not null references pesanan(kode) on delete cascade,
    versi integer not null, pengirim text not null, komentar text not null, gambar uuid, waktu timestamptz not null default now())`,
  'create index if not exists riwayat_pesanan on riwayat (kode_pesanan, id)',
  `create table if not exists gambar (id uuid primary key, jenis text not null, isi bytea not null, dibuat timestamptz not null default now())`,
  `create table if not exists batas (kunci text primary key, jumlah integer not null, sampai timestamptz not null)`
];

async function siapkan() {
  const k = ambilKlien();
  const [ada] = await k.query("select to_regclass('public.batas') is not null and to_regclass('public.paket') is not null as ada");
  if (ada.ada) return;
  await k.transaction(SKEMA.map((t) => k.query(t)).concat(PAKET_AWAL.map((p) => k.query('insert into paket (kode, jenis, nama, harga, hari, fasilitas) values ($1,$2,$3,$4,$5,$6) on conflict do nothing', p))));
}

/** Menjalankan satu perintah SQL. Nilai selalu lewat parameter, tidak pernah disambung ke teks SQL. */
export async function q(teks, nilai = []) {
  if (!siap) siap = siapkan().catch((e) => { siap = null; throw e; });
  await siap;
  return ambilKlien().query(teks, nilai);
}
