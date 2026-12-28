/* Tinta cair di panggung beranda: satu shader WebGL2, tanpa pustaka.
   Di dalam bingkai tintanya tajam (kaca bening), di luar bingkai terlihat buram (kaca es).
   Gerakannya mereda sendiri beberapa detik setelah interaksi terakhir, lalu berhenti menggambar. */
(function () {
  'use strict';
  const kanvas = document.getElementById('tinta');
  const papan = document.getElementById('papan');
  const akar = document.documentElement;
  if (!kanvas || !papan || akar.dataset.ringan) return;
  const gl = kanvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'low-power' });
  if (!gl) return;

  const VERT = [
    '#version 300 es',
    'void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }'
  ].join('\n');

  const FRAG = [
    '#version 300 es',
    'precision highp float;',
    'uniform vec2 uUkuran; uniform vec4 uLensa; uniform float uH; uniform float uWaktu; uniform float uGelap; uniform vec3 uMuka;',
    'uniform vec4 uTinta[3]; uniform vec3 uTetes[3];',
    'out vec4 hasil;',
    'float acak(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }',
    'float kotak(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }',
    'float lebur(float a, float b, float k){ float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }',
    'float jarak(int i, vec2 p){',
    '  vec4 t = uTinta[i]; vec2 q = p - t.xy; float s = atan(q.y, q.x); float f = float(i) * 2.1;',
    '  float r = t.z * (1.0 + t.w * (0.055 * sin(s * 2.0 + uWaktu * 0.9 + f) + 0.035 * sin(s * 3.0 - uWaktu * 1.2 + f * 1.7) + 0.02 * sin(s * 5.0 + uWaktu * 0.7 - f)));',
    '  float d = length(q) - r;',
    '  vec3 m = uTetes[i];',
    '  if (m.z > 0.001) d = lebur(d, length(p - m.xy) - m.z, 0.16);',
    '  return d;',
    '}',
    'const vec3 C = vec3(0.0, 0.663, 0.878); const vec3 M = vec3(1.0, 0.184, 0.545); const vec3 Y = vec3(1.0, 0.878, 0.29);',
    'vec3 warna(int i){ return i == 0 ? C : (i == 1 ? M : Y); }',
    'void main(){',
    '  vec2 px = vec2(gl_FragCoord.x, uUkuran.y - gl_FragCoord.y);',
    '  vec2 r = px - uLensa.xy;',
    '  float tepi = kotak(r, uLensa.zw, uH * 0.012);',
    '  vec2 p = r / uH;',
    '  float dalam = clamp(0.5 - tepi, 0.0, 1.0);',
    '  float dekat = clamp(1.0 + tepi / (uH * 0.045), 0.0, 1.0);',
    '  vec2 bias = normalize(r / uLensa.zw + 1e-4) * dekat * dekat * 0.016;',
    '  float aa = 1.2 / uH;',
    '  vec3 tajam = vec3(1.0); vec3 buram = vec3(1.0); vec3 cahaya = vec3(0.0);',
    '  for (int i = 0; i < 3; i++) {',
    '    float d = jarak(i, p - bias);',
    '    tajam *= mix(vec3(1.0), warna(i), smoothstep(aa, -aa, d));',
    '    float e = jarak(i, p);',
    '    float k = smoothstep(0.5, -0.32, e);',
    '    buram *= mix(vec3(1.0), warna(i), k * 0.62);',
    '    cahaya += warna(i) * warna(i) * k * k * 0.5;',
    '  }',
    '  vec3 luar = mix(uMuka * buram, uMuka + cahaya * 0.8, uGelap);',
    '  float bayang = exp(-max(kotak(r - vec2(0.0, uH * 0.035), uLensa.zw, uH * 0.02), 0.0) / (uH * 0.07));',
    '  luar *= 1.0 - bayang * mix(0.13, 0.5, uGelap);',
    '  luar += (acak(gl_FragCoord.xy) - 0.5) * 0.028;',
    '  float kilap = smoothstep(uH * 0.012, 0.0, abs(tepi + uH * 0.006)) * (0.35 + 0.65 * clamp(-r.y / uLensa.w, 0.0, 1.0));',
    '  tajam = mix(tajam, vec3(1.0), kilap * 0.5);',
    '  hasil = vec4(mix(luar, tajam, dalam), 1.0);',
    '}'
  ].join('\n');

  function rakit(jenis, sumber) {
    const s = gl.createShader(jenis);
    gl.shaderSource(s, sumber);
    gl.compileShader(s);
    return s;
  }
  const prog = gl.createProgram();
  gl.attachShader(prog, rakit(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, rakit(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
  gl.useProgram(prog);
  gl.bindVertexArray(gl.createVertexArray());
  const u = {};
  ['uUkuran', 'uLensa', 'uH', 'uWaktu', 'uGelap', 'uMuka', 'uTinta', 'uTetes'].forEach((n) => { u[n] = gl.getUniformLocation(prog, n); });

  /* x, y, jari-jari (satuan tinggi bingkai, dari titik tengah), kelenturan tepi */
  const SUSUNAN = {
    poster: [[-0.135, -0.30, 0.34, 1], [0.225, -0.03, 0.245, 1], [-0.10, 0.40, 0.39, 0.8]],
    logo: [[-0.10, -0.045, 0.155, 0.35], [0.10, -0.045, 0.155, 0.35], [0, -0.205, 0.155, 0.35]],
    feed: [[0.31, 0.40, 0.30, 1], [0.0, -0.41, 0.53, 0.6], [-0.09, 0.31, 0.15, 1]],
    video: [[0, -0.2, 1.0, 0.2], [0, 0.46, 0.5, 0.8], [0.12, -0.31, 0.12, 1]]
  };

  const diam = matchMedia('(prefers-reduced-motion: reduce)');
  const kini = SUSUNAN[papan.dataset.format].map((t) => t.slice());
  const laju = kini.map(() => [0, 0, 0, 0]);
  const tetes = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  const penunjuk = { x: 0, y: 0, ada: false };
  let waktu = 4;
  let tenaga = 1;
  let sibukSampai = 0;
  let lalu = 0;
  let jalan = 0;
  let terlihat = true;
  let rasio = 1;
  let batasRasio = 1.5;
  let lambat = 0;
  let menggulir = 0;
  let muka = null;
  let tinggi = 0;

  function warnaMuka() {
    const c = getComputedStyle(kanvas.parentNode).backgroundColor.match(/[\d.]+/g) || [250, 241, 246];
    return [c[0] / 255, c[1] / 255, c[2] / 255];
  }

  function gambar(dt) {
    const k = kanvas.getBoundingClientRect();
    const b = papan.getBoundingClientRect();
    if (!k.width || !b.width) return false;
    const skala = kanvas.width / k.width;
    const H = tinggi || (tinggi = parseFloat(getComputedStyle(papan).getPropertyValue('--ph')) || 1);
    const satuan = papan.offsetHeight / H;
    const tuju = SUSUNAN[papan.dataset.format];
    let gerak = 0;
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 4; j++) {
        if (diam.matches) { kini[i][j] = tuju[i][j]; continue; }
        laju[i][j] += ((tuju[i][j] - kini[i][j]) * 90 - laju[i][j] * 13) * dt;
        kini[i][j] += laju[i][j] * dt;
        gerak += Math.abs(laju[i][j]) + Math.abs(tuju[i][j] - kini[i][j]);
      }
      const ikut = 1 - Math.exp(-dt * (9 - i * 2.4));
      tetes[i][0] += (penunjuk.x - tetes[i][0]) * ikut;
      tetes[i][1] += (penunjuk.y - tetes[i][1]) * ikut;
      tetes[i][2] += ((penunjuk.ada && !diam.matches ? 0.075 - i * 0.012 : 0) - tetes[i][2]) * (1 - Math.exp(-dt * 5));
      gerak += tetes[i][2] + Math.abs(penunjuk.x - tetes[i][0]) * tetes[i][2];
    }
    /* Skala gulir membuat ukuran tampil berbeda dari ukuran tata letak, jadi semua dibaca dari kotak yang sama. */
    const susut = b.height / papan.offsetHeight;
    gl.viewport(0, 0, kanvas.width, kanvas.height);
    gl.uniform2f(u.uUkuran, kanvas.width, kanvas.height);
    gl.uniform4f(u.uLensa, (b.left + b.width / 2 - k.left) * skala, (b.top + b.height / 2 - k.top) * skala, b.width / 2 * skala, b.height / 2 * skala);
    gl.uniform1f(u.uH, satuan * susut * skala);
    gl.uniform1f(u.uWaktu, waktu);
    gl.uniform1f(u.uGelap, document.documentElement.dataset.gelap === 'ya' ? 1 : 0);
    gl.uniform3fv(u.uMuka, muka || (muka = warnaMuka()));
    gl.uniform4fv(u.uTinta, kini.flat());
    gl.uniform3fv(u.uTetes, tetes.flat());
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return gerak > 0.004;
  }

  function putaran(t) {
    jalan = 0;
    /* Selama digulir, tinta diam supaya semua tenaga dipakai untuk gulir. */
    if (t < menggulir) { lalu = 0; jalan = requestAnimationFrame(putaran); return; }
    if (lalu) lambat = t - lalu > 26 ? lambat + 1 : Math.max(0, lambat - 0.5);
    if (lambat > 10) { lambat = 0; if (batasRasio <= 0.6) { berhenti(); return; } batasRasio = batasRasio > 1 ? 1 : 0.6; ukuran(); }
    const dt = Math.min(0.033, lalu ? (t - lalu) / 1000 : 0.016);
    lalu = t;
    if (t > sibukSampai) tenaga *= Math.exp(-dt * 1.1);
    waktu += dt * tenaga;
    const gerak = gambar(dt);
    if (terlihat && !document.hidden && !diam.matches && (gerak || tenaga > 0.02)) jalan = requestAnimationFrame(putaran);
    else lalu = 0;
  }
  function bangun(lama) {
    if (kanvas.hidden) return;
    tenaga = 1;
    sibukSampai = Math.max(sibukSampai, performance.now() + (lama || 1200));
    if (!jalan) jalan = requestAnimationFrame(putaran);
  }

  function berhenti() {
    terlihat = false;
    akar.classList.remove('ada-gl');
    kanvas.hidden = true;
  }
  function ukuran() {
    rasio = Math.min(window.devicePixelRatio || 1, batasRasio);
    kanvas.width = Math.max(1, Math.round(kanvas.clientWidth * rasio));
    kanvas.height = Math.max(1, Math.round(kanvas.clientHeight * rasio));
    bangun();
  }
  new ResizeObserver(ukuran).observe(kanvas);
  window.addEventListener('scroll', () => { menggulir = performance.now() + 120; }, { passive: true });
  new MutationObserver(() => { if (akar.dataset.ringan) berhenti(); }).observe(akar, { attributes: true, attributeFilter: ['data-ringan'] });
  new IntersectionObserver((e) => { terlihat = e[e.length - 1].isIntersecting; if (terlihat) bangun(400); }).observe(kanvas);
  new MutationObserver(() => { tinggi = 0; bangun(1600); }).observe(papan, { attributes: true, attributeFilter: ['data-format'] });
  new MutationObserver(() => { muka = null; bangun(700); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-gelap', 'data-theme'] });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) bangun(400); });
  diam.addEventListener('change', () => bangun());

  const area = kanvas.parentNode;
  function arah(e) {
    const b = papan.getBoundingClientRect();
    const satuan = b.height / (parseFloat(getComputedStyle(papan).getPropertyValue('--ph')) || 1);
    const x = (e.clientX - b.left - b.width / 2) / satuan;
    const y = (e.clientY - b.top - b.height / 2) / satuan;
    if (!penunjuk.ada) tetes.forEach((t) => { t[0] = x; t[1] = y; });
    penunjuk.x = x;
    penunjuk.y = y;
    penunjuk.ada = true;
    bangun(900);
  }
  area.addEventListener('pointermove', arah, { passive: true });
  area.addEventListener('pointerdown', arah, { passive: true });
  ['pointerleave', 'pointercancel'].forEach((n) => area.addEventListener(n, () => { penunjuk.ada = false; bangun(500); }));

  kanvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); berhenti(); });
  document.documentElement.classList.add('ada-gl');
  bangun(2600);
})();
