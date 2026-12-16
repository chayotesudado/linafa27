/*
 * Linafa 27 — match simulation (no DOM). Exposes window.Sim.
 * World units are sprite pixels: about 9 per metre on the pitch, though the players and goals are drawn
 * larger than life. Pitch runs vertically: y=0 is the top goal line.
 */
'use strict';
(function (root) {

// PS scales the pitch and every tactical distance (pass range, support distances, shooting range...).
// Body-sized things don't scale: reach, tackles, the ball at the feet, heights, the goal frame.
// PACE scales player and ball speeds; the ball's friction is set so it still carries PS times as far.
const PS = 1.5, PACE = 1.15;
const ps = v => v * PS;
const LOFT = Math.sqrt(PS / PACE);   // long balls fly this much faster (and hang this much longer) than PACE alone
const W = ps(408), L = ps(630);
const GOAL_W = 60, GOAL_H = 21, GOAL_D = 13;   // drawn larger than life to match the sprites
const BOX_W = ps(242), BOX_D = Math.round(ps(99)), SIX_W = ps(110), SIX_D = Math.round(ps(33));
const CIRCLE_R = Math.round(ps(55)), SPOT_D = ps(66);
const GRAV = 450;
const GROUND_FRICTION = 1.3 * PACE / PS, AIR_FRICTION = 0.12 * PACE / PS;
const DT = 1 / 60;
const HALFTIME_LEN = 7, FULLTIME_LEN = 10;   // seconds of walking off / celebrating before play moves on
const GOAL_LEN = 4.2;                         // a goal's celebration (long enough for the batucada)
const TAP_TIME = 0.16, CHARGE_TIME = 0.5, AFTERTOUCH_TIME = 0.5;

// ---------- weather ----------
// A Costa Rican afternoon: dry-season sun, a grey sky, "pelo de gato" drizzle, an aguacero, or a temporal that
// turns the pitch into a bog.
//   wet     how wet the grass is: the ball skids on and bounces lower, players lose their footing on sharp
//           turns and take longer to change direction, slides go further, keepers spill it
//   rain    how hard it's coming down (for the eye and ear; it rises and falls through the match)
//   wind    drift on a ball in the air (world units/s², gusting)
//   soak    how sodden the pitch is at kick-off and at full time: puddles fill and the mud spreads as it goes up
//   puddles, mud   how many patches of standing water and churned mud the pitch has
//   bolts   lightning
// Sunny is the game as it always was: every weather term drops out when wet, wind and the patches are zero.
const WEATHER = {
  sunny:    { wet: 0,    rain: 0,    wind: 0,  soak: [0, 0],       puddles: 0,  mud: 0, bolts: 0 },
  overcast: { wet: 0.05, rain: 0,    wind: 10, soak: [0, 0],       puddles: 0,  mud: 0, bolts: 0 },
  drizzle:  { wet: 0.4,  rain: 0.25, wind: 5,  soak: [0.15, 0.45], puddles: 2,  mud: 0, bolts: 0 },
  rain:     { wet: 0.75, rain: 0.6,  wind: 8,  soak: [0.35, 0.85], puddles: 6,  mud: 2, bolts: 0 },
  storm:    { wet: 1,    rain: 1,    wind: 18, soak: [0.55, 1],    puddles: 10, mud: 5, bolts: 1 },
};
const WEATHER_KINDS = Object.keys(WEATHER);
// the "random" pick, weighted like the rainy season: as likely to rain as not
const WEATHER_ODDS = { sunny: 30, overcast: 20, drizzle: 20, rain: 18, storm: 12 };
function pickWeather(kind) {
  if (WEATHER[kind]) return kind;
  let r = Math.random() * 100;
  for (const k of WEATHER_KINDS) { r -= WEATHER_ODDS[k]; if (r < 0) return k; }
  return 'sunny';
}

// ---------- venues ----------
// Third-division football is played wherever there's a pitch. The renderer draws each one; here is what the
// ground does to the ball:
//   fric    rolling friction against a mown pitch (dirt and plastic run on, long grass and sand hold it up)
//   bounce  added to how high it comes off the ground
//   bobble  how bumpy: a loose ball rolling at pace now and then hops and kicks off line
//   slope   a pitch on a hillside: a rolling ball drifts this way (world units/s², across the pitch)
//   mud     the rain's churned mud patches are multiplied by this (bare earth turns to mud first)
//   crowdZ  how high a ball sits once it's gone among the spectators (held up in a stand, or lying on the ground)
const VENUES = {
  estadio:  { fric: 1,    bounce: 0,     bobble: 0,    slope: 0, mud: 1,   crowdZ: 15 },
  plaza:    { fric: 0.85, bounce: 0.07,  bobble: 0.7,  slope: 0, mud: 2.2, crowdZ: 0 },
  barrio:   { fric: 1.35, bounce: -0.05, bobble: 0.35, slope: 0, mud: 1.2, crowdZ: 0 },
  playa:    { fric: 1.75, bounce: -0.14, bobble: 0.25, slope: 0, mud: 0.5, crowdZ: 0 },
  cafetal:  { fric: 1.12, bounce: 0,     bobble: 0.45, slope: 7, mud: 1.4, crowdZ: 0 },
  liceo:    { fric: 0.9,  bounce: 0.06,  bobble: 0.3,  slope: 0, mud: 1.3, crowdZ: 0 },
  potrero:  { fric: 1.25, bounce: -0.03, bobble: 1.1,  slope: 0, mud: 1.8, crowdZ: 0, net: 'none' },
};
// Torn nets: the holes in the back of each goal, as [u across the goal 0..1, height, half-width, half-height]
// in world units. A ball that hits the back net where there's a hole goes straight through and on behind the
// goal; render.js cuts the same holes out of the drawn net. (net: 'none' is a bare frame: nothing stops it.)
// (mostly low by the posts, where shots go in and the net comes off its pegs)
VENUES.plaza.holes = { top: [[0.12, 4, 9, 6], [0.7, 13, 7, 5]], bottom: [[0.88, 4, 9, 6], [0.26, 13, 6, 4]] };
VENUES.barrio.holes = { top: [[0.87, 3, 7, 5]], bottom: [[0.1, 4, 7, 5]] };
const VENUE_KINDS = Object.keys(VENUES);
function pickVenue(kind) { return VENUES[kind] ? kind : VENUE_KINDS[Math.floor(Math.random() * VENUE_KINDS.length)]; }

// Formation slots as [fx, fy]: fx 0..1 across (left→right as the team attacks),
// fy 0..1 from own goal line toward the opponent's.
const FORMATIONS = {
  '4-4-2': [[.5,.04],[.14,.24],[.38,.2],[.62,.2],[.86,.24],[.14,.45],[.38,.42],[.62,.42],[.86,.45],[.4,.62],[.6,.62]],
  '4-3-3': [[.5,.04],[.14,.24],[.38,.2],[.62,.2],[.86,.24],[.3,.42],[.5,.38],[.7,.42],[.18,.62],[.5,.66],[.82,.62]],
  '4-5-1': [[.5,.04],[.14,.24],[.38,.2],[.62,.2],[.86,.24],[.12,.45],[.32,.42],[.5,.38],[.68,.42],[.88,.45],[.5,.64]],
  '3-5-2': [[.5,.04],[.26,.2],[.5,.18],[.74,.2],[.08,.43],[.32,.4],[.5,.36],[.68,.4],[.92,.43],[.4,.62],[.6,.62]],
  '5-3-2': [[.5,.04],[.08,.26],[.28,.2],[.5,.18],[.72,.2],[.92,.26],[.3,.42],[.5,.4],[.7,.42],[.4,.62],[.6,.62]],
};

// ---------- player stats ----------
// Every player has these, 10-99. The rating (1-99) sets the level; the position, an archetype picked for the
// player, the team's style and a little per-player variation shape it. Anything given in teams.js wins.
//   pace       top speed; half of beating a man
//   shooting   shot (and lob, cross) accuracy and power; who takes penalties
//   passing    pass accuracy; controlling a fast ball
//   dribbling  keeping the ball against a tackle, skill moves; how often the CPU takes a man on
//   tackling   winning the ball, how readily the CPU slides in
//   heading    winning the ball in the air (reach and spring), header power and aim
//   strength   shoulder to shoulder: holding the ball, winning it, aerial duels, not being shoved aside
//   stamina    sprint legs (drain and recovery); how much a player slows, and pressing fades, as a half goes on
//   decisions  the CPU brain: pass choice, spotting offside, shot selection, how quickly he re-reads the game
//   keeping      goalkeepers: shot-stopping (reactions, spring, hands)
//   consistency  goalkeepers: how often he has a bad moment (a late reaction, a dive the wrong way, a fumble, the odd
//                howler) and how much his form swings from one match to the next
const STAT_KEYS = ['pace', 'shooting', 'passing', 'dribbling', 'tackling', 'heading', 'strength', 'stamina', 'decisions', 'keeping', 'consistency'];
const POS_MOD = {
  GK: { pace: -15, shooting: -40, passing: -15, dribbling: -35, tackling: -40, heading: -30, strength: 0, stamina: -10, decisions: 0, keeping: 0, consistency: -10 },
  DF: { pace: -4, shooting: -20, passing: -8, dribbling: -12, tackling: 6, heading: 6, strength: 6, stamina: 0, decisions: 0, keeping: -70, consistency: -60 },
  MF: { pace: 0, shooting: -6, passing: 6, dribbling: 2, tackling: -6, heading: -8, strength: -4, stamina: 4, decisions: 4, keeping: -70, consistency: -60 },
  FW: { pace: 5, shooting: 6, passing: -4, dribbling: 4, tackling: -25, heading: 0, strength: 0, stamina: -4, decisions: -2, keeping: -70, consistency: -60 },
};
// What kind of player: strengths paid for with weaknesses, roughly level overall. Picked per player from his name
// (so a squad stays the same every match), more often the kinds his team's style wants (SQUAD below).
const ARCHETYPES = {
  GK: {
    'shot-stopper': { keeping: 4, passing: -6, pace: -2, consistency: -6 },     // spectacular, and erratic with it
    'sweeper keeper': { passing: 8, pace: 6, decisions: 4, keeping: -4, consistency: -2 },
    'commanding': { strength: 8, heading: 8, keeping: 1, pace: -6, consistency: 6 },
  },
  DF: {
    'stopper': { tackling: 6, strength: 10, heading: 10, pace: -8, passing: -8, dribbling: -8, decisions: -2 },
    'ball-player': { passing: 10, decisions: 6, dribbling: 4, strength: -6, heading: -6, tackling: -4 },
    'full-back': { pace: 8, stamina: 8, dribbling: 2, heading: -10, strength: -6, tackling: -2 },
    'reader': { decisions: 10, tackling: 4, pace: -6, strength: -4, stamina: -2 },
  },
  MF: {
    'playmaker': { passing: 10, decisions: 8, dribbling: 2, tackling: -8, strength: -6, stamina: -4 },
    'box-to-box': { stamina: 12, tackling: 4, strength: 2, passing: -4, shooting: -4, dribbling: -4, decisions: -2 },
    'anchor': { tackling: 10, strength: 8, heading: 4, decisions: 2, dribbling: -8, shooting: -8, pace: -4 },
    'winger': { pace: 8, dribbling: 8, tackling: -8, strength: -6, heading: -6 },
    'goal threat': { shooting: 8, stamina: 4, heading: 2, passing: -4, tackling: -6, decisions: -2 },
  },
  FW: {
    'poacher': { shooting: 8, decisions: 2, heading: 2, pace: -4, passing: -4, stamina: -4 },
    'speedster': { pace: 10, dribbling: 4, shooting: -6, strength: -6, heading: -4 },
    'target man': { heading: 12, strength: 12, shooting: 2, pace: -10, dribbling: -8, stamina: -4 },
    'false nine': { passing: 10, decisions: 6, dribbling: 2, shooting: -4, strength: -6, heading: -6 },
    'dribbler': { dribbling: 10, pace: 4, passing: 2, heading: -8, strength: -6, decisions: -2 },
  },
};
// Each style's squad: a nudge to everyone's stats (roughly level overall), how much more often each kind of
// player turns up (weight 1 otherwise; wide defenders and midfielders lean to full-backs and wingers), and the
// players the style can't do without (core: one of each, in the most central slot, or the widest for wide kinds).
const SQUAD = {
  balanced: { bias: {}, pick: {} },
  positional: { bias: { passing: 5, decisions: 5, dribbling: 2, strength: -4, heading: -4, tackling: -2 },
    pick: { 'false nine': 3, 'playmaker': 3, 'ball-player': 3, 'sweeper keeper': 3, 'winger': 1.5 },
    core: [['MF', 'playmaker'], ['DF', 'ball-player']] },
  gegenpress: { bias: { stamina: 8, pace: 3, tackling: 2, passing: -3, decisions: -2, heading: -3, keeping: -1 },
    pick: { 'box-to-box': 3, 'speedster': 2, 'full-back': 2, 'goal threat': 2, 'sweeper keeper': 2 },
    core: [['MF', 'box-to-box']] },
  lowblock: { bias: { tackling: 4, strength: 4, heading: 3, stamina: 2, passing: -4, dribbling: -4, decisions: -1 },
    pick: { 'stopper': 3, 'anchor': 3, 'speedster': 3, 'reader': 2, 'shot-stopper': 2 },
    core: [['DF', 'stopper'], ['FW', 'speedster']] },
  direct: { bias: { heading: 6, strength: 6, shooting: 2, passing: -5, dribbling: -5, decisions: -2, pace: -1 },
    pick: { 'target man': 4, 'stopper': 3, 'box-to-box': 2, 'anchor': 2, 'commanding': 3 },
    core: [['FW', 'target man'], ['DF', 'stopper']] },
  manmark: { bias: { stamina: 6, tackling: 5, pace: 2, passing: -3, decisions: -3, dribbling: -2, heading: -2 },
    pick: { 'anchor': 2, 'box-to-box': 2, 'stopper': 2, 'full-back': 2, 'poacher': 2 },
    core: [['MF', 'anchor']] },
  flair: { bias: { dribbling: 7, pace: 2, passing: 2, strength: -4, tackling: -4, heading: -4, stamina: -1 },
    pick: { 'dribbler': 3, 'winger': 3, 'playmaker': 2, 'ball-player': 2, 'false nine': 1.5 },
    core: [['FW', 'dribbler'], ['MF', 'winger']] },
};
// deterministic 0..1 from a player's name and a salt
const prand = (name, salt) => { let h = hash(name + '|' + salt); h = Math.imul(h ^ (h >>> 15), 2246822507); h ^= h >>> 13; return (h >>> 0) / 4294967296; };
// slot: his formation spot [fx, fy] (wide or central), style: the team's style key, force: an archetype he must be
const WIDE_KINDS = ['full-back', 'winger'];
function buildStats(r, slot, style, force) {
  const pos = POS_MOD[r.pos] ? r.pos : 'MF', sq = SQUAD[style] || SQUAD.balanced;
  const wide = slot && Math.abs(slot[0] - 0.5) > 0.3;
  const kinds = Object.keys(ARCHETYPES[pos]);
  const weight = k => (sq.pick[k] || 1) * (WIDE_KINDS.includes(k) ? (wide ? 3 : 0.3) : 1);
  let roll = prand(r.name, 'kind') * kinds.reduce((a, k) => a + weight(k), 0), arch = kinds[kinds.length - 1];
  for (const k of kinds) { roll -= weight(k); if (roll < 0) { arch = k; break; } }
  if (force && ARCHETYPES[pos][force]) arch = force;
  const st = {};
  for (const k of STAT_KEYS) {
    const spread = k === 'keeping' ? 3 : k === 'consistency' ? 12 : 5;   // this player's own quirks (keepers vary a lot in how reliable they are)
    const v = r.rating + POS_MOD[pos][k] + (ARCHETYPES[pos][arch][k] || 0) + (sq.bias[k] || 0) + Math.round((prand(r.name, k) * 2 - 1) * spread);
    st[k] = clamp(r.over[k] != null ? r.over[k] : v, 10, 99);
  }
  return { st, arch };
}
const SKINS = ['#f1c9a5', '#e0ac85', '#c68a5e', '#9b6440', '#6e4428', '#f5d6bc'];
const HAIRS = ['#2b1d12', '#4a2f1a', '#111111', '#7a4a22', '#d9b25a', '#8c2f12', '#3a3a3a'];

// ---------- utils ----------
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const rand = (a, b) => a + Math.random() * (b - a);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function norm(x, y) { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; }
function rot(x, y, a) { const c = Math.cos(a), s = Math.sin(a); return [x * c - y * s, x * s + y * c]; }
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1);
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
function hexRgb(h) { h = h.replace('#', ''); if (h.length === 3) h = h.split('').map(c => c + c).join(''); const n = parseInt(h, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function kitClash(a, b) { const x = hexRgb(a.shirt), y = hexRgb(b.shirt); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) < 130; }

let G = null;

// CPU handicaps apply only to a CPU team playing against a human; assists only to human teams.
//   cpuPassMiss / cpuShotMiss   extra aim error (radians, either way) on every CPU pass / shot: the multipliers
//                               alone hardly showed, since a good player's own error is only a degree or two
//   cpuShootRate                how readily the CPU shoots
//   idleAI                      leave the stick alone (no ball) and your man plays for himself: tracks back,
//                               marks, closes down and tackles like the AI would. Touch it and he's yours again.
//   lungeStun                   how long a missed standing tackle leaves you beaten
//   passLane                    your passes favour team-mates with a clear lane (0: whoever's that way)
//   hero                        pace of the man you're controlling (one man against a team that thinks as one)
//   assistChase                 steer roughly at the man on the ball (or a loose ball) and he takes the smart line:
//                               goal-side of the carrier, or to where the loose ball is going, not straight at it
const DIFFICULTY = {
  easy:   { cpuSpeed: 0.85, cpuPress: 0.75, cpuSlide: 0.25, stealVsHuman: 0.35, humanSteal: 1.8,
            cpuPassErr: 2.0, cpuShotErr: 1.8, cpuKeeper: -18, humanKeeper: 8, passCone: 0.55, cleanTouch: true,
            slideReach: 14, teamPress: true, smartSwitch: true, shape: 0.3, support: 0.55, cardMul: 0.6,
            cpuPassMiss: 0.07, cpuShotMiss: 0.08, cpuShootRate: 0.6, idleAI: true, lungeStun: 0.15, passLane: 1, hero: 1.08, assistChase: true },
  normal: { cpuSpeed: 1, cpuPress: 1, cpuSlide: 1, stealVsHuman: 1, humanSteal: 1,
            cpuPassErr: 1, cpuShotErr: 1, cpuKeeper: 0, humanKeeper: 0, passCone: 0.8, cleanTouch: false,
            slideReach: 9, teamPress: false, smartSwitch: false, shape: 0.8, support: 0.85, cardMul: 1,
            cpuPassMiss: 0.015, cpuShotMiss: 0.02, cpuShootRate: 1, idleAI: false, lungeStun: 0.4, passLane: 0.5, hero: 1, assistChase: true },
  hard:   { cpuSpeed: 1.06, cpuPress: 1.05, cpuSlide: 1.4, stealVsHuman: 1.3, humanSteal: 0.85,
            cpuPassErr: 0.6, cpuShotErr: 0.7, cpuKeeper: 6, humanKeeper: 0, passCone: 0.8, cleanTouch: false,
            slideReach: 9, teamPress: false, smartSwitch: false, shape: 1, support: 1, cardMul: 1,
            cpuPassMiss: 0, cpuShotMiss: 0, cpuShootRate: 1.1, idleAI: false, lungeStun: 0.45, passLane: 0, hero: 1, assistChase: false },
};
// ---------- styles of play ----------
// Every style uses the same knobs with different values, so a new style is just a new entry.
// teams.js picks one per team with `style: "positional"` etc. Local pitch coordinates: fy 0 = own goal line, 1 = theirs.
const STYLE_BASE = {
  label: 'BALANCED',
  blurb: 'A bit of everything: passes when it can, presses in its own half, no frills.',
  // shape
  line: 0,          // back-line height out of possession: <0 sits deep, >0 squeezes up
  block: 0.64,      // vertical gap between the lines of the defensive block (small = compact; scaled up 1.5x in defendZone)
  compact: 0.82,    // horizontal spread of the block (small = narrow, guards the middle)
  shift: 0.34,      // how far the block slides across to the ball side
  fwdHigh: 0,       // forwards who stay up the pitch when defending (the counter threat)
  manMark: 0,       // 1 = each player picks up one opponent and follows him anywhere
  width: 1.4,       // in possession: how far wide men stretch toward the touchlines
  ballPull: 0.15,   // in possession: how much the shape slides toward the ball
  gather: 0,        // in possession: players cluster around the ball (relational play)
  farOutlet: 0,     // 1 = the far-side forward stays wide for the switch
  depth: 0,         // in possession: whole shape pushes up
  overlap: 0,       // in possession: defenders bomb on
  restD: 0.3,       // in possession: defenders stay goal-side of forwards left up the pitch (stops counters)
  spacing: 36,      // how hard team-mates avoid sharing space (positional play keeps lanes; scaled 1.3x in findSpace)
  supR: 70,         // distance of the support triangle around the carrier
  // pressing
  pressZone: 0.55,  // the nearest man closes the carrier down when the ball is below this fy; otherwise he jockeys
  press2Zone: 0.45, // extra pressers join below this
  pressers: 1,      // how many extra pressers
  contain: 0.6,     // speed of the jockeying man when not pressing
  cpress: 0,        // counter-press: players who swarm the ball right after losing it
  cpressT: 0,       // ...for this many seconds
  stamina: 0,       // fraction of pressing intensity lost by the end of each half
  tackle: 1,        // eagerness to slide in and steal
  // on the ball
  tempo: 1,         // >1: releases the ball sooner and more often
  prog: 0.5,        // pass choice: value of forward progress
  finalProg: 0,     // ...extra once the carrier is in the final third (the killer ball)
  boxPass: 6,       // bonus for a ball to a man in front of goal (cut-backs, the pass into the gap)
  safe: 1,          // pass choice: value of an open receiver and a clear lane
  backPen: 0,       // extra penalty on backward passes
  longBias: 0,      // bonus for long balls to forwards and runners
  range: 240,       // longest pass considered
  through: 6,       // bonus for a ball to a runner
  switchBias: 0,    // bonus for switching play to the far side
  dribble: 0,       // chance to take a man on instead of passing when pressed
  skill: 0,         // chance to try a skill move on a man in the way
  shootDist: 150, shootEager: 1, crossBias: 0.12,
  boxCrash: 0,      // centre-backs go up for corners
  secondBall: 0,    // team-mates who crowd the landing spot of a long ball
  // transitions
  counter: 0,       // seconds of all-out forward play after winning the ball...
  counterZone: 0.5, // ...if it was won below this fy
  counterLong: 0,   // ...going long to a forward first
  possClock: 9,     // seconds without going forward before the carrier is forced to try something
};
const STYLES = {
  balanced: {},
  // Pep: a grid of zones, short and safe, wingers on the touchline, swarm after losing it, high line.
  positional: {
    label: 'POSITIONAL', blurb: 'Short passes, wingers on the touchline, swarms the ball after losing it, high line. Weak to balls over the top.', restD: 1, line: 0.035, block: 0.56, compact: 0.78, width: 1.75, ballPull: 0.08, depth: 0.03, spacing: 50, supR: 60,
    pressZone: 0.62, press2Zone: 0.5, cpress: 3, cpressT: 5, tempo: 1.8, prog: 0.34, finalProg: 0.6, boxPass: 26, safe: 1.3, range: 210, through: 16,
    skill: 0.04, shootDist: 150, shootEager: 1, crossBias: 0.04, possClock: 8,
  },
  // Klopp/Rangnick: losing the ball is the trigger. Narrow, high, vertical, shoot fast. Tires as the half goes on.
  gegenpress: {
    label: 'GEGENPRESS', blurb: 'Charges the ball the moment it is lost, then straight forward. Tires as each half goes on.', restD: 0.7, line: 0.06, block: 0.5, compact: 0.62, shift: 0.42, width: 1.05, ballPull: 0.25, depth: 0.04,
    pressZone: 1, press2Zone: 0.85, pressers: 2, cpress: 4, cpressT: 4, stamina: 0.4, tackle: 1.15,
    tempo: 1.6, prog: 1.0, safe: 0.75, backPen: 0.6, through: 14, dribble: 0.15, shootDist: 165, shootEager: 1.1,
    counter: 4, counterZone: 1, possClock: 6,
  },
  // Mourinho/Simeone: two deep compact lines, press only in the danger zone, two forwards kept up, then go long and sprint.
  lowblock: {
    label: 'LOW BLOCK', blurb: 'Two deep, narrow lines and two forwards kept up. Wins it, goes long and sprints. Gives away possession.', restD: 0.5, line: -0.12, block: 0.42, compact: 0.6, shift: 0.22, fwdHigh: 2, width: 1.2, depth: -0.03,
    pressZone: 0.34, press2Zone: 0.3, contain: 0.5, tackle: 1.1, tempo: 1.2, prog: 0.8, safe: 0.9, through: 14, range: 300,
    shootDist: 160, counter: 4, counterZone: 0.45, counterLong: 45, possClock: 8,
  },
  // Pulis/Dyche: launch it at the big man, crowd the second ball, cross it, shoot from anywhere, attack set pieces.
  direct: {
    label: 'DIRECT', blurb: 'Long balls to the big man, crowds the knock-down, crosses it, shoots from anywhere. Dangerous at set pieces.', line: -0.03, block: 0.6, compact: 0.8, width: 1.35, pressZone: 0.72, press2Zone: 0.55, tackle: 1.5,
    tempo: 1.4, prog: 0.9, safe: 0.7, longBias: 34, range: 330, through: 10, shootDist: 215, shootEager: 1.5, crossBias: 0.5,
    boxCrash: 1, secondBall: 2, possClock: 6,
  },
  // Gasperini/Bielsa: man-to-man all over the pitch, defenders join in, fast and full of tackles.
  manmark: {
    label: 'MAN-MARKING', blurb: 'Everyone follows his man all over the pitch, lots of tackles. Beat one man and it falls apart.', restD: 0.15, line: 0.04, block: 0.6, compact: 0.85, width: 1.4, depth: 0.05, overlap: 0.14, manMark: 1,
    pressZone: 1, press2Zone: 0.6, cpress: 2, cpressT: 3, tackle: 1.6,
    tempo: 1.8, prog: 0.8, safe: 0.9, through: 12, dribble: 0.2, skill: 0.1, shootDist: 170, shootEager: 1.2, possClock: 7,
  },
  // Diniz/street football: everyone near the ball, dribbles, flicks, then a sudden switch to the one man left wide.
  flair: {
    label: 'FLAIR', blurb: 'Crowds the ball, dribbles and tricks, then a sudden switch. The far side is left empty.', restD: 0.15, line: 0.02, block: 0.6, compact: 0.72, shift: 0.6, width: 0.9, ballPull: 0.5, gather: 0.3, farOutlet: 1,
    spacing: 24, supR: 46, pressZone: 0.65, press2Zone: 0.5, cpress: 2, cpressT: 2,
    tempo: 1.1, prog: 0.5, safe: 1.1, switchBias: 28, through: 8, dribble: 0.45, skill: 0.5,
    shootDist: 165, crossBias: 0.06, possClock: 9,
  },
};
const STYLE_DIST = ['spacing', 'supR', 'range', 'shootDist'];   // knobs in pitch units (written at PS = 1)
function styleOf(name) {
  const k = STYLES[name] ? name : 'balanced';
  const s = Object.assign({ key: k }, STYLE_BASE, STYLES[k]);
  for (const d of STYLE_DIST) s[d] = ps(s[d]);
  return { S: s };
}
const styleLabel = def => styleOf(def.style).S.label;
// a team as the menu shows it: formation, style and the generated squad
function teamSheet(def) {
  const t = makeTeam(def, -1);
  return { name: t.name, short: t.short, formation: t.formation, label: t.S.label, blurb: t.S.blurb, kit: t.kit, gkKit: t.gkKit,
    rating: teamRating(def),
    players: t.players.map(p => ({ name: p.name, num: p.num, role: p.role, arch: p.arch, rating: p.rating, st: p.st, slot: t.form[p.idx] })) };
}
const sty = t => t.S;
const countering = t => t.counterT > G.clock;
const highFw = p => { const n = sty(p.team).fwdHigh; return n > 0 && p.role === 'FW' && p.idx >= 11 - n; };
const TIRED_PACE = 0.72;   // legs gone (sprint energy ran out): this slow until they have partly recovered
const halfGone = () => clamp(G.time / G.halfLen, 0, 1);
// as each half wears on everyone slows a touch, the less stamina the more (about 7% by the end at 50, 2% at 85)
const legs = p => 1 - (1 - p.st.stamina / 100) * 0.14 * halfGone();
const pace = p => p.speed * legs(p) * (p.tired ? TIRED_PACE : 1) * (1 - (p.bog || 0)) * (p.team.human && p.team.human.player === p ? G.diff.hero : 1);
// pressing tires a stamina team out as each half goes on; a player with more stamina keeps it up longer
const fatigue = (t, p) => 1 - sty(t).stamina * halfGone() * (p ? clamp(1.6 - p.st.stamina / 100 * 1.2, 0.4, 1.5) : 1);
// how hard he is to take the ball off: mostly close control, some pace
const dribScore = p => p.st.pace * 0.35 + p.st.dribbling * 0.65;
// shoulder to shoulder: about 0.75-1.35 between the weakest and strongest
const strengthEdge = (a, b) => (60 + a.st.strength * 0.4) / (60 + b.st.strength * 0.4);
// the CPU brain: 1 at decisions 50, toward 0 for the best, up to ~1.6 for the worst
const muddle = p => clamp((100 - p.st.decisions) / 50, 0.05, 1.8);
const ST = (t, k, v) => { t.stats[k] = (t.stats[k] || 0) + (v === undefined ? 1 : v); };

const vsHuman = t => !t.human && !!t.opp.human;   // CPU team facing a human
const slideReach = p => (p.team.human ? G.diff.slideReach : 9);
const emit = (type, data) => G.events.push({ type, data });

// ---------- setup ----------
function parsePlayer(raw, i) {
  const o = Array.isArray(raw) ? { name: raw[0], pos: raw[1], rating: raw[2] } : Object.assign({}, raw);
  const pos = String(o.pos || 'MF').toUpperCase();
  const over = {}; for (const k of STAT_KEYS) if (o[k] != null) over[k] = o[k];
  return { name: o.name || 'Player ' + (i + 1), pos, num: o.number, rating: o.rating != null ? o.rating : 70, over };
}

function rolesFor(f) {
  const [d, m, a] = f.split('-').map(Number);
  return ['GK'].concat(Array(d).fill('DF'), Array(m).fill('MF'), Array(a).fill('FW'));
}

function teamRating(def) {
  const ps = (def.players || []).slice(0, 11).map(parsePlayer);
  return ps.length ? Math.round(ps.reduce((s, p) => s + p.rating, 0) / ps.length) : 0;
}

function makeTeam(def, dir) {
  const formation = FORMATIONS[def.formation] ? def.formation : '4-4-2';
  const roles = rolesFor(formation);
  const roster = (def.players || []).map(parsePlayer);
  const gi = roster.findIndex(p => p.pos === 'GK');
  if (gi > 0) roster.unshift(roster.splice(gi, 1)[0]);
  const t = {
    name: def.name, short: def.short || def.name.slice(0, 3).toUpperCase(),
    kit: Object.assign({ shirt: '#ffffff', shorts: '#222222', socks: '#ffffff' }, def.kit),
    gkKit: Object.assign({ shirt: '#22aa44', shorts: '#111111', socks: '#22aa44' }, def.gkKit),
    dir, form: FORMATIONS[formation], formation, score: 0, players: [], human: null, opp: null,
    chaser: null, press: [], crowd: [],
    style: def.style, ...styleOf(def.style), counterT: 0, lostT: -99, progT: 0, progFy: 0, chain: 0, stats: {},
  };
  const rs = []; for (let i = 0; i < 11; i++) rs.push(roster[i] || parsePlayer(['Trialist ' + (i + 1), roles[i], 55], i));
  // the style's core players: the most central (or, for wide kinds, the widest) slot of that position
  const force = [];
  for (const [pos, kind] of (SQUAD[t.S.key] || {}).core || []) {
    const c = rs.map((r, i) => i).filter(i => rs[i].pos === pos && !force[i])
      .sort((a, b) => (Math.abs(t.form[a][0] - 0.5) - Math.abs(t.form[b][0] - 0.5)) * (WIDE_KINDS.includes(kind) ? -1 : 1))[0];
    if (c !== undefined) force[c] = kind;
  }
  for (let i = 0; i < 11; i++) {
    const r = rs[i];
    const h = hash(r.name), { st, arch } = buildStats(r, t.form[i], t.S.key, force[i]);
    t.players.push({
      team: t, idx: i, role: roles[i], name: r.name, num: r.num || i + 1, st, arch, rating: r.rating,
      speed: (55 + st.pace * 0.28) * PACE,
      x: W / 2, y: L / 2, vx: 0, vy: 0, fx: 0, fy: dir,
      state: 'ok', stateT: 0, stun: 0, headCD: 0, think: 0, anim: 0, jump: 0, kickAnim: 0,
      holdT: 0, missCD: 0, reactT: 0, threat: false, slideWon: false, energy: 1, tired: false, sprintT: -1,
      skin: SKINS[h % SKINS.length], hair: HAIRS[(h >>> 5) % HAIRS.length],
    });
  }
  return t;
}

// ---------- the pitch under the weather ----------
// Patches of standing water and mud, each a blob of a few overlapping ellipses ([dx, dy, rx, ry] around x, y).
// A patch shows once the pitch is soaked past its t0 and grows (scale) as it gets wetter; level is how deep
// it is. The renderer draws the very same shapes.
function makePatches(cfg) {
  const out = [], R = Math.random;
  const blob = (kind, x, y, rx, ry, t0) => {
    const parts = [[0, 0, rx, ry]];
    for (let i = 0, n = 2 + Math.floor(R() * 3); i < n; i++) {
      const a = R() * Math.PI * 2;
      parts.push([Math.cos(a) * rx * 0.6, Math.sin(a) * ry * 0.6, rx * (0.4 + R() * 0.4), ry * (0.45 + R() * 0.4)]);
    }
    const extX = Math.max(...parts.map(q => Math.abs(q[0]) + q[2])), extY = Math.max(...parts.map(q => Math.abs(q[1]) + q[3]));
    // kept on the pitch: water inside the lines, mud no more than a stud's length over the goal line
    const m = kind === 'water' ? 3 : -4;
    if (kind === 'water') x = clamp(x, extX + m, W - extX - m);
    y = clamp(y, extY + m, L - extY - m);
    out.push({ kind, x, y, parts, t0, ext: Math.max(extX, extY), level: 0, scale: 0, seed: Math.floor(R() * 1e9) });
  };
  // mud where the boots wear the grass away: both goalmouths, the centre circle, the penalty spots
  const MUD = [[W / 2, 24, 36, 15], [W / 2, L - 24, 36, 15], [W / 2, L / 2, 32, 22], [W / 2, SPOT_D + 6, 20, 12], [W / 2, L - SPOT_D - 6, 20, 12]];
  for (let i = 0; i < cfg.mud && i < MUD.length; i++) {
    const [x, y, rx, ry] = MUD[i];
    blob('mud', x + (R() - 0.5) * 12, y + (R() - 0.5) * 6, rx * (0.8 + R() * 0.4), ry * (0.8 + R() * 0.4), i < 2 ? 0 : 0.1 + i * 0.08);
  }
  // water sits in the worn goalmouths, down the flanks and in the odd hollow anywhere
  for (let i = 0; i < cfg.puddles; i++) {
    const z = R(); let x, y;
    if (z < 0.3) { x = W / 2 + (R() - 0.5) * BOX_W * 0.8; y = R() < 0.5 ? 8 + R() * BOX_D : L - 8 - R() * BOX_D; }
    else if (z < 0.6) { x = R() < 0.5 ? 14 + R() * 60 : W - 14 - R() * 60; y = 30 + R() * (L - 60); }
    else { x = 30 + R() * (W - 60); y = 30 + R() * (L - 60); }
    const r = (7 + R() * 11) * (cfg.puddles > 8 ? 1.35 : 1);   // a storm's are bigger
    blob('water', x, y, r * (1 + R() * 0.6), r * (0.6 + R() * 0.4), 0.2 + R() * 0.6);
  }
  return out;
}
// how wet the pitch has got so far, and the patches with it
function soakPatches() {
  const w = G.weather, c = w.cfg;
  const prog = clamp(((G.half - 1) * G.halfLen + G.time) / (2 * G.halfLen), 0, 1);
  w.soak = c.soak[0] + (c.soak[1] - c.soak[0]) * prog;
  for (const pt of w.patches) {
    // mud is there from the start and spreads; water only collects once the pitch is soaked past t0
    pt.level = pt.kind === 'mud' ? clamp(0.4 + (w.soak - pt.t0) * 1.2, 0, 1) : clamp((w.soak - pt.t0) / 0.35, 0, 1);
    pt.scale = pt.level > 0 ? 0.35 + 0.65 * pt.level : 0;
  }
}
// water and mud underfoot at (x, y), 0..1 each, left in SURF_W and SURF_M (no allocation: it runs for every
// player every step)
let SURF_W = 0, SURF_M = 0;
function surfaceAt(x, y) {
  SURF_W = 0; SURF_M = 0;
  const pts = G.weather.patches;
  for (let i = 0; i < pts.length; i++) {
    const pt = pts[i], s = pt.scale;
    if (s <= 0) continue;
    const dx = x - pt.x, dy = y - pt.y;
    if (Math.abs(dx) > pt.ext * s || Math.abs(dy) > pt.ext * s) continue;
    let q = 9;
    for (const [ox, oy, rx, ry] of pt.parts) { const u = (dx - ox * s) / (rx * s), v = (dy - oy * s) / (ry * s); q = Math.min(q, u * u + v * v); }
    if (q >= 1) continue;
    const d = pt.level * Math.min(1, (1 - q) * 2.5);   // shallow at the edge
    if (pt.kind === 'water') SURF_W = Math.max(SURF_W, d); else SURF_M = Math.max(SURF_M, d);
  }
}
// the deepest water along a ground pass from a to b (the CPU chips it over a puddle rather than see it die)
function waterOnPath(ax, ay, bx, by) {
  if (!G.weather.patches.length) return 0;
  let m = 0;
  for (let i = 1; i <= 10; i++) { surfaceAt(ax + (bx - ax) * i / 11, ay + (by - ay) * i / 11); m = Math.max(m, SURF_W); }
  return m;
}
// the sky through the match: showers come and go, the wind gusts, lightning now and then
function updateWeather(dt) {
  const w = G.weather, c = w.cfg, t = G.clock;
  w.patchT -= dt;
  if (w.patchT <= 0) { w.patchT = 0.5; soakPatches(); }
  if (c.rain) w.rain = clamp(c.rain * (0.8 + 0.2 * Math.sin(t * 0.05 + w.ph) + 0.12 * Math.sin(t * 0.23 + w.ph * 2)), 0.08, 1);
  if (c.wind) {
    const g = clamp(0.7 + 0.25 * Math.sin(t * 0.21 + w.ph) + 0.35 * Math.max(0, Math.sin(t * 0.83 + w.ph * 3)), 0.3, 1.4);
    w.gust = g; w.wx = w.dirX * c.wind * g; w.wy = w.dirY * c.wind * g;
  }
  if (c.bolts && t > w.boltT) { w.boltT = t + rand(8, 26); emit('lightning', { near: Math.random() }); }
}
function newWeather(kind, venue) {
  const v = venue || VENUES.estadio, base = WEATHER[kind];
  const cfg = v.mud === 1 ? base : Object.assign({}, base, { mud: Math.round(base.mud * v.mud + (base.wet >= 0.4 ? v.mud - 1 : 0)) });
  const a = Math.random() * Math.PI * 2, wet = cfg.wet;
  const w = { kind, cfg, wet, rain: cfg.rain, soak: cfg.soak[0], patches: makePatches(cfg), patchT: 0,
    dirX: Math.cos(a), dirY: Math.sin(a), wx: 0, wy: 0, gust: 1, ph: Math.random() * 6, boltT: rand(3, 9),
    // what the wet does to the game, worked out once
    fric: GROUND_FRICTION * (1 - 0.22 * wet) * v.fric, // wet grass: the ball skids on (and the venue's ground)
    rebound: Math.max(0.2, 0.45 - 0.12 * wet + v.bounce), skid: 0.88 + 0.07 * wet, // lower bounce, keeps its pace off the turf
    grip: wet >= 0.3 ? 40 - 25 * wet : 0,               // how quickly a player can change velocity (0: at once)
    slip: wet >= 0.3 ? 0.4 * wet * wet : 0,             // chance a second of hard turning at speed has him over
    slideFric: 2.2 - 0.9 * wet,                          // slides skate on
    hands: 1 - 0.2 * wet,                                // the keeper's grip on a wet ball
    touch: 1 - 0.3 * wet,                                // a fast ball off a wet surface is harder to kill
    passPace: Math.sqrt(1 - 0.22 * wet) };               // passes are played softer, as they skid on
  return w;
}

function newBall() {
  return { x: W / 2, y: L / 2, z: 0, vx: 0, vy: 0, vz: 0, spin: 0, owner: null, lastTouch: null,
    noTouchP: null, noTouchT: 0, flightT: 0, stealCD: 0, target: null, passer: null, after: null, inNet: 0, roll: 0, indirect: null };
}

function newMatch(homeDef, awayDef, opts) {
  opts = opts || {};
  const A = makeTeam(homeDef, -1), B = makeTeam(awayDef, 1);
  if (kitClash(A.kit, B.kit)) {   // colour clash: the away side changes, or failing that the home side
    const alt = (t, def) => def.kit2 && Object.assign({}, t.kit, { stripes: undefined }, def.kit2);
    const b2 = alt(B, awayDef), a2 = alt(A, homeDef);
    if (b2 && !kitClash(A.kit, b2)) B.kit = b2;
    else if (a2 && !kitClash(a2, B.kit)) A.kit = a2;
    else if (b2) B.kit = b2;
  }
  A.opp = B; B.opp = A;
  G = { teams: [A, B], ball: newBall(), state: 'setpiece', sp: null, half: 1, time: 0,
    halfLen: (opts.halfMinutes || 3) * 60, stateT: 0, events: [], humans: [], clock: 0,
    firstKick: A, goals: [], lastGoal: null,
    foul: null, adv: null, offside: null, pen: null, pendingCards: [], cardShow: null, offPitch: [] };
  const vk = pickVenue(opts.venue), v = VENUES[vk];
  G.venue = Object.assign({ kind: vk }, v, { slope: v.slope * (Math.random() < 0.5 ? -1 : 1) });   // (downhill to the left or the right)
  G.weather = newWeather(pickWeather(opts.weather), v); soakPatches();
  if (opts.p1 !== false) addHuman(A, 'p1');
  if (opts.p2) addHuman(B, 'p2');
  G.diff = DIFFICULTY[opts.difficulty] || DIFFICULTY.normal;
  for (const t of G.teams) for (const p of t.players) {
    // today's form, in goal: a reliable keeper is much the same every match, an erratic one has his days
    const z = (Math.random() + Math.random() + Math.random() - 1.5) * 2;   // roughly normal, -3..3
    p.gkForm = clamp(1 + z * (100 - p.st.consistency) / 100 * 0.1, 0.75, 1.15);
    if (vsHuman(t)) { p.speed *= G.diff.cpuSpeed; p.st.keeping = clamp(p.st.keeping + (p.role === 'GK' ? G.diff.cpuKeeper : 0), 10, 99); }
    if (t.human && p.role === 'GK') p.st.keeping = clamp(p.st.keeping + G.diff.humanKeeper, 10, 99);
  }
  setupKickoff(A);
  return G;
}

// play has stopped: a shot being wound up, a charge or a queued first-time ball mustn't go off at the restart
function resetHumans() { for (const h of G.humans) { h.charging = false; h.shotT = 0; h.queue = null; h.pk = null; } }
function addHuman(team, src) {
  const h = { team, src, player: null, prev: {}, charging: false, fireT: 0, tackleCD: 0,
    queue: null, lockT: 0, shotT: 0, shotPw: 0, shotLow: false, inp: { dx: 0, dy: 0, held: {}, down: {} } };
  team.human = h; G.humans.push(h);
}

// ---------- geometry helpers ----------
const ownGoalY = t => (t.dir === -1 ? L : 0);
const oppGoalY = t => (t.dir === -1 ? 0 : L);
function toWorld(t, fx, fy) { return t.dir === -1 ? { x: fx * W, y: L - fy * L } : { x: (1 - fx) * W, y: fy * L }; }
function toLocal(t, x, y) { return t.dir === -1 ? { fx: x / W, fy: 1 - y / L } : { fx: 1 - x / W, fy: y / L }; }
function inOwnBox(t, x, y) {
  return Math.abs(x - W / 2) < BOX_W / 2 && (t.dir === -1 ? y > L - BOX_D && y < L + 6 : y < BOX_D && y > -6);
}
function possTeam() { const b = G.ball; return b.owner ? b.owner.team : b.lastTouch ? b.lastTouch.team : null; }
function nearestTo(list, pt) { let best = null, bd = 1e9; for (const p of list) { const d = dist(p, pt); if (d < bd) { bd = d; best = p; } } return best; }
function predictBall(t) {
  const b = G.ball; const k = b.z > 0.5 ? AIR_FRICTION : G.weather.fric;
  const f = (1 - Math.exp(-k * t)) / k;
  return { x: b.x + b.vx * f, y: b.y + b.vy * f };
}
function minute() {
  const m = Math.floor(((G.half - 1) * G.halfLen + G.time) / G.halfLen * 45);
  return Math.min(G.half * 45, m);
}

function homePos(p) {
  const t = p.team, b = G.ball;
  if (p.role === 'GK') return toWorld(t, 0.5, 0.03);
  let bx = b.x, by = b.y;
  if (G.state === 'goal' || G.state === 'halftime' || G.state === 'fulltime') { bx = W / 2; by = L / 2; }
  if (G.state === 'out' && G.pending) { bx = G.pending[2]; by = G.pending[3]; }
  const [hx, hy] = t.form[p.idx];
  const bl = toLocal(t, bx, by);
  const att = possTeam() === t, s = sty(t);
  let fy = 0.452 + (hy - 0.42) * 0.9 + (bl.fy - 0.5) * 0.3 + (att ? 0.08 + s.depth : -0.04 + s.line);
  let fx = hx + (bl.fx - 0.5) * 0.35 + Math.sin(G.clock * 0.7 + p.idx * 1.9) * 0.015;
  if (!att && p.role === 'DF') fy = Math.min(fy, bl.fy - 0.03);
  if (!att && highFw(p)) fy = Math.max(fy, 0.5);
  return toWorld(t, clamp(fx, 0.04, 0.96), clamp(fy, 0.05, 0.93));
}

// ---------- team shape: moving into space, triangles, compact blocks ----------
// In possession: the two or three team-mates nearest the ball take up triangle points around the carrier
// (forward-left, forward-right, and a safe ball behind), each hunting the spot near it with the most
// room and a clear passing lane. Everyone else holds a stretched shape (width and depth) and drifts into
// pockets of space; forwards play on the shoulder of the last defender and now and then run in behind.
// Out of possession: the team squeezes into a compact block between the ball and its goal, shifted to
// the ball side, and picks up the opponents in its zones goal-side.
// How well the CPU does this against a human is G.diff.shape / G.diff.support (easy mode is sloppy).
const SHAPE_EVAL = 0.4;
const lerpPt = (a, b, k) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });
function roomAt(t, x, y, cap) { let m = cap; for (const o of t.opp.players) m = Math.min(m, Math.hypot(o.x - x, o.y - y)); return m; }
function laneAt(t, ax, ay, bx, by, cap) { let m = cap; for (const o of t.opp.players) m = Math.min(m, segDist(o.x, o.y, ax, ay, bx, by)); return m; }
const TUNE = { support: 1, shape: 1, lead: 0.12, runLead: 0.2, autoHuman: false, humanLead: 0.4 };   // autoHuman: the human's man plays as AI (difficulty tests)   // test hook for the headless benchmark (Sim.TUNE)
const shapeSkill = (t, k) => (vsHuman(t) ? G.diff[k] : 1) * TUNE[k];
// furthest-back outfield opponent, in this team's attacking direction
function lastLine(t) { let y = null; for (const o of t.opp.players) if (o.role !== 'GK') { const v = o.y * t.dir; if (y === null || v > y) y = v; } return y * t.dir; }

// the triangle points around the carrier, and who takes them (re-picked twice a second, so it's stable)
function assignSupport(t, c) {
  if (G.clock < (t._supT || 0) && t._supC === c) return;
  t._supT = G.clock + 0.5; t._supC = c;
  for (const q of t.players) q._slot = null;
  const inside = c.x < W / 2 ? 1 : -1;
  const r = sty(t).supR;
  const slots = [{ ang: -56, r }, { ang: 56, r }, { ang: 180 - 40 * inside, r: r * 0.8 }].map(sl => Object.assign(sl, slotPt(t, c, sl)));
  const free = t.players.filter(q => q !== c && q.role !== 'GK' && q.state === 'ok');
  for (const sl of slots) {
    let best = null, bd = 1e9;
    for (const q of free) { const d = Math.hypot(q.x - sl.x, q.y - sl.y) + (q.role === 'DF' && (sl.y - c.y) * t.dir > 0 ? 25 : 0); if (d < bd) { bd = d; best = q; } }
    if (best && bd < ps(140)) { best._slot = sl; free.splice(free.indexOf(best), 1); }
  }
}
// a triangle point relative to the carrier, leading his run (so the triangle moves with him)
function slotPt(t, c, sl) {
  const a = sl.ang * Math.PI / 180, cx = c.x + c.vx * 0.4, cy = c.y + c.vy * 0.4;
  return { x: clamp(cx + Math.sin(a) * sl.r, 12, W - 12), y: clamp(cy + Math.cos(a) * sl.r * t.dir, 12, L - 12) };
}
// best spot near `ideal` for receiving: room from opponents, a clear lane from the ball, not crowding team-mates
function findSpace(p, ideal, from, radius, laneW) {
  const t = p.team, sp = sty(t).spacing * 1.3;
  let best = ideal, bs = -1e9;
  const cands = [];
  for (let r = 0; r <= radius; r += radius / 2) for (let k = 0; k < (r ? 8 : 1); k++) {
    const a = k * Math.PI / 4 + (p.idx * 0.7);
    cands.push([ideal.x + Math.cos(a) * r, ideal.y + Math.sin(a) * r, 0]);
  }
  if (p._spot && Math.hypot(p._spot.x - ideal.x, p._spot.y - ideal.y) < radius + 8) cands.push([p._spot.x, p._spot.y, ps(7)]);   // stay put unless clearly better
  for (const [cx, cy, bonus] of cands) {
    const x = clamp(cx, 8, W - 8), y = clamp(cy, 8, L - 8);
    let sc = bonus + roomAt(t, x, y, ps(40)) - Math.hypot(x - ideal.x, y - ideal.y) * 0.35;
    if (from && laneW) sc += laneAt(t, from.x, from.y, x, y, ps(16)) * laneW;
    for (const m of t.players) if (m !== p && m.role !== 'GK') {   // keep apart: from team-mates, and from where they're heading
      const d = Math.hypot(m.x - x, m.y - y); if (d < sp) sc -= (sp - d) * 1.3;
      if (m._spot) { const e = Math.hypot(m._spot.x - x, m._spot.y - y); if (e < sp * 0.9) sc -= (sp * 0.9 - e) * 1.0; }
    }
    if (sc > bs) { bs = sc; best = { x, y }; }
  }
  return best;
}
function attackSpot(p) {
  const t = p.team, b = G.ball, c = b.owner || b.target || null;
  const sk = shapeSkill(t, 'support');
  const home = homePos(p);
  // stretch the pitch: hold the width (wide men near the touchline) and the depth, barely drifting to the ball
  const [hx, hy] = t.form[p.idx], bl = toLocal(t, b.x, b.y), s = sty(t), ctr = countering(t);
  // relational play leaves one man wide on the far side for the switch
  const far = s.farOutlet && p.role === 'FW' && (hx - 0.5) * (bl.fx - 0.5) < 0 && Math.abs(hx - 0.5) > 0.2;
  const wid = far ? Math.max(s.width, 1.6) : s.width, pull = far ? 0 : s.ballPull;
  let fy = 0.5045 + (hy - 0.42) * 1.08 + (bl.fy - 0.5) * 0.27 + s.depth + (p.role === 'DF' ? s.overlap : 0) + (ctr && p.role !== 'DF' ? 0.08 : 0);
  const bw = toWorld(t, clamp(0.5 + (hx - 0.5) * wid + (bl.fx - 0.5) * pull, 0.05, 0.95), clamp(fy, 0.06, 0.9));
  let base = { x: bw.x, y: bw.y };
  if (s.gather && !far && p.role !== 'DF') base = lerpPt(base, b, s.gather);
  if (p.role === 'DF' && s.restD) {   // rest defence: tuck in goal-side of anyone they've left up front
    let o = null, od = ps(90);
    for (const q of t.opp.players) if (q.role !== 'GK' && (q.y - base.y) * t.dir < ps(30)) { const d = Math.hypot(q.x - base.x, q.y - base.y); if (d < od) { od = d; o = q; } }
    if (o) base = lerpPt(base, { x: o.x + (W / 2 - o.x) * 0.1, y: o.y - t.dir * ps(10 + 22 * s.restD) }, Math.min(1, s.restD));
  }
  if (p.role === 'FW') {   // on the shoulder of the last defender, now and then running in behind (always, on the counter)
    const line = lastLine(t), run = (ctr || ((G.clock * 0.3 + p.idx * 0.53) % 1) < 0.4) && c && (c.y - line) * t.dir > -ps(170);
    const lim = line + t.dir * (run ? ps(22) : -4);   // hold onside, then go
    if ((base.y - lim) * t.dir > 0) base.y = lim;
    if (run) base.y = lim;
    p._run = run;
  } else p._run = false;
  let spot;
  if (p._slot && c && c !== p) spot = findSpace(p, slotPt(t, c, p._slot), c, ps(18), 1.5);
  else spot = findSpace(p, base, c, ps(14), 0.5);
  return lerpPt(home, spot, sk);
}
// zonal marking assignments for the defending team (re-picked twice a second)
function assignMarks(t) {
  if (sty(t).manMark) return assignMen(t);
  if (G.clock < (t._markT || 0)) return;
  t._markT = G.clock + 0.5;
  const b = G.ball, carrier = b.owner;
  const opps = t.opp.players.filter(o => o.role !== 'GK' && o !== carrier);
  const mine = t.players.filter(q => q.role !== 'GK' && !highFw(q));
  for (const q of mine) q._mark = null;
  const pairs = [];
  for (const q of mine) { const z = defendZone(q); for (const o of opps) { const d = Math.hypot(o.x - z.x, o.y - z.y); if (d < ps(50)) pairs.push([d, q, o]); } }
  pairs.sort((a, c) => a[0] - c[0]);
  const taken = new Set();
  for (const [, q, o] of pairs) if (!q._mark && !taken.has(o)) { q._mark = o; taken.add(o); }
}
// man-to-man: when the ball is lost everyone picks up the nearest free opponent, and sticks with him
// for the whole spell out of possession (so beating your man leaves nobody covering)
function assignMen(t) {
  const mine = t.players.filter(q => q.role !== 'GK' && q.role && !q._mark);
  if (!mine.length) return;
  const taken = new Set(t.players.map(q => q._mark).filter(Boolean));
  const opps = t.opp.players.filter(o => o.role !== 'GK' && !taken.has(o));
  const pairs = [];
  for (const q of mine) for (const o of opps) pairs.push([dist(q, o) + ((o.y - q.y) * t.dir > 0 ? 15 : 0), q, o]);
  pairs.sort((a, c) => a[0] - c[0]);
  for (const [, q, o] of pairs) if (!q._mark && !taken.has(o)) { q._mark = o; taken.add(o); }
}
// the compact block: between the ball and our goal, squeezed toward the ball side
function defendZone(p) {
  const t = p.team, b = G.ball, [hx, hy] = t.form[p.idx], bl = toLocal(t, b.x, b.y), s = sty(t);
  const mid = clamp(0.38 + (bl.fy - 0.5) * 0.7 + s.line, 0.14 + Math.min(0, s.line) * 0.3, 0.6 + s.line * 2.5);
  let fy = mid + (hy - 0.42) * s.block * 1.5;
  if (p.role === 'DF') fy = Math.min(fy, bl.fy - 0.04);
  let fx = 0.5 + (hx - 0.5) * s.compact + (bl.fx - 0.5) * s.shift;
  if (highFw(p)) { fy = Math.max(fy, 0.52); fx = 0.5 + (hx - 0.5) * 0.7; }   // the out-ball: kept up, saving his legs
  return toWorld(t, clamp(fx, 0.06, 0.94), clamp(fy, 0.05, 0.9));
}
function defendSpot(p) {
  const t = p.team, b = G.ball, sk = shapeSkill(t, 'shape');
  p._run = false;
  let spot = defendZone(p);
  const o = p._mark;
  if (o) {   // goal-side of the man, a touch toward the ball to cut the lane
    const gy = ownGoalY(t), [gx1, gy1] = norm(W / 2 - o.x, gy - o.y), [bx1, by1] = norm(b.x - o.x, b.y - o.y);
    const tight = sty(t).manMark ? 7 : 12;
    const m = { x: o.x + gx1 * tight + bx1 * 4, y: o.y + gy1 * tight + by1 * 4 };
    spot = lerpPt(spot, m, sty(t).manMark ? 0.92 : 0.45);
  }
  return lerpPt(homePos(p), spot, sk);
}
// where an off-the-ball player wants to be, re-thought a few times a second (slower on easy)
function shapeSpot(p) {
  const t = p.team, att = possTeam() === t && G.ball.owner !== null ? true : possTeam() === t;
  const sk = shapeSkill(t, att ? 'support' : 'shape');
  // the ball changing hands: good decision-makers react almost at once, poor ones a beat late
  if (att !== p._attSeen) { p._attSeen = att; p._attAt = G.clock; }
  const switched = p._spotAtt !== att && G.clock - p._attAt >= 0.25 * muddle(p);
  if (!p._spot || G.clock >= p._spotT || switched) {
    p._spot = att ? attackSpot(p) : defendSpot(p);
    p._spotAtt = att;
    p._spotT = G.clock + SHAPE_EVAL * (sk < 0.5 ? 1.5 : 1) * (0.75 + 0.55 * muddle(p)) + (p.idx % 4) * 0.05;
  }
  return p._spot;
}

// ---------- kicking ----------
function kick(p, ux, uy, spd, vz, spin) {
  const b = G.ball, spT = G.state === 'setpiece' ? G.sp.type : null;
  // offside is judged the moment a team-mate plays it (not from throw-ins, corners, goal kicks or kick-offs)
  if (G.state === 'play' || spT === 'freekick') offsideSnapshot(p); else G.offside = null;
  if (spT === 'penalty' && G.pen) G.pen.kicked = G.clock;
  if (spT === 'freekick' && G.sp.wallSpots && vz > 60) for (const q of G.sp.wallSpots.keys()) q.jump = 0.35;   // the wall jumps
  b.indirect = spT === 'freekick' && G.sp.indirect ? p : null;   // can't go straight in: someone else has to touch it first
  b.owner = null; b.vx = ux * spd; b.vy = uy * spd; b.vz = vz; b.z = Math.max(b.z, 0.1);
  b.spin = spin || 0; b.lastTouch = p; b.noTouchP = p; b.noTouchT = 0.25; b.after = null; b.flightT = 0.09; b.target = null; b.passer = null;
  p.fx = ux; p.fy = uy; p.kickAnim = 0.2;
  if (G.state === 'setpiece') { G.state = 'play'; G.sp = null; }
  emit('kick', spd);
}

// Lead the receiver a little (he comes to meet the ball once it's played); a runner gets it in front of him.
function passTo(p, m, lofted) {
  const lead = m._run ? TUNE.runLead : TUNE.lead;
  let tx = m.x + m.vx * lead, ty = m.y + m.vy * lead;
  let dx = tx - p.x, dy = ty - p.y; const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
  [dx, dy] = rot(dx, dy, (1 - p.st.passing / 100) * 0.18 * rand(-1, 1) * (vsHuman(p.team) ? G.diff.cpuPassErr : 1) * (1 + G.weather.wet) + (vsHuman(p.team) ? G.diff.cpuPassMiss * rand(-1, 1) : 0));
  G._passing = true;
  if (!lofted && d > 30 && waterOnPath(p.x, p.y, p.x + dx * d, p.y + dy * d) > 0.3) lofted = true;   // a ground ball would die in the puddle
  if (lofted || d > ps(170)) { const vh = loftSpeed(d); kick(p, dx, dy, vh, GRAV * (d / vh) / 2); }
  else kick(p, dx, dy, passSpeed(d), 0);
  G._passing = false;
  notePass(p, m, lofted || d > ps(170));
}
function notePass(p, m, long) {
  const t = p.team, b = G.ball;
  b.target = m; b.passer = p; p._passTo = m; p._passT = G.clock;
  ST(t, 'passes'); if (long) ST(t, 'long');
  const prog = (m.y - p.y) * t.dir;
  if (prog > ps(25)) ST(t, 'fwd'); else if (prog < -ps(15)) ST(t, 'back');
}

// Firm enough to arrive before defenders close in, still controllable.
const passSpeed = d => clamp(d / PS * 1.5 + 60, 110, 360) * PACE * G.weather.passPace;
// a lofted ball over distance d: faster than PACE alone, so long balls don't hang forever on the bigger pitch
const loftSpeed = (d, base = 130, k = 0.4) => (base + k * d / PS) * PACE * LOFT;

// Earliest point on the ball's path this player can reach in time.
function interceptPoint(p) {
  const b = G.ball;
  let last = b;
  for (let t = 0.05; t <= 2.5; t += 0.05) {
    const q = predictBall(t);
    // a lofted ball can only be met at feet height (once it has come down)
    if (b.z + b.vz * t - GRAV * t * t / 2 > 6) { last = q; continue; }
    if (Math.hypot(q.x - p.x, q.y - p.y) / p.speed <= t + 0.05) return q;
    last = q;
  }
  return last;
}

// Throw-in: released from above the head, a step inside the touchline.
function throwBall(p, ux, uy, spd, vz) {
  const b = G.ball; G.offside = null;
  b.x = clamp(p.x + ux * 6, 1, W - 1); b.y = p.y + uy * 6; b.z = 17;
  b.owner = null; b.vx = ux * spd; b.vy = uy * spd; b.vz = vz;
  b.spin = 0; b.lastTouch = p; b.noTouchP = p; b.noTouchT = 0.3; b.after = null; b.flightT = 0.12; b.target = null; b.indirect = null;
  p.fx = ux; p.fy = uy; p.kickAnim = 0.22;
  if (G.state === 'setpiece') { G.state = 'play'; G.sp = null; }
  emit('throwin', spd);
}
const throwSpeed = d => clamp(d / PS * 0.95 + 10, 60, 190) * PACE;
function throwTo(p, m) {
  const d = dist(p, m); const [ux, uy] = norm(m.x + m.vx * 0.4 - p.x, m.y + m.vy * 0.4 - p.y);
  throwBall(p, ux, uy, throwSpeed(d), 28);
  G.ball.target = m;
}

// forced: the possession clock has run out, so value going forward over keeping it
function bestPass(p, forced) {
  const t = p.team, s = sty(t), ctr = countering(t); let best = null;
  const wProg = s.prog * (ctr ? 1.8 : 1) + (forced ? 0.8 : 0) + (toLocal(t, p.x, p.y).fy > 0.62 ? s.finalProg : 0), wSafe = forced ? 0.4 : s.safe;
  const longB = s.longBias + (ctr ? s.counterLong : 0), line = lastLine(t), gy = oppGoalY(t);
  const offL = secondLast(t), ballD = p.y * t.dir;
  for (const m of t.players) {
    if (m === p || m.role === 'GK' || m.state !== 'ok') continue;
    if (inOffsidePos(m, offL, ballD) && Math.random() < 1 - 0.06 * muddle(p)) continue;   // nearly always spots a team-mate offside
    const d = dist(p, m);
    if (d < ps(24) || d > s.range + ps(ctr ? 60 : 0)) continue;
    const prog = (m.y - p.y) * t.dir / PS;   // scored in PS = 1 units, against the body-sized open/lane terms
    let open = 60, blocked = false;
    for (const o of t.opp.players) {
      open = Math.min(open, dist(o, m));
      if (!blocked && segDist(o.x, o.y, p.x, p.y, m.x, m.y) < 11) blocked = true;
    }
    const lane = laneAt(t, p.x, p.y, m.x, m.y, 24);
    let score = prog * wProg + (open + lane * 0.6) * wSafe - d / PS * 0.08 - (blocked ? 30 : 0) - 32 + (m._slot ? 6 : 0) + (m._run ? s.through : 0);
    if (prog < 0) score += prog * (s.backPen + (ctr ? 0.5 : 0));
    if (longB && d > ps(140) && (m.role === 'FW' || m._run)) score += longB;
    if (s.switchBias && Math.abs(m.x - p.x) > W * 0.4) score += s.switchBias;
    if (s.crossBias > 0.3 && Math.abs(m.x - W / 2) > W * 0.28 && Math.abs(gy - m.y) < ps(135 + s.crossBias * 240)) score += s.crossBias * 30;   // find the wide man to cross
    if (m._run && (m.y - line) * t.dir > -4) score += 8;
    if (Math.abs(m.x - W / 2) < ps(70) && Math.abs(gy - m.y) < ps(115) && Math.abs(gy - m.y) < Math.abs(gy - p.y) + ps(30)) score += s.boxPass;   // in behind the last man: hard to find, deadly when it lands
    score += rand(-22, 22) * muddle(p);   // a poor decision-maker misjudges which ball is on
    if (!best || score > best.score) best = { mate: m, score, blocked, d };
  }
  return best;
}

function cpuShoot(p) {
  const t = p.team, gy = oppGoalY(t), k = t.opp.players[0], s = sty(t);
  const far = Math.hypot(W / 2 - p.x, gy - p.y) > ps(110);   // long shots: hit harder and wilder by some styles
  let side = k.x < W / 2 ? 1 : -1; if (Math.random() < 0.25) side = -side;
  // aims for a side, not always right in the corner: the better the shooter, the tighter to the post
  const tx = W / 2 + side * (GOAL_W / 2 - rand(3, 8 + (100 - p.st.shooting) * 0.25));
  let [ux, uy] = norm(tx - p.x, gy - p.y);
  [ux, uy] = rot(ux, uy, (1 - p.st.shooting / 100) * 0.22 * rand(-1, 1) * (vsHuman(t) ? G.diff.cpuShotErr : 1) + (vsHuman(t) ? G.diff.cpuShotMiss * rand(-1, 1) : 0));
  const spd = (210 + p.st.shooting * 0.9 + rand(-20, 20)) * PACE;
  // the lift it was always struck with (rand 12-50 at PS = 1), re-aimed so it's at the same height at the goal
  const D = Math.hypot(tx - p.x, gy - p.y), T1 = D / PS / (spd / PACE), T = D / spd;
  const z1 = rand(12, 50) * T1 - GRAV / 2 * T1 * T1;   // (below 0: it has bounced by then)
  kick(p, ux, uy, spd, (z1 + GRAV / 2 * T * T) / T, rand(-30, 30));
  noteShot(p);
}
function noteShot(p) {
  const t = p.team;
  ST(t, 'shots'); if (Math.hypot(W / 2 - p.x, oppGoalY(t) - p.y) > ps(110)) ST(t, 'longShots');
  if (countering(t)) ST(t, 'cShots');
  emit('shot');
}
// a ball into the box from out wide
function cpuCross(p) {
  const t = p.team, tx = W / 2 + ps(rand(-35, 35)), ty = oppGoalY(t) - t.dir * ps(rand(28, 70));
  const d = Math.hypot(tx - p.x, ty - p.y), [ux, uy] = norm(tx - p.x, ty - p.y), vh = loftSpeed(d, 120, 0.35);
  kick(p, ux, uy, vh, GRAV * (d / vh) / 2, rand(-50, 50));
  ST(t, 'crosses');
}
// step-over, flick or nutmeg on the man in the way: he's left standing, or the ball squirts loose
function trySkill(p, o) {
  const t = p.team, s = sty(t), b = G.ball;
  const pc = clamp(0.38 + (p.st.pace * 0.5 + p.st.dribbling * 1.5) / 400 - o.st.tackling / 260, 0.15, 0.85);
  ST(t, 'skills');
  if (Math.random() < pc) {
    o.stun = 0.75;
    const side = Math.sign((o.x - p.x) * p.fy - (o.y - p.y) * p.fx) || 1;
    [p.fx, p.fy] = rot(p.fx, p.fy, -side * 0.7);
    ST(t, 'skillOk'); emit('skill', p);
  } else {
    const [ux, uy] = norm(o.x - p.x, o.y - p.y);
    Object.assign(b, { owner: null, vx: ux * 70 + rand(-30, 30), vy: uy * 70 + rand(-30, 30), vz: rand(5, 25),
      lastTouch: p, noTouchP: p, noTouchT: 0.35, after: null, target: null, passer: null });
    p.stun = 0.45;
  }
  p.think = rand(0.3, 0.5);
}

function aiHeaderDir(p) {
  const t = p.team, gy = oppGoalY(t);
  if (Math.hypot(W / 2 - p.x, gy - p.y) < ps(140)) return norm(W / 2 + rand(-15, 15) - p.x, gy - p.y);
  return norm(rand(-0.5, 0.5), t.dir);
}

// ---------- set pieces ----------
function startSetPiece(type, team, x, y, taker, fx, fy) {
  const b = G.ball;
  G.state = 'setpiece'; G.stateT = 0;
  if (!taker) taker = type === 'goalkick' ? team.players[0] : nearestTo(team.players.filter(p => p.role !== 'GK'), { x, y });
  if (fx === undefined) {
    if (type === 'throw') { fx = x <= 0 ? 1 : -1; fy = 0; }
    else if (type === 'corner') [fx, fy] = norm(W / 2 - x, (oppGoalY(team) - team.dir * SPOT_D) - y);
    else { fx = 0; fy = team.dir; }
  }
  G.sp = { type, team, x, y, t: 0, taker };
  G._ownT = team; team.progT = G.clock; team.progFy = toLocal(team, x, y).fy;
  Object.assign(b, { owner: taker, target: null, x, y, z: 0, vx: 0, vy: 0, vz: 0, spin: 0, after: null, inNet: 0, inCrowd: false, lastTouch: taker, noTouchP: null, indirect: null });
  const tp = takerSpot(G.sp, fx, fy);
  Object.assign(taker, { x: tp.x, y: tp.y, fx, fy, vx: 0, vy: 0, state: 'ok', stun: 0 });
  resetHumans();
  emit('setpiece', type);
}

// where the taker stands: just behind the ball, or for a dead-ball kick a step back and to the side (so the ball shows)
function takerSpot(sp, fx, fy) {
  const far = sp.type === 'freekick' || sp.type === 'penalty', back = far ? 9 : 5, side = far ? 3 : 0;
  return { x: sp.x - fx * back - fy * side, y: sp.y - fy * back + fx * side };
}

function setupKickoff(kt) {
  for (const t of G.teams) { t.counterT = 0; t.lostT = -99; t.chain = 0; }
  for (const t of G.teams) for (const p of t.players) {
    p._mark = null;
    const [hx, hy] = t.form[p.idx];
    const fy = p.role === 'GK' ? 0.03 : Math.min(hy * 0.8, t === kt ? 0.46 : 0.40);
    const w = toWorld(t, p.role === 'GK' ? 0.5 : hx, fy);   // (a stand-in keeper still has his outfield slot)
    Object.assign(p, { x: w.x, y: w.y, vx: 0, vy: 0, state: 'ok', stun: 0, fx: 0, fy: t.dir, holdT: 0 });
  }
  const fwd = kt.players.filter(q => q.role !== 'GK').sort((a, c) => kt.form[c.idx][1] - kt.form[a.idx][1]);
  const taker = fwd[0], mate = fwd[1] || fwd[0];
  mate.x = W / 2 - 16; mate.y = L / 2 - kt.dir * 4;
  const [fx, fy] = norm(mate.x - W / 2, mate.y - L / 2);
  G.ball.lastTouch = null;
  startSetPiece('kickoff', kt, W / 2, L / 2, taker, fx, fy);
  G.sp.mate = mate;
}

function cpuSetPiece(p) {
  const sp = G.sp, t = p.team;
  if (sp.type === 'penalty') { penaltyRun(p); return; }
  p.vx = p.vy = 0;
  if (cardBusy() || sp.t < (sp.type === 'kickoff' ? 0.9 : sp.type === 'freekick' ? 1.6 : 1.2)) return;
  if (sp.type === 'freekick') {   // the ref lets the wall form before he blows
    if (sp.wallSpots && sp.t < 4 && [...sp.wallSpots].some(([q, w]) => q.team.players.includes(q) && dist(q, w) > 6)) return;
    cpuFreeKick(p); return;
  }
  if (sp.type === 'kickoff') { passTo(p, sp.mate, false); return; }
  if (sp.type === 'corner') {
    const tx = W / 2 + ps(rand(-30, 30)), ty = oppGoalY(t) - t.dir * ps(rand(35, 75));
    const d = Math.hypot(tx - p.x, ty - p.y), [ux, uy] = norm(tx - p.x, ty - p.y);
    const vh = loftSpeed(d, 120, 0.35); kick(p, ux, uy, vh, GRAV * (d / vh) / 2, rand(-60, 60)); return;
  }
  if (sp.type === 'throw') {
    const c = bestPass(p);
    if (c && c.d < ps(150)) throwTo(p, c.mate); else throwBall(p, p.fx, p.fy, 140 * PACE, 40);
    return;
  }
  gkDistribute(p);
}

// Free kicks: shoot over or round the wall from range, whip it into the box from the final third, else play on.
function cpuFreeKick(p) {
  const t = p.team, gy = oppGoalY(t), d = Math.hypot(W / 2 - p.x, gy - p.y);
  if (p.role === 'GK') { gkDistribute(p); return; }
  if (!G.sp.indirect && d < ps(235) && Math.abs(p.x - W / 2) < d * 0.75) {
    const pr = (d < ps(165) ? 0.8 : d < ps(205) ? 0.55 : 0.3) * (sty(t).shootEager > 1.2 ? 1.25 : 1);
    if (Math.random() < pr) { fkShot(p); return; }
  }
  if (toLocal(t, p.x, p.y).fy > 0.62) { cpuCross(p); return; }
  const c = bestPass(p);
  if (c) passTo(p, c.mate, c.blocked || c.d > ps(140)); else kick(p, p.fx, p.fy, 200 * PACE, 40);
}
// aimed for a corner, flighted to come down under the bar, with a bit of curl
function fkShot(p) {
  const t = p.team, gy = oppGoalY(t), k = t.opp.players[0];
  const side = (k.x < W / 2 ? 1 : -1) * (Math.random() < 0.7 ? 1 : -1);
  const tx = W / 2 + side * (GOAL_W / 2 - rand(3, 9)), tz = rand(5, 17);
  const d = Math.hypot(tx - p.x, gy - p.y), vh = rand(230, 285) * (0.9 + p.st.shooting / 1000) * PACE, T = d / vh * (1 + AIR_FRICTION * d / vh / 2);
  let [ux, uy] = norm(tx - p.x, gy - p.y);
  [ux, uy] = rot(ux, uy, (1 - p.st.shooting / 100) * 0.16 * rand(-1, 1) * (vsHuman(t) ? G.diff.cpuShotErr : 1) + (vsHuman(t) ? G.diff.cpuShotMiss * rand(-1, 1) : 0));
  kick(p, ux, uy, vh, (tz + GRAV * T * T / 2) / T, rand(-40, 40));
  noteShot(p);
}
// Penalties: step back, pause, run up and pick a corner (now and then straight down the middle)
function penaltyRun(p) {
  const sp = G.sp, t = p.team, [ux, uy] = norm(W / 2 - sp.x, oppGoalY(t) - sp.y);
  if (cardBusy() || sp.t < 1.0) { if (walkTo(p, sp.x - ux * 16, sp.y - uy * 16, 0.45)) { p.fx = ux; p.fy = uy; } return; }
  if (sp.t < 1.6) { p.vx = p.vy = 0; p.fx = ux; p.fy = uy; return; }
  if (dist(p, G.ball) > 6) { moveTo(p, sp.x - ux * 3, sp.y - uy * 3, 0.7); return; }
  const gy = oppGoalY(t), gk = G.pen && G.pen.gk;
  let side = Math.random() < 0.5 ? -1 : 1;
  if (gk && gk.state === 'dive' && Math.abs(gk.vx) > 20 && Math.random() < 0.85) side = -Math.sign(gk.vx);   // he went early: the other way
  const tx = Math.random() < 0.1 ? W / 2 + rand(-6, 6) : W / 2 + side * (GOAL_W / 2 - rand(1, 10));   // (tight to the post: the odd one goes wide)
  let [dx, dy] = norm(tx - p.x, gy - p.y);
  [dx, dy] = rot(dx, dy, (1 - p.st.shooting / 100) * 0.12 * rand(-1, 1) * (vsHuman(t) ? G.diff.cpuShotErr : 1));
  kick(p, dx, dy, (250 + p.st.shooting * 0.6) * PACE, rand(20, 125) / PS * PACE, 0);
  noteShot(p);
}

function gkDistribute(p) {
  const t = p.team, s = sty(t), longGame = s.longBias > 20 || (countering(t) && s.counterLong);
  const c = bestPass(p);
  const shortP = longGame ? 0.1 : s.safe > 1.2 ? 0.9 : 0.5;   // positional teams play out from the back
  if (c && !c.blocked && c.d < ps(160) && Math.random() < shortP) { passTo(p, c.mate, false); return; }
  // (he looks up first: a man standing offside is left out, unless the keeper misreads it)
  const offL = secondLast(t), on = m => !inOffsidePos(m, offL, p.y * t.dir) || Math.random() < 0.05 * muddle(p);
  const fw = t.players.filter(m => m.role === 'FW' && on(m));
  if (longGame && fw.length) { passTo(p, fw[Math.floor(Math.random() * fw.length)], true); return; }
  let mates = t.players.filter(m => (m.role === 'FW' || m.role === 'MF') && on(m));
  if (!mates.length) mates = t.players.filter(m => m !== p);   // (everyone up front has been sent off)
  passTo(p, mates[Math.floor(Math.random() * mates.length)], true);
}

// ---------- player control ----------
function moveTo(p, tx, ty, frac) {
  const dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy);
  if (d < 2.5) { p.vx *= 0.7; p.vy *= 0.7; faceBall(p); return; }
  let s = pace(p) * frac * (p.stun > 0 ? 0.3 : 1);
  if (d < 16) s *= Math.max(0.3, d / 16);
  p.vx = dx / d * s; p.vy = dy / d * s; p.fx = dx / d; p.fy = dy / d;
}
// Walk to a spot and stay there. Unlike moveTo it has hysteresis: once arrived, a player only sets off
// again if pushed well away, so crowds of players standing about don't flicker between walking and
// standing. fx/fy: which way to face on arrival (default: keep facing).
function walkTo(p, tx, ty, frac, fx, fy) {
  const dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy);
  if (d < 1.5 || (p._arr && d < 6)) {
    p._arr = true; p.vx *= 0.6; p.vy *= 0.6; if (Math.hypot(p.vx, p.vy) < 4) p.vx = p.vy = 0;
    if (fx !== undefined) { p.fx = fx; p.fy = fy; }
    return true;
  }
  p._arr = false;
  const s = p.speed * frac * (d < 10 ? Math.max(0.4, d / 10) : 1);
  p.vx = dx / d * s; p.vy = dy / d * s; p.fx = dx / d; p.fy = dy / d;
  return false;
}
// pull a spot back to the edge of team t's penalty area
function outsideBox(t, h) {
  if (!inOwnBox(t, h.x, h.y)) return h;
  const gy = ownGoalY(t), edge = gy === 0 ? BOX_D + 6 : L - BOX_D - 6;
  return { x: h.x, y: edge };
}
function faceBall(p) { const b = G.ball; const [x, y] = norm(b.x - p.x, b.y - p.y); p.fx = x; p.fy = y; }

function startSlide(p) {
  p.state = 'slide'; p.stateT = 0.45; p.slideWon = false; p._slideFoul = false;
  p.vx = p.fx * p.speed * 1.9; p.vy = p.fy * p.speed * 1.9;
  emit('slide');
}

// ---------- human control ----------
// Buttons, in the FIFA layout (PlayStation / Xbox):
//   with the ball   pass = low pass (Cross/A), thru = through ball (Triangle/Y), lob = lob pass or cross (Square/X),
//                   shoot = shot, hold for power, double tap for a low one (Circle/B)
//   without it      hold pass = jockey (contain), shoot = standing tackle, lob = slide tackle, thru = keeper rushes out,
//                   sw = switch player (L1/LB), hold press = a team-mate presses too (R1/RB)
//   always          sprint (R2/RT); any kick button with the ball in the air nearby = header (pass/thru = headed pass)
const BUTTONS = ['pass', 'thru', 'shoot', 'lob', 'sw', 'press', 'sprint'];
const KICKS = ['pass', 'thru', 'lob', 'shoot'];
const SPRINT_DRAIN = 0.3, SPRINT_GAIN = 0.16;   // each player's legs: ~3 s of sprinting when fresh, ~6 s to refill
const SHOT_WINDUP = 0.16;   // the shot goes this long after the button is let go: a second tap in that time keeps it low
const LOB_CHARGE = 0.8;     // holding lob this long hits it as far as it goes

function humanControl(h, p, dt) {
  const b = G.ball, i = h.inp, dn = i.down;
  const sp = G.state === 'setpiece' ? G.sp : null;
  const isTaker = sp && sp.taker === p;
  if (G.pen && G.pen.gk === p) { humanPenKeeper(h, p, dt); return; }
  if (isTaker && sp.type === 'penalty') { humanPenalty(h, p, dt); return; }
  const inHands = p.role === 'GK' && b.owner === p && G.state === 'play';
  if (inHands && (p.holdT += dt) > 6) { gkDistribute(p); return; }   // six seconds and he has to let it go
  const aftertouching = b.after && b.after.h === h;
  const hasBall = b.owner === p;
  const mag = aftertouching ? 0 : Math.hypot(i.dx, i.dy);
  h.tackleCD = Math.max(0, h.tackleCD - dt);
  // sprint while the legs last; once empty, jog until they've partly recovered
  const sprinting = i.held.sprint && mag > 0.3 && !p.tired && !isTaker;
  if (sprinting) { p.energy = Math.max(0, p.energy - SPRINT_DRAIN * (1.5 - p.st.stamina / 100) * dt); p.sprintT = G.clock; if (p.energy <= 0) p.tired = true; }   // (recovery: updatePlayer)
  const o = b.owner;
  const contain = i.held.pass && o && o.team !== p.team && o.role !== 'GK' && G.state === 'play' && p.stun <= 0;
  if (contain) {   // jockey: stay goal-side of the carrier, close enough to nick it
    const [ux, uy] = norm(W / 2 - o.x, ownGoalY(p.team) - o.y);
    moveTo(p, o.x + o.vx * 0.25 + ux * 9, o.y + o.vy * 0.25 + uy * 9, sprinting ? 1.04 : 0.9);
  } else if (mag <= 0.3 && !b.owner && b.target === p && G.state === 'play') {
    const ip = interceptPoint(p); moveTo(p, ip.x, ip.y, 1);
  } else if (mag > 0.3 && G.diff.assistChase && !hasBall && G.state === 'play' && p.stun <= 0 && chaseLine(p, i)) {
    const c = chaseLine(p, i);
    moveTo(p, c.x, c.y, sprinting ? 1.06 : 0.95);
  } else if (mag > 0.3) {
    let [ux, uy] = norm(i.dx, i.dy);
    if (isTaker && sp.type === 'throw' && ux * (sp.x <= 0 ? 1 : -1) < 0.3) { ux = p.fx; uy = p.fy; }
    p.fx = ux; p.fy = uy;
    const k = hasBall ? (sprinting ? 0.97 : 0.86) : (sprinting ? 1.06 : 0.92);
    if (!isTaker) { const s = pace(p) * k * (p.stun > 0 ? 0.3 : 1); p.vx = ux * s; p.vy = uy * s; }
  } else { p.vx *= 0.75; p.vy *= 0.75; }
  if (isTaker) { p.vx = p.vy = 0; const tp = takerSpot(sp, p.fx, p.fy); p.x = tp.x; p.y = tp.y; }
  if (inHands) keepInBox(p);

  if (h.shotT) {   // winding up to shoot: a second tap makes it a low drive
    if (!hasBall) { h.shotT = 0; return; }
    if (dn.shoot) h.shotLow = true;
    if (G.clock >= h.shotT) { h.shotT = 0; humanShot(h, p, h.shotPw, h.shotLow); }
    return;
  }
  if (dn.lob) h.lobT0 = G.clock;   // how long lob was held, for a first-time ball played after it's let go
  else if (!i.held.lob && h.lobT0 !== null && h.lobT0 !== undefined) { h.lobHeld = G.clock - h.lobT0; h.lobT0 = null; }
  let act = KICKS.find(k => dn[k]) || null;
  if (act && !hasBall) {
    if (!b.owner && b.z > 5 && dist(p, b) < 18) { p.jump = 0.35; p._headK = act === 'pass' || act === 'thru' ? 'pass' : 'shot'; }
    else if (!b.owner && b.target === p) h.queue = { k: act, t: G.clock + 1.2 };   // played first time when it arrives
    else if (!isTaker && G.state === 'play' && p.stun <= 0) {
      if (act === 'lob') startSlide(p);
      else if (act === 'shoot') standTackle(h, p);
    }
    act = null;
  }
  if (hasBall && !act && h.queue) { if (G.clock < h.queue.t) act = h.queue.k; h.queue = null; }
  if (hasBall && act && isTaker && (sp.t < 0.35 || cardBusy())) { h.queue = { k: act, t: G.clock + 1.5 }; act = null; }   // not ready yet
  if (hasBall && act) {
    h.queue = null;
    const throwIn = isTaker && sp.type === 'throw';
    if (act === 'shoot') { h.charging = true; h.chargeK = 'shoot'; h.chargeMax = CHARGE_TIME; h.fireT = i.held.shoot ? 0 : TAP_TIME + (CHARGE_TIME - TAP_TIME) * 0.45; }
    else if (act === 'lob' && !throwIn) {   // the longer it's held, the further it goes
      h.charging = true; h.chargeK = 'lob'; h.chargeMax = LOB_CHARGE;
      h.fireT = i.held.lob ? (h.lobT0 != null ? G.clock - h.lobT0 : 0) : (h.lobHeld || 0);
    } else {
      h.charging = false;
      if (act === 'pass') humanPass(p, throwIn); else if (act === 'thru') humanThrough(p, throwIn); else humanLob(p, throwIn);
      if (b.owner === null && b.lastTouch === p) b.after = { h, p, t: AFTERTOUCH_TIME, kx: p.fx, ky: p.fy };
      return;
    }
  }
  if (!h.charging) return;
  if (!hasBall) { h.charging = false; return; }
  h.fireT += dt;
  if (h.chargeK === 'lob') {
    if (i.held.lob && h.fireT < LOB_CHARGE) return;
    h.charging = false;
    humanLob(p, false, clamp(h.fireT / LOB_CHARGE, 0, 1));
    if (b.owner === null && b.lastTouch === p) b.after = { h, p, t: AFTERTOUCH_TIME, kx: p.fx, ky: p.fy };
    return;
  }
  if (i.held.shoot && h.fireT < CHARGE_TIME) return;
  h.charging = false;
  const pw = clamp((h.fireT - TAP_TIME) / (CHARGE_TIME - TAP_TIME), 0, 1);
  // (thrown and crossed PS times as far: faster, and hanging a little longer)
  if (isTaker && sp.type === 'throw') throwBall(p, p.fx, p.fy, (150 + pw * 70) * PS / LOFT, (40 + pw * 40) * LOFT);   // long throw
  else if (isTaker && sp.type === 'corner') kick(p, p.fx, p.fy, (150 + pw * 80) * PS / LOFT, (90 + pw * 70) * LOFT);
  else if (p.role === 'GK') humanPunt(p, pw);   // the keeper's big kick: from his hands or a goal kick
  else { h.shotT = G.clock + SHOT_WINDUP; h.shotPw = pw; h.shotLow = false; return; }
  if (b.owner === null && b.lastTouch === p) b.after = { h, p, t: AFTERTOUCH_TIME, kx: p.fx, ky: p.fy };
}
// the keeper's long kick upfield, as far as the button was held (~25 m to ~65 m), toward a forward that way if
// there is one about that far off
function humanPunt(p, pw) {
  const t = p.team, D = ps(170) + pw * ps(300);
  let [ux, uy] = [p.fx, p.fy];
  if (Math.abs(uy) < 0.3) { ux = 0; uy = t.dir; }   // (he can't belt it sideways along his own line)
  const best = aimMate(p, ux, uy, 0.85, D * 0.65, D * 1.35, (m, d, dot) => dot * 120 - Math.abs(d - D) / PS * 0.5 + (m.role === 'FW' ? 15 : 0));
  if (best) { const [mx, my] = norm(best.x - p.x, best.y - p.y); [ux, uy] = norm(ux * 0.4 + mx * 0.6, uy * 0.4 + my * 0.6); }
  [ux, uy] = rot(ux, uy, (1 - p.st.passing / 100) * 0.1 * rand(-1, 1));
  const d = D * (1 + (1 - p.st.passing / 100) * 0.15 * rand(-1, 1)), vh = loftSpeed(d);
  kick(p, ux, uy, vh, GRAV * (d / vh) / 2);
  if (best) notePass(p, best, true);
}
// the keeper carrying the ball in his hands can't step out of his box
function keepInBox(p) {
  const t = p.team, gy = ownGoalY(t);
  p.x = clamp(p.x, W / 2 - BOX_W / 2 + 3, W / 2 + BOX_W / 2 - 3);
  p.y = gy === 0 ? clamp(p.y, 1, BOX_D - 3) : clamp(p.y, L - BOX_D + 3, L - 1);
}

// Taking a penalty: he waits at the end of his run-up while the stick picks a spot across the goal (and keeps
// adjusting it during the run-up). Hold shoot for power: soft and low, or harder and higher, and with too much
// it goes over. Let go and he runs up and strikes it.
const PEN_CHARGE = 0.7;
function humanPenalty(h, p, dt) {
  const sp = G.sp, i = h.inp, t = p.team, b = G.ball, gy = oppGoalY(t);
  const pk = h.pk || (h.pk = { aim: 0, run: false, pw: 0 });
  pk.aim += (clamp(i.dx, -1, 1) - pk.aim) * Math.min(1, dt * 10);
  const [ux, uy] = norm(W / 2 - sp.x, gy - sp.y);
  if (!pk.run) {
    p.vx = p.vy = 0; p.fx = ux; p.fy = uy;
    if (sp.t < 0.6 || cardBusy()) return;
    if (i.down.shoot) { h.charging = true; h.chargeK = 'pen'; h.chargeMax = PEN_CHARGE; h.fireT = 0; }
    if (!h.charging) return;
    h.fireT += dt;
    if (i.held.shoot && h.fireT < PEN_CHARGE) return;
    h.charging = false; pk.pw = clamp(h.fireT / PEN_CHARGE, 0, 1); pk.run = true;
    return;
  }
  if (dist(p, b) > 5) { moveTo(p, sp.x - ux * 3, sp.y - uy * 3, 0.75); return; }
  const tx = W / 2 + pk.aim * (GOAL_W / 2 - 2), pw = pk.pw;
  let [dx, dy] = norm(tx - b.x, gy - b.y);
  // a nervy or overhit one wanders: placed in the corner by a poor shooter, it can go wide
  [dx, dy] = rot(dx, dy, ((1 - p.st.shooting / 100) * 0.06 + Math.max(0, pw - 0.8) * 0.12) * rand(-1, 1));
  const spd = (200 + pw * 170) * PACE, D = Math.hypot(tx - b.x, gy - b.y);
  const hgt = 2 + pw * 13 + Math.max(0, pw - 0.85) / 0.15 * 12 + rand(-1.5, 1.5);
  kick(p, dx, dy, spd, shotVz(hgt, D, spd)); noteShot(p);
  h.pk = null;
}
// Facing one: he waits on his line, and pushing the stick left or right dives that way (any kick button
// instead: he stands up big in the middle). Go too early and the taker puts it the other way.
function humanPenKeeper(h, p, dt) {
  const pen = G.pen, t = p.team, gx = W / 2, gy = ownGoalY(t), i = h.inp;
  if (G.state === 'play') gkCatch(p);
  if (pen.dived || G.ball.owner === p) { p.vx *= 0.8; p.vy *= 0.8; return; }
  moveTo(p, gx, gy + t.dir * 2, 0.3); p.fx = 0; p.fy = t.dir;
  if (G.state === 'setpiece' && (G.sp.t < 0.8 || cardBusy())) return;
  const side = Math.abs(i.dx) > 0.5 && Math.abs(i.dx) > Math.abs(i.dy) * 0.7;
  if (!side && !KICKS.some(k => i.down[k])) return;
  pen.dived = true;
  const dir = side ? Math.sign(i.dx) : 0;
  if (dir) { Object.assign(p, { state: 'dive', stateT: 0.55, vx: dir * (130 + p.st.keeping * 0.4), vy: 0, fx: dir, fy: 0 }); emit('dive'); }
  else { p.jump = 0.4; p.vx = p.vy = 0; }
}

// Shooting with the keyboard or a d-pad: eight directions can't aim at a goal the way a stick can (often
// none of them is on target, and the one that is rarely points at a good spot). So a digital shot that's
// aimed at the goal goes where it's aimed, and one pointed up to 45 degrees off it is placed just inside the
// nearer post, the way the CPU places a shot for that player: skill decides how tight to the post and how far
// off line it goes. Straight at goal from the middle is on target; the diagonals are the corners. From out
// wide, one direction is the near post and the next the far post. Returns null to leave the shot alone (out
// of range, on target already, or not pointed at goal). A stick always aims exactly where it points.
const DIGITAL_AIM = Math.PI / 4, DIGITAL_RANGE = ps(260);
const angTo = (a, b) => ((b - a + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;   // signed, -pi..pi
function digitalAim(p, ux, uy, skill) {
  const gy = oppGoalY(p.team);
  if (Math.hypot(W / 2 - p.x, gy - p.y) > DIGITAL_RANGE) return null;
  const a = Math.atan2(uy, ux), edge = x => angTo(a, Math.atan2(gy - p.y, x - p.x));
  // already between the posts (allowing for the ball): as aimed
  const pl = edge(W / 2 - GOAL_W / 2 + 0.5), pr = edge(W / 2 + GOAL_W / 2 - 0.5);
  if (Math.sign(pl) !== Math.sign(pr) && Math.abs(pl) < Math.PI / 2 && Math.abs(pr) < Math.PI / 2) return null;
  const side = Math.abs(pl) < Math.abs(pr) ? -1 : 1;
  if (Math.abs(side < 0 ? pl : pr) > DIGITAL_AIM) return null;
  const tx = W / 2 + side * (GOAL_W / 2 - rand(3, 8 + (100 - skill) * 0.25));   // (as cpuShoot)
  return rot(...norm(tx - p.x, gy - p.y), (1 - skill / 100) * 0.22 * rand(-1, 1));
}

// A normal shot is struck to arrive at mid height (about half the goal), rising with power until full power
// flies over the bar. A double-tapped one is driven low and skims along the ground.
function humanShot(h, p, pw, low) {
  const b = G.ball, gy = oppGoalY(p.team);
  const [ux, uy] = (h.digital && digitalAim(p, p.fx, p.fy, p.st.shooting)) || [p.fx, p.fy];
  const spd = ((low ? 260 : 230) + pw * (low ? 110 : 130)) * PACE;
  let vz;
  if (low) vz = 4 + pw * 6;
  else {
    const hgt = 8 + pw * 9 + Math.max(0, pw - 0.8) / 0.2 * 16 + rand(-2, 2) * (1.3 - p.st.shooting / 100);
    vz = shotVz(hgt, clamp(Math.abs(uy) > 0.2 ? Math.abs(gy - p.y) / Math.abs(uy) : ps(150), 30, ps(260)), spd);
  }
  kick(p, ux, uy, spd, vz); noteShot(p);
  // (aftertouch is read against the way he was facing, so still holding the key that aimed it doesn't bend it)
  if (b.owner === null && b.lastTouch === p) b.after = { h, p, t: AFTERTOUCH_TIME, kx: p.fx, ky: p.fy };
}

// upward speed for a shot of horizontal speed spd to be at height hgt after travelling D
function shotVz(hgt, D, spd) {
  const tt = D / spd * (1 + AIR_FRICTION * D / spd / 2);   // flight time, allowing for air drag
  return clamp((hgt + GRAV / 2 * tt * (tt + DT)) / tt, 10, 260);   // (the + DT: the step integrates gravity first)
}

// the team-mate the player is aiming at: inside a cone around (fx, fy), best by score(m, d, dot)
function aimMate(p, fx, fy, cone, minD, maxD, score) {
  let best = null, bs = -1e9;
  for (const m of p.team.players) {
    if (m === p || m.role === 'GK' || m.state === 'down') continue;
    const dx = m.x - p.x, dy = m.y - p.y, d = Math.hypot(dx, dy);
    if (d < minD || d > maxD) continue;
    const dot = (dx * fx + dy * fy) / d;
    if (dot < cone) continue;
    const s = score(m, d, dot);
    if (s > bs) { bs = s; best = m; }
  }
  return best;
}

// a team-mate with a clear lane to him (and room round him) is the likelier pick, by difficulty (passLane)
function laneBonus(p, m) {
  const k = G.diff.passLane; if (!k) return 0;
  return k * (laneAt(p.team, p.x, p.y, m.x, m.y, 24) * 2.2 + roomAt(p.team, m.x, m.y, 30) * 0.8 - 60);
}
function humanPass(p, throwIn) {
  const best = aimMate(p, p.fx, p.fy, G.diff.passCone, 14, ps(260), (m, d, dot) => dot * 120 - d / PS * 0.25 + laneBonus(p, m));
  if (throwIn) { if (best) throwTo(p, best); else throwBall(p, p.fx, p.fy, 140 * PACE, 40); return; }
  if (best) {
    const tx = best.x + best.vx * TUNE.humanLead, ty = best.y + best.vy * TUNE.humanLead;
    const d = Math.hypot(tx - p.x, ty - p.y), [ux, uy] = norm(tx - p.x, ty - p.y);
    kick(p, ux, uy, passSpeed(d), 0);
    notePass(p, best, false);
  } else kick(p, p.fx, p.fy, 200 * PACE, 0);
}

// through ball: along the ground into the space in front of a team-mate, so he runs onto it
function humanThrough(p, throwIn) {
  const t = p.team, gy = oppGoalY(t);
  const best = aimMate(p, p.fx, p.fy, G.diff.passCone - 0.15, 20, ps(300),
    (m, d, dot) => dot * 120 + (-d * 0.15 + (m.y - p.y) * t.dir * 0.3) / PS + (m._run ? 20 : 0) + laneBonus(p, m));
  if (!best) { if (throwIn) throwBall(p, p.fx, p.fy, 160 * PACE, 40); else kick(p, p.fx, p.fy, 230 * PACE, 0); return; }
  let [rx, ry] = norm(W / 2 - best.x, gy - best.y);   // toward goal, or the way he's already running
  if (Math.hypot(best.vx, best.vy) > 25) { const [vx, vy] = norm(best.vx, best.vy); [rx, ry] = norm(vx + rx * 0.6, vy + ry * 0.6); }
  const lead = clamp(25 + dist(p, best) * 0.2, 30, 70);
  const tx = clamp(best.x + rx * lead, 10, W - 10), ty = clamp(best.y + ry * lead, 10, L - 10);
  const d = Math.hypot(tx - p.x, ty - p.y), [ux, uy] = norm(tx - p.x, ty - p.y);
  if (throwIn) { throwBall(p, ux, uy, throwSpeed(d), 28); G.ball.target = best; return; }
  kick(p, ux, uy, passSpeed(d) * 0.92, 0);
  notePass(p, best, false);
}

// lob / cross: in the air, as far as the button was held (pw 0-1: a chip of ~5 m up to ~45 m). It goes where
// he's facing, bent a little toward a team-mate who's about that far away that way (from out wide near goal,
// toward heads in the box). Too long and it's nobody's: that's on you. Throw-ins still pick a man out.
function humanLob(p, throwIn, pw) {
  const t = p.team, gy = oppGoalY(t), wide = Math.abs(p.x - W / 2) > W * 0.25 && Math.abs(gy - p.y) < ps(200);
  if (throwIn) {
    const best = aimMate(p, p.fx, p.fy, G.diff.passCone - 0.25, ps(40), ps(330), (m, d, dot) => dot * 120 - Math.abs(d / PS - 140) * 0.15);
    const tx = best ? best.x + best.vx * 0.5 : p.x + p.fx * ps(150), ty = best ? best.y + best.vy * 0.5 : p.y + p.fy * ps(150);
    const d = Math.hypot(tx - p.x, ty - p.y), [ux, uy] = norm(tx - p.x, ty - p.y);
    throwBall(p, ux, uy, clamp(d / PS * 1.05 + 20, 100, 220) * PACE, 45); if (best) G.ball.target = best;
    return;
  }
  const D = ps(45) + pw * ps(365);
  let [ux, uy] = [p.fx, p.fy];
  const best = aimMate(p, ux, uy, Math.max(0.82, G.diff.passCone), D * 0.6, D * 1.4, (m, d, dot) => {
    const inBox = Math.abs(m.x - W / 2) < BOX_W / 2 && Math.abs(gy - m.y) < BOX_D + ps(20);
    return dot * 120 - Math.abs(d - D) / PS * 0.6 + (wide && inBox ? 40 : 0);
  });
  if (best) {   // bend it toward him (where he'll be when it comes down), but the distance stays the button's
    const T = D / loftSpeed(D), [mx, my] = norm(best.x + best.vx * T * 0.8 - p.x, best.y + best.vy * T * 0.8 - p.y);
    [ux, uy] = norm(ux * 0.35 + mx * 0.65, uy * 0.35 + my * 0.65);
  }
  const miss = 1 - p.st.passing / 100;   // a poor passer's lob wanders, in line and in length
  [ux, uy] = rot(ux, uy, miss * 0.08 * rand(-1, 1));
  const d = D * (1 + miss * 0.12 * rand(-1, 1)), vh = loftSpeed(d);
  kick(p, ux, uy, vh, GRAV * (d / vh) / 2);
  if (best) notePass(p, best, true);
  if (wide && Math.abs(gy - (p.y + uy * d)) < ps(130)) ST(t, 'crosses');
}

// standing tackle: a quick poke at the ball. Clean from the front or side, a foul through the back, beaten if it misses
function standTackle(h, p) {
  if (h.tackleCD > 0) return;
  h.tackleCD = 0.55;
  const b = G.ball, o = b.owner, d = dist(p, b);
  const [ux, uy] = norm(b.x - p.x, b.y - p.y);
  p.fx = ux; p.fy = uy; emit('lunge', p);
  p.vx = ux * p.speed * 1.3; p.vy = uy * p.speed * 1.3;   // the lunge
  if (!o || o.team === p.team || o.role === 'GK' || d > 13) return;
  const [mx, my] = Math.hypot(o.vx, o.vy) > 10 ? norm(o.vx, o.vy) : [o.fx, o.fy];
  if (((o.x - p.x) * mx + (o.y - p.y) * my) / (dist(o, p) || 1) > 0.5 && Math.random() < 0.6) {
    o.state = 'down'; o.stateT = 0.8; b.owner = null; b.vx = o.vx * 0.4; b.vy = o.vy * 0.4; b.stealCD = 0.7;
    emit('foul'); foulCommitted(p, o, { behind: true, hadBall: true }); return;
  }
  const drib = dribScore(o);
  if (Math.random() < clamp((0.5 + (p.st.tackling - drib) / 120) * strengthEdge(p, o) * Math.sqrt(G.diff.humanSteal), 0.2, 0.9)) {
    if (G.offside && G.offside.team !== p.team) G.offside = null;
    b.owner = p; b.lastTouch = p; b.stealCD = 0.7; b.target = null; o.stun = 0.4;
    emit('tackle');
  } else { p.stun = G.diff.lungeStun; b.stealCD = Math.max(b.stealCD, 0.4); }   // he's skipped past
}

// L1: control goes to the team-mate nearest the ball, or to the second nearest if he's the one already selected
// (so pressing again flips between the two). Where a loose ball is heading counts, not where it is now.
function manualSwitch(h) {
  const t = h.team, b = G.ball, pt = b.owner ? b : predictBall(0.3);
  const near = t.players.filter(q => q.role !== 'GK' && q.state !== 'down')
    .sort((a, c) => Math.hypot(a.x - pt.x, a.y - pt.y) - Math.hypot(c.x - pt.x, c.y - pt.y));
  const best = near[0] === h.player ? near[1] : near[0];
  if (!best) return;
  h.player = best; h.charging = false; h.queue = null; h.lockT = G.clock + 1.5;
}

function updateControl(h) {
  const b = G.ball, t = h.team;
  // facing a penalty: the keeper is yours (shuffle along the line, dive when you choose)
  if (G.pen && G.pen.gk.team === t && G.pen.gk.state !== 'down' && (G.state === 'setpiece' || (G.state === 'play' && !(b.owner && b.owner !== G.pen.gk)))) { h.player = G.pen.gk; return; }
  // every set piece of ours is taken by you, the keeper's goal kicks and free kicks included; so is the ball
  // whenever one of ours has it, the keeper with it in his hands too
  if (G.state === 'setpiece' && G.sp.team === t) { h.player = G.sp.taker; return; }
  if (b.owner && b.owner.team === t) { h.player = b.owner; return; }
  if (h.player && h.player.state === 'slide') return;
  if (!b.owner && b.target && b.target.team === t && b.target.state === 'ok') {
    if (h.player !== b.target) { h.player = b.target; h.charging = false; }
    return;
  }
  if (h.inp.down.sw && G.state !== 'goal') { manualSwitch(h); return; }
  // just after our keeper has parried it, control jumps straight to whoever can get to the rebound first
  const urgent = G.clock < (h.urgentT || 0);
  if (!urgent && G.clock < h.lockT && h.player && h.player.state !== 'down' && h.player.role !== 'GK') return;   // just switched by hand: no auto-switch for a moment
  let pt = b.owner ? { x: b.x, y: b.y } : predictBall(0.35), cost;
  if (b.owner && G.diff.smartSwitch) {
    const [ux, uy] = norm(W / 2 - b.x, ownGoalY(t) - b.y);
    pt = { x: b.x + ux * 15, y: b.y + uy * 15 };
    cost = p => Math.hypot(p.x - pt.x, p.y - pt.y) + (p.state === 'down' ? 40 : 0) +
      (((p.x - b.x) * ux + (p.y - b.y) * uy) < -5 ? 25 : 0);   // behind the ball = can't defend
  } else cost = p => Math.hypot(p.x - pt.x, p.y - pt.y) + (p.state === 'down' ? 40 : 0);
  let best = null, bd = 1e9;
  for (const p of t.players) { if (p.role === 'GK') continue; const d = cost(p); if (d < bd) { bd = d; best = p; } }
  if (!h.player || h.player.role === 'GK') { h.player = best; h.charging = false; return; }   // (the keeper has let go of it)
  if (best !== h.player && (urgent || bd < cost(h.player) * 0.8 - 2)) { h.player = best; h.charging = false; }
}

function computeRoles() {
  const b = G.ball;
  for (const t of G.teams) {
    t.chaser = null; t.press = []; t.helper = null; t.crowd = []; t.engaged = false;
    if (b.owner && b.owner.team === t) continue;
    const s = sty(t), bl = toLocal(t, b.x, b.y).fy, fat = fatigue(t);
    const arr = t.players.filter(p => p.role !== 'GK' && p.state !== 'down').map(p => {
      const pt = b.owner ? b : predictBall(Math.min(dist(p, b) / p.speed, 1.2));
      return { p, d: Math.hypot(pt.x - p.x, pt.y - p.y) };
    }).sort((a, c) => a.d - c.d);
    if (arr[0]) t.chaser = arr[0].p;
    if (!b.owner && b.target && b.target.team === t && b.target.state === 'ok') t.chaser = b.target;
    if (b.owner && s.manMark) {   // the carrier's own marker goes to him
      const mk = t.players.find(q => q._mark === b.owner && q.state === 'ok');
      if (mk && dist(mk, b) < ps(70)) t.chaser = mk;
    }
    // a human already closing the carrier down IS the presser: team-mates don't pile in on the same man
    const hp = t.human && t.human.player;
    if (b.owner && hp && hp.state === 'ok' && hp.role !== 'GK') {
      const hd = dist(hp, b), cd = arr.find(a => a.p !== hp);
      if (hd < 50 || !cd || hd < cd.d * 1.3) t.chaser = hp;
    }
    const callPress = t.human && t.human.inp.held.press;   // R1: a team-mate goes and presses too
    if (b.owner && t.human && (G.diff.teamPress || callPress)) {
      const hp = arr.find(a => a.p !== t.human.player);
      if (hp && hp.d < ps(callPress ? 170 : 110)) t.helper = hp.p;
    }
    // how hard to press: by where the ball is, and in the seconds after losing it
    const cp = G.clock - t.lostT < s.cpressT * fat;
    t.engaged = bl < s.pressZone || cp || !b.owner;
    let n = bl < s.press2Zone ? s.pressers : 0;
    if (cp) n = Math.max(n, s.cpress - 1);
    n = Math.round(n * fat);
    const reach = ps(cp ? 120 : 100);   // the shape is spread out, so the second man comes from a bit further
    for (const a of arr) {
      if (t.press.length >= n) break;
      if (a.p !== t.chaser && a.p !== t.helper && a.d < reach && !(t.human && a.p === t.human.player)) t.press.push(a.p);
    }
    // direct play: crowd where the long ball will land, for the knock-down
    if (s.secondBall && !b.owner && b.target && b.target.team === t && b.z > 3) {
      const tl = (b.vz + Math.sqrt(b.vz * b.vz + 2 * GRAV * b.z)) / GRAV, land = predictBall(tl);
      t.landing = land;
      t.crowd = t.players.filter(q => q !== b.target && q.role !== 'GK' && q.state === 'ok' && dist(q, land) < ps(140))
        .sort((a, c) => dist(a, land) - dist(c, land)).slice(0, s.secondBall);
    }
  }
  if (G.state === 'play') for (const t of G.teams) {
    const c = b.owner && b.owner.team === t ? b.owner : !b.owner && b.target && b.target.team === t ? b.target : null;
    if (c) assignSupport(t, c); else { t._supC = null; for (const q of t.players) q._slot = null; }
    if (possTeam() !== t) assignMarks(t); else for (const q of t.players) q._mark = null;
  }
}

function ai(p, dt) {
  const b = G.ball, t = p.team, st = G.state;
  if (p.lagT > 0) { p.lagT -= dt; if (st === 'play') return; }   // still reading a rebound: carries on as he was
  if (G.cardShow && G.cardShow.p === p) { walkTo(p, p.x, p.y, 0); faceBall(p); return; }   // stands there to be booked
  if (st === 'goal' && G.stateT < 2.6) {
    // scorer wheels away toward the corner flag, team-mates pile in; the other side trudge back
    const lg = G.lastGoal, sc = lg.scorerP;
    if (t === lg.team && sc) {
      if (p === sc) { moveTo(p, p.x < W / 2 ? 14 : W - 14, lg.end < 0 ? 18 : L - 18, 0.75); return; }
      moveTo(p, sc.x + ((p.idx % 3) - 1) * 9, sc.y + (((p.idx >> 2) % 3) - 1) * 7, 0.9); return;
    }
    const h = homePos(p); walkTo(p, h.x, h.y, 0.25); return;
  }
  if (st === 'goal' || st === 'out') { const h = homePos(p); if (walkTo(p, h.x, h.y, st === 'out' ? 0.55 : 0.45)) faceBall(p); return; }
  if (st === 'foul') { const h = restartSpot(p, G.foul); if (walkTo(p, h.x, h.y, 0.95)) faceBall(p); return; }
  if (st === 'setpiece') {
    const sp = G.sp;
    if (p === sp.taker) { cpuSetPiece(p); return; }
    if (sp.type === 'kickoff') { p.vx = p.vy = 0; faceBall(p); return; }
    if (sp.type === 'freekick' || sp.type === 'penalty') { const h = restartSpot(p, sp); if (walkTo(p, h.x, h.y, 0.95)) faceBall(p); return; }
    let h = homePos(p);
    if (sp.type === 'corner' && t === sp.team && sty(t).boxCrash && (p.role === 'FW' || (p.role === 'DF' && Math.abs(t.form[p.idx][0] - 0.5) < 0.2))) {
      const k = (p.idx * 37) % 5;   // the big men go up and spread across the six-yard box
      h = { x: W / 2 + ps((k - 2) * 16), y: oppGoalY(t) - t.dir * ps(24 + (p.idx % 3) * 12) };
    }
    if (t !== sp.team) { const dx = h.x - b.x, dy = h.y - b.y, d = Math.hypot(dx, dy) || 1; if (d < TEN_YARDS) h = { x: b.x + dx / d * TEN_YARDS, y: b.y + dy / d * TEN_YARDS }; }
    if (t !== sp.team && sp.type === 'goalkick') h = outsideBox(sp.team, h);
    if (walkTo(p, h.x, h.y, 0.8)) faceBall(p); return;
  }
  // the opposing keeper has it in his hands: drop off, give him room, and wait outside his box
  if (b.owner && b.owner.role === 'GK' && b.owner.team !== t) {
    let h = homePos(p);
    const dx = h.x - b.x, dy = h.y - b.y, d = Math.hypot(dx, dy) || 1;
    if (d < 45) h = { x: b.x + dx / d * 45, y: b.y + dy / d * 45 };
    h = outsideBox(b.owner.team, h);
    if (walkTo(p, h.x, h.y, 0.7)) faceBall(p); return;
  }
  if (b.owner === p) { cpuCarry(p, dt); return; }
  const s = sty(t);
  if (t.chaser === p) {
    if (b.owner) {
      const o = b.owner; const [ux, uy] = norm(W / 2 - o.x, ownGoalY(t) - o.y);
      if (!t.engaged) {   // not in our pressing zone: jockey goal-side and show him wide, no lunging
        moveTo(p, o.x + o.vx * 0.3 + ux * 26, o.y + o.vy * 0.3 + uy * 26, s.contain); return;
      }
      moveTo(p, o.x + o.vx * 0.2 + ux * 3, o.y + o.vy * 0.2 + uy * 3, (vsHuman(t) ? G.diff.cpuPress : 1) * fatigue(t, p));
      const d = dist(p, b);
      if (o.role !== 'GK' && d > 6 && d < 13 && (p.fx * (b.x - p.x) + p.fy * (b.y - p.y)) / d > 0.85 &&
          Math.random() < dt * 0.8 * p.st.tackling / 100 * s.tackle * (vsHuman(t) ? G.diff.cpuSlide : 1) * (inOwnBox(t, p.x, p.y) ? 0.35 : 1)) startSlide(p);
    } else if (b.target === p) { const ip = interceptPoint(p); moveTo(p, ip.x, ip.y, 1); }
    else { const pt = predictBall(Math.min(dist(p, b) / p.speed, 1.2)); moveTo(p, pt.x, pt.y, 1); }
    return;
  }
  if (t.helper === p && b.owner) {
    const o = b.owner; const [ux, uy] = norm(W / 2 - o.x, ownGoalY(t) - o.y);
    moveTo(p, o.x + o.vx * 0.2 + ux * 4, o.y + o.vy * 0.2 + uy * 4, 0.95); return;
  }
  const pi = t.press.indexOf(p);
  if (pi === 0) {   // second man: double up when swarming, otherwise cover goal-side
    const [ux, uy] = norm(W / 2 - b.x, ownGoalY(t) - b.y), r = t.press.length > 1 ? 12 : 28;
    moveTo(p, b.x + ux * r, b.y + uy * r, 0.9 * fatigue(t, p)); return;
  }
  if (pi > 0 && b.owner) {   // the rest cut off the carrier's nearest outlets
    const outs = b.owner.team.players.filter(o => o !== b.owner && o.role !== 'GK').sort((a, c) => dist(a, b) - dist(c, b));
    const o = outs[(pi - 1) % Math.max(1, outs.length)];
    if (o) { moveTo(p, b.x + (o.x - b.x) * 0.55, b.y + (o.y - b.y) * 0.55, 0.95 * fatigue(t, p)); return; }
  }
  if (t.crowd.includes(p) && t.landing) {
    const k = t.crowd.indexOf(p), a = k * 2.4 + 0.8;
    moveTo(p, t.landing.x + Math.cos(a) * 18, t.landing.y + Math.sin(a) * 18, 1); return;
  }
  if (st === 'play') {
    const s = shapeSpot(p), d = dist(p, s);
    moveTo(p, s.x, s.y, p._run ? 0.95 : d > 40 ? 0.9 : d > 15 ? 0.7 : 0.5);
    if (d < 4) faceBall(p);
    return;
  }
  const h = homePos(p); moveTo(p, h.x, h.y, dist(p, h) > 40 ? 0.9 : 0.6);
}

function cpuCarry(p, dt) {
  const t = p.team, s = sty(t), ctr = countering(t), gx = W / 2, gy = oppGoalY(t);
  const dG = Math.hypot(gx - p.x, gy - p.y);
  let nearOpp = 1e9; for (const o of t.opp.players) nearOpp = Math.min(nearOpp, dist(o, p));
  // someone stood in the way ahead counts as pressure: look for the pass rather than run into him
  const [gux, guy] = norm(gx - p.x, gy - p.y);
  let blocker = null, bd = 1e9;
  for (const o of t.opp.players) {
    const rx = o.x - p.x, ry = o.y - p.y, d = Math.hypot(rx, ry);
    if (d < 22 && (rx * gux + ry * guy) / (d || 1) > 0.8) { if (dG > ps(150)) nearOpp = Math.min(nearOpp, 20); if (d < bd && o.state === 'ok' && o.stun <= 0 && o.role !== 'GK') { bd = d; blocker = o; } }
  }
  p.think -= dt;
  if (p.think <= 0) {
    // tempo: how soon the ball is released. Patience shows in the choice of pass, never in standing still.
    const tf = s.tempo * (ctr ? 1.3 : 1);
    p.think = rand(0.25, 0.4) / Math.sqrt(tf) * (0.8 + 0.25 * muddle(p));   // a slower read of the options
    const roll = q => Math.random() < 1 - Math.pow(1 - Math.min(0.95, q), 1 / Math.sqrt(tf));   // same odds per second whatever the tempo
    // crosses (before the speculative shot from out wide): cross-happy styles whip it in early, from deeper and less wide
    if (dG > ps(100) && Math.abs(p.x - gx) > W * (0.3 - s.crossBias * 0.12) && Math.abs(gy - p.y) < ps(135 + s.crossBias * 240) && roll(s.crossBias)) { cpuCross(p); return; }
    const wet = G.weather.wet, shootD = (s.shootDist + ps(ctr ? 20 : 0)) * (1 + 0.06 * wet), dg = dG / PS;
    if (dG < shootD && Math.abs(p.x - gx) < dG * 0.9 + 10) {
      // from further out, a poor decision-maker shoots when he shouldn't, a good one keeps it
      const pr = (dg < 80 ? 0.78 : dg < 115 ? 0.48 : dg < 150 ? 0.16 : 0.07) * (dg < 80 ? 1 : s.shootEager * (1 + 0.4 * (muddle(p) - 0.45)) * (1 + 0.3 * wet));
      if (roll(pr * (vsHuman(t) ? G.diff.cpuShootRate : 1))) { cpuShoot(p); return; }
    }
    // possession clock: too long without going forward, so force something risky
    if (G.clock - t.progT > s.possClock) {
      t.progT = G.clock - s.possClock + 2.5; ST(t, 'forced');
      if (dG < ps(200)) { cpuShoot(p); return; }
      const c = bestPass(p, true);
      if (c) { passTo(p, c.mate, c.blocked || c.d > ps(140)); return; }
    }
    const flair = clamp(p.st.dribbling / 75, 0.5, 1.4);   // the good dribblers try it more
    if (blocker && bd < 17 && roll(s.skill * flair)) { trySkill(p, blocker); return; }
    const pressed = nearOpp < 22;
    if (pressed || Math.random() < 0.1 * tf) {   // move it on when pressed, or when a really good option is on
      if (!(pressed && nearOpp > 9 && Math.random() < s.dribble * flair)) {   // ...unless he fancies taking his man on
        const c = bestPass(p);
        if (c && (c.score > (nearOpp < 18 ? 0 : 20) || (nearOpp < 14 && c.score > -40))) { passTo(p, c.mate, c.blocked); return; }
      }
    }
  }
  const [ux, uy] = norm(gx - p.x, gy - p.y);
  let dx = ux, dy = uy;
  for (const o of t.opp.players) {
    const rx = o.x - p.x, ry = o.y - p.y, d = Math.hypot(rx, ry);
    if (d > 45 || d < 0.1) continue;
    const ahead = (rx * ux + ry * uy) / d; if (ahead < 0.1) continue;
    const side = Math.sign(rx * -uy + ry * ux) || 1, w = (45 - d) / 45 * 1.5 * ahead;
    dx -= side * -uy * w; dy -= side * ux * w;
  }
  for (const pt of G.weather.patches) {   // and round the puddles: the ball would stick in them
    if (pt.kind !== 'water' || pt.level < 0.25) continue;
    const rx = pt.x - p.x, ry = pt.y - p.y, d = Math.hypot(rx, ry), r = pt.ext * pt.scale + 26;
    if (d > r || d < 0.1) continue;
    const ahead = (rx * ux + ry * uy) / d; if (ahead < 0.2) continue;
    const side = Math.sign(rx * -uy + ry * ux) || 1, w = (r - d) / r * 1.3 * ahead;
    dx -= side * -uy * w; dy -= side * ux * w;
  }
  if (p.x < 30) dx += (30 - p.x) / 30;
  if (p.x > W - 30) dx -= (p.x - (W - 30)) / 30;
  [dx, dy] = norm(dx, dy);
  const v = pace(p) * 0.9 * (p.stun > 0 ? 0.3 : 1);
  p.vx = dx * v; p.vy = dy * v; p.fx = dx; p.fy = dy;
}

// ---------- goalkeeper ----------
function gkAI(p, dt) {
  const b = G.ball, t = p.team, st = G.state, gx = W / 2, gy = ownGoalY(t);
  const pen = G.pen;
  if (pen && pen.gk === p) {
    if (st === 'setpiece') { moveTo(p, gx + Math.sin(G.clock * 3) * 4, gy + t.dir * 2, 0.4); faceBall(p); return; }   // on his line, bouncing
    if (st === 'play' && pen.kicked && !pen.dived) {   // he has to guess: the better the keeper, the more often he's right
      pen.dived = true;
      const tl = Math.abs((p.y - b.y) / (b.vy || 1)), side = Math.sign(b.x + b.vx * tl - gx) || 1;
      const dir = Math.random() < 0.26 + p.st.keeping / 500 ? side : Math.random() < 0.8 ? -side : 0;
      if (dir) { Object.assign(p, { state: 'dive', stateT: 0.55, vx: dir * (130 + p.st.keeping * 0.4), vy: 0, fx: dir, fy: 0 }); emit('dive'); }
      return;
    }
  }
  if (st !== 'play' && st !== 'setpiece') { if (walkTo(p, gx, gy + t.dir * 6, 0.5)) faceBall(p); return; }
  if (st === 'setpiece' && G.sp.taker === p) { cpuSetPiece(p); return; }
  if (b.owner === p) {
    p.vx *= 0.7; p.vy *= 0.7; p.fx = 0; p.fy = t.dir; p.holdT += dt;
    if (p.holdT > (countering(t) ? 0.5 : 1.2)) gkDistribute(p);
    return;
  }
  if (st === 'play') { gkCatch(p); if (b.owner === p) return; }

  if (!b.owner && st === 'play' && b.vy * -t.dir > 60 * PACE) {
    const tl = (p.y - b.y) / b.vy;
    if (tl > 0 && tl < 1.0) {
      const px = b.x + b.vx * tl;
      if (Math.abs(px - gx) < GOAL_W / 2 + 14) {
        if (!p.threat) {   // reads it: late now and then, and now and then he reads it wrong
          p.threat = true; p.reactT = gkReaction(p);
          p.aimErr = Math.random() < gkSlip(p) * 0.15 ? rand(10, 20) * (Math.random() < 0.5 ? -1 : 1) : rand(-2, 2);
        }
        p.reactT -= dt;
        if (p.reactT > 0) { p.vx *= 0.8; p.vy *= 0.8; return; }
        const dx = px + p.aimErr - p.x;
        if (Math.abs(dx) > 6 && tl < 0.4) {
          const sp = clamp(Math.abs(dx) / Math.max(tl, 0.1), 50, gkDiveSpeed(p));
          p.diveEff = clamp(Math.abs(dx) / (gkDiveSpeed(p) * 0.25 + 8.5 + gkQ(p) * 2), 0, 1);   // how far across he has to throw himself
          Object.assign(p, { state: 'dive', stateT: 0.5, vx: Math.sign(dx) * sp, vy: 0, fx: Math.sign(dx), fy: 0 });
          emit('dive'); return;
        }
        moveTo(p, px + p.aimErr, p.y, 1); return;
      }
    }
  }
  p.threat = false;
  // Triangle on defence: the keeper charges out at the man on the ball
  if (t.human && t.human.inp.held.thru && st === 'play' && b.owner && b.owner.team !== t && Math.hypot(b.x - gx, b.y - gy) < ps(170)) { moveTo(p, b.x, b.y, 1); return; }
  if (!b.owner && inOwnBox(t, b.x, b.y) && b.z < 20) {
    const opp = nearestTo(t.opp.players, b);
    if (dist(p, b) < dist(opp, b) * 0.9 + 4) { const pt = predictBall(0.3); moveTo(p, pt.x, pt.y, 1); return; }
  }
  const vx = b.x - gx, vy = b.y - gy, d = Math.hypot(vx, vy) || 1, so = clamp(d * 0.1, 4, 24);
  const tx = clamp(gx + vx / d * so, gx - GOAL_W / 2 - 4, gx + GOAL_W / 2 + 4);
  let ty = gy + vy / d * so; ty = t.dir === -1 ? Math.min(ty, L - 3) : Math.max(ty, 3);
  moveTo(p, tx, ty, 0.85);
}

// ---------- goalkeeping ----------
// keeping is his shot-stopping today (his form swings by match, more for an inconsistent keeper); consistency
// sets how often he has a bad moment. A shot is a race: he reacts (late, now and then), dives as fast as his
// spring allows (the wrong way, now and then) and has to get a hand within reach of it. If he does, how hard
// the save is (pace, a full stretch, the top corner) decides whether he holds it, keeps it out or is beaten.
const gkQ = p => clamp(p.st.keeping * (p.gkForm || 1), 10, 99) / 100;
const gkSlip = p => (100 - (p.st.consistency == null ? 50 : p.st.consistency)) / 100;
const gkReach = p => (p.state === 'dive' ? 8.5 + gkQ(p) * 2 : 6.5);
const gkDiveSpeed = p => 80 + gkQ(p) * 45;
function gkReaction(p) {
  let r = (0.155 - gkQ(p) * 0.07) * rand(0.8, 1.25);
  if (Math.random() < gkSlip(p) * 0.3) r += rand(0.06, 0.16);   // unsighted, or caught flat-footed
  return r;
}
function gkCatch(p) {
  const b = G.ball, t = p.team;
  if (b.owner || G.state !== 'play' || p.missCD > 0 || b.noTouchP === p || !inOwnBox(t, p.x, p.y)) return;
  const dv = p.state === 'dive', reach = gkReach(p), d = dist(p, b);
  if (b.z > (dv ? 24 : 28) || d > reach) return;
  const spd = Math.hypot(b.vx, b.vy), q = gkQ(p), slip = gkSlip(p), wx = G.weather;
  const hold = () => { Object.assign(b, { owner: p, lastTouch: p, after: null, vx: 0, vy: 0, vz: 0, z: 0, target: null }); p.holdT = 0; emit('catch'); G.offside = null; };
  if (spd < 70 * PACE) {   // a routine one: gathered, bar the very odd howler that squirms under him
    if (Math.random() < slip * 0.03 + wx.wet * 0.02) { gkSpill(p, true); return; }
    hold(); return;
  }
  // the stretch: how far from him the ball's line goes by (not where it is this instant, at the edge of his reach)
  const pass = spd > 1 ? Math.abs((p.x - b.x) * b.vy - (p.y - b.y) * b.vx) / spd : d;
  // (waist height is the easy one; getting down to a low one at full stretch, or up to the top corner, isn't)
  const height = dv ? (b.z > 18 ? 0.3 : b.z > 14 ? 0.15 : b.z < 3.5 ? 0.2 : 0) : b.z > 20 ? 0.15 : 0;
  // (a dive across to the corner is a stretch even when he gets there: it's how far he had to go)
  const stretch = Math.max(Math.min(1, pass / reach), dv ? p.diveEff || 0 : 0);
  const hard = 0.5 * spd / (320 * PACE) + 0.7 * Math.pow(stretch, 1.5) + height;
  const qq = 0.52 + 0.5 * q;   // (a 70 keeper isn't hopeless next to a 90 one)
  const pHold = clamp(qq * (1.45 - hard) * wx.hands, 0.03, 0.95), pSave = clamp(qq * (1.75 - hard), 0.08, 0.97);
  const r = Math.random();
  if (r < pHold) {
    if (Math.random() < slip * 0.15 + (wx.wet > 0.3 ? 0.3 * wx.wet : 0)) { gkSpill(p, Math.random() < 0.1 + slip * 0.15); return; }   // fumbled
    hold();
  } else if (r < pSave) gkParry(p, q);
  else p.missCD = 0.6;   // beaten
}
// it's gone through his hands: loose at his feet, or (under) on past him toward the line
function gkSpill(p, under) {
  const b = G.ball, t = p.team;
  Object.assign(b, { vx: under ? b.vx * 0.18 : rand(-45, 45), vy: under ? b.vy * 0.18 : t.dir * rand(15, 45), vz: rand(6, 18),
    lastTouch: p, noTouchP: p, noTouchT: 0.45, after: null, spin: 0, target: null });
  p.missCD = 0.7; emit('save'); emit('spill', p); rebound(t);
}
// Kept out but not held. A good keeper pushes it away from danger: round the post or over the bar for a corner,
// or out wide; a poor one palms it back out in front of goal.
function gkParry(p, q) {
  const b = G.ball, t = p.team, gx = W / 2, side = Math.sign(b.x - gx) || (Math.random() < 0.5 ? -1 : 1);
  let vx, vy, vz;
  if (Math.random() < 0.2 + q * 0.6) {
    if (b.z > GOAL_H * 0.6) { vx = b.vx * 0.3; vy = -t.dir * rand(40, 70); vz = rand(70, 110); }                 // tipped over
    else if (Math.abs(b.x - gx) > GOAL_W * 0.28) { vx = side * rand(80, 130); vy = -t.dir * rand(20, 50); vz = rand(10, 40); }   // round the post
    else { vx = side * rand(110, 160); vy = t.dir * rand(5, 30); vz = rand(15, 45); }                            // out wide
  } else { vx = side * rand(30, 90) + b.vx * 0.15; vy = t.dir * rand(40, 90); vz = rand(15, 60); }               // back out into the box
  Object.assign(b, { vx, vy, vz, lastTouch: p, noTouchP: p, noTouchT: 0.5, after: null, spin: 0, target: null });
  p.missCD = 0.6; emit('save'); rebound(t);
}
// A rebound: nobody on the pitch saw it coming. Every CPU outfielder takes a moment to read it (less for a sharp
// decision-maker), and a human defending gets control of whoever is best placed for it, straight away.
function rebound(t) {
  for (const tm of G.teams) for (const q of tm.players) if (q.role !== 'GK') q.lagT = rand(0.08, 0.3) * (1.4 - q.st.decisions / 100);
  if (t.human) t.human.urgentT = G.clock + 0.8;
}

// ---------- contacts ----------
function knock(p) {
  const b = G.ball, s = Math.hypot(p.vx, p.vy) * 1.1 + 40;
  if (G.state === 'play') offsideSnapshot(p);   // a slide that plays it on counts as playing it
  Object.assign(b, { vx: p.fx * s + rand(-15, 15), vy: p.fy * s + rand(-15, 15), vz: rand(0, 20),
    lastTouch: p, noTouchP: p, noTouchT: 0.3, after: null, spin: 0, target: null });
}

function slideContact(p) {
  const b = G.ball; if (G.state !== 'play') return;
  const d = dist(p, b);
  if (!p.slideWon && d < slideReach(p) && b.z < 8 && b.noTouchP !== p) {
    if (b.owner && b.owner.team !== p.team && b.owner.role !== 'GK') {
      b.owner.stun = 0.6; b.owner = null; knock(p); p.slideWon = true; emit('tackle'); return;
    }
    if (!b.owner) { if (offsideTouch(p)) return; knock(p); p.slideWon = true; return; }
  }
  if (p.stateT > 0.12) for (const o of p.team.opp.players) {
    if (o.state === 'ok' && dist(p, o) < 6) {
      const hadBall = b.owner === o || (b.lastTouch === o && dist(o, b) < 20);
      o.state = 'down'; o.stateT = 0.9;
      if (b.owner === o) { b.owner = null; b.vx = o.vx * 0.5; b.vy = o.vy * 0.5; }
      emit('foul');
      // took the man before the ball: a foul. From behind, or with the ball long gone, it's worse.
      if (!p.slideWon && !p._slideFoul) {
        p._slideFoul = true;
        const [sx, sy] = norm(p.vx, p.vy);
        foulCommitted(p, o, { slide: true, behind: sx * o.fx + sy * o.fy > 0.5, late: !hadBall, hadBall });
        if (G.state !== 'play') return;
      }
    }
  }
}

function steals(dt) {
  const b = G.ball; b.stealCD -= dt;
  if (!b.owner || b.stealCD > 0 || b.owner.role === 'GK') return;
  const o = b.owner, drib = dribScore(o);
  for (const q of o.team.opp.players) {
    if (q.state !== 'ok' || q.stun > 0 || dist(q, b) > 7) continue;
    const m = (o.team.human ? G.diff.stealVsHuman : 1) * (q.team.human ? G.diff.humanSteal : 1);
    if (Math.random() < dt * 1.5 * (q.st.tackling / 70) * (70 / drib) * strengthEdge(q, o) * m) {
      const [mx, my] = Math.hypot(o.vx, o.vy) > 10 ? norm(o.vx, o.vy) : [o.fx, o.fy];
      if (((o.x - q.x) * mx + (o.y - q.y) * my) / (dist(o, q) || 1) > 0.5 && Math.random() < 0.55 * sty(q.team).tackle) {
        o.state = 'down'; o.stateT = 0.8; b.owner = null; b.vx = o.vx * 0.4; b.vy = o.vy * 0.4; b.stealCD = 0.7;   // through the back of him
        emit('foul'); foulCommitted(q, o, { behind: true, hadBall: true }); break;
      }
      if (G.offside && G.offside.team !== q.team) G.offside = null;
      b.owner = q; b.lastTouch = q; b.stealCD = 0.7; b.target = null; o.stun = 0.4; q.think = rand(0.1, 0.25);
      emit('tackle'); break;
    }
  }
}

function contact() {
  const b = G.ball; if (b.owner || b.flightT > 0) return;
  let best = null, bd = 1e9, mode = null;
  for (const t of G.teams) for (const p of t.players) {
    if (p.state === 'down' || p.state === 'dive' || p === b.noTouchP) continue;
    if (p.role === 'GK' && inOwnBox(t, p.x, p.y)) continue;
    // a CPU player who was offside leaves a ball meant for a team-mate
    if (G.offside && G.offside.set.has(p) && b.target && b.target !== p && !(t.human && t.human.player === p)) continue;
    const d = dist(p, b);
    if (b.z < 8 && d < (p.state === 'slide' ? slideReach(p) : 6)) { if (d < bd) { bd = d; best = p; mode = 'foot'; } }
    else if (b.z >= 7 && p.headCD <= 0) {
      // in the air: good headers reach a little further and higher, and good headers and strong men win the duel
      const hd = p.st.heading, air = hd * 0.7 + p.st.strength * 0.3;
      if (b.z < (p.jump > 0 ? 30 : 22) + (hd - 70) * 0.06 && d < 5.5 + hd * 0.022) {
        const sc = d - (air - 70) * 0.04;
        if (sc < bd) { bd = sc; best = p; mode = 'head'; }
      }
    }
  }
  if (!best) return;
  if (offsideTouch(best)) return;
  if (mode === 'foot') {
    if (best.state === 'slide') { if (!best.slideWon) { knock(best); best.slideWon = true; } return; }
    const spd = Math.hypot(b.vx, b.vy);
    if (spd > 270 * PACE * G.weather.touch && !(best.team.human && G.diff.cleanTouch) && Math.random() > best.st.passing / 140) {
      [b.vx, b.vy] = rot(b.vx * -0.25, b.vy * -0.25, rand(-1, 1));
      offsideSnapshot(best);   // (it bounced off him: a touch, so offside is judged afresh from here)
      Object.assign(b, { vz: rand(10, 40), lastTouch: best, noTouchP: best, noTouchT: 0.3, after: null, target: null });
      emit('kick', 80); return;
    }
    if (G.weather.wet > 0.3 && spd > 120 * PACE && Math.random() < 0.2 * G.weather.wet * (1.5 - best.st.dribbling / 100) * (1 + (best.wade || 0) * 2)) {
      // it skids off the wet surface and runs away from him
      const [ux, uy] = norm(b.vx, b.vy);
      offsideSnapshot(best);
      Object.assign(b, { vx: ux * spd * 0.45 + rand(-20, 20), vy: uy * spd * 0.45 + rand(-20, 20), vz: 0,
        lastTouch: best, noTouchP: best, noTouchT: 0.3, after: null, target: null, passer: null });
      ST(best.team, 'skids'); emit('kick', 60); return;
    }
    const from = b.passer;
    G.offside = null;   // he wasn't offside (offsideTouch above), so whoever was is level again
    Object.assign(b, { owner: best, lastTouch: best, after: null, stealCD: 0.35, target: null, passer: null });
    best.think = rand(0.2, 0.35);
    if (from && from !== best && from.team === best.team) received(best, from);
  } else {
    const h = best.team.human; let dx, dy;
    let hSpd = rand(160, 200) * PACE;
    if (h && h.player === best) {
      if (Math.hypot(h.inp.dx, h.inp.dy) > 0.3) [dx, dy] = norm(h.inp.dx, h.inp.dy); else { dx = best.fx; dy = best.fy; }
      const m = best._headK === 'pass' ? aimMate(best, dx, dy, 0.5, 20, ps(200), (q, d, dot) => dot * 100 - d / PS * 0.3) : null;
      if (m) { [dx, dy] = norm(m.x - best.x, m.y - best.y); hSpd = clamp(dist(m, best) / PS * 1.1 + 50, 90, 190) * PACE; }
      else if (best._headK === 'pass') hSpd = 130 * PACE;
      else [dx, dy] = (h.digital && digitalAim(best, dx, dy, best.st.heading)) || rot(dx, dy, (1 - best.st.heading / 100) * 0.12 * rand(-1, 1));
    } else { [dx, dy] = aiHeaderDir(best); [dx, dy] = rot(dx, dy, (1 - best.st.heading / 100) * 0.25 * rand(-1, 1)); }
    const atGoal = Math.hypot(W / 2 - best.x, oppGoalY(best.team) - best.y) < ps(140);
    kick(best, dx, dy, hSpd * (0.83 + best.st.heading * 0.0025), rand(25, 50));
    best._headK = null;
    best.headCD = 0.6; best.jump = 0.25; emit('header');
    ST(best.team, 'headers');
    if (atGoal && dy * best.team.dir > 0.5) ST(best.team, 'headShots');
  }
}

// a completed pass: build the move, and reward a one-two with a burst of pace
function received(m, from) {
  const t = m.team, s = sty(t);
  ST(t, 'comp'); t.chain++;
  if (m._passTo === from && G.clock - m._passT < 2.5) {
    ST(t, 'oneTwos');
  }
}
// the ball has changed hands: this is where counter-presses and counter-attacks start
function turnover(w, who) {
  const l = w.opp, now = G.clock, b = G.ball, fy = toLocal(w, b.x, b.y).fy, s = sty(w);
  ST(w, 'won'); w._wonT = now;
  if (now - w.lostT < 5) ST(w, 'cpWins');
  l.lostT = now; l.chain = 0; w.chain = 0; l.counterT = 0;
  w.progT = now; w.progFy = fy;
  if (fy > 0.66 && who.role !== 'GK') ST(w, 'hiTurn');
  if (s.counter && fy < s.counterZone) {
    w.counterT = now + s.counter; ST(w, 'counters');
  }
}

function separate() {
  const all = G.teams[0].players.concat(G.teams[1].players);
  const taker = G.state === 'setpiece' ? G.sp.taker : null;
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const a = all[i], c = all[j];
    const dx = c.x - a.x, dy = c.y - a.y, d2 = dx * dx + dy * dy;
    if (d2 >= 20 || d2 < 1e-4) continue;
    // the stronger man holds his ground and the weaker one gives way
    const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, wa = 60 + a.st.strength * 0.4, wc = 60 + c.st.strength * 0.4;
    const pa = (4.5 - d) * wc / (wa + wc), pc = (4.5 - d) * wa / (wa + wc);
    if (a !== taker) { a.x -= nx * pa; a.y -= ny * pa; }
    if (c !== taker) { c.x += nx * pc; c.y += ny * pc; }
  }
}

function updatePlayer(p, dt) {
  p.stun = Math.max(0, p.stun - dt); p.headCD -= dt; p.missCD -= dt;
  p.jump = Math.max(0, p.jump - dt); p.kickAnim = Math.max(0, p.kickAnim - dt);
  const wx = G.weather;
  if (wx.patches.length) { surfaceAt(p.x, p.y); p.bog = SURF_W * 0.3 + SURF_M * 0.18; p.wade = SURF_W; p.mud = SURF_M; }   // wading slows him
  if (p.state === 'slide') {
    p.stateT -= dt; const f = Math.exp(-(wx.slideFric - (p.wade || 0) * 0.5) * dt); p.vx *= f; p.vy *= f; slideContact(p);
    if (p.stateT <= 0) { p.state = 'down'; p.stateT = 0.35; }
  } else if (p.state === 'down') {
    p.vx *= 0.8; p.vy *= 0.8; p.stateT -= dt; if (p.stateT <= 0) p.state = 'ok';
  } else if (p.state === 'dive') {
    p.stateT -= dt; const f = Math.exp(-3 * dt); p.vx *= f; p.vy *= f; gkCatch(p);
    if (p.stateT <= 0) { p.state = 'down'; p.stateT = 0.5; }
  } else {
    const h = p.team.human, ovx = p.vx, ovy = p.vy;
    if (G.state === 'halftime' || G.state === 'fulltime') endAI(p);
    else if (h && h.player === p && (G.state === 'play' || G.state === 'setpiece') && !TUNE.autoHuman && !idleAI(h, p)) humanControl(h, p, dt);
    else if (p.role === 'GK') gkAI(p, dt);
    else ai(p, dt);
    if (wx.grip && G.state === 'play' && p.state === 'ok') traction(p, ovx, ovy, dt);
  }
  const ox0 = p.x, oy0 = p.y;
  p.x = clamp(p.x + p.vx * dt, -15, W + 15);
  p.y = clamp(p.y + p.vy * dt, -15, L + 15);
  if (G.state === 'setpiece' && p.team.human && p.team.human.player === p) keepOut(p, dt, ox0, oy0);
  p.anim += Math.hypot(p.vx, p.vy) * dt;
  if (p.sprintT !== G.clock && p.energy < 1) {   // every player's legs recover while he isn't sprinting
    p.energy = Math.min(1, p.energy + SPRINT_GAIN * (0.5 + p.st.stamina / 100) * dt); if (p.energy > 0.35) p.tired = false;
  }
}

// easy: going roughly at the ball (within ~40 degrees of it, and not far off), the smart line to take
function chaseLine(p, i) {
  const b = G.ball, o = b.owner, [sx, sy] = norm(i.dx, i.dy);
  const tgt = o ? (o.team !== p.team && o.role !== 'GK' ? o : null) : b.z < 8 ? b : null;
  if (!tgt) return null;
  const dx = tgt.x - p.x, dy = tgt.y - p.y, d = Math.hypot(dx, dy);
  if (d > ps(45) || (dx * sx + dy * sy) / (d || 1) < 0.75) return null;
  if (!o) return interceptPoint(p);
  const [ux, uy] = norm(W / 2 - o.x, ownGoalY(p.team) - o.y);   // between him and our goal, just ahead of where he's going
  return { x: o.x + o.vx * 0.2 + ux * 3, y: o.y + o.vy * 0.2 + uy * 3 };
}
// easy: with the stick left alone and the ball not his (or coming to him), the man you control plays for himself
function idleAI(h, p) {
  if (!G.diff.idleAI || G.state !== 'play' || p.role === 'GK') return false;
  const i = h.inp, b = G.ball;
  if (Math.hypot(i.dx, i.dy) > 0.3 || BUTTONS.some(k => i.held[k]) || b.owner === p || b.target === p || h.charging || h.shotT) return false;
  return true;
}
// On a wet pitch a player can't change velocity at once (he wanted p.vx/p.vy; he was going ovx/ovy), and a hard
// turn or stop at speed can take his feet away: he goes down and loses the ball. Mud and water make it worse.
function traction(p, ovx, ovy, dt) {
  const wx = G.weather, b = G.ball, bad = 1 + (p.mud || 0) + (p.wade || 0);
  const k = Math.min(1, dt * wx.grip / bad);
  const tvx = p.vx, tvy = p.vy;
  p.vx = ovx + (tvx - ovx) * k; p.vy = ovy + (tvy - ovy) * k;
  const os = Math.hypot(ovx, ovy);
  if (os < p.speed * 0.8 || p.role === 'GK' || p.stun > 0) return;
  const ts = Math.hypot(tvx, tvy);
  // how hard the turn: 0 carrying on, 1 a right angle, 2 straight back (or a dead stop)
  const turn = ts < os * 0.3 ? 1.6 : 1 - (ovx * tvx + ovy * tvy) / (os * ts);
  if (turn < 0.7) return;
  const balance = 1.5 - (p.st.dribbling * 0.6 + p.st.strength * 0.4) / 100;   // the nimble and the strong keep their feet
  if (Math.random() > wx.slip * (turn - 0.6) * balance * bad * dt) return;
  p.state = 'down'; p.stateT = 0.75; p.vx = ovx * 0.7; p.vy = ovy * 0.7;
  if (b.owner === p) Object.assign(b, { owner: null, vx: ovx * 0.9, vy: ovy * 0.9, vz: 0, lastTouch: p, noTouchP: p, noTouchT: 0.35, target: null, after: null });
  ST(p.team, 'slips');
  emit('slip', p);
}

// ---------- ball ----------
function updateBall(dt) {
  const b = G.ball;
  b._pz = b.z;
  b.noTouchT -= dt; if (b.noTouchT <= 0) b.noTouchP = null;
  b.flightT -= dt;
  if (b.owner) {
    const p = b.owner;
    if (G.state === 'setpiece' && G.sp.taker === p) { b.x = G.sp.x; b.y = G.sp.y; }
    else {
      const ahead = 4.5 + Math.min(Math.hypot(p.vx, p.vy) / PACE, 90) / 90 * 2.5, k = Math.min(1, dt * 20);
      b.x += (p.x + p.fx * ahead - b.x) * k; b.y += (p.y + p.fy * ahead - b.y) * k;
    }
    b.z = 0; b.vz = 0; b.spin = 0; b.vx = p.vx; b.vy = p.vy; b.lastTouch = p; b.indirect = null;
    b.roll += Math.hypot(p.vx, p.vy) * dt;
    return;
  }
  // aftertouch: sideways = bend, back = lift, forward = keep it low
  const a = b.after;
  if (a) {
    a.t -= dt;
    if (a.t <= 0 || b.lastTouch !== a.p || G.state !== 'play') b.after = null;
    else {
      const i = a.h.inp, m = Math.hypot(i.dx, i.dy);
      if (m > 0.3) {
        const ix = i.dx / m, iy = i.dy / m;
        const cross = a.kx * iy - a.ky * ix, along = a.kx * ix + a.ky * iy;
        b.spin = clamp(b.spin + cross * 900 * dt, -280, 280);
        if (along < -0.4) { b.vz += 280 * dt * -along; const f = 1 - 0.6 * dt; b.vx *= f; b.vy *= f; }
        else if (along > 0.4 && b.z > 0.5) b.vz -= 320 * dt * along;
      }
    }
  }
  const wx = G.weather;
  if (wx.wx && b.z > 1) { b.vx += wx.wx * dt; b.vy += wx.wy * dt; }   // the wind carries a ball in the air
  const sp = Math.hypot(b.vx, b.vy);
  if (sp > 5 && b.spin) {
    const ux = b.vx / sp, uy = b.vy / sp;
    b.vx += -uy * b.spin * dt; b.vy += ux * b.spin * dt;
    const ns = Math.hypot(b.vx, b.vy); b.vx *= sp / ns; b.vy *= sp / ns;
  }
  b.spin *= Math.exp(-(b.z > 0.5 ? 0.5 : 6) * dt);
  if (b.z > 0 || b.vz !== 0) {
    b.vz -= GRAV * dt; b.z += b.vz * dt;
    if (b.z <= 0) {
      b.z = 0;
      if (wx.patches.length) surfaceAt(b.x, b.y); else SURF_W = SURF_M = 0;
      if (b.vz < -70 && SURF_W > 0.3) {   // drops in a puddle: it plugs with a splash
        b.vz = 0; b.vx *= 0.4; b.vy *= 0.4; emit('splash', { x: b.x, y: b.y, big: 2 });
      } else if (b.vz < -70) {
        const k = wx.rebound - 0.25 * SURF_M, h = wx.skid - 0.3 * SURF_M;   // mud kills the bounce
        b.vz = -b.vz * k; b.vx *= h; b.vy *= h; emit('bounce');
        if (wx.wet > 0.3) emit('splash', { x: b.x, y: b.y, big: SURF_M > 0.3 ? 1 : 0 });
      } else b.vz = 0;
    }
  }
  const vn = G.venue;
  if (b.z <= 0.5 && G.state === 'play' && sp > 5) {
    if (vn.slope) b.vx += vn.slope * dt;   // a hillside pitch: it runs away downhill
    // a bumpy pitch: now and then a rolling ball hits a lump, hops and kicks off line
    if (vn.bobble && sp > 60 && Math.random() < vn.bobble * dt * sp / 160) {
      [b.vx, b.vy] = rot(b.vx, b.vy, rand(-0.18, 0.18) * vn.bobble);
      b.vz = rand(12, 34) * Math.min(1, sp / 200); b.z = 0.6; emit('bobble', { x: b.x, y: b.y });
    }
  }
  let fr = b.z > 0.5 ? AIR_FRICTION : wx.fric;
  if (b.z <= 0.5 && wx.patches.length) {   // rolling into standing water or mud, it dies
    surfaceAt(b.x, b.y); fr += SURF_W * 7 + SURF_M * 2.2;
    const inW = SURF_W > 0.25;
    if (inW && !b.inWater && sp > 50) emit('splash', { x: b.x, y: b.y, big: sp > 160 ? 2 : 1 });
    b.inWater = inW;
  }
  const f = Math.exp(-fr * dt);
  b.vx *= f; b.vy *= f;
  if (b.z === 0 && Math.hypot(b.vx, b.vy) < 3) { b.vx = 0; b.vy = 0; }
  if (G.state === 'halftime' || G.state === 'fulltime') { b.vx *= 0.95; b.vy *= 0.95; }
  const py = b.y, px = b.x;
  b.x += b.vx * dt; b.y += b.vy * dt; b.roll += Math.hypot(b.vx, b.vy) * dt;
  goalFrame(b, py);
  netWalls(b, px, py);
  if (G.state === 'out' || (G.state === 'goal' && !b.inNet)) outOfBounds(b, px, py);
  else if (G.state === 'halftime' || G.state === 'fulltime') backStop(b);   // (still rolling at the whistle)
}

// The nets from the outside (and from inside, once it's in there without a goal: through a hole, say): a ball
// coming back off the boards, or a shot that clipped the side netting, hits the back, the sides or the roof
// and drops dead against it, unless it finds a hole. A goal's own ball (inNet) is handled by updateBall.
function netWalls(b, px, py) {
  if (b.inNet || b.owner || G.venue.net === 'none' || b.z >= GOAL_H + 1) return;
  const below = b.z < GOAL_H - 1;   // (under the bar: the back and the sides; above it, only the roof)
  const xl = W / 2 - GOAL_W / 2, xr = W / 2 + GOAL_W / 2, sp = Math.hypot(b.vx, b.vy);
  for (const top of [true, false]) {
    const g0 = top ? 0 : L, gb = top ? -GOAL_D : L + GOAL_D, ylo = Math.min(g0, gb), yhi = Math.max(g0, gb);
    const hit = (u, part) => emit('netout', { top, u: clamp(u, 0, 1), part, hard: sp > 120 * PACE });
    // the back
    if ((py - gb) * (b.y - gb) < 0 || (b.y === gb && py !== gb)) {
      const f = (gb - py) / ((b.y - py) || 1e-6), x = px + (b.x - px) * f;
      if (x > xl && x < xr && below) {
        const hs = G.venue.holes && G.venue.holes[top ? 'top' : 'bottom'];
        const hole = hs && hs.find(([u, hz, rx, rz]) => ((x - (xl + u * GOAL_W)) / (rx - 1)) ** 2 + ((b.z - hz) / (rz - 1)) ** 2 < 1);
        if (!hole) { b.y = gb + Math.sign(py - gb) * 0.6; b.vy *= -0.18; b.vx *= 0.55; b.vz *= 0.5; b.spin = 0; hit((x - xl) / GOAL_W, 'back'); }
      }
    }
    // the sides
    for (const sx of [xl, xr]) {
      if ((px - sx) * (b.x - sx) >= 0) continue;
      const f = (sx - px) / ((b.x - px) || 1e-6), y = py + (b.y - py) * f;
      if (y > ylo + 0.3 && y < yhi - 0.3 && below) { b.x = sx + Math.sign(px - sx) * 0.6; b.vx *= -0.18; b.vy *= 0.55; b.vz *= 0.5; b.spin = 0; hit(sx === xl ? 0.1 : 0.9, 'side'); }
    }
    // the roof: it drops onto the top of the net and bobbles off it
    if (b.x > xl && b.x < xr && b.y > ylo && b.y < yhi && b._pz >= GOAL_H && b.z < GOAL_H && b.vz < 0) {
      b.z = GOAL_H;
      if (b.vz < -25) { b.vz = -b.vz * 0.25; b.vx *= 0.7; b.vy *= 0.7; hit((b.x - xl) / GOAL_W, 'roof'); }
      else {   // come to rest on it: the net sags and it rolls off the nearest edge
        const ex = b.x - W / 2, ey = b.y - (g0 + gb) / 2, edge = Math.abs(ex) / (GOAL_W / 2) > Math.abs(ey) / (GOAL_D / 2);
        const roll = 30 * PACE;
        b.vz = 0; if (edge) b.vx = Math.sign(ex || 1) * Math.max(Math.abs(b.vx), roll); else b.vy = Math.sign(gb - g0) * Math.max(Math.abs(b.vy), roll);
      }
    }
  }
}

function goalFrame(b, py) {
  for (const gy of [0, L]) {
    if (b.z < GOAL_H) for (const px of [W / 2 - GOAL_W / 2, W / 2 + GOAL_W / 2]) {
      const dx = b.x - px, dy = b.y - gy, d = Math.hypot(dx, dy);
      if (d < 2.5 && d > 1e-3) {
        const nx = dx / d, ny = dy / d, vn = b.vx * nx + b.vy * ny;
        if (vn < 0) { b.vx -= 1.6 * vn * nx; b.vy -= 1.6 * vn * ny; b.spin = 0; emit('post'); }
        b.x = px + nx * 2.5; b.y = gy + ny * 2.5;
      }
    }
    const crossed = gy === 0 ? py >= 0 && b.y < 0 : py <= L && b.y > L;
    if (crossed && Math.abs(b.x - W / 2) < GOAL_W / 2 && b.z >= GOAL_H - 1 && b.z < GOAL_H + 3) {
      b.vy = -b.vy * 0.5; b.y = gy === 0 ? 0.5 : L - 0.5;
      b.vz = b.z > GOAL_H + 0.5 ? Math.abs(b.vz) * 0.4 + 30 : -Math.abs(b.vz) * 0.3;
      emit('post');
    }
  }
  if (b.inNet) {
    const yl = b.inNet < 0 ? -GOAL_D + 1 : L + 1, yh = b.inNet < 0 ? -1 : L + GOAL_D - 1;
    const xl = W / 2 - GOAL_W / 2 + 1, xh = W / 2 + GOAL_W / 2 - 1;
    if (b.inNet < 0 ? b.y < yl : b.y > yh) {   // at the back of the net: through a hole in it, or stopped
      const hs = G.venue.holes && G.venue.holes[b.inNet < 0 ? 'top' : 'bottom'];
      const hole = hs && hs.find(([u, hz, rx, rz]) => ((b.x - (W / 2 - GOAL_W / 2 + u * GOAL_W)) / (rx - 1)) ** 2 + ((b.z - hz) / (rz - 1)) ** 2 < 1);
      if (hole) { b.inNet = 0; b.vx *= 0.9; b.vy *= 0.85; emit('nethole', { top: b.y < 0 }); return; }
    }
    if (b.y < yl || b.y > yh) { b.y = clamp(b.y, yl, yh); b.vy *= -0.2; b.vx *= 0.5; }
    if (b.x < xl || b.x > xh) { b.x = clamp(b.x, xl, xh); b.vx *= -0.2; }
    if (b.z > GOAL_H - 1) { b.z = GOAL_H - 1; b.vz = Math.min(b.vz, 0); }
  }
}

// ---------- rules ----------
function checkRules() {
  const b = G.ball;
  if (G.state !== 'play') return;
  if ((b.y < 0 || b.y > L || b.x < 0 || b.x > W) && G.adv) {   // out of play while the ref waits on an advantage
    const a = G.adv;
    if (!a.on) { callStop('freekick', a.team, a.x, a.y, a.off, a.vic); return; }
    G.adv = null;
  }
  if (b.y < 0 || b.y > L) {
    const top = b.y < 0;
    const att = G.teams.find(t => oppGoalY(t) === (top ? 0 : L)), def = att.opp;
    if (Math.abs(b.x - W / 2) < GOAL_W / 2 && b.z < GOAL_H) {
      if (!(b.indirect && b.lastTouch === b.indirect)) { scoreGoal(att, top); return; }
      emit('label', 'INDIRECT - NO GOAL');   // straight in from an indirect free kick: a goal kick (or corner) instead
    }
    const lt = b.lastTouch ? b.lastTouch.team : att;
    if (lt === def) ballOut('corner', att, b.x < W / 2 ? 2 : W - 2, top ? 2 : L - 2);
    else ballOut('goalkick', def, W / 2 + ps(b.x < W / 2 ? -30 : 30), top ? SIX_D - 6 : L - SIX_D + 6);
    return;
  }
  if (b.x < 0 || b.x > W) {
    const lt = b.lastTouch ? b.lastTouch.team : G.teams[0];
    startSetPiece('throw', lt.opp, b.x < 0 ? 0 : W, clamp(b.y, 4, L - 4));
  }
}

// The ball stays live (for the eye) until it has hit the boards or landed in the crowd.
function ballOut(type, team, x, y) {
  const b = G.ball;
  G.state = 'out'; G.stateT = 0; G.pending = [type, team, x, y];
  b.owner = null; b.after = null; b.target = null; b.inCrowd = false;
  resetHumans();
  emit('out', type);
}
// Advertising boards stand 10 high just behind the lines; over them is the front wall, then the crowd.
const BOARD_H = 10;
function outOfBounds(b, px, py) {
  const hit = (pos, prev, line, dir) => (dir < 0 ? pos < line && prev >= line : pos > line && prev <= line);
  backStop(b);
  if (b.inCrowd) { b.vx *= 0.8; b.vy *= 0.8; b.vz = 0; b.z = G.venue.crowdZ; return; }
  // the boards: low balls bounce back off them
  if (b.z < BOARD_H) {
    for (const [line, axis, dir] of [[-27, 'y', -1], [L + 37, 'y', 1], [-23, 'x', -1], [W + 23, 'x', 1]]) {
      const pos = b[axis], prev = axis === 'y' ? py : px;
      if (hit(pos, prev, line, dir)) {
        b[axis] = line - dir * 0.5;
        const k = G.state === 'goal' ? 0.12 : 0.45;   // (a goal gone through the net dies against the fence behind)
        if (axis === 'y') { b.vy = -b.vy * k; b.vx *= 0.8; } else { b.vx = -b.vx * k; b.vy *= 0.8; }
        emit('board', Math.hypot(b.vx, b.vy));
      }
    }
  }
  // the crowd catches anything that drops among them
  const inStand = b.y < -46 || b.y > L + 46 || b.x < -31 || b.x > W + 31;
  const atBack = b.y <= -102 || b.y >= L + 102 || b.x <= -102 || b.x >= W + 102;   // (backStop has stopped it there)
  if (inStand && ((b.z < 16 && b.vz < 0) || atBack)) { b.inCrowd = true; b.z = G.venue.crowdZ; emit('crowdball'); }
}

// the back of the stand (or the street, or the sea) stops anything: the ball never leaves the ground
function backStop(b) {
  if (b.y < -102 || b.y > L + 102) { b.y = clamp(b.y, -102, L + 102); b.vy = 0; }
  if (b.x < -102 || b.x > W + 102) { b.x = clamp(b.x, -102, W + 102); b.vx = 0; }
}

function scoreGoal(team, top) {
  const b = G.ball, sc = b.lastTouch;
  if (G.pen && G.pen.kicked && G.pen.taker.team === team) ST(team, 'penGoals');
  G.adv = null; G.offside = null;
  team.score++; ST(team, 'goals'); if (countering(team)) ST(team, 'cGoals');
  { const age = G.clock - (team._wonT || 0); ST(team, age < 4 ? 'gA4' : age < 10 ? 'gA10' : 'gA99'); ST(team, sc && sc.team === team && b.z > 6 ? 'gHead' : 'gFoot'); ST(team, 'gDist', sc ? Math.hypot(W / 2 - sc.x, oppGoalY(team) - sc.y) : 0); }
  G.state = 'goal'; G.stateT = 0;
  b.owner = null; b.inNet = G.venue.net === 'none' ? 0 : top ? -1 : 1; b.after = null;   // (a bare frame: it rolls on behind)
  resetHumans();
  G.lastGoal = { team, scorer: sc ? sc.name : '', og: !!(sc && sc.team !== team), minute: minute(),
    scorerP: sc && sc.team === team ? sc : null, end: top ? -1 : 1 };
  G.goals.push(G.lastGoal);
  emit('goal', G.lastGoal);
}

// ---------- fouls, advantage, cards, offside ----------
const TEN_YARDS = Math.round(ps(55));
// offside line for team t: depth (along t's attack) of the second-last opponent, keeper included
function secondLast(t) {
  const ds = t.opp.players.map(q => q.y * t.dir).sort((a, c) => c - a);
  return ds.length > 1 ? ds[1] : ds.length ? ds[0] : -1e9;
}
// in the opponents' half, and beyond both the ball and the second-last opponent (level is onside)
const inOffsidePos = (q, line, ballD) => (q.y - L / 2) * q.team.dir > 0 && q.y * q.team.dir > Math.max(line, ballD) + 1;
// Judged the moment a team-mate plays or touches the ball: who's in an offside position then is remembered (with
// where the line was, for the picture shown when it's given) until someone else touches it.
function offsideSnapshot(p) {
  const t = p.team, line = secondLast(t), bd = G.ball.y * t.dir, set = new Map();
  for (const q of t.players) if (q !== p && q.role !== 'GK' && inOffsidePos(q, line, bd)) set.set(q, { x: q.x, y: q.y });
  G.offside = set.size ? { team: t, set, from: p, pass: !!G._passing, t: G.clock, lineY: line * t.dir, ballY: G.ball.y,
    lineMan: t.opp.players.slice().sort((a, c) => c.y * t.dir - a.y * t.dir)[1] || null } : null;
}
// a player who was offside when it was played gets involved: flag up
function offsideTouch(q) {
  const o = G.offside;
  if (!o || o.team !== q.team || !o.set.has(q)) return false;
  const at = o.set.get(q);
  ST(q.team, 'offsides'); ST(q.team, o.pass ? 'offPass' : o.from.role === 'GK' ? 'offGK' : 'offLoose');
  callStop('offside', q.team.opp, at.x, at.y, null, null);
  emit('offside', { x: at.x, y: at.y, team: q.team, p: q, from: o.from, t0: o.t, lineY: o.lineY, ballY: o.ballY, lineMan: o.lineMan });
  return true;
}
function foulCommitted(off, vic, how) {
  if (G.state !== 'play') return;
  const F = vic.team;
  ST(off.team, 'fouls');
  const card = judgeCard(off, vic, how);
  if (card) G.pendingCards.push({ p: off, color: card });
  if (inOwnBox(off.team, vic.x, vic.y)) { ST(F, 'pens'); callStop('penalty', F, vic.x, vic.y, off, vic); return; }
  if (G.adv) { const a = G.adv; callStop('freekick', a.team, a.x, a.y, a.off, a.vic); return; }   // a second foul: enough
  // in their attacking half the ref waits a moment to see if the fouled side keeps it
  if (toLocal(F, vic.x, vic.y).fy > 0.4) { G.adv = { team: F, x: vic.x, y: vic.y, off, vic, t0: G.clock, on: false }; return; }
  callStop('freekick', F, vic.x, vic.y, off, vic);
}
function judgeCard(off, vic, how) {
  const t = off.team, dG = Math.hypot(W / 2 - vic.x, ownGoalY(t) - vic.y);
  // denying an obvious goal: he had it, he was through on goal, and nobody else was back
  const cover = t.players.some(q => q !== off && q.role !== 'GK' && (q.y - vic.y) * vic.team.dir > 0);
  const [vx, vy] = norm(vic.vx, vic.vy), [gx, gy] = norm(W / 2 - vic.x, ownGoalY(t) - vic.y);
  if (how.hadBall && dG < ps(180) && !cover && vx * gx + vy * gy > 0.5 && Math.random() < 0.6) return 'red';
  let sev = rand(0, 0.35) + (how.behind ? 0.3 : 0) + (how.late ? 0.3 : 0) + (how.slide ? 0.12 : 0);
  if (t.human) sev *= G.diff.cardMul;
  if (sev > 1.04) return 'red';
  if (sev > 0.58) return 'yellow';   // (a second one becomes red2 when it's shown: see book)
  return null;
}
// play stops: the free kick (or penalty, or offside) is set up from the 'foul' state
function callStop(kind, team, x, y, off, vic) {
  const b = G.ball;
  G.adv = null; G.offside = null;
  G.state = 'foul'; G.stateT = 0;
  const f = G.foul = { kind, team, x: clamp(x, 3, W - 3), y: clamp(y, 3, L - 3), off, vic, indirect: kind === 'offside' };
  if (kind === 'penalty') { f.x = W / 2; f.y = oppGoalY(team) - team.dir * SPOT_D; }
  if (kind === 'freekick') f.wallSpots = pickWall(f);
  Object.assign(b, { owner: null, after: null, target: null, passer: null }); b.vx *= 0.3; b.vy *= 0.3;
  resetHumans();
  ST(team, kind === 'penalty' ? 'penAwarded' : 'freekicks');
  emit('stop', f);
}
function restartFoul() {
  const f = G.foul, T = f.team; G.foul = null;
  if (f.kind === 'penalty') {
    const taker = T.players.filter(q => q.role !== 'GK').sort((a, c) => c.st.shooting - a.st.shooting)[0];
    startSetPiece('penalty', T, f.x, f.y, taker, 0, T.dir);
    G.pen = { gk: T.opp.players[0], taker, kicked: 0, dived: false, spot: { x: f.x, y: f.y } };
    return;
  }
  const taker = inOwnBox(T, f.x, f.y) ? T.players[0] : null;
  const [fx, fy] = taker ? [0, T.dir] : norm(W / 2 - f.x, oppGoalY(T) - f.y);
  startSetPiece('freekick', T, f.x, f.y, taker, fx, fy);
  G.sp.indirect = f.indirect; G.sp.wallSpots = f.wallSpots;
}
// a wall in shooting range: 2-5 men, ten yards off, lined up to cover the near post
function pickWall(f) {
  const D = f.team.opp, gy = ownGoalY(D), d = Math.hypot(W / 2 - f.x, gy - f.y);
  if (d > ps(235) || Math.abs(f.x - W / 2) > d * 0.8) return null;
  const n = d < ps(130) ? 5 : d < ps(165) ? 4 : d < ps(200) ? 3 : 2;
  const ax = W / 2 + Math.sign(f.x - W / 2) * GOAL_W * 0.2, [ux, uy] = norm(ax - f.x, gy - f.y);
  const c = { x: f.x + ux * TEN_YARDS, y: f.y + uy * TEN_YARDS };
  const men = D.players.filter(q => q.role !== 'GK').sort((a, q) => dist(a, c) - dist(q, c)).slice(0, n);
  const spots = new Map();
  men.forEach((q, k) => { const o = (k - (n - 1) / 2) * 7; spots.set(q, { x: c.x - uy * o, y: c.y + ux * o }); });
  return spots;
}
// where everyone stands for a free kick or a penalty
function restartSpot(p, R) {
  const t = p.team, T = R.team, D = T.opp, kind = R.type || R.kind, ball = { x: R.x, y: R.y };
  let h = homePos(p);
  if (kind === 'penalty') {   // everyone outside the box and the D, behind the ball
    const gy = ownGoalY(D), away = gy === 0 ? 1 : -1;
    h = { x: clamp(h.x, W / 2 - BOX_W / 2 + 6, W / 2 + BOX_W / 2 - 6), y: gy + away * (BOX_D + (t === T ? 6 : 12)) };
  } else if (R.wallSpots && R.wallSpots.has(p)) return R.wallSpots.get(p);
  else if (t === T && R.wallSpots && (p.role === 'FW' || p.role === 'MF')) {   // attackers into the box, staying onside
    const k = (p.idx * 37) % 5, gy = oppGoalY(T);
    h = { x: W / 2 + ps((k - 2) * 22), y: gy - T.dir * ps(30 + (p.idx % 3) * 16) };
    const lim = secondLast(T) - 3;
    if (h.y * T.dir > lim) h.y = lim * T.dir;
  }
  if (t === D) {   // ten yards back (and out of the D for a penalty)
    const d = dist(h, ball) || 1, r = kind === 'penalty' ? TEN_YARDS + 2 : TEN_YARDS + 1;
    if (d < r) h = { x: ball.x + (h.x - ball.x) / d * r, y: ball.y + (h.y - ball.y) / d * r };
  } else if (kind === 'penalty') { const d = dist(h, ball) || 1; if (d < TEN_YARDS + 2) h = { x: ball.x + (h.x - ball.x) / d * (TEN_YARDS + 2), y: ball.y + (h.y - ball.y) / d * (TEN_YARDS + 2) }; }
  return { x: clamp(h.x, 6, W - 6), y: clamp(h.y, 6, L - 6) };
}
// At a restart, the man you control can't go where the rules say he can't (the CPU's men already keep out):
// the other half and the centre circle at a kick-off, ten yards from the ball at the other side's free kick or
// corner (a little less at a throw), out of the box at their goal kick, out of the box and the D at a penalty.
// Just over the line he's stopped at it; standing well inside when the whistle went, he walks out.
function legalSpot(p, x0, y0) {
  const sp = G.sp, t = p.team, ball = { x: sp.x, y: sp.y };
  if (sp.taker === p || p.state !== 'ok') return null;
  let x = x0, y = y0;
  const away = (cx, cy, r) => {
    const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy);
    if (d >= r) return;
    const [ux, uy] = d > 0.01 ? [dx / d, dy / d] : [0, cy < L / 2 ? 1 : -1];
    x = cx + ux * r; y = cy + uy * r;
  };
  if (sp.type === 'kickoff') {
    const own = ownGoalY(t) === 0 ? -1 : 1;   // the half he defends
    if ((y - L / 2) * own < 2) y = L / 2 + own * 2;
    away(W / 2, L / 2, CIRCLE_R + 2);
  } else if (sp.type === 'penalty') {
    if (G.pen && G.pen.gk === p) return null;
    const D = sp.team.opp, gy = ownGoalY(D);
    if (inOwnBox(D, x, y)) y = gy === 0 ? BOX_D + 2 : L - BOX_D - 2;
    away(ball.x, ball.y, TEN_YARDS + 2);
  } else if (t !== sp.team) {
    if (sp.type === 'goalkick' && inOwnBox(sp.team, x, y)) { const gy = ownGoalY(sp.team); y = gy === 0 ? BOX_D + 2 : L - BOX_D - 2; }
    away(ball.x, ball.y, sp.type === 'throw' ? ps(24) : TEN_YARDS);
  } else return null;
  return x === x0 && y === y0 ? null : { x, y };
}
function keepOut(p, dt, ox, oy) {
  const q0 = legalSpot(p, ox, oy), d0 = q0 ? Math.hypot(q0.x - ox, q0.y - oy) : 0;
  if (q0 && d0 >= 3) {   // he was well inside when the whistle went: he walks out, whatever the stick says
    const s = Math.min(d0, pace(p) * 0.8 * dt);
    p.x = ox + (q0.x - ox) / d0 * s; p.y = oy + (q0.y - oy) / d0 * s;
    p.vx = (q0.x - ox) / d0 * pace(p) * 0.8; p.vy = (q0.y - oy) / d0 * pace(p) * 0.8;
    return;
  }
  const q = legalSpot(p, p.x, p.y);
  if (q) { p.x = q.x; p.y = q.y; }   // outside, or as good as: held at the line
}

// cards are shown at the next stoppage: the ref walks over and holds it up; a red means off you go
const cardBusy = () => !!G.cardShow || G.pendingCards.length > 0;
// put a card in the book: a yellow on a man already booked is his second, and off he goes
function book(c) {
  let color = c.color;
  if (color === 'yellow') { if (c.p.yellow) color = 'red2'; else c.p.yellow = 1; }
  ST(c.p.team, color === 'yellow' ? 'yellows' : 'reds');
  return color;
}
function cards() {
  const cs = G.cardShow;
  if (cs && G.clock - cs.t0 > 1.8) { if (cs.color !== 'yellow') sendOff(cs.p); G.cardShow = null; }
  if (!G.cardShow && G.pendingCards.length && G.state !== 'play' && G.state !== 'halftime' && G.state !== 'fulltime') {
    const c = G.pendingCards.shift();
    if (!c.p.team.players.includes(c.p)) return;
    G.cardShow = { p: c.p, color: book(c), t0: G.clock };
    emit('card', G.cardShow);
  }
}
function sendOff(p) {
  const t = p.team, i = t.players.indexOf(p);
  if (i < 0) return;
  t.players.splice(i, 1);
  Object.assign(p, { sentOff: true, state: 'ok', vx: 0, vy: 0, jump: 0 });
  if (p.role === 'GK' && t.players.length) {   // no keeper left: the defender nearest his own goal puts the gloves on
    const gy = ownGoalY(t), pool = t.players.filter(q => q.role === 'DF');
    const k = (pool.length ? pool : t.players).reduce((a, q) => (Math.abs(q.y - gy) < Math.abs(a.y - gy) ? q : a));
    t.players.splice(t.players.indexOf(k), 1); t.players.unshift(k);   // (players[0] is the keeper everywhere)
    k.role = 'GK'; k.st.keeping = Math.max(k.st.keeping, 40); k._mark = null; k._slot = null; k._spot = null;
    for (const h of G.humans) if (h.player === k) h.player = null;
    for (const q of t.opp.players) if (q._mark === k) q._mark = null;
  }
  G.offPitch.push(p);
  for (const h of G.humans) if (h.player === p) h.player = null;
  for (const q of t.opp.players) if (q._mark === p) q._mark = null;
  const b = G.ball;
  if (G.state === 'setpiece' && G.sp.taker === p) {
    const nt = nearestTo(t.players.filter(q => q.role !== 'GK'), G.sp) || t.players[0];
    G.sp.taker = nt; b.owner = nt; const tp = takerSpot(G.sp, nt.fx, nt.fy); nt.x = tp.x; nt.y = tp.y;
  } else if (b.owner === p) b.owner = null;
  if (G.sp && G.sp.mate === p) G.sp.mate = G.sp.taker;
  emit('sentoff', p);
}
// the advantage: if the fouled side has it within a moment, play on; if they lose it soon after, bring it back
function advantage() {
  const a = G.adv; if (!a) return;
  const age = G.clock - a.t0, o = G.ball.owner;
  if (!a.on) {
    if (o && o.team === a.team && o !== a.vic) { a.on = true; a.t0 = G.clock; ST(a.team, 'advantages'); emit('label', 'ADVANTAGE'); }
    else if ((o && o.team !== a.team) || age > 0.7) callStop('freekick', a.team, a.x, a.y, a.off, a.vic);
  } else if (o && o.team !== a.team && age < 2.5) callStop('freekick', a.team, a.x, a.y, a.off, a.vic);
  else if (age >= 2.5) G.adv = null;
}

// ---------- half time / full time ----------
// Each player gets a little plan when the whistle goes. The sim moves them; p.act tells the renderer
// what they're doing (walk, trudge, celebrate, sad, hug, shake, applaud, hips, stretch, idle).
const hrand = (p, k) => { let h = Math.imul((p.idx + 1) * 2654435761 ^ (p.team === G.teams[0] ? 0 : 0x9e37) ^ k * 40503, 1597334677); h ^= h >>> 15; return ((h >>> 0) % 1000) / 1000; };
const BENCH_X = -24;                                   // the dugouts sit just off the left touchline at halfway
const benchY = t => L / 2 + (t === G.teams[0] ? -26 : 26);
function pairUp(A, B, n) {   // pair up to n players across the teams, nearest first
  const pairs = [], free = B.filter(q => q.role !== 'GK');
  const order = A.filter(q => q.role !== 'GK').sort((a, c) => hrand(a, 7) - hrand(c, 7));
  for (const a of order) {
    if (pairs.length >= n || !free.length) break;
    const b = nearestTo(free, a); if (dist(a, b) > ps(170)) continue;
    free.splice(free.indexOf(b), 1); pairs.push([a, b]);
  }
  for (const [a, b] of pairs) {
    // meet side by side (reads best on screen), a hand's reach apart
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, ux = b.x >= a.x ? 1 : -1;
    a.end.shake = { partner: b, x: mx - ux * 5, y: my, fx: ux, fy: 0, at: a.end.shakeAt };
    b.end.shake = { partner: a, x: mx + ux * 5, y: my, fx: -ux, fy: 0, at: a.end.shakeAt };
    b.end.shakeAt = a.end.shakeAt;
  }
}
function planEnd() {
  const [A, B] = G.teams, all = A.players.concat(B.players);
  for (const p of all) { p._arr = false; p.act = null; p.end = { delay: hrand(p, 1) * 1.4, shakeAt: 0 }; }
  if (G.state === 'halftime') {
    for (const p of all) {
      const behind = p.team.score < p.team.opp.score;
      Object.assign(p.end, { tx: BENCH_X + hrand(p, 2) * 8, ty: benchY(p.team) + (hrand(p, 3) - 0.5) * 30,
        speed: 0.28 + hrand(p, 4) * 0.1, walk: behind ? 'trudge' : 'walk',
        wait: ['hips', 'idle', 'stretch', 'tired'][Math.floor(hrand(p, 5) * 4)] });
    }
    return;
  }
  const win = A.score > B.score ? A : B.score > A.score ? B : null;
  for (const p of all) {
    p.end.kind = !win ? 'draw' : p.team === win ? 'win' : 'lose';
    p.end.shakeAt = win ? 3 + hrand(p, 6) * 2 : 0.8 + hrand(p, 6);
    p.end.sadFor = 2 + hrand(p, 8) * 2.5;
    // fans to applaud: the stand on the nearer touchline
    p.end.ax = p.x < W / 2 ? 14 : W - 14; p.end.afx = p.x < W / 2 ? -1 : 1;
  }
  pairUp(A.players, B.players, win ? 4 : 10);
}
function endAI(p) {
  const e = p.end, T = G.stateT, t = p.team;
  if (!e) return;
  if (G.state === 'halftime') {
    if (T < e.delay) { p.act = e.wait; walkTo(p, p.x, p.y, 0); return; }
    p.act = walkTo(p, e.tx, e.ty, e.speed, 1, 0) ? 'idle' : e.walk; return;
  }
  // full time
  const sh = e.shake;
  if (sh && !sh.done && T >= sh.at) {
    const there = walkTo(p, sh.x, sh.y, 0.42, sh.fx, sh.fy), q = sh.partner;
    if (there && q.end.shake && Math.hypot(q.x - q.end.shake.x, q.y - q.end.shake.y) < 6) {
      if (!sh.t0) { sh.t0 = T; q.end.shake.t0 = T; }
      p.act = 'shake'; p.fx = sh.fx; p.fy = sh.fy;
      if (T - sh.t0 > 1.5) { sh.done = true; e.after = T; }
    } else p.act = there ? 'idle' : 'walk';
    return;
  }
  const tunnel = () => { p.act = walkTo(p, BENCH_X, benchY(t), 0.24, 1, 0) ? 'idle' : 'trudge'; };
  const applaud = () => { p.act = walkTo(p, e.ax, clamp(p.y, 40, L - 40), 0.3, e.afx, 0) ? 'applaud' : 'walk'; };
  if (e.kind === 'win') {
    if (T < 2.6) {   // wheel away and pile together
      const c = t.players[t.players.length - 1]; p.act = 'celebrate';
      if (p === c) walkTo(p, p.x, p.y, 0); else walkTo(p, c.x + ((p.idx % 3) - 1) * 7, c.y + (((p.idx >> 2) % 3) - 1) * 6, 0.8);
      return;
    }
    if (T < 4.6 && !sh) { p.act = 'hug'; walkTo(p, p.x, p.y, 0); return; }
    if (p.role === 'GK' && T < 4) { p.act = 'celebrate'; walkTo(p, p.x, p.y, 0); return; }
    applaud(); return;
  }
  if (e.kind === 'lose') {
    if (T < e.sadFor && !(sh && sh.done)) { p.act = 'sad'; walkTo(p, p.x, p.y, 0); return; }
    tunnel(); return;
  }
  // draw: a moment of hands on hips, handshakes, then a clap for the fans
  if (T < 0.8) { p.act = 'hips'; walkTo(p, p.x, p.y, 0); return; }
  if (sh && sh.done && T - e.after < 0.8) { p.act = 'idle'; return; }
  if (hrand(p, 9) < 0.4) tunnel(); else applaud();
}

// possession changes, the possession clock, and match stats
function track(dt) {
  const b = G.ball, o = b.owner;
  if (o) {
    if (G._ownT && G._ownT !== o.team) turnover(o.team, o);
    G._ownT = o.team;
    const t = o.team, fy = toLocal(t, b.x, b.y).fy;
    ST(t, 'poss', dt);
    if (fy > t.progFy + 0.07 || o.role === 'GK') { t.progFy = fy; t.progT = G.clock; }
  }
  if ((G._lineT = (G._lineT || 0) - dt) <= 0) {   // where each team's back line sits, sampled when defending
    G._lineT = 0.5;
    const pt = possTeam();
    for (const t of G.teams) if (pt && pt !== t) {
      const ds = t.players.filter(q => q.role === 'DF');
      if (!ds.length) continue;
      ST(t, 'lineSum', ds.reduce((a, q) => a + toLocal(t, q.x, q.y).fy, 0) / ds.length); ST(t, 'lineN');
    }
  }
}

// ---------- main step ----------
function step(inputs) {
  const dt = DT;
  G.clock += dt; G.stateT += dt;
  if (G.state === 'play' || G.state === 'setpiece' || G.state === 'out') G.time += dt;   // stoppages for fouls don't run the clock
  if (G.state === 'setpiece') G.sp.t += dt;
  updateWeather(dt);
  for (const h of G.humans) {
    const i = (inputs && inputs[h.src]) || {}, held = {}, down = {};
    for (const k of BUTTONS) { held[k] = !!i[k]; down[k] = held[k] && !h.prev[k]; }
    h.prev = held;
    h.inp = { dx: i.dx || 0, dy: i.dy || 0, held, down };
    if (Math.hypot(h.inp.dx, h.inp.dy) > 0.3) h.digital = !!i.digital;   // keys or d-pad (8 ways) rather than a stick
    updateControl(h);
  }
  computeRoles();
  for (const t of G.teams) for (const p of t.players) updatePlayer(p, dt);
  separate();
  if (G.state === 'play') { steals(dt); contact(); }
  updateBall(dt);
  if (G.state === 'play') { track(dt); advantage(); }
  checkRules();
  cards();
  if (G.state === 'foul' && G.stateT > (G.foul.kind === 'penalty' ? 2.4 : 1.6) && !cardBusy()) restartFoul();
  if (G.pen && G.pen.kicked && (G.state !== 'play' || G.clock - G.pen.kicked > 1.5)) G.pen = null;
  for (const p of G.offPitch) {   // sent off: the long walk to the bench
    walkTo(p, BENCH_X, benchY(p.team) + 10, 0.32, 1, 0);
    p.x += p.vx * dt; p.y += p.vy * dt; p.anim += Math.hypot(p.vx, p.vy) * dt;
  }

  if (G.state === 'out' && !cardBusy() && (G.stateT > 2.4 || (G.stateT > 1.1 && (G.ball.inCrowd || (G.ball.z < 1 && Math.hypot(G.ball.vx, G.ball.vy) < 10))))) {
    const [type, team, x, y] = G.pending; G.pending = null; G.ball.inCrowd = false;
    startSetPiece(type, team, x, y);
  }
  if ((G.state === 'play' || G.state === 'setpiece' || G.state === 'out') && G.time >= G.halfLen && !G.pen) {   // (a penalty is always taken)
    G.state = G.half === 1 ? 'halftime' : 'fulltime'; G.stateT = 0; G.sp = null;
    // nothing carries over the whistle, except the cards: a red still means off
    G.adv = null; G.offside = null; G.foul = null; G.pen = null;
    if (G.cardShow && G.cardShow.color !== 'yellow') sendOff(G.cardShow.p);
    // cards not shown yet still go in the book (so a yellow isn't lost, and a second one still means off)
    for (const c of G.pendingCards) if (c.p.team.players.includes(c.p) && book(c) !== 'yellow') sendOff(c.p);
    G.cardShow = null; G.pendingCards.length = 0;
    resetHumans();
    G.ball.owner = null; G.ball.after = null;
    planEnd();
    emit(G.state);
  }
  if (G.state === 'goal' && G.stateT > GOAL_LEN) setupKickoff(G.lastGoal.team.opp);
  if (G.state === 'halftime' && G.stateT > HALFTIME_LEN) {
    G.half = 2; G.time = 0;
    for (const t of G.teams) t.dir *= -1;
    for (const t of G.teams) for (const p of t.players) { p.act = null; p.end = null; }
    setupKickoff(G.firstKick.opp);
    emit('secondhalf');
  }
}

root.Sim = {
  PS, PACE, W, L, GOAL_W, GOAL_H, GOAL_D, BOX_W, BOX_D, SIX_W, SIX_D, CIRCLE_R, SPOT_D, DT, CHARGE_TIME, HALFTIME_LEN, FULLTIME_LEN, GOAL_LEN,
  newMatch, step, minute, teamRating, teamSheet, STAT_KEYS, TUNE, STYLES, styleLabel, get G() { return G; },
  WEATHER, WEATHER_KINDS, pickWeather, VENUES, VENUE_KINDS, pickVenue,
  surface(x, y) { surfaceAt(x, y); return [SURF_W, SURF_M]; },   // water and mud underfoot, for the renderer
  rules: { callStop, sendOff },   // test hooks (headless benchmark / screenshots)
  test: { humanShot, cpuShoot, kick, offsideSnapshot, inOffsidePos, secondLast },
};
})(typeof window !== 'undefined' ? window : globalThis);
