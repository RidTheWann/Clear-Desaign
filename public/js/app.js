(function () {
  'use strict';

  /* Catatan: berkas ini sengaja tidak memakai template literal (backtick),
     karena HtmlService di Apps Script bisa salah memotong isinya. */

  const KUNCI_KODE = 'cleardesign_recent_codes_v1';
  const KUNCI_DRAF = 'cleardesign_draf_v2';
  const KUNCI_WA = 'cleardesign_wa_akhir_v1';
  const KUNCI_TEMA = 'cleardesign_tema_v1';
  const akar = document.documentElement;
  const kurangiGerak = matchMedia('(prefers-reduced-motion: reduce)');

  const state = {
    view: 'beranda',
    format: 'poster',
    kategori: 'Semua',
    kataKunci: '',
    mode: 'Paket Standar',
    tahap: 1,
    jenis: '',
    kodePaket: '',
    pesananBayar: null,
    pesananLacak: null,
    pin: '',
    tab: 'orders',
    offset: 0,
    batas: 10,
    cariPesanan: '',
    statusPesanan: 'Semua',
    modeAi: 'browsing',
    ai: { configured: false },
    riwayatAi: [],
    jawabanAi: [],
    unggahan: {},
    katalog: null,
    galatKatalog: '',
    bayar: null,
    lacak: {},
    pesananDesainer: {},
    katalogDesainer: null,
    pengaturan: null,
    versi: {},
    posisi: {}
  };

  /* ---------- Alat bantu ---------- */

  const el = (id) => document.getElementById(id);
  const semua = (sel, akar) => Array.from((akar || document).querySelectorAll(sel));
  const isi = (id) => el(id).value.trim();

  function esc(teks) {
    return String(teks === null || teks === undefined ? '' : teks)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function rupiah(n) { return 'Rp ' + (parseInt(n, 10) || 0).toLocaleString('id-ID'); }
  function urlAman(u) { return /^https?:/i.test(String(u || '').trim()) ? String(u).trim() : ''; }
  function gambarAman(u) { return /^(https?:|data:image\/)/i.test(String(u || '')) ? String(u) : ''; }
  function ikon(nama) { return '<svg class="ikon" aria-hidden="true"><use href="#i-' + nama + '"/></svg>'; }
  function baris(label, nilai) { return '<div><dt>' + esc(label) + '</dt><dd>' + esc(nilai) + '</dd></div>'; }
  function waktu(teks) {
    const m = String(teks || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2})[:.](\d{2})/);
    if (!m) return String(teks || '');
    const bulan = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'][parseInt(m[2], 10) - 1];
    return parseInt(m[3], 10) + ' ' + bulan + ' ' + m[1] + ', ' + ('0' + m[4]).slice(-2) + '.' + m[5];
  }
  function simpanLokal(kunci, nilai) { try { localStorage.setItem(kunci, nilai); } catch (e) { /* penyimpanan dimatikan */ } }
  function bacaLokal(kunci) { try { return localStorage.getItem(kunci) || ''; } catch (e) { return ''; } }
  function pesanDari(res, cadangan) { return (res && res.message) || cadangan; }

  function roti(teks, jenis) {
    const kotak = el('roti');
    const induk = semua('dialog[open]').pop() || document.body;
    if (kotak.parentNode !== induk) induk.appendChild(kotak);
    Array.from(kotak.children).forEach((lama) => { if (lama.dataset.teks === teks) lama.remove(); });
    const item = document.createElement('div');
    if (jenis) item.className = jenis;
    item.dataset.teks = teks;
    item.innerHTML = '<span></span><button type="button" class="bulat" aria-label="Tutup pemberitahuan">' + ikon('silang') + '</button>';
    item.firstChild.textContent = teks;
    const tutup = () => { item.classList.add('pergi'); setTimeout(() => item.remove(), 170); };
    item.lastChild.addEventListener('click', tutup);
    kotak.appendChild(item);
    while (kotak.children.length > 3) kotak.firstChild.remove();
    /* Galat menetap sampai ditutup atau aksi berikutnya dijalankan. */
    if (jenis !== 'galat-roti') setTimeout(tutup, 4600);
  }
  function hapusGalatRoti() { semua('#roti .galat-roti').forEach((i) => i.remove()); }

  function sibuk(btn, ya, teks) {
    if (!btn) return;
    if (ya) {
      if (btn.dataset.asli === undefined) btn.dataset.asli = btn.innerHTML;
      btn.disabled = true;
      btn.setAttribute('aria-busy', 'true');
      btn.textContent = teks || 'Memproses';
    } else {
      btn.disabled = false;
      btn.removeAttribute('aria-busy');
      if (btn.dataset.asli !== undefined) { btn.innerHTML = btn.dataset.asli; delete btn.dataset.asli; }
    }
  }

  function salin(teks, kabar) {
    const gagal = () => roti('Tidak bisa menyalin otomatis. Tekan lama teksnya untuk menyalin.', 'awas');
    if (!navigator.clipboard) { gagal(); return; }
    navigator.clipboard.writeText(teks).then(() => roti(kabar, 'baik'), gagal);
  }

  function urlWa(nomor, teks) {
    let bersih = String(nomor || '').replace(/\D/g, '');
    if (!bersih) return '';
    if (bersih.charAt(0) === '0') bersih = '62' + bersih.substring(1);
    return 'https://wa.me/' + bersih + '?text=' + encodeURIComponent(teks);
  }

  /* ---------- Sambungan ke Apps Script ----------
     Di dalam Apps Script dipakai google.script.run. Di hosting lain, permintaan dikirim ke alamat CD_SERVER. */

  function adaGas() { return typeof google !== 'undefined' && google.script && google.script.run; }

  function panggil(fungsi, argumen, berhasil, gagal) {
    if (adaGas()) {
      const jalan = google.script.run
        .withSuccessHandler((res) => berhasil(res))
        .withFailureHandler((err) => gagal((err && err.message) || 'Sambungan ke server terganggu. Coba lagi.'));
      jalan[fungsi].apply(jalan, argumen || []);
      return;
    }
    if (window.CD_SERVER) {
      const putus = 'Tidak bisa terhubung ke server. Periksa internet Anda, lalu coba lagi.';
      /* Badan berupa teks biasa supaya peramban tidak mengirim permintaan OPTIONS, yang tidak dilayani Apps Script. */
      const keServer = () => fetch(window.CD_SERVER, { method: 'POST', body: JSON.stringify({ fungsi: fungsi, argumen: argumen || [] }), credentials: 'omit' })
        .then((r) => { if (!r.ok) throw new Error(putus); return r.json(); });
      const keAi = () => fetch('/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(argumen[0]) }).then((r) => r.json());
      const kerja = fungsi === 'askClearDesignBot' ? cekAiHosting().then((ada) => (ada ? keAi() : keServer())) : keServer();
      kerja.then((res) => berhasil(res), () => gagal(putus));
      return;
    }
    const contoh = window.CD_CONTOH;
    if (contoh && contoh[fungsi]) {
      setTimeout(() => berhasil(contoh[fungsi].apply(contoh, JSON.parse(JSON.stringify(argumen || [])))), 420);
      return;
    }
    gagal('Halaman ini belum terhubung ke Google Apps Script.');
  }

  /* Di Vercel, AI memakai GOOGLE_API_KEY lewat /api/ai. Kalau kuncinya belum diisi, AI tetap lewat Apps Script. */
  let janjiAi = null;
  function cekAiHosting() {
    if (adaGas() || !window.CD_SERVER) return Promise.resolve(false);
    if (!janjiAi) {
      janjiAi = fetch('/api/ai').then((r) => (r.ok ? r.json() : null)).then((res) => {
        const s = res && res.aiStatus;
        if (!s || !s.configured) return false;
        state.aiHosting = true;
        state.ai = s;
        return true;
      }).catch(() => false);
    }
    return janjiAi;
  }

  /* Memanggil server sambil mengunci tombol. Hasil gagal selalu tampil sebagai notifikasi. */
  function kirim(btn, teksSibuk, fungsi, data, cadangan, berhasil) {
    hapusGalatRoti();
    sibuk(btn, true, teksSibuk);
    panggil(fungsi, data, (res) => {
      sibuk(btn, false);
      if (!res || !res.ok) {
        if (res && res.unauthorized) { semua('dialog[open]').forEach((d) => d.close()); keluarPanel(); }
        roti(pesanDari(res, cadangan), 'galat-roti');
        return;
      }
      berhasil(res);
    }, (galat) => { sibuk(btn, false); roti(galat, 'galat-roti'); });
  }

  /* ---------- Dialog ---------- */

  function bukaDialog(judul, html) {
    el('dlg-judul').textContent = judul;
    el('dlg-isi').innerHTML = html;
    if (!el('dlg').open) el('dlg').showModal();
    el('dlg').scrollTop = 0;
  }
  function tanya(judul, teks, tombol, lanjut) {
    el('tanya-judul').textContent = judul;
    el('tanya-teks').textContent = teks;
    const ya = el('tanya-ya');
    ya.textContent = tombol;
    ya.onclick = () => { el('tanya').close(); lanjut(); };
    el('tanya').showModal();
  }
  function perbesar(src, judul) {
    if (!src) return;
    el('zum-judul').textContent = judul || 'Gambar';
    el('zum-gambar').src = src;
    el('zum-gambar').alt = judul || 'Gambar';
    el('zum').showModal();
  }
  function tombolGambar(src, judul) {
    const aman = gambarAman(src);
    if (!aman) return '';
    return '<button type="button" data-aksi="perbesar" data-judul="' + esc(judul) + '" aria-label="Perbesar: ' + esc(judul) + '"><img src="' + esc(aman) + '" alt="' + esc(judul) + '"></button>';
  }

  /* ---------- Unggah gambar ---------- */

  function kecilkan(file, selesai) {
    const boleh = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (boleh.indexOf(String(file.type).toLowerCase()) === -1) { selesai('Pilih gambar JPG, PNG, atau WEBP.', ''); return; }
    const pembaca = new FileReader();
    pembaca.onerror = () => selesai('File tidak bisa dibaca dari perangkat.', '');
    pembaca.onload = () => {
      const img = new Image();
      img.onerror = () => selesai('Gambar rusak atau tidak bisa dibuka.', '');
      img.onload = () => {
        const maks = 1280;
        const skala = Math.min(1, maks / Math.max(img.width, img.height));
        const kanvas = document.createElement('canvas');
        kanvas.width = Math.round(img.width * skala);
        kanvas.height = Math.round(img.height * skala);
        kanvas.getContext('2d').drawImage(img, 0, 0, kanvas.width, kanvas.height);
        const jenis = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        let hasil = kanvas.toDataURL(jenis, 0.82);
        if (hasil.length > 1800000 && jenis === 'image/png') hasil = kanvas.toDataURL('image/jpeg', 0.82);
        selesai(null, hasil);
      };
      img.src = pembaca.result;
    };
    pembaca.readAsDataURL(file);
  }

  function pasangUnggah(wadah, saatBerubah) {
    const nama = wadah.dataset.unggah;
    function gambarUlang() {
      const data = state.unggahan[nama];
      if (data) {
        wadah.innerHTML = '<div class="unggah-hasil"><img src="' + esc(data) + '" alt="' + esc(wadah.dataset.alt) + '"><div><strong>Gambar terpilih</strong><br><button type="button" class="tautan" data-hapus>Hapus gambar</button></div></div>';
        wadah.querySelector('[data-hapus]').onclick = () => { state.unggahan[nama] = ''; gambarUlang(); if (saatBerubah) saatBerubah(''); };
        return;
      }
      wadah.innerHTML = '<div class="unggah"><input type="file" accept="image/png,image/jpeg,image/webp" aria-label="' + esc(wadah.dataset.teks) + '"><strong>' + esc(wadah.dataset.teks) + '</strong><span class="redup kecil">JPG, PNG, atau WEBP</span></div>';
      const kotak = wadah.firstChild;
      const input = kotak.querySelector('input');
      ['dragenter', 'dragover'].forEach((ev) => kotak.addEventListener(ev, () => kotak.classList.add('seret')));
      ['dragleave', 'drop'].forEach((ev) => kotak.addEventListener(ev, () => kotak.classList.remove('seret')));
      input.addEventListener('change', () => {
        const file = input.files && input.files[0];
        if (!file) return;
        kecilkan(file, (galat, data) => {
          if (galat) { roti(galat, 'galat-roti'); input.value = ''; return; }
          state.unggahan[nama] = data;
          gambarUlang();
          if (saatBerubah) saatBerubah(data);
        });
      });
    }
    wadah.gambarUlang = gambarUlang;
    gambarUlang();
  }
  function kosongkanUnggah(nama) {
    state.unggahan[nama] = '';
    semua('[data-unggah="' + nama + '"]').forEach((w) => w.gambarUlang && w.gambarUlang());
  }

  /* ---------- Galat isian ---------- */

  function galat(id, teks) {
    const input = el(id);
    let p = el(id + '-galat');
    if (!p) {
      p = document.createElement('p');
      p.className = 'galat';
      p.id = id + '-galat';
      input.insertAdjacentElement('afterend', p);
      input.addEventListener('input', () => bersih(id));
    }
    p.textContent = teks;
    p.hidden = false;
    input.setAttribute('aria-invalid', 'true');
    input.setAttribute('aria-describedby', p.id);
  }
  function bersih(id) {
    const p = el(id + '-galat');
    if (p) p.hidden = true;
    el(id).removeAttribute('aria-invalid');
  }
  /* aturan: [id, lolos?, pesan]. Menandai semua yang salah dan fokus ke yang pertama. */
  function periksa(aturan) {
    let pertama = '';
    aturan.forEach((a) => {
      if (a[1]) { bersih(a[0]); return; }
      galat(a[0], a[2]);
      if (!pertama) pertama = a[0];
    });
    if (pertama) el(pertama).focus();
    return !pertama;
  }

  const wajibWa = [(v) => v.replace(/\D/g, '').length >= 9, 'Isi nomor WhatsApp, minimal 9 angka.'];
  const wajibNama = [(v) => v.length >= 2, 'Isi nama lengkap Anda.'];
  const tautanSah = [(v) => !v || urlAman(v) !== '', 'Tautan harus diawali http atau https.'];
  const ATURAN = {
    'input-deskripsi': [(v) => v.length >= 10, 'Ceritakan kebutuhan Anda, minimal 10 huruf.'],
    'input-tautan': tautanSah, 'input-nama': wajibNama, 'input-wa': wajibWa,
    'rk-jenis': [(v) => v.length >= 3, 'Pilih atau tulis kebutuhan Anda, minimal 3 huruf.'],
    'rk-tujuan': [(v) => v.length >= 5, 'Tulis untuk apa desain ini dibuat, minimal 5 huruf.'],
    'rk-teks': [(v) => v.length >= 5, 'Tulis teks yang wajib tampil, minimal 5 huruf.'],
    'rk-tautan': tautanSah, 'rk-nama': wajibNama, 'rk-wa': wajibWa
  };
  function cek(daftar) { return periksa(daftar.map((id) => [id, ATURAN[id][0](isi(id)), ATURAN[id][1]])); }
  function pasangCekKeluar() {
    Object.keys(ATURAN).forEach((id) => {
      el(id).addEventListener('blur', () => { if (isi(id) && !ATURAN[id][0](isi(id))) galat(id, ATURAN[id][1]); });
    });
  }
  function hitungHuruf() {
    semua('[data-hitung]').forEach((i) => {
      let p = el(i.id + '-hitung');
      if (!p) {
        p = document.createElement('p');
        p.className = 'petunjuk hitung';
        p.id = i.id + '-hitung';
        i.insertAdjacentElement('afterend', p);
      }
      p.textContent = i.value.length.toLocaleString('id-ID') + ' dari ' + i.maxLength.toLocaleString('id-ID') + ' huruf';
      p.hidden = i.value.length < i.maxLength * 0.6;
    });
  }

  /* ---------- Draf brief ---------- */

  function simpanDraf() {
    const data = {};
    semua('[data-draf]').forEach((i) => { if (i.value) data[i.id] = i.value; });
    simpanLokal(KUNCI_DRAF, JSON.stringify(data));
    hitungHuruf();
  }
  function muatDraf() {
    try {
      const data = JSON.parse(localStorage.getItem(KUNCI_DRAF) || '{}');
      Object.keys(data).forEach((id) => { if (el(id)) el(id).value = data[id]; });
    } catch (e) { /* draf rusak diabaikan */ }
  }

  /* ---------- Navigasi ---------- */

  const HALAMAN = ['beranda', 'katalog', 'pesan', 'lacak', 'ai', 'desainer'];

  /* Tombol kembali: riwayat Apps Script bila ada, selain itu tanda pagar biasa. */
  const riwayat = {
    dorong(nama) {
      try {
        if (adaGas()) { if (google.script.history) google.script.history.push({ halaman: nama }, {}, nama); return; }
        if (location.hash.slice(1) !== nama) location.hash = nama;
      } catch (e) { /* riwayat tidak tersedia di bingkai ini */ }
    },
    pasang() {
      const pindah = (nama) => {
        const tuju = HALAMAN.indexOf(nama) === -1 ? 'beranda' : nama;
        if (tuju !== state.view) transisi(() => buka(tuju, true, true), arahKe(tuju));
      };
      try {
        if (adaGas()) {
          if (google.script.history) google.script.history.setChangeHandler((e) => pindah((e.state && e.state.halaman) || (e.location && e.location.hash)));
          if (google.script.url) google.script.url.getLocation((l) => { if (l && l.hash) pindah(l.hash); });
          return;
        }
        window.addEventListener('hashchange', () => pindah(location.hash.slice(1)));
        if (location.hash) pindah(location.hash.slice(1));
      } catch (e) { /* halaman tetap berjalan tanpa riwayat */ }
    }
  };

  function arahKe(nama) { return HALAMAN.indexOf(nama) >= HALAMAN.indexOf(state.view) ? 'maju' : 'mundur'; }

  function transisi(kerja, arah) {
    if (!document.startViewTransition || akar.dataset.ringan || kurangiGerak.matches || document.hidden) { kerja(); return; }
    akar.dataset.arah = arah || 'tetap';
    const vt = document.startViewTransition(kerja);
    vt.ready.catch(() => {});
    vt.finished.catch(() => {});
    vt.updateCallbackDone.catch((e) => setTimeout(() => { throw e; }));
  }

  function gelap() {
    if (!CSS.supports('color', 'light-dark(#000, #fff)')) return false;
    return akar.dataset.theme ? akar.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  }
  function tandaiTema() {
    const nilai = gelap() ? 'ya' : 'tidak';
    if (akar.dataset.gelap !== nilai) akar.dataset.gelap = nilai;
    el('btn-tema').setAttribute('aria-label', gelap() ? 'Ganti ke mode terang' : 'Ganti ke mode gelap');
  }
  function gantiTema() {
    const b = el('btn-tema').getBoundingClientRect();
    akar.style.setProperty('--tx', (b.left + b.width / 2) + 'px');
    akar.style.setProperty('--ty', (b.top + b.height / 2) + 'px');
    transisi(() => {
      akar.dataset.theme = gelap() ? 'light' : 'dark';
      simpanLokal(KUNCI_TEMA, akar.dataset.theme);
      tandaiTema();
    }, 'tema');
  }

  function buka(nama, tanpaFokus, dariRiwayat) {
    const ganti = nama !== state.view;
    if (ganti) state.posisi[state.view] = window.scrollY;
    state.view = nama;
    semua('.view').forEach((v) => v.classList.toggle('aktif', v.id === 'view-' + nama));
    semua('.menu button, .tab button').forEach((b) => {
      if (b.dataset.view === nama) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
    if (nama === 'desainer' && state.pin) bukaPanel();
    window.scrollTo(0, dariRiwayat ? (state.posisi[nama] || 0) : 0);
    if (ganti && !dariRiwayat) riwayat.dorong(nama);
    if (tanpaFokus) return;
    const judul = semua('#view-' + nama + ' h1').find((h) => h.offsetParent !== null);
    if (judul) judul.focus({ preventScroll: true });
  }

  function bukaBab(bab, gulir) {
    semua('[data-isi-bab]').forEach((b) => b.classList.toggle('aktif', b.dataset.isiBab === String(bab)));
    semua('.daftar-bab button').forEach((b) => {
      if (b.dataset.bab === String(bab)) {
        b.setAttribute('aria-current', 'true');
        const rel = b.parentNode;
        rel.scrollLeft = b.offsetLeft - 16;
      } else b.removeAttribute('aria-current');
    });
    if (String(bab) === '3') gambarDpi();
    if (gulir) {
      el('buku').scrollIntoView();
      document.querySelector('[data-isi-bab="' + bab + '"] h2').focus({ preventScroll: true });
    }
  }

  function gambarDpi() {
    ['dpi-rendah', 'dpi-tinggi'].forEach((id) => {
      const k = el(id);
      const c = k.getContext('2d');
      const s = k.width;
      c.clearRect(0, 0, s, s);
      c.fillStyle = '#17133a';
      c.font = '900 ' + Math.round(s * 0.86) + 'px "Google Sans Flex", Arial, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('R', s / 2, s * 0.54);
    });
  }

  /* ---------- Beranda: papan contoh ---------- */

  const FORMAT = {
    poster: { kategori: 'Desain Poster', cari: 'poster', label: 'Desain poster mulai', tombol: 'Lihat paket poster', ukuran: 'A4, 210 × 297 mm', judul: 'Malam<br>Musik<br>Kampus', sub: 'Sabtu 19.00, Aula Barat' },
    logo: { kategori: 'Desain Logo', cari: 'logo', label: 'Desain logo mulai', tombol: 'Lihat paket logo', ukuran: 'Vektor, bebas diperbesar', judul: 'Senja', sub: 'Kedai kopi dan roti' },
    feed: { kategori: 'Konten Media Sosial', cari: 'sosial', label: 'Konten media sosial mulai', tombol: 'Lihat paket feed', ukuran: 'Feed 4:5, 1080 × 1350 px', judul: 'Diskon<br>30%', sub: 'Es kopi susu, sampai hari Minggu' },
    video: { kategori: 'Desain & Editing Video', cari: 'video', label: 'Video mulai', tombol: 'Lihat paket video', ukuran: 'Reels 9:16, 1080 × 1920 px', judul: 'Sambal<br>matah', sub: 'Jadi dalam 3 menit' }
  };

  function kategoriUntuk(f) {
    const ada = (state.katalog || []).find((p) => String(p.jenisDesain).toLowerCase().indexOf(f.cari) !== -1);
    return ada ? ada.jenisDesain : f.kategori;
  }

  function pilihFormat(nama) {
    const ganti = state.format !== nama;
    state.format = nama;
    semua('.format button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.format === nama)));
    /* Tombol menyala lebih dulu, contoh desainnya menyusul di bingkai berikutnya, jadi ketukan terasa langsung. */
    if (ganti) requestAnimationFrame(() => { if (state.format === nama) gambarFormat(nama, true); });
    else gambarFormat(nama, false);
  }
  const LENTUR = 'cubic-bezier(.3, 1.32, .5, 1)';
  let gerakFormat = [];
  /* Kotak elemen seperti yang sedang terlihat, dihitung dari titik tengah bingkai. */
  function kotakDari(unsur, pusat) {
    const k = unsur.getBoundingClientRect();
    return { x: k.left + k.width / 2 - pusat.x, y: k.top + k.height / 2 - pusat.y, w: k.width, h: k.height };
  }
  function gambarFormat(nama, bergerak) {
    const f = FORMAT[nama];
    const papan = el('papan');
    const bingkai = papan.parentNode;
    const animasi = bergerak && papan.dataset.format !== nama && !kurangiGerak.matches && Boolean(bingkai.animate);
    const lingkaran = semua('#papan .t');
    const potret = () => {
      const k = bingkai.getBoundingClientRect();
      const pusat = { x: k.left + k.width / 2, y: k.top + k.height / 2 };
      return [kotakDari(bingkai, pusat)].concat(lingkaran.map((t) => kotakDari(t, pusat)));
    };
    /* Dibaca sebelum animasi lama dibatalkan, jadi ketukan cepat melanjutkan gerakan dari posisi terakhir. */
    const lama = animasi ? potret() : null;
    gerakFormat.forEach((a) => a.cancel());
    gerakFormat = [];
    const tulis = (id, teks) => { if (el(id).textContent !== teks) el(id).textContent = teks; };
    if (papan.dataset.format !== nama || !bergerak) {
      papan.dataset.format = nama;
      el('papan-judul').innerHTML = f.judul;
    }
    tulis('papan-sub', f.sub);
    tulis('papan-ukuran', f.ukuran);
    tulis('mulai-label', f.label);
    tulis('mulai-tombol', f.tombol);
    el('mulai-tombol').dataset.kategori = kategoriUntuk(f);
    const harga = (state.katalog || []).filter((p) => p.jenisDesain === kategoriUntuk(f)).map((p) => parseInt(p.harga, 10) || 0);
    tulis('mulai-harga', harga.length ? rupiah(Math.min.apply(null, harga)) : (state.katalog || state.galatKatalog ? 'Lihat katalog' : 'Memuat harga'));
    if (!animasi) return;
    /* Tata letak baru dipasang sekali. Bingkai dan tiap lingkaran lalu ditarik dari tempat lamanya memakai transform. */
    const baru = potret();
    const sx = lama[0].w / baru[0].w;
    const sy = lama[0].h / baru[0].h;
    const waktu = { duration: 560, easing: LENTUR };
    gerakFormat.push(bingkai.animate([{ transform: 'scale(' + sx + ',' + sy + ')' }, { transform: 'none' }], waktu));
    lingkaran.forEach((t, i) => {
      const p = lama[i + 1];
      const q = baru[i + 1];
      if (!p.w || !q.w) return;
      gerakFormat.push(t.animate([{ transform: 'translate(' + (p.x / sx - q.x) + 'px,' + (p.y / sy - q.y) + 'px) scale(' + p.w / (q.w * sx) + ',' + p.h / (q.h * sy) + ')' }, { transform: 'none' }], waktu));
    });
    if (nama === 'video') semua('#papan .d, #papan .e').forEach((x) => gerakFormat.push(x.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: 220, fill: 'backwards' })));
    const muncul = (id, tunda, jarak) => gerakFormat.push(el(id).animate([{ opacity: 0, transform: 'translateY(' + jarak + 'px)' }, { opacity: 1, transform: 'none' }], { duration: 380, delay: tunda, easing: 'cubic-bezier(.2, .8, .3, 1)', fill: 'backwards' }));
    muncul('papan-judul', 110, 22);
    muncul('papan-sub', 180, 14);
    muncul('mulai-harga', 60, 10);
  }

  /* Pil penanda aktif: posisinya pindah sekali, luncurannya memakai transform supaya dikerjakan GPU. */
  function pasangLuncur() {
    if (!Element.prototype.animate || !window.MutationObserver) return;
    const jangkar = Boolean(window.CSS && CSS.supports('(anchor-name: --a) and (anchor-scope: --a)'));
    const AKTIF = ':scope > [aria-current], :scope > [aria-selected="true"], :scope > [aria-pressed="true"]';
    const posisi = new WeakMap();
    const gerak = new WeakMap();
    const baca = (w) => { const b = w.querySelector(AKTIF); return b && b.offsetWidth ? { x: b.offsetLeft, y: b.offsetTop, w: b.offsetWidth, h: b.offsetHeight } : null; };
    /* Peramban tanpa CSS anchor positioning memakai elemen pil biasa. */
    const taruh = (w, k) => {
      if (jangkar) return;
      let pil = w.querySelector(':scope > .pil-luncur');
      if (!pil) { pil = document.createElement('i'); pil.className = 'pil-luncur'; pil.setAttribute('aria-hidden', 'true'); w.appendChild(pil); w.classList.add('pakai-pil'); }
      pil.hidden = !k;
      if (k) pil.style.cssText = 'left:' + k.x + 'px;top:' + k.y + 'px;width:' + k.w + 'px;height:' + k.h + 'px';
    };
    const pindah = (w) => {
      const dulu = posisi.get(w);
      const pil = jangkar ? w : w.querySelector(':scope > .pil-luncur');
      const lama = gerak.get(w);
      let m = null;
      if (lama && lama.playState === 'running') m = new DOMMatrix(getComputedStyle(pil, jangkar ? '::before' : null).transform);
      const kini = baca(w);
      posisi.set(w, kini);
      if (lama) lama.cancel();
      taruh(w, kini);
      if (!dulu || !kini || kurangiGerak.matches || (dulu.x === kini.x && dulu.y === kini.y)) return;
      const x = dulu.x + dulu.w / 2 - kini.x - kini.w / 2 + (m ? m.m41 : 0);
      const y = dulu.y + dulu.h / 2 - kini.y - kini.h / 2 + (m ? m.m42 : 0);
      const opsi = { id: 'luncur', duration: 440, easing: 'cubic-bezier(.25, 1.06, .4, 1)' };
      if (jangkar) opsi.pseudoElement = '::before';
      gerak.set(w, (jangkar ? w : w.querySelector(':scope > .pil-luncur')).animate([{ transform: 'translate(' + x + 'px,' + y + 'px) scaleX(' + dulu.w * (m ? m.m11 : 1) / kini.w + ')' }, { transform: 'none' }], opsi));
    };
    const pantau = new MutationObserver((catatan) => {
      new Set(catatan.map((c) => c.target.parentNode)).forEach((w) => { if (w && w.classList.contains('luncur')) pindah(w); });
    });
    const ukurUlang = window.ResizeObserver ? new ResizeObserver((isi) => isi.forEach((e) => { const k = baca(e.target); posisi.set(e.target, k); taruh(e.target, k); })) : null;
    semua('.luncur').forEach((w) => {
      const k = baca(w);
      posisi.set(w, k);
      taruh(w, k);
      pantau.observe(w, { subtree: true, attributes: true, attributeFilter: ['aria-current', 'aria-selected', 'aria-pressed'] });
      if (ukurUlang) ukurUlang.observe(w);
    });
  }

  /* ---------- Katalog ---------- */

  function muatKatalog(btn) {
    if (btn) sibuk(btn, true, 'Memuat');
    panggil('getInitialPublicData', [], (res) => {
      if (btn) sibuk(btn, false);
      if (!res || !res.ok) { katalogGagal(pesanDari(res, 'Katalog gagal dimuat.')); return; }
      state.katalog = res.catalog || [];
      state.galatKatalog = '';
      state.bayar = res.paymentInfo || {};
      if (res.aiStatus && !state.aiHosting) state.ai = res.aiStatus;
      gambarSemuaPublik();
      if (btn) roti('Katalog sudah diperbarui.', 'baik');
    }, (g) => { if (btn) sibuk(btn, false); katalogGagal(g); });
  }
  function katalogGagal(teks) {
    state.galatKatalog = teks;
    if (state.katalog) { roti(teks, 'galat-roti'); return; }
    gambarSemuaPublik();
  }
  function gambarSemuaPublik() {
    pilihFormat(state.format);
    gambarKatalog();
    gambarPilihanPaket();
    gambarNota();
    gambarStatusAi();
  }

  function gambarKategori(jenis) {
    const j = String(jenis || '').toLowerCase();
    if (j.indexOf('video') !== -1) return ['video', 'magenta'];
    if (j.indexOf('logo') !== -1) return ['logo', 'kuning'];
    if (j.indexOf('sosial') !== -1 || j.indexOf('sosmed') !== -1) return ['sosmed', 'kuning'];
    if (j.indexOf('ilustrasi') !== -1 || j.indexOf('infografis') !== -1) return ['ilustrasi', 'sian'];
    return ['poster', 'sian'];
  }
  function daftarJenis(katalog) {
    const hasil = [];
    (katalog || []).forEach((p) => { if (hasil.indexOf(p.jenisDesain) === -1) hasil.push(p.jenisDesain); });
    return hasil;
  }

  function gambarKatalog() {
    const kotak = el('daftar-katalog');
    if (!state.katalog) {
      kotak.innerHTML = '<div class="kosong" style="margin-top:16px"><strong>Katalog belum bisa dimuat</strong><p>' + esc(state.galatKatalog) + '</p></div>';
      return;
    }
    const jenis = daftarJenis(state.katalog);
    if (state.kategori !== 'Semua' && jenis.indexOf(state.kategori) === -1) state.kategori = 'Semua';
    el('saring-kategori').innerHTML = ['Semua'].concat(jenis).map((j) =>
      '<button type="button" class="pil" data-aksi="saring" data-kategori="' + esc(j) + '" aria-pressed="' + (state.kategori === j) + '">' + esc(j) + '</button>').join('');

    const kata = state.kataKunci.toLowerCase();
    const cocok = state.katalog.filter((p) => {
      if (state.kategori !== 'Semua' && p.jenisDesain !== state.kategori) return false;
      return !kata || (p.jenisDesain + ' ' + p.namaPaket + ' ' + p.fasilitasText).toLowerCase().indexOf(kata) !== -1;
    });
    if (!cocok.length) {
      kotak.innerHTML = '<div class="kosong" style="margin-top:16px"><strong>Tidak ada paket yang cocok' + (kata ? ' dengan “' + esc(state.kataKunci) + '”' : '') + '</strong><p>Coba kata lain, atau ajukan sebagai request khusus.</p><div class="baris"><button type="button" class="btn garis ringkas" data-aksi="hapus-saring">Tampilkan semua paket</button><button type="button" class="btn ringkas" data-aksi="request-khusus">Request khusus</button></div></div>';
      return;
    }
    kotak.innerHTML = daftarJenis(cocok).map((j) => {
      const g = gambarKategori(j);
      const paket = cocok.filter((p) => p.jenisDesain === j);
      return '<section class="kategori"><div class="kategori-kepala dasar-' + g[1] + '"><svg class="gambar" aria-hidden="true"><use href="#g-' + g[0] + '"/></svg><h2>' + esc(j) + '</h2></div>' +
        paket.map((p) =>
          '<article class="paket"><h3>' + esc(p.namaPaket) + '</h3><div class="paket-harga"><strong>' + esc(rupiah(p.harga)) + '</strong><div class="redup">' + esc(p.estimasiHari) + ' hari kerja</div></div><ul>' +
          (p.fasilitas || []).map((f) => '<li>' + ikon('centang') + '<span>' + esc(f) + '</span></li>').join('') +
          '</ul><button type="button" class="btn pekat" data-aksi="pilih-paket" data-kode="' + esc(p.kodePaket) + '" aria-label="Pesan ' + esc(p.namaPaket) + '">Pesan paket</button></article>').join('') +
        '</section>';
    }).join('');
  }

  /* ---------- Pesan ---------- */

  function tampilBrief() { el('langkah-brief').hidden = false; el('langkah-bayar').hidden = true; }
  function paketTerpilih() { return (state.katalog || []).find((p) => p.kodePaket === state.kodePaket) || null; }

  function gambarPilihanPaket() {
    const kotak = el('pilih-jenis');
    if (!state.katalog) {
      kotak.innerHTML = '<span class="redup">' + esc(state.galatKatalog || 'Memuat layanan') + '</span>';
      return;
    }
    if (state.kodePaket && !paketTerpilih()) state.kodePaket = '';
    if (state.kodePaket) state.jenis = paketTerpilih().jenisDesain;
    kotak.innerHTML = daftarJenis(state.katalog).map((j) =>
      '<label><input type="radio" name="jenis" value="' + esc(j) + '"' + (j === state.jenis ? ' checked' : '') + '><span>' + esc(j) + '</span></label>').join('');
    gambarOpsiPaket();
  }
  function gambarOpsiPaket() {
    const paket = (state.katalog || []).filter((p) => p.jenisDesain === state.jenis);
    el('kotak-paket').hidden = !paket.length;
    el('pilih-paket').innerHTML = paket.map((p) =>
      '<label><input type="radio" name="paket" value="' + esc(p.kodePaket) + '"' + (p.kodePaket === state.kodePaket ? ' checked' : '') + '><span><strong>' + esc(p.namaPaket) + '</strong><span class="redup">' + esc(p.estimasiHari) + ' hari kerja</span></span><em>' + esc(rupiah(p.harga)) + '</em></label>').join('');
  }

  function aturMode(mode) {
    state.mode = mode;
    /* Nama dan nomor yang sudah diisi di satu formulir tidak perlu diketik ulang di formulir lain. */
    [['input-nama', 'rk-nama'], ['input-wa', 'rk-wa']].forEach((p) => {
      if (!isi(p[1])) el(p[1]).value = el(p[0]).value;
      else if (!isi(p[0])) el(p[0]).value = el(p[1]).value;
    });
    const khusus = mode === 'Request Khusus';
    semua('[data-aksi="mode-pesan"]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
    el('form-paket').hidden = khusus;
    el('form-khusus').hidden = !khusus;
    if (khusus) aturTahap(state.tahap);
    gambarNota();
  }

  function aturTahap(n) {
    state.tahap = Math.max(1, Math.min(4, parseInt(n, 10) || 1));
    semua('[data-tahap]').forEach((li) => {
      const t = parseInt(li.dataset.tahap, 10);
      li.className = t < state.tahap ? 'lewat' : (t === state.tahap ? 'kini' : '');
      if (t === state.tahap) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
    });
    semua('[data-panel]').forEach((p) => p.classList.toggle('aktif', p.dataset.panel === String(state.tahap)));
    if (state.tahap === 4) gambarTinjauan();
    gambarNota();
  }

  function periksaTahap(n) {
    if (n === 1) return cek(['rk-jenis', 'rk-tujuan']);
    if (n === 2) {
      if (!cek(['rk-teks'])) return false;
      return periksa([['rk-catatan', susunBriefKhusus().length <= 2000, 'Seluruh brief terlalu panjang untuk disimpan. Ringkas sekitar ' + (susunBriefKhusus().length - 2000) + ' huruf.']]);
    }
    if (n === 3) return cek(['rk-tautan']);
    return true;
  }

  function susunBriefKhusus() {
    return [
      ['Kategori', 'rk-jenis'], ['Tujuan', 'rk-tujuan'], ['Target Audiens', 'rk-audiens'], ['Gaya Visual', 'rk-gaya'],
      ['Warna Dominan', 'rk-warna'], ['Ukuran/Durasi', 'rk-ukuran'], ['Teks Wajib', 'rk-teks'], ['Catatan Tambahan', 'rk-catatan']
    ].filter((b) => isi(b[1])).map((b) => b[0] + ': ' + isi(b[1])).join('\n');
  }

  function gambarTinjauan() {
    el('rk-tinjauan').innerHTML =
      baris('Kebutuhan', isi('rk-jenis') || '-') + baris('Tujuan', isi('rk-tujuan') || '-') +
      (isi('rk-audiens') ? baris('Audiens', isi('rk-audiens')) : '') +
      baris('Gaya', isi('rk-gaya') || 'Saran desainer') + baris('Warna', isi('rk-warna') || 'Bebas') +
      baris('Ukuran atau durasi', isi('rk-ukuran') || 'Belum diisi') + baris('Teks wajib', isi('rk-teks') || '-') +
      (isi('rk-catatan') ? baris('Catatan', isi('rk-catatan')) : '') +
      baris('Tenggat', isi('rk-tenggat') || 'Fleksibel') + baris('Anggaran', isi('rk-anggaran') || 'Menunggu penawaran') +
      baris('Usulan revisi', el('rk-revisi').value) + (isi('rk-tautan') ? baris('Tautan', isi('rk-tautan')) : '') +
      baris('Gambar referensi', state.unggahan.rkReferensi ? 'Terlampir' : 'Tidak ada');
  }

  function gambarNota() {
    const nota = el('nota');
    const btn = el('btn-kirim-paket');
    if (state.mode === 'Request Khusus') {
      nota.innerHTML = '<h2 style="font-size:1.45rem">Request khusus</h2><dl class="rinci">' +
        baris('Pengisian', 'Tahap ' + state.tahap + ' dari 4') + baris('Kebutuhan', isi('rk-jenis') || 'Belum diisi') +
        baris('Usulan revisi', el('rk-revisi').value) + baris('Anggaran', isi('rk-anggaran') || 'Belum diisi') +
        '</dl><div class="total"><span>Biaya</span><strong style="font-size:1.35rem">Menunggu penawaran</strong></div><p class="kecil">Anda baru membayar setelah harga dan jatah revisi disepakati.</p>';
      return;
    }
    const p = paketTerpilih();
    if (!btn.disabled) btn.textContent = p ? 'Buat pesanan, ' + rupiah(p.harga) : 'Buat pesanan';
    if (!p) {
      nota.innerHTML = '<h2 style="font-size:1.45rem">Ringkasan</h2><p>Pilih paket untuk melihat biaya, lama pengerjaan, dan isinya.</p>';
      return;
    }
    nota.innerHTML = '<h2 style="font-size:1.45rem">' + esc(p.namaPaket) + '</h2><dl class="rinci">' +
      baris('Layanan', p.jenisDesain) + baris('Selesai', p.estimasiHari + ' hari kerja') + baris('Revisi', 'Tanpa revisi konsep, 1x garansi koreksi') +
      '</dl><div><strong>Isi paket</strong><ul style="margin-top:6px">' + (p.fasilitas || []).map((f) => '<li>' + esc(f) + '</li>').join('') + '</ul></div>' +
      '<div class="total"><span>Total</span><strong>' + esc(rupiah(p.harga)) + '</strong></div>' +
      '<p class="kecil">Perlu kuota revisi konsep? <button type="button" class="tautan kecil" style="min-height:0" data-aksi="request-khusus">Ajukan request khusus</button></p>';
  }

  function kirimPaket(e) {
    e.preventDefault();
    const adaPaket = Boolean(paketTerpilih());
    const g = el('galat-paket');
    g.hidden = adaPaket;
    g.textContent = 'Pilih satu paket dulu.';
    if (!adaPaket) {
      if (!state.jenis) roti('Pilih jenis layanan dan paketnya dulu.', 'awas');
      const target = document.querySelector(state.jenis ? '#pilih-paket input' : '#pilih-jenis input');
      if (target) target.focus();
      return;
    }
    const tautan = isi('input-tautan');
    if (!cek(['input-deskripsi', 'input-tautan', 'input-nama', 'input-wa'])) return;
    if (!el('input-setuju').checked) {
      roti('Centang persetujuan brief final dulu.', 'awas');
      el('input-setuju').focus();
      return;
    }
    kirim(el('btn-kirim-paket'), 'Menyimpan pesanan', 'createOrder', [{
      tipePesanan: 'Paket Standar',
      agreeFinalBrief: true,
      kodePaket: state.kodePaket,
      jenisKhusus: '',
      ukuranDurasi: isi('input-ukuran'),
      tenggatWaktu: '',
      estimasiAnggaran: '',
      usulanRevisi: '',
      tautanReferensi: tautan,
      namaPelanggan: isi('input-nama'),
      noWhatsApp: isi('input-wa'),
      deskripsiKebutuhan: isi('input-deskripsi'),
      referensiDataUrl: state.unggahan.referensi || ''
    }], 'Pesanan gagal dibuat.', (res) => selesaiPesan(res, 'form-paket', 'referensi'));
  }

  function kirimKhusus(e) {
    e.preventDefault();
    if (state.tahap < 4) { if (periksaTahap(state.tahap)) aturTahap(state.tahap + 1); return; }
    for (let t = 1; t <= 3; t++) {
      if (!periksaTahap(t)) { aturTahap(t); periksaTahap(t); return; }
    }
    if (!cek(['rk-nama', 'rk-wa'])) return;
    kirim(el('btn-kirim-khusus'), 'Mengirim', 'createOrder', [{
      tipePesanan: 'Request Khusus',
      agreeFinalBrief: true,
      kodePaket: 'CUSTOM',
      jenisKhusus: isi('rk-jenis'),
      ukuranDurasi: isi('rk-ukuran'),
      tenggatWaktu: isi('rk-tenggat'),
      estimasiAnggaran: isi('rk-anggaran'),
      usulanRevisi: el('rk-revisi').value,
      tautanReferensi: isi('rk-tautan'),
      namaPelanggan: isi('rk-nama'),
      noWhatsApp: isi('rk-wa'),
      deskripsiKebutuhan: susunBriefKhusus(),
      referensiDataUrl: state.unggahan.rkReferensi || ''
    }], 'Request khusus gagal dikirim.', (res) => { selesaiPesan(res, 'form-khusus', 'rkReferensi'); aturTahap(1); });
  }

  function selesaiPesan(res, idForm, namaUnggah) {
    roti(pesanDari(res, 'Pesanan tersimpan.'), 'baik');
    ingatWa(res.order.kodePesanan, isi(idForm === 'form-paket' ? 'input-wa' : 'rk-wa'));
    simpanKode(res.order.kodePesanan);
    lupakan(res.order.kodePesanan);
    el(idForm).reset();
    kosongkanUnggah(namaUnggah);
    simpanDraf();
    if (idForm === 'form-paket') { state.kodePaket = ''; state.jenis = ''; gambarPilihanPaket(); gambarNota(); }
    tampilBayar(res.order, res.paymentInfo);
  }

  function tampilBayar(order, info) {
    state.pesananBayar = order;
    if (info) state.bayar = info;
    const b = state.bayar || {};
    const tunggu = order.statusPesanan === 'Menunggu Penawaran';
    const periksaBukti = order.statusPesanan === 'Menunggu Pemeriksaan';
    el('langkah-brief').hidden = true;
    el('langkah-bayar').hidden = false;
    el('bayar-judul').textContent = tunggu ? 'Request khusus terkirim' : (periksaBukti ? 'Pembayaran sedang diperiksa' : 'Selesaikan pembayaran');
    el('bayar-sub').textContent = 'Simpan kode pesanan ini. Anda memerlukannya untuk melacak progres dan membuka hasil.';
    el('bayar-catatan').hidden = !order.catatanDesainer || tunggu || periksaBukti;
    el('bayar-catatan-teks').textContent = order.catatanDesainer || '';
    el('bayar-tunggu').hidden = !tunggu;
    el('bayar-periksa').hidden = !periksaBukti;
    el('bayar-transfer').hidden = tunggu || periksaBukti;
    el('bayar-kode').textContent = order.kodePesanan;
    el('bayar-bank').textContent = b.bank || 'rekening tujuan';
    el('bayar-nomor').textContent = b.noRekening || '-';
    el('bayar-nama').textContent = b.namaRekening || 'ClearDesign Studio';
    el('btn-wa-bayar').hidden = !b.waDesainer;
    el('nota-bayar').innerHTML = '<h2 style="font-size:1.45rem">' + esc(order.namaPaket || order.jenisDesain) + '</h2><dl class="rinci">' +
      baris('Jenis pesanan', order.tipePesanan) + baris('Layanan', order.jenisDesain) + baris('Pemesan', order.namaPelanggan) + baris('Status', order.statusPesanan) +
      '</dl><div class="total"><span>Total</span><strong' + (order.totalHarga > 0 ? '>' + esc(rupiah(order.totalHarga)) : ' style="font-size:1.35rem">Menunggu penawaran') + '</strong></div>';
    kosongkanUnggah('bukti');
    window.scrollTo(0, 0);
    el('bayar-judul').focus({ preventScroll: true });
  }

  function kirimBukti(e) {
    e.preventDefault();
    if (!state.pesananBayar) return;
    if (!state.unggahan.bukti) { roti('Pilih foto bukti transfer dulu.', 'awas'); return; }
    kirim(el('btn-kirim-bukti'), 'Mengunggah', 'uploadPaymentProof', [{
      kodePesanan: state.pesananBayar.kodePesanan,
      buktiDataUrl: state.unggahan.bukti
    }], 'Bukti gagal diunggah.', (res) => {
      roti(pesanDari(res, 'Bukti pembayaran terkirim.'), 'baik');
      lupakan(res.order.kodePesanan);
      tampilBayar(res.order, state.bayar);
    });
  }

  /* ---------- Lacak ---------- */

  function bacaKode() { try { return JSON.parse(localStorage.getItem(KUNCI_KODE) || '[]'); } catch (e) { return []; } }
  function simpanKode(kode) {
    if (!kode) return;
    try { localStorage.setItem(KUNCI_KODE, JSON.stringify([kode].concat(bacaKode().filter((k) => k !== kode)).slice(0, 5))); } catch (e) { /* penyimpanan dimatikan */ }
    gambarKode();
  }
  function gambarKode() {
    const daftar = bacaKode();
    el('kode-terakhir').hidden = !daftar.length;
    el('kode-terakhir').innerHTML = '<span>Terakhir dilacak</span>' + daftar.map((k) => '<button type="button" class="pil" data-aksi="lacak-kode" data-kode="' + esc(k) + '">' + esc(k) + '</button>').join('');
  }
  function bacaWa() { try { return JSON.parse(bacaLokal(KUNCI_WA) || '{}'); } catch (e) { return {}; } }
  /* Hanya empat angka terakhir yang diingat, untuk memverifikasi pemesan di perangkat ini. */
  function ingatWa(kode, nomor) {
    const data = bacaWa();
    data[kode] = String(nomor).replace(/\D/g, '').slice(-4);
    const kunci = Object.keys(data);
    if (kunci.length > 20) delete data[kunci[0]];
    simpanLokal(KUNCI_WA, JSON.stringify(data));
  }
  function lupakan(kode) { delete state.lacak[kode]; delete state.versi[kode]; state.pesananDesainer = {}; }

  function lacak(mentah, paksa) {
    const kode = String(mentah || '').trim().toUpperCase();
    if (!kode) return;
    el('input-kode').value = kode;
    const kotak = el('hasil-lacak');
    if (!paksa && state.lacak[kode]) { gambarLacak(state.lacak[kode]); return; }
    kotak.innerHTML = '<div class="kosong">Mencari ' + esc(kode) + '</div>';
    const btn = el('btn-lacak');
    sibuk(btn, true, 'Mencari');
    const gagal = (teks) => { sibuk(btn, false); kotak.innerHTML = '<div class="kosong"><strong>' + esc(teks) + '</strong><p>Periksa lagi kodenya. Formatnya seperti CD-202612-001.</p></div>'; };
    panggil('trackOrder', [kode], (res) => {
      if (!res || !res.ok) { gagal(pesanDari(res, 'Pesanan tidak ditemukan.')); return; }
      sibuk(btn, false);
      state.lacak[kode] = res;
      simpanKode(kode);
      gambarLacak(res);
    }, gagal);
  }

  const STATUS = {
    'Menunggu Penawaran': [0, '', 'Desainer sedang meninjau kebutuhan Anda untuk menetapkan harga dan jatah revisi.'],
    'Menunggu Pembayaran': [0, '', 'Lakukan transfer lalu unggah buktinya agar pesanan mulai diproses.'],
    'Menunggu Pemeriksaan': [1, '', 'Bukti bayar sudah masuk dan sedang diperiksa desainer.'],
    'Sedang Dikerjakan': [2, 'kerja', 'Pembayaran sudah diterima. Desainer sedang mengerjakan pesanan Anda.'],
    'Menunggu Tinjauan': [3, 'tinjau', 'Pratinjau sudah siap. Giliran Anda memeriksa hasilnya.'],
    'Koreksi Brief Diajukan': [3, 'tinjau', 'Klaim garansi terkirim. Desainer sedang mengecek ulang brief awal Anda.'],
    'Revisi Diajukan': [3, 'tinjau', 'Revisi terkirim. Desainer sedang memperbaikinya.'],
    'Selesai': [4, 'selesai', 'Hasil akhir sudah Anda setujui. Terima kasih sudah memesan.']
  };
  function lencana(status) { return '<span class="status ' + ((STATUS[status] || [0, ''])[1]) + '">' + esc(status) + '</span>'; }
  function paketTetap(o) { return o.tipePesanan === 'Paket Standar' || o.jatahRevisiMaks <= 0; }

  function gambarRiwayat(daftar, kode) {
    if (!daftar.length) return '<p class="redup">Belum ada catatan.</p>';
    return '<ul class="riwayat">' + daftar.slice().reverse().map((h) =>
      '<li><div class="antara kecil"><strong>' + esc(h.pengirim) + (parseInt(h.versiKe, 10) > 0 && h.pengirim !== 'Klaim Garansi Pelanggan' ? ', revisi ke-' + esc(h.versiKe) : '') + '</strong><span class="redup">' + esc(waktu(h.waktu)) + '</span></div><p>' + esc(h.komentar) + '</p>' +
      (h.adaLampiran ? '<div><button type="button" class="tautan" data-aksi="buka-versi" data-kode="' + esc(kode) + '" data-revisi="' + esc(h.kodeRevisi) + '" data-judul="Pratinjau ' + esc(waktu(h.waktu)) + '">Lihat gambar versi ini</button></div>' : '') + '</li>').join('') + '</ul>';
  }

  /* Gambar versi lama diambil satu per satu saat diminta, lalu disimpan selama halaman terbuka. */
  function ambilVersi(kode, revisi, selesai, gagal) {
    const simpan = state.versi[kode] = state.versi[kode] || {};
    if (simpan[revisi]) { selesai(simpan[revisi]); return; }
    panggil('getRevisionImage', [kode, revisi], (res) => {
      if (!res || !res.ok || !gambarAman(res.image)) { gagal(pesanDari(res, 'Gambar versi ini tidak bisa dibuka.')); return; }
      simpan[revisi] = res.image;
      selesai(res.image);
    }, gagal);
  }
  function versiBergambar(data) { return (data.history || []).filter((h) => h.adaLampiran); }

  function petakBanding(data) {
    const v = versiBergambar(data);
    if (v.length < 2 || !data.previewImage) return '';
    const lama = v.slice(0, -1);
    return '<div class="petak" id="banding"><h3>Bandingkan dengan versi lama</h3><div class="pilihan" style="margin-top:14px" role="group" aria-label="Pilih versi lama">' +
      lama.map((h, i) => '<button type="button" class="pil" data-aksi="banding" data-revisi="' + esc(h.kodeRevisi) + '" aria-pressed="false">Versi ' + (i + 1) + '<span class="sr">, ' + esc(waktu(h.waktu)) + '</span></button>').join('') +
      '</div><div class="banding-wadah" id="banding-wadah" hidden></div></div>';
  }
  function tampilBanding(revisi, tombol) {
    const data = state.pesananLacak;
    const wadah = el('banding-wadah');
    semua('#banding [data-revisi]').forEach((b) => b.setAttribute('aria-pressed', String(b === tombol)));
    wadah.hidden = false;
    wadah.innerHTML = '<div class="kosong">Membuka versi lama</div>';
    ambilVersi(data.order.kodePesanan, revisi, (gambar) => {
      const nama = tombol.firstChild.textContent;
      wadah.innerHTML = '<div class="geser"><img src="' + esc(gambarAman(data.previewImage)) + '" alt="Versi terbaru"><img class="lama" src="' + esc(gambar) + '" alt="' + esc(nama) + '"><span class="cap kiri">' + esc(nama) + '</span><span class="cap kanan">Terbaru</span><i aria-hidden="true">' + ikon('geser') + '</i>' +
        '<input type="range" min="0" max="100" value="50" aria-label="Geser untuk membandingkan ' + esc(nama) + ' dengan versi terbaru"></div>';
      const kotak = wadah.firstChild;
      kotak.querySelector('input').addEventListener('input', (e) => kotak.style.setProperty('--p', e.target.value + '%'));
    }, (g) => { wadah.innerHTML = '<div class="kabar tolak">' + esc(g) + '</div>'; });
  }

  function gambarLacak(data) {
    state.pesananLacak = data;
    const o = data.order;
    const info = data.paymentInfo || {};
    const s = STATUS[o.statusPesanan] || [0, '', ''];
    const tetap = paketTetap(o);
    const video = urlAman(o.tautanPratinjauVideo);
    const adaHasil = Boolean(data.previewImage || o.tautanPratinjauVideo);
    const setuju = '<button type="button" class="btn setuju" id="btn-setuju">Setujui hasil akhir</button>';

    let hasil = '';
    if (data.previewImage) hasil += '<div class="hasil">' + tombolGambar(data.previewImage, 'Pratinjau ' + o.kodePesanan) + '</div>';
    if (video) hasil += '<div class="kabar antara" style="display:flex"><strong>Pratinjau video siap ditonton</strong><a class="btn ringkas" href="' + esc(video) + '" target="_blank" rel="noopener">Buka video</a></div>';
    if (!adaHasil && s[0] > 0) hasil = '<div class="kosong">Pratinjau akan muncul di sini setelah dikirim desainer.</div>';
    const catatan = o.catatanDesainer ? '<div class="kabar"><strong>Catatan desainer</strong><p style="white-space:pre-line">' + esc(o.catatanDesainer) + '</p></div>' : '';
    if (s[0] > 0) hasil += catatan;
    let tawar = '';

    let aksi = '';
    if (o.statusPesanan === 'Menunggu Pembayaran') {
      const khusus = o.tipePesanan === 'Request Khusus';
      const ditolak = Boolean(o.idBuktiBayar);
      aksi = '<div class="petak kuning"><h3>' + (ditolak ? 'Bukti bayar perlu dikirim ulang' : (khusus ? 'Penawaran untuk Anda' : 'Menunggu pembayaran')) + '</h3><div class="tawaran"><strong>' + esc(rupiah(o.totalHarga)) + '</strong><span>' + (khusus ? (o.jatahRevisiMaks > 0 ? 'termasuk ' + esc(o.jatahRevisiMaks) + 'x revisi konsep' : 'tanpa revisi konsep, 1x garansi koreksi') : esc(o.namaPaket)) + '</span></div>' +
        '<p>Transfer ke ' + esc(info.bank || '-') + ' ' + esc(info.noRekening || '-') + ' atas nama ' + esc(info.namaRekening || '-') + '.</p>' +
        '<div class="baris" style="margin-top:16px"><button type="button" class="btn pekat" data-aksi="bayar-lacak">' + (ditolak ? 'Kirim bukti baru' : (khusus ? 'Setuju dan bayar' : 'Unggah bukti pembayaran')) + '</button></div></div>';
      if (khusus && !ditolak) {
        tawar = '<form class="form petak" id="form-tawar" style="gap:16px" novalidate><div><h3>Penawarannya belum pas?</h3><p>Jelaskan yang ingin disesuaikan. Pesanan kembali ditinjau desainer, dan Anda belum perlu membayar.</p></div>' +
          '<div><label class="kolom-label" for="tawar-teks">Penyesuaian yang Anda minta</label><textarea class="kolom" id="tawar-teks" maxlength="1000" placeholder="Anggaran saya Rp 300.000, videonya cukup 15 detik"></textarea></div>' +
          '<div' + (bacaWa()[o.kodePesanan] ? ' hidden' : '') + ' id="tawar-wa-kotak"><label class="kolom-label" for="tawar-wa">Empat angka terakhir WhatsApp pemesan</label><input class="kolom" id="tawar-wa" inputmode="numeric" autocomplete="off" maxlength="4" value="' + esc(bacaWa()[o.kodePesanan] || '') + '"><p class="petunjuk">Untuk memastikan permintaan ini dari Anda.</p></div>' +
          '<button type="submit" class="btn garis" id="btn-tawar" style="justify-self:start">Minta penyesuaian</button></form>';
      }
    } else if (adaHasil && o.statusPesanan !== 'Selesai' && o.statusPesanan !== 'Menunggu Penawaran') {
      if (tetap) {
        aksi = '<div class="baris">' + setuju + '</div>';
        if (o.revisiTerpakai < 1) {
          aksi += '<form class="form" id="form-garansi" style="gap:16px;border-top:2px solid var(--tinta);padding-top:20px" novalidate><div><h3>Ada yang tidak sesuai brief?</h3><p>Pakai 1x garansi koreksi untuk salah ketik atau hasil yang melenceng dari brief awal. Perubahan selera atau konsep tidak termasuk.</p></div>' +
            '<div><label class="kolom-label" for="garansi-alasan">Apa yang salah?</label><select class="kolom" id="garansi-alasan"><option value="">Pilih alasan</option><option value="Typo / Salah Ketik Teks Wajib">Teks wajib salah ketik</option><option value="Ukuran atau Warna Melenceng dari Brief">Ukuran atau warna melenceng dari brief</option><option value="Elemen Wajib di Brief Tertinggal">Elemen wajib belum masuk</option></select></div>' +
            '<div><label class="kolom-label" for="garansi-teks">Jelaskan letak kesalahannya</label><textarea class="kolom" id="garansi-teks" maxlength="1500" placeholder="Di brief tertulis diskon 30%, di pratinjau 20%"></textarea></div>' +
            '<button type="submit" class="btn garis" id="btn-garansi" style="justify-self:start">Kirim klaim garansi</button></form>';
        } else {
          aksi += '<div class="kabar awas"><strong>Garansi koreksi sudah dipakai</strong><p>Kalau pratinjau sudah sesuai, setujui hasil akhirnya.</p></div>';
        }
      } else if (o.sisaRevisi > 0) {
        aksi = '<form class="form" id="form-revisi" style="gap:14px" novalidate><div><label class="kolom-label" for="revisi-teks">Ajukan revisi <small>(sisa ' + esc(o.sisaRevisi) + ' kali)</small></label><textarea class="kolom" id="revisi-teks" maxlength="1500" placeholder="Sebutkan bagian gambar atau detik video yang perlu diubah"></textarea></div><div class="baris"><button type="submit" class="btn" id="btn-revisi">Kirim revisi</button>' + setuju + '</div></form>';
      } else {
        aksi = '<div class="kabar tolak"><strong>Jatah revisi sudah habis</strong><p>Setujui hasil akhirnya, atau hubungi desainer kalau masih ada kendala.</p></div><div class="baris">' + setuju + '</div>';
      }
    }

    let kuota;
    if (o.statusPesanan === 'Menunggu Penawaran') {
      kuota = '<div><h3>Jatah revisi</h3><p style="margin-top:6px">Ditetapkan desainer bersama harga penawaran.</p></div>';
    } else if (tetap) {
      kuota = '<div><h3>Garansi koreksi</h3><p style="margin-top:6px">' + (o.revisiTerpakai < 1 ? 'Tersedia 1x untuk salah ketik atau hasil yang melenceng dari brief.' : 'Sudah dipakai.') + '</p></div>';
    } else {
      let kotak = '';
      for (let i = 0; i < o.jatahRevisiMaks; i++) kotak += '<i class="' + (i < o.sisaRevisi ? 'sisa' : '') + '"></i>';
      kuota = '<div><h3>Sisa ' + esc(o.sisaRevisi) + ' dari ' + esc(o.jatahRevisiMaks) + ' revisi</h3><div class="kuota" aria-hidden="true">' + kotak + '</div></div>';
    }

    const banding = petakBanding(data);
    const wa = urlWa(info.waDesainer, 'Halo Desainer ClearDesign, saya ingin menanyakan progres pesanan kode ' + o.kodePesanan + ' atas nama ' + o.namaPelanggan + '.');
    const langkah = [o.tipePesanan === 'Request Khusus' ? 'Penawaran dan bayar' : 'Pesan dan bayar', 'Bukti diperiksa', 'Dikerjakan', 'Tinjau hasil', 'Selesai'];

    el('hasil-lacak').innerHTML =
      '<div class="petak"><div class="antara" style="align-items:start"><div class="tumpuk" style="gap:12px"><div class="kode">' + esc(o.kodePesanan) + '</div><div>' + lencana(o.statusPesanan) + '</div><p style="max-width:56ch;font-size:1.08rem">' + esc(s[2]) + '</p>' + (o.terakhirDiperbarui ? '<p class="redup kecil">Diperbarui ' + esc(waktu(o.terakhirDiperbarui)) + '</p>' : '') + '</div>' +
      '<div class="baris"><button type="button" class="btn garis ringkas" data-aksi="lacak-ulang">Muat ulang</button>' + (wa ? '<a class="btn garis ringkas" href="' + esc(wa) + '" target="_blank" rel="noopener">Chat desainer</a>' : '') + '</div></div>' +
      '<ol class="alur">' + langkah.map((l, i) => '<li class="' + (o.statusPesanan === 'Selesai' || i < s[0] ? 'lewat' : (i === s[0] ? 'kini' : '')) + '"' + (i === s[0] ? ' aria-current="step"' : '') + '>' + esc(l) + '</li>').join('') + '</ol>' +
      '</div><div class="lacak-grid"><div>' + (s[0] === 0 ? aksi + catatan + tawar + hasil : hasil + aksi + banding) + '</div><div>' + kuota +
      '<div><h3>Rincian pesanan</h3><dl class="rinci" style="margin-top:8px">' + baris('Paket', o.namaPaket) + baris('Layanan', o.jenisDesain) + baris('Pemesan', o.namaPelanggan) + baris('Biaya', o.totalHarga > 0 ? rupiah(o.totalHarga) : 'Menunggu penawaran') + '</dl></div>' +
      '<div><h3>Brief Anda</h3><p style="margin-top:8px;white-space:pre-line;overflow-wrap:anywhere">' + esc(o.deskripsiKebutuhan) + '</p>' + (o.detailTambahan ? '<p class="redup" style="margin-top:8px;white-space:pre-line;overflow-wrap:anywhere">' + esc(o.detailTambahan) + '</p>' : '') +
      (data.referenceImage ? '<div style="margin-top:14px;max-width:180px">' + tombolGambar(data.referenceImage, 'Referensi awal') + '</div>' : '') + '</div>' +
      '<div><h3>Riwayat</h3>' + gambarRiwayat(data.history || [], o.kodePesanan) + '</div></div></div>';

    const perbarui = (res) => {
      roti(pesanDari(res, 'Tersimpan.'), 'baik');
      lupakan(o.kodePesanan);
      data.order = res.order;
      data.history = res.history;
      state.lacak[o.kodePesanan] = data;
      gambarLacak(data);
    };
    const fTawar = el('form-tawar');
    if (fTawar) fTawar.addEventListener('submit', (e) => {
      e.preventDefault();
      const teks = isi('tawar-teks');
      const angka = isi('tawar-wa');
      if (!periksa([['tawar-teks', teks.length >= 10, 'Jelaskan penyesuaiannya, minimal 10 huruf.'], ['tawar-wa', /^\d{4}$/.test(angka), 'Isi empat angka terakhir nomor WhatsApp.']])) return;
      const btn = el('btn-tawar');
      hapusGalatRoti();
      sibuk(btn, true, 'Mengirim');
      panggil('requestQuoteChange', [{ kodePesanan: o.kodePesanan, komentar: teks, waAkhir: angka }], (res) => {
        sibuk(btn, false);
        if (res && res.ok) { ingatWa(o.kodePesanan, angka); perbarui(res); return; }
        if (res && res.needsVerification) { el('tawar-wa-kotak').hidden = false; galat('tawar-wa', res.message); el('tawar-wa').focus(); return; }
        roti(pesanDari(res, 'Permintaan gagal dikirim.'), 'galat-roti');
      }, (g) => { sibuk(btn, false); roti(g, 'galat-roti'); });
    });
    const fRevisi = el('form-revisi');
    if (fRevisi) fRevisi.addEventListener('submit', (e) => {
      e.preventDefault();
      const teks = isi('revisi-teks');
      if (!periksa([['revisi-teks', teks.length >= 5, 'Tulis catatan revisi, minimal 5 huruf.']])) return;
      tanya('Kirim revisi?', 'Ini memakai 1 dari sisa ' + o.sisaRevisi + ' jatah revisi Anda.', 'Kirim revisi', () =>
        kirim(el('btn-revisi'), 'Mengirim', 'submitRevision', [{ kodePesanan: o.kodePesanan, komentar: teks }], 'Revisi gagal dikirim.', perbarui));
    });
    const fGaransi = el('form-garansi');
    if (fGaransi) fGaransi.addEventListener('submit', (e) => {
      e.preventDefault();
      const alasan = el('garansi-alasan').value;
      const teks = isi('garansi-teks');
      if (!periksa([['garansi-alasan', alasan !== '', 'Pilih alasan klaim.'], ['garansi-teks', teks.length >= 10, 'Jelaskan minimal 10 huruf.']])) return;
      tanya('Kirim klaim garansi?', 'Garansi koreksi hanya bisa dipakai satu kali. Desainer akan mengecek ulang brief awal Anda.', 'Kirim klaim', () =>
        kirim(el('btn-garansi'), 'Mengirim', 'submitRevision', [{ kodePesanan: o.kodePesanan, isWarrantyClaim: true, claimReason: alasan, komentar: teks }], 'Klaim gagal dikirim.', perbarui));
    });
    const bSetuju = el('btn-setuju');
    if (bSetuju) bSetuju.addEventListener('click', () => tanya('Setujui hasil akhir?', 'Pesanan akan ditandai selesai dan tidak bisa direvisi lagi.', 'Setujui', () =>
      kirim(bSetuju, 'Menyimpan', 'approveDesign', [o.kodePesanan], 'Persetujuan gagal disimpan.', perbarui)));
  }

  /* ---------- Riset AI ---------- */

  const MODE_AI = {
    browsing: ['Cari tren, palet warna, pasangan huruf, dan ukuran standar.', 'Tulis pertanyaan', [
      ['Tren poster dan feed 2026', 'Apa tren desain poster promosi & feed Instagram yang sedang populer dan mudah dibaca di tahun 2026?'],
      ['Palet warna untuk produk kuliner', 'Rekomendasikan 3 kombinasi palet warna (beserta kode hex) yang cocok untuk produk makanan/minuman UMKM agar menggugah selera.'],
      ['Jenis logo untuk usaha pemula', 'Jelaskan perbedaan jenis logo (Wordmark, Pictorial, Maskot, Monogram) dan mana yang paling aman untuk usaha pemula.'],
      ['Ukuran Reels, feed, story, dan A4', 'Berapa ukuran resolusi standar untuk Video Reels/TikTok, Feed Instagram, Story, dan Poster Cetak A3/A4 agar tidak pecah atau terpotong?']
    ]],
    brief_builder: ['Ceritakan usaha atau acara Anda. AI menyusunnya jadi brief yang bisa langsung dipakai memesan.', 'Ceritakan usaha Anda', [
      ['Contoh: promo kopi susu', 'Saya ingin membuat promosi untuk usaha baru saya. Tolong buatkan draf brief poster/video lengkap untuk produk kopi susu kekinian target mahasiswa dengan promo grand opening diskon 25%.']
    ]],
    konsultasi: ['Cocokkan kebutuhan dengan paket di katalog, atau tanyakan status lewat kode pesanan.', 'Tulis kebutuhan Anda', [
      ['Paket untuk usaha baru', 'Saya baru membuka usaha dan butuh logo serta konten promosi. Paket mana yang paling cocok dan hemat?']
    ]]
  };

  function aturModeAi(mode) {
    state.modeAi = MODE_AI[mode] ? mode : 'browsing';
    semua('[data-aksi="pilih-mode-ai"]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.mode === state.modeAi)));
    el('ai-mode-teks').textContent = MODE_AI[state.modeAi][0];
    el('input-ai').placeholder = MODE_AI[state.modeAi][1];
    if (!state.riwayatAi.length) gambarUsul();
  }
  function gambarUsul() {
    el('btn-reset-ai').hidden = true;
    el('pesan-ai').innerHTML = '<div class="usul">' + MODE_AI[state.modeAi][2].map((u) => '<button type="button" data-aksi="usul-ai" data-prompt="' + esc(u[1]) + '">' + esc(u[0]) + '</button>').join('') + '</div>';
  }
  function gambarStatusAi() {
    const s = state.ai || {};
    el('ai-status').textContent = s.configured ? 'Tersambung ke ' + (s.supportsWebSearch ? s.providerLabel + ', bisa mencari di web' : (s.modelLabel || s.providerLabel || 'AI')) + '. Jawaban AI bisa keliru, periksa lagi hal yang penting.' : 'Tanya soal warna, huruf, ukuran, atau minta dibuatkan brief.';
    el('ai-belum').hidden = Boolean(s.configured) || !state.katalog;
  }

  function pisahDraf(teks) {
    const m = String(teks || '').match(/\[DRAF_BRIEF\]([\s\S]*?)\[\/DRAF_BRIEF\]/);
    if (!m) return { utama: String(teks || ''), draf: '' };
    return { utama: String(teks).replace(m[0], '\n').trim(), draf: m[1].trim() };
  }
  function dalamBaris(teks) {
    return esc(teks)
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^&\w])(#[0-9a-fA-F]{6})(?![0-9a-fA-F])/g, '$1<span class="warna" style="--w:$2">$2</span>');
  }
  function formatAi(teks) {
    let html = '';
    let daftar = '';
    const tutup = () => { if (daftar) html += '</' + daftar + '>'; daftar = ''; };
    String(teks || '').split(/\r?\n/).forEach((mentah) => {
      const b = mentah.trim();
      if (!b) { if (daftar !== 'ol') tutup(); return; }
      const judul = b.match(/^#{1,6}\s+(.*)$/);
      const poin = b.match(/^[-*•]\s+(.*)$/);
      const angka = b.match(/^\d+[.)]\s+(.*)$/);
      if (judul) { tutup(); html += '<h4>' + dalamBaris(judul[1]) + '</h4>'; return; }
      if (poin || angka) {
        const jenis = poin ? 'ul' : 'ol';
        if (daftar !== jenis) { tutup(); html += '<' + jenis + (angka ? ' start="' + parseInt(b, 10) + '"' : '') + '>'; daftar = jenis; }
        html += '<li>' + dalamBaris((poin || angka)[1]) + '</li>';
        return;
      }
      tutup();
      html += '<p>' + dalamBaris(b) + '</p>';
    });
    tutup();
    return html;
  }

  function tambahPesan(dari, teks, opsi) {
    const area = el('pesan-ai');
    if (area.querySelector('.usul')) area.innerHTML = '';
    el('btn-reset-ai').hidden = false;
    const div = document.createElement('div');
    if (dari === 'user') {
      div.className = 'dari-saya';
      div.textContent = teks;
    } else {
      const o = opsi || {};
      const p = pisahDraf(teks);
      div.className = 'dari-ai';
      let html = '<div class="isi">' + formatAi(p.utama) + '</div>';
      if (p.draf) html += '<div class="draf"><strong>Draf brief</strong>\n' + esc(p.draf) + '</div>';
      const sumber = (o.sources || []).filter((s) => urlAman(s.url));
      if (sumber.length) html += '<div class="sumber"><span class="redup">Sumber</span>' + sumber.map((s) => '<a href="' + esc(urlAman(s.url)) + '" target="_blank" rel="noopener">' + esc(s.title || 'Halaman web') + '</a>').join('') + '</div>';
      if (o.galat) div.innerHTML = '<div class="kabar tolak">' + html + (o.atur ? '<div><button type="button" class="btn garis ringkas" data-aksi="atur-ai">Buka pengaturan AI</button></div>' : '') + '</div>';
      else {
        const no = state.jawabanAi.push(p.draf || teks) - 1;
        div.innerHTML = (o.web ? '<div class="redup kecil">Dijawab dengan pencarian web</div>' : '') + html + '<button type="button" class="btn ringkas' + (p.draf ? '' : ' garis') + '" data-aksi="pakai-jawaban" data-no="' + no + '">' + (p.draf ? 'Pakai brief ini untuk memesan' : 'Salin ke form pesan') + '</button>';
      }
    }
    area.appendChild(div);
    div.scrollIntoView({ block: dari === 'user' ? 'nearest' : 'start' });
    return div;
  }

  function tanyaAi(mentah) {
    const teks = String(mentah || '').trim();
    const btn = el('btn-kirim-ai');
    if (!teks || btn.disabled) return;
    tambahPesan('user', teks);
    state.riwayatAi.push({ sender: 'user', text: teks });
    state.riwayatAi = state.riwayatAi.slice(-10);
    const mikir = document.createElement('div');
    mikir.className = 'berpikir';
    mikir.innerHTML = '<i></i><i></i><span>Mencari jawaban</span>';
    el('pesan-ai').appendChild(mikir);
    sibuk(btn, true, 'Menunggu');
    const gagal = (g, atur) => { mikir.remove(); sibuk(btn, false); tambahPesan('bot', g, { galat: true, atur: atur === true }); };
    panggil('askClearDesignBot', [{ message: teks, taskMode: state.modeAi, history: state.riwayatAi }], (res) => {
      if (res && res.aiStatus) { state.ai = res.aiStatus; gambarStatusAi(); }
      if (!res || !res.ok) { gagal(pesanDari(res, 'AI belum merespons. Coba lagi sebentar.'), Boolean(res && res.needsSetup)); return; }
      mikir.remove();
      sibuk(btn, false);
      tambahPesan('bot', res.reply, { sources: res.sources, web: res.webSearchUsed });
      state.riwayatAi.push({ sender: 'bot', text: res.reply });
    }, gagal);
  }

  function pakaiBrief(teks) {
    if (!teks) return;
    tampilBrief();
    buka('pesan', true);
    let id = 'input-deskripsi';
    if (state.mode === 'Request Khusus') { aturTahap(2); id = 'rk-teks'; }
    const input = el(id);
    input.value = input.value.trim() && input.value.trim() !== teks ? input.value.trim() + '\n\n' + teks : teks;
    bersih(id);
    simpanDraf();
    if (input.maxLength > 0 && input.value.length > input.maxLength) galat(id, 'Brief ini lebih dari ' + input.maxLength.toLocaleString('id-ID') + ' huruf. Ringkas dulu supaya tidak terpotong.');
    input.focus();
    input.scrollIntoView({ block: 'center' });
    roti('Sudah dimasukkan ke brief. Lengkapi sisanya.', 'baik');
  }

  /* ---------- Panel desainer ---------- */

  function bukaPanel() {
    el('desainer-kunci').hidden = true;
    el('desainer-kerja').hidden = false;
    aturTab(state.tab);
  }
  function keluarPanel() {
    state.pin = '';
    state.pesananDesainer = {};
    state.katalogDesainer = null;
    state.pengaturan = null;
    el('input-pin').value = '';
    el('desainer-kerja').hidden = true;
    el('desainer-kunci').hidden = false;
  }
  function aturTab(tab) {
    state.tab = tab;
    semua('[data-aksi="tab-desainer"]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
    semua('[data-tab-isi]').forEach((d) => { d.hidden = d.dataset.tabIsi !== tab; });
    if (tab === 'orders') muatPesanan(false); else muatPengelolaan(false);
  }

  function muatPesanan(paksa) {
    const kunci = state.cariPesanan + '|' + state.statusPesanan + '|' + state.offset;
    if (!paksa && state.pesananDesainer[kunci]) { gambarPesanan(state.pesananDesainer[kunci]); return; }
    const isiTabel = el('isi-pesanan');
    const kabar = (t) => { isiTabel.innerHTML = '<tr><td colspan="7" class="redup" style="padding:28px 0">' + esc(t) + '</td></tr>'; };
    kabar('Memuat pesanan');
    panggil('getOrdersForDesigner', [{ pin: state.pin, keyword: state.cariPesanan, status: state.statusPesanan, limit: state.batas, offset: state.offset }], (res) => {
      if (!res || !res.ok) {
        if (res && res.unauthorized) keluarPanel();
        kabar(pesanDari(res, 'Daftar pesanan gagal dimuat.'));
        roti(pesanDari(res, 'Daftar pesanan gagal dimuat.'), 'galat-roti');
        return;
      }
      state.pesananDesainer[kunci] = res;
      gambarPesanan(res);
    }, kabar);
  }

  function gambarPesanan(res) {
    const s = res.summary || {};
    el('angka-desainer').innerHTML = [
      ['Semua', 'Semua pesanan', s.total], ['Menunggu Penawaran', 'Perlu penawaran', s.menungguPenawaran], ['Menunggu Pembayaran', 'Belum dibayar', s.menungguPembayaran], ['Menunggu Pemeriksaan', 'Periksa bayar', s.menungguPemeriksaan],
      ['Sedang Dikerjakan', 'Dikerjakan', s.sedangDikerjakan], ['Menunggu Tinjauan', 'Ditinjau pelanggan', s.menungguTinjauan], ['Semua Revisi', 'Revisi masuk', s.revisiDiajukan], ['Selesai', 'Selesai', s.selesai]
    ].map((m) => '<button type="button" data-aksi="saring-angka" data-status="' + m[0] + '" aria-pressed="' + (state.statusPesanan === m[0]) + '"><strong>' + esc(m[2] || 0) + '</strong><span>' + m[1] + '</span></button>').join('');
    el('saring-status').value = state.statusPesanan;

    const item = res.items || [];
    el('isi-pesanan').innerHTML = item.length ? item.map((o) =>
      '<tr><td><strong>' + esc(o.kodePesanan) + '</strong><div class="redup kecil">' + esc(waktu(o.tanggalPesan)) + '</div></td>' +
      '<td data-l="Pelanggan"><div>' + esc(o.namaPelanggan) + '<div class="redup kecil">' + esc(o.noWhatsApp) + '</div></div></td>' +
      '<td data-l="Layanan"><div>' + esc(o.tipePesanan === 'Request Khusus' ? o.jenisDesain : o.namaPaket) + '<div class="redup kecil">' + esc(o.tipePesanan === 'Request Khusus' ? 'Request khusus' : o.jenisDesain) + '</div></div></td>' +
      '<td data-l="Biaya" style="white-space:nowrap">' + esc(o.totalHarga > 0 ? rupiah(o.totalHarga) : 'Belum ada') + '</td>' +
      '<td data-l="Revisi">' + (o.statusPesanan === 'Menunggu Penawaran' ? 'Belum ada' : paketTetap(o) ? 'Garansi ' + esc(o.revisiTerpakai) + '/1' : esc(o.revisiTerpakai) + '/' + esc(o.jatahRevisiMaks)) + '</td>' +
      '<td data-l="Status"><div>' + lencana(o.statusPesanan) + '</div></td>' +
      '<td><button type="button" class="btn garis ringkas" data-aksi="kelola" data-kode="' + esc(o.kodePesanan) + '" aria-label="Kelola ' + esc(o.kodePesanan) + '">Kelola</button></td></tr>').join('')
      : '<tr><td colspan="7" class="redup" style="padding:28px 0">Tidak ada pesanan yang cocok.</td></tr>';
    const total = res.totalFiltered || 0;
    el('info-halaman').textContent = total ? (res.offset + 1) + '–' + (res.offset + item.length) + ' dari ' + total + ' pesanan' : '0 pesanan';
    el('btn-sebelum').disabled = res.offset <= 0;
    el('btn-sesudah').disabled = !res.hasMore;
  }

  function kelola(kode) {
    bukaDialog('Pesanan ' + kode, '<div class="kosong">Memuat rincian dan gambar</div>');
    state.unggahan.pratinjau = '';
    const gagal = (t) => { el('dlg-isi').innerHTML = '<div class="kosong">' + esc(t) + '</div>'; };
    panggil('getDesignerOrderDetail', [state.pin, kode], (res) => {
      if (!res || !res.ok) { gagal(pesanDari(res, 'Rincian gagal dimuat.')); return; }
      const o = res.order;
      const gbr = (label, src, kosong) => '<div><strong>' + label + '</strong>' + (tombolGambar(src, label + ' ' + o.kodePesanan) || '<div class="belum">' + kosong + '</div>') + '</div>';
      const wa = urlWa(o.noWhatsApp, 'Halo ' + o.namaPelanggan + ', kami dari ClearDesign menginformasikan progres pesanan ' + o.kodePesanan + ' (' + o.jenisDesain + ').');
      const pilihan = Object.keys(STATUS).map((s) => '<option' + (s === o.statusPesanan ? ' selected' : '') + '>' + esc(s) + '</option>').join('');
      el('dlg-isi').innerHTML =
        '<div class="antara">' + lencana(o.statusPesanan) + '<div class="baris">' +
        (o.statusPesanan === 'Menunggu Pemeriksaan' ? '<button type="button" class="btn setuju ringkas" id="btn-verifikasi">Bayar sudah benar, kerjakan</button><button type="button" class="btn garis ringkas" id="btn-tolak-bukti">Minta bukti baru</button>' : '') +
        (wa ? '<a class="btn garis ringkas" href="' + esc(wa) + '" target="_blank" rel="noopener">Chat pelanggan</a>' : '') + '</div></div>' +
        '<dl class="rinci">' + baris('Pelanggan', o.namaPelanggan + '\n' + o.noWhatsApp) + baris(o.tipePesanan, o.jenisDesain + ', ' + o.namaPaket) + baris('Dipesan', waktu(o.tanggalPesan)) + (o.terakhirDiperbarui ? baris('Diperbarui', waktu(o.terakhirDiperbarui)) : '') + '</dl>' +
        '<div><h3>Brief</h3><p style="margin-top:6px;white-space:pre-line;overflow-wrap:anywhere">' + esc(o.deskripsiKebutuhan) + '</p>' + (o.detailTambahan ? '<p class="redup" style="margin-top:8px;white-space:pre-line;overflow-wrap:anywhere">' + esc(o.detailTambahan) + '</p>' : '') + '</div>' +
        '<div class="gambar-tiga">' + gbr('Referensi', res.referenceImage, 'Tidak ada') + gbr('Bukti transfer', res.paymentProofImage, 'Belum ada') + gbr('Pratinjau', res.previewImage, 'Belum ada') + '</div>' +
        '<form class="form" id="form-kelola" style="gap:16px;border-top:2px solid var(--tinta);padding-top:18px"><h3>Perbarui pesanan</h3>' +
        '<div class="dua"><div><label class="kolom-label" for="upd-harga">Total harga (Rp)</label><input class="kolom" type="number" inputmode="numeric" min="0" id="upd-harga" value="' + esc(o.totalHarga) + '"></div>' +
        '<div><label class="kolom-label" for="upd-revisi">Jatah revisi</label><input class="kolom" type="number" inputmode="numeric" min="0" id="upd-revisi" value="' + esc(o.jatahRevisiMaks) + '"></div></div>' +
        '<div><label class="kolom-label" for="upd-status">Status</label><select class="kolom" id="upd-status">' + pilihan + '</select></div>' +
        '<div><span class="kolom-label">Gambar pratinjau <small>(opsional)</small></span><div data-unggah="pratinjau" data-teks="Pilih gambar pratinjau" data-alt="Pratinjau baru"></div></div>' +
        '<div><label class="kolom-label" for="upd-video">Tautan pratinjau video <small>(opsional)</small></label><input class="kolom" type="url" id="upd-video" value="' + esc(o.tautanPratinjauVideo || '') + '" placeholder="Google Drive atau YouTube"></div>' +
        '<div><label class="kolom-label" for="upd-catatan">Catatan untuk pelanggan</label><textarea class="kolom" id="upd-catatan" maxlength="1500" placeholder="Rincian penawaran atau catatan pratinjau">' + esc(o.catatanDesainer) + '</textarea></div>' +
        '<button type="submit" class="btn penuh" id="btn-simpan-pesanan">Simpan perubahan</button></form>' +
        '<div><h3>Riwayat</h3>' + gambarRiwayat(res.history || [], o.kodePesanan) + '</div>';

      pasangUnggah(el('dlg-isi').querySelector('[data-unggah]'), (data) => {
        if (data && el('upd-status').value !== 'Selesai') el('upd-status').value = 'Menunggu Tinjauan';
      });
      const selesai = (teks) => { lupakan(o.kodePesanan); el('dlg').close(); roti(teks, 'baik'); muatPesanan(true); };
      const tolak = el('btn-tolak-bukti');
      if (tolak) tolak.addEventListener('click', () => {
        el('upd-status').value = 'Menunggu Pembayaran';
        el('upd-catatan').value = 'Bukti transfer belum bisa kami terima karena ';
        el('btn-simpan-pesanan').textContent = 'Kirim permintaan bukti baru';
        el('upd-catatan').focus();
        el('upd-catatan').scrollIntoView({ block: 'center' });
      });
      if (o.statusPesanan === 'Menunggu Penawaran') el('upd-harga').addEventListener('input', () => {
        const harga = parseInt(el('upd-harga').value, 10) || 0;
        el('upd-status').value = harga > 0 ? 'Menunggu Pembayaran' : 'Menunggu Penawaran';
        el('btn-simpan-pesanan').textContent = harga > 0 ? 'Kirim penawaran ' + rupiah(harga) : 'Simpan perubahan';
      });
      const verif = el('btn-verifikasi');
      if (verif) verif.addEventListener('click', () => kirim(verif, 'Menyimpan', 'designerUpdateOrder', [{
        pin: state.pin, kodePesanan: o.kodePesanan, statusPesanan: 'Sedang Dikerjakan',
        catatanDesainer: 'Pembayaran telah diverifikasi. Pesanan sedang dikerjakan.', previewDataUrl: '', tautanPratinjauVideo: o.tautanPratinjauVideo || ''
      }], 'Verifikasi gagal.', () => selesai('Pembayaran diverifikasi. Status menjadi Sedang Dikerjakan.')));
      el('form-kelola').addEventListener('submit', (e) => {
        e.preventDefault();
        kirim(el('btn-simpan-pesanan'), 'Menyimpan', 'designerUpdateOrder', [{
          pin: state.pin, kodePesanan: o.kodePesanan, totalHarga: el('upd-harga').value, jatahRevisiMaks: el('upd-revisi').value, statusPesanan: el('upd-status').value,
          tautanPratinjauVideo: isi('upd-video'), catatanDesainer: isi('upd-catatan'), previewDataUrl: state.unggahan.pratinjau || ''
        }], 'Perubahan gagal disimpan.', (r) => selesai(pesanDari(r, 'Perubahan tersimpan.')));
      });
    }, gagal);
  }

  function muatPengelolaan(paksa) {
    if (!paksa && state.katalogDesainer && state.pengaturan) { gambarPengelolaan(); return; }
    panggil('getDesignerCatalogAndSettings', [state.pin], (res) => {
      if (!res || !res.ok) {
        if (res && res.unauthorized) keluarPanel();
        roti(pesanDari(res, 'Katalog dan pengaturan gagal dimuat.'), 'galat-roti');
        return;
      }
      state.katalogDesainer = res.catalog || [];
      state.pengaturan = res.settings || {};
      gambarPengelolaan();
    }, (g) => roti(g, 'galat-roti'));
  }
  function gambarPengelolaan() {
    el('isi-katalog').innerHTML = state.katalogDesainer.map((p) =>
      '<tr><td><strong>' + esc(p.namaPaket) + '</strong><div class="redup kecil">' + esc(p.jenisDesain) + ', ' + esc(p.kodePaket) + '</div></td>' +
      '<td data-l="Harga"><div>' + esc(rupiah(p.harga)) + '<div class="redup kecil">' + esc(p.estimasiHari) + ' hari kerja</div></div></td>' +
      '<td data-l="Status"><div><span class="status ' + (p.statusAktif === 'Aktif' ? 'selesai' : '') + '">' + esc(p.statusAktif) + '</span></div></td>' +
      '<td><button type="button" class="btn garis ringkas" data-aksi="ubah-paket" data-kode="' + esc(p.kodePaket) + '" aria-label="Ubah ' + esc(p.namaPaket) + '">Ubah</button></td></tr>').join('') || '<tr><td colspan="4" class="redup">Belum ada paket. Tambahkan lewat formulir.</td></tr>';
    el('daftar-jenis').innerHTML = daftarJenis(state.katalogDesainer).map((j) => '<option value="' + esc(j) + '">').join('');
    const s = state.pengaturan;
    el('set-bank').value = s.bank || '';
    el('set-norek').value = s.noRekening || '';
    el('set-namarek').value = s.namaRekening || '';
    el('set-wa').value = s.waDesainer || '';
    el('set-penyedia').value = s.aiProvider || 'gemini';
    el('ket-gemini').textContent = s.hasGeminiKey ? '(sudah tersimpan, isi hanya untuk mengganti)' : '(belum diisi)';
    el('ket-groq').textContent = s.hasGroqKey ? '(sudah tersimpan, isi hanya untuk mengganti)' : '(belum diisi)';
    const a = state.aiHosting ? state.ai : (s.aiStatus || {});
    el('ai-kunci').hidden = Boolean(state.aiHosting);
    el('ai-hosting').hidden = !state.aiHosting;
    el('set-ai-status').textContent = a.configured ? 'Tersambung, ' + (a.modelLabel || a.providerLabel) : 'Belum tersambung';
    el('set-ai-status').className = 'status' + (a.configured ? ' selesai' : '');
  }

  function paketBaru() {
    el('form-katalog').reset();
    el('pkg-kode').value = '';
    el('pkg-judul').textContent = 'Tambah paket';
  }
  function ubahPaket(kode) {
    const p = (state.katalogDesainer || []).find((x) => x.kodePaket === kode);
    if (!p) return;
    el('pkg-judul').textContent = 'Ubah ' + p.kodePaket;
    el('pkg-kode').value = p.kodePaket;
    el('pkg-jenis').value = p.jenisDesain;
    el('pkg-nama').value = p.namaPaket;
    el('pkg-harga').value = p.harga;
    el('pkg-hari').value = p.estimasiHari;
    el('pkg-status').value = p.statusAktif;
    el('pkg-fasilitas').value = p.fasilitasText;
    el('form-katalog').scrollIntoView({ block: 'nearest' });
    el('pkg-nama').focus();
  }
  function simpanPaket(e) {
    e.preventDefault();
    kirim(el('btn-simpan-paket'), 'Menyimpan', 'saveDesignerPackage', [{
      pin: state.pin, kodePaket: el('pkg-kode').value, jenisDesain: isi('pkg-jenis'), namaPaket: isi('pkg-nama'), harga: el('pkg-harga').value,
      estimasiHari: el('pkg-hari').value, jatahRevisi: '0', statusAktif: el('pkg-status').value, fasilitasText: isi('pkg-fasilitas')
    }], 'Paket gagal disimpan.', (res) => {
      roti(pesanDari(res, 'Paket tersimpan.'), 'baik');
      paketBaru();
      muatPengelolaan(true);
      muatKatalog();
    });
  }
  function simpanPengaturan(e) {
    e.preventDefault();
    const baru = isi('set-pin-baru');
    const ulang = isi('set-pin-ulang');
    if (baru && !periksa([['set-pin-baru', baru.length >= 4, 'PIN minimal 4 karakter.'], ['set-pin-ulang', baru === ulang, 'PIN tidak sama dengan yang di sebelahnya.']])) return;
    kirim(el('btn-simpan-pengaturan'), 'Menyimpan', 'saveDesignerSettings', [{
      pin: state.pin, bank: isi('set-bank'), noRekening: isi('set-norek'), namaRekening: isi('set-namarek'), waDesainer: isi('set-wa'),
      newPin: baru, confirmNewPin: ulang, aiProvider: el('set-penyedia').value,
      geminiApiKey: isi('set-gemini'), clearGeminiKey: el('hapus-gemini').checked, groqApiKey: isi('set-groq'), clearGroqKey: el('hapus-groq').checked
    }], 'Pengaturan gagal disimpan.', (res) => {
      if (res.pinChanged && baru) state.pin = baru;
      ['set-pin-baru', 'set-pin-ulang', 'set-gemini', 'set-groq'].forEach((id) => { el(id).value = ''; el(id).type = 'password'; });
      el('hapus-gemini').checked = false;
      el('hapus-groq').checked = false;
      if (res.aiStatus && !state.aiHosting) { state.ai = res.aiStatus; gambarStatusAi(); }
      roti(pesanDari(res, 'Pengaturan tersimpan.'), 'baik');
      muatPengelolaan(true);
      muatKatalog();
    });
  }
  function tesAi() {
    const btn = el('btn-tes-ai');
    const out = el('hasil-tes-ai');
    const penyedia = el('set-penyedia').value;
    const tulis = (t, warna) => { out.textContent = t; out.style.color = 'var(--' + warna + ')'; };
    sibuk(btn, true, 'Menguji');
    tulis('', 'tinta');
    if (state.aiHosting) {
      panggil('askClearDesignBot', [{ message: 'Jawab dengan satu kalimat pendek bahwa sambungan AI ClearDesign sudah aktif.', taskMode: 'brief_builder', history: [] }], (res) => {
        sibuk(btn, false);
        if (!res || !res.ok) { tulis(pesanDari(res, 'Sambungan gagal.'), 'merah'); return; }
        tulis('Sambungan AI di Vercel berhasil.', 'hijau');
      }, (g) => { sibuk(btn, false); tulis(g, 'merah'); });
      return;
    }
    panggil('testAiConnection', [{ pin: state.pin, provider: penyedia, apiKey: isi(penyedia === 'groq' ? 'set-groq' : 'set-gemini') }], (res) => {
      sibuk(btn, false);
      if (!res || !res.ok) { tulis(pesanDari(res, 'Sambungan gagal.'), 'merah'); return; }
      tulis(res.message + (res.sampleReply ? ' Jawaban: ' + res.sampleReply : ''), 'hijau');
    }, (g) => { sibuk(btn, false); tulis(g, 'merah'); });
  }

  /* ---------- Aksi klik ---------- */

  const AKSI = {
    'buka': (d) => { if (d.view === 'pesan' && state.view === 'pesan') tampilBrief(); buka(d.view); },
    'buka-bab': (d) => { buka('beranda', true); bukaBab(d.bab, true); },
    'bab': (d) => bukaBab(d.bab, true),
    'format': (d) => pilihFormat(d.format),
    'buka-kategori': (d) => { state.kategori = d.kategori; state.kataKunci = ''; el('input-cari').value = ''; gambarKatalog(); buka('katalog'); },
    'saring': (d) => { state.kategori = d.kategori; gambarKatalog(); },
    'hapus-saring': () => { state.kategori = 'Semua'; state.kataKunci = ''; el('input-cari').value = ''; gambarKatalog(); },
    'request-khusus': () => { tampilBrief(); aturMode('Request Khusus'); buka('pesan'); },
    'mode-pesan': (d) => aturMode(d.mode),
    'pilih-paket': (d) => { tampilBrief(); state.kodePaket = d.kode; gambarPilihanPaket(); aturMode('Paket Standar'); buka('pesan'); },
    'isi': (d) => { el(d.ke).value = d.nilai; bersih(d.ke); simpanDraf(); gambarNota(); },
    'tahap': (d) => { aturTahap(d.ke); el('form-khusus').scrollIntoView(); },
    'tahap-lanjut': (d) => { if (periksaTahap(parseInt(d.ke, 10) - 1)) { aturTahap(d.ke); el('form-khusus').scrollIntoView(); } },
    'lacak-kode': (d) => lacak(d.kode, false),
    'lacak-ulang': () => lacak(state.pesananLacak.order.kodePesanan, true),
    'bayar-lacak': () => { const p = state.pesananLacak; buka('pesan', true); tampilBayar(p.order, p.paymentInfo); },
    'perbesar': (d, t) => perbesar(t.querySelector('img').src, d.judul),
    'tutup': (d, t) => t.closest('dialog').close(),
    'mode-ai': (d) => { aturModeAi(d.mode); buka('ai'); el('input-ai').focus(); },
    'pilih-mode-ai': (d) => aturModeAi(d.mode),
    'tanya-ai': (d) => { aturModeAi(d.mode); buka('ai', true); tanyaAi(d.prompt); },
    'usul-ai': (d) => tanyaAi(d.prompt),
    'pakai-jawaban': (d) => pakaiBrief(state.jawabanAi[parseInt(d.no, 10)]),
    'pakai-gaya': (d) => pakaiBrief(d.gaya),
    'intip': (d) => { const i = el(d.ke); i.type = i.type === 'password' ? 'text' : 'password'; },
    'tab-desainer': (d) => aturTab(d.tab),
    'saring-angka': (d) => { state.statusPesanan = d.status; state.offset = 0; muatPesanan(false); },
    'kelola': (d) => kelola(d.kode),
    'ubah-paket': (d) => ubahPaket(d.kode),
    'banding': (d, t) => tampilBanding(d.revisi, t),
    'buka-versi': (d, t) => { sibuk(t, true, 'Membuka gambar'); ambilVersi(d.kode, d.revisi, (g) => { sibuk(t, false); perbesar(g, d.judul); }, (g) => { sibuk(t, false); roti(g, 'galat-roti'); }); },
    'atur-ai': () => { state.tab = 'settings'; buka('desainer'); }
  };
  /* Aksi yang memindahkan halaman atau panel, jadi dibungkus View Transition. */
  const PINDAH = ['buka', 'buka-bab', 'bab', 'buka-kategori', 'saring', 'request-khusus', 'mode-pesan', 'pilih-paket', 'tahap', 'tahap-lanjut', 'bayar-lacak', 'mode-ai', 'tanya-ai', 'pakai-jawaban', 'pakai-gaya', 'tab-desainer', 'atur-ai'];
  function tujuanAksi(aksi, d) {
    if (aksi === 'buka') return d.view;
    return { 'buka-bab': 'beranda', 'buka-kategori': 'katalog', 'request-khusus': 'pesan', 'pilih-paket': 'pesan', 'bayar-lacak': 'pesan', 'mode-ai': 'ai', 'tanya-ai': 'ai', 'pakai-jawaban': 'pesan', 'pakai-gaya': 'pesan', 'atur-ai': 'desainer' }[aksi] || state.view;
  }
  function jalankan(t) {
    const aksi = t.dataset.aksi;
    if (!AKSI[aksi]) return;
    if (PINDAH.indexOf(aksi) === -1) { AKSI[aksi](t.dataset, t); return; }
    const tuju = tujuanAksi(aksi, t.dataset);
    /* Kartu paket yang ditekan berubah menjadi nota pesanan. */
    const kartu = aksi === 'pilih-paket' ? t.closest('.paket') : null;
    if (kartu) kartu.style.viewTransitionName = 'nota';
    transisi(() => { if (kartu) kartu.style.viewTransitionName = ''; AKSI[aksi](t.dataset, t); }, tuju === state.view ? 'tetap' : arahKe(tuju));
    if (kartu && (!document.startViewTransition || akar.dataset.ringan || kurangiGerak.matches)) kartu.style.viewTransitionName = '';
  }

  /* ---------- Mulai ---------- */

  function mulai() {
    document.addEventListener('click', (e) => {
      const t = e.target.closest('[data-aksi]');
      if (t) jalankan(t);
    });
    semua('dialog').forEach((d) => {
      d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
      d.addEventListener('close', () => document.body.appendChild(el('roti')));
    });
    semua('[role="tablist"]').forEach((l) => l.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const tab = semua('[role="tab"]', l);
      const baru = tab[(tab.indexOf(document.activeElement) + (e.key === 'ArrowRight' ? 1 : tab.length - 1)) % tab.length];
      baru.focus();
      baru.click();
    }));

    muatDraf();
    hitungHuruf();
    pasangCekKeluar();
    tandaiTema();
    el('btn-tema').addEventListener('click', gantiTema);
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', tandaiTema);
    new MutationObserver(tandaiTema).observe(akar, { attributes: true, attributeFilter: ['data-theme'] });
    el('form-lacak-cepat').addEventListener('submit', (e) => {
      e.preventDefault();
      const kode = isi('input-kode-cepat');
      transisi(() => { buka('lacak'); lacak(kode, true); }, 'maju');
    });
    semua('[data-unggah]').forEach((w) => pasangUnggah(w, () => { if (state.tahap === 4) gambarTinjauan(); }));

    el('form-cari').addEventListener('submit', (e) => { e.preventDefault(); state.kataKunci = isi('input-cari'); state.kategori = 'Semua'; gambarKatalog(); });
    el('input-cari').addEventListener('input', () => { state.kataKunci = isi('input-cari'); if (state.kataKunci) state.kategori = 'Semua'; if (state.katalog) gambarKatalog(); });
    el('btn-muat-katalog').addEventListener('click', () => muatKatalog(el('btn-muat-katalog')));

    el('pilih-jenis').addEventListener('change', (e) => {
      state.jenis = e.target.value;
      const paket = state.katalog.filter((p) => p.jenisDesain === state.jenis);
      state.kodePaket = paket.length ? paket[0].kodePaket : '';
      el('galat-paket').hidden = true;
      gambarOpsiPaket();
      gambarNota();
    });
    el('pilih-paket').addEventListener('change', (e) => { state.kodePaket = e.target.value; gambarNota(); });
    ['form-paket', 'form-khusus'].forEach((id) => el(id).addEventListener('input', () => { simpanDraf(); if (id === 'form-khusus') gambarNota(); }));
    el('form-paket').addEventListener('submit', kirimPaket);
    el('form-khusus').addEventListener('submit', kirimKhusus);
    el('form-bukti').addEventListener('submit', kirimBukti);
    el('btn-salin-kode').addEventListener('click', () => salin(el('bayar-kode').textContent, 'Kode pesanan disalin.'));
    el('btn-salin-rek').addEventListener('click', () => salin(el('bayar-nomor').textContent, 'Nomor rekening disalin.'));
    el('btn-pesan-lagi').addEventListener('click', () => transisi(() => { tampilBrief(); buka('pesan'); }));
    el('btn-ke-lacak').addEventListener('click', () => transisi(() => { buka('lacak'); lacak(state.pesananBayar.kodePesanan, true); }, 'maju'));
    el('btn-wa-bayar').addEventListener('click', () => {
      const o = state.pesananBayar;
      window.open(urlWa((state.bayar || {}).waDesainer, 'Halo ClearDesign, saya baru mengirim pesanan:\nKode: ' + o.kodePesanan + '\nTipe: ' + o.tipePesanan + '\nNama: ' + o.namaPelanggan + '\nLayanan: ' + o.jenisDesain + ' - ' + o.namaPaket + '\nMohon dicek ya, terima kasih!'), '_blank', 'noopener');
    });
    el('form-lacak').addEventListener('submit', (e) => { e.preventDefault(); lacak(isi('input-kode'), true); });

    const inputAi = el('input-ai');
    const tinggi = () => { inputAi.style.height = 'auto'; inputAi.style.height = Math.min(168, inputAi.scrollHeight + 3) + 'px'; };
    const kirimAi = () => { const t = inputAi.value; if (!t.trim() || el('btn-kirim-ai').disabled) return; inputAi.value = ''; tinggi(); tanyaAi(t); };
    inputAi.addEventListener('input', tinggi);
    inputAi.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); kirimAi(); } });
    el('form-ai').addEventListener('submit', (e) => { e.preventDefault(); kirimAi(); });
    el('btn-reset-ai').addEventListener('click', () => { state.riwayatAi = []; state.jawabanAi = []; gambarUsul(); inputAi.focus(); });

    el('form-pin').addEventListener('submit', (e) => {
      e.preventDefault();
      const pin = isi('input-pin');
      kirim(el('btn-pin'), 'Memeriksa', 'verifyDesignerPin', [pin], 'PIN salah.', () => { state.pin = pin; el('input-pin').value = ''; bukaPanel(); });
    });
    el('btn-keluar').addEventListener('click', keluarPanel);
    el('form-cari-pesanan').addEventListener('submit', (e) => { e.preventDefault(); state.cariPesanan = isi('cari-pesanan'); state.statusPesanan = el('saring-status').value; state.offset = 0; muatPesanan(true); });
    el('saring-status').addEventListener('change', () => { state.statusPesanan = el('saring-status').value; state.offset = 0; muatPesanan(false); });
    el('btn-muat-pesanan').addEventListener('click', () => muatPesanan(true));
    el('btn-sebelum').addEventListener('click', () => { state.offset = Math.max(0, state.offset - state.batas); muatPesanan(false); });
    el('btn-sesudah').addEventListener('click', () => { state.offset += state.batas; muatPesanan(false); });
    el('btn-paket-baru').addEventListener('click', paketBaru);
    el('form-katalog').addEventListener('submit', simpanPaket);
    el('form-pengaturan').addEventListener('submit', simpanPengaturan);
    el('btn-tes-ai').addEventListener('click', tesAi);

    if (!adaGas() && !window.CD_SERVER) {
      el('pemberitahuan').hidden = false;
      if (window.CD_CONTOH) {
        el('pemberitahuan').textContent = window.CD_CONTOH.pemberitahuan;
        el('petunjuk-pin').textContent = window.CD_CONTOH.petunjukPin;
        el('petunjuk-pin').hidden = false;
      }
    }
    buka('beranda', true, true);
    aturModeAi('browsing');
    aturMode('Paket Standar');
    gambarKode();
    gambarStatusAi();
    muatKatalog();
    cekAiHosting().then((ada) => { if (ada) { gambarStatusAi(); if (state.pengaturan) gambarPengelolaan(); } });
    riwayat.pasang();
    jagaKelancaran();
    pasangLuncur();
  }

  /* Mengukur bingkai saat pengunjung menggulir. Kalau tersendat, efek berat dimatikan dan pilihannya diingat tujuh hari. */
  function jagaKelancaran() {
    if (akar.dataset.ringan) return;
    let tersendat = 0;
    let putaran = 0;
    let sibukUkur = false;
    const ukur = () => {
      if (sibukUkur) return;
      sibukUkur = true;
      const jeda = [];
      let lalu = 0;
      const catat = (t) => {
        if (lalu) jeda.push(t - lalu);
        lalu = t;
        if (jeda.length < 24) { requestAnimationFrame(catat); return; }
        sibukUkur = false;
        putaran += 1;
        if (jeda.filter((d) => d > 28).length >= 8) tersendat += 1;
        if (tersendat >= 2) {
          akar.dataset.ringan = 'ya';
          try { localStorage.setItem('cleardesign_ringan_v1', String(Date.now())); } catch (e) { /* penyimpanan peramban ditutup */ }
        }
        if (tersendat >= 2 || putaran >= 12) window.removeEventListener('scroll', ukur);
      };
      requestAnimationFrame(catat);
    };
    setTimeout(() => window.addEventListener('scroll', ukur, { passive: true }), 1500);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mulai);
  else mulai();
})();
