/* Berjalan sebelum halaman digambar: memasang tema pilihan, lalu memilih mode ringan untuk perangkat terbatas. */
(function () {
  var akar = document.documentElement;
  try {
    var tema = localStorage.getItem('cleardesign_tema_v1');
    if (tema) akar.dataset.theme = tema;
  } catch (e) { /* penyimpanan peramban ditutup */ }
  var n = navigator;
  var inti = n.hardwareConcurrency || 8;
  /* iPhone dan Mac selalu melaporkan inti lebih sedikit dari aslinya, jadi dinilai dari kelancaran gulir saja. */
  var apple = /iPhone|iPad|Macintosh/.test(n.userAgent);
  var lemah = n.deviceMemory ? (n.deviceMemory <= 4 || inti <= 2) : (inti <= 4 && !apple);
  if (n.connection && n.connection.saveData) lemah = true;
  try { if (Date.now() - Number(localStorage.getItem('cleardesign_ringan_v1') || 0) < 604800000) lemah = true; } catch (e) { /* abaikan */ }
  if (lemah) akar.dataset.ringan = 'ya';
})();
