/** Alat kecil yang dipakai semua fungsi di folder api. */
export const balas = (isi, status = 200) => Response.json(isi, { status, headers: { 'Cache-Control': 'no-store' } });
export const alamatIp = (request) => String(request.headers.get('x-forwarded-for') || 'tak-dikenal').split(',')[0].trim().slice(0, 60);
/** Menolak permintaan yang dikirim dari halaman situs lain. */
export const dariSitusLain = (request) => { const asal = request.headers.get('sec-fetch-site'); return Boolean(asal && asal !== 'same-origin'); };
