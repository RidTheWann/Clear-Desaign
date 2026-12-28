/** Menampilkan satu gambar unggahan. Kuncinya kode acak yang hanya diberikan ke pemilik pesanan dan desainer. */
import { bacaGambar } from '../server/layanan.mjs';

export default {
  async fetch(request) {
    try {
      const gambar = await bacaGambar(new URL(request.url).searchParams.get('id'));
      if (!gambar) return new Response('Gambar tidak ditemukan.', { status: 404, headers: { 'Cache-Control': 'no-store' } });
      return new Response(gambar.isi, { headers: { 'Content-Type': gambar.jenis, 'Cache-Control': 'private, max-age=31536000, immutable', 'X-Robots-Tag': 'noindex' } });
    } catch (e) {
      console.error('gambar', e);
      return new Response('Gambar gagal dimuat.', { status: 500, headers: { 'Cache-Control': 'no-store' } });
    }
  }
};
