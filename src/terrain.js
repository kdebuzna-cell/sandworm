// The desert, as pure functions of world position (metres). No rendering here,
// so the same functions can later drive worm movement and collision.
//
//   sandHeight(x, z)    – top of the sand sea (dunes)
//   bedrockHeight(x, z) – top of the rock beneath it; where it rises above the
//                         sand it forms outcrops
//   surface = max(sand, bedrock); sand depth = sand - bedrock

import { makeNoise2D, fbm, ridged } from './noise.js';

const WORLD_SIZE = 46592;          // 46.6 km square (8x the original 16.4 km map)
export const HALF = WORLD_SIZE / 2;
export const CHUNK = 256;                 // metres per terrain chunk
export const WIND = 0.42;                 // prevailing wind direction (radians)

// The stronghold sits on a flat rock mesa. Inside BASE.r the ground is exactly
// BASE.h; around it the rock drops away in cliffs and the dunes are kept low.
export const BASE = { x: 3200, z: -2600, r: 1600, h: 62 };   // r was 640: made 2.5x wider for more harvester pads
const baseDist = (x, z) => Math.hypot(x - BASE.x, z - BASE.z);
const nearBase = (x, z, r) => Math.abs(x - BASE.x) < r && Math.abs(z - BASE.z) < r;   // (a quick first look, before the exact distance)

const query = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;
export const SEED = parseInt((query && query.get('seed')) || '1337', 10);

let s = SEED;
const n = () => makeNoise2D(s++);
const nReg = n(), nWarp = n(), nAmp = n();
s += 3;   // (three seeds no longer used: skipped, so the noises after them keep theirs)
const nBed = n(), nProv = n(), nRidge = n(), nIns = n(), nDet = n(), nTone = n();
const nRidgeA = n(), nRidgeB = n(), nWarpA = n(), nWarpB = n(), nTone2 = n();
const nVal1 = n(), nVal2 = n(), nValW = n();   // (added last, so the older noises keep their seeds)
const nVal3 = n(), nVal3W = n();               // (and these after them)

const cw = Math.cos(WIND), sw = Math.sin(WIND);

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const smoothstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const fract = (v) => v - Math.floor(v);

// One dune cross-section, p in [0,1): long gentle windward slope up to a sharp
// crest at `c`, then a short steep slip face down the lee side.
function duneProfile(p, c) {
  if (p < c) { const t = p / c; return t * t * (3 - 2 * t); }
  return (1 - p) / (1 - c);
}

// Knife-edge crest: 1 on the crest line, falling away on both sides with
// concave flanks, like the sharp ridges of big sand seas.
function crest(noiseValue, sharp) {
  const r = 1 - Math.abs(noiseValue);
  return Math.pow(r, sharp);
}

export function sandHeight(x, z) {
  // Broad swells of the sand sea.
  const regional = 28 * fbm(nReg, x / 5200, z / 5200, 3);

  // Warp space so the crest lines curve and branch instead of running straight.
  const wx = x + 380 * fbm(nWarpA, x / 2600, z / 2600, 2);
  const wz = z + 380 * fbm(nWarpB, x / 2600 + 40, z / 2600 - 40, 2);
  const u = wx * cw + wz * sw;      // along the wind
  const v = -wx * sw + wz * cw;     // across the wind

  // Mega-dunes: long sharp-crested ridges roughly along the wind, 35–80 m tall.
  const A = 35 + 45 * clamp(0.5 + 0.9 * fbm(nAmp, x / 3000, z / 3000, 2), 0, 1);
  const r1 = crest(nRidgeA(u / 2400, v / 950), 2.6);

  // Secondary arms branching off the big ridges (gives star/pyramid shapes).
  const r2 = crest(nRidgeB(u / 900, v / 520), 2.4);
  const arms = 0.32 * A * r2 * (0.35 + 0.65 * r1);

  // Low transverse dunes in the corridors between the giants.
  const w1 = 160 * fbm(nWarp, x / 1900, z / 1900, 2);
  const p1 = fract((x * cw + z * sw + w1) / 520);
  const corridor = 14 * duneProfile(p1, 0.85) * (1 - r1);

  let h = regional + A * r1 + arms + corridor - 15;

  // Keep dunes below the stronghold's cliff tops so they don't bury it.
  const bd = nearBase(x, z, BASE.r + 500) ? baseDist(x, z) : Infinity;
  if (bd < BASE.r + 500) {
    const w = smoothstep(BASE.r + 500, BASE.r + 80, bd);
    h += (Math.min(h, BASE.h - 30) - h) * w;
  }
  return h;
}

// Stepped mesas: flat benches separated by cliffs.
function terrace(h, step, flat) {
  const k = h / step;
  const f = Math.floor(k);
  const t = clamp((k - f - flat) / (1 - flat), 0, 1);
  return (f + t * t * (3 - 2 * t)) * step;
}

const DEEP_FROM = -30;   // rock deeper than this (m) gets pushed further down…
const DEEPEN = 2.5;      // …by this many times how far below DEEP_FROM it was
const V3S = 300, V3A = 0.08, V3B = 0.16;   // spacing and width of the third network of passes
const VALLEY_FLOOR = -60;   // the rock floor of the valleys cut through rock (m): well under the sand

let lastBig = -100;
export function bedrockHeight(x, z) {
  // The stronghold's mesa: perfectly flat on top.
  const bd = nearBase(x, z, BASE.r + 220) ? baseDist(x, z) : Infinity;
  if (bd <= BASE.r) { lastBig = -100; return BASE.h; }

  // Deep basement: ~110–190 m below the dune field (before deepening, below).
  let b = -140 + 40 * fbm(nBed, x / 2600, z / 2600, 3);

  // Rock provinces: regions where buried ridges climb toward the surface.
  const prov = smoothstep(-0.2, 0.3, fbm(nProv, x / 4600, z / 4600, 3));
  if (prov > 0) b += prov * Math.pow(ridged(nRidge, x / 950, z / 950, 4), 1.8) * 290;

  // Scattered inselbergs: lone rock towers, some buried, some breaking the surface.
  const ins = clamp((nIns(x / 560, z / 560) - 0.3) / 0.7, 0, 1);
  b += Math.pow(ins, 1.6) * 230 * (0.5 + 0.5 * prov);
  let big = b;   // the rock's big shapes, before the crags and 10 m steps (for sandOnRock)

  b += 5 * nDet(x / 70, z / 70);   // craggy detail
  b = terrace(b, 10, 0.7);

  // Valleys: two networks of winding sand-floored passes (where a noise field
  // crosses zero) cut through the rock, so a ridge or a cluster of
  // inselbergs rarely walls you off for long: there's a way through nearby.
  // (Only rock higher than the valley floor can be cut, so most of the deep
  // sand needs none of this worked out.)
  if (b > VALLEY_FLOOR || big > VALLEY_FLOOR) {
    const vw = 260 * nValW(x / 1500, z / 1500);
    const v1 = Math.abs(nVal1((x + vw) / 950, (z - vw) / 950));
    const v2 = Math.abs(nVal2((x - vw) / 650 + 17, (z + vw) / 650 - 9));
    // A third, closer-set network of narrower passes breaks up the long walls
    // the first two miss: solid rock rarely runs more than a few hundred metres.
    const vw3 = 120 * nVal3W(x / 700, z / 700);
    const v3 = Math.abs(nVal3((x + vw3) / V3S - 31, (z - vw3) / V3S + 5));
    const cut = Math.max(1 - smoothstep(0.05, 0.14, v1), 1 - smoothstep(0.04, 0.11, v2), 1 - smoothstep(V3A, V3B, v3));
    if (b > VALLEY_FLOOR) b -= (b - VALLEY_FLOOR) * cut;
    if (big > VALLEY_FLOOR) big -= (big - VALLEY_FLOOR) * cut;
  }
  lastBig = big;

  // Deepen the sand sea so the biggest worms can still dive: rock that lies
  // well under the sand is pushed much further down, more the deeper it
  // already was. Rock near the surface (outcrops, thin sand round them, the
  // places water collects) is left as it was.
  const under = DEEP_FROM - b;
  if (under > 0) b -= DEEPEN * under * smoothstep(0, 60, under);

  // Round the mesa: steep stepped cliffs (and it keeps whatever sand it has).
  if (bd < BASE.r + 220) { lastBig = -100; b = Math.max(b, terrace(BASE.h - (bd - BASE.r) * 1.6, 8, 0.55)); }
  return b;
}

// 0..1 colour variation of the sand: broad patches plus faint wind-blown mottling.
export function toneAt(x, z) {
  return clamp(0.5 + 0.7 * fbm(nTone, x / 1400, z / 1400, 3) + 0.18 * nTone2(x / 110, z / 45), 0, 1);
}

// Mountains are rock to their foot, so they can't be climbed up a dune banked
// against them; but the ground keeps its shape: the sand piled against a
// mountain turns to rock (weathered rock aprons) instead of being cut away.
// Cutting it away (2026-12-16) left flat-topped dunes and sand cliffs over
// buried rock shelves. Which rock is a mountain goes by the rock's big shapes
// (lastBig, from the bedrockHeight call just made), not its 10 m steps and
// crags: as they rise from -10 to 15 m the rock comes up through the sand, and
// above that it's bare rock. Returns the rock height to use.
const RU = { lo: -10, hi: 15 };
const rockUnder = (sand, bed) => {
  if (sand <= bed) return bed;
  const t = Math.min(1, Math.max(0, (lastBig - RU.lo) / (RU.hi - RU.lo))), w = t * t * (3 - 2 * t);
  return bed + w * (sand - bed);
};
// (for chunks.js, without a new export: a stale cached copy of this file
// would break its import)
bedrockHeight.rockUnder = rockUnder;

export function surfaceInfo(x, z) {
  const bed0 = bedrockHeight(x, z), sand = sandHeight(x, z), bed = rockUnder(sand, bed0);
  return { sand, bed, surface: Math.max(sand, bed), depth: Math.max(0, sand - bed), rock: bed >= sand };
}
