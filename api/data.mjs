/** Pintu data halaman. POST { fungsi, argumen } menjalankan satu layanan di server/layanan.mjs. */
import { LAYANAN, Pesan } from '../server/layanan.mjs';
import { BelumSiap } from '../server/db.mjs';
import { alamatIp, balas, dariSitusLain } from '../server/web.mjs';

export default {
  async fetch(request) {
    if (request.method !== 'POST') return balas({ ok: false, message: 'Metode tidak didukung.' }, 405);
    if (dariSitusLain(request)) return balas({ ok: false, message: 'Permintaan harus dari situs ini.' }, 403);
    let kiriman;
    try { kiriman = await request.json(); } catch (e) { return balas({ ok: false, message: 'Permintaan tidak bisa dibaca.' }, 400); }
    const nama = String((kiriman && kiriman.fungsi) || '');
    if (!Object.hasOwn(LAYANAN, nama)) return balas({ ok: false, message: 'Permintaan tidak dikenal.' }, 404);
    try {
      const argumen = (Array.isArray(kiriman.argumen) ? kiriman.argumen : []).map((a) => (a === null ? undefined : a));
      return balas(await LAYANAN[nama](argumen, alamatIp(request)));
    } catch (e) {
      if (e instanceof Pesan || e instanceof BelumSiap) return balas({ ok: false, message: e.message });
      console.error(nama, e);
      return balas({ ok: false, message: 'Server sedang bermasalah. Coba lagi sebentar.' });
    }
  }
};
