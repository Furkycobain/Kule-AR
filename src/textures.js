import * as THREE from 'three';

/** Deterministik PRNG (mulberry32) — her blok her açılışta aynı dokuyu alır. */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function hexA(hex, alpha) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
function mixHex(a, b, t) {
  const A = hexToRgb(a);
  const B = hexToRgb(b);
  const c = A.map((v, i) => Math.round(v + (B[i] - v) * t));
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

// Huş / kayın ağacı tonları — gerçek Jenga blokları gibi açık, sıcak sarı.
const SIDE_PALETTES = [
  { top: '#efd6a9', base: '#dfba86', low: '#d1a66e', line: '#956437', soft: '#b38452', light: '#f6e3c0' },
  { top: '#ebcd9d', base: '#d8af78', low: '#c99c63', line: '#8c5c31', soft: '#aa7a49', light: '#f3ddb5' },
  { top: '#f2dab1', base: '#e3c08d', low: '#d4aa74', line: '#9c6b3d', soft: '#b98b58', light: '#f8e8c9' },
  { top: '#e9c996', base: '#d6ab73', low: '#c6975e', line: '#875a30', soft: '#a87847', light: '#f1d9b1' },
  { top: '#edd0a3', base: '#dcb37f', low: '#cda06a', line: '#926235', soft: '#b0804e', light: '#f5dfbc' },
  { top: '#f0d6ab', base: '#e0bc88', low: '#d2a771', line: '#986839', soft: '#b58553', light: '#f7e5c4' },
];

function paintWoodBase(ctx, w, h, pal) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, pal.top);
  g.addColorStop(0.42, pal.base);
  g.addColorStop(1, pal.low);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

function paintSoftBands(ctx, w, h, pal, rand, count, horizontal = true) {
  for (let i = 0; i < count; i++) {
    const pos = rand() * h;
    const half = 8 + rand() * 46;
    const g = ctx.createLinearGradient(0, pos - half, 0, pos + half);
    const col = rand() > 0.45 ? pal.light : pal.soft;
    const a = 0.07 + rand() * 0.1;
    g.addColorStop(0, hexA(col, 0));
    g.addColorStop(0.5, hexA(col, a));
    g.addColorStop(1, hexA(col, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, pos - half, w, half * 2);
  }
}

function paintCathedral(ctx, cx, cy, halfW, height, lines, pal, rand) {
  for (let j = lines; j >= 1; j--) {
    const t = j / lines;
    const w = halfW * (0.32 + 0.68 * t);
    const h = height * t * (0.82 + rand() * 0.14);
    ctx.beginPath();
    ctx.moveTo(cx - w, cy + h * 0.62);
    ctx.bezierCurveTo(cx - w * 0.62, cy - h * 1.05, cx - w * 0.16, cy - h * 0.98, cx, cy - h * 0.94);
    ctx.bezierCurveTo(cx + w * 0.16, cy - h * 0.98, cx + w * 0.62, cy - h * 1.05, cx + w, cy + h * 0.62);
    ctx.strokeStyle = hexA(j % 4 === 0 ? pal.soft : pal.line, 0.045 + 0.075 * (1 - t) + rand() * 0.02);
    ctx.lineWidth = 0.6 + rand() * 1.4;
    ctx.stroke();
  }
}

function paintKnot(ctx, cx, cy, r, pal, rand, vertical = false) {
  const ry = vertical ? r * 1.5 : r * 0.62;
  const rx = vertical ? r * 0.62 : r * 1.5;
  for (let k = 7; k >= 1; k--) {
    const f = 0.28 + (k / 7) * 0.9;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * f, ry * f, 0, 0, Math.PI * 2);
    ctx.strokeStyle = hexA(pal.line, 0.035 + (7 - k) * 0.022);
    ctx.lineWidth = 0.8 + rand() * 1.2;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx * 0.22, ry * 0.22, 0, 0, Math.PI * 2);
  ctx.fillStyle = hexA(pal.line, 0.4);
  ctx.fill();
  // açık halka: budak çevresindeki doku akışı
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx * 1.18, ry * 1.18, 0, 0, Math.PI * 2);
  ctx.strokeStyle = hexA(pal.light, 0.14);
  ctx.lineWidth = 2;
  ctx.stroke();
}

/** Blok yan yüzü: uzunluk boyunca (U ekseni) akan damar deseni. 1024×256. */
export function createWoodSideCanvas(seed) {
  const W = 1024;
  const H = 256;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const rand = rng(seed * 7919 + 13);
  const pal = SIDE_PALETTES[seed % SIDE_PALETTES.length];

  paintWoodBase(ctx, W, H, pal);
  paintSoftBands(ctx, W, H, pal, rand, 12);

  const cathedrals = 1 + Math.floor(rand() * 2.4);
  for (let i = 0; i < cathedrals; i++) {
    paintCathedral(ctx, W * (0.15 + rand() * 0.7), H * (0.35 + rand() * 0.35), 180 + rand() * 240, 26 + rand() * 34, 7 + Math.floor(rand() * 6), pal, rand);
  }

  ctx.lineCap = 'round';
  // Uzun damar çizgileri
  const lines = 112;
  for (let i = 0; i < lines; i++) {
    const y0 = rand() * H;
    const amp = 0.8 + rand() * 7;
    const f1 = 0.0035 + rand() * 0.007;
    const f2 = 0.011 + rand() * 0.02;
    const p1 = rand() * Math.PI * 2;
    const p2 = rand() * Math.PI * 2;
    const drift = (rand() - 0.5) * 26;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 16) {
      const u = x / W;
      const y = y0 + Math.sin(x * f1 + p1) * amp + Math.sin(x * f2 + p2) * amp * 0.32 + drift * u + Math.sin(u * Math.PI) * amp * 0.5;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    const dark = rand() < 0.7;
    ctx.strokeStyle = dark ? hexA(pal.line, 0.045 + rand() * 0.125) : hexA(pal.light, 0.05 + rand() * 0.1);
    ctx.lineWidth = 0.5 + rand() * 1.8;
    ctx.stroke();
  }

  // Gözenekler
  for (let i = 0; i < 520; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const len = 4 + rand() * 22;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y + (rand() - 0.5) * 2);
    ctx.strokeStyle = hexA(pal.line, 0.05 + rand() * 0.11);
    ctx.lineWidth = 0.5 + rand() * 0.7;
    ctx.stroke();
  }

  if (rand() < 0.6) {
    const n = 1 + Math.floor(rand() * 1.7);
    for (let i = 0; i < n; i++) paintKnot(ctx, W * (0.15 + rand() * 0.7), H * (0.3 + rand() * 0.4), 7 + rand() * 9, pal, rand);
  }

  // Kenarlara hafif koyulaşma (kesim gölgesi)
  const edge = ctx.createLinearGradient(0, 0, 0, H);
  edge.addColorStop(0, 'rgba(70, 40, 15, 0.14)');
  edge.addColorStop(0.08, 'rgba(70, 40, 15, 0)');
  edge.addColorStop(0.92, 'rgba(70, 40, 15, 0)');
  edge.addColorStop(1, 'rgba(70, 40, 15, 0.16)');
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, W, H);

  return canvas;
}

/** Blok uç yüzü: yıllık halkalar. 256×256. */
export function createWoodEndCanvas(seed) {
  const S = 256;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d');
  const rand = rng(seed * 3571 + 101);
  const pal = SIDE_PALETTES[(seed + 2) % SIDE_PALETTES.length];

  paintWoodBase(ctx, S, S, { top: pal.base, base: pal.low, low: '#bd8f5c' });
  paintSoftBands(ctx, S, S, pal, rand, 5);

  const cx = S * (0.38 + rand() * 0.24);
  const cy = S * (0.42 + rand() * 0.16);
  const rings = 20 + Math.floor(rand() * 8);
  for (let i = rings; i >= 1; i--) {
    const r = (i / rings) * S * 0.62;
    ctx.beginPath();
    ctx.ellipse(cx, cy, r * 0.82, r * 1.04, 0.12, 0, Math.PI * 2);
    ctx.strokeStyle = hexA(pal.line, 0.05 + rand() * 0.14);
    ctx.lineWidth = 0.6 + rand() * 1.6;
    ctx.stroke();
  }
  // Öz
  ctx.beginPath();
  ctx.ellipse(cx, cy, 9, 11, 0.1, 0, Math.PI * 2);
  ctx.fillStyle = hexA(pal.line, 0.3);
  ctx.fill();

  // Işınsal çatlaklar
  for (let i = 0; i < 4; i++) {
    const a = rand() * Math.PI * 2;
    const r0 = 20 + rand() * 30;
    const r1 = r0 + 30 + rand() * 60;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0 * 1.2);
    ctx.lineTo(cx + Math.cos(a + 0.08) * r1, cy + Math.sin(a + 0.08) * r1 * 1.2);
    ctx.strokeStyle = hexA(pal.line, 0.16);
    ctx.lineWidth = 0.9;
    ctx.stroke();
  }

  // Testere izleri
  for (let i = 0; i < 34; i++) {
    const y = rand() * S;
    const x = rand() * S;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 20 + rand() * 50, y + (rand() - 0.5) * 5);
    ctx.strokeStyle = hexA(pal.line, 0.045 + rand() * 0.05);
    ctx.lineWidth = 0.5 + rand() * 0.9;
    ctx.stroke();
  }

  const shade = ctx.createRadialGradient(S / 2, S / 2, S * 0.2, S / 2, S / 2, S * 0.72);
  shade.addColorStop(0, 'rgba(60, 35, 12, 0)');
  shade.addColorStop(1, 'rgba(60, 35, 12, 0.2)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, S, S);

  return canvas;
}

/** Oyun tablası: koyu ceviz, pirinç kakma halka ve ölçek çentikleri. 1024×1024. */
export function createDiscCanvas() {
  const S = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d');
  const rand = rng(20261227);
  const pal = {
    top: '#2f2218', base: '#271b12', low: '#1d130c',
    line: '#0d0805', soft: '#6a4a30', light: '#8a6444',
  };

  // Damar yukarıdan aşağıya (dünya Z ekseni) akar
  paintWoodBase(ctx, S, S, pal);
  const bands = ctx.createLinearGradient(0, 0, S, 0);
  bands.addColorStop(0, pal.low);
  bands.addColorStop(0.5, pal.base);
  bands.addColorStop(1, pal.low);
  ctx.fillStyle = bands;
  ctx.globalAlpha = 0.55;
  ctx.fillRect(0, 0, S, S);
  ctx.globalAlpha = 1;

  // Geniş yumuşak bantlar (dikey)
  for (let i = 0; i < 26; i++) {
    const x = rand() * S;
    const half = 14 + rand() * 70;
    const g = ctx.createLinearGradient(x - half, 0, x + half, 0);
    const col = rand() > 0.5 ? pal.soft : pal.line;
    g.addColorStop(0, hexA(col, 0));
    g.addColorStop(0.5, hexA(col, 0.08 + rand() * 0.12));
    g.addColorStop(1, hexA(col, 0));
    ctx.fillStyle = g;
    ctx.fillRect(x - half, 0, half * 2, S);
  }

  ctx.lineCap = 'round';
  for (let i = 0; i < 150; i++) {
    const x0 = rand() * S;
    const amp = 1 + rand() * 11;
    const f1 = 0.003 + rand() * 0.006;
    const f2 = 0.009 + rand() * 0.014;
    const p1 = rand() * Math.PI * 2;
    const p2 = rand() * Math.PI * 2;
    ctx.beginPath();
    for (let y = 0; y <= S; y += 16) {
      const x = x0 + Math.sin(y * f1 + p1) * amp + Math.sin(y * f2 + p2) * amp * 0.3 + (y / S - 0.5) * (rand() - 0.5) * 3;
      if (y === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    const dark = rand() < 0.72;
    ctx.strokeStyle = dark ? hexA(pal.line, 0.12 + rand() * 0.22) : hexA(pal.light, 0.04 + rand() * 0.08);
    ctx.lineWidth = 0.6 + rand() * 2.2;
    ctx.stroke();
  }

  // İnce gözenekler
  for (let i = 0; i < 500; i++) {
    const x = rand() * S;
    const y = rand() * S;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rand() - 0.5) * 2, y + 6 + rand() * 26);
    ctx.strokeStyle = hexA('#0a0604', 0.16 + rand() * 0.15);
    ctx.lineWidth = 0.6 + rand() * 0.8;
    ctx.stroke();
  }

  const cx = S / 2;
  const cy = S / 2;
  // Pirinç kakma halkalar (tabla yarıçapı 3.7 birim → 512 px)
  const rings = [
    { r: 452, w: 3.2, a: 0.6 },
    { r: 442, w: 1.1, a: 0.35 },
    { r: 176, w: 2.2, a: 0.42 },
  ];
  for (const ring of rings) {
    ctx.beginPath();
    ctx.arc(cx, cy, ring.r, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(214, 166, 104, ${ring.a})`;
    ctx.lineWidth = ring.w;
    ctx.stroke();
  }

  // Halka arası pusula çentikleri (her 5°'de küçük, her 15°'de uzun)
  for (let deg = 0; deg < 360; deg += 5) {
    const a = (deg * Math.PI) / 180;
    const long = deg % 15 === 0;
    const r0 = 442;
    const r1 = 442 - (long ? 14 : 7);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.strokeStyle = `rgba(228, 190, 138, ${long ? 0.5 : 0.28})`;
    ctx.lineWidth = long ? 1.8 : 1.2;
    ctx.stroke();
  }

  // Ön kenarda küçük oyma yazı
  ctx.save();
  ctx.font = '600 25px "Instrument Sans Variable", "Instrument Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const label = 'K U L E   ·   A R   M A S A';
  if ('letterSpacing' in ctx) ctx.letterSpacing = '3px';
  ctx.fillStyle = 'rgba(226, 190, 140, 0.42)';
  ctx.fillText(label, cx, S - 42);
  ctx.restore();

  // Merkezde küçük artı işareti
  ctx.strokeStyle = 'rgba(226, 190, 140, 0.3)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cx - 10, cy); ctx.lineTo(cx + 10, cy);
  ctx.moveTo(cx, cy - 10); ctx.lineTo(cx, cy + 10);
  ctx.stroke();

  return canvas;
}

/** Study arka planındaki geniş masa yüzeyi. 512×512. */
export function createStudioFloorCanvas() {
  const S = 512;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d');
  const rand = rng(77123);
  const g = ctx.createRadialGradient(S / 2, S / 2, 20, S / 2, S / 2, S * 0.7);
  g.addColorStop(0, '#1b1612');
  g.addColorStop(1, '#0f0c0a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 420; i++) {
    const x = rand() * S;
    const y = rand() * S;
    const len = 20 + rand() * 120;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y + (rand() - 0.5) * 4);
    ctx.strokeStyle = rand() > 0.5 ? 'rgba(255, 225, 190, 0.025)' : 'rgba(0, 0, 0, 0.12)';
    ctx.lineWidth = 0.5 + rand() * 1.5;
    ctx.stroke();
  }
  return canvas;
}

export function canvasTexture(canvas, { srgb = true, repeat = null, anisotropy = 8 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  if (repeat) tex.repeat.set(repeat[0], repeat[1]);
  tex.needsUpdate = true;
  return tex;
}

export { mixHex };
