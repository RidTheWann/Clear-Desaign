# ClearDesign

Situs pemesanan desain dan editing video: katalog harga, brief, unggah bukti bayar, lacak pesanan, revisi, riset AI, dan panel desainer. Dibuat dengan HTML5, CSS, dan JavaScript tanpa framework.

Pesanan disimpan di Google Sheets lewat Google Apps Script. AI berjalan di Vercel dan memakai Google Gemini.

## Isi

| Berkas | Fungsi |
| --- | --- |
| `public/index.html` | Struktur halaman |
| `public/css/gaya.css` | Tampilan, mode terang dan gelap |
| `public/js/app.js` | Semua fitur dan sambungan ke server |
| `public/js/tinta.js` | Animasi tinta di beranda (WebGL2) |
| `public/js/konfigurasi.js` | Alamat server Apps Script |
| `api/ai.mjs` | Fungsi AI di Vercel |
| `vercel.json` | Pengaturan Vercel |

## Memasang

1. **Apps Script dulu.** `code.gs` harus versi yang punya fungsi `doPost`. Setelah menggantinya, buka Deploy, Manage deployments, Edit, New version, lalu Deploy. Akses harus "Anyone".
2. **Vercel.** Impor repo ini, isi environment variable di bawah, lalu Deploy. Tidak perlu perintah build.
3. Kalau alamat `/exec` berubah, perbarui `public/js/konfigurasi.js`.

## Environment variable

| Nama | Wajib | Isi |
| --- | --- | --- |
| `GOOGLE_API_KEY` | Ya | API key Gemini dari [Google AI Studio](https://aistudio.google.com) |
| `GEMINI_MODEL` | Tidak | Nama model. Bawaannya `gemini-3.8-flash` |
| `AI_PENCARIAN_WEB` | Tidak | Isi `mati` supaya AI tidak memakai Google Search |

Perubahan environment variable baru berlaku setelah deploy ulang. Jangan pernah menyimpan berkas `.env` di repo ini. Contoh isinya ada di `.env.example`.

Google Search tidak termasuk tier gratis Gemini 3. Dengan key gratis, AI tetap menjawab, tetapi tanpa mencari di web.

## Mencoba di komputer sendiri

```
npx vercel dev
```

Halaman lokal memakai server yang sama dengan situs asli, jadi pesanan percobaan ikut masuk ke Google Sheet.
