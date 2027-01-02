// Cradle of Dust: the lie of the land, as plain functions of position (metres):
// waters, rivers, trails, hills, and how dry each spot is. 8 km across. You hatch by
// the first pond, at (0, 0), near the south edge; the great lake is far north.
import * as THREE from 'three';
import { makeNoise2D, fbm, ridged } from '../noise.js';
import { clamp } from '../util.js';

export const SIZE = 8000, MID = { x: 0, z: -3400 }, TAU = Math.PI * 2;
export const START = { x: 7, z: 50, r: 12 };  // the sand you hatched in
export const WATER = -0.16;                   // the surface of every full water
export const ss = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const seeded = (n) => { let s = (Math.abs(n | 0) * 48271 + 11) % 2147483647 || 1; const f = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; f(); f(); return f; };
export const inside = (x, z, pad = 0) => Math.abs(x - MID.x) < SIZE / 2 - pad && Math.abs(z - MID.z) < SIZE / 2 - pad;

const nHill = makeNoise2D(411), nEdge = makeNoise2D(412), nDune = makeNoise2D(413), nSoft = makeNoise2D(414);
export const noise = (x, z, s = 1) => nSoft(x * s, z * s);

// ---------------------------------------------------------------- waters
// Uneven circles. Small ponds near the start, bigger lakes further on.
export const waters = []; const BED = 3.3;
function addWater(x, z, r, p) {
  const w = { id: waters.length, x, z, r, p, name: r > 300 ? 'the great lake' : r >= 40 ? 'a lake' : 'a pond' };
  w.R = (a) => r * (1 + 0.124 * Math.sin(2 * a + p) + 0.076 * Math.sin(3 * a + p * 0.4) + 0.034 * Math.sin(5 * a + p - 1));
  w.rim = (px, pz) => Math.hypot(px - x, pz - z) - w.R(Math.atan2(pz - z, px - x));   // metres outside its edge (negative: in it)
  w.deep = r > 300 ? 25 : BED;                                                         // how deep its middle lies
  w.max = r * 1.24; w.range = 95 + r * 2.6;                                            // how far the land dries once it's sealed
  waters.push(w); return w;
}
addWater(0, 0, 14.5, 1);
addWater(-300, -6300, 420, 2.2);
{
  const R = seeded(90210), at = [[70, -165, 17], [-130, -110, 13], [-60, -310, 24], [190, -330, 20]];
  for (const [x, z, r] of at) addWater(x, z, r, R() * 6);
  for (let i = 0; i < 6000 && waters.length < 90; i++) {
    const x = MID.x + (R() - 0.5) * (SIZE - 500), z = MID.z + (R() - 0.5) * (SIZE - 500), d = Math.hypot(x, z), far = clamp(d / 6000, 0, 1);
    const r = (14 + 26 * R()) * (1 + 3.2 * far * R());
    if (d < 230 || waters.some((w) => Math.hypot(w.x - x, w.z - z) < (w.r + r) * 1.3 + 150 + 170 * far)) continue;
    addWater(x, z, r, R() * 6);
  }
}
// What's near a spot, by 256 m squares.
const GRID = 256, wGrid = new Map(), tGrid = new Map(), gk = (i, j) => i * 4096 + j, NONE = [];
const put = (g, x0, z0, x1, z1, o) => { for (let i = Math.floor(x0 / GRID); i <= Math.floor(x1 / GRID); i++) for (let j = Math.floor(z0 / GRID); j <= Math.floor(z1 / GRID); j++) { const k = gk(i, j); if (!g.has(k)) g.set(k, []); g.get(k).push(o); } };
const chart = (w) => { const e = w.max + 99; put(wGrid, w.x - e, w.z - e, w.x + e, w.z + e, w); }; waters.forEach(chart);
export const watersAt = (x, z) => wGrid.get(gk(Math.floor(x / GRID), Math.floor(z / GRID))) || NONE;

// ---------------------------------------------------------------- rivers
// Each runs out of a lake, down to a water nearer the start. Dryness stops at
// its banks until the lake it comes from is sealed: then it runs dry, and its
// bed becomes a road of sand.
export const rivers = [], rGrid = new Map();
{
  const R = seeded(3131), by = [...waters].filter((w) => w.r >= 22).sort((a, b) => Math.hypot(b.x, b.z) - Math.hypot(a.x, a.z)), taken = [];
  for (const a of by) {
    if (rivers.length >= 60) break;
    const near = waters.filter((b) => b !== a && Math.hypot(b.x, b.z) < Math.hypot(a.x, a.z) && Math.hypot(b.x, b.z) > 430).sort((p, q) => Math.hypot(p.x - a.x, p.z - a.z) - Math.hypot(q.x - a.x, q.z - a.z)).slice(0, 6);
    search: for (const b of near) for (const side of R() < 0.5 ? [1, -1] : [-1, 1]) {
      const h = Math.atan2(b.z - a.z, b.x - a.x), aa = h + side * 0.7, ba = h + Math.PI - side * 0.7, A = [a.x + Math.cos(aa) * (a.R(aa) - 2.5), a.z + Math.sin(aa) * (a.R(aa) - 2.5)], B = [b.x + Math.cos(ba) * (b.R(ba) - 2.5), b.z + Math.sin(ba) * (b.R(ba) - 2.5)];
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]); if (L > 1300 || L < 90) continue;
      const n = Math.max(4, Math.round(L / 20)), p = R() * 9, line = [], half = 4.2 + Math.min(4, a.r / 30);
      for (let s = 0; s <= n; s++) { const t = s / n, o = Math.sin(t * Math.PI) * side * (L * 0.13 + Math.min(26, L * 0.06) * Math.sin(t * L * 0.017 + p) + 6 * Math.sin(t * L * 0.045 + p * 2)); line.push([A[0] + (B[0] - A[0]) * t + Math.sin(h) * o, A[1] + (B[1] - A[1]) * t - Math.cos(h) * o]); }
      const bad = line.some(([x, z], i) => !inside(x, z, 90) || waters.some((w) => w !== a && w !== b && w.rim(x, z) < 45) || (i > 1 && a.rim(x, z) < 6) || (i < n - 1 && b.rim(x, z) < 6) || taken.some(([u, v]) => Math.hypot(u - x, v - z) < 45));
      if (bad) continue;
      const r = { river: true, id: rivers.length, line, half, from: a, to: b, L, done: false, level: WATER, front: 0, t: 0, cx: 0, cz: 0, reach: 0 };
      for (const [x, z] of line) { r.cx += x / line.length; r.cz += z / line.length; } for (const [x, z] of line) r.reach = Math.max(r.reach, Math.hypot(x - r.cx, z - r.cz));
      for (let i = 1; i < line.length; i++) { const [x0, z0] = line[i - 1], [x1, z1] = line[i], e = half + 99; put(rGrid, Math.min(x0, x1) - e, Math.min(z0, z1) - e, Math.max(x0, x1) + e, Math.max(z0, z1) + e, [x0, z0, x1 - x0, z1 - z0, (x1 - x0) ** 2 + (z1 - z0) ** 2, r]); }
      taken.push(...line); rivers.push(r); break search;
    }
  }
}
export let rimWater = null;   // the water the last rimDist was measured from
let rimX = NaN, rimZ = NaN, rimWas = 99, rimWho = null;   // (the last spot asked for: often asked again at once)
export function rimDist(x, z) {   // metres to the nearest water's edge (99: none close)
  if (x === rimX && z === rimZ) { rimWater = rimWho; return rimWas; }
  let best = 99; rimWater = null;
  for (const w of watersAt(x, z)) { const d = Math.hypot(x - w.x, z - w.z) - w.max; if (d < best) { const r = w.rim(x, z); if (r < best) { best = r; rimWater = w; } } }
  const segs = rGrid.get(gk(Math.floor(x / GRID), Math.floor(z / GRID)));
  if (segs) {
    let m = 1e9, r = null; for (const s of segs) { const t = clamp(((x - s[0]) * s[2] + (z - s[1]) * s[3]) / s[4], 0, 1), u = x - s[0] - s[2] * t, v = z - s[1] - s[3] * t, d = u * u + v * v; if (d < m) { m = d; r = s[5]; } }
    m = Math.sqrt(m) - r.half - 1.1 * nEdge(x * 0.06, z * 0.06); if (m < best) { best = m; rimWater = r; }
  }
  rimX = x; rimZ = z; rimWho = rimWater; return (rimWas = best);
}
export function nearestWater(x, z, want = () => true) {
  let best = null, bd = Infinity;
  for (const w of waters) if (want(w)) { const d = w.rim(x, z); if (d < bd) { bd = d; best = w; } }
  return best && { w: best, d: bd };
}

// ---------------------------------------------------------------- trails
// Animal trails: each water is joined to the closest one nearer the start.
export const trails = [[[7, 50], [2, 40], [5, 30], [2, 21], [13, 14], [20, 3], [22, -9], [14, -22], [3, -34]]];
{
  const near = (a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z), by = [...waters].sort(near), join = (w, R) => {
    const to = waters.filter((o) => near(o, w) < 0).sort((a, b) => Math.hypot(a.x - w.x, a.z - w.z) - a.r - Math.hypot(b.x - w.x, b.z - w.z) + b.r)[0];
    const a = Math.atan2(w.z - to.z, w.x - to.x), A = [to.x + Math.cos(a) * (to.R(a) + 3), to.z + Math.sin(a) * (to.R(a) + 3)], b = a + Math.PI, B = [w.x + Math.cos(b) * (w.R(b) + 3), w.z + Math.sin(b) * (w.R(b) + 3)];
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]), n = Math.max(2, Math.round(L / 22)), p = R() * 9, k = Math.min(16, L * 0.07), line = [];
    for (let s = 0; s <= n; s++) { const t = s / n, o = Math.sin(t * Math.PI) * k * (Math.sin(t * L * 0.021 + p) + 0.5 * Math.sin(t * L * 0.053 + p * 2)); line.push([A[0] + (B[0] - A[0]) * t - Math.sin(a) * o, A[1] + (B[1] - A[1]) * t + Math.cos(a) * o]); }
    trails.push(line);
  }, R = seeded(5150);
  by.slice(1).forEach((w) => join(w, R));
  // Added later, in a wide empty stretch south of the great lake. Last of all, so that everything above (and every save) stays as it was.
  const late = addWater(-680, -5060, 36, 4); chart(late); join(late, seeded(5151));
}
for (const l of trails) for (let i = 1; i < l.length; i++) { const [a, b] = l[i - 1], [c, d] = l[i]; put(tGrid, Math.min(a, c) - 14, Math.min(b, d) - 14, Math.max(a, c) + 14, Math.max(b, d) + 14, [a, b, c - a, d - b, (c - a) ** 2 + (d - b) ** 2]); }
export function trailDist(x, z) {
  let best = 144;
  for (const [ax, az, dx, dz, l] of tGrid.get(gk(Math.floor(x / GRID), Math.floor(z / GRID))) || NONE) { const t = clamp(((x - ax) * dx + (z - az) * dz) / l, 0, 1), u = x - ax - dx * t, v = z - az - dz * t, d = u * u + v * v; if (d < best) best = d; }
  return best >= 144 ? 12 : Math.sqrt(best) + nEdge(x * 0.35, z * 0.35) * 0.5;
}

// ---------------------------------------------------------------- the ground
// How deep a water's bed lies, rd metres in from the edge (rd < 0). The great lake's shore is like any other; further in, its bed sinks away to a wide, deep middle.
const bedAt = (rd, w) => { const t = Math.min(1, -rd / 12); return -BED * (0.5 * t + 0.5 * ss(0, 1, t)) - (w && w.deep > BED ? (w.deep - BED) * ss(12, w.r * 0.7, -rd) : 0); };
// Is there open water within about pad metres? A sealed water drains from the edge inwards, and is deadly until its bed there lies bare.
export function deadly(x, z, pad = 0) {
  const rd = rimDist(x, z), w = rimWater; if (rd >= pad || !w) return false;
  return !w.done || w.level > bedAt(Math.max(rd - pad, Math.min(rd, -(w.half || w.r))), w) + dune(x, z) * dryAt(x, z) + 0.05;   // (no deeper than its middle)
}
// The jungle's bumps: hills a stone's throw across, on top of the wide ones.
let bumpX = NaN, bumpZ = NaN, bumpWas = 0;
function bumps(x, z) { if (x !== bumpX || z !== bumpZ) { bumpX = x; bumpZ = z; bumpWas = 3.2 * fbm(nHill, x * 0.016, z * 0.016, 3) + 0.35 * nHill(x * 0.09, z * 0.09); } return bumpWas; }
// The soil, before any sand has blown over it.
export function soil(x, z) {
  const rd = rimDist(x, z);
  if (rd < 0) return bedAt(rd, rimWater);
  const hills = bumps(x, z) + 7 * nHill(x * 0.0031 + 40, z * 0.0031) * ss(60, 98, rd) + 1.2;
  return hills * ss(2, 34, rd) + 0.32 * ss(0, 3, rd) - 0.14 * (1 - ss(0.6, 1.6, trailDist(x, z)));
}
// As the land dries, blown sand fills the hollows between the bumps, until only a quarter of their height is left: a desert rolls gently. (It only ever fills: nothing that stands there is left in the air.)
const filled = (x, z, rd = rimDist(x, z)) => { if (rd <= 2) return 0; const b = bumps(x, z), d = 1.3 - 0.75 * b, h = Math.max(0, 1 - Math.abs(d)); return (Math.max(0, d) + h * h * 0.25) * ss(2, 34, rd); };
// How much sand piles up there once it's bone dry.
export const dune = (x, z) => {
  const rd = rimDist(x, z);
  return 0.18 + 0.95 * Math.pow(ridged(nDune, x * 0.022, z * 0.034, 2), 1.6) * ss(-16, 12, rd) + 0.35 * (1 - ss(-6, 2, rd)) + filled(x, z, rd);
};
dune.filled = filled;
export const sand0At = (x, z) => 1 - ss(START.r - 4, START.r + 2.5, Math.hypot(x - START.x, z - START.z) + 2.5 * nEdge(x * 0.12, z * 0.12));

// ---------------------------------------------------------------- dryness
// A square window of the land round you, for the shaders and for footing:
// R how far past here the dryness has spread, G sand from the start, B shade
// under the plants, A the trail. It moves along with you in steps.
const N = 512, CELL = 1.25, WIN = N * CELL, STEP = 64, LO = -12, SPAN = 40;
let win = { i: 0, j: 0 };      // the window's corner, in cells
const make = () => ({ rd: new Float32Array(N * N), rw: new Array(N * N).fill(null), edge: new Float32Array(N * N), wob: new Float32Array(N * N), dry: new Float32Array(N * N).fill(LO), sand: new Float32Array(N * N), shade: new Float32Array(N * N), trail: new Uint8Array(N * N) });
let F = make(), G = make();
const data = new Uint8Array(N * N * 4);
export const map = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
map.magFilter = map.minFilter = THREE.LinearFilter;
export const U = { uMap: { value: map }, uWin: { value: new THREE.Vector2() }, uTime: { value: 0 }, uYou: { value: new THREE.Vector3() }, uNight: { value: 0 }, uLit: { value: 1 }, uTouch: { value: null }, uCat: { value: new THREE.Vector3(0, 0, 0) }, uSolid: { value: 1 } };   // (uNight, uLit, uTouch: sky.js; uCat: where a Lantern cat is, and how much the plants dim round it: cat.js; uSolid: 1 as a sandling, 0 as the worm)
const X = (i) => (i + 0.5) * CELL;
// Between sealed waters the land dries too, so their deserts grow together: wherever the two nearest waters are both sealed, once the dryness has crept that far (w.far) from each. With every water sealed that's everywhere.
export function joined(x, z) {
  { const u = x, v = z; x += 50 * nEdge(u * 0.0052, v * 0.0052) + 34 * nEdge(u * 0.0125 + 31, v * 0.0125) + 13 * nEdge(u * 0.031, v * 0.031 + 17); z += 50 * nEdge(u * 0.0052 + 77, v * 0.0052 - 40) + 34 * nEdge(u * 0.0125, v * 0.0125 - 63) + 13 * nEdge(u * 0.031 - 29, v * 0.031); }   // (bays and tongues, or its edges would be ruled lines)
  let a = 1e9, b = 1e9, u = 1e9, p = null, q = null;
  for (const w of waters) { const dx = x - w.x, dz = z - w.z, d = Math.sqrt(dx * dx + dz * dz) - w.r; if (!w.done) { if (d < u) u = d; } else if (d < a) { b = a; q = p; a = d; p = w; } else if (d < b) { b = d; q = w; } }
  return q ? Math.min((u - b) * 0.6, p.far - a, q.far - b) : LO;
}
// The same over a whole window, worked out every 20 m.
const JS = 16, JN = N / JS + 1;
function joinGrid(wi, wj) {
  const g = new Float32Array(JN * JN); let any = false;
  for (let j = 0; j < JN; j++) for (let i = 0; i < JN; i++) { const v = clamp(joined(X(i * JS + wi), X(j * JS + wj)), LO, LO + SPAN + 20); g[j * JN + i] = v; if (v > LO) any = true; }
  g.any = any; return g;
}
const joinAt = (g, i, j) => { if (!g.any) return LO; const a = i / JS | 0, b = j / JS | 0, f = i / JS - a, h = j / JS - b, k = b * JN + a; return (g[k] * (1 - f) + g[k + 1] * f) * (1 - h) + (g[k + JN] * (1 - f) + g[k + JN + 1] * f) * h; };
// The rim of a water's own circle bends in and out as well (o: how far from the water; close to it, hardly).
const wob = (x, z) => 24 * nEdge(x * 0.0125 + 5, z * 0.0125 - 11) + 11 * nEdge(x * 0.031 - 8, z * 0.031 + 3), bend = (o, b) => b * ss(35, 100, o);
// How far past (x, z) the dryness has come. Every sealed water spreads its own; jn: what joined() says here.
function margin(ws, x, z, e, rd, rw, jn, wb) {
  let m = Math.max(LO, jn - e); for (const w of ws) { const d = Math.hypot(x - w.x, z - w.z) - w.max; if (w.front - d - 3 - e + Math.max(0, wb) < m) continue; const o = Math.max(0, w.rim(x, z) + 5); m = Math.max(m, w.front - o - e + bend(o, wb)); }
  // A river that has run dry spreads a little of its own; one that still flows, or a lake that isn't sealed, keeps its banks green.
  if (rw) { if (rw.done) { if (rw.river) { if (rw.front > 0) m = Math.max(m, rw.front - Math.max(0, rd + 5) - e * 0.5); for (const q of [rw.from, rw.to]) if (!q.done) m = Math.min(m, q.rim(x, z) * 6 - 6); } }   // (its sand stops at the edge of a lake that's still full)
    else m = Math.min(m, rd - 8 + e * 0.3); }
  return Math.max(LO, Math.min(m, LO + SPAN));
}
// How far the desert round a sealed water reaches in direction a, measured from its middle (for the map).
const reach = (w, a) => { let o = w.front - 14; const c = Math.cos(a), s = Math.sin(a), R = w.R(a), f = o; for (let i = 0; i < 2; i++) o = f + bend(o, wob(w.x + c * (R + o), w.z + s * (R + o))); return R + Math.max(0, o); };
// The same, roughly, for places outside the window: is it desert there?
export function isDesert(x, z) {
  let m = -99, wb = null; for (const w of waters) if (w.front > 0) { const d = Math.hypot(x - w.x, z - w.z) - w.max; if (w.front - d + 35 > m && w.front - d > -40) { wb ??= wob(x, z); const o = Math.max(0, w.rim(x, z) + 5); m = Math.max(m, w.front - o - 3 + bend(o, wb)); } }
  if (m <= 14) m = Math.max(m, joined(x, z) - 3);
  const rd = rimDist(x, z), w = rimWater; if (w) { if (w.done) { if (w.river) m = Math.max(m, w.front - Math.max(0, rd + 5)); } else m = Math.min(m, rd - 8); }
  return m > 14 || Math.hypot(x - START.x, z - START.z) < START.r - 5;
}
isDesert.reach = reach;
const live = (i0, j0) => waters.filter((w) => w.front > 0 && Math.abs(w.x - (i0 + N / 2) * CELL) < WIN / 2 + w.max + w.front + 55 && Math.abs(w.z - (j0 + N / 2) * CELL) < WIN / 2 + w.max + w.front + 55);
function pack(f, j0 = 0, j1 = N) {
  for (let k = j0 * N, e = j1 * N; k < e; k++) { const q = k * 4; data[q] = 255 * (f.dry[k] - LO) / SPAN; data[q + 1] = 255 * f.sand[k]; data[q + 2] = 255 * Math.min(1, f.shade[k]); data[q + 3] = f.trail[k]; }
}
// Moves the window so (x, z) is in the middle; does it a few rows at a time.
export let shades = new Map();   // plant square → [[x, z, r, amount], …], kept so the shade can be redrawn
function* fill(ni, nj, old) {
  const f = G, ws = live(ni, nj), jg = joinGrid(ni, nj);
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const k = j * N + i, oi = i + ni - win.i, oj = j + nj - win.j;
      f.shade[k] = 0;
      if (old && oi >= 0 && oj >= 0 && oi < N && oj < N) { const o = oj * N + oi; f.edge[k] = F.edge[o]; f.wob[k] = F.wob[o]; f.sand[k] = F.sand[o]; f.trail[k] = F.trail[o]; f.dry[k] = F.dry[o]; f.rd[k] = F.rd[o]; f.rw[k] = F.rw[o]; continue; }
      const x = X(i + ni), z = X(j + nj);
      f.wob[k] = wob(x, z); f.edge[k] = 9 * nEdge(x * 0.03, z * 0.03) + 4 * nEdge(x * 0.11, z * 0.11) + 3; f.sand[k] = Math.hypot(x - START.x, z - START.z) < 20 ? sand0At(x, z) : 0; f.trail[k] = 255 * (1 - ss(0.7, 1.9, trailDist(x, z))); f.rd[k] = rimDist(x, z); f.rw[k] = rimWater; f.dry[k] = margin(ws, x, z, f.edge[k], f.rd[k], f.rw[k], joinAt(jg, i, j), f.wob[k]);
    }
    if (j % 4 === 3) yield;
  }
  let c = 0; for (const l of shades.values()) { for (const s of l) splat(f, ni, nj, s); if (++c % 8 === 0) yield; }
  yield;
  [F, G] = [G, F]; win = { i: ni, j: nj }; sweep = 0;   // (a sweep that was under way belongs to the old window: carried on, it would lay sand 80 m off)
  pack(F); U.uWin.value.set((ni + N / 2) * CELL, (nj + N / 2) * CELL); map.needsUpdate = true;
}
function splat(f, wi, wj, [x, z, r, amt]) {
  const ci = x / CELL - 0.5 - wi, cj = z / CELL - 0.5 - wj, rr = r / CELL; if (ci < -rr || cj < -rr || ci > N + rr || cj > N + rr) return;
  for (let j = Math.max(0, Math.ceil(cj - rr)); j <= Math.min(N - 1, cj + rr); j++) for (let i = Math.max(0, Math.ceil(ci - rr)); i <= Math.min(N - 1, ci + rr); i++) { const d = Math.hypot(i - ci, j - cj) / Math.max(rr, 0.01); if (d < 1) f.shade[j * N + i] += amt * (1 - d * d); }
}
export function addShade(key, list) { shades.set(key, list); for (const s of list) splat(F, win.i, win.j, s); shadeDirty = true; }
let shadeDirty = false, job = null, sweep = 0, redo = false, creep = false, JG = null;
export function touchDry(slow) { if (slow) creep = true; else redo = true; }   // a water's dryness has spread (slow: only the land between them)
const corner = (v) => Math.round(v / CELL / STEP) * STEP - N / 2;
export function moveWindow(x, z, now = false) {
  if (now) { for (const _ of fill(corner(x), corner(z), false)); return; }
  if (!job && (Math.abs(x / CELL - win.i - N / 2) > STEP * 0.75 || Math.abs(z / CELL - win.j - N / 2) > STEP * 0.75)) job = fill(corner(x), corner(z), true);
  if (job) { const t = performance.now(); while (performance.now() - t < 2.5) if (job.next().done) { job = null; redo = true; break; } return; }
  if (creep && !sweep) { creep = false; const g = joinGrid(win.i, win.j); if (!JG || JG.i !== win.i || JG.j !== win.j || g.some((v, k) => Math.abs(v - JG[k]) > 0.2)) redo = true; }
  if (redo || sweep) {   // the spreading fronts, a strip per frame
    const ws = live(win.i, win.j), j1 = Math.min(N, sweep + 24); if (!sweep) { redo = false; JG = joinGrid(win.i, win.j); JG.i = win.i; JG.j = win.j; }
    if (ws.length || JG.any || rivers.some((r) => r.front > 0)) for (let j = sweep; j < j1; j++) { const z0 = X(j + win.j); for (let i = 0; i < N; i++) { const k = j * N + i; if (F.dry[k] < LO + SPAN) F.dry[k] = margin(ws, X(i + win.i), z0, F.edge[k], F.rd[k], F.rw[k], joinAt(JG, i, j), F.wob[k]); } }
    sweep = j1 >= N ? 0 : j1;
    if (!sweep) { pack(F); map.needsUpdate = true; shadeDirty = false; }
  } else if (shadeDirty) { shadeDirty = false; pack(F); map.needsUpdate = true; }
}
function look(a, x, z) {
  const u = clamp(x / CELL - 0.5 - win.i, 0, N - 1.001), v = clamp(z / CELL - 0.5 - win.j, 0, N - 1.001), i = u | 0, j = v | 0, f = u - i, g = v - j, k = j * N + i;
  return (a[k] * (1 - f) + a[k + 1] * f) * (1 - g) + (a[k + N] * (1 - f) + a[k + N + 1] * f) * g;
}
export const sandAt = (x, z) => look(F.sand, x, z);
export const dryAt = (x, z) => Math.max(look(F.sand, x, z), ss(0, 18, look(F.dry, x, z)));
// The ground underfoot is the one that's drawn: near you, the very triangles of its tile (ground.js puts them here), or things would sink where a riverbed is sharper than they are.
export const drawn = { size: 64, tiles: new Map() };
const corner3 = (t, k) => { const p = t.pos, y = p[k * 3 + 1], d = t.du[k]; return d ? y + d * dryAt(p[k * 3], p[k * 3 + 2]) : y; };
export function groundAt(x, z) {
  const T = drawn.size, ci = Math.floor(x / T), cj = Math.floor(z / T), t = drawn.tiles.get(ci + ',' + cj);
  if (!t) return soil(x, z) + dune(x, z) * dryAt(x, z);
  const u = (x / T - ci) * t.n, v = (z / T - cj) * t.n, i = Math.min(t.n - 1, u | 0), j = Math.min(t.n - 1, v | 0), a = u - i, b = v - j, w = t.n + 3, k = (j + 1) * w + i + 1, p = corner3(t, k + 1), q = corner3(t, k + w);
  if (a + b < 1) { const o = corner3(t, k); return o + (p - o) * a + (q - o) * b; }
  const o = corner3(t, k + w + 1); return o + (q - o) * (1 - a) + (p - o) * (1 - b);
}
export function normalAt(x, z, out, e = 0.35) {
  return out.set(groundAt(x - e, z) - groundAt(x + e, z), 2 * e, groundAt(x, z - e) - groundAt(x, z + e)).normalize();
}
export const GLSL = `
uniform sampler2D uMap; uniform vec2 uWin; uniform float uTime; uniform vec3 uYou; uniform float uNight; uniform sampler2D uTouch; uniform vec3 uCat;
float hushed(vec2 p) { return uCat.z > 0.0 ? 1.0 - uCat.z * smoothstep(8.0, 3.5, distance(p, uCat.xy)) : 1.0; }   // the plants go dark where a Lantern cat is about
vec4 landAt(vec2 p) { return texture2D(uMap, (p - uWin) / ${WIN.toFixed(1)} + 0.5); }
float dryOf(vec4 m, float off) { return max(m.g, smoothstep(0.0, 18.0, m.r * ${SPAN.toFixed(1)} + ${LO.toFixed(1)} + (m.r > 0.01 ? off : 0.0))); }
float hash2(vec2 p) { p = mod(p, 512.0); return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), f.x), f.y); }
// Night glow: where the glowing groves are, their colour there, and what has just been touched.
float grove(vec2 p) { return smoothstep(0.46, 0.7, vnoise(p * 0.05 + 7.0) * 0.72 + vnoise(p * 0.17) * 0.28) * hushed(p); }
vec3 glowHue(vec2 p) { float k = vnoise(p * 0.021 + 31.0); return mix(mix(vec3(0.10, 0.35, 1.0), vec3(0.02, 0.8, 0.95), smoothstep(0.2, 0.45, k)), vec3(0.08, 1.0, 0.45), smoothstep(0.55, 0.8, k)); }
float touched(vec2 p) { return texture2D(uTouch, p / 72.0).r * smoothstep(34.0, 26.0, distance(p, uYou.xz)) * hushed(p); }
`;
