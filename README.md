# ClearDesign

Situs pemesanan desain dan editing video: katalog harga, brief, unggah bukti bayar, lacak pesanan, revisi, riset AI, dan panel desainer. Halamannya HTML5, CSS, dan JavaScript tanpa framework. Servernya Vercel Functions, datanya Postgres (Neon), dan AI-nya Google Gemini.

## Memasang di Vercel

1. Impor repo ini di Vercel. Pengaturan build tidak perlu diubah.
2. Buka tab **Storage**, buat database **Neon**, lalu sambungkan ke proyek ini. `DATABASE_URL` terisi sendiri. Tabel dan katalog awal dibuat otomatis saat situs pertama kali dibuka.
3. Isi environment variable di bawah.
4. Deploy ulang.
5. Buka panel **Desainer**, masuk dengan PIN tadi, lalu isi nomor rekening dan WhatsApp di Pengaturan.

## Environment variable

| Nama | Wajib | Isi |
| --- | --- | --- |
| `DATABASE_URL` | Ya | Diisi otomatis oleh Neon |
| `PIN_DESAINER` | Ya | PIN awal panel desainer, minimal 4 karakter. Sebaiknya 8 atau lebih |
| `GOOGLE_API_KEY` | Untuk AI | API key Gemini dari [Google AI Studio](https://aistudio.google.com) |
| `GEMINI_MODEL` | Tidak | Nama model. Bawaannya `gemini-3.5-flash-lite`, yang paling cepat menjawab |
| `AI_PENCARIAN_WEB` | Tidak | Isi `aktif` kalau key Anda berbayar dan ingin AI mencari di web |

Perubahan environment variable baru berlaku setelah deploy ulang. Setelah PIN diganti dari panel, PIN baru itulah yang berlaku dan `PIN_DESAINER` tidak dipakai lagi. Kalau lupa PIN, hapus baris `PIN` di tabel `pengaturan` lewat Neon, lalu `PIN_DESAINER` berlaku kembali.

Jangan pernah menyimpan berkas `.env` di repo ini. Contoh isinya ada di `.env.example`.

## Isi

| Berkas | Fungsi |
| --- | --- |
| `public/` | Halaman: `index.html`, `css/gaya.css`, `js/app.js`, `js/tinta.js`, `js/tema.js` |
| `api/data.mjs` | Pintu data halaman |
| `api/gambar.mjs` | Menampilkan gambar unggahan |
| `api/ai.mjs` | Asisten AI |
| `server/layanan.mjs` | Aturan pesanan, revisi, katalog, dan PIN |
| `server/db.mjs` | Sambungan database dan pembuatan tabel |

## Mencoba di komputer sendiri

```
npm install
npx vercel dev
```
