// The hidden life of the sand: where the food is and where the water hides.
//
//   minerals(x, z)  – dissolved minerals in the top sand, 0..1. Richest where the
//                     sand is thin over rock (weathered rock dust) and in broad
//                     mineral seams.
//   plankton(x, z)  – density of sand plankton, 0..1. Patchy blooms, thicker
//                     where minerals are (plankton eat them) and around spice
//                     fields (pre-spice masses feed them).
//   food(x, z)      – what's left after creatures have grazed here. Grazed sand
//                     recovers over a couple of minutes.
//   water pockets   – small buried pools trapped above the bedrock. Sandlings
//                     seek them out and seal the water inside themselves; to a
//                     worm, water is poison.
//
// None of this is drawn directly: it shows only through the plankton, the
// mineral grains and the damp sand over a pocket (and the sense view).
import * as THREE from 'three';
import { surfaceInfo, HALF, BASE, SEED, smoothstep, CHUNK } from './terrain.js';
import { makeNoise2D, fbm } from './noise.js';
import { LOD_NEAR } from './chunks.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const nM = makeNoise2D(SEED + 501), nP = makeNoise2D(SEED + 502), nP2 = makeNoise2D(SEED + 503), nW = makeNoise2D(SEED + 504);

let fields = [];
export function setSpiceFields(list) { fields = list; }

export function minerals(x, z, info = surfaceInfo(x, z)) {
  if (info.rock) return 0;
  const thin = smoothstep(80, 6, info.depth);
  const seam = 0.5 + 0.5 * fbm(nM, x / 650, z / 650, 3);
  return clamp(0.1 + 0.45 * thin + 0.6 * seam * seam, 0, 1);
}

export function plankton(x, z, info = surfaceInfo(x, z)) {
  if (info.rock) return 0;
  let p = smoothstep(-0.25, 0.45, fbm(nP, x / 1100, z / 1100, 3));
  p *= 0.7 + 0.3 * (0.5 + 0.5 * nP2(x / 90, z / 90));
  p *= 0.55 + 0.45 * minerals(x, z, info);
  for (const f of fields) {
    const d = Math.hypot(x - f.x, z - f.z);
    if (d < f.r * 2.5) p += 0.55 * (1 - d / (f.r * 2.5)) * (0.4 + 0.6 * f.amount);
  }
  return clamp(p, 0, 1);
}

// ---------------------------------------------------------------- grazing
// Sparse grid of how much has been eaten, recovering over time.
const GCELL = 6, REGROW = 1 / 150;
const grazed = new Map();
let clock = 0;
const gkey = (i, j) => (i + 8000) * 16000 + (j + 8000);
export function tickEcology(dt) {
  clock += dt;
  if (grazed.size > 60000) for (const [k, g] of grazed) if (g.e - (clock - g.t) * REGROW <= 0) grazed.delete(k);
}
function eatenAt(i, j) {
  const g = grazed.get(gkey(i, j));
  return g ? Math.max(0, g.e - (clock - g.t) * REGROW) : 0;
}
// Sinkholes (pits.js) change the ground and the food in them: they hook in here.
let pitHooks = null;
export function setPitHooks(h) { pitHooks = h; }
export function food(x, z, info) {
  const e = eatenAt(Math.floor(x / GCELL), Math.floor(z / GCELL));
  const f = plankton(x, z, info) * (1 - e);
  return pitHooks ? f + pitHooks.food(x, z) : f;
}
// Graze a disc; returns how much food was there (density × area fraction).
export function graze(x, z, r, amount) {
  const i0 = Math.floor((x - r) / GCELL), i1 = Math.floor((x + r) / GCELL);
  const j0 = Math.floor((z - r) / GCELL), j1 = Math.floor((z + r) / GCELL);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    const cx = (i + 0.5) * GCELL, cz = (j + 0.5) * GCELL;
    if (Math.hypot(cx - x, cz - z) > r + GCELL * 0.7) continue;
    const e = eatenAt(i, j);
    grazed.set(gkey(i, j), { e: Math.min(1, e + amount), t: clock });
  }
  if (pitHooks) pitHooks.graze(x, z, r, amount);
}

// A filter-feeding worm's wake: it takes about `frac` of the plankton from the
// strip its mouth has just swept, whatever its size (a bigger worm sweeps a
// wider strip, faster, so it still eats more). Grazed just behind the mouth, so
// the sand ahead is still there when the mouth reaches it.
export function grazeWake(x, z, fx, fz, r, speed, dt, frac = 0.35) {
  const back = r + GCELL * 0.7;
  graze(x - fx * back, z - fz * back, r, (frac * dt * speed) / (2 * r + GCELL));
}

// ---------------------------------------------------------------- water pockets
// One chance of a pocket per 420 m cell, decided by a hash so it never changes.
const WCELL = 420;
const pocketCache = new Map();
function hash(i, j, k) {
  let h = (i * 374761393 + j * 668265263 + k * 2147483647 + SEED * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function pocketIn(i, j) {
  const key = gkey(i, j);
  if (pocketCache.has(key)) return pocketCache.get(key);
  let p = null;
  if (hash(i, j, 1) < 0.6) {
    for (let t = 0; t < 4 && !p; t++) {
      const x = (i + 0.1 + 0.8 * hash(i, j, 2 + t)) * WCELL, z = (j + 0.1 + 0.8 * hash(i, j, 9 + t)) * WCELL;
      if (Math.abs(x) > HALF - 600 || Math.abs(z) > HALF - 600) continue;
      if (Math.hypot(x - BASE.x, z - BASE.z) < BASE.r + 900) continue;
      const info = surfaceInfo(x, z);
      // Water collects where the bedrock comes fairly close under the sand.
      if (info.rock || info.depth < 5 || info.depth > 75) continue;
      const r = 6 + 9 * hash(i, j, 20 + t);
      let ok = true;
      for (let k = 0; k < 6 && ok; k++) {
        const a = (k / 6) * Math.PI * 2, s = surfaceInfo(x + Math.cos(a) * r, z + Math.sin(a) * r);
        if (s.rock || s.depth < 3) ok = false;
      }
      if (ok) p = { id: key, x, z, r, water: 1, ground: info.surface, mesh: null };
    }
  }
  pocketCache.set(key, p);
  return p;
}
export function pocketsNear(x, z, radius) {
  const out = [];
  const i0 = Math.floor((x - radius) / WCELL), i1 = Math.floor((x + radius) / WCELL);
  const j0 = Math.floor((z - radius) / WCELL), j1 = Math.floor((z + radius) / WCELL);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    const p = pocketIn(i, j);
    if (p && Math.hypot(p.x - x, p.z - z) < radius) out.push(p);
  }
  return out;
}
export function pocketAt(x, z) {
  for (const p of pocketsNear(x, z, 30)) if (p.water > 0.02 && Math.hypot(p.x - x, p.z - z) < p.r) return p;
  return null;
}

// ---------------------------------------------------------------- exact ground
// Height of the terrain *as drawn* (the near-detail mesh is flat between its
// 4 m vertices), so tiny creatures sit right on the sand instead of floating
// over or sinking under the triangles. Vertex heights are cached.
const STEP = CHUNK / LOD_NEAR;
const hcache = new Map();
function vh(i, j) {
  const k = gkey(i, j);
  let h = hcache.get(k);
  if (h === undefined) {
    if (hcache.size > 120000) hcache.clear();
    h = surfaceInfo(i * STEP, j * STEP).surface;
    hcache.set(k, h);
  }
  return h;
}
// The sand's height, a sinkhole's funnel included.
export function groundAt(x, z) {
  const b = groundBase(x, z);
  return pitHooks ? b + pitHooks.offset(x, z) : b;
}
// The sand's height as the terrain mesh draws it (no sinkholes).
export function groundBase(x, z) {
  const gx = x / STEP, gz = z / STEP, i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j;
  // Same split as the chunk mesh: triangles (a, c, b) and (b, c, d).
  if (fx + fz <= 1) {
    const a = vh(i, j);
    return a + (vh(i + 1, j) - a) * fx + (vh(i, j + 1) - a) * fz;
  }
  const d = vh(i + 1, j + 1);
  return d + (vh(i, j + 1) - d) * (1 - fx) + (vh(i + 1, j) - d) * (1 - fz);
}
export function groundNormal(x, z, out = new THREE.Vector3()) {
  const e = 0.5;
  return out.set(groundAt(x - e, z) - groundAt(x + e, z), 2 * e, groundAt(x, z - e) - groundAt(x, z + e)).normalize();
}

// ---------------------------------------------------------------- damp sand over pockets
// A faint darker, cooler patch of sand, only noticeable up close.
const dampMat = new THREE.MeshStandardMaterial({
  color: '#8a583a', transparent: true, depthWrite: false, roughness: 0.85, metalness: 0,
  polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6,
});
function dampTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,0.75)'); grd.addColorStop(0.55, 'rgba(255,255,255,0.45)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  // Mottling so it doesn't look like a perfect disc.
  for (let i = 0; i < 220; i++) {
    g.fillStyle = `rgba(0,0,0,${Math.random() * 0.25})`;
    g.beginPath(); g.arc(Math.random() * 128, Math.random() * 128, 2 + Math.random() * 10, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  return t;
}
dampMat.alphaMap = dampTexture();

export class WaterView {
  constructor(scene) { this.scene = scene; this.shown = new Set(); }
  update(view) {
    const near = pocketsNear(view.x, view.z, 700);
    const keep = new Set(near);
    for (const p of this.shown) if (!keep.has(p)) { this.scene.remove(p.mesh); p.mesh.geometry.dispose(); p.mesh = null; this.shown.delete(p); }
    for (const p of near) {
      if (!p.mesh) {
        const N = 14, R = p.r * 1.6, V = N + 1;
        const pos = new Float32Array(V * V * 3), uv = new Float32Array(V * V * 2);
        for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) {
          const x = p.x - R + (2 * R * i) / N, z = p.z - R + (2 * R * j) / N, k = j * V + i;
          pos[k * 3] = x - p.x; pos[k * 3 + 1] = groundAt(x, z) + 0.02; pos[k * 3 + 2] = z - p.z;
          uv[k * 2] = i / N; uv[k * 2 + 1] = j / N;
        }
        const idx = [];
        for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * V + i; idx.push(a, a + V, a + 1, a + 1, a + V, a + V + 1); }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        g.setIndex(idx); g.computeVertexNormals();
        p.mesh = new THREE.Mesh(g, dampMat.clone());
        p.mesh.position.set(p.x, 0, p.z);
        p.mesh.renderOrder = 1;
        this.scene.add(p.mesh);
        this.shown.add(p);
      }
      p.mesh.material.opacity = 0.1 + 0.4 * p.water;
    }
  }
}

// Local picture of the hidden map around (cx, cz): plankton green, minerals
// orange, rock dark, grazed sand faded. For the minimap's sense view.
export function senseLocal(cx, cz, span, N = 72) {
  const c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'), img = g.createImageData(N, N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = cx - span / 2 + ((i + 0.5) / N) * span, z = cz - span / 2 + ((j + 0.5) / N) * span;
    const info = surfaceInfo(x, z), o = (j * N + i) * 4;
    if (info.rock) { img.data[o] = 40; img.data[o + 1] = 30; img.data[o + 2] = 26; img.data[o + 3] = 255; continue; }
    const p = food(x, z, info), m = minerals(x, z, info);
    img.data[o] = 30 + 150 * m + 30 * p; img.data[o + 1] = 26 + 200 * p + 50 * m; img.data[o + 2] = 22 + 40 * p;
    img.data[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}

// Coarse picture of the hidden map, for the minimap's sense view.
export function senseImage(N = 160) {
  const c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'), img = g.createImageData(N, N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = -HALF + ((i + 0.5) / N) * 2 * HALF, z = -HALF + ((j + 0.5) / N) * 2 * HALF;
    const info = surfaceInfo(x, z), p = plankton(x, z, info), m = minerals(x, z, info), o = (j * N + i) * 4;
    img.data[o] = 40 + 200 * m; img.data[o + 1] = 60 + 190 * p; img.data[o + 2] = 50 + 60 * p;
    img.data[o + 3] = info.rock ? 0 : 200;
  }
  g.putImageData(img, 0, 0);
  return c;
}

// ---------------------------------------------------------------- plankton carpet
// A worm is far too big to make out single plankton, so around a worm the sand
// itself shows them: a speckled carpet, thick where the plankton map is rich and
// bare where it has been grazed. This keeps a small density texture of food()
// around the player for the terrain shader, rebuilt a few rows per frame.
export class PlanktonCarpet {
  constructor(uniforms, N = 64, span = 240) {
    this.u = uniforms; this.N = N; this.span = span;
    this.buf = new Uint8Array(N * N * 4);
    this.tex = new THREE.DataTexture(new Uint8Array(N * N * 4), N, N, THREE.RGBAFormat);
    this.tex.magFilter = THREE.LinearFilter; this.tex.minFilter = THREE.LinearFilter;
    this.tex.needsUpdate = true;
    uniforms.uPlank.value = this.tex;
    this.job = null; this.cx = 1e9; this.cz = 1e9; this.age = 0;
  }

  update(dt, x, z, strength) {
    this.u.uPlankRect.value.w += (strength - this.u.uPlankRect.value.w) * Math.min(1, dt * 2);
    if (strength <= 0 && this.u.uPlankRect.value.w < 0.01) return;
    this.age += dt;
    if (!this.job && (Math.hypot(x - this.cx, z - this.cz) > this.span * 0.12 || this.age > 2)) {
      this.job = { x0: x - this.span / 2, z0: z - this.span / 2, row: 0 };
    }
    if (!this.job) return;
    const { N, span, buf } = this, j = this.job, cell = span / N;
    for (let r = 0; r < 12 && j.row < N; r++, j.row++) {
      for (let i = 0; i < N; i++) {
        const px = j.x0 + (i + 0.5) * cell, pz = j.z0 + (j.row + 0.5) * cell;
        const info = surfaceInfo(px, pz);
        const v = info.rock ? 0 : food(px, pz, info);
        buf[(j.row * N + i) * 4] = Math.round(255 * v);
      }
    }
    if (j.row >= N) {
      this.tex.image.data.set(buf); this.tex.needsUpdate = true;
      const r = this.u.uPlankRect.value;
      r.x = j.x0; r.y = j.z0; r.z = span;
      this.cx = j.x0 + span / 2; this.cz = j.z0 + span / 2; this.age = 0; this.job = null;
    }
  }
}
