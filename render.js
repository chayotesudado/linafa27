/* Linafa 27 — renderer. 16-bit-console styling at 640x400 (2 screen px per world unit). */
'use strict';
(function () {
const S = window.Sim;
const { W, L, GOAL_W, GOAL_H, GOAL_D, BOX_W, BOX_D, SIX_W, SIX_D, CIRCLE_R, SPOT_D } = S;
const RS = 2;
const ctx2d = window.Sprites.ctx2d;   // (CPU or GPU canvases: see sprites.js)
const VW = 320, VH = 200;
const CW = VW * RS, CH = VH * RS;
// The world can be drawn on a canvas WM pixels bigger all round than the view, which game.js slides by the
// camera's leftover fraction of a pixel (so slow pans glide instead of stepping a whole pixel at a time).
// EDGE is that margin while a frame is drawn that way (0 when the HUD shares the world's canvas).
const WM = 1;
let EDGE = 0;
const fullRect = g => g.fillRect(-EDGE, -EDGE, CW + 2 * EDGE, CH + 2 * EDGE);
const PM = 110;                      // world margin around the pitch (stands live here)
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// ---------- colour + hash helpers ----------
const shadeCache = new Map();
function rgb(hex) {
  hex = hex.replace('#', ''); if (hex.length === 3) hex = hex.split('').map(c => c + c).join('');
  const n = parseInt(hex, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function shade(hex, f) {
  const k = hex + f; let v = shadeCache.get(k);
  if (!v) {
    const c = rgb(hex).map(x => Math.round(f > 0 ? x + (255 - x) * f : x * (1 + f)));
    v = '#' + c.map(x => x.toString(16).padStart(2, '0')).join(''); shadeCache.set(k, v);
  }
  return v;
}
function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function hash3(a, b, c) { let h = Math.imul(a | 0, 73856093) ^ Math.imul(b | 0, 19349663) ^ Math.imul(c | 0, 83492791); h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) >>> 0; }
function rng(seed) { let s = seed >>> 0; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 >>> 0) / 4294967296); }

// ---------- pixel font (5x7) ----------
const GLYPHS = {
  A: '01110 10001 10001 11111 10001 10001 10001', B: '11110 10001 10001 11110 10001 10001 11110',
  C: '01110 10001 10000 10000 10000 10001 01110', D: '11110 10001 10001 10001 10001 10001 11110',
  E: '11111 10000 10000 11110 10000 10000 11111', F: '11111 10000 10000 11110 10000 10000 10000',
  G: '01110 10001 10000 10111 10001 10001 01111', H: '10001 10001 10001 11111 10001 10001 10001',
  I: '01110 00100 00100 00100 00100 00100 01110', J: '00111 00010 00010 00010 00010 10010 01100',
  K: '10001 10010 10100 11000 10100 10010 10001', L: '10000 10000 10000 10000 10000 10000 11111',
  M: '10001 11011 10101 10101 10001 10001 10001', N: '10001 10001 11001 10101 10011 10001 10001',
  O: '01110 10001 10001 10001 10001 10001 01110', P: '11110 10001 10001 11110 10000 10000 10000',
  Q: '01110 10001 10001 10001 10101 10010 01101', R: '11110 10001 10001 11110 10100 10010 10001',
  S: '01111 10000 10000 01110 00001 00001 11110', T: '11111 00100 00100 00100 00100 00100 00100',
  U: '10001 10001 10001 10001 10001 10001 01110', V: '10001 10001 10001 10001 10001 01010 00100',
  W: '10001 10001 10001 10101 10101 10101 01010', X: '10001 10001 01010 00100 01010 10001 10001',
  Y: '10001 10001 01010 00100 00100 00100 00100', Z: '11111 00001 00010 00100 01000 10000 11111',
  0: '01110 10001 10011 10101 11001 10001 01110', 1: '00100 01100 00100 00100 00100 00100 01110',
  2: '01110 10001 00001 00010 00100 01000 11111', 3: '11111 00010 00100 00010 00001 10001 01110',
  4: '00010 00110 01010 10010 11111 00010 00010', 5: '11111 10000 11110 00001 00001 10001 01110',
  6: '00110 01000 10000 11110 10001 10001 01110', 7: '11111 00001 00010 00100 01000 01000 01000',
  8: '01110 10001 10001 01110 10001 10001 01110', 9: '01110 10001 10001 01111 00001 00010 01100',
  "'": '00100 00100 01000 00000 00000 00000 00000', '-': '00000 00000 00000 11111 00000 00000 00000',
  '!': '00100 00100 00100 00100 00100 00000 00100', '.': '00000 00000 00000 00000 00000 01100 01100',
  ':': '00000 01100 01100 00000 01100 01100 00000', '(': '00010 00100 01000 01000 01000 00100 00010',
  ')': '01000 00100 00010 00010 00010 00100 01000', '/': '00001 00010 00010 00100 01000 01000 10000',
  '&': '01100 10010 10100 01000 10101 10010 01101', '?': '01110 10001 00001 00010 00100 00000 00100',
  ',': '00000 00000 00000 00000 01100 00100 01000', '+': '00000 00100 00100 11111 00100 00100 00000',
  '#': '01010 01010 11111 01010 11111 01010 01010', ' ': '00000 00000 00000 00000 00000 00000 00000',
};
const FONT = {};
for (const k in GLYPHS) FONT[k] = GLYPHS[k].split(' ');
function clean(s) {
  return String(s).replace(/ø/gi, 'O').replace(/ß/g, 'SS').replace(/ł/gi, 'L').replace(/æ/gi, 'AE')
    .normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
}
const textWidth = (s, sc) => clean(s).length * 6 * sc - sc;
// col: css colour, array of 7 row colours, or fn(charIndex) -> either.
// o.bold thickens strokes by one pixel; o.italic slants the top rows right.
// Static text (no wave, no per-letter colour) is drawn once into a small canvas and blitted after that:
// a line of pixel text is hundreds of fillRects, which Firefox's accelerated canvas handles badly.
const textCache = new Map();
function drawText(g, s, x, y, o) {
  if (!o.wave && typeof o.col !== 'function' && !o.noCache) {
    const key = s + '\u0001' + (o.sc || 1) + (o.bold ? 'b' : '') + (o.italic ? 'i' : '') + '|' + o.col + '|' + (o.out || '') + '|' + (o.shadow || '');
    let c = textCache.get(key);
    if (!c) {
      if (textCache.size > 300) textCache.clear();
      const sc = o.sc || 1, pad = Math.max(1, sc >> 1) * 3;
      c = document.createElement('canvas'); c.width = textWidth(s, sc) + (o.bold ? clean(s).length : 0) + pad * 2; c.height = 7 * sc + pad * 2;
      drawText(ctx2d(c), s, pad, pad, Object.assign({}, o, { noCache: true }));
      c.pad = pad; textCache.set(key, c);
    }
    g.drawImage(c, x - c.pad, y - c.pad);
    return;
  }
  s = clean(s); const sc = o.sc || 1, t = Math.max(1, sc >> 1), bw = o.bold ? 1 : 0, adv = 6 * sc + bw;
  const each = (fn) => {
    let cx = x;
    for (let i = 0; i < s.length; i++) {
      const gl = FONT[s[i]] || FONT['?'];
      const dy = o.wave ? Math.round(Math.sin(o.wave.t * o.wave.speed - i * 0.6) * o.wave.amp) : 0;
      for (let r = 0; r < 7; r++) {
        const sl = o.italic ? Math.floor((6 - r) / 3) * sc : 0;
        for (let c = 0; c < 5; c++) if (gl[r][c] === '1') fn(cx + c * sc + sl, y + dy + r * sc, r, i);
      }
      cx += adv;
    }
  };
  if (o.shadow) { g.fillStyle = o.shadow; each((px, py) => g.fillRect(px + t * 2, py + t * 2, sc + bw, sc)); }
  if (o.out) { g.fillStyle = o.out; each((px, py) => g.fillRect(px - t, py - t, sc + 2 * t + bw, sc + 2 * t)); }
  each((px, py, r, i) => {
    const col = typeof o.col === 'function' ? o.col(i) : o.col;
    g.fillStyle = Array.isArray(col) ? col[r] : col;
    g.fillRect(px, py, sc + bw, sc);
  });
}
const GOLD = ['#fffbd0', '#fff07a', '#ffd83a', '#ffb81a', '#ff901a', '#f0641a', '#c8401a'];
const SILVER = ['#ffffff', '#f0f4ff', '#dde4f6', '#c7d0ea', '#b0bcdc', '#9aa8cc', '#8090b8'];

function panel(g, x, y, w, h, tone) {
  const c = tone === 'gold' ? ['#3a2a08', '#7a5a14', '#5c4210', '#ffe48a', '#2a1c04'] : ['#080c1e', '#22337a', '#1a2862', '#8fa2f0', '#0c1234'];
  g.fillStyle = c[0]; g.fillRect(x - 2, y - 2, w + 4, h + 4);
  g.fillStyle = c[2]; g.fillRect(x, y, w, h);
  g.fillStyle = c[1]; g.fillRect(x, y, w, h >> 1);
  g.fillStyle = c[3]; g.fillRect(x, y, w, 1); g.fillRect(x, y, 1, h);
  g.fillStyle = c[4]; g.fillRect(x, y + h - 1, w, 1); g.fillRect(x + w - 1, y, 1, h);
}

// ---------- advertising (invented 1980s brands, 112x10 pixel panels) ----------
function makeAd(kind) {
  const c = document.createElement('canvas'); c.width = 112; c.height = 10;
  const g = ctx2d(c);
  const F = (col, x, y, w, h) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  if (kind === 'leche') {
    // dairy: white board, royal blue lettering, two little pines, cow spots
    F('#f6f4ea', 0, 0, 112, 10); F('#1c4fa0', 0, 0, 112, 1); F('#1c4fa0', 0, 9, 112, 1); F('#d42a2a', 0, 1, 112, 1);
    for (const px of [5, 11]) { F('#1f7a3a', px + 1, 2, 1, 1); F('#1f7a3a', px, 3, 3, 2); F('#1f7a3a', px - 1, 5, 5, 2); F('#6a4420', px + 1, 7, 1, 2); }
    drawText(g, 'LECHE', 19, 2, { sc: 1, col: '#1c4fa0', bold: true });
    // milk carton
    F('#1c4fa0', 56, 3, 7, 6); F('#ffffff', 57, 4, 5, 4); F('#1c4fa0', 57, 2, 5, 1); F('#d42a2a', 58, 5, 3, 1);
    drawText(g, 'PURA', 67, 2, { sc: 1, col: '#d42a2a' });
    for (const [x, y, w, h] of [[93, 3, 4, 3], [99, 5, 3, 3], [104, 2, 5, 4], [96, 7, 2, 1], [108, 7, 3, 2]]) F('#222', x, y, w, h);
  } else if (kind === 'glidden') {
    // paint: deep blue board, paint can, rainbow drips
    F('#14357e', 0, 0, 112, 10);
    const drip = ['#e8322a', '#f7b500', '#2fa84f', '#2a8ce8', '#ffffff'];
    for (let x = 0; x < 112; x++) { const col = drip[Math.floor(x / 3) % drip.length]; F(col, x, 0, 1, 1); if (x % 7 === 3) F(col, x, 1, 1, 1 + (x % 3)); }
    F('#c9ced8', 3, 3, 8, 6); F('#8a909c', 9, 3, 2, 6); F('#e8322a', 3, 5, 8, 2); F('#ffffff', 4, 2, 6, 1); F('#e8322a', 5, 9, 1, 1);
    drawText(g, 'GLIDDEN', 15, 2, { sc: 1, col: '#ffffff', bold: true });
    drawText(g, 'PAINT', 72, 2, { sc: 1, col: '#f7b500' });
  } else if (kind === 'cola') {
    // soft drink: red board, white italic lettering, a wave ribbon and a bottle
    F('#d0141c', 0, 0, 112, 10); F('#9a0c12', 0, 9, 112, 1);
    F('#3a1a10', 4, 3, 3, 6); F('#3a1a10', 5, 1, 1, 2); F('#ffffff', 4, 5, 3, 2);
    drawText(g, 'COLA-COCA', 12, 1, { sc: 1, col: '#ffffff', bold: true, italic: true });
    for (let x = 10; x < 108; x++) F('#ffffff', x, 8 + Math.round(Math.sin(x * 0.11) * 0.6), 1, 1);
    F('#3a1a10', 102, 3, 3, 5); F('#3a1a10', 103, 1, 1, 2); F('#ffffff', 102, 4, 3, 2);
  } else {
    F('#1a1b26', 0, 0, 112, 10); F('#3a3f6a', 0, 0, 112, 1);
    drawText(g, 'LINAFA 27', 20, 2, { sc: 1, col: GOLD, bold: true });
    F('#ffffff', 8, 3, 5, 5); F('#26232c', 10, 4, 1, 1); F('#26232c', 9, 6, 1, 1); F('#26232c', 11, 6, 1, 1);
    F('#ffffff', 99, 3, 5, 5); F('#26232c', 101, 4, 1, 1); F('#26232c', 100, 6, 1, 1); F('#26232c', 102, 6, 1, 1);
  }
  return c;
}

// ---------- light: one look per weather ----------
// sun: the low afternoon sun (stand shadows on the pitch, shadows cast down-right); otherwise flat light under
// cloud: soft shadows straight under everyone, or with the floodlights on (rain, storm) four faint ones each.
// tint multiplies the whole picture (not the HUD); haze is the rain's grey veil over it.
const LIGHT = {
  sunny:    { sun: true,  shadows: 'sun',   tint: null,      haze: 0,    grass: ['#318a33', '#43a33f'] },
  overcast: { sun: false, shadows: 'soft',  tint: '#d2cdda', haze: 0,    grass: ['#33803a', '#409246'] },
  drizzle:  { sun: false, shadows: 'soft',  tint: '#bfbdd0', haze: 0.04, grass: ['#2d7c3a', '#3a8e43'] },
  rain:     { sun: false, shadows: 'flood', tint: '#aaaac2', haze: 0.07, grass: ['#287640', '#338746'] },
  storm:    { sun: false, shadows: 'flood', tint: '#9294b4', haze: 0.1,  grass: ['#246e3e', '#2e7e44'] },
};

let curLight = LIGHT.sunny;   // this match's (set in initFx)
// the venue: the stadium below, or one of the third division's other grounds (venues.js)
let VA = null;
const venueArt = () => VA || (VA = window.VenueArt({ W, L, PM, rgb, rng, hash3, drawText, textWidth, ctx2d, CIRCLE_R, BOX_W, BOX_D, SIX_W, SIX_D, SPOT_D }));
let curVenue = { name: 'ESTADIO MUNICIPAL', crowd: 1, dust: 0 }, venueKind = 'estadio';

// ---------- stadium bake ----------
function makePitch(light) {
  const c = document.createElement('canvas');
  c.width = (W + PM * 2) * RS; c.height = (L + PM * 2) * RS;
  const g = ctx2d(c);
  const R = (x, y, w, h) => g.fillRect(Math.round((x + PM) * RS), Math.round((y + PM) * RS), Math.round(w * RS), Math.round(h * RS));
  const P = (x, y, w, h) => g.fillRect(x, y, w, h);
  const r = rng(12345);

  // mown stripes with a dithered seam between them
  const STR = 42, [A, B] = light.grass;
  for (let y = -PM - STR, k = -3; y < L + PM; y += STR, k++) { g.fillStyle = (k & 1) ? A : B; R(-PM, y, W + PM * 2, STR); }
  // faint cross-mow, so the stripes read as a checkerboard up close
  g.fillStyle = 'rgba(255,255,210,0.035)';
  for (let x = 0, k = 0; x < W; x += W / 8, k++) if (k & 1) R(x, -PM, W / 8, L + PM * 2);
  // the seams and the grass texture are millions of single pixels: written straight into the image data
  // (as fillRects they took most of a second to bake, and the pitch is baked again for each weather)
  const id = g.getImageData(0, 0, c.width, c.height), d = id.data, cw = c.width, chh = c.height;
  const set = (x, y, col) => { if (x < 0 || y < 0 || x >= cw || y >= chh) return; const i = (y * cw + x) * 4; d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; };
  const blend = (x, y, col, a) => { if (x < 0 || y < 0 || x >= cw || y >= chh) return; const i = (y * cw + x) * 4; d[i] += (col[0] - d[i]) * a; d[i + 1] += (col[1] - d[i + 1]) * a; d[i + 2] += (col[2] - d[i + 2]) * a; };
  const cA = rgb(A), cB = rgb(B);
  for (let y = -PM - STR, k = -3; y < L + PM; y += STR, k++) {
    const col = (k & 1) ? cB : cA, Y = Math.round((y + PM) * RS);
    for (let x = 0; x < cw; x += 2) { set(x + ((Y >> 1) & 1), Y, col); set(x + 1, Y + 1, col); }
  }
  // grass texture
  const N1 = [10, 50, 10], N2 = [220, 255, 160], N3 = [0, 40, 0];
  for (let i = 0; i < cw * chh / 7; i++) {
    const x = (r() * cw) | 0, y = (r() * chh) | 0, v = r();
    const col = v < 0.5 ? N1 : v < 0.85 ? N2 : N3, a = v < 0.5 ? 0.14 : v < 0.85 ? 0.08 : 0.22;
    blend(x, y, col, a); if (v > 0.9) blend(x, y + 1, col, a);
  }
  g.putImageData(id, 0, 0);
  // worn goalmouths
  for (const [cx, cy] of [[W / 2, 7], [W / 2, L - 7]]) for (let i = 0; i < 1600; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 24;
    g.fillStyle = `rgba(140,110,50,${0.04 + r() * 0.07})`;
    P(Math.round((cx + Math.cos(a) * d + PM) * RS), Math.round((cy + Math.sin(a) * d * 0.55 + PM) * RS), 2, 1);
  }
  // walkway, white front wall and pale concrete terraces (fans stand on the steps)
  const dither = (x, y, w, h, a, b) => {
    const X0 = Math.round((x + PM) * RS), Y0 = Math.round((y + PM) * RS), Wd = Math.round(w * RS), Hd = Math.round(h * RS);
    g.fillStyle = a; g.fillRect(X0, Y0, Wd, Hd); g.fillStyle = b;
    for (let yy = 0; yy < Hd; yy++) for (let xx = (yy & 1); xx < Wd; xx += 2) g.fillRect(X0 + xx, Y0 + yy, 1, 1);
  };
  dither(-27, -42, 4, L + 84, '#8e8e88', '#a6a69e'); dither(W + 23, -42, 4, L + 84, '#8e8e88', '#a6a69e');
  dither(-PM, -42, W + PM * 2, 7, '#8e8e88', '#a6a69e'); dither(-PM, L + 35, W + PM * 2, 7, '#8e8e88', '#a6a69e');
  g.fillStyle = '#cfcdc4'; R(-PM, -PM, PM - 31, L + PM * 2); R(W + 31, -PM, PM - 31, L + PM * 2);
  R(-PM, -PM, W + PM * 2, PM - 46); R(-PM, L + 46, W + PM * 2, PM - 46);
  for (let k = 0; SIDE0 + k * SIDE_STEP < PM; k++) {        // risers between side terraces
    const a = SIDE0 + k * SIDE_STEP + SIDE_STEP / 2;
    dither(-a - 1.2, -46, 1.2, L + 92, '#9c9a92', '#b4b2aa'); dither(W + a, -46, 1.2, L + 92, '#9c9a92', '#b4b2aa');
  }
  for (let k = 0; END0 + k * END_STEP < PM; k++) {          // risers between end terraces
    const a = END0 + k * END_STEP - 1;
    dither(-PM, -a - 1.5, W + PM * 2, 1.5, '#9c9a92', '#b4b2aa'); dither(-PM, L + a + 2, W + PM * 2, 1.5, '#9c9a92', '#b4b2aa');
  }
  // front walls
  g.fillStyle = '#efeee8'; R(-31, -46, 4, L + 92); R(W + 27, -46, 4, L + 92); R(-PM, -46, W + PM * 2, 4); R(-PM, L + 42, W + PM * 2, 4);
  g.fillStyle = '#b8b6ae'; R(-27.5, -46, 0.5, L + 92); R(W + 27, -46, 0.5, L + 92); R(-PM, -42.5, W + PM * 2, 0.5); R(-PM, L + 45.5, W + PM * 2, 0.5);
  g.fillStyle = '#ffffff'; R(-31, -46, 0.5, L + 92); R(W + 30.5, -46, 0.5, L + 92); R(-PM, -46, W + PM * 2, 0.5); R(-PM, L + 42, W + PM * 2, 0.5);
  // advertising boards: each ad is a 112x10 panel, tiled along the board and rotated on the side boards
  const ads = ['leche', 'glidden', 'cola', 'kick'].map(makeAd);
  g.imageSmoothingEnabled = false;
  const AK = 2, AW = 112 * AK, AH = 10 * AK;   // boards at the players' pixel scale
  const boardH = (x, y, w, seed) => {
    const X = Math.round((x + PM) * RS), Y = Math.round((y + PM) * RS), Wd = Math.round(w * RS);
    g.save(); g.beginPath(); g.rect(X, Y, Wd, AH); g.clip();
    for (let i = 0, px = X; px < X + Wd; i++, px += AW) g.drawImage(ads[(i + seed) % ads.length], px, Y, AW, AH);
    g.restore();
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(X, y < 0 ? Y + AH : Y - 4, Wd, 4);
  };
  const boardV = (x, y, h, seed, dir) => {
    const X = Math.round((x + PM) * RS), Y = Math.round((y + PM) * RS), Hd = Math.round(h * RS);
    g.save(); g.beginPath(); g.rect(X, Y, AH, Hd); g.clip();
    if (dir < 0) { g.translate(X, Y + Hd); g.rotate(-Math.PI / 2); } else { g.translate(X + AH, Y); g.rotate(Math.PI / 2); }
    for (let i = 0, px = 0; px < Hd; i++, px += AW) g.drawImage(ads[(i + seed) % ads.length], px, 0, AW, AH);
    g.restore();
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(dir < 0 ? X + AH : X - 4, Y, 4, Hd);
  };
  boardV(-28, -26, L + 52, 1, -1); boardV(W + 18, -26, L + 52, 3, 1);
  boardH(-28, -37, W + 56, 0); boardH(-28, L + 27, W + 56, 2);

  // lines
  g.fillStyle = '#f2f8ee';
  const arc = (cx, cy, rad, keep) => {
    const n = Math.ceil(rad * RS * 7);
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2, x = cx + Math.cos(a) * rad, y = cy + Math.sin(a) * rad;
      if (!keep || keep(x, y)) P(Math.round((x + PM) * RS) - 1, Math.round((y + PM) * RS) - 1, 2, 2);
    }
  };
  R(0, 0, 1, L); R(W - 1, 0, 1, L); R(0, 0, W, 1); R(0, L - 1, W, 1); R(0, L / 2 - 0.5, W, 1);
  arc(W / 2, L / 2, CIRCLE_R); arc(W / 2, L / 2, 1.2); arc(W / 2, L / 2, 0.6);
  for (const top of [true, false]) {
    const box = (bw, bd) => {
      const x0 = W / 2 - bw / 2, yy = top ? bd : L - bd - 1;
      R(x0, top ? 0 : L - bd, 1, bd); R(x0 + bw - 1, top ? 0 : L - bd, 1, bd); R(x0, yy, bw, 1);
    };
    box(BOX_W, BOX_D); box(SIX_W, SIX_D);
    const sy = top ? SPOT_D : L - SPOT_D;
    arc(W / 2, sy, 1.2); arc(W / 2, sy, 0.6);
    arc(W / 2, sy, CIRCLE_R, (x, y) => (top ? y > BOX_D + 0.5 : y < L - BOX_D - 1.5));
  }
  for (const [cx, cy] of [[0.5, 0.5], [W - 0.5, 0.5], [0.5, L - 0.5], [W - 0.5, L - 0.5]]) arc(cx, cy, 6, (x, y) => x >= 0 && x < W && y >= 0 && y < L);
  return c;
}

// ---------- goal nets: a sprite sheet of bulge animations ----------
// Drawn on the sprites' art grid (one art pixel = SP.SCALE screen pixels, one world unit), like a 16-bit
// console net: a coarse diamond mesh of solid 1-pixel strands six pixels apart, light over the grass and
// greyer in the goal's shadow, with darker edge ropes. A frame bends every strand through a bulge field and
// rasterises it again, so each frame stays clean pixel art: continuous strands, nothing smeared.
// Per goal there are 12 scenarios: where the ball went in (left / centre / right) x low or high x soft or
// hard. The animation is cartoon squash and stretch, keyed by hand (NET_KEYS): the ball punches a pointed
// pocket into the net, it holds at full stretch, snaps back past rest, then boings a few times; the goal
// frame shudders on impact (NET_VIB). Column 0 of the sheet is the net at rest. Everything is drawn once,
// the first time a match is drawn.
const NET_KEYS = [0.55, 1, 1.18, 1.12, 0.45, -0.55, -0.62, -0.15, 0.42, 0.36, -0.22, -0.16, 0.09, 0];
const NET_VIB = [2, -2, 2, -2, 1, -1, 1, -1, 0];
const NET_FPS = 12, NET_FRAMES = NET_KEYS.length, NET_PAD = 17, NET_GAP = 6;
function netGeom(top) {
  const w = GOAL_W, D = GOAL_D, H = GOAL_H, h = top ? D + H - 2 : D + H;
  // ropes are rows of the image; `free(Y)` is 0 where the net is tied to the frame and 1 where it can billow
  return top
    ? { w, h, D, H, ropes: [0, h - D], shade: [h - D, h], free: Y => Math.sin(Math.PI / 2 * clamp((h - Y) / (h * 0.75), 0, 1)), dir: -1,
        lowV: h - D, highV: 2 }
    : { w, h, D, H, ropes: [H + 1, h - 1], shade: [H, H + D], free: Y => Math.sin(Math.PI / 2 * clamp(Y / (h * 0.75), 0, 1)), dir: 1,
        lowV: h - 1, highV: D + 3 };
}
const NET_SCEN = [];
for (const pos of [0.25, 0.5, 0.75]) for (const high of [0, 1]) for (const hard of [0, 1]) NET_SCEN.push({ pos, high, hard });
// and three more for a ball that hits the net from outside (off the boards, the side netting): it pokes the net
// in toward the goal, softly, and it shivers back
for (const pos of [0.15, 0.5, 0.85]) NET_SCEN.push({ pos, high: 0, hard: 0, out: true });
const netScenario = (u, high, hard) => (u < 0.4 ? 0 : u > 0.6 ? 2 : 1) * 4 + (high ? 2 : 0) + (hard ? 1 : 0);
const netOutScenario = u => 12 + (u < 0.35 ? 0 : u > 0.65 ? 2 : 1);
function makeNetSheet(top, style, venueHoles) {
  style = style || {};
  const G = netGeom(top), { w, h } = G, P = NET_PAD, cw = w + 2 * P, ch = h + 2 * P;
  // a poor ground's net has holes in its back: the sim's holes (a ball goes through them), from height on the
  // back net to rows of the image, the same in every frame of the bulge
  const holes = ((venueHoles && venueHoles[top ? 'top' : 'bottom']) || []).map(([u, z, rx, rz]) => [u * w, top ? G.H - 2 - z : G.D + G.H - z, rx, rz]);
  const holed = (X, Y) => holes.some(([hx, hy, rx, ry]) => ((X - hx) / rx) ** 2 + ((Y - hy) / ry) ** 2 < 1);
  const sheet = document.createElement('canvas'); sheet.width = cw * (NET_FRAMES + 1); sheet.height = ch * NET_SCEN.length;
  const sg = ctx2d(sheet);
  const rgba = (r, g, b, a) => ((Math.round(a * 255) << 24) | (b << 16) | (g << 8) | r) >>> 0;
  const mc = style.mesh || [236, 240, 236, 0.78], ms = style.shade || [mc[0] * 0.75, mc[1] * 0.77, mc[2] * 0.8, Math.min(1, mc[3] + 0.07)];
  const MESH = rgba(mc[0], mc[1], mc[2], mc[3]), MESH_SH = rgba(ms[0] | 0, ms[1] | 0, ms[2] | 0, ms[3]);   // strand over grass / in the goal's shadow
  const ROPE = rgba(104, 110, 120, 1), SHADE = rgba(4, 16, 14, top ? 0.3 : 0.24);
  const cell = (sc, A) => {
    const img = sg.createImageData(cw, ch), px = new Uint32Array(img.data.buffer);
    for (let y = G.shade[0]; y < G.shade[1]; y++) for (let x = 0; x < w; x++) px[(y + P) * cw + x + P] = SHADE;   // the ground doesn't move
    const cu = sc.pos * w, cv = sc.high ? G.highV : G.lowV;
    const bx2 = 2 * Math.pow(w * 0.32, 2), by2 = 2 * Math.pow(h * 0.5, 2), px2 = 2 * Math.pow(w * 0.11, 2), py2 = 2 * Math.pow(h * 0.22, 2);
    const disp = (X, Y) => {
      if (!A) return [X, Y];
      const dx = X - cu, dy = Y - cv;
      // a broad billow, the whole back edge swinging out, plus (going out) a pointed pocket where the ball is
      const shape = 0.6 * Math.exp(-dx * dx / bx2 - dy * dy / by2) + 0.45 * Math.exp(-dx * dx / bx2) * G.free(Y) ** 3 +
        (A > 0 ? 0.8 * Math.exp(-dx * dx / px2 - dy * dy / py2) : 0);
      const d = A * Math.sqrt(Math.sin(Math.PI * clamp(X / (w - 1), 0, 1))) * G.free(Y) * shape;
      return [X + d * 0.5 * clamp(dx / 5, -1, 1), Y + d * G.dir];   // rubbery: it stretches sideways too
    };
    const plot = (x, y, c) => {
      x = Math.round(x) + P; y = Math.round(y) + P;
      if (x < 0 || y < 0 || x >= cw || y >= ch) return;
      const inSh = y - P >= G.shade[0] && y - P < G.shade[1] && x - P >= 0 && x - P < w;
      px[y * cw + x] = c === MESH && inSh ? MESH_SH : c;
    };
    const line = (a, b, c) => {   // Bresenham between consecutive strand points, so strands never break
      let [x0, y0] = a.map(Math.round), [x1, y1] = b.map(Math.round);
      const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
      let e = dx + dy;
      for (;;) { plot(x0, y0, c); if (x0 === x1 && y0 === y1) break; const e2 = 2 * e; if (e2 >= dy) { e += dy; x0 += sx; } if (e2 <= dx) { e += dx; y0 += sy; } }
    };
    // strands: x + y = c and x - y = c, every NET_GAP-th diagonal (a diamond mesh)
    for (const fam of [1, -1]) for (let c = -h; c < w + h; c++) {
      if (((c + (fam > 0 ? 0 : 3)) % NET_GAP + NET_GAP) % NET_GAP) continue;
      let prev = null;
      for (let y = 0; y < h; y++) {
        const x = fam > 0 ? c - y : c + y;
        if (x < 0 || x >= w || (holes.length && holed(x, y))) { prev = null; continue; }
        const q = disp(x, y);
        if (prev) line(prev, q, MESH); else plot(q[0], q[1], MESH);
        prev = q;
      }
    }
    // a tear's frayed edge: broken strand ends hanging in, drooping
    holes.forEach(([hx, hy, rx, ry], i) => {
      for (let k = 0; k < 14; k++) {
        if ((k * 7 + i * 3) % 3 === 0) continue;
        const a = (k / 14) * Math.PI * 2, ex = hx + Math.cos(a) * rx, ey = hy + Math.sin(a) * ry;
        if (ex < 1 || ex > w - 2 || ey < 0 || ey >= h) continue;
        const len = 2 + ((k + i) % 3);
        line(disp(ex, ey), disp(ex - Math.cos(a) * len, ey - Math.sin(a) * len * 0.6 + len * 0.6), MESH);
      }
    });
    // the edge ropes: sides are tied to the posts, the cross ropes billow with the mesh
    for (let y = 0; y < h; y++) { plot(0, y, ROPE); plot(w - 1, y, ROPE); }
    for (const ry of G.ropes) { let prev = null; for (let x = 0; x < w; x++) { const q = disp(x, ry); if (prev) line(prev, q, ROPE); prev = q; } }
    return img;
  };
  NET_SCEN.forEach((sc, r) => {
    sg.putImageData(cell(sc, 0), 0, r * ch);
    for (let f = 0; f < NET_FRAMES; f++) sg.putImageData(cell(sc, NET_KEYS[f] * (sc.out ? -5 : sc.hard ? 12 : 7)), (f + 1) * cw, r * ch);
  });
  return { sheet, cw, ch, h };
}
const nets = { top: null, bottom: null, kind: null };

function drawGoal(g, ox, oy, top, t) {
  const K = SP.SCALE;
  // a goal makes the whole frame shudder for a moment
  const na = fx.netAnim && fx.netAnim.top === top ? fx.netAnim : null;
  const f = na ? Math.floor((t - na.t0) * NET_FPS) : -1, vib = f >= 0 && f < NET_VIB.length && !na.out ? NET_VIB[f] : 0;
  const x0 = Math.round((W / 2 - GOAL_W / 2) * RS) + ox + vib, x1 = x0 + (GOAL_W - 1) * K;
  const H = GOAL_H * K, D = GOAL_D * K;
  const net = top ? nets.top : nets.bottom;
  const gy = top ? oy : oy + L * RS;
  if (!net) {   // a bare frame, no net: just the posts and the bar
    const [face, side] = curVenue.posts || ['#ffffff', '#aeb3c0'], R = (c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
    R('rgba(6,24,20,0.38)', x0 + K, gy, x1 - x0 + K, K);
    for (const x of [x0, x1]) { R(OUTLINE, x - K, gy - H, 4 * K, H + K); R(face, x, gy - H, K, H); R(side, x + K, gy - H, K, H); }
    R(OUTLINE, x0 - K, gy - H - 3 * K, x1 - x0 + 4 * K, 4 * K);
    R(face, x0, gy - H - 2 * K, x1 - x0 + 2 * K, K); R(side, x0, gy - H - K, x1 - x0 + 2 * K, K);
    return;
  }
  const R = (c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  // the frame's shadow falls along the goal line, pushed right by the low sun (like the ball's)
  R('rgba(6,24,20,0.38)', x0 + K, gy, x1 - x0 + (curLight.sun ? Math.round(GOAL_H * 0.4) * K : K), K);
  const ny = top ? gy - D - H + 2 * K : gy - H;
  // the bulge animation for this goal, if one is playing (else column 0: the net at rest), blown up to the art grid
  const col = f >= 0 && f < NET_FRAMES ? f + 1 : 0;
  g.drawImage(net.sheet, col * net.cw, (na ? na.scen : 0) * net.ch, net.cw, net.ch, x0 - NET_PAD * K, ny - NET_PAD * K, net.cw * K, net.ch * K);
  // posts and bar in art pixels: dark outline, white face, grey shaded side
  const [face, side] = curVenue.posts || ['#ffffff', '#aeb3c0'];
  for (const x of [x0, x1]) { R(OUTLINE, x - K, gy - H, 4 * K, H + K); R(face, x, gy - H, K, H); R(side, x + K, gy - H, K, H); }
  R(OUTLINE, x0 - K, gy - H - 3 * K, x1 - x0 + 4 * K, 4 * K);
  R(face, x0, gy - H - 2 * K, x1 - x0 + 2 * K, K); R(side, x0, gy - H - K, x1 - x0 + 2 * K, K);
}

function drawFlags(g, ox, oy, t, G) {
  const fc = curVenue.flags === undefined ? ['#ff3a2a', '#ffd400'] : curVenue.flags;
  if (!fc) return;   // (the plaza and the pasture have no corner flags)
  const K = 2, P = (col, x, y, w, h) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  // the cloth streams downwind and flaps faster in a gale (with no wind it flies right, as it always did)
  const w = wxOf(G), side = w.wx < 0 ? -1 : 1, rate = 7 + Math.abs(w.wx) * 0.5;
  for (const [cx, cy] of [[0, 0], [W, 0], [0, L], [W, L]]) {
    const X = Math.round(cx * RS) + ox, Y = Math.round(cy * RS) + oy, top = Y - 20 * K;
    if (curLight.sun) { P('rgba(6,24,20,0.4)', X, Y - 1, 14, 3); P('rgba(6,24,20,0.4)', X + 14, Y, 8, 2); }   // cast shadow, down-right
    else P('rgba(6,24,20,0.35)', X - 4, Y - 1, 9, 3);
    P('#16141c', X - K, top - K, 3 * K, 21 * K + K);
    P('#f2f2ea', X - K / 2, top, K, 20 * K); P('#b8b8b0', X + K / 2, top, 1, 20 * K);
    const f = Math.floor(t * rate + cx) % 3;
    const rows = [[6, 6, 5, 5], [5, 6, 6, 5], [4, 5, 6, 6]][f];
    const cx0 = wd => (side > 0 ? X + K : X - K - wd);   // the left edge of a run of cloth wd pixels wide (mirrored about the pole)
    for (let i = -1; i <= 4; i++) { const wd = (rows[Math.max(0, Math.min(3, i))] + 1) * K; P('#16141c', cx0(wd), top + i * K, wd, K); }   // outline
    rows.forEach((wr, i) => { const c = i < 2 ? fc[0] : fc[1], wd = wr * K; P(c, cx0(wd), top + i * K, wd, K); P(shade(c, 0.3), cx0(wd), top + i * K, wd, 1); });
  }
}

// ---------- players (sprites come from the rig in sprites.js) ----------
const SP = window.Sprites;
const facingSec = (fx, fy) => ((Math.round(Math.atan2(fy, fx) / (Math.PI / 4)) % 8) + 8) % 8;

// Picks the animation for a player from what he is doing. Cosmetic timers (first touch, complaining,
// keeper saves...) live on the player object as _fields; the simulation never reads them.
let spriteBudget = 6;   // new player sprites allowed this frame (reset in draw): ~0.15 ms each, and they share one atlas page upload
const CYCLES = { run: 8, sprint: 8, jog: 8, dribble: 8, callrun: 8, walk: 8, trudge: 8, tiredrun: 8 };   // looping poses: frames per loop
// Poses for standing about (or a brief moment, like a first touch): shown while moving faster than this
// (in PACE-free speed units) they'd slide across the grass with the legs still, so he runs instead.
const STILL_POSES = { idle: 8, hips: 8, look: 8, tired: 8, stretch: 8, socks: 8, warm: 8, clap: 8, sad: 8, hug: 8, handshake: 8,
  applaud: 8, wave: 8, gloves: 8, organise: 8, ready: 8, hold: 8, shield: 8, trap: 30, chest: 30, complain: 30, windup: 45,
  quad: 8, armcircle: 8, wipe: 8, shrug: 8, despair: 25 };
const RUNNING_CELEBRATIONS = [1, 4, 11, 12];   // lk.cel types that are done on the move
function drawPlayer(g, p, X, Y, G, clock) {
  const lk = SP.looks(p);
  let pose, f = 0, fx = p.fx, fy = p.fy, extra = 0;
  // speed in the units the pose thresholds were set in (before PACE sped everyone up)
  const spd = Math.hypot(p.vx, p.vy) / S.PACE, idx = p.idx || 0, gk = p.role === 'GK';
  const b = G && G.ball, st = G && G.state;
  if (p.state === 'down' && p.stateT > 0.6) p._fouled = true;               // taken out by a slide
  if (p.state === 'ok' && p._fouled) { p._fouled = false; p._complainT = clock + 0.9; }
  if (p.state !== 'dive') p._diveKind = null;

  if (p.state === 'slide') { pose = 'slide'; f = p.stateT > 0.32 ? 0 : p.stateT > 0.1 ? 1 : 2; }   // down, in, sitting up
  else if (p.state === 'dive') {
    if (!p._diveKind) {   // pick the dive from the height of the ball and how far he has to go
      const hz = b ? b.z : 0, far = Math.abs(p.vx) > 140;
      p._diveKind = hz > 12 ? (far || (idx + Math.floor(clock)) % 3 === 0 ? 'diveTip' : 'diveHigh') : hz < 4 ? 'diveLow' : 'diveMid';
    }
    pose = p._diveKind; f = p.stateT > 0.38 ? 0 : p.stateT > 0.16 ? 1 : 2;
    const dir = p.team ? p.team.dir : 1; fx = 0; fy = dir;
    extra = Math.sign(-dir * (Math.sign(p.vx || p.fx) || 1)) || 1;
  } else if (p.state === 'down') pose = p.stateT > 0.55 ? 'fall' : p.stateT < 0.25 ? 'kneel' : 'down';
  else {
    // locomotion: walk / jog / run / sprint
    pose = spd > 72 ? 'sprint' : spd > 56 ? 'run' : spd > 36 ? 'jog' : spd > 8 ? 'walk' : 'idle';
    if (pose === 'idle') {
      // standing about: everyone fidgets, each at his own moments (the list is walked at a per-player offset)
      const IDLES = ['idle', 'hips', 'look', 'idle', 'tired', 'stretch', 'socks', 'idle', 'quad', 'armcircle', 'look', 'wipe', 'idle', 'shrug'];
      const v = (Math.floor((clock + idx * 1.7) / 3.5) + idx * 5) % IDLES.length;
      pose = IDLES[v];
      if (pose === 'socks' && (idx & 1)) pose = 'idle';
    }
    if (gk && G && (st === 'play' || st === 'setpiece')) {
      pose = spd > 45 ? 'run' : spd > 8 ? 'shuffle' : 'ready';
      if (spd <= 8 && b && Math.hypot(b.x - p.x, b.y - p.y) > 220) pose = ['ready', 'gloves', 'organise'][Math.floor((clock + idx) / 3) % 3];
    }
    if (p.forcePose) pose = p.forcePose === 'flag' && spd > 8 ? 'callrun' : p.forcePose;   // linesman: flag up on the run
    if (G && p.team) {
      if (st === 'setpiece' && G.sp.type === 'kickoff' && p !== G.sp.taker && spd < 8 && !gk) pose = 'warm';
      if (st === 'play' && b.owner === p && !gk) pose = spd > 20 ? 'dribble' : 'idle';
      if (st === 'play' && b.owner === p && !gk && spd < 25) {
        for (const o of p.team.opp.players) if (Math.hypot(o.x - p.x, o.y - p.y) < 10) { pose = 'shield'; break; }
      }
      if (st === 'play' && b.owner && b.owner.team === p.team && b.owner !== p && !gk && spd > 36 &&
          Math.hypot(b.owner.x - p.x, b.owner.y - p.y) > 60 && ((Math.floor(clock * 0.8) + idx) % 4 === 0)) pose = 'callrun';
      if (st === 'play' && b.owner && b.owner.team !== p.team && p.team.chaser === p && !gk &&
          Math.hypot(p.x - b.owner.x, p.y - b.owner.y) < 24 && spd < 50) pose = 'jockey';   // (closing at full tilt: he runs)
      if (p.tired && !gk) {   // legs gone: plod, or stand bent over getting his breath back
        if (['run', 'sprint', 'jog', 'walk', 'dribble', 'callrun'].includes(pose)) pose = 'tiredrun';
        else if (['idle', 'hips', 'look', 'stretch', 'socks', 'warm'].includes(pose)) pose = 'tired';
      }
      if (gk && p.threat && st === 'play' && b.owner !== p) pose = Math.hypot(b.x - p.x, b.y - p.y) < 26 ? 'starfish' : 'block';
      if (p._trapT > clock) pose = p._chest ? 'chest' : 'trap';
      if (p._skillT > clock) { pose = 'skill'; const r = (p._skillT - clock) / 0.42; f = r > 0.66 ? 0 : r > 0.33 ? 1 : 2; }
      if (p._pokeT > clock) { pose = 'poke'; f = p._pokeT - clock > 0.12 ? 0 : 1; }
      if (p._complainT > clock) pose = 'complain';
      if (p._missT > clock && !gk && st !== 'goal') pose = 'despair';
      if (p.stun > 0 && spd > 8) pose = 'stumble';
      if (gk && p._catchT > clock) { pose = 'catch'; f = p._catchT - clock > 0.2 ? 1 : 0; }
      if (gk && p._saveT > clock) pose = p._saveHigh ? 'punch' : 'parry';
      if (G.humans.some(h => h.player === p && (h.charging || h.shotT))) pose = 'windup';
      if (p.kickAnim > 0) {
        if (p._lastPose === 'throw') p._throwRel = true;
        f = p.kickAnim > 0.13 ? 0 : p.kickAnim > 0.06 ? 1 : 2;
        if (p._throwRel) { pose = 'throw'; f = 2; }
        else if (gk && p._gkDist) pose = p._gkDist;
        else if (p._kickZ > 12 && p._bike) pose = 'bicycle';
        else if (p._kickZ > 5) pose = 'volley';
        else pose = p._kickType || 'shot';
        if (pose === 'gkthrow' || pose === 'punt' || pose === 'gkroll') f = f === 0 ? 0 : 1;
      } else { p._throwRel = false; }
      if (p.jump > 0) { pose = p._diveHead ? 'divehead' : 'head'; f = p.jump > 0.15 ? 0 : 1; }
      if (b.owner === p && gk && st === 'play' && !(p._catchT > clock)) pose = 'hold';
      if (st === 'setpiece' && G.sp.taker === p && G.sp.type === 'throw') {   // hold it up, then wind back to throw
        const hm = G.humans.find(h => h.player === p);
        pose = 'throw'; f = (hm ? hm.charging : G.sp.t > 0.85) ? 1 : 0; p._windup = f === 1;
      }
      if (st === 'goal' && G.lastGoal) {
        const sc = G.lastGoal.scorerP, mine = p.team === G.lastGoal.team;
        if (gk) pose = mine ? 'celebrate' : 'sad';
        else if (mine) pose = (p === sc || (sc && Math.hypot(p.x - sc.x, p.y - sc.y) < 30)) ? 'celebrate' : 'clap';
        else pose = spd < 8 ? 'sad' : 'trudge';   // the beaten side trudge back to their places
      }
    }
    if (G && p.act && (st === 'halftime' || st === 'fulltime')) {   // walking off, celebrating, handshakes
      const mv = spd > 8;
      pose = { walk: mv ? 'walk' : 'idle', trudge: mv ? 'trudge' : 'hips', celebrate: 'celebrate', sad: 'sad', hug: 'hug', shake: 'handshake',
        applaud: mv ? 'walk' : 'applaud', hips: 'hips', stretch: 'stretch', tired: 'tired', idle: 'idle' }[p.act] || pose;
      if (pose === 'idle' && !mv && p.team === (G.teams[0].score >= G.teams[1].score ? G.teams[0] : G.teams[1]) && st === 'fulltime' && (idx & 3) === 1) pose = 'wave';
    }
    if (p.sentOff) pose = spd > 8 ? 'trudge' : 'hips';   // sent off: head down to the bench
    // a standing pose (or a celebration done on the spot) while he's on the move: run instead
    const still = STILL_POSES[pose] !== undefined ? STILL_POSES[pose] : pose === 'celebrate' && !RUNNING_CELEBRATIONS.includes(lk.cel) ? 20 : null;
    if (still !== null && spd > still) {
      pose = p.tired && !gk ? 'tiredrun' : spd > 72 ? 'sprint' : spd > 56 ? 'run' : spd > 36 ? 'jog' : pose === 'sad' ? 'trudge' : 'walk';
      fx = p.fx; fy = p.fy;
    }
    const cad = lk.run.cad;
    // running toward or away from the camera the stride hardly shows, so at speed the feet seemed to skate:
    // the legs turn over faster the more he faces up or down the screen
    // (built up step by step: dividing his whole distance run by a factor that changes as he turns would jump
    // the cycle about, or freeze it)
    const cv = 1 - 0.35 * fy * fy / (fx * fx + fy * fy || 1);
    const da = p.anim - (p._lastAnim === undefined ? p.anim : p._lastAnim);
    p._lastAnim = p.anim; p._stride = (p._stride || 0) + Math.max(0, da) / cv;
    if (['run', 'sprint', 'jog', 'dribble', 'callrun'].includes(pose)) f = Math.floor(p._stride / (pose === 'jog' ? cad * 0.8 : cad)) % 8;
    else if (pose === 'tiredrun') f = Math.floor(p._stride / (cad * 0.7)) % 8;
    else if (pose === 'despair' || pose === 'sad') f = Math.floor(clock * 2.2 + idx * 0.37) % 2;
    else if (pose === 'quad' || pose === 'wipe') f = Math.floor(clock * 1.3 + idx * 0.37) % 2;
    else if (pose === 'armcircle') f = Math.floor(clock * 4 + idx * 0.37) % 2;
    else if (pose === 'shrug') f = Math.floor(clock * 2 + idx * 0.37) % 2;
    else if (pose === 'tired') f = Math.floor(clock * 2.5 + idx * 0.37) % 2;
    else if (pose === 'walk' || pose === 'trudge') f = Math.floor(p._stride / 2.4) % 8;
    else if (pose === 'handshake') f = Math.floor(clock * 7) % 2;
    else if (pose === 'applaud' || pose === 'wave') f = Math.floor(clock * 5 + idx * 0.37) % 2;
    else if (pose === 'hug') f = Math.floor(clock * 2.5 + idx * 0.5) % 2;
    else if (pose === 'jockey' || pose === 'shuffle' || pose === 'block') f = Math.floor(p.anim / 3) % 2;
    else if (pose === 'stumble') f = Math.floor(p.anim / 4) % 2;
    else if (pose === 'warm' || pose === 'gloves') f = Math.floor(clock * 4 + idx * 0.37) % 2;
    else if (pose === 'clap') f = Math.floor(clock * 6 + idx * 0.37) % 2;
    else if (pose === 'look') f = Math.floor(clock * 0.6 + idx) % 2;
    else if (pose === 'stretch') f = Math.floor(clock * 0.8 + idx) % 2;
    else if (pose === 'idle' || pose === 'ready') f = Math.floor(clock * 1.6 + idx * 0.37) % 2;
    else if (pose === 'celebrate') {
      f = Math.floor(clock * (lk.cel === 7 || lk.cel === 8 ? 7 : 5) + idx) % 4;
      if ((lk.cel !== 1 && lk.cel !== 4 && lk.cel !== 11 && lk.cel !== 12) || spd < 8) { fx = 0; fy = 1; }
      if (lk.cel === 11 && spd < 8) { fx = p.x < Sim.W / 2 ? 1 : -1; fy = 0; }   // belly slide reads side-on
    }
    if (pose === 'clap' || pose === 'gloves') { fx = 0; fy = 1; }
    if (pose === 'sad' && (lk.sad === 3 || lk.sad === 4)) { fx = p.x < Sim.W / 2 ? 1 : -1; fy = 0; }   // flat out / sat down read best side-on
    if (pose === 'socks') { fx = fx < 0 ? -1 : 1; fy = 0; }   // bent double over his socks: a blob seen front-on
  }
  p._lastPose = pose;
  const K = SP.SCALE;
  // off screen: nothing to draw, and no sprite gets built for him
  if (X < -SP.AX * K || X > CW + SP.AX * K || Y < -(SP.SPR - SP.AY) * K || Y > CH + SP.AY * K + 8) return null;
  // only a few new sprites a frame: past that, show the last one he had for a frame or two
  const shadowed = curLight.sun && venueKind === 'estadio' && (p.y < SHADE_Y || p.x < SHADE_X);   // feet in the stands' shadow (only when the sun's out)
  const sec = facingSec(fx, fy);
  let e = SP.playerSprite(p, pose, f, sec, extra, shadowed, spriteBudget > 0 || !p._lastSprite || !SP.live(p._lastSprite));
  if (e && e.made) { e.made = false; spriteBudget--; }
  if (!e && CYCLES[pose]) {   // out of budget: an earlier frame of the same cycle keeps the legs going
    for (let k = 1; k < CYCLES[pose] && !e; k++) e = SP.playerSprite(p, pose, (f - k + CYCLES[pose]) % CYCLES[pose], sec, extra, shadowed, false);
  }
  if (!e) e = p._lastSprite;
  p._lastSprite = e;
  // budget to spare: build the next frame of his cycle now, so it's ready when he gets there
  if (spriteBudget > 0 && CYCLES[pose]) {
    const n = SP.playerSprite(p, pose, (f + 1) % CYCLES[pose], sec, extra, shadowed, true);
    if (n.made) { n.made = false; spriteBudget--; }
  }
  // bouncy runners spring an extra pixel off the ground on each stride (the hand-drawn frames can't show it)
  const bob = lk.run.bounce >= 1.4 && (pose === 'run' || pose === 'sprint' || pose === 'jog' || pose === 'dribble') && (f & 3) < 2 ? K : 0;
  const jy = Y - SP.AY * K - (p.jump > 0 ? 6 : 0) - bob;
  // up to his ankles in a puddle: the feet are under the water, with a ring round them
  const cut = p.wade > 0.3 && p.state === 'ok' && !(p.jump > 0) ? (p.wade > 0.6 ? 3 : 2) : 0;
  if (cut) {
    const sh = SP.AY + 1 - cut;
    g.drawImage(e.img, e.sx, e.sy, SP.SPR, sh, X - SP.AX * K, jy, SP.SPR * K, sh * K);
    const r = RING_F[1 + (Math.floor(clock * 6 + idx) & 1)]; g.drawImage(r, X - (r.width >> 1), Y - cut * K + 1 - (r.height >> 1));
  } else g.drawImage(e.img, e.sx, e.sy, SP.SPR, SP.SPR, X - SP.AX * K, jy, SP.SPR * K, SP.SPR * K);
  return e;
}

// ball sprites: 3 sizes x 4 spin frames, outlined
// the sprite sheet's ball, 4 spin frames, at the players' pixel scale
const ballSprites = [];
function makeBalls() { for (let fr = 0; fr < 4; fr++) ballSprites.push(SP.ballSprite(fr, SP.SCALE)); }

// dithered shadow blobs; ang tilts the blob for shadows cast down-right by the sun
const shadowCache = {};
function shadowSprite(w, h, ang) {
  ang = ang || 0;
  const key = w + 'x' + h + 'a' + ang; if (shadowCache[key]) return shadowCache[key];
  const ca = Math.cos(ang), sa = Math.sin(ang);
  const cw = Math.ceil(Math.abs(w * ca) + Math.abs(h * sa)) + 2, ch = Math.ceil(Math.abs(w * sa) + Math.abs(h * ca)) + 2;
  const c = document.createElement('canvas'); c.width = cw; c.height = ch;
  const g = ctx2d(c);
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const px = x + 0.5 - cw / 2, py = y + 0.5 - ch / 2;
    const u = (px * ca + py * sa) / (w / 2), v = (-px * sa + py * ca) / (h / 2), d = u * u + v * v;
    if (d > 1) continue;
    if (d < 0.45 || (x + y) % 2 === 0) { g.fillStyle = 'rgba(6,24,20,0.42)'; g.fillRect(x, y, 1, 1); }
  }
  return (shadowCache[key] = c);
}

// baked light: the stands throw the low sun's shadow over the top and left of the pitch, and the
// terraces darken toward the back under the roofs
const SHADE_Y = 10, SHADE_X = 6;   // how far the stands' shadow reaches onto the pitch (world units)
function makeShade(light) {
  const c = document.createElement('canvas');
  c.width = (W + PM * 2) * RS; c.height = (L + PM * 2) * RS;
  const g = ctx2d(c);
  const X = x => Math.round((x + PM) * RS), Y = y => Math.round((y + PM) * RS);
  const band = (x0, y0, x1, y1, a) => { g.fillStyle = `rgba(10,12,34,${a.toFixed(3)})`; g.fillRect(X(x0), Y(y0), X(x1) - X(x0), Y(y1) - Y(y0)); };
  // terraces: darker with every row back
  for (let d = 0; d < PM - 46; d += 2) {
    const a = 0.04 + 0.34 * d / (PM - 46);
    band(-PM, -48 - d, W + PM, -46 - d, a); band(-PM, L + 46 + d, W + PM, L + 48 + d, a);
    band(-48 - d, -46, -46 - d, L + 46, a); band(W + 46 + d, -46, W + 48 + d, L + 46, a);
  }
  if (!light.sun) return c;   // under cloud the stands throw no shadow
  // the sun's shadow from the top and left stands, with a dithered edge
  const S = 'rgba(8,16,40,0.28)';
  g.fillStyle = S;
  const sy = Y(SHADE_Y), sx = X(SHADE_X);
  g.fillRect(0, 0, c.width, sy); g.fillRect(0, sy, sx, c.height - sy);
  for (let y = sy; y < sy + 6; y++) for (let x = sx + ((y >> 1) & 1) * 2; x < c.width; x += 4) g.fillRect(x, y, 2, 1);
  for (let x = sx; x < sx + 6; x++) for (let y = sy + ((x >> 1) & 1) * 2; y < c.height; y += 4) g.fillRect(x, y, 1, 2);
  return c;
}

// ---------- officials, crowd, particles, effects ----------
const fx = { G: null, last: 0, ex: 0.1, exHold: 0, goalTeam: -1, goalUntil: 0, netAnim: null, shake: 0, parts: [],
  officials: [], banner: null, label: null, whistleT: 0, flagT: 0, pitch: null };
const OFFICIAL_KIT = { shirt: '#1c1c22', shorts: '#1c1c22', socks: '#1c1c22', trim: '#d8d8d8' };
const LINESMAN_KIT = { shirt: '#e8b923', shorts: '#1c1c22', socks: '#1c1c22', trim: '#1c1c22' };
const REF_KITS = [OFFICIAL_KIT, { shirt: '#e8d830', shorts: '#1c1c22', socks: '#1c1c22', trim: '#1c1c22' },
  { shirt: '#e0306a', shorts: '#1c1c22', socks: '#1c1c22', trim: '#1c1c22' }, { shirt: '#3ad0e8', shorts: '#1c1c22', socks: '#1c1c22', trim: '#1c1c22' }];

// The pitch and the shade overlay are big (about 1700x2300): cut them into 512px tiles and draw only the
// ones on screen, so the browser never has to push a whole huge canvas through every frame.
const TILE = 512;
function tiles(c) {
  const out = [];
  for (let y = 0; y < c.height; y += TILE) for (let x = 0; x < c.width; x += TILE) {
    const t = document.createElement('canvas'); t.width = Math.min(TILE, c.width - x); t.height = Math.min(TILE, c.height - y);
    ctx2d(t).drawImage(c, -x, -y); out.push({ c: t, x, y });
  }
  return out;
}
function drawTiles(ctx, ts, X, Y) {
  for (const t of ts) {
    const x = X + t.x, y = Y + t.y;
    if (x < CW + EDGE && y < CH + EDGE && x + t.c.width > -EDGE && y + t.c.height > -EDGE) ctx.drawImage(t.c, x, y);
  }
}

function initFx(G) {
  Object.assign(fx, { looks: new Map(), G, last: G.clock, ex: 0.1, exHold: 0, goalTeam: -1, goalUntil: 0, parts: [], netAnim: null, banner: null, label: null, shake: 0,
    drops: [], decals: [], patchImg: new Map(), bolt: null, critters: [], devil: null, devilT: 8 + Math.random() * 20 });
  const w = wxOf(G);
  curLight = LIGHT[w.kind] || LIGHT.sunny;
  prepTitles();
  venueKind = (G.venue && G.venue.kind) || 'estadio';
  curVenue = venueArt().DEFS[venueKind] || venueArt().DEFS.estadio;
  fx.rain = makeRain(w);
  // the ground's name, then the weather's (as they'd say it in San José), come up as the teams line up
  fx.label = { text: curVenue.name, t0: G.clock + 0.4, dur: 2.2, y: 38 };   // (under the scoreboard: the names are long)
  fx.nextLabel = { text: WX_NAMES[w.kind] || '', dur: 2.4, y: 38 };
  const mk = (name, kit, x, y, skin, hair) => ({ name, role: 'REF', kitOverride: kit, num: 0, idx: 0, skin, hair,
    x, y, vx: 0, vy: 0, fx: 0, fy: 1, anim: 0, state: 'ok', stateT: 0, jump: 0, kickAnim: 0, forcePose: null, linesman: name !== 'Ref' });
  // the ref wears black, or the first change kit that stands out from both teams' shirts (stripes included)
  const far = (a, b) => { const x = rgb(a), y = rgb(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) > 130; };
  const cols = G.teams.flatMap(t => [t.kit.shirt].concat(t.kit.stripes || []));
  const refKit = REF_KITS.find(k => cols.every(c => far(k.shirt, c))) || REF_KITS[0];
  fx.officials = [mk('Ref', refKit, W / 2 + 40, L / 2 + 20, '#e0ac85', '#3a3a3a'),
    mk('Line A', LINESMAN_KIT, -5, L / 4, '#f1c9a5', '#7a4a22'), mk('Line B', LINESMAN_KIT, W + 5, L * 0.75, '#c68a5e', '#111111')];
  const bakeKey = venueKind + '|' + w.kind + '|' + (G.venue && G.venue.slope < 0 ? 'l' : 'r');
  if (fx.pitchKind !== bakeKey) {
    if (venueKind === 'estadio') { fx.pitch = tiles(makePitch(curLight)); fx.shade = tiles(makeShade(curLight)); fx.vseats = null; fx.vcrit = []; }
    else { const v = venueArt().bake(venueKind, curLight, w.wet || 0, G.venue); fx.pitch = tiles(v.canvas); fx.shade = []; fx.vseats = v.seats; fx.vcrit = v.critters; }
    if (curVenue.sea && !fx.sea) fx.sea = venueArt().seaFrames();   // (the same for every match at the beach)
    fx.pitchKind = bakeKey;
  }
  fx.critters = venueArt().makeCritters(fx.vcrit || [], G);
}

function moveOfficial(o, tx, ty, dt, sp, faceX) {
  const dx = tx - o.x, dy = ty - o.y, d = Math.hypot(dx, dy);
  if (d < 4) { o.vx *= 0.8; o.vy *= 0.8; }
  else { const s = Math.min(sp, d * 2.5); o.vx = dx / d * s; o.vy = dy / d * s; }
  o.x += o.vx * dt; o.y += o.vy * dt; o.anim += Math.hypot(o.vx, o.vy) * dt;
  if (faceX) { o.fx = faceX; o.fy = 0; }
  else if (d >= 4) { o.fx = dx / d; o.fy = dy / d; }
  else { const b = fx.G.ball, ux = b.x - o.x, uy = b.y - o.y, l = Math.hypot(ux, uy) || 1; o.fx = ux / l; o.fy = uy / l; }
}

function updateFx(G, dt) {
  const b = G.ball;
  const [ref, la, lb] = fx.officials;
  let tx = clamp(b.x + (b.x < W / 2 ? 42 : -42), 20, W - 20), ty = clamp(b.y + (b.y < L / 2 ? 26 : -26), 20, L - 20);
  if (G.state === 'halftime') { tx = -20; ty = L / 2; }            // off to the dressing room with the players
  else if (G.state === 'fulltime') { tx = W / 2 + 30; ty = L / 2; }
  // a stoppage: he runs to the spot; a card: he walks up to the player and holds it up
  const cs = G.cardShow;
  let refSp = 62, cardUp = false;
  if (cs) {
    tx = cs.p.x + (cs.p.x < W / 2 ? 16 : -16); ty = cs.p.y + 2; refSp = Math.max(140, Math.hypot(ref.x - tx, ref.y - ty) * 3.5);
    cardUp = Math.hypot(ref.x - tx, ref.y - ty) < 9 && G.clock - cs.t0 > 0.3;
  } else if (G.state === 'foul' && G.foul) { tx = clamp(G.foul.x + 22, 10, W - 10); ty = clamp(G.foul.y + 16, 10, L - 10); refSp = 120; }
  moveOfficial(ref, tx, ty, dt, refSp, cs && cardUp ? Math.sign(cs.p.x - ref.x) || 1 : 0);
  fx.refCard = cardUp ? cs.color : null;
  // linesmen shadow the ball down their half, stepping aside for a throw-in taker on their line
  const thr = G.state === 'setpiece' && G.sp.type === 'throw' ? G.sp : null;
  const lsY = (lo, hi, side) => { let y = clamp(b.y, lo, hi); if (thr && (side < 0 ? thr.x <= 0 : thr.x >= W) && Math.abs(y - thr.y) < 16) y = thr.y + (thr.y + 18 < hi ? 18 : -18); return y; };
  moveOfficial(la, -5, lsY(15, L / 2, -1), dt, 70, 1);
  moveOfficial(lb, W + 5, lsY(L / 2, L - 15, 1), dt, 70, -1);
  fx.whistleT -= dt; fx.flagT -= dt;
  ref.forcePose = fx.refCard ? 'flag' : fx.whistleT > 0 && Math.hypot(ref.vx, ref.vy) < 20 ? (fx.whistleT > 0.55 ? 'whistle' : 'point') : null;
  la.forcePose = lb.forcePose = fx.flagT > 0 ? 'flag' : null;
  // crowd excitement follows the danger
  let target = 0.12;
  for (const gy of [0, L]) { const d = Math.hypot(b.x - W / 2, b.y - gy); if (d < 160 * S.PS) target = Math.max(target, 0.12 + 0.45 * (1 - d / (160 * S.PS))); }
  fx.exHold -= dt;
  if (fx.exHold <= 0) fx.ex += (target - fx.ex) * Math.min(1, dt * 1.2);
  if (G.clock > fx.goalUntil) fx.goalTeam = -1;
  fx.shake = Math.max(0, fx.shake - dt * 10);
  for (const t of G.teams) for (const p of t.players) if (p.state === 'slide' && Math.random() < 0.6) turf(p.x, p.y, 1, p.fx, p.fy);
  updateWeatherFx(G, dt);
  if (fx.critters.length) venueArt().updateCritters(fx.critters, G, dt, sounds);
  updateDust(G, dt);
  const parts = fx.parts;
  for (let i = parts.length - 1; i >= 0; i--) {
    const q = parts[i];
    q.life -= dt;
    if (q.puff) { q.r += dt * 3; q.vx += ((wxOf(G).wx || 0) * 0.6 - q.vx) * dt; q.vz *= 1 - dt * 2; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; if (q.life <= 0) parts.splice(i, 1); continue; }
    q.vz -= (q.conf ? 30 : 260) * dt;
    if (q.conf) { q.vx = Math.sin(G.clock * 6 + q.ph) * 14; q.vz = Math.max(q.vz, -18); }
    q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
    if (q.z < 0) { q.z = 0; q.vx *= 0.5; q.vy *= 0.5; q.vz = 0; if (!q.conf) q.life = Math.min(q.life, 0.4); }
    if (q.life <= 0) parts.splice(i, 1);
  }
}

// ---------- dust ----------
// A dry, bare ground kicks up dust: from running feet, slides, a bouncing or bobbling ball, and now and then a
// dust devil spins across the plaza. It drifts with the wind and fades. (Wet ground makes mud instead.)
const sounds = [];   // little sounds the picture makes (a dog barking...): game.js plays and clears them
const dusty = () => curVenue.dust > 0 && wxOf(fx.G).wet < 0.3;
function puff(x, y, n, size, up) {
  for (let i = 0; i < n; i++) fx.parts.push({ puff: true, x: x + (Math.random() - 0.5) * 4, y: y + (Math.random() - 0.5) * 2, z: Math.random() * 2,
    vx: (Math.random() - 0.5) * 10, vy: (Math.random() - 0.5) * 6, vz: (up || 4) * (0.5 + Math.random()), life: 0.7 + Math.random() * 0.7, life0: 1.4, r: size * (0.7 + Math.random() * 0.6) });
}
function updateDust(G, dt) {
  if (!dusty()) return;
  const k = curVenue.dust, w = wxOf(G);
  for (const t of G.teams) for (const p of t.players) {
    const spd = Math.hypot(p.vx, p.vy);
    if (p.state === 'slide' || p.state === 'dive') { if (Math.random() < dt * 20 * k) puff(p.x, p.y, 1, 3.5, 6); }
    else if (spd > 50 && p.state === 'ok' && Math.random() < dt * spd / 100 * k) puff(p.x - p.vx * 0.03, p.y - p.vy * 0.03, 1, 2.2, 3);
  }
  const b = G.ball, bs = Math.hypot(b.vx, b.vy);
  if (b.z < 0.6 && !b.owner && bs > 140 && Math.random() < dt * 6 * k) puff(b.x, b.y, 1, 1.8, 2);
  // the dust devil (the plaza on a dry day): a little spinning column that crosses the pitch and dies away
  if (venueKind === 'plaza') {
    fx.devilT -= dt;
    if (!fx.devil && fx.devilT <= 0) { const y = cam.y + (Math.random() - 0.5) * 120; fx.devil = { x: cam.x - 190, y, vx: 30 + Math.random() * 20, vy: (Math.random() - 0.5) * 12, t: 0 }; fx.devilT = 25 + Math.random() * 30; }
    const d = fx.devil;
    if (d) {
      d.t += dt; d.x += (d.vx + (w.wx || 0)) * dt; d.y += d.vy * dt;
      const a = d.t * 9;
      if (Math.random() < dt * 30) fx.parts.push({ puff: true, x: d.x + Math.cos(a) * 5, y: d.y + Math.sin(a) * 2, z: Math.random() * 6, vx: -Math.sin(a) * 18, vy: Math.cos(a) * 6, vz: 14 + Math.random() * 10, life: 1, life0: 1.4, r: 2 + Math.random() * 2.5 });
      if (d.t > 9) fx.devil = null;
    }
  }
}
// dithered dust blobs, a few sizes; drawn faded by age
const puffCache = {};
function puffSprite(r) {
  r = Math.max(1, Math.round(r)); if (puffCache[r]) return puffCache[r];
  const n = r * 2 * RS + 2, c = document.createElement('canvas'); c.width = c.height = n;
  const g = ctx2d(c), m = n / 2;
  for (let y = 0; y < n; y += 2) for (let x = 0; x < n; x += 2) {
    const d = Math.hypot(x + 1 - m, y + 1 - m) / (r * RS);
    if (d > 1 || (d > 0.6 && ((x + y) >> 1) & 1)) continue;
    g.fillStyle = d < 0.5 ? 'rgb(214,192,152)' : 'rgb(196,170,128)'; g.fillRect(x, y, 2, 2);
  }
  return (puffCache[r] = c);
}

const TURF = ['#2f7a2b', '#5aa84a', '#6b4f2a', '#3b8c36', '#7fbf5a'];
function turf(x, y, n, dx, dy) {
  for (let i = 0; i < n; i++) fx.parts.push({ x: x + (Math.random() - 0.5) * 3, y: y + (Math.random() - 0.5) * 2, z: 0.5,
    vx: (dx || 0) * 25 + (Math.random() - 0.5) * 40, vy: (dy || 0) * 25 + (Math.random() - 0.5) * 30, vz: 25 + Math.random() * 45,
    life: 0.8 + Math.random() * 0.5, col: (curVenue.turf || TURF)[(Math.random() * (curVenue.turf || TURF).length) | 0], size: Math.random() < 0.3 ? 2 : 1 });
}
function confetti(team, end) {
  const cols = [team.kit.shirt, team.kit.stripes || team.kit.shorts, '#ffffff', '#ffe14a'];
  const y0 = end < 0 ? -58 : L + 56;
  for (let i = 0; i < 160; i++) fx.parts.push({ conf: true, ph: Math.random() * 6, x: W / 2 + (Math.random() - 0.5) * 260, y: y0 + (Math.random() - 0.5) * 18,
    z: 20 + Math.random() * 60, vx: 0, vy: (end < 0 ? 1 : -1) * (6 + Math.random() * 14), vz: -5, life: 3 + Math.random() * 2,
    col: cols[i % cols.length], size: 2 });
}

// ---------- weather ----------
// Everything here is drawn on the sprites' art grid (one art pixel = one world unit = SP.SCALE screen pixels)
// or, for the rain itself, in screen pixels. The sim owns the weather (G.weather): how hard it rains, the
// wind, and the patches of water and mud with their shapes and depth; this only draws them.
const K2 = 2;                                   // screen pixels per art pixel (= SP.SCALE, which loads later)
const abgr = (hex, a) => { const [r, g, b] = rgb(hex); return ((Math.round(a * 255) << 24) | (b << 16) | (g << 8) | r) >>> 0; };
const WX_NAMES = { sunny: 'SOLEADO', overcast: 'NUBLADO', drizzle: 'PELO DE GATO', rain: 'AGUACERO', storm: 'TEMPORAL' };
const noWeather = { kind: 'sunny', cfg: { rain: 0, wind: 0 }, patches: [], wet: 0, rain: 0, wx: 0, wy: 0, gust: 1, soak: 0 };
const wxOf = G => (G && G.weather) || noWeather;

// a patch of standing water or churned mud, at one of 16 sizes as it grows (drawn again only when it grows)
const PATCH_STAGES = 16;
const PAL_WATER = { bank: abgr('#34444f', 0.92), lip: abgr('#a9bccb', 0.92), deep: abgr('#495d70', 0.92), base: abgr('#5a7389', 0.9),
  sky: abgr('#879eb1', 0.9), glint: abgr('#e2ecf2', 0.95), rimMud: abgr('#5c4930', 0.7), rimGrass: abgr('#285a2a', 0.45) };
const PAL_MUD = { base: abgr('#6a4b2e', 0.96), dark: abgr('#54391f', 0.96), clod: abgr('#8c6a43', 0.97), under: abgr('#3f2b18', 0.96),
  edge: abgr('#4f5328', 0.8), pool: abgr('#5c6c79', 0.9), shine: abgr('#a9b6c0', 0.95), stud: abgr('#46301b', 0.96), spat: abgr('#5c4630', 0.55) };
function patchImage(pt) {
  const st = Math.round(pt.scale * PATCH_STAGES);
  if (!st) return null;
  let e = fx.patchImg.get(pt);
  if (e && e.st === st) return e;
  const s = st / PATCH_STAGES, ext = Math.ceil(pt.ext * s) + 4, n = ext * 2 + 1;
  const c = document.createElement('canvas'); c.width = c.height = n;
  const g = ctx2d(c), img = g.createImageData(n, n), px = new Uint32Array(img.data.buffer);
  const h = (x, y, k) => hash3(x * 7 + k, y * 13 - k, pt.seed) / 4294967296;
  // a lumpy edge: the ellipse distance nudged by a coarse noise, so it isn't a perfect oval
  const lump = (x, y) => {
    const gx = Math.floor(x / 4), gy = Math.floor(y / 4), fx_ = x / 4 - gx, fy_ = y / 4 - gy;
    const v = (a, b) => h(a, b, 99);
    return (v(gx, gy) * (1 - fx_) + v(gx + 1, gy) * fx_) * (1 - fy_) + (v(gx, gy + 1) * (1 - fx_) + v(gx + 1, gy + 1) * fx_) * fy_ - 0.5;
  };
  const q = (x, y) => {
    const X = x - ext, Y = y - ext; let m = 9;
    for (const [ox, oy, rx, ry] of pt.parts) { const u = (X - ox * s) / (rx * s), v = (Y - oy * s) / (ry * s); m = Math.min(m, u * u + v * v); }
    return m + lump(x, y) * 0.35;
  };
  const water = pt.kind === 'water', P = water ? PAL_WATER : PAL_MUD, deepMud = pt.level > 0.6;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const qq = q(x, y), r = h(x, y, 1);
    let col = 0;
    if (water) {
      if (qq < 1) {
        const e = 1 - qq;
        if (q(x, y - 1) >= 1 || q(x, y - 2) >= 1) col = P.bank;                  // the far bank's shadow on the water
        else if (q(x, y + 1) >= 1) col = P.lip;                                  // the near edge catches the sky
        else if (r < 0.012 && e > 0.25) col = P.glint;
        else if (((x * 2 + y * 3 + (pt.seed & 15)) % 13) < 2 && e > 0.2 && lump(x * 3, y * 3) > 0.05) col = P.sky;   // broken streaks of reflected sky
        else col = e > 0.45 ? P.deep : P.base;
      } else if (qq < 1.3 && r < (qq < 1.15 ? 0.8 : 0.35)) col = r < 0.45 ? P.rimMud : P.rimGrass;   // wet, trodden rim
    } else {
      if (qq < 1) {
        const e = 1 - qq;
        if (e < 0.16) col = r < 0.55 ? P.edge : 0;                                // ragged where it meets the grass
        else if (deepMud && e > 0.5 && lump(x * 2, y * 2) > 0.22) col = r < 0.06 ? P.shine : P.pool;   // water lying in it
        else if (r < 0.07) col = P.clod;                                         // a clod, lit on top...
        else if (h(x, y - 1, 1) < 0.07 && h(x, y - 1, 1) >= 0) col = P.under;   // ...with its shadow under it
        else if (x % 5 === 0 && y % 3 === 0 && r < 0.4) col = P.stud;            // stud marks
        else if (deepMud && r > 0.99) col = P.shine;
        else col = (x + y) & 1 && r < 0.6 ? P.dark : P.base;
      } else if (qq < 1.25 && r < 0.22) col = P.spat;                            // spatter round it
    }
    if (col) px[y * n + x] = col;
  }
  g.putImageData(img, 0, 0);
  e = { st, c, ext };
  fx.patchImg.set(pt, e);
  return e;
}
function drawPatches(ctx, G, ox, oy) {
  for (const pt of wxOf(G).patches) {
    const e = patchImage(pt); if (!e) continue;
    const X = Math.round((pt.x - e.ext) * RS) + ox, Y = Math.round((pt.y - e.ext) * RS) + oy, n = e.c.width * K2;
    if (X > CW + EDGE || Y > CH + EDGE || X + n < -EDGE || Y + n < -EDGE) continue;
    ctx.drawImage(e.c, X, Y, n, n);
  }
}

// tiny pixel animations: a raindrop landing on grass, and a ripple ring on water
function frames(rowsList, col) {
  return rowsList.map((rows, i) => {
    const c = document.createElement('canvas'); c.width = rows[0].length * K2; c.height = rows.length * K2;
    const g = ctx2d(c); g.fillStyle = col[i] || col[col.length - 1];
    rows.forEach((r, y) => { for (let x = 0; x < r.length; x++) if (r[x] !== '.') g.fillRect(x * K2, y * K2, K2, K2); });
    return c;
  });
}
const SPLASH_F = frames([['...', '.w.', '...'], ['w.w', '.w.', '...'], ['w...w', '.....', '..w..'], ['.w.w.', 'w...w', '.....']],
  ['rgba(226,236,246,0.9)', 'rgba(226,236,246,0.85)', 'rgba(226,236,246,0.6)', 'rgba(226,236,246,0.32)']);
const RING_F = frames([['.w.', 'w.w', '.w.'], ['.www.', 'w...w', '.www.'], ['..www..', 'w.....w', '..www..'], ['..wwwww..', 'w.......w', '..wwwww..']],
  ['rgba(214,228,238,0.85)', 'rgba(214,228,238,0.7)', 'rgba(214,228,238,0.5)', 'rgba(214,228,238,0.28)']);
const SPLASH_FPS = 16;

// the rain itself: three layers of streaks tiled over the screen, near ones longer, brighter and faster,
// slanted with the wind and drifting with the camera a little (the far layer is the finer one)
function makeRain(w) {
  const r = w.cfg.rain; if (!r) return null;
  const slant = clamp(w.dirX * w.cfg.wind / 22, -0.55, 0.55), drizzle = r < 0.4;
  const R = rng(4242);
  // (a drizzle is finer: thin, short, faint streaks, falling slowly, but lots of them)
  const spec = drizzle ? [   // tile w, h, drops per tile, length px, thickness px, colour, speed px/s, parallax
    [331, 211, 70, 4, 1, 'rgba(206,218,236,0.3)', 300, 0.5],
    [359, 229, 40, 6, 1, 'rgba(218,228,244,0.38)', 460, 0.8],
    [383, 241, 8, 8, 1, 'rgba(232,240,255,0.42)', 620, 1.1],
  ] : [
    [331, 211, 80 * r + 10, 4, 1, 'rgba(200,214,234,0.38)', 300, 0.5],
    [359, 229, 46 * r + 4, 8, 2, 'rgba(214,226,244,0.42)', 520, 0.8],
    [383, 241, 20 * r, 14, 2, 'rgba(232,240,255,0.5)', 800, 1.1],
  ];
  return spec.filter(q => q[2] >= 1).map(([tw, th, cnt, len, thick, col, speed, par]) => {
    const c = document.createElement('canvas'); c.width = tw; c.height = th;
    const g = ctx2d(c); g.fillStyle = col;
    for (let i = 0; i < cnt; i++) {
      const x0 = Math.floor(R() * tw / 2) * 2, y0 = Math.floor(R() * th / 2) * 2;
      for (let k = 0; k < len; k += 2) {
        // each piece wraps round the tile's edges, so the tiles join up seamlessly
        const x = ((x0 + Math.round(k * slant / 2) * 2) % tw + tw) % tw, y = (y0 + k) % th;
        g.fillRect(x, y, thick, 2); if (x + thick > tw) g.fillRect(x - tw, y, thick, 2);
      }
    }
    return { c, w: tw, h: th, speed, par, slant, off: R() * th };
  });
}
function drawRain(ctx, w) {
  const vis = clamp(w.rain / (w.cfg.rain || 1), 0.4, 1.2);   // showers come and go
  ctx.save(); ctx.globalAlpha = Math.min(1, 0.55 + 0.45 * vis);
  for (const L of fx.rain) {
    let oy = L.off - cam.y * RS * L.par, ox = L.off * L.slant - cam.x * RS * L.par;
    oy = ((Math.round(oy / 2) * 2) % L.h + L.h) % L.h; ox = ((Math.round(ox / 2) * 2) % L.w + L.w) % L.w;
    for (let y = oy - L.h; y < CH + EDGE; y += L.h) for (let x = ox - L.w; x < CW + EDGE; x += L.w) ctx.drawImage(L.c, x, y);
  }
  ctx.restore();
}

// floodlit shadows: one faint shadow thrown away from each corner pylon, darkest where they cross under him
const floodCache = {};
function floodShadow(len, wid) {
  const key = len + 'x' + wid; if (floodCache[key]) return floodCache[key];
  const n = Math.ceil(len * 2 + 6), c = document.createElement('canvas'); c.width = n; c.height = Math.ceil(n * 0.6);
  const g = ctx2d(c), cx = n / 2, cy = c.height / 2;
  const dirs = [[0.86, 0.5], [-0.86, 0.5], [0.86, -0.5], [-0.86, -0.5]];
  for (let y = 0; y < c.height; y++) for (let x = 0; x < n; x++) {
    const px = x + 0.5 - cx, py = (y + 0.5 - cy) * 1.6;
    let k = 0;
    for (const [dx, dy] of dirs) {
      const along = px * dx + py * dy, side = -px * dy + py * dx;
      if (along > -1.5 && along < len && Math.abs(side) < wid * (1 - along / len * 0.4)) k++;
    }
    if (Math.hypot(px, py * 0.8) < wid * 1.3) k = Math.max(k, 3);   // where his feet meet the ground
    if (!k || (k === 1 && (x + y) % 2)) continue;
    g.fillStyle = `rgba(6,24,20,${[0, 0.2, 0.3, 0.38, 0.44][Math.min(k, 4)]})`; g.fillRect(x, y, 1, 1);
  }
  return (floodCache[key] = c);
}

// a skid mark left on the pitch by a slide, a dive or a slip: crushed wet grass, or a gouge in the mud
// A slide's mark grows under him as he goes (drawn again into the same decal, dc, each time he's moved on a
// bit); final adds the tapered end where he stopped. The edge's raggedness depends only on the distance from
// the start, so the part already drawn doesn't flicker as it grows.
function addDecal(x0, y0, x1, y1, mud, dc, final = true) {
  if (fx.replay) return dc;   // (a replayed slide has already left its mark)
  const d = Math.hypot(x1 - x0, y1 - y0); if (d < (dc ? 1 : 4)) return dc;
  const minX = Math.floor(Math.min(x0, x1)) - 4, minY = Math.floor(Math.min(y0, y1)) - 4;
  const c = document.createElement('canvas'); c.width = Math.ceil(Math.abs(x1 - x0)) + 9; c.height = Math.ceil(Math.abs(y1 - y0)) + 9;
  const g = ctx2d(c), R = rng(hash3(x0 | 0, y0 | 0, 7));
  const core = mud ? 'rgba(84,57,31,0.8)' : 'rgba(24,70,30,0.42)', dark = mud ? 'rgba(60,40,22,0.85)' : 'rgba(20,60,26,0.5)',
    edge = mud ? 'rgba(108,78,48,0.55)' : 'rgba(30,84,34,0.26)';
  const nx = -(y1 - y0) / d, ny = (x1 - x0) / d;
  // body-wide: a dark groove down the middle (his heel), churned either side, widest just before he stopped
  const done = new Set();
  const dot = (x, y, col) => { const X = Math.round(x), Y = Math.round(y), k = X + ',' + Y; if (done.has(k)) return; done.add(k); g.fillStyle = col; g.fillRect(X, Y, 1, 1); };
  for (let t = 0; t <= d; t += 0.5) {
    const k = t / d, left = d - t, w = 2.6 * (0.45 + Math.min(t / 12, 1) * 0.55) * (final && left < 6 ? left / 6 * 0.7 + 0.3 : 1);
    const x = x0 + (x1 - x0) * k - minX, y = y0 + (y1 - y0) * k - minY;
    dot(x, y, dark);
    for (let o = 1; o <= 3; o++) for (const sd of [-1, 1]) {
      const r = R(); if (o > w || (o > w - 1 && r < 0.4)) continue;   // a ragged outer edge
      dot(x + nx * o * sd, y + ny * o * sd, o > w - 1 ? edge : core);
    }
  }
  if (mud && final) { g.fillStyle = 'rgba(140,106,67,0.9)'; for (let i = 0; i < 3; i++) g.fillRect(Math.round(x1 - minX + (R() - 0.5) * 5), Math.round(y1 - minY + (R() - 0.5) * 4), 1, 1); }   // the mud pushed up at the end
  if (dc) { dc.c = c; dc.x = minX; dc.y = minY; return dc; }
  dc = { c, x: minX, y: minY };
  fx.decals.push(dc);
  if (fx.decals.length > 60) fx.decals.shift();
  return dc;
}
function drawDecals(ctx, ox, oy) {
  for (const dc of fx.decals) {
    const X = Math.round(dc.x * RS) + ox, Y = Math.round(dc.y * RS) + oy;
    if (X > CW + EDGE || Y > CH + EDGE || X + dc.c.width * K2 < -EDGE || Y + dc.c.height * K2 < -EDGE) continue;
    ctx.drawImage(dc.c, X, Y, dc.c.width * K2, dc.c.height * K2);
  }
}

const WATER_DROPS = ['#d4e2ee', '#a8bccb', '#eef4f8'], MUD_CLODS = ['#5a4026', '#6e5034', '#4a3320'];
function spray(x, y, n, cols, up, dx, dy) {
  for (let i = 0; i < n; i++) fx.parts.push({ x: x + (Math.random() - 0.5) * 3, y: y + (Math.random() - 0.5) * 2, z: 0.5,
    vx: (dx || 0) * 30 + (Math.random() - 0.5) * 55, vy: (dy || 0) * 30 + (Math.random() - 0.5) * 40, vz: (up || 40) * (0.6 + Math.random() * 0.8),
    life: 0.5 + Math.random() * 0.3, col: cols[(Math.random() * cols.length) | 0], size: Math.random() < 0.25 ? 2 : 1 });
}
function ripple(x, y) { if (fx.drops.length < 160) fx.drops.push({ x, y, t0: fx.last, ring: true }); }

// the weather's part of a frame's update: splashes, muddy kits, skid marks, the rain's drift
function updateWeatherFx(G, dt) {
  const w = wxOf(G), b = G.ball, wet = w.wet, storm = w.kind === 'storm';
  if (fx.rain) for (const L of fx.rain) L.off += L.speed * dt * (0.75 + 0.35 * (w.gust || 1));
  // raindrops landing in view: a little crown on the grass, a ring on a puddle
  if (w.rain > 0) {
    let n = w.rain * 150 * dt;
    while (n > 0 && fx.drops.length < 160) {
      if (n < 1 && Math.random() > n) break;
      n--;
      const x = cam.x + (Math.random() - 0.5) * (VW + 20), y = cam.y + (Math.random() - 0.5) * (VH + 20);
      if (x < -26 || x > W + 26 || y < -36 || y > L + 36) continue;   // (not on the fans' heads)
      const ring = w.patches.length > 0 && S.surface(x, y)[0] > 0.15;
      fx.drops.push({ x, y, t0: fx.last, ring });
    }
  }
  for (let i = fx.drops.length - 1; i >= 0; i--) if (fx.last - fx.drops[i].t0 > 4 / SPLASH_FPS) fx.drops.splice(i, 1);
  if (wet < 0.3) return;
  // the ball skimming over the wet grass throws up a spray behind it
  const bs = Math.hypot(b.vx, b.vy);
  if (!b.owner && b.z < 0.6 && bs > 110 && Math.random() < dt * bs / 14) spray(b.x, b.y, 1, WATER_DROPS, 25, -b.vx / bs * 0.5, -b.vy / bs * 0.5);
  const people = G.teams[0].players.concat(G.teams[1].players, fx.officials);
  if (w.patches.length) for (const o of fx.officials) [o.wade, o.mud] = S.surface(o.x, o.y);   // (the sim does the players)
  for (const p of people) {
    const spd = Math.hypot(p.vx, p.vy);
    // feet in the water: splashing and rings; in the mud: clods flicked up
    if (p.wade > 0.15 && spd > 15 && Math.random() < dt * spd / 22) { spray(p.x, p.y, 2, WATER_DROPS, 35); if (Math.random() < 0.4) ripple(p.x, p.y + 1); }
    else if (p.mud > 0.3 && spd > 40 && Math.random() < dt * spd / 40) spray(p.x, p.y, 1, MUD_CLODS, 30);
    else if (spd > 60 && Math.random() < dt * spd * wet / 70) spray(p.x, p.y, 1, WATER_DROPS, 18);
    // mud on the kit: a slide, a fall or a dive in the wet; in a storm, just running about
    let m = (p.mud || 0) * spd * dt * 0.012 + (p.wade || 0) * spd * dt * 0.004 + (storm ? spd * dt * 0.00012 : 0);
    if (p.state === 'slide') m += dt * (storm ? 2.2 : 1.1);
    else if (p.state === 'dive') m += dt * (storm ? 1.8 : 0.9);
    else if (p.state === 'down') m += dt * (storm ? 0.9 : 0.45);
    if (m > 0 && !fx.replay) { p._mudAmt = Math.min(3.2, (p._mudAmt || 0) + m); p._mudLv = Math.min(3, Math.floor(p._mudAmt)); }
    // skid marks from slides and dives
    const skid = p.state === 'slide' || p.state === 'dive';
    if (skid && !p._skid && !fx.replay) {
      p._skid = { x: p.x, y: p.y, mud: storm || (p.mud || 0) > 0.2 || S.surface(p.x, p.y)[1] > 0.2, dc: null, lx: p.x, ly: p.y };
      if (p.state === 'slide') spray(p.x, p.y, 6, p.mud > 0.2 ? MUD_CLODS : WATER_DROPS, 45, p.fx, p.fy);
    } else if (skid && p._skid && Math.hypot(p.x - p._skid.lx, p.y - p._skid.ly) >= 1.5) {   // drawn as he goes
      const k = p._skid; k.lx = p.x; k.ly = p.y;
      k.dc = addDecal(k.x, k.y + 1, p.x, p.y + 1, k.mud, k.dc, false);
    } else if (!skid && p._skid) {
      const k = p._skid; addDecal(k.x, k.y + 1, p.x, p.y + 1, k.mud, k.dc, true); p._skid = null;
    }
    if (skid && Math.random() < dt * 25) spray(p.x, p.y, 1, p.mud > 0.2 ? MUD_CLODS : WATER_DROPS, 35, p.fx, p.fy);
  }
}

// lightning: the picture whites out, dips, flashes again and fades (and the thunder comes a moment later)
function flashLevel(t) {
  const bt = fx.bolt; if (!bt) return 0;
  const a = t - bt.t0, k = 0.5 + 0.5 * bt.near;
  if (a < 0) return 0;
  if (a > 0.6) { fx.bolt = null; return 0; }
  return k * (a < 0.05 ? 1 : a < 0.1 ? 0.15 : a < 0.17 ? 0.85 : 0.85 * (1 - (a - 0.17) / 0.43));
}
// the sky's light over the picture: the grey of the day, the rain's veil, the rain, the lightning
function drawSky(ctx, G, t) {
  const L_ = curLight, w = wxOf(G), fl = flashLevel(t);
  if (L_.tint && fl < 0.4) {
    ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = L_.tint; fullRect(ctx); ctx.globalCompositeOperation = 'source-over';
  }
  if (L_.haze) { ctx.fillStyle = `rgba(186,196,212,${(L_.haze * (0.6 + 0.4 * w.rain / (w.cfg.rain || 1))).toFixed(3)})`; fullRect(ctx); }
  if (fx.rain) drawRain(ctx, w);
  if (fl > 0) { ctx.fillStyle = `rgba(236,242,255,${(fl * 0.6).toFixed(3)})`; fullRect(ctx); }
}

// mountain cloud drifting over the coffee: a few big dithered banks, thicker on a grey day
let fogBanks = null;
function drawFog(ctx, G, ox, oy, t) {
  if (!fogBanks) {
    fogBanks = [];
    for (let k = 0; k < 3; k++) {
      const w = 150 + k * 40, h = 46 + k * 10, c = document.createElement('canvas'); c.width = w * RS; c.height = h * RS;
      const g = ctx2d(c), R_ = rng(300 + k);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const u = (x - w / 2) / (w / 2), v = (y - h / 2) / (h / 2), d = u * u + v * v + (R_() - 0.5) * 0.25;
        if (d < 0.35 || (d < 1 && ((x + y) & 1) === 0 && R_() < 1 - d)) { g.fillStyle = d < 0.35 ? 'rgba(232,236,240,0.55)' : 'rgba(232,236,240,0.4)'; g.fillRect(x * RS, y * RS, RS, RS); }
      }
      fogBanks.push(c);
    }
  }
  const w = wxOf(G), thick = { sunny: 0.35, overcast: 0.7, drizzle: 0.8, rain: 0.75, storm: 0.6 }[w.kind] || 0.5;
  const span = W + 400;
  ctx.globalAlpha = thick;
  for (let k = 0; k < 6; k++) {
    const c = fogBanks[k % 3], sp = 4 + k * 1.7 + Math.abs(w.wx || 0) * 0.3;
    const x = ((k * 173 + t * sp) % span + span) % span - 200, y = (k * 211) % (L + 160) - 80;
    const X = Math.round(x * RS) + ox, Y = Math.round(y * RS) + oy;
    if (X > CW + EDGE || Y > CH + EDGE || X + c.width < -EDGE || Y + c.height < -EDGE) continue;
    ctx.drawImage(c, X, Y);
  }
  ctx.globalAlpha = 1;
}

// fans' umbrellas: a domed canopy in two colours (or, in a storm, now and then blown inside out)
const brollyCache = new Map();
function brolly(c1, c2, inv) {
  const key = c1 + c2 + inv; let c = brollyCache.get(key); if (c) return c;
  const rows = inv
    ? ['o.............o', 'oa...........ao', '.oaA.......Aao.', '..oaAa...aAao..', '...ooaAoAaoo...', '......ooo......', '.......o.......', '.......o.......']
    : ['.....ooooo.....', '...ooaAaAaoo...', '..oaAaAaAaAao..', '.oaAaAaAaAaAao.', 'oaAaAaAaAaAaAao', 'ooo.ooo.ooo.ooo', '.......o.......', '.......o.......'];
  c = document.createElement('canvas'); c.width = 15; c.height = rows.length;
  const g = ctx2d(c), pal = { o: OUTLINE, a: c1, A: c2 };
  rows.forEach((r, y) => { for (let x = 0; x < r.length; x++) if (r[x] !== '.') {
    // panels: two columns of each colour; lit from the upper left
    let col = r[x] === 'o' ? OUTLINE : Math.floor((x + 1) / 2) % 2 ? c1 : c2;
    if (r[x] !== 'o' && x > 8) col = shade(col, -0.22);
    g.fillStyle = col; g.fillRect(x, y, 1, 1);
  } });
  brollyCache.set(key, c);
  return c;
}
const BROLLY_COLS = [['#e02828', '#f2f2ea'], ['#2a5ad8', '#f2f2ea'], ['#22222e', '#3a3a48'], ['#f0c020', '#2a9a44'], ['#d23cc8', '#ffd21a'], ['#14b4a0', '#f2f2ea']];
const PONCHO_COLS = ['#f2d43a', '#dfe6ee', '#3a8ad8', '#d83a3a', '#3ac06a', '#ff8a1a'];
// how the weather thins the crowd and dresses it: share of empty seats, ponchos (hood up), umbrellas
const CROWD_WX = { sunny: [0, 0, 0], overcast: [0.05, 0.03, 0.02], drizzle: [0.1, 0.15, 0.12], rain: [0.2, 0.4, 0.16], storm: [0.36, 0.55, 0.09] };

// the HUD's weather icon, by the clock: 13x9 pixels at the HUD's 2x, two frames for falling drops
const WX_ICON = {
  sunny: ['......y......', '..y...y...y..', '....ooooo....', '...oYYYYyo...', 'yy.oYYYYyo.yy', '...oYyyyyo...', '....ooooo....', '..y...y...y..', '......y......'],
  overcast: ['.............', '.....ooo.....', '...ooWWWoo...', '..oWWWWWWWoo.', '.oWWWWWWWWWWo', 'oWWWWWWWWWWgo', 'oWgggggggggo.', '.ooooooooooo.', '.............'],
  drizzle: ['.....ooo.....', '...ooWWWoo...', '..oWWWWWWWoo.', '.oWWWWWWWWWgo', '.oWggggggggo.', '..oooooooooo.', '.............', '...b....b....', '.............'],
  rain: ['.....ooo.....', '...ooGGGoo...', '..oGGGGGGGoo.', '.oGGGGGGGGGdo', '.oGddddddddo.', '..oooooooooo.', '..b..b..b..b.', '.b..b..b..b..', '.............'],
  storm: ['.....ooo.....', '...ooDDDoo...', '..oDDDDDDDoo.', '.oDDDDDDDDDdo', '.oDddYdddddo.', '..ooYYoooooo.', '..b.YY..b..b.', '.b..Y..b..b..', '...Y.........'],
};
const WX_ICON_PAL = { o: '#14101c', y: '#ffd83a', Y: '#fff07a', W: '#eef0f6', g: '#aab2c4', G: '#9aa4b8', d: '#6a7488', D: '#5a6276', b: '#6ac8ff', ' ': '#5a6276' };
const wxIconCache = {};
function wxIcon(kind, f) {
  const key = kind + f; if (wxIconCache[key]) return wxIconCache[key];
  const rows = WX_ICON[kind], c = document.createElement('canvas'); c.width = 26; c.height = 18;
  const g = ctx2d(c);
  rows.forEach((r, y) => { for (let x = 0; x < r.length; x++) {
    const ch = r[x]; if (ch === '.') continue;
    let yy = y;
    if (ch === 'b' && f) yy = y + (y >= 7 ? -1 : 1);   // the drops fall a pixel between frames
    g.fillStyle = WX_ICON_PAL[ch]; g.fillRect(x * 2, yy * 2, 2, 2);
  } });
  return (wxIconCache[key] = c);
}

// bright, mixed crowd colours (plus each team's kit, see fanLook)
const NEUTRAL = ['#ff7a1a', '#f0f0ea', '#d23cc8', '#7a3cd0', '#ffd21a', '#28b4e8', '#e02828', '#22222e', '#2a9a44',
  '#ff9ad0', '#8a5a2a', '#3060d0', '#14b4a0', '#c8c8c0'];
const FAN_SKIN = ['#f1c9a5', '#e0ac85', '#c68a5e', '#9b6440', '#6e4428', '#f5d6bc'];
const FAN_HAIR = ['#2b1d12', '#4a2f1a', '#111111', '#7a4a22', '#e0b850', '#8c2f12', '#a8a8a8', '#1a1a1a'];
const FAN_PANTS = ['#2c3a6a', '#2a2a30', '#6a5a40', '#3a4a7a', '#4a4a52', '#d8d0c0'];
const SIDE0 = 35, SIDE_STEP = 11, END0 = 50, END_STEP = 10, ALONG = 11, SIDE_ALONG = 10;
const jit = h => ((h & 7) - 3.5) * 0.14;

// every spot on the terraces, back rows first so nearer rows overlap them
let seatList = null;   // { x, y, h, away } for every seat in the stadium, worked out once
function stadiumSeats() {
  if (!seatList) { seatList = []; seatsCalc((x, y, h, away) => seatList.push({ x, y, h, away })); }
  return seatList;
}
function seatsCalc(cb) {
  for (let k = Math.floor((PM - END0 - 2) / END_STEP); k >= 0; k--) {
    const wy = -END0 - k * END_STEP;
    for (let i = 0; ; i++) {
      const wx = -PM + 4 + i * ALONG + (k & 1 ? ALONG / 2 : 0); if (wx > W + PM - 4) break;
      const h = hash3(11, k, i); cb(wx + jit(h), wy + jit(h >>> 3), h, false);
    }
  }
  for (const sd of [-1, 1]) for (let k = Math.floor((PM - SIDE0 - 3) / SIDE_STEP); k >= 0; k--) {
    const wx = sd < 0 ? -(SIDE0 + k * SIDE_STEP) : W + SIDE0 + k * SIDE_STEP;
    for (let j = 0; ; j++) {
      const wy = -34 + j * SIDE_ALONG + (k & 1 ? SIDE_ALONG / 2 : 0); if (wy > L + 34) break;
      const h = hash3(sd + 5, k, j); cb(wx + jit(h), wy + jit(h >>> 3), h, false);
    }
  }
  for (let k = 0; END0 + 14 + k * END_STEP < PM; k++) {   // near end: fans seen from behind, kept clear of the boards
    const wy = L + END0 + 14 + k * END_STEP;
    for (let i = 0; ; i++) {
      const wx = -PM + 4 + i * ALONG + (k & 1 ? ALONG / 2 : 0); if (wx > W + PM - 4) break;
      const h = hash3(13, k, i); cb(wx + jit(h), wy + jit(h >>> 3), h, true);
    }
  }
}

function fanLook(seat, G) {
  const h = seat.h, away = !!seat.away;
  let l = fx.looks.get(h); if (l) return l;
  const pick = h % 100, side = pick < 34 ? 0 : pick < 56 ? 1 : 2;
  const kit = side < 2 ? G.teams[side].kit : null;
  const shirt = kit ? kit.shirt : NEUTRAL[(h >>> 8) % NEUTRAL.length];
  const stripes = kit && kit.stripes && (h >>> 9) % 2 ? kit.stripes : null;
  const hr = (h >>> 20) % 14;
  const alt = kit && (kit.stripes || (kit.shorts.toLowerCase() !== kit.shirt.toLowerCase() ? kit.shorts : '#ffffff'));
  const hat = hr === 0 ? (kit ? kit.shirt : '#c03030') : hr === 1 ? '#2a2a3a' : hr === 2 ? '#e8e8e8' : null;
  const scarf = kit && (h >>> 24) % 3 === 0 ? [kit.shirt, alt] : null;
  l = { side, shirt, stripes, pants: FAN_PANTS[(h >>> 14) % FAN_PANTS.length], skin: FAN_SKIN[(h >>> 12) % FAN_SKIN.length],
    hair: FAN_HAIR[(h >>> 4) % FAN_HAIR.length], hairStyle: (h >>> 17) % 6, hat, scarf, away, empty: h % 29 === 0 };
  // the weather keeps some at home, puts others in a plastic poncho with the hood up, and gets the umbrellas out
  const [empty, poncho, brol] = CROWD_WX[wxOf(G).kind] || CROWD_WX.sunny;
  const u = k => (hash3(h, k, 77) % 1000) / 1000;
  if (u(1) < empty) l.empty = true;
  if (u(2) < poncho) { l.shirt = l.hat = PONCHO_COLS[(h >>> 11) % PONCHO_COLS.length]; l.stripes = null; }
  if (u(3) < brol) {
    const cols = kit && u(4) < 0.4 ? [kit.shirt, alt] : BROLLY_COLS[(h >>> 6) % BROLLY_COLS.length];
    l.brolly = brolly(cols[0], cols[1], wxOf(G).kind === 'storm' && u(5) < 0.25);
  }
  if (venueKind !== 'estadio') { venueArt().dress(l, seat, h); if (seat.kid) l.brolly = null; }
  l.key = [l.shirt, l.stripes, l.pants, l.skin, l.hair, l.hairStyle, l.hat, l.scarf && l.scarf.join(), away, l.kid ? 'k' : ''].join('|');
  fx.looks.set(h, l);
  return l;
}

function drawCrowd(g, G, ox, oy, t) {
  const x0 = cam.x - VW / 2 - 12, x1 = cam.x + VW / 2 + 12, y0 = cam.y - VH / 2 - 2, y1 = cam.y + VH / 2 + 26;
  // new fan sprites per frame; the rest keep their old pose until there's room. A goal changes hundreds at
  // once, so for its first couple of seconds the budget goes up to get the whole stand on its feet quickly.
  let budget = fx.goalTeam >= 0 && G.clock < fx.goalUntil - 3 ? 40 : 12;
  const bIn = G.ball.inCrowd ? G.ball : null;
  for (const seat of fx.vseats || stadiumSeats()) {
    const wx = seat.x, wy = seat.y, h = seat.h;
    if (wx < x0 || wx > x1 || wy < y0 || wy > y1) continue;
    const look = fanLook(seat, G);
    if (look.empty) continue;
    const thr = ((h >>> 16) & 255) / 255;
    if (bIn && Math.abs(wx - bIn.x) < 22 && Math.abs(wy - bIn.y) < 16) {   // the ball's landed among them
      const st = (h & 3) === 0 ? 'wave' : 'cheer', f2 = Math.sin(t * 9 + (h & 63)) > 0 ? 1 : 0;
      let e = SP.fanSlot(look, st, f2, budget > 0);
      if (e && e.made) { budget--; e.made = false; }
      if (!e) e = SP.fanSlot(look, 'stand', 0, false);
      if (e) { const K = SP.SCALE, X = Math.round(wx * RS) + ox, Y = Math.round(wy * RS) + oy - (f2 ? K : 0);
        g.drawImage(e.img, e.sx, e.sy, SP.FW, SP.FH, X - SP.FX * K, Y - SP.FY * K, SP.FW * K, SP.FH * K); }
      continue;
    }
    let state = (h >>> 26) % 3 === 0 ? 'lean' : 'sit', f = Math.sin(t * 9 + (h & 63)) > 0 ? 1 : 0;
    if (fx.goalTeam >= 0) {   // everyone goes up for a goal, bar the fans in the other team's colours
      if (look.side === 1 - fx.goalTeam) state = thr < 0.7 ? 'sad' : 'sit';
      else if (look.side === 2 && thr < 0.25) state = 'clap';
      else state = look.scarf ? 'scarf' : (h & 8) ? 'wave' : 'cheer';
    } else {
      const e = fx.ex;
      if (e > thr + 0.45) state = look.scarf ? 'scarf' : (h & 8) ? 'wave' : 'cheer';
      else if (e > thr + 0.22) state = (h & 4) ? 'clap' : 'stand';
      else if (e > thr) state = 'stand';
      else if ((h >>> 5) % 41 === 0) { state = 'wave'; f = Math.sin(t * 5 + h) > 0 ? 1 : 0; }   // the odd fan waving anyway
    }
    if (seat.stand && (state === 'sit' || state === 'lean')) state = 'stand';   // nowhere to sit: on their feet
    if (state === 'clap') f = Math.sin(t * 15 + (h & 63)) > 0 ? 1 : 0;
    if (state === 'sit' || state === 'stand' || state === 'sad' || state === 'lean') f = 0;
    let e = SP.fanSlot(look, state, f, budget > 0);
    if (e && e.made) { budget--; e.made = false; }
    if (!e) e = SP.fanSlot(look, state, 1 - f, false) || SP.fanSlot(look, 'stand', 0, false) || SP.fanSlot(look, 'sit', 0, false);
    if (!e) continue;
    const K = SP.SCALE, hop = (state === 'cheer' || state === 'wave' || state === 'scarf') && f ? K : 0;
    const X = Math.round(wx * RS) + ox, Y = Math.round(wy * RS) + oy - hop;
    g.drawImage(e.img, e.sx, e.sy, SP.FW, SP.FH, X - SP.FX * K, Y - SP.FY * K, SP.FW * K, SP.FH * K);
    if (look.brolly) {   // held over the head: the canopy's rim just clears the hair
      const seated = state === 'sit' || state === 'lean' || state === 'sad', u = look.brolly;
      g.drawImage(u, X - 8 * K, Y - (seated ? 25 : 27) * K, u.width * K, u.height * K);
    }
    if (state !== 'sit' && Math.random() < 0.0006 + fx.ex * 0.002) { g.fillStyle = '#ffffff'; g.fillRect(X - 3, Y - 34, 6, 6); }   // camera flash
  }
}

// ---------- events from the game ----------
function event(e, G) {
  if (fx.G !== G) initFx(G);
  const b = G.ball;
  switch (e.type) {
    case 'kick': {
      const p = b.lastTouch;
      if (p) {
        p._kickType = e.data >= 230 * S.PACE ? 'shot' : 'pass';   // (kick speeds scale with PACE)
        p._kickZ = b.z; p._bike = b.z > 12 && Math.random() < 0.35;
        p._gkDist = p.role === 'GK' ? (b.vz > 60 ? (Math.random() < 0.5 ? 'punt' : 'gkthrow') : 'gkroll') : null;
        if (e.data > 150 * S.PACE) turf(p.x, p.y, 5, p.fx, p.fy);
      }
      break;
    }
    case 'header': { const p = b.lastTouch; if (p) p._diveHead = p._headZ < 11 && Math.hypot(p.vx, p.vy) > 45 * S.PACE; break; }
    case 'tackle': case 'foul':
      turf(b.x, b.y, 6);
      if (e.type === 'tackle' && b.owner && b.owner.state === 'ok') b.owner._pokeT = G.clock + 0.25;   // nicked it: the poke
      break;
    case 'lunge': if (e.data) e.data._pokeT = G.clock + 0.25; break;                          // a standing tackle, won or not
    case 'skill': if (e.data) e.data._skillT = G.clock + 0.42; break;                         // a trick to beat his man
    case 'out': if (e.data === 'goalkick') despair(G, 1.8); break;                            // wide or over
    case 'catch': despair(G, 1.4); { const k = b.owner; if (k) k._catchT = G.clock + 0.35; } break;
    case 'crowdball': fx.ex = Math.min(1, fx.ex + 0.2); fx.exHold = 1; break;   // the crowd enjoys catching one
    case 'lightning': fx.bolt = { t0: G.clock, near: e.data.near }; break;
    case 'splash': {   // the ball landing in or skimming through a puddle (big 2), into mud, or bouncing on wet grass
      const d = e.data, inWater = S.surface(d.x, d.y)[0] > 0.15, mud = !inWater && S.surface(d.x, d.y)[1] > 0.2;
      spray(d.x, d.y, [3, 7, 14][d.big], mud ? MUD_CLODS : WATER_DROPS, [25, 45, 70][d.big], b.vx / 400, b.vy / 400);
      if (inWater) { ripple(d.x, d.y); if (d.big > 1) ripple(d.x + 3, d.y + 1); }
      break;
    }
    case 'slip': {   // feet gone on the wet: a skid and a splash
      const p = e.data;
      if (p) { spray(p.x, p.y, 6, p.mud > 0.2 ? MUD_CLODS : WATER_DROPS, 40, p.vx / 100, p.vy / 100); addDecal(p.x - p.vx * 0.2, p.y + 1 - p.vy * 0.2, p.x + p.vx * 0.12, p.y + 1 + p.vy * 0.12, wxOf(G).kind === 'storm' || p.mud > 0.2); }
      break;
    }
    case 'board': if (e.data > 60) fx.shake = Math.max(fx.shake, 1); break;
    // a ball against the outside of the net: it pokes in and shivers back (not over a goal's own bulge)
    case 'netout': if (nets.top && (!fx.netAnim || fx.netAnim.out || G.clock - fx.netAnim.t0 > 1.3)) fx.netAnim = { top: e.data.top, t0: G.clock, scen: netOutScenario(e.data.u), out: true }; break;
    // it went out through a hole in the net: no bulge, the net just shivers (the tail of a soft one)
    case 'nethole': if (fx.netAnim) { fx.netAnim.scen &= ~1; fx.netAnim.t0 = G.clock - 8 / NET_FPS; } break;
    case 'bounce': case 'bobble': if (dusty()) puff(b.x, b.y, e.type === 'bobble' ? 2 : 3, 2.2, 5); break;
    case 'shot': fx.ex = Math.min(1, fx.ex + 0.35); fx.exHold = 1.2; fx.shooter = b.lastTouch; fx.shotT = G.clock; break;
    case 'save': case 'post':
      if (e.type === 'save') despair(G, 1.2);
      if (e.type === 'save' && b.lastTouch && b.lastTouch.state === 'ok') { b.lastTouch._saveT = G.clock + 0.35; b.lastTouch._saveHigh = b.z > 14; }
      fx.ex = Math.min(1, fx.ex + 0.45); fx.exHold = 1.5; if (e.type === 'post') fx.shake = 2; break;
    case 'setpiece':
      fx.whistleT = 0.9;
      if (e.data === 'throw' || e.data === 'corner' || e.data === 'goalkick') fx.flagT = 1.6;
      if (e.data !== 'kickoff' && e.data !== 'penalty') {
        const fk = G.sp && G.sp.indirect ? 'INDIRECT FREE KICK' : 'FREE KICK';   // (after an offside: can't be scored direct)
        fx.label = { text: { throw: 'THROW-IN', corner: 'CORNER', goalkick: 'GOAL KICK', freekick: fk }[e.data], t0: G.clock, y: fk === 'FREE KICK' ? 10 : 38 };   // (the long one would cover the clock)
      }
      break;
    case 'stop': {   // the whistle for a foul, a penalty or an offside
      const f = e.data;
      fx.whistleT = 1.3;
      if (f.kind === 'penalty') { fx.ex = 1; fx.exHold = 2.5; fx.banner = { kind: 'title', text: 'PENALTY!', t0: G.clock, dur: 2.2, sub: f.team.name }; }
      else if (f.kind === 'freekick') fx.label = { text: 'FOUL!', t0: G.clock };
      break;
    }
    case 'offside': fx.flagT = 2.4; fx.label = { text: 'OFFSIDE', t0: G.clock, dur: 2 }; break;
    case 'card': {
      const c = e.data, who = c.p.name.split(' ').slice(-1)[0];
      fx.label = { text: `${c.color === 'yellow' ? 'YELLOW CARD' : c.color === 'red2' ? 'SECOND YELLOW' : 'RED CARD'} - ${who}`, t0: G.clock + 0.3, dur: 2, y: 38 };
      fx.ex = Math.min(1, fx.ex + 0.3); fx.exHold = 1.5;
      break;
    }
    case 'goal': {
      const g = e.data;
      fx.goalTeam = G.teams.indexOf(g.team); fx.goalUntil = G.clock + 5; fx.ex = 1; fx.exHold = 5;
      // pick the bulge animation: where it went in, how high, how hard
      fx.netAnim = nets.top ? { top: g.end < 0, t0: G.clock,
        scen: netScenario((b.x - (W / 2 - GOAL_W / 2)) / GOAL_W, b.z > GOAL_H * 0.45, Math.hypot(b.vx, b.vy) > 250 * S.PACE) } : null;   // (no net, nothing to bulge)
      fx.shake = 5; fx.whistleT = 1.2;
      confetti(g.team, g.end);
      const who = g.scorer ? g.scorer.split(' ').slice(-1)[0] : '';
      fx.banner = { kind: 'goal', t0: G.clock, dur: 3, sub: `${who}${g.og ? ' (OG)' : ''} ${g.minute}'` };
      break;
    }
    // the ref's calls (advantage, an indirect free kick that went straight in): a callout, and the crowd stirs
    case 'label': fx.label = { text: e.data, t0: G.clock, y: 38 }; fx.ex = Math.min(1, fx.ex + 0.25); fx.exHold = 1.2; break;
    case 'halftime': fx.whistleT = 1.5; fx.banner = { kind: 'title', text: 'HALF TIME', t0: G.clock, dur: 3.5, sub: scoreLine(G) }; break;
    // half time skipped: the second half starts while the banner is still up, so it fades straight out
    case 'secondhalf': if (fx.banner && fx.banner.text === 'HALF TIME') fx.banner.fadeAt = G.clock; break;
    case 'fulltime': fx.whistleT = 2; fx.banner = { kind: 'title', text: 'FULL TIME', t0: G.clock, dur: 6, sub: scoreLine(G) }; break;
  }
}
// the shooter's chance has gone (wide, over, caught or saved): hands on head for a moment
function despair(G, dur) {
  const p = fx.shooter;
  if (p && G.clock - fx.shotT < 3 && p.team && p.team.players.includes(p)) p._missT = G.clock + dur;
  fx.shooter = null;
}
const scoreLine = G => {   // (the short codes when the full names wouldn't fit across the screen)
  const [A, B] = G.teams, full = `${A.name} ${A.score} - ${B.score} ${B.name}`;
  return textWidth(full, 2) + 20 <= CW - 24 ? full : `${A.short} ${A.score} - ${B.score} ${B.short}`;
};

// ---------- HUD ----------
function swatch(g, x, y, kit) {
  g.fillStyle = '#080c1e'; g.fillRect(x - 1, y - 1, 8, 16);
  g.fillStyle = kit.shirt; g.fillRect(x, y, 6, 9);
  if (kit.stripes) { g.fillStyle = kit.stripes; g.fillRect(x + 2, y, 2, 9); }
  g.fillStyle = kit.shorts; g.fillRect(x, y + 9, 6, 5);
}

// ---------- retro titles ----------
// The big captions (GOOOL!, penalty, half time, full time) and the menu logo, after the World Cup graphics of
// the golden era, Argentina 78 to Italia 90: each word echoed by parallel contour lines, like the inline
// lettering of Mexico 68 and 86, in the colours of Costa Rica's flag read from its middle out (red, white,
// blue), so the flag's stripes run concentric round the word; a band of speed lines for it to sit on, like
// the parallel lines of 78; and for the ball, an oxcart wheel from Sarchí, painted with its star. Costa Rica's
// first World Cup was Italia 90. The letters are the 5x7 font blown up with Scale2x/Scale3x, which rounds the
// diagonals off like a sign painter's.
const TC = { red: '#d8231c', white: '#f2f2ea', blue: '#1c3a9a', blue2: '#4a6ad8', yellow: '#ffd400', orange: '#ff8a1a', out: '#14101c' };
function glyphMask(ch) {
  const gl = FONT[ch] || FONT['?']; let c0 = 5, c1 = -1;
  for (const r of gl) for (let c = 0; c < 5; c++) if (r[c] === '1') { c0 = Math.min(c0, c); c1 = Math.max(c1, c); }
  if (c1 < 0) return { w: 3, h: 7, m: new Uint8Array(21) };   // a space
  const w = c1 - c0 + 1, m = new Uint8Array(w * 7);
  for (let y = 0; y < 7; y++) for (let x = 0; x < w; x++) m[y * w + x] = gl[y][c0 + x] === '1' ? 1 : 0;
  return { w, h: 7, m };
}
function scaleNx(s, n) {   // Scale2x (n = 2) or Scale3x (n = 3) on a 1-bit mask
  const { w, h, m } = s, Wn = w * n, o = new Uint8Array(Wn * h * n), at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : m[y * w + x]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const A = at(x - 1, y - 1), B = at(x, y - 1), C = at(x + 1, y - 1), D = at(x - 1, y), E = at(x, y), F = at(x + 1, y), G = at(x - 1, y + 1), H = at(x, y + 1), I = at(x + 1, y + 1);
    let e;
    if (B === H || D === F) e = Array(n * n).fill(E);
    else if (n === 2) e = [D === B ? D : E, B === F ? F : E, D === H ? D : E, H === F ? F : E];
    else e = [D === B ? D : E, (D === B && E !== C) || (B === F && E !== A) ? B : E, B === F ? F : E,
      (D === B && E !== G) || (D === H && E !== A) ? D : E, E, (B === F && E !== I) || (H === F && E !== C) ? F : E,
      D === H ? D : E, (D === H && E !== I) || (H === F && E !== G) ? H : E, H === F ? F : E];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) o[(y * n + j) * Wn + x * n + i] = e[j * n + i];
  }
  return { w: Wn, h: h * n, m: o };
}
const bigGlyph = (ch, k) => (k === 4 ? scaleNx(scaleNx(glyphMask(ch), 2), 2) : k === 3 ? scaleNx(glyphMask(ch), 3) : scaleNx(glyphMask(ch), 2));
// parts (glyph masks, or { disc: R } for a wheel) side by side, centred on one line, with room for the rings
function wordMask(parts, gap, pad) {
  const ms = parts.map(p => {
    if (!p.disc) return p;
    const R = p.disc, d = 2 * R + 1, m = new Uint8Array(d * d);
    for (let y = 0; y < d; y++) for (let x = 0; x < d; x++) m[y * d + x] = Math.hypot(x - R, y - R) <= R + 0.4 ? 1 : 0;
    return { w: d, h: d, m, disc: R };
  });
  const lh = Math.max(...ms.map(p => p.h)), w = ms.reduce((a, p) => a + p.w, 0) + gap * (ms.length - 1) + pad * 2, h = lh + pad * 2;
  const m = new Uint8Array(w * h), slots = [];
  let x = pad;
  for (const p of ms) {
    const y = pad + ((lh - p.h) >> 1);
    for (let j = 0; j < p.h; j++) for (let i = 0; i < p.w; i++) if (p.m[j * p.w + i]) m[(y + j) * w + x + i] = 1;
    slots.push({ x, y, w: p.w, h: p.h, disc: p.disc });
    x += p.w + gap;
  }
  return { w, h, m, slots, top: pad, lh };
}
// the word filled and ringed: rings [[out to distance, colour], ...] from the letter outwards, then a drop shadow
const RINGS_FLAG = [[1.5, TC.white], [3.5, TC.blue], [4.6, TC.white], [5.9, TC.out]];
const RINGS_ALT = [[1.5, TC.blue2], [3.5, TC.white], [4.6, TC.blue], [5.9, TC.out]];
const CORE_RED = ['#ff7a5a', '#f8483a', '#e8301f', '#d8231c', '#c01a1a', '#a01418'];
function ringSprite(M, rings, core, flat) {
  const { w, h, m } = M, SH = 2, c = document.createElement('canvas'); c.width = w + SH; c.height = h + SH;
  const g = ctx2d(c), id = g.createImageData(c.width, c.height), px = new Uint32Array(id.data.buffer);
  const u32 = css => { const [r, gg, b] = rgb(css); return ((255 << 24) | (b << 16) | (gg << 8) | r) >>> 0; };
  const RC = rings.map(([d, col]) => [d * d, u32(flat || col)]), CC = core.map(col => u32(flat || col)), Rmax = Math.ceil(rings[rings.length - 1][0]);
  const lit = new Uint8Array(c.width * c.height);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let col = 0;
    if (m[y * w + x]) col = CC[clamp(Math.floor((y - M.top) / M.lh * CC.length), 0, CC.length - 1)];
    else {
      let best = 1e9;
      for (let j = -Rmax; j <= Rmax; j++) { const yy = y + j; if (yy < 0 || yy >= h) continue; for (let i = -Rmax; i <= Rmax; i++) { const xx = x + i; if (xx >= 0 && xx < w && m[yy * w + xx]) { const d = i * i + j * j; if (d < best) best = d; } } }
      for (const [d2, rc] of RC) if (best <= d2) { col = rc; break; }
    }
    if (col) { px[y * c.width + x] = col; lit[y * c.width + x] = 1; }
  }
  if (!flat) for (let y = SH; y < c.height; y++) for (let x = SH; x < c.width; x++) if (!lit[y * c.width + x] && lit[(y - SH) * c.width + x - SH]) px[y * c.width + x] = 0x73000000;
  g.putImageData(id, 0, 0);
  return c;
}
// a Sarchí oxcart wheel of radius R art pixels, its painted star turned to frame f of 16 (a quarter turn, after
// which the pattern repeats); hub: a plain white hub, to put a label on
const wheelCache = new Map();
function wheelSprite(R, f, hub) {
  const key = R + '|' + f + '|' + (hub ? 1 : 0); let c = wheelCache.get(key); if (c) return c;
  const d = 2 * R + 3; c = document.createElement('canvas'); c.width = c.height = d;
  const g = ctx2d(c), id = g.createImageData(d, d), px = new Uint32Array(id.data.buffer);
  const u32 = css => { const [r, gg, b] = rgb(css); return ((255 << 24) | (b << 16) | (gg << 8) | r) >>> 0; };
  const P = { out: u32(TC.out), red: u32(TC.red), white: u32(TC.white), blue: u32(TC.blue), yel: u32(TC.yellow), ora: u32(TC.orange), dred: u32('#8a1414') };
  const ch = (v, s, k) => Math.min(255, Math.round(((v >> s) & 255) * k));
  const shade = (v, k) => ((255 << 24) | (ch(v, 16, k) << 16) | (ch(v, 8, k) << 8) | ch(v, 0, k)) >>> 0;
  const ang = (f / 16) * (Math.PI / 2), n = 8, rimIn = R - 3.2, Rh = R * (hub ? 0.54 : 0.36);
  for (let y = 0; y < d; y++) for (let x = 0; x < d; x++) {
    const dx = x + 0.5 - (R + 1.5), dy = y + 0.5 - (R + 1.5), r = Math.hypot(dx, dy);
    if (r > R + 0.5) continue;
    let th = Math.atan2(dy, dx) - ang; th = ((th % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    const u = th * n / (2 * Math.PI), k = Math.floor(u + 0.5) % n, tri = Math.abs(((u + 0.5) % 1) - 0.5) * 2;
    let col;
    if (r > R - 0.7) col = P.out;
    else if (r > rimIn) col = Math.abs(((th * 16 / (2 * Math.PI)) % 1) - 0.5) < 0.16 && r > R - 2.6 && r < R - 1.2 ? P.white : P.red;   // the rim, studded
    else if (r > rimIn - 1) col = P.out;
    else if (r > Rh) {   // the star on the blue, a dot between its points
      const sR = Rh + (rimIn - 1 - Rh) * (1 - tri);
      if (r < sR - 0.9) col = k & 1 ? P.yel : P.ora;
      else if (r < sR) col = P.out;
      else col = tri > 0.8 && Math.abs(r - (Rh + (rimIn - Rh) * 0.72)) < 0.75 ? P.white : P.blue;
    } else if (r > Rh - 1) col = P.out;
    else if (hub) col = P.white;
    else col = r < Rh * 0.32 ? P.out : r < Rh * 0.62 ? P.dred : (Math.abs(((th * 4 / (2 * Math.PI)) % 1) - 0.5) < 0.22 ? P.ora : P.white);   // the hub: a little flower round the axle
    if (dx + dy > R * 0.95 && col !== P.out) col = shade(col, 0.8);   // round, in the light from the top left
    else if (dx + dy < -R * 1.05 && col !== P.out) col = shade(col, 1.12);
    px[y * d + x] = col;
  }
  g.putImageData(id, 0, 0);
  if (wheelCache.size > 200) wheelCache.clear();
  wheelCache.set(key, c); return c;
}
// the speed lines: a band of the flag's stripes drawn in thin lines, the top half running in from the left and
// the bottom half from the right, each line a moment after the last; out again at the end (S: screen px per art px)
const BAND = [[4, TC.red], [1, null], [1, TC.white], [1, null], [2, TC.blue], [2, null], [1, TC.blue2]];
function speedBand(g, cy, bt, dur, S) {
  let off = 0;
  BAND.forEach(([th, col], i) => {
    if (col) for (const side of [-1, 1]) {
      const y = side < 0 ? cy - (off + th) * S : cy + off * S;
      const inP = clamp((bt - 0.025 * i) / 0.22, 0, 1), outP = clamp((bt - (dur - 0.4) - 0.025 * i) / 0.25, 0, 1);
      const a = (1 - Math.pow(1 - inP, 3)) * (CW + 40), b = outP * outP * (CW + 40);
      if (a <= b) continue;
      const x0 = side < 0 ? b - 20 : CW + 20 - a, x1 = side < 0 ? a - 20 : CW + 20 - b;
      g.fillStyle = col; g.fillRect(Math.round(x0), Math.round(y), Math.round(x1 - x0), th * S);
      if (inP < 1) { g.fillStyle = '#ffffff'; g.fillRect(Math.round(side < 0 ? x1 - 8 * S : x0), Math.round(y), 8 * S, th * S); }   // the line's bright head
    }
    off += th;
  });
}
// the scorer and the minute (or the score) on a tag under the band
function bannerTag(g, text, cx, y, p) {
  const ss = 2, tw = textWidth(text, ss), w = tw + 20, x = Math.round(cx - w / 2 + Math.pow(1 - p, 3) * CW);
  g.fillStyle = TC.out; g.fillRect(x - 2, y - 2, w + 4, 28);
  g.fillStyle = '#0c1234'; g.fillRect(x, y, w, 24);
  g.fillStyle = TC.red; g.fillRect(x, y, w, 2); g.fillStyle = TC.white; g.fillRect(x, y + 2, w, 2);
  g.fillStyle = TC.white; g.fillRect(x, y + 20, w, 2); g.fillStyle = TC.blue2; g.fillRect(x, y + 22, w, 2);
  drawText(g, text, x + 10, y + 6, { sc: ss, col: '#ffffff', out: TC.out });
}
const bounceOut = p => (p < 1 / 2.75 ? 7.5625 * p * p : p < 2 / 2.75 ? 7.5625 * (p -= 1.5 / 2.75) * p + 0.75 : p < 2.5 / 2.75 ? 7.5625 * (p -= 2.25 / 2.75) * p + 0.9375 : 7.5625 * (p -= 2.625 / 2.75) * p + 0.984375);
// GOOOL!, as a Costa Rican commentator has it: the letters drop in one by one and bounce, the O's are oxcart
// wheels rolling, then the word locks together (a flash, the rings flicker) and sits on the band
let goalArt = null;
function makeGoalArt() {
  const R = 14, parts = [bigGlyph('G', 4), { disc: R }, { disc: R }, { disc: R }, bigGlyph('L', 4), bigGlyph('!', 4)];
  const word = wordMask(parts, 3, 7);
  const singles = word.slots.map(s => {
    const one = { w: word.w, h: word.h, m: new Uint8Array(word.w * word.h), top: word.top, lh: word.lh };
    for (let j = 0; j < s.h; j++) for (let i = 0; i < s.w; i++) one.m[(s.y + j) * word.w + s.x + i] = word.m[(s.y + j) * word.w + s.x + i];
    // (cropped round the part, rings and all)
    const x0 = s.x - 7, y0 = 0, cw = s.w + 14, crop = { w: cw, h: word.h, m: new Uint8Array(cw * word.h), top: word.top, lh: word.lh };
    for (let y = 0; y < word.h; y++) for (let x = 0; x < cw; x++) crop.m[y * cw + x] = one.m[y * word.w + x0 + x];
    return { spr: ringSprite(crop, RINGS_FLAG, CORE_RED), x: x0, y: y0 };
  });
  return { word, singles, R, main: ringSprite(word, RINGS_FLAG, CORE_RED), alt: ringSprite(word, RINGS_ALT, CORE_RED), flash: ringSprite(word, RINGS_FLAG, CORE_RED, '#ffffff') };
}
function drawGoalBanner(g, bn, bt) {
  const A = goalArt || (goalArt = makeGoalArt()), S = 2, n = A.singles.length;
  const ww = A.main.width * S, wh = A.main.height * S, x0 = Math.round((CW - ww) / 2), cy = Math.round(CH * 0.36);
  const exit = clamp((bt - (bn.dur - 0.3)) / 0.3, 0, 1), y0 = Math.round(cy - wh / 2 - exit * exit * (cy + wh));
  speedBand(g, cy, bt, bn.dur, S);
  const t0 = i => 0.1 + i * 0.075, landT = t0(n - 1) + 0.32;
  const spin = i => Math.floor((bt * (bt < landT ? 9 : 3) + i * 0.3) * 16) % 16;
  const wheels = (ox, oy) => A.word.slots.forEach((s, i) => {
    if (!s.disc || bt < t0(i)) return;
    g.drawImage(wheelSprite(A.R, spin(i)), ox + (s.x - 1) * S, oy + (s.y - 1) * S, (2 * A.R + 3) * S, (2 * A.R + 3) * S);
  });
  if (bt < landT) {   // dropping in, one by one
    A.singles.forEach((s, i) => {
      const p = (bt - t0(i)) / 0.32; if (p <= 0) return;
      const dy = Math.round(-(1 - bounceOut(Math.min(1, p))) * 110);
      g.drawImage(s.spr, x0 + s.x * S, y0 + dy, s.spr.width * S, s.spr.height * S);
      const sl = A.word.slots[i];
      if (sl.disc) g.drawImage(wheelSprite(A.R, spin(i)), x0 + (sl.x - 1) * S, y0 + dy + (sl.y - 1) * S, (2 * A.R + 3) * S, (2 * A.R + 3) * S);
    });
  } else {
    const lt = bt - landT, spr = lt < 0.07 ? A.flash : lt < 0.7 && Math.floor(lt / 0.12) & 1 ? A.alt : A.main;
    g.drawImage(spr, x0, y0, ww, wh);
    if (spr !== A.flash) wheels(x0, y0);
  }
  if (bn.sub && bt > 0.45) bannerTag(g, bn.sub, CW / 2, y0 + wh + 6, clamp((bt - 0.45) / 0.25, 0, 1));
}
// the other captions (PENALTY!, HALF TIME, FULL TIME): the same rings, smaller, the whole word dropping in
const titleArt = new Map();
function titleSprite(text) {
  let A = titleArt.get(text);
  if (!A) { A = ringSprite(wordMask(clean(text).split('').map(ch => bigGlyph(ch, 3)), 3, 7), RINGS_FLAG, CORE_RED); titleArt.set(text, A); }
  return A;
}
// (made before kick-off, so a goal never waits on them)
function prepTitles() { if (!goalArt) goalArt = makeGoalArt(); for (const t of ['PENALTY!', 'HALF TIME', 'FULL TIME']) titleSprite(t); }
function drawTitleBanner(g, bn, bt) {
  const A = titleSprite(bn.text);
  const S = 2, ww = A.width * S, wh = A.height * S, cy = Math.round(CH * 0.36);
  const exit = clamp((bt - (bn.dur - 0.3)) / 0.3, 0, 1);
  const dy = Math.round(-(1 - bounceOut(clamp(bt / 0.4, 0, 1))) * 90 - exit * exit * (cy + wh));
  speedBand(g, cy, bt, bn.dur, S);
  g.drawImage(A, Math.round((CW - ww) / 2), Math.round(cy - wh / 2) + dy, ww, wh);
  if (bn.sub && bt > 0.35) bannerTag(g, bn.sub, CW / 2, Math.round(cy + wh / 2) + dy + 6, clamp((bt - 0.35) / 0.25, 0, 1));
}

// the menu logo: LINAFA 27 in the ringed letters, and an oxcart wheel rolling along after it for the ball
// (about as tall as the old one, so the menu still fits)
let logoArt = null;
function makeLogoArt() {
  const word = wordMask('LINAFA 27'.split('').map(ch => bigGlyph(ch, 3)), 3, 6);
  const R = 16, w = word.w + 2 * R + 5, h = Math.max(word.h, 2 * R + 3) + 2;
  return { word, R, w, h, main: ringSprite(word, RINGS_FLAG, CORE_RED), alt: ringSprite(word, RINGS_ALT, CORE_RED) };
}
function drawLogo(c, t) {
  const A = logoArt || (logoArt = makeLogoArt());
  if (c.width !== A.w || c.height !== A.h) { c.width = A.w; c.height = A.h; c.style.width = `min(80%, calc(var(--px) * ${A.w}))`; }   // (one logo pixel to one of the game's)
  const g = ctx2d(c); g.imageSmoothingEnabled = false;
  g.clearRect(0, 0, c.width, c.height);
  t = t || 0;
  const ph = t % 5;   // now and then the rings flicker, like an old cartridge's title screen
  g.drawImage(ph > 4.4 && Math.floor(ph * 8) & 1 ? A.alt : A.main, 0, (A.h - A.main.height) >> 1);
  const bob = Math.round(Math.abs(Math.sin(t * 2.2)) * -2);   // the ball bounces on the spot
  g.drawImage(wheelSprite(A.R, Math.floor(t * 6) % 16), A.word.w - 2, ((A.h - (2 * A.R + 3)) >> 1) + 1 + bob);
}

function drawHud(g, G, humanColors, t) {
  const [A, B] = G.teams;
  const sc = 2, nameW = textWidth('WWW', sc), x = 10, y = 10;
  const w = nameW * 2 + 94;
  panel(g, x, y, w, 22);
  swatch(g, x + 4, y + 4, A.kit);
  drawText(g, A.short, x + 14, y + 4, { sc, col: SILVER, out: '#080c1e' });
  g.fillStyle = '#060914'; g.fillRect(x + 18 + nameW, y + 3, 44, 16);
  const sw = textWidth(`${A.score}-${B.score}`, sc);
  drawText(g, `${A.score}-${B.score}`, x + 18 + nameW + ((44 - sw) >> 1), y + 4, { sc, col: GOLD, out: '#080c1e' });
  drawText(g, B.short, x + 66 + nameW, y + 4, { sc, col: SILVER, out: '#080c1e' });
  swatch(g, x + 70 + nameW * 2, y + 4, B.kit);
  // red cards: one little card under the team name per man sent off
  G.teams.forEach((tm, k) => {
    const n = (G.offPitch || []).filter(q => q.team === tm).length;
    for (let i = 0; i < n; i++) { const cx = x + (k ? 66 + nameW : 14) + i * 7; g.fillStyle = '#080c1e'; g.fillRect(cx - 1, y + 23, 6, 8); g.fillStyle = '#e8231c'; g.fillRect(cx, y + 24, 4, 6); }
  });
  const cx = x + w + 10;
  panel(g, cx, y, textWidth("90'", sc) + 12, 22);
  drawText(g, `${S.minute()}'`, cx + 6, y + 4, { sc, col: GOLD, out: '#080c1e' });
  const ix = cx + textWidth("90'", sc) + 22;
  panel(g, ix, y, 30, 22); g.drawImage(wxIcon(wxOf(G).kind, Math.floor(t * 4) & 1), ix + 2, y + 2);
  G.humans.forEach((h, i) => {
    if (!h.player) return;
    const p = h.player, name = p.name.split(' ').slice(-1)[0];
    const nw = textWidth(name, sc), px = 10 + i * 250, py = CH - 30;
    panel(g, px, py, nw + 44, 20);
    g.fillStyle = '#080c1e'; g.fillRect(px + 3, py + 2, 26, 16);
    g.fillStyle = humanColors[h.src]; g.fillRect(px + 4, py + 3, 24, 14);
    drawText(g, String(p.num), px + 5 + (p.num < 10 ? 6 : 0), py + 3, { sc, col: '#101010' });
    drawText(g, name, px + 34, py + 3, { sc, col: SILVER, out: '#080c1e' });
  });
  if (fx.label && !fx.replay) {   // (no fresh GOAL! or card captions over a replay)
    const lt = t - fx.label.t0;
    const ld = fx.label.dur || 1.6;
    if (lt > ld) { fx.label = fx.nextLabel ? Object.assign({ t0: t }, fx.nextLabel) : null; fx.nextLabel = null; }
    else {
      const tw = textWidth(fx.label.text, sc), lx = Math.round((CW - tw) / 2) - 8;
      const ly = Math.round((fx.label.y || 10) - Math.max(0, 1 - lt / 0.15) * 70 - Math.max(0, (lt - ld + 0.2) / 0.2) * 40);
      panel(g, lx, ly, tw + 16, 22, 'gold');
      drawText(g, fx.label.text, lx + 8, ly + 4, { sc, col: '#ffffff', out: '#2a1c04' });
    }
  }
  if (fx.banner && !fx.replay) {
    const bn = fx.banner, bt = t - bn.t0;
    const fade = bn.fadeAt === undefined ? 1 : 1 - (t - bn.fadeAt) / 0.25;   // quick fade-out
    if (bt > bn.dur || fade <= 0) fx.banner = null;
    else {
      g.save(); g.globalAlpha = Math.max(0, Math.min(1, fade));
      if (bn.kind === 'goal') drawGoalBanner(g, bn, bt); else drawTitleBanner(g, bn, bt);
      g.restore();
    }
  }
}

// ---------- small pixel-art bits drawn on the sprites' grid (K screen px per art pixel) ----------
const OUTLINE = '#14101c';
const MARKER = ['ooooooo', 'ohhhhco', '.occso.', '..oso..', '...o...'];   // the "you" arrow over the controlled player
// a bar n of w cells full: outline, then each full cell coloured by fill(i), empty cells dark
function bar(w, n, fill) {
  let mid = 'o'; for (let i = 0; i < w; i++) mid += i < n ? fill(i) : 'e';
  return ['o'.repeat(w + 2), mid + 'o', 'o'.repeat(w + 2)];
}
function pixelArt(g, rows, pal, x, y, K) {
  for (let r = 0; r < rows.length; r++) for (let c = 0; c < rows[r].length; c++) {
    const ch = rows[r][c]; if (ch === '.') continue;
    g.fillStyle = pal[ch]; g.fillRect(x + c * K, y + r * K, K, K);
  }
}

// ---------- frame ----------
const cam = { x: W / 2, y: L / 2 };
function resetCam() { cam.x = W / 2; cam.y = L / 2; }

// per-section CPU time for the ` readout (what the browser does with the commands later isn't counted)
const prof = { on: false, t: 0, ms: {} };
function mark(k) { if (!prof.on) return; const n = performance.now(); prof.ms[k] = (prof.ms[k] || 0) + n - prof.t; prof.t = n; }
// opts.hud: a separate canvas (the view's size, transparent) for the HUD, laid over a world canvas WM pixels
// bigger all round; then subpx says how far to slide the world canvas. opts.dt: real seconds since the last frame.
const subpx = { x: 0, y: 0 };
function draw(ctx, G, humanColors, opts) {
  if (prof.on) prof.t = performance.now();
  const hud = (opts && opts.hud) || ctx, wallDt = (opts && opts.dt) || 1 / 60;
  EDGE = hud !== ctx ? WM : 0;
  ctx.setTransform(1, 0, 0, 1, EDGE, EDGE);
  spriteBudget = 6;
  ctx.imageSmoothingEnabled = false; hud.imageSmoothingEnabled = false;
  if (hud !== ctx) hud.clearRect(0, 0, CW, CH);
  if (!ballSprites.length) makeBalls();
  if (!G) { ctx.fillStyle = '#0d130d'; fullRect(ctx); subpx.x = subpx.y = 0; return; }
  if (fx.G !== G) initFx(G);
  if (nets.kind !== venueKind) {   // (after initFx, so a new ground's nets are made once, not the last ground's first)
    const sv = S.VENUES[venueKind] || {};
    if (sv.net === 'none') nets.top = nets.bottom = null;
    else { nets.top = makeNetSheet(true, curVenue.nets, sv.holes); nets.bottom = makeNetSheet(false, curVenue.nets, sv.holes); }
    nets.kind = venueKind;
  }
  const dt = clamp(G.clock - fx.last, 0, 0.1); fx.last = G.clock;
  const t = G.clock;
  if (dt > 0) updateFx(G, dt);
  // first touch: a player who has just collected the ball cushions it
  if (G.ball.owner !== fx.lastOwner) {
    const o = G.ball.owner;
    if (o && o.role !== 'GK' && G.state === 'play' && o.kickAnim <= 0) { o._trapT = G.clock + 0.25; o._chest = fx.lastBz > 6; }
    fx.lastOwner = o;
  }
  // remember ball height for chest control, and for headers (set before the header event fires)
  for (const t of G.teams) for (const q of t.players) if (Math.hypot(q.x - G.ball.x, q.y - G.ball.y) < 12) q._headZ = G.ball.z;
  fx.lastBz = G.ball.z;

  const b = G.ball;
  let tx = b.x + clamp(b.vx * 0.25, -40, 40), ty = b.y - b.z * 0.5 + clamp(b.vy * 0.25, -40, 40);
  // a penalty: frame the spot and the whole goal (centred on the ball, the goal sat at the edge of the screen,
  // half under the scoreboard). From the ref's whistle until the kick is dealt with.
  const pspot = G.state === 'foul' && G.foul && G.foul.kind === 'penalty' ? G.foul
    : G.state === 'setpiece' && G.sp && G.sp.type === 'penalty' ? G.sp : G.pen && G.state === 'play' ? G.pen.spot : null;
  if (fx.offStill) { tx = fx.offStill.x; ty = (fx.offStill.y + fx.offStill.lineY) / 2; }   // the offside picture: the man and the line
  else if (pspot) { const gy = pspot.y < L / 2 ? 0 : L; tx = W / 2; ty = pspot.y + (gy - pspot.y) * 0.62; }
  else if (G.state === 'halftime' || G.state === 'fulltime') {   // follow the players, not the dead ball
    const ps = G.teams[0].players.concat(G.teams[1].players);
    tx = ps.reduce((a, q) => a + q.x, 0) / ps.length; ty = ps.reduce((a, q) => a + q.y, 0) / ps.length;
  }
  const ease = 1 - Math.pow(0.92, clamp(wallDt, 0, 0.1) * 60);   // (8% of the way each 60th of a second, at any frame rate)
  cam.x += (tx - cam.x) * ease; cam.y += (ty - cam.y) * ease;
  const cm = G.state === 'out' ? 18 : 0;   // let the camera follow a ball into the stands (not past the back row)
  cam.x = clamp(cam.x, VW / 2 - 72 - cm, W - VW / 2 + 72 + cm);
  cam.y = clamp(cam.y, VH / 2 - 92 - cm, L - VH / 2 + 92 + cm);
  const jx = fx.shake > 0 ? Math.round((Math.random() - 0.5) * fx.shake * 2) : 0;
  const jy = fx.shake > 0 ? Math.round((Math.random() - 0.5) * fx.shake * 2) : 0;
  const px = CW / 2 - cam.x * RS, py = CH / 2 - cam.y * RS;   // where the world's origin falls, to a fraction of a pixel
  const ox = Math.round(px) + jx, oy = Math.round(py) + jy;
  subpx.x = EDGE ? px - Math.round(px) : 0; subpx.y = EDGE ? py - Math.round(py) : 0;
  ctx.fillStyle = '#2a2c3a'; fullRect(ctx);
  mark('fx');
  drawTiles(ctx, fx.pitch, ox - PM * RS, oy - PM * RS);
  if (curVenue.sea && fx.sea && oy + fx.sea.y1 * RS > -EDGE) {   // the waves, when the top of the screen is near the sea
    const s = fx.sea, fr = s.frames[Math.floor((t / s.period) * s.frames.length) % s.frames.length];
    const sx = clamp(-EDGE - ox - s.x0 * RS, 0, fr.width), sw = Math.min(fr.width - sx, CW + 2 * EDGE), sh = Math.min(fr.height, oy + s.y1 * RS + EDGE);
    if (sw > 0 && sh > 0) ctx.drawImage(fr, sx, fr.height - sh, sw, sh, ox + s.x0 * RS + sx, oy + s.y1 * RS - sh, sw, sh);
  }
  drawDecals(ctx, ox, oy); drawPatches(ctx, G, ox, oy); mark('pitch');   // (skid marks go under the water)
  drawCrowd(ctx, G, ox, oy, t);
  if (fx.critters.length) venueArt().drawCritters(ctx, fx.critters, ox, oy, RS, SP.SCALE, CW + EDGE, CH + EDGE);
  mark('crowd');
  const SX = x => Math.round(x * RS) + ox, SY = y => Math.round(y * RS) + oy;
  // ball position (in hands for keeper / throw-ins)
  let bx = b.x, by = b.y, bz = b.z;
  if (b.owner && G.state === 'play' && b.owner.role === 'GK') { bx = b.owner.x + b.owner.fx * 2; by = b.owner.y + 0.5; bz = 10; }
  if (G.state === 'setpiece' && G.sp.type === 'throw' && b.owner === G.sp.taker) {
    const o = b.owner, back = o._windup ? 2.5 : 0;                        // behind the head on the wind-up
    bx = o.x - o.fx * back; by = o.y - o.fy * back + 0.5; bz = o._windup ? 19 : 21;
  }
  const ballShadow = () => { const bs = shadowSprite(bz > 10 ? 9 : 13, 4); ctx.drawImage(bs, SX(bx) - (bs.width >> 1) + (curLight.sun ? Math.round(bz * 0.4) : 0), SY(by) - 2); };
  const drawBall = () => {
    const c = ballSprites[Math.floor(b.roll / 2.2) % 4];
    const wet = bz < 1 && wxOf(G).patches.length ? S.surface(bx, by)[0] : 0, cut = wet > 0.3 ? 2 * K2 : 0;   // sitting in a puddle
    const X = SX(bx) - (c.width >> 1), Y = SY(by) - Math.round(bz * RS) - c.height + 1;
    ctx.drawImage(c, 0, 0, c.width, c.height - cut, X, Y, c.width, c.height - cut);
    if (cut) { const r = RING_F[1 + (Math.floor(t * 5) & 1)]; ctx.drawImage(r, SX(bx) - (r.width >> 1), Y + c.height - cut - (r.height >> 1)); }
  };
  // behind the top goal (back off the boards, through a hole), the net is between it and us: drawn first
  const behindTop = by < -GOAL_D + 0.5 && Math.abs(bx - W / 2) < GOAL_W / 2 + 6 && bz < GOAL_H + 3;
  if (behindTop) { ballShadow(); drawBall(); }
  drawGoal(ctx, ox, oy, true, t);
  drawTiles(ctx, fx.shade, ox - PM * RS, oy - PM * RS); mark('pitch');

  const players = G.teams[0].players.concat(G.teams[1].players);
  const people = players.concat(G.offPitch || [], fx.officials);
  const smode = curLight.shadows;
  for (const p of people) {
    const lying = p.state !== 'ok';
    if (smode === 'sun') {
      const s = lying ? shadowSprite(38, 8, 0.12) : shadowSprite(26, 7, 0.3);   // cast down-right
      ctx.drawImage(s, SX(p.x) - (lying ? 16 : 7), SY(p.y) - (lying ? 4 : 5));
    } else {   // under cloud a soft pool straight under him; under the floodlights a faint shadow toward each corner
      const s = lying ? shadowSprite(36, 8, 0) : smode === 'flood' ? floodShadow(15, 3.2) : shadowSprite(20, 6, 0);
      ctx.drawImage(s, SX(p.x) - (s.width >> 1), SY(p.y) - (s.height >> 1));
    }
  }
  if (!behindTop) ballShadow();
  // raindrops landing, and rings on the puddles
  for (const d of fx.drops) {
    const fr = d.ring ? RING_F : SPLASH_F, f = Math.floor((fx.last - d.t0) * SPLASH_FPS); if (f < 0 || f >= fr.length) continue;
    const c = fr[f]; ctx.drawImage(c, SX(d.x) - (c.width >> 1), SY(d.y) - (c.height >> 1));
  }
  for (const q of fx.parts) if (!q.conf && !q.puff) { ctx.fillStyle = q.col; ctx.fillRect(SX(q.x), SY(q.y) - Math.round(q.z * RS), q.size, q.size); }

  const ents = people.map(p => ({ y: p.y, p }));
  if (!behindTop) ents.push({ y: by + 0.1, ball: true });
  ents.push({ y: L + 0.01, goal: true });
  ents.sort((a, c) => a.y - c.y);
  for (const e of ents) {
    if (e.ball) drawBall();
    else if (e.goal) drawGoal(ctx, ox, oy, false, t);
    else {
      const c = drawPlayer(ctx, e.p, SX(e.p.x), SY(e.p.y), G, t);
      if (!c) continue;
      if (e.p.linesman) drawLinesFlag(ctx, c, SX(e.p.x), SY(e.p.y), e.p);
      else if (e.p === fx.officials[0] && fx.refCard) drawRefCard(ctx, c, SX(e.p.x), SY(e.p.y));
    }
  }
  for (const q of fx.parts) if (q.puff) {   // dust, over the feet that kicked it up
    const a = Math.max(0, q.life / q.life0) * 0.55; if (a <= 0.02) continue;
    const s = puffSprite(q.r); ctx.globalAlpha = a; ctx.drawImage(s, SX(q.x) - (s.width >> 1), SY(q.y) - Math.round(q.z * RS) - (s.height >> 1));
  }
  ctx.globalAlpha = 1;
  mark('players');
  drawFlags(ctx, ox, oy, t, G);
  if (curVenue.fog) drawFog(ctx, G, ox, oy, t);
  for (const q of fx.parts) if (q.conf) { ctx.fillStyle = q.col; ctx.fillRect(SX(q.x), SY(q.y) - Math.round(q.z * RS), Math.sin(t * 9 + q.ph) > 0 ? 2 : 1, 2); }
  drawSky(ctx, G, t);
  if (fx.offStill) drawOffsideLines(ctx, SX, SY, t);

  // the controlled player's marker and his legs/shot-power bar: pixel art on the sprites' own 2x grid
  if (!fx.replay) for (const h of G.humans) {
    const p = h.player; if (!p) continue;
    const K = SP.SCALE, X = SX(p.x) - K * 4, top = SY(p.y) - SP.AY * K + 20 * K - (p.jump > 0 ? 6 : 0) + (Math.floor(t * 4) % 2) * K;
    const col = (humanColors && humanColors[h.src]) || '#ffe14a';
    pixelArt(ctx, MARKER, { o: OUTLINE, h: shade(col, 0.45), c: col, s: shade(col, -0.3) }, X, top - 5 * K, K);
    const pen = G.sp && G.sp.type === 'penalty' && G.sp.taker === p && G.state === 'setpiece' && G.sp.t > 0.6;
    if (pen || (fx.penGauge && fx.penGauge.p === p && t < fx.penGauge.until)) {
      // taking a penalty: a longer gauge, up from the moment he's ready, filling while the button's held and
      // holding the power picked through the run-up and a moment after; the top cells blaze it over the bar
      if (pen) fx.penGauge = { p, until: t + 0.9, pw: h.charging ? clamp(h.fireT / (h.chargeMax || 1), 0, 1) : h.pk && h.pk.run ? h.pk.pw : 0 };
      const n = Math.round(fx.penGauge.pw * 17);
      pixelArt(ctx, bar(17, n, i => (i < 9 ? 'y' : i < 14 ? 'r' : 'R')), { o: OUTLINE, e: '#3a3448', y: '#ffe14a', r: '#ff9a2a', R: '#ff4a4a' }, X - 6 * K, top - 10 * K, K);
      ctx.fillStyle = '#ff4a4a'; ctx.fillRect(X - 6 * K + 15 * K, top - 11 * K, 4 * K, K);   // (where over the bar starts)
    } else if (h.charging) {   // shot power: fills left to right, yellow to red
      const n = Math.round(clamp(h.fireT / (h.chargeMax || S.CHARGE_TIME), 0, 1) * 13);   // (a shot or a long ball)
      pixelArt(ctx, bar(13, n, i => (i < 5 ? 'y' : i < 10 ? 'r' : 'R')), { o: OUTLINE, e: '#3a3448', y: '#ffe14a', r: '#ff9a2a', R: '#ff4a4a' }, X - 3 * K, top - 9 * K, K);
    } else if (p.energy < 0.995) {   // this player's sprint legs left (red while they recover from empty)
      const n = Math.round(p.energy * 9);
      pixelArt(ctx, bar(9, n, () => (p.tired ? 'r' : 'g')), { o: OUTLINE, e: '#3a3448', g: '#7dff7a', r: '#ff5a3a' }, X - K, top - 9 * K, K);
    }
  }
  // fade to black as the teams go in at half time, and back up for the second-half kick-off
  let fade = 0;
  if (G.state === 'halftime') fade = clamp((G.stateT - (S.HALFTIME_LEN - 0.9)) / 0.9, 0, 1);
  else if (G.half === 2 && G.state === 'setpiece' && G.sp.type === 'kickoff' && G.time < 1) fade = clamp(1 - G.sp.t / 0.7, 0, 1);
  if (fade > 0) { ctx.fillStyle = `rgba(8,6,14,${fade.toFixed(3)})`; fullRect(ctx); }
  mark('fx');
  drawRadar(hud, G, players, humanColors);
  drawHud(hud, G, humanColors, t);
  if (fx.replay) drawReplayHud(hud);
  mark('hud');
}

// ---------- goal replays ----------
// game.js records the match and plays the frames back through draw(). Meanwhile the renderer's own state
// (crowd mood, net, particles, banners, camera, officials) is set aside, and the recorded events rebuild it.
let rpSaved = null;
function replayStart(G) {
  rpSaved = { fx: Object.assign({}, fx, { parts: fx.parts.slice(), drops: fx.drops.slice() }), offs: fx.officials.map(o => Object.assign({}, o)), cam: Object.assign({}, cam) };
  Object.assign(fx, { parts: [], drops: [], bolt: null, netAnim: null, banner: null, label: null, goalTeam: -1, goalUntil: 0, shake: 0, ex: 0.25, exHold: 0,
    last: G.clock, lastOwner: G.ball.owner, replay: true, replayFade: 1, replayWall: 0 });
  cam.x = G.ball.x; cam.y = G.ball.y;
}
function replayEnd() {
  if (!rpSaved) return;
  if (fx.G) for (const t of fx.G.teams) for (const p of t.players) p._skid = null;   // a slide begun in the replay leaves no mark
  Object.assign(fx, rpSaved.fx, { replay: false });
  fx.officials.forEach((o, i) => Object.assign(o, rpSaved.offs[i]));
  Object.assign(cam, rpSaved.cam);
  rpSaved = null; fx.offStill = null;
}
// The offside picture (a freeze-frame of the moment the ball was played): a line across the grass at the
// second-last defender (cyan), one at the attacker (red), the gap between them shaded, markers over both men
// and how far off he was. Lines are drawn on the sprites' art grid: one art pixel thick, with a dark edge under.
function offsideStill(d) { fx.offStill = d; cam.x = d.x; cam.y = (d.y + d.lineY) / 2; }
function drawOffsideLines(g, SX, SY, t) {
  const d = fx.offStill, K = SP.SCALE, x0 = SX(0), x1 = SX(W), ly = SY(d.lineY), py = SY(d.y);
  g.fillStyle = 'rgba(255,58,58,0.24)'; g.fillRect(x0, Math.min(ly, py), x1 - x0, Math.abs(py - ly));
  const line = (y, col) => {
    g.fillStyle = 'rgba(8,6,14,0.55)'; g.fillRect(x0, y + K, x1 - x0, K);
    for (let x = x0; x < x1; x += K * 2) { g.fillStyle = col; g.fillRect(x, y, K * 2, K); }   // (two-pixel dashes, so it reads as drawn on)
  };
  line(ly, '#5ce1ff'); line(py, '#ff4a4a');
  const mark = (p, col) => {
    if (!p) return;
    const bob = (Math.floor(t * 4) % 2) * K, X = SX(p.x) - K * 3, top = SY(p.y) - SP.AY * K + 13 * K + bob;
    pixelArt(g, MARKER, { o: OUTLINE, h: shade(col, 0.45), c: col, s: shade(col, -0.3) }, X, top - 5 * K, K);
  };
  mark(d.lineMan, '#5ce1ff'); mark(d.p, '#ff4a4a');
  // how far: about 9 world units to the metre
  const m = Math.max(0.1, Math.abs(d.y - d.lineY) / 9), text = `OFF BY ${m.toFixed(1)} M`, sc = 2;
  const tw = textWidth(text, sc), tx = clamp(SX(d.x) - (tw >> 1), 12, CW - tw - 12), ty = clamp(py + (py > ly ? 10 : -26), 40, CH - 50);
  panel(g, tx - 6, ty - 4, tw + 12, 22, 'gold');
  drawText(g, text, tx, ty, { sc, col: '#ffffff', out: '#2a1c04' });
}
// fade: 0-1 black over the picture (cuts in and out); wall: seconds since it started (for the blink)
function replayFrame(fade, wall) { fx.replayFade = fade; fx.replayWall = wall; }
function drawReplayHud(g) {
  if (fx.replayFade > 0) { g.fillStyle = `rgba(8,6,14,${fx.replayFade.toFixed(3)})`; g.fillRect(0, 0, CW, CH); }
  const sc = 2, text = fx.offStill ? 'OFFSIDE' : 'REPLAY', w = textWidth(text, sc) + 24, x = CW - w - 10, y = 10;
  panel(g, x, y, w, 22);
  if (Math.floor(fx.replayWall * 2.5) % 2 === 0) { g.fillStyle = '#080c1e'; g.fillRect(x + 5, y + 7, 8, 8); g.fillStyle = '#ff3a3a'; g.fillRect(x + 6, y + 8, 6, 6); }
  drawText(g, text, x + 18, y + 4, { sc, col: SILVER, out: '#080c1e' });
}

// flag in the linesman's right hand, drawn on the sprites' pixel grid (SP.SCALE screen pixels per art pixel).
// Raised for a decision it's waved overhead; otherwise it's carried pointing down and flutters as he runs.
function drawLinesFlag(g, c, X0, Y0, o) {
  const K = SP.SCALE, t = fx.last, up = fx.flagT > 0;
  const hx = Math.round(X0 + (c.hand.x - SP.AX) * K), hy = Math.round(Y0 + (c.hand.y - SP.AY) * K);
  const side = o.fx >= 0 ? 1 : -1, run = Math.min(1, Math.hypot(o.vx, o.vy) / 40);
  const cells = [];   // [x, y, colour] in art pixels from the hand
  const RED = '#ff3a2a', YEL = '#ffd400', POLE = '#e8e8e8';
  const cloth = (ax, ay, dir, w, h, amp, ph) => {   // quartered red/yellow, rippling more toward the free edge
    for (let i = 0; i < w; i++) {
      const dy = Math.round(Math.sin(t * 13 - i * 0.9 + ph) * amp * Math.min(1, i / 2));
      for (let j = 0; j < h; j++) cells.push([ax + dir * (i + 1), ay + j + dy, (i < w / 2) !== (j < h / 2) ? RED : YEL]);
    }
  };
  if (up) {
    // the wave: the pole swings from side to side over his head, cloth streaming off the top
    const a = Math.sin(t * 9) * 0.5, n = 10, sa = Math.sin(a), ca = Math.cos(a);
    for (let k = 0; k <= n; k++) cells.push([Math.round(sa * k), -Math.round(ca * k), POLE]);
    const tx = Math.round(sa * n), ty = -Math.round(ca * n);
    cloth(tx, ty, Math.cos(t * 9) > 0 ? -side : side, 6, 4, 1, 0);
  } else {
    // carried down by his side, tilted back; the cloth trails and flaps with his speed
    const a = Math.PI - side * (0.2 + run * 0.25), n = 7, sa = Math.sin(a), ca = Math.cos(a);
    for (let k = 0; k <= n; k++) cells.push([Math.round(sa * k), -Math.round(ca * k), POLE]);
    const bx = Math.round(sa * (n - 3)), by = -Math.round(ca * (n - 3));
    cloth(bx, by, -side, 4, 3, 0.3 + run * 0.9, 1.3);
  }
  g.fillStyle = '#14101c';
  for (const [x, y] of cells) g.fillRect(hx + x * K - K, hy + y * K - K, K * 3, K * 3);
  for (const [x, y, col] of cells) { g.fillStyle = col; g.fillRect(hx + x * K, hy + y * K, K, K); }
}

// the card held up in the ref's raised hand
function drawRefCard(g, c, X0, Y0) {
  const K = SP.SCALE, hx = Math.round(X0 + (c.hand.x - SP.AX) * K), hy = Math.round(Y0 + (c.hand.y - SP.AY) * K);
  const col = fx.refCard === 'yellow' ? '#ffd400' : '#e8231c';
  g.fillStyle = '#14101c'; g.fillRect(hx - K * 2, hy - K * 6, K * 5, K * 7);
  g.fillStyle = col; g.fillRect(hx - K, hy - K * 5, K * 3, K * 5);
  g.fillStyle = 'rgba(255,255,255,0.45)'; g.fillRect(hx - K, hy - K * 5, K, K * 5);
}

let radarBg = null;
function drawRadar(ctx, G, players, humanColors) {
  const s = 0.15 / S.PS, rw = Math.round(W * s), rh = Math.round(L * s);   // (the same size whatever the pitch scale)
  const rx = CW - rw - 12, ry = CH - rh - 12;
  if (!radarBg) {   // the panel and markings never change
    radarBg = document.createElement('canvas'); radarBg.width = rw + 10; radarBg.height = rh + 10;
    const g = ctx2d(radarBg), bx = 5, by = 5;
    panel(g, bx - 3, by - 3, rw + 6, rh + 6);
    g.fillStyle = '#1f5a22'; g.fillRect(bx, by, rw, rh);
    g.fillStyle = 'rgba(255,255,255,0.3)';
    g.fillRect(bx, by + Math.round(rh / 2), rw, 1);
    g.fillRect(bx + Math.round((W / 2 - BOX_W / 2) * s), by + Math.round(BOX_D * s), Math.round(BOX_W * s), 1);
    g.fillRect(bx + Math.round((W / 2 - BOX_W / 2) * s), by + rh - Math.round(BOX_D * s), Math.round(BOX_W * s), 1);
  }
  ctx.drawImage(radarBg, rx - 5, ry - 5);
  const at = (x, y, sz) => ctx.fillRect(rx + Math.round(clamp(x, 0, W) * s) - 1, ry + Math.round(clamp(y, 0, L) * s) - 1, sz, sz);
  ctx.fillStyle = '#0a0a10'; for (const p of players) at(p.x, p.y, 3);   // one colour at a time
  for (const t of G.teams) { ctx.fillStyle = t.kit.stripes || t.kit.shirt; for (const p of t.players) at(p.x, p.y, 2); }
  for (const h of G.humans) if (h.player) { ctx.fillStyle = humanColors[h.src]; at(h.player.x, h.player.y, 3); }
  ctx.fillStyle = '#ffffff'; at(G.ball.x, G.ball.y, 2);
}

// ---------- the menu's backdrop ----------
// A night match somewhere up in the hills, drawn on the art grid behind the menu: a deep navy sky with stars,
// the cone of Arenal on the horizon with a wisp of smoke, floodlights coming on over a little terrace, palms;
// faint diagonal lines drifting across (the parallel lines of 78) and two oxcart wheels turning slowly in the
// sky like watermarks. The panels over it are HTML (style.css), ringed like the titles.
let menuArt = null;
function makeMenuArt(w, h) {
  const AW = Math.ceil(w / 2), AH = Math.ceil(h / 2), rnd = rng(27);
  const layer = () => { const c = document.createElement('canvas'); c.width = AW; c.height = AH; const g = ctx2d(c); return [c, g]; };
  const big = c => { const b = document.createElement('canvas'); b.width = AW * 2; b.height = AH * 2; const g = ctx2d(b); g.imageSmoothingEnabled = false; g.drawImage(c, 0, 0, AW * 2, AH * 2); return b; };
  // the sky: bands of navy, darkest at the top, dithered where they meet
  const [sky, sg] = layer();
  const SKY = ['#05071a', '#070a20', '#090d28', '#0b1130', '#0e1539', '#111a43', '#151f4e', '#19255a'];
  const band = AH / SKY.length;
  for (let y = 0; y < AH; y++) {
    const k = Math.min(SKY.length - 1, Math.floor(y / band)), next = Math.min(SKY.length - 1, k + 1), inB = y - k * band;
    for (let x = 0; x < AW; x++) { sg.fillStyle = inB > band - 3 && ((x + y) & 1) ? SKY[next] : SKY[k]; sg.fillRect(x, y, 1, 1); }
  }
  const stars = [];
  for (let i = 0; i < 70; i++) {
    const x = Math.floor(rnd() * AW), y = Math.floor(rnd() * AH * 0.6), b = rnd();
    sg.fillStyle = b > 0.85 ? '#ffffff' : b > 0.5 ? '#8fa2f0' : '#4a5a9a'; sg.fillRect(x, y, 1, 1);
    if (b > 0.8) stars.push({ x, y, ph: rnd() * 6 });
  }
  // the horizon and everything in front of it
  const [fg, fgc] = layer();
  const P = (x, y, c) => { fgc.fillStyle = c; fgc.fillRect(x, y, 1, 1); };
  const R_ = (x, y, w_, h_, c) => { fgc.fillStyle = c; fgc.fillRect(x, y, w_, h_); };
  const vx = Math.round(AW * 0.72), vy = Math.round(AH * 0.6);   // Arenal: a near-perfect cone
  for (let x = 0; x < AW; x++) {
    const ridge = AH * 0.8 + Math.sin(x * 0.045) * 4 + Math.sin(x * 0.11 + 1) * 2.5 + Math.sin(x * 0.019 + 2) * 6;
    const d = Math.abs(x - vx), cone = d < 4 ? vy + (d < 2 ? 1 : 0) : vy + Math.pow(d - 3, 1.3) * 0.62;
    const top = Math.round(Math.min(ridge, cone));
    R_(x, top, 1, AH - top, '#0a0f2c');
    if (cone < ridge && x < vx - 1) P(x, top, '#26357a');   // moonlight on its left flank
    else if (x % 3 === 0 && top === Math.round(ridge)) P(x, top, '#141d4a');
  }
  // the near ground: a strip of terrace, two floodlight towers with their beams, palms
  const gy = Math.round(AH * 0.9);
  R_(0, gy, AW, AH - gy, '#05071a');
  for (let x = 0; x < AW; x += 5) R_(x, gy - 2, 3, 2, '#05071a');   // people along the terrace
  const bulbs = [];
  for (const tx of [Math.round(AW * 0.12), Math.round(AW * 0.88)]) {
    const top = Math.round(AH * 0.52);
    fgc.fillStyle = 'rgba(255,236,170,0.05)';   // the beam
    for (let y = top + 6; y < gy; y++) { const sp = (y - top) * 0.55; fgc.fillRect(Math.round(tx - sp), y, Math.round(sp * 2), 1); }
    R_(tx - 1, top + 5, 2, gy - top - 5, '#05071a');
    for (let y = top + 8; y < gy; y += 6) { P(tx - 2, y, '#05071a'); P(tx + 1, y + 3, '#05071a'); }   // the lattice
    R_(tx - 7, top - 1, 14, 7, '#05071a');
    for (let j = 0; j < 2; j++) for (let i = 0; i < 4; i++) bulbs.push({ x: tx - 6 + i * 3 + 1, y: top + j * 3, ph: rnd() * 6 });
  }
  const palm = (px, py, hgt, lean) => {
    for (let i = 0; i < hgt; i++) { const x = Math.round(px + lean * (i / hgt) ** 2 * 8); R_(x, py - i, 2, 1, '#05071a'); }
    const cx = Math.round(px + lean * 8), cy = py - hgt;
    for (const [dx, dy] of [[-1, 0.15], [1, 0.15], [-0.8, -0.35], [0.8, -0.35], [-0.35, 0.55], [0.4, 0.6], [0, -0.6]])
      for (let k = 0; k < 11; k++) { const x = Math.round(cx + dx * k), y = Math.round(cy + dy * k + (k * k) * 0.045); R_(x, y, 2, 1, '#05071a'); }
  };
  palm(Math.round(AW * 0.22), gy, 30, 1); palm(Math.round(AW * 0.27), gy, 22, -1); palm(Math.round(AW * 0.8), gy, 26, -1);
  // the drifting diagonals, as a pattern tile (canvas pixels): broad faint bands (thin lines read as rain)
  const tile = document.createElement('canvas'); tile.width = tile.height = 128;
  const tg = ctx2d(tile); tg.fillStyle = 'rgba(74,106,216,0.045)';
  for (let y = 0; y < 128; y += 2) for (let x = 0; x < 128; x += 2) if ((x + 128 - y) % 128 < 26) tg.fillRect(x, y, 2, 2);
  return { sky: big(sky), fg: big(fg), stars, bulbs, crater: { x: vx, y: vy }, pat: null, tile };
}
// the wheel as a watermark: tinted the sky's blue, its pattern still showing
const ghosts = [];
function ghostWheel(f) {
  if (ghosts[f]) return ghosts[f];
  const w = wheelSprite(56, f), c = document.createElement('canvas'); c.width = w.width; c.height = w.height;
  const g = ctx2d(c); g.drawImage(w, 0, 0); g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(40,70,170,0.72)'; g.fillRect(0, 0, c.width, c.height);
  return (ghosts[f] = c);
}
function drawMenu(ctx, hud, t) {
  const w = ctx.canvas.width, h = ctx.canvas.height;
  if (!menuArt || menuArt.sky.width < w) menuArt = makeMenuArt(w, h);
  const A = menuArt;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingEnabled = false;
  ctx.drawImage(A.sky, 0, 0);
  for (const s of A.stars) if (Math.sin(t * 2.3 + s.ph * 7) > 0.6) { ctx.fillStyle = '#ffffff'; ctx.fillRect(s.x * 2 - 2, s.y * 2, 6, 2); ctx.fillRect(s.x * 2, s.y * 2 - 2, 2, 6); }   // a twinkle
  if (!A.pat) A.pat = ctx.createPattern(A.tile, 'repeat');
  const off = (Math.floor(t * 6) * 2) % 128;
  ctx.save(); ctx.translate(off, 0); ctx.fillStyle = A.pat; ctx.fillRect(-off, 0, w, h); ctx.restore();
  ctx.globalAlpha = 0.22;
  const W1 = ghostWheel(Math.floor(t * 2) % 16), W2 = ghostWheel(15 - Math.floor(t * 1.6) % 16), ws = W1.width * 2;
  ctx.drawImage(W1, -ws * 0.3, -ws * 0.25, ws, ws); ctx.drawImage(W2, w - ws * 0.7, h * 0.18, ws, ws);
  ctx.globalAlpha = 1;
  // the volcano's smoke: a few puffs rising and drifting off
  for (let i = 0; i < 5; i++) {
    const p = ((t * 0.12 + i / 5) % 1), x = (A.crater.x + p * 18 + Math.sin(p * 6 + i) * 2) * 2, y = (A.crater.y - 2 - p * 26) * 2, r = 2 + Math.round(p * 4);
    ctx.fillStyle = `rgba(120,130,170,${(0.35 * (1 - p)).toFixed(2)})`; ctx.fillRect(Math.round(x) - r * 2, Math.round(y) - r, r * 4, r * 2);
  }
  ctx.drawImage(A.fg, 0, 0);
  for (const b of A.bulbs) {   // the floodlights: warm, the odd one flickering
    const on = Math.sin(t * 13 + b.ph * 11) > -0.95;
    ctx.fillStyle = on ? 'rgba(255,236,170,0.18)' : 'rgba(0,0,0,0)'; ctx.fillRect(b.x * 2 - 2, b.y * 2 - 2, 8, 8);
    ctx.fillStyle = on ? '#fff3c4' : '#6a6040'; ctx.fillRect(b.x * 2, b.y * 2, 4, 4);
  }
  if (hud) hud.clearRect(0, 0, CW, CH);
  subpx.x = subpx.y = 0;
}

const venueDef = kind => venueArt().DEFS[kind] || venueArt().DEFS.estadio;
window.Render = { RS, CW, CH, WM, subpx, prof, sounds, venueDef, draw, drawMenu, resetCam, event, drawLogo, drawText, textWidth,
  replayStart, replayEnd, replayFrame, offsideStill, officials: () => fx.officials };
})();
