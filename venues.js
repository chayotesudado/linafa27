/* Linafa 27 — venues. Third-division football is played wherever there's a pitch: the municipal stadium
 * (drawn in render.js), a dirt plaza in front of the church, a neighbourhood ground gone to seed, a beach,
 * a hillside in the coffee, a school field and a cow pasture. Each one here is baked once per match on the
 * sprites' art grid (one pixel per world unit, shown at 2x like everything else): the ground, the lines, the
 * fences and whatever stands around it. This file also says where the few spectators stand, what they wear,
 * and runs the animals (a stray dog, cows, chickens). The sim owns how each ground plays (VENUES in sim.js).
 * VenueArt(tk) is called once by render.js with the helpers it shares (tk).
 */
'use strict';
window.VenueArt = function (tk) {
const { W, L, PM, rgb, rng, hash3, drawText, ctx2d } = tk;
const AW = W + PM * 2, AH = L + PM * 2;   // the art canvas: one pixel per world unit
const OUT = '#14101c';
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const C = h => rgb(h);
const css = c => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
// smooth value noise (0..1) at a scale s in world units, and a few octaves of it
function vnoise(x, y, s, seed) {
  const X = x / s, Y = y / s, gx = Math.floor(X), gy = Math.floor(Y), fx = X - gx, fy = Y - gy;
  const h = (a, b) => hash3(a, b, seed) / 4294967296, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = h(gx, gy) + (h(gx + 1, gy) - h(gx, gy)) * sx, b = h(gx, gy + 1) + (h(gx + 1, gy + 1) - h(gx, gy + 1)) * sx;
  return a + (b - a) * sy;
}
const fbm = (x, y, s, seed) => vnoise(x, y, s, seed) * 0.6 + vnoise(x, y, s / 2.3, seed + 1) * 0.28 + vnoise(x, y, s / 5.1, seed + 2) * 0.12;
const pr = (x, y, k) => hash3(x | 0, y | 0, k) / 4294967296;   // a fixed random number per pixel
const ragged = (x, y, k) => (vnoise(x, y, 2.6, k) - 0.5) * 0.22 + (pr(x, y, k) - 0.5) * 0.05;   // clumpy edges for worn patches

// ---------- the grounds' materials ----------
const DIRT = [C('#ad8858'), C('#957046')], DIRT_WET = [C('#6e5134'), C('#5c4229')], PEBBLE = [C('#cdb68e'), C('#5e4d3c')];
const SAND = [C('#e4cf9b'), C('#d3ba82')], SAND_WET = [C('#b9a172'), C('#a68e62')];
const RED_SOIL = [C('#8a4e32'), C('#743e26')];
function dirt(x, y, wet, k) {
  const n = fbm(x, y, 9, 71), r = pr(x, y, 3), P = wet > 0.3 ? DIRT_WET : DIRT;
  let c = mixc(P[0], P[1], n);
  if (r < 0.012) c = r < 0.006 ? PEBBLE[0] : PEBBLE[1];
  else if (r > 0.985) c = mul(c, 0.88);
  return k === undefined ? c : mixc(c, mul(c, 1.08), k);
}
function sand(x, y, wet) {
  const n = fbm(x, y, 7, 72), r = pr(x, y, 4), P = wet > 0.3 ? SAND_WET : SAND;
  let c = mixc(P[0], P[1], n);
  if (r < 0.02) c = mul(c, 0.9); else if (r > 0.99) c = C('#f4ecd8');
  return c;
}
// grass: base is the weather's mown green (render.js LIGHT), toned per venue; long grass shows its blades
function grass(x, y, base, o) {
  const n = fbm(x, y, o.s || 14, 73), r = pr(x, y, 5);
  let c = mul(base, (o.k || 1) * (0.9 + 0.2 * n));
  if (o.tone) c = mixc(c, o.tone, o.toneK || 0.3);
  if (o.long) {   // blades: a lighter tip every few pixels, darker roots, the odd seed head and flower
    const b = ((x + (y >> 1) * 2 + ((hash3(x >> 2, y >> 3, 9) >>> 28))) % 4);
    if (b === 0) c = mul(c, 1.2); else if (b === 2) c = mul(c, 0.82);
    if (r < 0.006) c = C('#c9c06a'); else if (r > 0.9975) c = r > 0.9988 ? C('#f2d23a') : C('#f2f2ea');
  } else if (r < 0.05) c = mul(c, 1.1); else if (r > 0.97) c = mul(c, 0.88);
  return c;
}

// ---------- the venues ----------
// name: the caption at kick-off; dust: dry earth kicks up dust (0-1); crowd: how loud the crowd is next to
// the stadium's; nets/posts/flags: the goal's look; turf: what flies up from a kick or a slide.
const DEFS = {
  estadio: { name: 'ESTADIO MUNICIPAL', crowd: 1, dust: 0 },
  plaza: { name: 'PLAZA DE SAN RAFAEL', crowd: 0.22, dust: 1, posts: ['#cfcbc2', '#8c6c56'], flags: null,
    nets: { mesh: [222, 226, 220, 0.62] }, turf: ['#9c7748', '#b08a5a', '#7f5f3a', '#c9b08a', '#5a8a3a'] },
  barrio: { name: 'CANCHA DE BARRIO', crowd: 0.4, dust: 0.25, posts: ['#ecebe4', '#a8a8a0'], flags: ['#e8321c', '#e8321c'],
    nets: { mesh: [232, 234, 230, 0.72] }, turf: ['#2f6a2b', '#4a8a3a', '#6b4f2a', '#3b7c36', '#8fae5a'] },
  playa: { name: 'PLAYA LOS ALMENDROS', crowd: 0.35, dust: 0.5, posts: ['#e8e2d0', '#b0a488'], flags: ['#ffd400', '#ffd400'], sea: true,
    nets: { mesh: [60, 150, 96, 0.8], shade: [48, 120, 80, 0.85] }, turf: ['#d3ba82', '#e4cf9b', '#b9a172', '#7a9a4a'] },
  cafetal: { name: 'EL CAFETAL', crowd: 0.3, dust: 0.1, posts: ['#ecebe4', '#a8a8a0'], flags: ['#ff8a1a', '#ff8a1a'], fog: true,
    nets: { mesh: [234, 236, 232, 0.74] }, turf: ['#2f7a2b', '#5aa84a', '#743e26', '#3b8c36', '#8a4e32'] },
  liceo: { name: 'CANCHA DEL LICEO', crowd: 0.45, dust: 0.4, posts: ['#f2f2ea', '#b0b4bc'], flags: ['#2a5ad8', '#f2f2ea'],
    nets: { mesh: [236, 240, 236, 0.76] }, turf: ['#8a9a4a', '#a8a85a', '#957046', '#ad8858'] },
  potrero: { name: 'EL POTRERO', crowd: 0.2, dust: 0.3, posts: ['#9c7650', '#6e5034'], flags: null,
    nets: { mesh: [226, 226, 214, 0.6] }, turf: ['#2f6a2b', '#4a8a3a', '#6b4f2a', '#3b7c36', '#5a4026'] },
};

// ---------- drawing on the art canvas ----------
// Everything is in world units; (0, 0) is the corner of the pitch. Objects are queued with their shadow
// (cast down-right by a low sun, or a soft blot under cloud), and all shadows go down before any object.
function painter(g, light) {
  const shadows = [], objs = [];
  const R = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(Math.round(x + PM), Math.round(y + PM), Math.round(w), Math.round(h)); };
  const P = (x, y, col) => { g.fillStyle = col; g.fillRect(Math.round(x + PM), Math.round(y + PM), 1, 1); };
  const SH = light.sun ? 'rgba(8,16,40,0.3)' : 'rgba(8,16,40,0.18)';
  const off = light.sun ? [4, 3] : [1, 1];
  const shadowRect = (x, y, w, h) => shadows.push(() => R(x + off[0], y + off[1], w, h, SH));
  const shadowBlob = (x, y, r) => shadows.push(() => disc(x + off[0] * 1.4, y + off[1] * 1.4, r, SH));
  function disc(cx, cy, r, col, sy) {
    g.fillStyle = col; sy = sy || 1;
    for (let y = -r; y <= r; y++) { const hw = Math.round(Math.sqrt(Math.max(0, r * r - y * y))); g.fillRect(Math.round(cx - hw + PM), Math.round(cy + y * sy + PM), hw * 2 + 1, Math.max(1, Math.round(sy))); }
  }
  const run = () => { for (const f of shadows) f(); for (const f of objs) f(); };
  return { R, P, disc, shadowRect, shadowBlob, obj: f => objs.push(f), run, g };
}

// a sign painted on a board or a banner: text on a coloured panel, one pixel per art pixel
function sign(pt, x, y, w, h, text, bg, fg, edge) {
  pt.obj(() => {
    pt.R(x - 1, y - 1, w + 2, h + 2, edge || OUT); pt.R(x, y, w, h, bg);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const tw = tk.textWidth(text, 1);
    drawText(ctx2d(c), text, Math.max(1, Math.round((w - tw) / 2)), Math.round((h - 7) / 2), { sc: 1, col: fg, noCache: true });
    pt.g.drawImage(c, Math.round(x + PM), Math.round(y + PM));
  });
}

// a parked car, pickup, motorbike or bus seen from above (v: long along y; rnd: which way its nose points),
// sized against the players: a car is about two of them long
const CAR_COLS = ['#c8322a', '#e8e4dc', '#2a4a9a', '#7a7e86', '#1c1c22', '#d8b83a', '#3a7a4a', '#9a4a8a', '#5a8ab0', '#b86a2a'];
const CAR_DIM = { car: [38, 17], pickup: [44, 18], moto: [15, 6], bus: [84, 22] };
function car(pt, x, y, v, col, kind, rnd) {
  const [len, wid] = CAR_DIM[kind], flip = rnd && kind !== 'bus' ? rnd() < 0.5 : false;
  const w = v ? wid : len, h = v ? len : wid;
  pt.shadowRect(x, y, w, h);
  pt.obj(() => {
    const dk = css(mul(C(col), 0.7)), dk2 = css(mul(C(col), 0.5)), lt = css(mixc(C(col), [255, 255, 255], 0.25));
    const glass = '#34465a', glassL = '#6a8094', tyre = '#16161a', head = '#f4f0d8', tail = '#d8231c';
    // a rectangle in the car's own frame: a along its length from the nose, b across it
    const rc = (a, b, la, lb, c) => { if (flip) a = len - a - la; if (v) pt.R(x + b, y + a, lb, la, c); else pt.R(x + a, y + b, la, lb, c); };
    if (kind === 'moto') {
      rc(-1, 1, len + 2, 4, OUT); rc(3, -1, 3, wid + 2, OUT);
      rc(0, 2, 4, 2, tyre); rc(11, 2, 4, 2, tyre); rc(4, 1, 7, 4, col); rc(7, 2, 4, 2, '#1c1c22'); rc(4, 0, 1, wid, '#3a3a40'); rc(4, 2, 1, 2, head);
      return;
    }
    const wheels = kind === 'bus' ? [10, 62] : kind === 'pickup' ? [6, 31] : [5, 27];
    for (const a of wheels) rc(a, -2, kind === 'bus' ? 8 : 6, wid + 4, tyre);   // the tyres show at the sides
    rc(-1, -1, len + 2, wid + 2, OUT); rc(0, 0, len, wid, col);
    if (kind === 'bus') {
      rc(1, 2, 5, wid - 4, glass); rc(2, 3, 1, wid - 6, glassL); rc(0, 2, 1, 3, head); rc(0, wid - 5, 1, 3, head);
      rc(7, 1, len - 10, wid - 2, lt); for (let a = 12; a < len - 6; a += 6) rc(a, 1, 1, wid - 2, col);
      for (const a of [24, 54]) { rc(a, 7, 7, 8, dk); rc(a + 1, 8, 5, 6, dk2); }   // roof hatches
      rc(len - 3, 4, 2, wid - 8, glass); rc(len - 1, 1, 1, 3, tail); rc(len - 1, wid - 4, 1, 3, tail);
    } else {
      rc(0, 0, 1, wid, dk); rc(1, 1, 2, 3, head); rc(1, wid - 4, 2, 3, head);   // bumper, headlights
      rc(3, (wid >> 1), 7, 1, lt);   // the crease down the bonnet
      rc(10, 2, 5, wid - 4, glass); rc(11, 3, 1, wid - 7, glassL);   // windscreen
      rc(11, -1, 2, 1, dk2); rc(11, wid, 2, 1, dk2);   // mirrors
      const roofEnd = kind === 'pickup' ? 23 : 25;
      rc(15, 2, roofEnd - 15, wid - 4, lt); rc(15, 1, roofEnd - 15, 1, glass); rc(15, wid - 2, roofEnd - 15, 1, glass);
      if (kind === 'pickup') {
        rc(23, 2, 2, wid - 4, glass);
        rc(26, 1, len - 28, wid - 2, dk); rc(27, 2, len - 30, wid - 4, dk2);   // the bed
        for (let a = 29; a < len - 3; a += 4) rc(a, 2, 1, wid - 4, css(mul(C(col), 0.42)));
      } else { rc(25, 2, 4, wid - 4, glass); rc(29, (wid >> 1), len - 31, 1, lt); }
      rc(len - 1, 0, 1, wid, dk); rc(len - 2, 1, 1, 3, tail); rc(len - 2, wid - 4, 1, 3, tail);
    }
    rc(0, wid - 1, len, 1, dk);   // the side in shadow
  });
}

// a house or shop seen from above: the roof, and its front wall (facing down the screen) under it. Sized
// against the players and the cars: a wall about a storey high (20), a door a little taller than a man
const WALLS = ['#e8d8a8', '#9ad0c8', '#f0a888', '#f2e6c8', '#b8d890', '#e8b860', '#c8c0e0', '#f4f0e4', '#8ab8e0'];
function house(pt, x, y, w, d, wall, roof, front, r) {
  front = front === undefined ? 20 : front;
  pt.shadowRect(x, y, w, d + front);
  pt.obj(() => {
    // front wall: a darker skirting along the bottom, the eaves' shadow along the top, doors and barred windows
    if (front) {
      const wy = y + d, sk = css(mul(C(wall), 0.8));
      pt.R(x - 1, wy - 1, w + 2, front + 2, OUT); pt.R(x, wy, w, front, wall);
      pt.R(x, wy + front - 5, w, 5, sk); pt.R(x, wy + front - 5, w, 1, css(mul(C(wall), 0.7)));
      pt.R(x, wy, w, 2, 'rgba(10,12,30,0.3)');
      for (let k = 5; k < w - 12; k += 18 + Math.floor(r() * 8)) {
        if (r() < 0.35 && front >= 14) {   // a door, painted, with its handle
          const dc = ['#5a3a24', '#2a5a8a', '#3a6a3a', '#8a2a22'][Math.floor(r() * 4)];
          pt.R(x + k - 1, wy + 3, 10, front - 3, OUT); pt.R(x + k, wy + 4, 8, front - 4, dc); pt.R(x + k + 1, wy + 5, 6, 1, css(mul(C(dc), 1.3))); pt.P(x + k + 6, wy + 4 + (front >> 1), '#d8b83a');
        } else {   // a window behind its iron bars
          const wh = Math.min(8, front - 9);
          if (wh < 3) continue;
          pt.R(x + k - 1, wy + 4, 14, wh + 2, OUT); pt.R(x + k, wy + 5, 12, wh, '#2c3440'); pt.R(x + k, wy + 5, 12, 1, '#4a5a6a');
          for (let b = 1; b < 12; b += 3) pt.R(x + k + b, wy + 5, 1, wh, '#d8d8d0');
          pt.R(x + k - 1, wy + 5 + wh, 14, 1, '#d8d8d0');   // the sill
        }
      }
    }
    // roof: corrugated zinc (with rust) or clay tiles, the ridge across the middle
    pt.R(x - 1, y - 1, w + 2, d + 1, OUT);
    for (let yy = 0; yy < d; yy++) for (let xx = 0; xx < w; xx++) {
      let c;
      if (roof === 'tile') c = (xx + (yy >> 1)) % 4 === 0 || yy % 3 === 0 ? '#8a3a22' : '#b04e2c';
      else if (roof === 'thatch') { const k = hash3(xx >> 1, yy, 31) & 3; c = ['#b89a58', '#a08048', '#c8ac68', '#8a6c3a'][k]; }
      else if (roof === 'redzinc') c = xx % 4 === 0 ? '#8a2a22' : xx % 4 === 1 ? '#c4483a' : '#b4382a';
      else {
        const rust = vnoise(x + xx, y + yy, 6, 77 + (x | 0)) > 0.68;
        c = xx % 4 === 0 ? (rust ? '#7a4a2a' : '#7c8488') : rust ? '#9a5a32' : xx % 4 === 1 ? '#b8c0c4' : '#a8b0b4';
      }
      if (yy === (d >> 1)) c = '#5c6064';
      pt.P(x + xx, y + yy, c);
    }
    pt.R(x, y + (d >> 1) + 1, w, d - (d >> 1) - 1, 'rgba(10,12,30,0.16)');   // the lower slope faces away from the sun
  });
}

// trees: a round canopy (almond, guanacaste, poró with its orange flowers), a palm, a sea-grape bush
function tree(pt, cx, cy, r, kind, rnd) {
  pt.shadowBlob(cx, cy + r * 0.3, r);
  pt.obj(() => {
    const base = kind === 'poro' ? C('#4a7a32') : kind === 'almendro' ? C('#3e7a3a') : kind === 'uva' ? C('#4c8a3a') : C('#356a2e');
    const inC = (x, y) => Math.hypot(x, y) / r <= 0.82 + (vnoise(cx + x, cy + y, 3.2, 41) - 0.5) * 0.5;
    for (let y = -r - 1; y <= r + 1; y++) for (let x = -r - 1; x <= r + 1; x++)
      if (!inC(x, y) && (inC(x - 1, y) || inC(x + 1, y) || inC(x, y - 1) || inC(x, y + 1))) pt.P(cx + x, cy + y, OUT);
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
      if (!inC(x, y)) continue;
      const lump = vnoise(cx + x, cy + y, 3.2, 41) - 0.5, d = Math.hypot(x, y) / r;
      let k = 0.92 + (-x - y) / r * 0.14 + lump * 0.3 - (d > 0.7 && y > 0 ? 0.12 : 0);   // lit from the upper left
      if (pr(cx + x, cy + y, 11) < 0.05) k *= 1.18;
      let c = mul(base, k);
      if (kind === 'poro' && pr(cx + x, cy + y, 12) < 0.11) c = C(pr(cx + x, cy + y, 13) < 0.5 ? '#f08a2a' : '#e8641a');
      if (kind === 'almendro' && pr(cx + x, cy + y, 12) < 0.03) c = C('#c8502a');   // a few leaves turning red
      pt.P(cx + x, cy + y, css(c));
    }
  });
}
function palm(pt, cx, cy, r) {
  pt.shadowBlob(cx + 2, cy + 2, r * 0.7);
  pt.obj(() => {
    for (let k = 0; k < 9; k++) {
      const a = k / 9 * Math.PI * 2 + 0.3, len = r * (0.85 + 0.15 * Math.sin(k * 2.7));
      for (let t = 0; t <= len; t += 0.7) {
        const sag = t / len, x = cx + Math.cos(a) * t, y = cy + Math.sin(a) * t + sag * sag * 3;
        const w = Math.round((1 - sag) * 2.4 + 0.6);
        for (let j = -w; j <= w; j++) {
          const px = x - Math.sin(a) * j, py = y + Math.cos(a) * j;
          pt.P(px, py, j === -w || j === w ? '#1e4a22' : (Math.floor(t) + j) % 3 === 0 ? '#5aa042' : '#3a8034');
        }
      }
    }
    pt.disc(cx, cy, 2, '#7a5a34'); pt.P(cx - 1, cy - 1, '#a88a5a');
  });
}

// spectator stands: concrete steps, each a little further back (fans sit on them)
function steps(pt, x, y, w, n, dir, col) {
  // dir -1: rising away to the left (a stand on the left touchline), 1 to the right, 0: rising away up the screen
  const base = C(col || '#b8b4aa');
  pt.obj(() => {
    for (let i = 0; i < n; i++) {
      const c = css(mul(base, 1 - i * 0.05)), e = css(mul(base, 1.1 - i * 0.05)), s = css(mul(base, 0.72 - i * 0.04));
      if (dir === 0) { const yy = y - (i + 1) * 7; pt.R(x, yy, w, 7, c); pt.R(x, yy, w, 1, e); pt.R(x, yy + 6, w, 1, s); }
      else { const xx = dir < 0 ? x - (i + 1) * 7 : x + i * 7; pt.R(xx, y, 7, w, c); pt.R(dir < 0 ? xx : xx + 6, y, 1, w, e); pt.R(dir < 0 ? xx + 6 : xx, y, 1, w, s); }
    }
    if (dir === 0) pt.R(x - 1, y - n * 7 - 1, w + 2, 1, OUT); else pt.R(dir < 0 ? x - n * 7 - 1 : x + n * 7, y - 1, 1, w + 2, OUT);
  });
}

// the fence at the edge of the run-off (the line the sim's boards stand on): its face along the top end is
// seen square on, the sides edge on, the bottom end from behind
function fence(pt, kind, banners, r) {
  const T0 = -37, T1 = -27, B0 = L + 27, B1 = L + 37, S0 = -25, S1 = W + 23;
  pt.obj(() => {
    const { R, P } = pt;
    if (kind === 'curb') {   // a low painted kerb, yellow and white in blocks
      for (let x = -28; x < W + 28; x += 6) { const c = (x / 6) & 1 ? '#e8c838' : '#ecebe4'; R(x, T1 - 4, 6, 4, c); R(x, B0 + 6, 6, 4, c); }
      for (let y = -27; y < L + 31; y += 6) { const c = (y / 6) & 1 ? '#e8c838' : '#ecebe4'; R(S0, y, 2, 6, c); R(S1, y, 2, 6, c); }
      R(-28, T1 - 5, W + 56, 1, OUT); R(-28, T1, W + 56, 1, 'rgba(0,0,0,0.3)'); R(-28, B0 + 10, W + 56, 1, OUT);
      return;
    }
    if (kind === 'mesh' || kind === 'wall') {
      // the top end, face on: posts, the mesh (or a painted wall), a rail along the top
      if (kind === 'wall') {
        R(-30, T0, W + 60, T1 - T0, '#ecebe4'); R(-30, T0 + 5, W + 60, 3, '#2a5ad8'); R(-30, T1 - 1, W + 60, 1, '#b8b6ae'); R(-30, T0, W + 60, 1, '#ffffff');
        R(-30, B0 + 6, W + 60, 4, '#ecebe4'); R(-30, B0 + 7, W + 60, 2, '#2a5ad8');
        R(S0, -30, 2, L + 64, '#ecebe4'); R(S1, -30, 2, L + 64, '#ecebe4'); R(S0 + 1, -30, 1, L + 64, '#2a5ad8'); R(S1, -30, 1, L + 64, '#2a5ad8');
      } else {
        for (let y = T0; y < T1; y++) for (let x = -30; x < W + 30; x++) if ((x + y) % 4 === 0 || (x - y) % 4 === 0) P(x, y, 'rgba(200,206,210,0.75)');
        R(-30, T0, W + 60, 1, '#9aa0a6');
        for (let x = -30; x <= W + 30; x += 24) { R(x, T0 - 2, 2, T1 - T0 + 2, '#8a9096'); R(x + 1, T0 - 2, 1, T1 - T0 + 2, '#5a6066'); }
        for (const yy of [B0 + 4, B0 + 8]) R(-30, yy, W + 60, 1, 'rgba(200,206,210,0.8)');
        for (let x = -30; x <= W + 30; x += 24) R(x, B0, 2, 10, '#8a9096');
        for (const xx of [S0, S1]) { for (let y = -30; y < L + 34; y++) if (y % 3 === 0) P(xx + (y % 2), y, 'rgba(200,206,210,0.8)'); for (let y = -30; y < L + 34; y += 24) R(xx, y, 2, 3, '#7a8086'); }
      }
      for (const b of banners || []) sign(pt, b[0], b[1], b[2], b[3], b[4], b[5], b[6]);
      return;
    }
    if (kind === 'wood') {   // painted boards on posts
      for (let x = -30; x < W + 30; x += 8) { const c = (x / 8) & 1 ? '#a87a4a' : '#9a6e42'; R(x, T1 - 6, 8, 6, c); R(x, B0 + 4, 8, 6, c); }
      R(-30, T1 - 6, W + 60, 1, '#c8986a'); R(-30, T1, W + 60, 1, 'rgba(0,0,0,0.35)');
      for (const xx of [S0, S1]) { R(xx, -30, 2, L + 64, '#9a6e42'); for (let y = -30; y < L + 34; y += 16) R(xx, y, 2, 2, '#5a3e22'); }
      for (let x = -30; x <= W + 30; x += 32) { R(x, T1 - 9, 2, 9, '#6e4a2a'); R(x, B0 + 2, 2, 9, '#6e4a2a'); }
      for (const b of banners || []) sign(pt, b[0], b[1], b[2], b[3], b[4], b[5], b[6]);
      return;
    }
    if (kind === 'wire' || kind === 'rope') {   // barbed wire on rough posts, or a rope on stakes
      const wire = kind === 'wire' ? '#5a5650' : '#d8c8a0', post = kind === 'wire' ? '#7a5a3a' : '#a08458';
      for (const yy of kind === 'wire' ? [T1 - 9, T1 - 6, T1 - 3] : [T1 - 4]) for (let x = -30; x < W + 30; x++) { P(x, yy + ((x >> 3) & 1 && kind === 'rope' ? 1 : 0), wire); if (kind === 'wire' && x % 7 === 0) { P(x, yy - 1, wire); P(x, yy + 1, wire); } }
      for (const yy of kind === 'wire' ? [B0 + 3, B0 + 6] : [B0 + 6]) R(-30, yy, W + 60, 1, wire);
      for (let x = -30; x <= W + 30; x += 30 + (hash3(x, 1, 5) & 7)) { R(x, T1 - 11, 2, 11, post); R(x, B0 + 1, 2, 9, post); }
      for (const xx of [S0, S1]) { for (let y = -30; y < L + 34; y++) P(xx + 1, y, wire); for (let y = -30; y < L + 34; y += 30) R(xx, y, 3, 3, post); }
    }
  });
}

// the lines, chalked on: faded, gappy and a little wobbly on a poor pitch (q: 1 crisp .. 0 nearly gone)
function lines(pt, q, seed) {
  const { g } = pt, S = tk;
  const plot = (x, y) => {
    const r = pr(x * 3.1, y * 2.7, seed), gone = vnoise(x, y, 18, seed) < (1 - q) * 0.75;
    if (gone || r > 0.55 + q * 0.45) return;
    const a = (0.35 + 0.6 * q) * (0.75 + 0.25 * pr(x, y, seed + 1));
    g.fillStyle = `rgba(240,246,236,${a.toFixed(2)})`; g.fillRect(Math.round(x + PM), Math.round(y + PM), 1, 1);
  };
  const wob = (t) => (q < 0.8 ? Math.round((vnoise(t, 0, 40, seed + 2) - 0.5) * (1 - q) * 3) : 0);
  const hline = (x0, x1, y) => { for (let x = x0; x <= x1; x++) plot(x, y + wob(x)); };
  const vline = (x, y0, y1) => { for (let y = y0; y <= y1; y++) plot(x + wob(y + 500), y); };
  const arc = (cx, cy, rad, keep) => { const n = Math.ceil(rad * 7); for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, x = cx + Math.cos(a) * rad, y = cy + Math.sin(a) * rad; if (!keep || keep(x, y)) plot(x, y); } };
  hline(0, W - 1, 0); hline(0, W - 1, L - 1); vline(0, 0, L - 1); vline(W - 1, 0, L - 1); hline(0, W - 1, Math.round(L / 2 - 0.5));
  arc(W / 2, L / 2, S.CIRCLE_R); plot(W / 2, L / 2); plot(W / 2 - 1, L / 2);
  for (const top of [true, false]) {
    for (const [bw, bd] of [[S.BOX_W, S.BOX_D], [S.SIX_W, S.SIX_D]]) {
      const x0 = Math.round(W / 2 - bw / 2), x1 = Math.round(W / 2 + bw / 2) - 1, yy = top ? bd : L - bd - 1;
      vline(x0, top ? 0 : L - bd, top ? bd : L - 1); vline(x1, top ? 0 : L - bd, top ? bd : L - 1); hline(x0, x1, yy);
    }
    const sy = top ? S.SPOT_D : L - S.SPOT_D; plot(W / 2, sy); plot(W / 2 - 1, sy);
    arc(W / 2, sy, S.CIRCLE_R, (x, y) => (top ? y > S.BOX_D + 0.5 : y < L - S.BOX_D - 1.5));
  }
}

// ---------- each venue's ground: a colour for every world unit ----------
// x, y in world units; base: the weather's grass; wet: the sim's wetness; v: the venue (the slope's side)
const inPitch = (x, y, m) => x > -m && x < W + m && y > -m && y < L + m;
// Where the game gets played, from 0 (the corners and the flanks: nobody goes there) to 1: the six-yard boxes
// worst of all (keepers, scrambles, every corner and goal kick), the box round the penalty spot, the centre
// circle, and a channel down the middle from end to end. Each ground wears through where this is high first.
const playHeat = (x0, y0) => {
  if (!inPitch(x0, y0, 4)) return 0;
  // (warped by a slow noise, so the worn areas come out ragged, never circles or a ruled strip)
  const x = x0 + (vnoise(x0, y0, 46, 32) - 0.5) * 56, y = y0 + (vnoise(x0, y0, 46, 33) - 0.5) * 56;
  const dx = x - W / 2, d = Math.max(0, Math.min(y, L - y));   // across from the middle; out from the nearer goal line
  const six = Math.exp(-((dx / (tk.SIX_W * 0.55)) ** 2) - ((d / (tk.SIX_D * 1.3)) ** 2));
  const box = Math.exp(-((dx / (tk.BOX_W * 0.34)) ** 2) - (((d - tk.SPOT_D * 0.75) / (tk.BOX_D * 0.65)) ** 2));
  const mid = Math.exp(-((Math.hypot(dx, y - L / 2) / (tk.CIRCLE_R * 1.5)) ** 2));
  // the channel between the boxes wanders a little, and pinches in halfway between the box and the circle
  const sw = W * (0.15 + 0.06 * Math.cos(4 * Math.PI * y / L)), sx = dx + (vnoise(0, y, 160, 31) - 0.5) * 70;
  const spine = Math.exp(-((sx / sw) ** 2));
  return 1 - (1 - six) * (1 - box * 0.8) * (1 - mid * 0.85) * (1 - spine * 0.42);
};
const GROUND = {
  plaza(x, y, base, wet) {
    // bare earth worn in everywhere they play; grass hangs on out on the flanks and in the corners
    let gs = (fbm(x, y, 22, 11) - 0.5) * 0.9 + 0.2 - playHeat(x, y) * 1.25 + ragged(x, y, 21);
    if (!inPitch(x, y, 2)) gs += 0.1;
    if (gs > 0.04) return grass(x, y, base, { tone: C('#8a8a3a'), toneK: 0.3, k: 0.92 });
    if (gs > -0.03) return grass(x, y, base, { k: 0.8, tone: C('#8a7a40'), toneK: 0.5 });   // threadbare
    return dirt(x, y, wet);
  },
  barrio(x, y, base, wet) {
    // long, patchy grass, longest along the edges; the goalmouths and a few patches worn to the earth
    let bare = playHeat(x, y) * 1.05 + (0.42 - fbm(x, y, 30, 12)) * 1.6 - 0.42 + ragged(x, y, 22);
    if (!inPitch(x, y, 0)) bare -= 0.4;
    if (bare > 0.05) return dirt(x, y, wet);
    if (bare > -0.03) return grass(x, y, base, { k: 0.8, tone: C('#7a6a3a'), toneK: 0.45 });
    const edge = !inPitch(x, y, -14), weeds = vnoise(x, y, 5, 28) + (edge ? 0.12 : 0);
    if (weeds > 0.74) return grass(x, y, base, { long: true, k: 0.74 + (pr(x, y, 29) < 0.2 ? 0.25 : 0), tone: C('#2e5a26'), toneK: 0.5, s: 6 });   // a clump of weeds
    return grass(x, y, base, { long: true, k: edge ? 0.86 : 0.93, tone: C('#4a6a2a'), toneK: edge ? 0.35 : 0.2, s: 9 });
  },
  playa(x, y, base, wet) {
    // thin, sunburnt grass over sand, giving out in the goalmouths and the middle; sand all round
    if (!inPitch(x, y, 6)) return sand(x, y, wet);
    const gs = (fbm(x, y, 26, 13) - 0.5) * 1.1 + 0.28 - playHeat(x, y) * 0.95 + ragged(x, y, 23);
    if (gs > 0.03) return grass(x, y, base, { tone: C('#a8a050'), toneK: 0.4, k: 1 });
    if (gs > -0.03) return grass(x, y, base, { tone: C('#c0ac68'), toneK: 0.6, k: 1.05 });
    return sand(x, y, wet);
  },
  cafetal(x, y, base, wet, v) {
    // lush, lumpy grass on a hillside: lighter up the slope, darker down it, and every lump catches the light
    // (the light catches the uphill side of every lump: a lump's slope, from two samples of the noise)
    const up = (v.slope < 0 ? x / W : 1 - x / W) - 0.5, n0 = vnoise(x, y, 16, 14), lit = (vnoise(x - 3, y - 3, 16, 14) - n0) * 4;
    const bare = playHeat(x, y) * 0.9 - 0.6 + (fbm(x, y, 20, 15) - 0.5) * 0.8 + ragged(x, y, 24);
    if (inPitch(x, y, 3) && bare > 0) return mixc(RED_SOIL[0], RED_SOIL[1], fbm(x, y, 6, 16));
    return grass(x, y, base, { k: 1 + up * 0.22 + lit * 0.22 + (n0 - 0.5) * 0.06, tone: C('#2a6a3a'), toneK: 0.15, s: 24 });
  },
  liceo(x, y, base, wet) {
    // dry, yellowing grass with big bare patches where every break time is played
    let bare = playHeat(x, y) * 1.15 + (0.42 - fbm(x, y, 34, 17)) * 1.8 - 0.32 + ragged(x, y, 25);
    if (!inPitch(x, y, 0)) bare -= 0.15;
    if (bare > 0.04) return dirt(x, y, wet);
    if (bare > -0.03) return grass(x, y, base, { tone: C('#b8a058'), toneK: 0.65 });
    return grass(x, y, base, { tone: C('#b0a450'), toneK: wet > 0.3 ? 0.25 : 0.45, k: 1.02 });
  },
  potrero(x, y, base, wet) {
    // a pasture: tussocks and clover, trodden bare by the gate, cow pats here and there
    const tus = vnoise(x, y, 4.5, 18), clover = vnoise(x, y, 11, 19);
    let c = grass(x, y, base, { k: 0.9 + (tus > 0.66 ? 0.1 : tus < 0.28 ? -0.05 : 0), tone: clover > 0.7 ? C('#3a7a3a') : C('#6a7a30'), toneK: 0.18, s: 16 });
    if (tus > 0.74 && pr(x, y, 25) < 0.3) c = mul(c, 1.12);
    if (pr(x, y, 27) < 0.0012) c = C('#5a4026');   // a cow pat
    if (playHeat(x, y) * 0.75 + (0.5 - vnoise(x, y, 14, 30)) * 0.3 + ragged(x, y, 26) > 0.5) c = dirt(x, y, wet);   // trodden bare where they play
    return c;
  },
};

// ---------- what stands around each ground ----------
// Spectator spots are queued as [x, y, opts]: opts.stand (no seat: they never sit), opts.kid, opts.dress.
function layout(kind, pt, v, light, seats, r) {
  const S = (x, y, o) => seats.push(Object.assign({ x, y }, o || {}));
  const { R, P } = pt;
  const street = (x0, w, line) => pt.obj(() => {   // asphalt down one side, with its worn centre line and patches
    for (let y = -PM; y < L + PM; y++) for (let x = x0; x < x0 + w; x++) {
      const n = vnoise(x, y, 9, 61), rr = pr(x, y, 62);
      let c = n > 0.7 ? [76, 76, 80] : [66, 66, 71]; if (rr < 0.03) c = [88, 88, 92]; if (vnoise(x, y, 5, 63) > 0.86) c = [52, 50, 52];   // patched and potholed
      P(x, y, css(c));
    }
    if (line !== undefined) for (let y = -PM; y < L + PM; y += 10) R(line, y, 1, 6, 'rgba(216,178,58,0.8)');
  });
  const sidewalk = (x0, w) => pt.obj(() => { R(x0, -PM, w, AH, '#aaa69c'); for (let y = -PM; y < L + PM; y += 12) R(x0, y, w, 1, '#8e8a80'); R(x0, -PM, 1, AH, '#c8c4ba'); });
  const hstreet = (y0, h) => pt.obj(() => {
    for (let y = y0; y < y0 + h; y++) for (let x = -PM; x < W + PM; x++) { const n = vnoise(x, y, 9, 64); P(x, y, css(n > 0.7 ? [76, 76, 80] : [66, 66, 71])); }
    for (let x = -PM; x < W + PM; x += 10) R(x, y0 + (h >> 1), 6, 1, 'rgba(216,178,58,0.8)');
  });
  // cars parked nose to tail down a street (x: the kerb side of the lane), with gaps where nobody parked
  const carRow = (x, y0, y1, gap, kinds, skip) => {
    for (let y = y0; y < y1;) {
      if (r() < skip) { y += 24 + Math.floor(r() * 30); continue; }
      const k = kinds[Math.floor(r() * kinds.length)], [len, wid] = CAR_DIM[k];
      if (y + len > y1) break;
      car(pt, x + ((17 - wid) >> 1), y, true, CAR_COLS[Math.floor(r() * CAR_COLS.length)], k, r);
      y += len + gap + Math.floor(r() * gap);
    }
  };
  const coffee = (x0, y0, x1, y1) => pt.obj(() => {   // rows of coffee bushes on the red earth, following the hill
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) P(x, y, css(mixc(RED_SOIL[0], RED_SOIL[1], vnoise(x, y, 5, 65))));
    for (let y = y0 + 3; y < y1 - 2; y += 8) for (let x = x0 + 2; x < x1 - 2; x += 5) {
      const yy = y + Math.round(Math.sin((x + y) * 0.03) * 2), rr = 2 + (hash3(x, y, 66) & 1);
      pt.disc(x, yy + 1, rr, '#1e3a1e'); pt.disc(x, yy, rr, '#2f5a2a'); P(x - 1, yy - 1, '#4a7a3a');
      if ((hash3(x, y, 67) & 7) === 0) P(x + 1, yy, '#c0302a');   // ripe cherries
    }
  });
  if (kind === 'plaza') {
    // the plaza in front of the church: a kerb, the street round it with cars parked, houses beyond
    fence(pt, 'curb', null, r);
    sidewalk(-33, 8); street(-62, 29, -48); sidewalk(W + 25, 8); street(W + 33, 29, W + 47);
    carRow(-50, -70, L + 60, 10, ['car', 'car', 'pickup', 'moto'], 0.35); carRow(W + 34, -60, L + 70, 10, ['car', 'pickup', 'car', 'moto'], 0.35);
    for (let y = -120; y < L + 100; y += 82 + Math.floor(r() * 20)) { house(pt, -124, y, 60, 48, WALLS[Math.floor(r() * WALLS.length)], 'zinc', 20, r); house(pt, W + 64, y + 14, 60, 48, WALLS[Math.floor(r() * WALLS.length)], r() < 0.3 ? 'redzinc' : 'zinc', 20, r); }
    // the church at the top end: its steps, the white front with a bell tower, the tiled roof
    pt.obj(() => { R(W / 2 - 80, -48, 160, 14, '#c8c4b8'); for (let x = W / 2 - 80; x < W / 2 + 80; x += 10) R(x, -48, 1, 14, '#b4b0a4'); R(W / 2 - 40, -48, 80, 3, '#d8d4c8'); R(W / 2 - 40, -45, 80, 2, '#a8a498'); });
    house(pt, W / 2 - 64, -100, 128, 26, '#f2ead4', 'tile', 26, r);
    pt.obj(() => {
      const cx = W / 2, top = -116;
      R(cx - 13, top - 1, 26, 70, OUT); R(cx - 12, top, 24, 68, '#f6f0e0'); R(cx - 12, top, 24, 8, '#b04e2c'); R(cx - 12, top + 8, 24, 1, OUT);
      R(cx - 1, top + 11, 2, 9, '#d8b83a'); R(cx - 4, top + 13, 8, 2, '#d8b83a');   // the cross
      R(cx - 6, top + 24, 12, 10, '#3a2c24'); R(cx - 5, top + 26, 10, 8, '#6a5030');   // the bell's arch
      P(cx, top + 30, '#d8b83a'); P(cx - 1, top + 30, '#d8b83a');
      R(cx - 7, top + 50, 14, 18, '#5a3a24'); R(cx - 7, top + 50, 14, 2, OUT); R(cx, top + 52, 1, 16, '#3a2414');   // the door
      for (const dx of [-44, -28, 22, 38]) { R(cx + dx, -68, 6, 9, '#3a5a8a'); R(cx + dx + 2, -68, 2, 9, '#d8b83a'); R(cx + dx, -68, 6, 1, OUT); }   // stained glass
    });
    for (const [tx, ty] of [[-44, -40], [W + 44, -30], [-44, L + 50], [W + 44, L + 60]]) tree(pt, tx, ty, 18, 'almendro', r);
    // benches on the church steps (the old men sit there) and kids along the kerb
    pt.obj(() => { for (const bx of [W / 2 - 110, W / 2 + 82]) { R(bx, -42, 28, 3, '#6a4a2a'); R(bx, -40, 28, 1, OUT); } });
    for (const bx of [W / 2 - 106, W / 2 + 86]) for (let k = 0; k < 3; k++) if (r() < 0.8) S(bx + k * 9, -39, { bench: true });
    for (let k = 0; k < 9; k++) { const left = r() < 0.5; S(left ? -29 - r() * 3 : W + 28 + r() * 3, 40 + r() * (L - 80), { stand: true, kid: r() < 0.8 }); }
    for (let k = 0; k < 4; k++) S(W / 2 + (r() < 0.5 ? -1 : 1) * (90 + r() * 120), -34 - r() * 3, { stand: true, kid: r() < 0.5 });
    for (let k = 0; k < 3; k++) S(W / 2 + (r() - 0.5) * 260, L + 44 + r() * 6, { stand: true, away: true, kid: r() < 0.4 });
    return { critters: [['dog', -12, L * 0.3], ['hen', W / 2 - 90, -38], ['hen', W / 2 - 84, -34], ['hen', W + 14, L * 0.7]] };
  }
  if (kind === 'barrio') {
    // chain-link all round with the local sponsors' banners, a little concrete stand for the families on the
    // left, the street with everybody's car on the right, houses at both ends
    fence(pt, 'mesh', [[40, -36, 92, 9, 'TALLER MORA', '#1c3a8a', '#ffffff'], [W / 2 - 60, -36, 120, 9, 'SODA DONA ROSA', '#f2e6c8', '#c8322a'],
      [W - 140, -36, 108, 9, 'FERRETERIA PROGRESO', '#d8b83a', '#1c1c22']], r);
    pt.obj(() => { for (let y = -PM; y < L + PM; y++) for (let x = -PM; x < -26; x++) if (pr(x, y, 81) < 0.04) P(x, y, 'rgba(30,60,20,0.35)'); });
    steps(pt, -31, L / 2 - 110, 220, 4, -1, '#b4b0a6');
    for (let row = 0; row < 4; row++) for (let k = 0; k < 13; k++) if (r() < 0.55) S(-34 - row * 7, L / 2 - 104 + k * 16 + r() * 6, { row });
    sidewalk(W + 26, 8); street(W + 34, 30, W + 49); carRow(W + 35, -70, L + 70, 6, ['car', 'car', 'pickup', 'moto', 'car'], 0.2);
    for (let y = -120; y < L + 100; y += 82 + Math.floor(r() * 20)) house(pt, W + 66, y, 60, 48, WALLS[Math.floor(r() * WALLS.length)], r() < 0.25 ? 'redzinc' : 'zinc', 20, r);
    for (let x = -120; x < W + 100; x += 88 + Math.floor(r() * 16)) house(pt, x, -116, 80, 36, WALLS[Math.floor(r() * WALLS.length)], r() < 0.3 ? 'redzinc' : 'zinc', 20, r);
    hstreet(L + 50, 22);
    for (let x = -120; x < W + 100; x += 88 + Math.floor(r() * 16)) house(pt, x, L + 78, 80, 40, WALLS[Math.floor(r() * WALLS.length)], 'zinc', 20, r);
    tree(pt, -60, 120, 16, 'almendro', r); tree(pt, -64, L - 90, 14, 'mango', r);
    for (let k = 0; k < 6; k++) S(W + 28 + r() * 4, 60 + r() * (L - 120), { stand: true, kid: r() < 0.3 });
    for (let k = 0; k < 5; k++) S(W / 2 + (r() - 0.5) * 300, -42 - r() * 3, { stand: true, kid: r() < 0.6 });
    return { critters: [['dog', W + 12, L * 0.6]] };
  }
  if (kind === 'playa') {
    // a beach town: the sea beyond the top end, palms down the left with the crowd on the sand, a thatched
    // soda and cars parked on the sand on the right
    fence(pt, 'rope', null, r);
    pt.obj(() => {
      for (let y = -PM; y < -46; y++) for (let x = -PM; x < W + PM; x++) {   // (the water's edge and the waves move: seaFrames)
        const shore = shoreY(x);
        if (y > shore - 4) continue;
        P(x, y, css(mixc([46, 132, 178], [26, 96, 150], clamp((shore - y) / 40, 0, 1))));
      }
      for (let y = -48; y < -40; y++) for (let x = -PM; x < W + PM; x++) if (pr(x, y, 82) < 0.5) P(x, y, 'rgba(120,96,60,0.25)');   // wet sand
    });
    for (const [bx, bc] of [[60, '#2a6ab0'], [W - 120, '#e8e4dc'], [W / 2 + 70, '#c8322a']]) pt.obj(() => {   // pangas pulled up on the sand
      R(bx - 1, -42, 30, 9, OUT); R(bx, -41, 28, 7, bc); R(bx + 3, -39, 22, 3, '#8a6a44'); R(bx + 26, -40, 2, 5, '#f2f2ea');
    });
    for (let y = 10; y < L + 80; y += 70) { palm(pt, -48 + (hash3(y, 2, 3) & 7), y + (hash3(y, 4, 5) & 15), 16); }
    for (let y = 0; y < L; y += 120) palm(pt, W + 76, y + 30, 15);
    house(pt, W + 32, L / 2 - 52, 74, 44, '#e8d8a8', 'thatch', 18, r);
    sign(pt, W + 38, L / 2 - 6, 30, 9, 'SODA', '#3a8a3a', '#ffffff');
    for (let y = 40; y < L - 60; y += 80) if (r() < 0.7 && (y < L / 2 - 100 || y > L / 2 + 40)) car(pt, W + 36 + Math.floor(r() * 6), y + Math.floor(r() * 16), true, CAR_COLS[Math.floor(r() * CAR_COLS.length)], r() < 0.4 ? 'pickup' : 'car', r);
    for (let k = 0; k < 6; k++) tree(pt, -10 + k * 125 + r() * 30, L + 64 + r() * 14, 9, 'uva', r);
    pt.obj(() => { for (let k = 0; k < 7; k++) { const x = -36 - Math.floor(r() * 16), y = 40 + Math.floor(r() * (L - 80)); R(x - 1, y - 1, 6, 5, OUT); R(x, y, 4, 3, r() < 0.5 ? '#2a5ad8' : '#e8e4dc'); R(x, y, 4, 1, '#f2f2ea'); } });   // coolers
    for (let k = 0; k < 16; k++) S(-33 - r() * 14, 30 + r() * (L - 60), { dress: 'beach', kid: r() < 0.25 });
    for (let k = 0; k < 5; k++) S(W + 28 + r() * 4, 100 + r() * (L - 200), { stand: true, dress: 'beach' });
    return { critters: [['dog', -14, L * 0.45], ['dog', W / 2 + 120, -34]] };
  }
  if (kind === 'cafetal') {
    // up in the coffee: wooden boards round the pitch, a grass bank on the left where people sit under the
    // shade trees, a dirt road with the pickups on the right, coffee everywhere else
    fence(pt, 'wood', [[W / 2 - 50, -35, 100, 9, 'BENEFICIO LA LOMA', '#3a2a1a', '#f2d23a']], r);
    coffee(-PM, -PM, -62, L + PM); coffee(W + 52, -PM, W + PM, L + PM); coffee(-62, -PM, W + 52, -58); coffee(-62, L + 62, W + 52, L + PM);
    pt.obj(() => { for (let y = -PM; y < L + PM; y++) for (let x = W + 30; x < W + 52; x++) P(x, y, css(mul(mixc(RED_SOIL[0], C('#a8724a'), vnoise(x, y, 6, 68)), pr(x, y, 69) < 0.03 ? 0.85 : 1))); });
    for (let y = 20; y < L; y += 90 + Math.floor(r() * 40)) car(pt, W + 33, y, true, CAR_COLS[Math.floor(r() * CAR_COLS.length)], r() < 0.7 ? 'pickup' : 'car', r);
    for (let y = -20; y < L + 40; y += 110) tree(pt, -56, y + Math.floor(r() * 30), 15, 'poro', r);
    for (let x = 30; x < W; x += 140) tree(pt, x + Math.floor(r() * 40), -66, 14, 'poro', r);
    house(pt, W - 130, -118, 84, 36, '#f4f0e4', 'redzinc', 20, r);
    for (let k = 0; k < 14; k++) S(-33 - r() * 20, 40 + r() * (L - 80), { kid: r() < 0.25, dress: 'campo' });
    for (let k = 0; k < 4; k++) S(W + 30 + r() * 3, 80 + r() * (L - 160), { stand: true, dress: 'campo' });
    return { critters: [['hen', -40, -40], ['hen', -36, -46], ['dog', W + 40, L * 0.3]] };
  }
  if (kind === 'liceo') {
    // the school field: a painted wall all round, the concrete bleachers full of kids in uniform on the left,
    // classrooms on the right, the basketball court and the flag at the top end
    fence(pt, 'wall', [[W / 2 - 46, -35, 92, 9, 'LICEO RURAL', '#2a5ad8', '#ffffff']], r);
    steps(pt, -32, 40, L - 80, 4, -1, '#bcb8ae');
    for (let row = 0; row < 4; row++) for (let k = 0; k < 40; k++) if (r() < 0.42) S(-35 - row * 7, 46 + k * ((L - 92) / 40) + r() * 4, { row, dress: r() < 0.88 ? 'school' : null });
    pt.obj(() => { R(W + 30, -PM, 22, AH, '#b8b4aa'); for (let y = -PM; y < L + PM; y += 16) R(W + 30, y, 22, 1, '#a4a096'); });   // the corridor
    for (let y = -70; y < L + 60; y += 140) house(pt, W + 52, y, 60, 90, ['#f2e6c8', '#c8e0b8'][(y / 140 & 1)], 'zinc', 22, r);
    pt.obj(() => {   // the basketball court
      R(40, -104, W - 80, 56, '#9a9890'); R(42, -102, W - 84, 52, '#a8a69e');
      for (const [x, y, w, h] of [[42, -102, W - 84, 1], [42, -51, W - 84, 1], [42, -102, 1, 52], [W - 43, -102, 1, 52], [W / 2, -102, 1, 52]]) R(x, y, w, h, '#f2f2ea');
      R(46, -80, 6, 8, '#c8322a'); R(W - 52, -80, 6, 8, '#c8322a');
    });
    pt.obj(() => {   // the flagpole and the flag: blue, white, red, white, blue
      R(-50, -96, 2, 50, '#d8d8d0'); R(-49, -96, 1, 50, '#9a9a92');
      const st = ['#1c3a9a', '#f2f2ea', '#d8231c', '#d8231c', '#f2f2ea', '#1c3a9a'];
      R(-49, -97, 19, 13, OUT); st.forEach((c, i) => R(-48, -96 + i * 2, 17, 2, c));
    });
    hstreet(L + 45, 28); car(pt, W / 2 - 42, L + 48, false, '#e8c838', 'bus', r);
    for (let k = 0; k < 4; k++) S(W + 33 + r() * 6, 80 + r() * (L - 160), { stand: true, dress: r() < 0.6 ? 'school' : null });
    return { critters: [] };
  }
  if (kind === 'potrero') {
    // a cow pasture on a farm: barbed wire, the cows grazing on the left under a guanacaste, the road and the
    // pickups on the right with people stood in the back, the farmhouse at the top end
    fence(pt, 'wire', null, r);
    tree(pt, -96, L * 0.38, 30, 'guanacaste', r); tree(pt, -84, L * 0.88, 20, 'guanacaste', r); tree(pt, W + 96, -40, 24, 'guanacaste', r);
    pt.obj(() => { for (let y = -PM; y < L + PM; y++) for (let x = W + 30; x < W + 56; x++) P(x, y, css(dirt(x, y, 0))); });
    const beds = [];
    for (let y = 30; y < L; y += 110 + Math.floor(r() * 50)) { car(pt, W + 34, y, true, CAR_COLS[Math.floor(r() * CAR_COLS.length)], 'pickup', null); beds.push(y); }
    house(pt, 30, -116, 100, 40, '#f4f0e4', 'redzinc', 22, r);
    pt.obj(() => { for (let x = 150; x < 280; x += 2) { R(x, -70, 2, 1, '#7a5a3a'); R(x, -64, 2, 1, '#7a5a3a'); } for (let x = 150; x <= 280; x += 26) R(x, -72, 2, 10, '#5a3e22'); });   // the corral
    for (const y of beds) for (let k = 0; k < 2; k++) if (r() < 0.75) S(W + 39 + k * 7, y + 33 + k * 5, { stand: true, dress: 'campo' });
    for (let k = 0; k < 4; k++) S(W + 28 + r() * 2, 60 + r() * (L - 120), { stand: true, dress: 'campo', kid: r() < 0.3 });
    for (let k = 0; k < 3; k++) S(W / 2 + (r() - 0.5) * 300, -41, { stand: true, dress: 'campo', kid: r() < 0.5 });
    return { critters: [['cow', -46, L * 0.3], ['cow', -58, L * 0.46], ['cow', -44, L * 0.58], ['cow', -52, L * 0.74], ['cow', -50, L * 0.14],
      ['dog', W + 14, L * 0.5], ['hen', 120, -46], ['hen', 128, -42], ['hen', 90, -48]] };
  }
  return { critters: [] };
}

// ---------- bake ----------
// The whole ground as one canvas at screen scale (render.js cuts it into tiles), plus where the spectators
// and the animals go. base: the weather's two grass greens; wet: how wet; v: the sim's venue.
function bake(kind, light, wet, v) {
  const art = document.createElement('canvas'); art.width = AW; art.height = AH;
  const g = ctx2d(art), id = g.createImageData(AW, AH), d = id.data;
  const base = mixc(C(light.grass[0]), C(light.grass[1]), 0.5), fn = GROUND[kind];
  for (let ay = 0; ay < AH; ay++) for (let ax = 0; ax < AW; ax++) {
    const c = fn(ax - PM, ay - PM, base, wet, v), i = (ay * AW + ax) * 4;
    d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255;
  }
  g.putImageData(id, 0, 0);
  const pt = painter(g, light), seats = [], r = rng(hashStrSeed(kind));
  lines(pt, { plaza: 0.45, barrio: 0.55, playa: 0.5, cafetal: 0.75, liceo: 0.8, potrero: 0.35 }[kind], 91);
  const extra = layout(kind, pt, v, light, seats, r);
  pt.run();
  const c = document.createElement('canvas'); c.width = AW * 2; c.height = AH * 2;
  const cg = ctx2d(c); cg.imageSmoothingEnabled = false; cg.drawImage(art, 0, 0, AW * 2, AH * 2);
  seats.sort((a, b) => a.y - b.y);
  seats.forEach((s, i) => { s.h = hash3(i, 7, hashStrSeed(kind)) >>> 0; });
  return { canvas: c, seats, critters: extra.critters || [] };
}
// The sea at the beach, animated over the baked ground: rows of wave crests rolling in, breaking white as
// they near the shore, and the swash running up the sand in a foam line and drawing back, a little later
// along the beach. A seamless loop of SEA_N frames on the art grid, blown up 2x like the ground.
const shoreY = x => -50 + Math.sin(x * 0.05) * 2 + Math.sin(x * 0.013) * 3;
const SEA_Y1 = -38, SEA_N = 12, SEA_T = 2.6, CREST = 12;
function seaFrames() {
  const w = AW, h = SEA_Y1 + PM, frames = [];
  const u32 = c => ((255 << 24) | (c[2] << 16) | (c[1] << 8) | c[0]) >>> 0;
  const FOAM = u32([240, 248, 250]), FOAM2 = u32([186, 226, 238]), CRESTC = u32([118, 186, 220]), CAP = u32([226, 242, 246]), GLINT = u32([160, 214, 236]);
  const deep = [];
  for (let d = 0; d < 64; d++) deep.push(u32(mixc([46, 132, 178], [26, 96, 150], clamp(d / 40, 0, 1))));
  for (let f = 0; f < SEA_N; f++) {
    const ph = f / SEA_N, art = document.createElement('canvas'); art.width = w; art.height = h;
    const g = ctx2d(art), id = g.createImageData(w, h), px = new Uint32Array(id.data.buffer);
    for (let ax = 0; ax < w; ax++) {
      const x = ax - PM, sh = shoreY(x);
      const edge = sh - 4 + 3.2 + 3.2 * Math.sin(2 * Math.PI * ph - x * 0.019);   // how far up the sand the water is now
      for (let ay = 0; ay < h; ay++) {
        const y = ay - PM, depth = edge - y;
        if (depth < 0) break;
        let c;
        if (depth < 1.5) c = FOAM;
        else if (depth < 3) c = (ax + ay) & 1 ? FOAM2 : FOAM;   // the foam's ragged back edge
        else {
          const dist = sh - 4 - y;   // out from the always-wet line
          c = deep[clamp(Math.round(sh - y), 0, 63)];
          if (dist > 2) {
            const m = (dist + CREST * ph) % CREST, on = Math.sin(x * 0.07 + dist * 0.16) > (dist < 16 ? -0.6 : -0.1);
            if (on && m < 1) c = dist < 16 ? CAP : CRESTC;   // a crest (white where it's breaking)
            else if (on && m < 2 && dist < 16) c = CRESTC;
          }
          if (c === deep[clamp(Math.round(sh - y), 0, 63)] && (hash3(ax, ay, f >> 1) & 511) === 0) c = GLINT;   // the odd glint
        }
        px[ay * w + ax] = c;
      }
    }
    g.putImageData(id, 0, 0);
    const big = document.createElement('canvas'); big.width = w * 2; big.height = h * 2;
    const bg = ctx2d(big); bg.imageSmoothingEnabled = false; bg.drawImage(art, 0, 0, w * 2, h * 2);
    frames.push(big);
  }
  return { frames, x0: -PM, y0: -PM, y1: SEA_Y1, period: SEA_T };
}
function hashStrSeed(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

// ---------- animals ----------
// Drawn on the sprites' art grid like everyone else, from little grids with an automatic outline. The dog
// trots about the run-off, sits and scratches, and goes after a ball that's gone out; the cows graze; the
// hens peck about. Facing right; mirrored for left.
const CRIT_PAL = { o: OUT, e: '#141014', n: '#141014', w: '#f2f2ea', r: '#d8231c', y: '#f0b020', l: '#e8a0a0' };
function gridSprite(rows, pal) {
  const h = rows.length, w = rows[0].length, c = document.createElement('canvas'); c.width = w + 2; c.height = h + 2;
  const g = ctx2d(c), cell = (x, y) => (rows[y] && rows[y][x] && rows[y][x] !== '.' ? rows[y][x] : null);
  g.fillStyle = OUT;
  for (let y = -1; y <= h; y++) for (let x = -1; x <= w; x++) if (!cell(x, y) && (cell(x - 1, y) || cell(x + 1, y) || cell(x, y - 1) || cell(x, y + 1))) g.fillRect(x + 1, y + 1, 1, 1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = cell(x, y); if (k) { g.fillStyle = pal[k] || CRIT_PAL[k]; g.fillRect(x + 1, y + 1, 1, 1); } }
  const m = document.createElement('canvas'); m.width = c.width; m.height = c.height;
  const mg = ctx2d(m); mg.translate(m.width, 0); mg.scale(-1, 1); mg.drawImage(c, 0, 0);
  return [c, m];
}
const DOG = {
  trot0: ['.........b...', '........bbb..', 't......bbebn', '.tbbbbbbbbb..', '..bbbbbbbbb..', '..bdddddddb..', '..b..d.d..b..', '.b...d..d..b.'],
  trot1: ['.........b...', '........bbb..', '.......bbebn', 'ttbbbbbbbbb..', '..bbbbbbbbb..', '..bdddddddb..', '...b.d.d.b...', '...b.d.d.b...'],
  sit: ['.......b..', '......bbb.', '......bbebn', '...bbbbbb..', '..bbbbbbb..', '.bbbbddbb..', 'tbbbbd.bb..', '.ddd...b...'],
  lie: ['.............', '.............', '.............', '.........b...', '........bbbn.', 'tbbbbbbbbbeb.', '.bbbbbbbbbb..', '..dddddddd...'],
  sniff: ['.............', 't............', '.tbbbbbbbb...', '..bbbbbbbbbb.', '..bdddddbbben', '..b..d.d..b..', '..b..d.d..b..', '.............'],
};
// a Brahman cow (the hump, the long drooping ears), drawn from shapes: head down grazing, or up
function cowRows(down) {
  const w = 27, h = 17, g = Array.from({ length: h }, () => Array(w).fill('.'));
  const put = (x, y, c) => { if (x >= 0 && y >= 0 && x < w && y < h) g[y][x] = c; };
  for (let y = 3; y <= 11; y++) for (let x = 3; x <= 19; x++) { const u = (x - 11) / 8.6, v = (y - 7) / 4.4; if (u * u + v * v <= 1) put(x, y, y >= 10 ? 'd' : 'w'); }
  for (let y = 1; y <= 4; y++) for (let x = 14; x <= 17; x++) if (y > 1 || (x > 14 && x < 17)) put(x, y, 'h');   // the hump
  for (const lx of [6, 8, 15, 17]) for (let y = 11; y <= 15; y++) put(lx, y, lx === 8 || lx === 17 ? 'd' : 'w');
  for (const lx of [6, 8, 15, 17]) put(lx, 16, 'n');   // hooves
  for (let y = 5; y <= 11; y++) put(2, y, 'd'); put(2, 12, 'n'); put(1, 12, 'n');   // the tail and its tuft
  const hy = down ? 9 : 3;   // the neck and head, reaching down to the grass or held up
  for (let k = 0; k <= 3; k++) for (let y = 5 + Math.round(k * (hy - 3) / 3); y <= 8 + Math.round(k * (hy - 3) / 3); y++) put(19 + k, y, 'w');
  for (let y = hy; y <= hy + 5; y++) for (let x = 22; x <= 25; x++) put(x, y, 'w');
  put(26, hy + 4, 'n'); put(26, hy + 5, 'n'); put(25, hy + 5, 'n'); put(24, hy + 1, 'e');   // muzzle, eye
  for (let y = hy + 1; y <= hy + 4; y++) put(21, y, 'h');   // the drooping ear
  return g.map(r => r.join(''));
}
const COW = { graze: cowRows(true), up: cowRows(false) };
const HEN = { a: ['..rr.', '.wwew', 'wwwwy', 'wwww.', '.ww..', '.y.y.'], peck: ['.....', '.....', 'ww.rr', 'wwwwe', '.wwwy', '.y.y.'] };
const critCache = new Map();
function critFrames(kind, look) {
  const key = kind + look; let f = critCache.get(key); if (f) return f;
  const pal = kind === 'dog' ? [{ b: '#c89a5a', d: '#a07440', t: '#c89a5a' }, { b: '#2a2622', d: '#1a1614', t: '#2a2622', e: '#e8c838' }, { b: '#e8e2d4', d: '#b8b0a0', t: '#e8e2d4' }, { b: '#7a4a2a', d: '#5a341c', t: '#7a4a2a' }][look % 4]
    : kind === 'cow' ? [{ w: '#d8d4cc', d: '#a8a49c', h: '#c8c4bc', t: '#a8a49c' }, { w: '#f2f0ea', d: '#1c1c22', h: '#f2f0ea', t: '#1c1c22' }, { w: '#9a6a44', d: '#6e4a2c', h: '#9a6a44', t: '#6e4a2c' }][look % 3]
    : [{ w: '#f2f0ea' }, { w: '#a8582a' }, { w: '#2a2622' }][look % 3];
  const set = kind === 'dog' ? DOG : kind === 'cow' ? COW : HEN;
  f = {}; for (const k in set) f[k] = gridSprite(set[k], pal);
  critCache.set(key, f); return f;
}
function makeCritters(list, G) {
  return list.map(([kind, x, y], i) => ({ kind, x, y, hx: x, hy: y, tx: x, ty: y, look: hash3(i, x | 0, 5) % 4, dir: (i & 1) ? -1 : 1, t: Math.random() * 3, st: 'idle', f: 0, ph: Math.random() * 9 }));
}
// where each one may wander: the dog anywhere round the run-off, the cows in the pasture, hens near home
function roam(c) {
  if (c.kind === 'cow') return [clamp(c.hx + (Math.random() - 0.5) * 24, -62, -40), clamp(c.hy + (Math.random() - 0.5) * 80, 20, L - 20)];
  if (c.kind === 'hen') return [c.hx + (Math.random() - 0.5) * 30, c.hy + (Math.random() - 0.5) * 14];
  const side = Math.random();
  if (side < 0.35) return [-6 - Math.random() * 14, Math.random() * L];
  if (side < 0.7) return [W + 6 + Math.random() * 14, Math.random() * L];
  return [Math.random() * W, Math.random() < 0.5 ? -8 - Math.random() * 14 : L + 8 + Math.random() * 14];
}
function updateCritters(cs, G, dt, sounds) {
  const b = G.ball;
  for (const c of cs) {
    c.t -= dt; c.ph += dt;
    let sp = 0;
    if (c.kind === 'dog') {
      // play coming his way (the ball, or anyone running at him): he legs it, along the run-off away from it
      const live = G.state === 'play', db = Math.hypot(b.x - c.x, b.y - c.y);
      let near = null, dn = 34;
      for (const t of G.teams) for (const p of t.players) { const d = Math.hypot(p.x - c.x, p.y - c.y); if (d < dn) { dn = d; near = p; } }
      const threat = live && db < 110 ? b : near;
      if (threat && c.st !== 'flee') {
        const side = c.x < 0 || c.x > W;   // in the run-off down a side, he runs up or down it; at an end, across it
        if (c.x >= 0 && c.x <= W && c.y >= 0 && c.y <= L) { const l = c.x, r_ = W - c.x, t_ = c.y, bt = L - c.y, m = Math.min(l, r_, t_, bt); [c.tx, c.ty] = m === l ? [-14, c.y] : m === r_ ? [W + 14, c.y] : m === t_ ? [c.x, -14] : [c.x, L + 16]; }
        else if (side) { const go = d => clamp(c.y + d * (120 + Math.random() * 60), -16, L + 22), dir = c.y >= threat.y ? 1 : -1; c.tx = c.x; c.ty = go(dir); if (Math.abs(c.ty - c.y) < 40) c.ty = go(-dir); }   // (cornered: past it the other way)
        else { const go = d => clamp(c.x + d * (120 + Math.random() * 60), -16, W + 16), dir = c.x >= threat.x ? 1 : -1; c.ty = c.y; c.tx = go(dir); if (Math.abs(c.tx - c.x) < 40) c.tx = go(-dir); }
        c.st = 'flee'; c.t = 1.6;
      } else if (c.st === 'flee') { if (c.t <= 0) { c.st = 'sit'; c.t = 0.4; } }
      // a ball gone out near him, nobody about: after it, barking
      else if (G.state === 'out' && db < 140 && !near) { c.tx = b.x; c.ty = b.y + 2; c.st = 'run'; if (Math.random() < dt * 1.2) sounds.push('bark'); }
      else if (c.t <= 0) {
        const k = Math.random();
        if (c.st === 'run' || c.st === 'trot' || k < 0.45) { c.st = ['sit', 'lie', 'sniff', 'sit'][Math.floor(Math.random() * 4)]; c.t = 2 + Math.random() * 6; }
        else { [c.tx, c.ty] = roam(c); c.st = 'trot'; c.t = 12; }
      }
      sp = c.st === 'flee' ? 110 : c.st === 'run' ? 70 : c.st === 'trot' ? 26 : 0;
    } else if (c.kind === 'cow') {
      if (c.t <= 0) { if (c.st === 'walk' || Math.random() < 0.7) { c.st = Math.random() < 0.75 ? 'graze' : 'up'; c.t = 4 + Math.random() * 10; } else { [c.tx, c.ty] = roam(c); c.st = 'walk'; c.t = 14; } if (Math.random() < 0.08) sounds.push('moo'); }
      sp = c.st === 'walk' ? 5 : 0;
    } else {
      if (c.t <= 0) { if (Math.random() < 0.5) { c.st = 'peck'; c.t = 0.6 + Math.random() * 2; } else { [c.tx, c.ty] = roam(c); c.st = 'walk'; c.t = 4; } }
      sp = c.st === 'walk' ? 14 : 0;
    }
    if (sp) {
      const dx = c.tx - c.x, dy = c.ty - c.y, d = Math.hypot(dx, dy);
      if (d < 2) { if (c.st !== 'run' && c.st !== 'flee') c.t = 0; }
      else { const s = Math.min(sp, d * 3); c.x += dx / d * s * dt; c.y += dy / d * s * dt; if (Math.abs(dx) > 1) c.dir = dx > 0 ? 1 : -1; c.moving = true; }
    } else c.moving = false;
  }
}
function drawCritters(ctx, cs, ox, oy, RS, K, CW, CH) {
  for (const c of cs) {
    const fr = critFrames(c.kind, c.look);
    let pose;
    if (c.kind === 'dog') pose = c.moving ? (Math.floor(c.ph * (c.st === 'run' || c.st === 'flee' ? 13 : 7)) & 1 ? 'trot1' : 'trot0') : c.st === 'trot' || c.st === 'run' || c.st === 'flee' ? 'sit' : c.st;
    else if (c.kind === 'cow') pose = c.moving ? (Math.floor(c.ph * 2) & 1 ? 'up' : 'graze') : c.st === 'up' ? 'up' : 'graze';
    else pose = c.st === 'peck' && Math.floor(c.ph * 5) & 1 ? 'peck' : 'a';
    if (!fr[pose]) pose = c.kind === 'dog' ? 'sit' : Object.keys(fr)[0];
    const img = fr[pose][c.dir > 0 ? 0 : 1], w = img.width * K, h = img.height * K;
    const X = Math.round(c.x * RS) + ox - (w >> 1), Y = Math.round(c.y * RS) + oy - h + K;
    if (X > CW || Y > CH || X + w < 0 || Y + h < 0) continue;
    ctx.fillStyle = 'rgba(6,24,20,0.3)'; ctx.fillRect(X + K, Y + h - K * 2, w - K * 2, K * 2);
    ctx.drawImage(img, X, Y, w, h);
  }
}

// how the venue dresses its spectators (a look from render.js's fanLook, changed in place)
const SCHOOL = { shirt: '#8ec8ec', pants: '#1c2a5a' };   // the public schools' light blue shirt, navy trousers
function dress(look, seat, h) {
  if (seat.kid) look.kid = true;
  const u = k => (hash3(h, k, 99) % 1000) / 1000;
  if (seat.dress === 'school') { look.shirt = SCHOOL.shirt; look.stripes = null; look.pants = SCHOOL.pants; look.scarf = null; look.hat = null; }
  else if (seat.dress === 'beach') { if (u(1) < 0.45 && !seat.kid) { look.shirt = look.skin; look.stripes = null; look.scarf = null; } if (u(2) < 0.3) look.hat = '#e8d8a0'; look.pants = ['#2a8ad8', '#e8641a', '#3ac06a', '#d8231c'][Math.floor(u(3) * 4)]; }
  else if (seat.dress === 'campo') { if (u(1) < 0.45) look.hat = '#d8c890'; if (u(2) < 0.4) look.pants = '#3a4a7a'; }
}

return { DEFS, bake, seaFrames, makeCritters, updateCritters, drawCritters, dress, AW, AH };
};
