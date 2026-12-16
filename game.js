/* Linafa 27 — input, sound, menus, main loop. */
'use strict';
(function () {
const S = window.Sim;
const { W, L, GOAL_W, GOAL_H, GOAL_D, BOX_W, BOX_D, SIX_W, SIX_D, CIRCLE_R, SPOT_D, DT } = S;
const HUMAN_COLORS = { p1: '#ffe14a', p2: '#5ce1ff' };

const $ = id => document.getElementById(id);
// Two canvases: the world, a pixel bigger all round than the view and slid by the camera's leftover fraction
// of a pixel each frame (a CSS transform), and the HUD laid over it, which stays put.
const WM = window.Render.WM;
const cv = $('c'), ctx = window.Sprites.ctx2d(cv, { alpha: false });   // (opaque: every frame paints the whole canvas)
cv.width = window.Render.CW + 2 * WM; cv.height = window.Render.CH + 2 * WM;
ctx.imageSmoothingEnabled = false;
const hudCv = $('hud'), hctx = window.Sprites.ctx2d(hudCv);
hudCv.width = window.Render.CW; hudCv.height = window.Render.CH;

let scale = 1, slid = '';
function fit() {
  // scale the 640x400 canvas to the window; snap to half steps above 1x to keep pixels even
  const R = window.Render;
  let s = Math.min(innerWidth / R.CW, (innerHeight - 8) / R.CH);
  if (s >= 1) s = Math.floor(s * 2) / 2;
  scale = s; slid = '';
  $('wrap').style.width = Math.round(R.CW * s) + 'px';
  $('wrap').style.height = Math.round(R.CH * s) + 'px';
  Object.assign(cv.style, { left: -WM * s + 'px', top: -WM * s + 'px', width: (R.CW + 2 * WM) * s + 'px', height: (R.CH + 2 * WM) * s + 'px' });
  document.documentElement.style.setProperty('--px', (s * R.RS) + 'px');   // HUD sizes are in 320-wide units
}
addEventListener('resize', fit); fit();

// ---------- render ----------
const R = window.Render;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
// ` toggles a frame-rate readout: frames per second, the slowest frame in the last second, and the
// average milliseconds per frame spent in each part of the draw and in the sim
let showFps = false, fpsN = 0, fpsT = 0, fpsWorst = 0, fpsText = '', profText = '';
// Smooth motion: the sim runs in fixed 1/60 s steps at 80% speed, so a display frame doesn't line up with a
// step (at 60 Hz, 12 frames a second would get no step at all and repeat the last picture). Each frame is
// drawn part-way between the last two steps instead: positions and the clock are blended for the draw only.
const BLEND = ['x', 'y', 'z', 'anim', 'roll'];
function movers(G) { return G.teams[0].players.concat(G.teams[1].players, G.offPitch, [G.ball]); }
function snapshot(G) {
  for (const o of movers(G)) { const s = o._prev || (o._prev = {}); for (const k of BLEND) if (k in o) s[k] = o[k]; }
  G._prevClock = G.clock;
}
function drawBlended(G, a) {
  const saved = [];
  if (G._prevClock !== undefined && a < 1) {
    for (const o of movers(G)) {
      const s = o._prev; if (!s) continue;
      if (Math.abs(o.x - s.x) + Math.abs(o.y - s.y) > 40) continue;   // teleported (a restart): don't smear it
      const cur = {};
      for (const k of BLEND) if (k in o) { cur[k] = o[k]; o[k] = s[k] + (o[k] - s[k]) * a; }
      saved.push([o, cur]);
    }
    saved.push([G, { clock: G.clock }]); G.clock = G._prevClock + (G.clock - G._prevClock) * a;
  }
  try { drawWorld(G); } finally { for (const [o, cur] of saved) Object.assign(o, cur); }
}
let frameEl = 1 / 60;
function drawWorld(G) {
  R.draw(ctx, G, HUMAN_COLORS, { hud: hctx, dt: frameEl });
  // slide the world canvas to where the camera really is, between whole pixels (rounded to a screen pixel)
  const d = devicePixelRatio || 1, at = v => Math.round(v * scale * d) / d;
  const t = `translate(${at(R.subpx.x)}px,${at(R.subpx.y)}px)`;
  if (t !== slid) { cv.style.transform = t; slid = t; }
}
function render(el) {
  R.prof.on = showFps;
  frameEl = el;
  if (S.G && replay) drawReplay(el);
  else if (S.G && ((running && !paused) || demo)) drawBlended(S.G, acc / DT); else drawWorld(S.G);
  // noises from the picture (the dog, the cows): only in a match being played, and not too many at once
  while (R.sounds.length) { const k = R.sounds.pop(); if (running && !paused && !replay && Snd.ctx) { if (k === 'bark') Snd.bark(); else if (k === 'moo') Snd.moo(); } }
  if (!showFps) return;
  fpsN++; fpsT += el; fpsWorst = Math.max(fpsWorst, el);
  if (fpsT >= 1) {
    fpsText = `${Math.round(fpsN / fpsT)} FPS  WORST ${Math.round(fpsWorst * 1000)}MS`;
    profText = Object.entries(R.prof.ms).map(([k, v]) => `${k} ${(v / fpsN).toFixed(1)}`).join('  ');
    R.prof.ms = {}; fpsN = 0; fpsT = 0; fpsWorst = 0;
  }
  R.drawText(hctx, fpsText + '  ' + window.Sprites.CANVAS_MODE.toUpperCase(), 230, 14, { sc: 1, col: '#7dff7a', out: '#000000' });
  if (profText) R.drawText(hctx, profText, 230, 24, { sc: 1, col: '#7dff7a', out: '#000000' });
}

// ---------- input ----------
const keys = new Set();
const GAME_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft',
  'KeyI', 'KeyJ', 'KeyK', 'KeyL', 'KeyQ', 'KeyE'];
addEventListener('keydown', e => {
  if (!running) { menuMusic(); if (e.code === 'KeyM' && e.target.tagName !== 'SELECT' && !e.repeat) Snd.toggle(); return; }
  if (GAME_KEYS.includes(e.code)) e.preventDefault();
  keys.add(e.code);
  if (e.repeat) return;   // held down: the toggles below would flicker on and off
  if (e.code === 'Escape' || e.code === 'KeyP') togglePause();
  if (e.code === 'KeyM') Snd.toggle();
  if (e.code === 'Backquote') showFps = !showFps;
  if (e.code === 'KeyQ' && paused) quitToMenu();   // (Q is switch player in play; it only quits from the pause screen)
  if (!paused && !NO_SKIP_KEYS.includes(e.code) && skipBreak()) skipKey = e.code;
});
addEventListener('keyup', e => {
  keys.delete(e.code);
  // the key that skipped full time is let go over the menu: don't let it press the focused Start button
  if (e.code === skipKey) { skipKey = null; e.preventDefault(); }
});
let skipKey = null;
// Any key or controller button (bar the pause, sound and frame-rate toggles) skips goal replays and the half-time and full-time scenes.
// Not in the first moment after the whistle, so a pass or shot pressed just as time runs out doesn't skip it.
const NO_SKIP_KEYS = ['Escape', 'KeyP', 'KeyM', 'Backquote'];
function skipBreak() {
  const G = S.G;
  if (replay && running && !paused) { if (replay.wall < 0.3) return false; endReplay(); return true; }
  if (!running || paused || !G || G.stateT < 0.8) return false;
  if (G.state === 'halftime') G.stateT = Math.max(G.stateT, S.HALFTIME_LEN);   // the next step kicks off the second half
  else if (G.state === 'fulltime') G.stateT = Math.max(G.stateT, S.FULLTIME_LEN + 0.01);
  else return false;
  GoalSamba.stop();
  inputGate = true;   // the skipping press mustn't carry on into the kick-off
  return true;
}
// The menu music tries to start straight away. Most browsers block sound until the page has had a click or
// a key press, so then it starts on the first one (anywhere), and a hint says so until it does.
for (const ev of ['pointerdown', 'touchstart']) addEventListener(ev, () => { if (!running) menuMusic(); }, { passive: true });
function menuMusic() {
  Snd.init(); if (!Snd.ctx) return;
  if (!Snd.ctx._hint) {
    Snd.ctx._hint = true;
    const upd = () => $('sndhint').classList.toggle('off', Snd.ctx.state === 'running');
    Snd.ctx.addEventListener('statechange', upd); upd();
  }
  if (Snd.ctx.state === 'suspended') Snd.ctx.resume().catch(() => {});
  if (!running) Music.start();
}
// settings saved before the rename (as 'kickabout.*') still count
const stored = k => localStorage.getItem('linafa27.' + k) ?? localStorage.getItem('kickabout.' + k);
try { localStorage.removeItem('linafa27.crt'); localStorage.removeItem('kickabout.crt'); } catch (e) {}   // the old CRT filter's setting
addEventListener('blur', () => { keys.clear(); autoPause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) autoPause(); });
// switching tabs or windows mid-match pauses it (the sim can't run while the page is hidden anyway)
function autoPause() { if (running && !paused) togglePause(); }

// Controller first. Pad 1 plays for P1 and pad 2 for P2. The keyboard is one more controller: it plays for the
// first player without a pad (P2 once a pad is plugged in, P1 otherwise), and joins in for P1 in a one-player game.
// Standard gamepad mapping: 0 Cross/A, 1 Circle/B, 2 Square/X, 3 Triangle/Y, 4 L1/LB, 5 R1/RB, 6 L2/LT, 7 R2/RT,
// 8 Share/Back, 9 Options/Start, 12-15 d-pad. Keyboard: IJKL (or arrows) to move with the right hand, WASD laid out like the pad's buttons for the left.
const PAD_MAP = { pass: [0], shoot: [1], lob: [2], thru: [3], sw: [4], press: [5], sprint: [7, 6] };
const KEY_MAP = { pass: ['KeyS'], shoot: ['KeyD'], lob: ['KeyA'], thru: ['KeyW'], sw: ['KeyQ'], press: ['KeyE'], sprint: ['ShiftLeft', 'Space'] };
const ACTIONS = Object.keys(PAD_MAP);
const padBtn = (pad, i) => { const b = pad.buttons[i]; return !!b && (b.pressed || b.value > 0.4); };
const getPads = () => (navigator.getGamepads ? Array.from(navigator.getGamepads()).filter(p => p && p.connected !== false) : []);

function padInput(pad) {
  const o = { dx: 0, dy: 0 };
  if (!pad) return o;
  const ax = pad.axes[0] || 0, ay = pad.axes[1] || 0;
  if (Math.hypot(ax, ay) > 0.35) { o.dx = ax; o.dy = ay; }
  const dpad = [12, 13, 14, 15].some(i => padBtn(pad, i));
  if (dpad) { o.dx = padBtn(pad, 14) ? -1 : padBtn(pad, 15) ? 1 : 0; o.dy = padBtn(pad, 12) ? -1 : padBtn(pad, 13) ? 1 : 0; }
  o.digital = dpad;   // eight directions only: the sim helps such shots onto the goal (digitalAim)
  for (const a of ACTIONS) o[a] = PAD_MAP[a].some(i => padBtn(pad, i));
  return o;
}
function keyInput() {
  const k = c => (keys.has(c) ? 1 : 0);
  const o = { dx: (k('KeyL') || k('ArrowRight')) - (k('KeyJ') || k('ArrowLeft')), dy: (k('KeyK') || k('ArrowDown')) - (k('KeyI') || k('ArrowUp')), digital: true };
  for (const a of ACTIONS) o[a] = KEY_MAP[a].some(c => keys.has(c));
  return o;
}
function merge(a, b) {
  const aDir = a.dx || a.dy, o = aDir ? { dx: a.dx, dy: a.dy, digital: a.digital } : { dx: b.dx, dy: b.dy, digital: b.digital };
  for (const k of ACTIONS) o[k] = !!(a[k] || b[k]);
  return o;
}
let inputGate = false;   // set at kick-off: ignore buttons still held from the menu until they're let go
function readInputs() {
  const pads = getPads(), two = S.G && S.G.humans.length > 1;
  if (inputGate) {
    if (pads.some(p => p.buttons.some((b, i) => padBtn(p, i))) || [...keys].some(c => ACTIONS.some(a => KEY_MAP[a].includes(c)))) return {};
    inputGate = false;
  }
  const out = { p1: padInput(pads[0]), p2: padInput(pads[1]) };
  const kb = !two ? 'p1' : pads[0] ? 'p2' : 'p1';
  out[kb] = merge(out[kb], keyInput());
  return out;
}

// Start/Options pauses, Share/Back quits from the pause screen; in the menu the d-pad or stick moves between
// the options (left/right changes one) and Cross/A or Start kicks off.
const padPrev = new Map();
let navDir = null, navT = 0;
function pollPads(el) {
  const pads = getPads(), edge = i => pads.some(p => { const pr = padPrev.get(p.index) || []; return padBtn(p, i) && !pr[i]; });
  const start = edge(9), back = edge(8), cross = edge(0);
  const anyBtn = pads.some(p => p.buttons.some((b, i) => i !== 9 && edge(i)));   // any button but Start (pause)
  let dir = null;
  for (const p of pads) {
    const ax = p.axes[0] || 0, ay = p.axes[1] || 0;
    if (padBtn(p, 12) || ay < -0.6) dir = 'up'; else if (padBtn(p, 13) || ay > 0.6) dir = 'down';
    else if (padBtn(p, 14) || ax < -0.6) dir = 'left'; else if (padBtn(p, 15) || ax > 0.6) dir = 'right';
    if (dir) break;
  }
  for (const p of pads) padPrev.set(p.index, p.buttons.map((b, i) => padBtn(p, i)));
  let nav = null;   // held directions repeat after a short delay
  if (dir !== navDir) { navDir = dir; navT = 0.4; nav = dir; } else if (dir && (navT -= el) <= 0) { navT = 0.13; nav = dir; }
  if (running) {
    if (anyBtn) skipBreak();
    if (start) togglePause();
    if (paused && back) quitToMenu();
    return;
  }
  if (start) { startMatch(); return; }
  const ids = ['home', 'away', 'p2', 'diff', 'len', 'weather', 'venue', 'start'];
  let i = ids.indexOf(document.activeElement && document.activeElement.id); if (i < 0) i = ids.length - 1;
  if (cross) { if (ids[i] === 'start') startMatch(); else $(ids[i + 1]).focus(); return; }
  if (nav === 'up' || nav === 'down') $(ids[clamp(i + (nav === 'up' ? -1 : 1), 0, ids.length - 1)]).focus();
  else if (nav && ids[i] !== 'start') {
    const sel = $(ids[i]);
    sel.selectedIndex = clamp(sel.selectedIndex + (nav === 'left' ? -1 : 1), 0, sel.options.length - 1);
    sel.dispatchEvent(new Event('change'));
  }
  if (nav) menuMusic();
}
// which controller plays for whom, shown in the menu
function padInfo() {
  const n = getPads().length, two = $('p2').value === 'p2';
  const t = !two ? (n ? 'P1: controller (keyboard works too)' : 'P1: keyboard — plug in a controller to play with one')
    : n >= 2 ? 'P1: controller 1 · P2: controller 2 (or keyboard)' : n === 1 ? 'P1: controller · P2: keyboard'
    : 'Two players need at least one controller (P2 can use the keyboard)';
  const odd = getPads().some(p => p.mapping !== 'standard') ? ' · controller layout not recognised: buttons may be mixed up' : '';
  const el = $('padinfo'); if (el.textContent !== t + odd) el.textContent = t + odd;
}

// ---------- sound (all synthesised) ----------
const Snd = {
  ctx: null, out: null, crowd: null, muted: false,
  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC();
    this.out = c.createGain(); this.out.gain.value = this.muted ? 0 : 0.6; this.out.connect(c.destination);
    const len = c.sampleRate * 2, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;
    const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = 0.6;
    this.crowd = c.createGain(); this.crowd.gain.value = 0.05;
    src.connect(bp).connect(this.crowd).connect(this.out); src.start();
  },
  toggle() {
    this.muted = !this.muted; if (this.out) this.out.gain.value = this.muted ? 0 : 0.6;
    try { localStorage.setItem('linafa27.mute', this.muted ? '1' : '0'); } catch (e) {}
  },
  burst(freq, dur, vol, type, at) {
    const c = this.ctx; if (!c) return;
    const t = at || c.currentTime;
    const s = c.createBufferSource(); s.buffer = this.noise;
    const f = c.createBiquadFilter(); f.type = type || 'lowpass'; f.frequency.value = freq;
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f).connect(g).connect(this.out); s.start(t, Math.random()); s.stop(t + dur);
  },
  thump(freq, dur, vol) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(freq * 0.5, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.out); o.start(t); o.stop(t + dur);
  },
  kick(spd) {
    const v = clamp(spd / 350, 0.15, 1); this.burst(1400, 0.05, 0.35 * v); this.thump(140, 0.08, 0.5 * v);
    if (S.G && S.G.weather.wet > 0.3) this.burst(3200, 0.07, 0.08 * v, 'highpass');   // wet leather
  },
  whistle(n, long, at) {
    const c = this.ctx; if (!c) return;
    let t = at || c.currentTime;
    for (let i = 0; i < n; i++) {
      const d = long && i === n - 1 ? 0.7 : 0.22;
      const o = c.createOscillator(), lfo = c.createOscillator(), lg = c.createGain(), g = c.createGain();
      o.type = 'sine'; o.frequency.value = 2300; lfo.frequency.value = 32; lg.gain.value = 120;
      lfo.connect(lg).connect(o.frequency);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.12, t + 0.02);
      g.gain.setValueAtTime(0.12, t + d - 0.03); g.gain.linearRampToValueAtTime(0, t + d);
      o.connect(g).connect(this.out); o.start(t); lfo.start(t); o.stop(t + d); lfo.stop(t + d);
      t += d + 0.12;
    }
  },
  // the grounds' own noises: a stray dog, a cow over the fence, car horns out on the street after a goal
  bark() {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + Math.random() * 0.1, f0 = 380 + Math.random() * 220;
    for (let i = 0, n = 1 + (Math.random() < 0.6 ? 1 : 0); i <= n; i++) {
      const at = t + i * 0.19, o = c.createOscillator(), g = c.createGain(), bp = c.createBiquadFilter();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(f0, at); o.frequency.exponentialRampToValueAtTime(f0 * 0.55, at + 0.11);
      bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 1.2;
      g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.09, at + 0.015); g.gain.exponentialRampToValueAtTime(0.001, at + 0.13);
      o.connect(bp).connect(g).connect(this.out); o.start(at); o.stop(at + 0.15);
      this.burst(1200, 0.08, 0.04, 'bandpass', at);
    }
  },
  moo() {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime, o = c.createOscillator(), g = c.createGain(), lp = c.createBiquadFilter();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(150, t); o.frequency.linearRampToValueAtTime(175, t + 0.3); o.frequency.linearRampToValueAtTime(118, t + 1.3);
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(500, t); lp.frequency.linearRampToValueAtTime(900, t + 0.4); lp.frequency.linearRampToValueAtTime(300, t + 1.3);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.05, t + 0.15); g.gain.setValueAtTime(0.05, t + 0.9); g.gain.exponentialRampToValueAtTime(0.001, t + 1.4);
    o.connect(lp).connect(g).connect(this.out); o.start(t); o.stop(t + 1.45);
  },
  honk(at) {   // two cars outside, pi-pi-piii
    const c = this.ctx; if (!c) return;
    for (const [f, d0] of [[415, 0], [523, 0.5]]) [0, 0.18, 0.36].forEach((dt, i) => {
      const t = at + d0 + dt, len = i === 2 ? 0.45 : 0.12;
      for (const m of [1, 1.26]) {
        const o = c.createOscillator(), g = c.createGain(); o.type = 'square'; o.frequency.value = f * m;
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.025, t + 0.01); g.gain.setValueAtTime(0.025, t + len - 0.02); g.gain.linearRampToValueAtTime(0, t + len);
        o.connect(g).connect(this.out); o.start(t); o.stop(t + len + 0.02);
      }
    });
  },
  // The goal sting, after the old TV one: four laser "piew"s. The batucada (GoalSamba) takes over after.
  lasers(t0) {
    const c = this.ctx; if (!c) return;
    for (let i = 0; i < 4; i++) {
      const t = t0 + i * 0.2;
      for (const [type, mul, vol] of [['square', 1, 0.07], ['sawtooth', 0.5, 0.035]]) {
        const o = c.createOscillator(), g = c.createGain(); o.type = type;
        o.frequency.setValueAtTime(2100 * mul, t); o.frequency.exponentialRampToValueAtTime(240 * mul, t + 0.17);
        g.gain.setValueAtTime(vol, t); g.gain.linearRampToValueAtTime(vol * 0.6, t + 0.12); g.gain.linearRampToValueAtTime(0, t + 0.18);
        o.connect(g).connect(this.out); o.start(t); o.stop(t + 0.2);
      }
    }
  },
  swell(peak, dur) {
    if (!this.crowd) return;
    const g = this.crowd.gain, t = this.ctx.currentTime, base = this.crowdBase, k = base / 0.05;   // (a rained-off crowd is quieter)
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(peak * k, t + 0.25); g.linearRampToValueAtTime(base, t + dur);
  },
  crowdBase: 0.05,
  // a splosh: a burst of filtered noise with a falling blip under it (big 0 a patter, 2 a proper puddle)
  splash(big) {
    const c = this.ctx; if (!c) return;
    const v = [0.07, 0.16, 0.28][big];
    this.burst(big ? 1100 : 2400, 0.08 + big * 0.06, v, 'bandpass');
    if (big) {
      const t = c.currentTime, o = c.createOscillator(), g = c.createGain();
      o.type = 'triangle'; o.frequency.setValueAtTime(700, t); o.frequency.exponentialRampToValueAtTime(160, t + 0.09);
      g.gain.setValueAtTime(v * 0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
      o.connect(g).connect(this.out); o.start(t); o.stop(t + 0.11);
    }
  },
};

try { Snd.muted = stored('mute') === '1'; } catch (e) {}   // M is remembered between visits

// ---------- weather sound: rain on the stands, the wind, thunder ----------
// All noise, like a chip's noise channel. Rain is high-passed hiss that swells and fades with the showers
// (thinner and higher for a drizzle); a windy day adds band-passed noise whose pitch climbs with the gusts;
// thunder rolls in after each flash, later and softer the further off it struck. A rained-off crowd is quieter.
const CROWD_BASE = { sunny: 0.05, overcast: 0.048, drizzle: 0.045, rain: 0.04, storm: 0.033 };
const Weather = (() => {
  let rain = null, wind = null, surf = null, bus = null, on = false, hushed = false, nextUpd = 0;
  const loop = c => { const s = c.createBufferSource(); s.buffer = Snd.noise; s.loop = true; return s; };
  return {
    start(w) {
      this.stop();
      const c = Snd.ctx; if (!c || !w) return;
      Snd.crowdBase = (CROWD_BASE[w.kind] || 0.05) * (S.G ? R.venueDef(S.G.venue.kind).crowd : 1);   // (a handful of people by a plaza is quiet)
      if (Snd.crowd) Snd.crowd.gain.setTargetAtTime(Snd.crowdBase, c.currentTime, 0.3);
      bus = c.createGain(); bus.gain.value = 0; bus.connect(Snd.out);
      if (w.cfg.rain) {
        const s = loop(c), hp = c.createBiquadFilter(), lp = c.createBiquadFilter(), g = c.createGain();
        hp.type = 'highpass'; hp.frequency.value = w.cfg.rain < 0.4 ? 3800 : 1500; lp.type = 'lowpass'; lp.frequency.value = 9000;
        g.gain.value = 0; s.connect(hp).connect(lp).connect(g).connect(bus); s.start(0, Math.random());
        rain = { s, g };
      }
      if (w.cfg.wind >= 8) {
        const s = loop(c), bp = c.createBiquadFilter(), g = c.createGain();
        bp.type = 'bandpass'; bp.Q.value = 4; bp.frequency.value = 400; g.gain.value = 0;
        s.connect(bp).connect(g).connect(bus); s.start(0, Math.random());
        wind = { s, bp, g };
      }
      if (S.G && R.venueDef(S.G.venue.kind).sea) {   // the surf at the beach: low rumbling noise that swells and draws back
        const s = loop(c), lp = c.createBiquadFilter(), g = c.createGain(), lfo = c.createOscillator(), lg = c.createGain();
        lp.type = 'lowpass'; lp.frequency.value = 650; g.gain.value = 0.05; lfo.frequency.value = 0.14; lg.gain.value = 0.04;
        lfo.connect(lg).connect(g.gain); s.connect(lp).connect(g).connect(bus); s.start(0, Math.random()); lfo.start();
        surf = { s, lfo };
      }
      on = true; hushed = false;
      bus.gain.setTargetAtTime(1, c.currentTime, 0.5);
    },
    update(w) {
      if (!on || !w) return;
      const t = Snd.ctx.currentTime;
      if (t < nextUpd) return;   // ten times a second is plenty (each call queues an automation event)
      nextUpd = t + 0.1;
      if (rain) rain.g.gain.setTargetAtTime(0.025 + w.rain * 0.12, t, 0.3);
      if (wind) {
        const g = w.gust || 1;
        wind.g.gain.setTargetAtTime(Math.max(0, g - 0.55) * 0.16 * w.cfg.wind / 18, t, 0.4);
        wind.bp.frequency.setTargetAtTime(220 + g * 420, t, 0.5);
      }
    },
    hush(h) { if (!on) return; hushed = h; bus.gain.setTargetAtTime(h ? 0 : 1, Snd.ctx.currentTime, 0.15); },
    stop() {
      if (!on) return;
      on = false;
      const c = Snd.ctx, t = c.currentTime, b = bus;
      b.gain.cancelScheduledValues(t); b.gain.setValueAtTime(b.gain.value, t); b.gain.linearRampToValueAtTime(0, t + 0.5);
      for (const x of [rain, wind, surf]) if (x) x.s.stop(t + 0.6);
      if (surf) surf.lfo.stop(t + 0.6);
      setTimeout(() => b.disconnect(), 900);
      rain = wind = surf = bus = null;
      Snd.crowdBase = 0.05;
      if (Snd.crowd) Snd.crowd.gain.setTargetAtTime(0.05, t, 0.3);
    },
    thunder(near) {
      const c = Snd.ctx; if (!c || !on || hushed) return;
      const t0 = c.currentTime + 0.2 + (1 - near) * 2.2, v = 0.3 + near * 0.4;
      if (near > 0.6) {   // close by: a crack first
        const s = c.createBufferSource(); s.buffer = Snd.noise;
        const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1800;
        const g = c.createGain(); g.gain.setValueAtTime(0.22 * near, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.25);
        s.connect(f).connect(g).connect(bus); s.start(t0, Math.random()); s.stop(t0 + 0.3);
      }
      // the rumble, rolling twice as it dies away
      const s = loop(c), lp = c.createBiquadFilter(), g = c.createGain();
      lp.type = 'lowpass'; lp.frequency.value = 130 + near * 170; lp.Q.value = 0.9;
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(v, t0 + 0.08 + (1 - near) * 0.35);
      g.gain.exponentialRampToValueAtTime(v * 0.35, t0 + 0.75); g.gain.exponentialRampToValueAtTime(v * 0.7, t0 + 1.15);
      g.gain.exponentialRampToValueAtTime(v * 0.25, t0 + 1.9); g.gain.exponentialRampToValueAtTime(0.001, t0 + 3.2);
      s.connect(lp).connect(g).connect(bus); s.start(t0, Math.random()); s.stop(t0 + 3.3);
      // and a chip growl under it: a low triangle sliding down
      const o = c.createOscillator(), og = c.createGain(); o.type = 'triangle';
      o.frequency.setValueAtTime(70, t0); o.frequency.exponentialRampToValueAtTime(32, t0 + 1.6);
      og.gain.setValueAtTime(0.0001, t0); og.gain.exponentialRampToValueAtTime(0.18 * v, t0 + 0.1); og.gain.exponentialRampToValueAtTime(0.001, t0 + 1.8);
      o.connect(og).connect(bus); o.start(t0); o.stop(t0 + 1.9);
    },
  };
})();

// ---------- chip instruments, shared by the menu music and the goal batucada ----------
function chipKit(ctx, dest, noise) {
  const pulse = duty => {   // band-limited pulse wave of the given duty cycle
    const n = 32, re = new Float32Array(n), im = new Float32Array(n);
    for (let k = 1; k < n; k++) { re[k] = Math.sin(2 * Math.PI * k * duty) / (Math.PI * k); im[k] = (1 - Math.cos(2 * Math.PI * k * duty)) / (Math.PI * k); }
    return ctx.createPeriodicWave(re, im);
  };
  const waves = { p50: pulse(0.5), p25: pulse(0.25), p12: pulse(0.125) };
  function tone(wave, f, t, dur, vol, opts) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    if (typeof wave === 'string') o.type = wave; else o.setPeriodicWave(wave);
    o.frequency.setValueAtTime(f, t);
    if (opts && opts.slide) o.frequency.exponentialRampToValueAtTime(opts.slide, t + dur);
    if (opts && opts.vib) {   // a little vibrato on held notes, delayed like a chip tracker
      const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = 6; lg.gain.setValueAtTime(0, t);
      lg.gain.setValueAtTime(f * 0.012, t + 0.12); l.connect(lg).connect(o.frequency); l.start(t); l.stop(t + dur + 0.05);
    }
    g.gain.setValueAtTime(vol, t);
    g.gain.setValueAtTime(vol, t + Math.max(0.01, dur - 0.03));
    g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(g).connect(dest); o.start(t); o.stop(t + dur + 0.02);
  }
  function hiss(t, dur, vol, type, freq, q) {
    const s = ctx.createBufferSource(); s.buffer = noise;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; if (q) f.Q.value = q;
    const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    s.connect(f).connect(g).connect(dest); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.02);
  }
  const surdo = (t, vol, f = 110, to = 48) => tone('sine', f, t, 0.22, vol, { slide: to });
  function apito(t, dur) {   // samba whistle: a trilled blast
    const o = ctx.createOscillator(), l = ctx.createOscillator(), lg = ctx.createGain(), g = ctx.createGain();
    o.type = 'square'; o.frequency.value = 2350; l.frequency.value = 38; lg.gain.value = 140;
    l.connect(lg).connect(o.frequency);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.035, t + 0.015);
    g.gain.setValueAtTime(0.035, t + dur - 0.02); g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(g).connect(dest); o.start(t); l.start(t); o.stop(t + dur + 0.02); l.stop(t + dur + 0.02);
  }
  return { waves, tone, hiss, surdo, apito };
}

// ---------- goal batucada: percussion-only samba until the kick-off whistle ----------
// Starts as the lasers finish, with a repinique call, then the full bateria: three surdos answering each
// other, caixa, repinique, tamborim, agogô, chocalho and a cuíca squeak. It grooves through the
// celebration; when the kick-off is set, the band stops dead on one big hit and the ref blows to restart.
const GoalSamba = (() => {
  const BPM = 138, STEP = 60 / BPM / 4;
  const CALL = { 0: 1, 2: 1, 4: 1.4, 6: 1.4 };                          // the repinique's chamada: ta ta TA TA
  const REPI = { 0: 1, 3: 0.7, 6: 0.8, 10: 0.7, 12: 1, 14: 0.6 };
  const TAMB = [0, 2, 5, 7, 10, 12, 14];
  const AGOGO = { 0: 1, 2: 0, 3: 1, 6: 0, 8: 1, 10: 0, 11: 1, 14: 0 };
  const CAIXA = [0.05, 0.035, 0.08, 0.05];
  let ctx = null, bus = null, kit = null, timer = null, step = 0, next = 0, on = false, endAt = -1, onEnd = null;
  function play(i, t) {
    const { tone, hiss, surdo, waves } = kit;
    if (i < 8) {   // the call, before everyone comes in
      if (i in CALL) { tone(waves.p50, 560, t, 0.07, 0.08 * CALL[i], { slide: 380 }); hiss(t, 0.04, 0.08 * CALL[i], 'highpass', 3000); }
      return;
    }
    const s = (i - 8) % 16, bar = Math.floor((i - 8) / 16);
    // surdos: segunda on beat 1, primeira (deepest, loudest) answers on beat 2, terceira cuts across
    if (s === 0 || s === 8) surdo(t, 0.3, 135, 60);
    if (s === 4 || s === 12) surdo(t, 0.5, 100, 42);
    if (s === 6 || s === 11 || s === 14) surdo(t, 0.18, 165, 80);
    hiss(t, 0.05, CAIXA[s % 4], 'bandpass', 1900, 0.9);                       // caixa
    hiss(t, 0.03, [0.05, 0.02, 0.035, 0.06][s % 4], 'highpass', 7500);         // chocalho
    if (s in REPI) { tone(waves.p50, 520, t, 0.06, 0.06 * REPI[s], { slide: 400 }); hiss(t, 0.03, 0.05 * REPI[s], 'highpass', 3200); }
    if (TAMB.includes(s)) tone(waves.p50, 1250, t, 0.035, 0.035);
    if (s in AGOGO) tone('triangle', AGOGO[s] ? 1568 : 1175, t, 0.07, 0.06);
    if (bar % 2 && (s === 7 || s === 15)) {   // cuíca: ooh-AH
      tone('triangle', 380, t, STEP * 0.9, 0.07, { slide: 820 });
      tone('triangle', 820, t + STEP, STEP * 0.9, 0.06, { slide: 420 });
    }
  }
  function finale(t) {   // everyone, one last hit, then silence for the whistle
    const { tone, hiss, surdo, waves } = kit;
    surdo(t, 0.55, 100, 40); surdo(t, 0.35, 140, 55);
    hiss(t, 0.16, 0.16, 'bandpass', 1900, 0.8); hiss(t, 0.08, 0.1, 'highpass', 5000);
    tone(waves.p50, 560, t, 0.08, 0.09, { slide: 360 }); tone('triangle', 1568, t, 0.1, 0.07);
  }
  function tick() {
    if (!on) return;
    const now = ctx.currentTime;
    if (next < now) next = now + 0.02;
    while (next < now + 0.12) {
      if (endAt >= 0 && step >= endAt) {
        finale(next); on = false; clearInterval(timer);
        if (onEnd) onEnd(next + 0.35);
        return;
      }
      play(step++, next); next += STEP;
    }
  }
  return {
    get playing() { return on; },
    start(at) {
      ctx = Snd.ctx; if (!ctx) return;
      if (!bus) { bus = ctx.createGain(); bus.gain.value = 0.85; bus.connect(Snd.out); kit = chipKit(ctx, bus, Snd.noise); }
      clearInterval(timer);
      on = true; step = 0; endAt = -1; next = at || ctx.currentTime;
      timer = setInterval(tick, 20); tick();
    },
    // finish on the next beat with one hit; whistle(t) gets the time to blow
    end(whistle) { if (!on) return; endAt = Math.max(step + 1, Math.ceil(step / 4) * 4); onEnd = whistle; },
    stop() { on = false; clearInterval(timer); },
  };
})();

// ---------- menu music: "Golazo", a fast 8-bit samba ----------
// A 16-step-per-bar sequencer scheduled ahead on the audio clock. Voices are NES-style: pulse-wave lead
// with a quieter echo, a 12.5% pulse arpeggio, a triangle bass, and a noise/blip samba batucada
// (surdo, ganzá, tamborim, agogô, and the apito whistle at the break).
const Music = (() => {
  const BPM = 150, STEP = 60 / BPM / 4;
  const N = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
  const midi = s => { const m = /^([A-G][#b]?)(\d)$/.exec(s); return 12 * (+m[2] + 1) + N[m[1]]; };
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);
  // chords per bar (tones as MIDI, around middle C): I - VI7 - ii7 - V7 turnarounds, then the bridge
  const CH = {
    C6: ['C4', 'E4', 'G4', 'A4'], A7: ['A3', 'C#4', 'E4', 'G4'], Dm7: ['D4', 'F4', 'A4', 'C5'], G7: ['G3', 'B3', 'D4', 'F4'],
    F: ['F3', 'A3', 'C4', 'F4'], Fdim: ['F#3', 'A3', 'C4', 'D#4'], CG: ['G3', 'C4', 'E4', 'G4'],
  };
  const PROG = ['C6', 'C6', 'A7', 'A7', 'Dm7', 'G7', 'C6', 'G7', 'F', 'Fdim', 'CG', 'A7', 'Dm7', 'G7', 'C6', 'C6'];
  // the tune: 16 sixteenths per bar. Note = attack, '-' = hold, '.' = rest
  const TUNE = [
    'E5 . G5 C6 . A5 . G5 . E5 G5 . A5 . G5 .',
    'E5 - - - D5 . E5 G5 - - . . . . . .',
    'C#6 . A5 E5 . A5 . C#6 . E6 C#6 . A5 . G5 .',
    'A5 - - - G5 . E5 C#5 - - . . . . . .',
    'D5 . F5 A5 . C6 . A5 . F5 A5 . C6 . D6 .',
    'D6 - B5 - G5 . F5 . D5 . F5 G5 - - . .',
    'E5 . G5 C6 . E6 . D6 . C6 A5 . G5 . E5 .',
    'G5 - - - . . A5 B5 - D6 - . . . . .',
    'A5 - C6 - F6 - - . E6 . D6 C6 - - A5 .',
    'A5 - C6 - D#6 - - . C6 . A5 F#5 - - . .',
    'G5 . C6 E6 . G6 . E6 . C6 E6 . G6 - - .',
    'E6 - C#6 - A5 . G5 . E5 . G5 A5 - - . .',
    'F5 . A5 D6 . F6 . D6 . A5 F5 . D6 - - .',
    'B5 . D6 F6 . D6 . B5 . G5 F5 . D5 - - .',
    'C6 . . G5 . . E5 . C6 . . G5 . E5 . C6',
    '- - - . . . . . . . . . . . . .',
  ].map(bar => {
    const tk = bar.split(' '), out = [];
    tk.forEach((x, i) => { if (x === '-' || x === '.') return; let len = 1; while (tk[i + len] === '-') len++; out[i] = [midi(x), len]; });
    return out;
  });
  const TAMBORIM = [0, 2, 5, 7, 10, 12, 14];                          // telecoteco
  const AGOGO = { 0: 1, 3: 0, 4: 1, 6: 0, 8: 1, 11: 0, 12: 1, 14: 0 };   // 1 = high bell
  const SHAKE = [0.06, 0.025, 0.04, 0.07];
  let ctx = null, bus = null, waves = null, noise = null, timer = null, step = 0, next = 0, on = false;

  let kit = null;
  const tone = (...a) => kit.tone(...a), hiss = (...a) => kit.hiss(...a), surdo = (...a) => kit.surdo(...a), apito = (...a) => kit.apito(...a);
  function setup() {
    ctx = Snd.ctx; if (!ctx || bus) return;
    bus = ctx.createGain(); bus.gain.value = 0; bus.connect(Snd.out);
    kit = chipKit(ctx, bus, Snd.noise); waves = kit.waves;
  }

  function play(i, t) {
    const bar = Math.floor(i / 16) % 16, s = i % 16, loop = Math.floor(i / 256);
    const ch = CH[PROG[bar]].map(midi), brk = bar === 15;
    // lead and its echo three steps behind
    const n = TUNE[bar][s];
    if (n) {
      const d = n[1] * STEP;
      tone(waves.p25, hz(n[0]), t, d * 0.92, 0.075, { vib: n[1] >= 3 });
      tone(waves.p50, hz(n[0]), t + 3 * STEP, d * 0.8, 0.022);
    }
    if (brk) {   // the break: everything drops out for the whistle, the surdo calls them back in
      if (s === 2 || s === 4) apito(t, STEP * 0.8);
      if (s === 6) apito(t, STEP * 4.5);
      if (s >= 12) { surdo(t, 0.3); hiss(t, 0.06, 0.12, 'bandpass', 1800, 1.2); }
      return;
    }
    // arpeggio: up and down the chord, an octave up every other beat
    const up = [0, 1, 2, 3, 2, 1][s % 6], oct = (s >> 2) % 2 ? 12 : 0;
    tone(waves.p12, hz(ch[up] + oct), t, STEP * 0.6, 0.03);
    // bass: boom - ba - boom - ba (root, root, fifth, fifth) on each half bar
    const r = ch[0] - 12, five = ch[2] - 12, h = s % 8;
    if (h === 0) tone('triangle', hz(r), t, STEP * 2.6, 0.22);
    if (h === 3) tone('triangle', hz(r + 12), t, STEP * 0.9, 0.16);
    if (h === 4) tone('triangle', hz(five), t, STEP * 2.6, 0.22);
    if (h === 7) tone('triangle', hz(five - (bar % 2 ? 2 : 0)), t, STEP * 0.9, 0.16);
    // batucada
    if (h === 4) surdo(t, 0.42); else if (h === 0) surdo(t, 0.14);
    hiss(t, 0.035, SHAKE[s % 4], 'highpass', 7000);
    if (TAMBORIM.includes(s) && bar < 8) tone(waves.p50, 1250, t, 0.035, 0.035);
    if (s in AGOGO && bar >= 8) tone('triangle', AGOGO[s] ? 1568 : 1175, t, 0.07, 0.07);
    if (s === 15 && bar % 4 === 3) hiss(t, 0.12, 0.1, 'bandpass', 2200, 1);   // caixa roll into the next phrase
    if (bar === 0 && s === 0 && loop === 0) apito(t, STEP * 1.5);
  }
  function tick() {
    if (!on) return;
    const now = ctx.currentTime;
    if (next < now) next = now + 0.05;   // tab was in the background: skip ahead rather than cram
    while (next < now + 0.15) { play(step++, next); next += STEP; }
  }
  return {
    start() {
      if (!Snd.ctx) return; setup(); if (on) return;
      on = true; step = 0; next = ctx.currentTime + 0.1;
      bus.gain.cancelScheduledValues(ctx.currentTime); bus.gain.setValueAtTime(bus.gain.value, ctx.currentTime);
      bus.gain.linearRampToValueAtTime(0.9, ctx.currentTime + 0.3);
      timer = setInterval(tick, 25); tick();
    },
    stop() {
      if (!on) return; on = false; clearInterval(timer);
      const t = ctx.currentTime;
      bus.gain.cancelScheduledValues(t); bus.gain.setValueAtTime(bus.gain.value, t); bus.gain.linearRampToValueAtTime(0, t + 0.4);
    },
  };
})();

// ---------- events ----------
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const surname = n => n.split(' ').slice(-1)[0].toUpperCase();
const scoreline = G => `${esc(G.teams[0].name)} ${G.teams[0].score} - ${G.teams[1].score} ${esc(G.teams[1].name)}`;

function handleEvents(silent) {
  const G = S.G;
  for (const e of G.events) {
    R.event(e, G);
    if (e.type === 'offside') pendingOff = e.data;
    if (silent) continue;
    switch (e.type) {
      case 'kick': Snd.kick(e.data); break;
      case 'header': Snd.thump(220, 0.06, 0.3); break;
      case 'bounce': Snd.thump(90, 0.05, 0.15); break;
      case 'throwin': Snd.thump(240, 0.03, 0.12); break;
      case 'board': Snd.thump(130, 0.1, Math.min(0.45, 0.1 + e.data / 400)); break;
      case 'crowdball': Snd.swell(0.15, 1.0); break;
      case 'post': Snd.thump(600, 0.15, 0.4); Snd.burst(3000, 0.1, 0.2, 'highpass'); Snd.swell(0.2, 1.5); break;
      case 'tackle': case 'foul': Snd.burst(500, 0.08, 0.25); break;
      case 'stop':
        if (e.data.kind === 'penalty') { Snd.whistle(1, true); Snd.swell(0.4, 2.5); }
        else { Snd.whistle(1); Snd.swell(0.14, 1.0); }
        break;
      case 'card': Snd.swell(e.data.color === 'yellow' ? 0.2 : 0.32, 1.8); break;
      case 'save': case 'catch': Snd.thump(160, 0.08, 0.35); if (e.type === 'save') Snd.swell(0.18, 1.2); break;
      case 'shot': Snd.swell(0.12, 1.0); break;
      case 'label': Snd.swell(0.16, 1.2); break;
      case 'skill': Snd.burst(2600, 0.06, 0.12, 'highpass'); Snd.swell(0.1, 0.8); break;
      case 'setpiece':
        if (GoalSamba.playing) GoalSamba.end(t => Snd.whistle(1, false, t));   // the band stops, the ref restarts play
        else Snd.whistle(1);
        break;
      case 'goal': {
        Snd.swell(0.45, 3.5);
        if (!Snd.ctx) break;
        const t0 = Snd.ctx.currentTime + 0.05;
        Snd.lasers(t0); GoalSamba.start(t0 + 0.85);
        if (R.venueDef(G.venue.kind).honk) Snd.honk(t0 + 1.2);
        break;
      }
      case 'lightning': Weather.thunder(e.data.near); break;
      case 'splash': Snd.splash(e.data.big); break;
      case 'slip': Snd.splash(1); Snd.thump(110, 0.12, 0.3); Snd.swell(0.14, 1.0); break;   // the crowd enjoys that
      case 'spill': Snd.swell(0.26, 1.4); break;
      case 'halftime': Snd.whistle(2, true); break;
      case 'fulltime':
        Snd.whistle(3, true);
        break;
    }
  }
  G.events.length = 0;
}

// ---------- goal replays ----------
// Every sim step is recorded (players, ball, officials, the match fields the renderer reads, and that step's
// events), keeping the last few seconds. When a goal's celebration is over, just before the kick-off, the sim
// waits while the build-up plays back, the shot and the finish in slow motion. Then the live state is put
// back exactly as it was. Any key or button skips it.
const REC_MAX = 8 * 60, PRE = 4, POST = 1.1, SLOW = [0.9, 0.5], SLOW_RATE = 0.45;   // seconds; steps are 1/60 s
const REPLAY_BLEND = ['x', 'y', 'z', 'anim', 'roll'];
const rec = [];
let replay = null, replayedGoal = null;
function prims(o) {   // an object's own plain values (not its references to other objects)
  const s = {};
  for (const k in o) { const v = o[k]; if (v === null || (typeof v !== 'object' && typeof v !== 'function')) s[k] = v; }
  return s;
}
function capture(G, events) {
  const b = G.ball, ents = G.teams[0].players.concat(G.teams[1].players, G.offPitch, R.officials());
  return { g: prims(G), refs: { sp: G.sp, foul: G.foul, cardShow: G.cardShow, pen: G.pen }, b: prims(b),
    bRefs: { owner: b.owner, lastTouch: b.lastTouch }, es: ents.map(o => [o, prims(o)]),
    ev: events ? events.slice() : [], goal: !!events && events.some(e => e.type === 'goal') };
}
function record(G) { rec.push(capture(G, G.events)); if (rec.length > REC_MAX) rec.shift(); }
function applyFrame(G, f, nx, a) {
  Object.assign(G, f.g, f.refs); Object.assign(G.ball, f.b, f.bRefs);
  for (const [o, s] of f.es) Object.assign(o, s);
  if (!nx || a <= 0) return;
  // part-way to the next recorded step, for smooth motion at any display rate (as drawBlended does live)
  const lerp = (o, s, t) => { for (const k of REPLAY_BLEND) if (typeof s[k] === 'number' && typeof t[k] === 'number') o[k] = s[k] + (t[k] - s[k]) * a; };
  if (Math.abs(nx.b.x - f.b.x) + Math.abs(nx.b.y - f.b.y) < 40) lerp(G.ball, f.b, nx.b);
  nx.es.forEach(([o, t], i) => { const e = f.es[i]; if (e && e[0] === o && Math.abs(t.x - e[1].x) + Math.abs(t.y - e[1].y) < 40) lerp(o, e[1], t); });
  G.clock = f.g.clock + (nx.g.clock - f.g.clock) * a;
}
function resetReplay() {
  if (replay) R.replayEnd();
  replay = null; replayedGoal = null; rec.length = 0; pendingOff = null;
}
// ---------- the offside picture ----------
// A moment after the flag goes up, play pauses on the instant the ball was played: a line across the grass at
// the second-last defender, another at the attacker, the gap between them shaded. Then the free kick.
const OFF_STILL = 3.2;   // seconds on screen (any key skips it)
let pendingOff = null;
function startOffsideStill(G, d) {
  let fi = -1, best = 0.05;
  for (let i = rec.length - 1; i >= 0; i--) { const dt = Math.abs(rec[i].g.clock - d.t0); if (dt < best) { best = dt; fi = i; } }
  if (fi < 0) return false;
  const f = rec[fi], b = G.ball;
  const live = { g: Object.assign({}, G), b: Object.assign({}, b), es: f.es.concat(capture(G).es).map(([o]) => [o, Object.assign({}, o)]) };
  replay = { frames: [f], gi: 0, pos: 0, fired: 1, live, wall: 0, still: d };
  applyFrame(G, f);
  R.replayStart(G);
  R.offsideStill(d);
  return true;
}
function startReplay(G) {
  replayedGoal = G.lastGoal;
  let gi = -1; for (let i = rec.length - 1; i >= 0; i--) if (rec[i].goal) { gi = i; break; }
  if (gi < 0) return false;
  const from = Math.max(0, gi - PRE * 60), to = Math.min(rec.length - 1, gi + POST * 60);
  // the live state is kept whole (references too: a recorded null, say no goal yet, mustn't stick)
  const frames = rec.slice(from, to + 1), b = G.ball;
  const live = { g: Object.assign({}, G), b: Object.assign({}, b), es: frames[0].es.concat(capture(G).es).map(([o]) => [o, Object.assign({}, o)]) };
  // timers and the like that only exist now (set after the replay's first frame) would read wrongly in the past
  frames[0].es.forEach(([o, s]) => { for (const k in o) if (!(k in s) && k[0] === '_' && typeof o[k] === 'number') delete o[k]; });
  replay = { frames, gi: gi - from, pos: 0, fired: 0, live, wall: 0 };
  applyFrame(G, frames[0]);
  R.replayStart(G);
  return true;
}
function endReplay() {
  const G = S.G;
  applyFrame(G, replay.live);
  R.replayEnd();
  replay = null; acc = 0;
  snapshot(G);   // nothing to blend from: the next frame starts clean
  inputGate = true;
}
function advanceReplay(el) {
  const r = replay, G = S.G, n = r.frames.length;
  r.wall += el;
  if (r.still) { if (r.wall > OFF_STILL) endReplay(); return; }
  const sec = (r.pos - r.gi) / 60, slow = sec > -SLOW[0] && sec < SLOW[1];
  r.pos = Math.min(n - 1, r.pos + el * SPEED * 60 * (slow ? SLOW_RATE : 1));
  const i = Math.floor(r.pos);
  // replay the recorded events up to here, so the net bulges, the turf flies and the crowd reacts again
  while (r.fired <= i) {
    applyFrame(G, r.frames[r.fired]);
    for (const e of r.frames[r.fired].ev) R.event(e, G);
    r.fired++;
  }
  if (r.pos >= n - 1) endReplay();
}
function drawReplay(el) {
  const r = replay, G = S.G, n = r.frames.length, i = Math.min(Math.floor(r.pos), n - 1);
  if (r.still) {   // a freeze-frame: cuts in and out through black
    applyFrame(G, r.frames[0]);
    R.replayFrame(clamp(Math.max(1 - r.wall / 0.2, 1 - (OFF_STILL - r.wall) / 0.2), 0, 1), r.wall);
    drawWorld(G); return;
  }
  applyFrame(G, r.frames[i], r.frames[i + 1], r.pos - i);
  const left = (n - 1 - r.pos) / 60;
  R.replayFrame(clamp(Math.max(1 - r.wall / 0.25, 1 - left / 0.2), 0, 1), r.wall);
  drawWorld(G);
}

// ---------- menu / loop ----------
let running = false, paused = false, demo = false, acc = 0, last = performance.now();
const SPEED = 0.8;   // game runs at 80% of real time: a touch slower, more deliberate

function fillMenu() {
  const opts = TEAMS.map((t, i) => `<option value="${i}">${esc(t.name)} (${S.teamRating(t)})</option>`).join('');
  $('home').innerHTML = opts; $('away').innerHTML = opts;
  $('away').value = TEAMS.length > 1 ? 1 : 0;
  try {
    const saved = JSON.parse(stored('menu') || 'null');
    if (saved) MENU_IDS.forEach((id, i) => { if ([...$(id).options].some(o => o.value === saved[i])) $(id).value = saved[i]; });
  } catch (e) {}
}
const MENU_IDS = ['home', 'away', 'p2', 'diff', 'len', 'weather', 'venue'];

// team sheets: formation, style and the XI with each player's kind and his two best stats
const STAT_ABBR = { pace: 'PAC', shooting: 'SHO', passing: 'PAS', dribbling: 'DRI', tackling: 'TAC', heading: 'HEA',
  strength: 'STR', stamina: 'STA', decisions: 'DEC', keeping: 'GK', consistency: 'CON' };
const lumOf = c => { const n = parseInt(c.replace('#', '').replace(/^(.)(.)(.)$/, '$1$1$2$2$3$3'), 16); return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000; };
function showSheet(el, def, away) {
  const t = S.teamSheet(def);
  const dot = p => {
    const [fx, fy] = p.slot, k = p.role === 'GK' ? t.gkKit : t.kit, x = fy / 0.72;
    const left = (away ? 1 - x : x) * 92 + 4, top = (away ? 1 - fx : fx) * 84 + 8;
    const bg = k.stripes ? `linear-gradient(90deg, ${k.stripes} 0 22%, ${k.shirt} 22% 78%, ${k.stripes} 78%)` : k.shirt;   // stripes as side bands: the number stays readable
    return `<b style="left:${left.toFixed(1)}%;top:${top.toFixed(1)}%;background:${bg};color:${lumOf(k.shirt) > 150 ? '#14101c' : '#ffffff'}">${p.num}</b>`;
  };
  const best = p => {
    if (p.role === 'GK') return `GK ${p.st.keeping} CON ${p.st.consistency}`;   // a keeper: how good, and how reliable
    const ks = S.STAT_KEYS.filter(k => k !== 'keeping' && k !== 'consistency');
    return ks.map(k => [k, p.st[k]]).sort((a, c) => c[1] - a[1]).slice(0, 2).map(([k, v]) => `${STAT_ABBR[k]} ${v}`).join(' ');
  };
  el.innerHTML = `<h3>${esc(t.name)}</h3><div class="tac">${esc(t.formation)} · ${esc(t.label)} <span>· ${t.rating}</span></div>` +
    `<p class="blurb">${esc(t.blurb)}</p><div class="mini">${t.players.map(dot).join('')}</div>` +
    `<table class="xi">${t.players.map(p => `<tr><td class="n">${p.num}</td><td class="p">${p.role}</td>` +
      `<td class="nm">${esc(surname(p.name))}</td><td class="a">${esc(p.arch)}</td><td class="s">${best(p)}</td></tr>`).join('')}</table>`;
}
function showSheets() { showSheet($('sheetHome'), TEAMS[+$('home').value], false); showSheet($('sheetAway'), TEAMS[+$('away').value], true); }

function startMatch() {
  Snd.init(); if (Snd.ctx && Snd.ctx.state === 'suspended') Snd.ctx.resume();
  Music.stop();
  const home = TEAMS[+$('home').value], away = TEAMS[+$('away').value];
  S.newMatch(home, away, { halfMinutes: +$('len').value * SPEED, p2: $('p2').value === 'p2', difficulty: $('diff').value, weather: $('weather').value, venue: $('venue').value });
  try { localStorage.setItem('linafa27.menu', JSON.stringify(MENU_IDS.map(id => $(id).value))); } catch (e) {}
  R.resetCam(); resetReplay();
  $('menu').classList.add('hidden'); $('pause').classList.add('hidden');
  running = true; demo = false; paused = false; acc = 0; keys.clear(); inputGate = true;
  Weather.start(S.G.weather);
  cv.focus();
}

function togglePause() {
  paused = !paused;
  Weather.hush(paused);
  if (paused) GoalSamba.stop();
  else inputGate = true;   // a button pressed on the pause screen mustn't pass or shoot the moment play resumes
  $('pause').classList.toggle('hidden', !paused);
}

function quitToMenu(finished) {
  GoalSamba.stop(); Weather.stop();
  const G = S.G;
  running = false; paused = false;
  $('pause').classList.add('hidden');
  $('result').innerHTML = finished && G ? `Last match: ${scoreline(G)}` + (G.weather.kind !== 'sunny' ? ` <small>(${G.weather.kind})</small>` : '') +
    (G.goals.length ? `<br><small>${G.goals.map(g => `${esc(surname(g.scorer))}${g.og ? ' (og)' : ''} ${g.minute}'`).join(', ')}</small>` : '') : '';
  $('menu').classList.remove('hidden');
  $('start').focus();
  if (Snd.ctx) Music.start();
  startDemo();
}

// attract mode: a CPU match plays behind the menu
function startDemo() {
  const a = Math.floor(Math.random() * TEAMS.length);
  let b = Math.floor(Math.random() * (TEAMS.length - 1)); if (b >= a) b++;
  S.newMatch(TEAMS[a], TEAMS[b === a ? (a + 1) % TEAMS.length : b], { p1: false, halfMinutes: 20, difficulty: 'normal', weather: 'random', venue: 'random' });
  R.resetCam(); resetReplay(); demo = true; acc = 0;
}

$('start').addEventListener('click', startMatch);
fillMenu();
for (const id of ['home', 'away']) $(id).addEventListener('change', showSheets);
showSheets();
menuMusic();
$('start').focus();
startDemo();
const logo = $('logo');

function frame(now) {
  requestAnimationFrame(frame);
  const el = Math.min(0.1, (now - last) / 1000); last = now;
  pollPads(el);
  if (!running) padInfo();
  if (running && !paused) Weather.update(S.G.weather);
  if ((running && !paused) || demo) {
    acc += el * SPEED;
    const inp = demo ? {} : readInputs();
    const t0 = R.prof.on ? performance.now() : 0;
    if (replay) { advanceReplay(el); acc = 0; }
    while (!replay && acc >= DT) {
      const G = S.G;
      // the celebration's last step (the next one sets up the kick-off): show the goal again first
      if (G.state === 'goal' && G.stateT + DT > S.GOAL_LEN && G.lastGoal !== replayedGoal && startReplay(G)) { acc = 0; break; }
      // the flag's been up a moment: show why
      if (pendingOff && G.state === 'foul' && G.stateT > 0.8) { const d = pendingOff; pendingOff = null; if (startOffsideStill(G, d)) { acc = 0; break; } }
      if (pendingOff && G.state !== 'foul') pendingOff = null;
      snapshot(G); S.step(inp); acc -= DT; record(G); handleEvents(demo);
    }
    if (R.prof.on) R.prof.ms.sim = (R.prof.ms.sim || 0) + performance.now() - t0;
    if (S.G.state === 'fulltime' && S.G.stateT > S.FULLTIME_LEN) { if (demo) startDemo(); else if (running) quitToMenu(true); }
  }
  render(el);
  if (!running && logo) R.drawLogo(logo, now / 1000);
}
requestAnimationFrame(frame);
})();
