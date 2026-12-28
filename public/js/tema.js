/* Memasang tema pilihan pengunjung sebelum halaman digambar, supaya tidak berkedip. */
try {
  var tema = localStorage.getItem('cleardesign_tema_v1');
  if (tema) document.documentElement.dataset.theme = tema;
} catch (e) { /* penyimpanan peramban ditutup */ }
