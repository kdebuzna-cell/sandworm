// Cradle of Dust: the shapes of the jungle, and where everything grows.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import * as T from './textures.js';
import { rand, rr } from './textures.js';
import { living, mossy } from './materials.js';
import { HALF, RUIN, START, soil, noise, rimDist, trailDist, sandAt, shadeAt, ss } from './land.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), TAU = Math.PI * 2;

// ---------------------------------------------------------------- pieces
class Mesh3 {   // collects triangles
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.r = []; this.i = []; }
  vert(p, n, u, v, shade, r = 0) { this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.u.push(u, v); this.c.push(shade, shade, shade); this.r.push(r); return this.p.length / 3 - 1; }
  geo() {
    const g = new THREE.BufferGeometry(), f = (a, k) => new THREE.Float32BufferAttribute(a, k);
    g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('uv', f(this.u, 2)); g.setAttribute('color', f(this.c, 3)); g.setAttribute('aR', f(this.r, 1)); g.setIndex(this.i);
    return g;
  }
}
// A leaf: a folded strip that leaves `from` heading `yaw`, rising at `up` and bending down by `bend`.
function leaf(m, { from = V(0, 0, 0), yaw = 0, up = 1, bend = 1, len = 1, wid = 0.3, segs = 4, fold = 0.2, base = 0.45, taper = 1, stem = 0, roll = 0 }) {
  const p = from.clone(), out = V(Math.sin(yaw), 0, Math.cos(yaw)), side0 = V(Math.cos(yaw), 0, -Math.sin(yaw));
  let a = up, prev = null;
  if (stem) { const q = p.clone().addScaledVector(out, Math.cos(up) * stem).add(V(0, Math.sin(up) * stem, 0)), s = side0.clone().multiplyScalar(0.012 + stem * 0.008), k = [];
    for (const [pt, sh] of [[p, base * 0.7], [q, base]]) for (const d of [-1, 1]) k.push(m.vert(pt.clone().addScaledVector(s, d), V(0, 1, 0), 0.5, 0.02, sh * 0.8));
    m.i.push(k[0], k[1], k[2], k[1], k[3], k[2]); p.copy(q); a = up * 0.35; }
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, dir = out.clone().multiplyScalar(Math.cos(a)).add(V(0, Math.sin(a), 0)), nor = out.clone().multiplyScalar(-Math.sin(a)).add(V(0, Math.cos(a), 0));
    const side = side0.clone().multiplyScalar(Math.cos(roll)).addScaledVector(nor, Math.sin(roll)), w = wid * (1 - (1 - taper) * t) / 2, sh = base + (1 - base) * Math.min(1, t * 1.6);
    const nn = nor.clone().multiplyScalar(0.7).add(V(0, 0.45, 0)).addScaledVector(out, 0.15);
    const row = [-1, 0, 1].map((d) => m.vert(p.clone().addScaledVector(side, d * w).addScaledVector(nor, Math.abs(d) * fold * w), nn.clone().addScaledVector(side, -d * fold * 0.8).normalize(), 0.5 + d * 0.5, t, sh));
    if (prev) for (const k of [0, 1]) m.i.push(prev[k], prev[k + 1], row[k], prev[k + 1], row[k + 1], row[k]);
    prev = row; p.addScaledVector(dir, len / segs); a -= bend / segs;
  }
}
// Leaf cards scattered in a ball: a bush, or part of a tree's crown.
function puff(m, c, r, n, size, flat = 0.75, low = 0.5) {
  for (let i = 0; i < n; i++) {
    const d = V(rr(-1, 1), rr(-1, 1), rr(-1, 1)); if (d.lengthSq() < 0.02 || d.lengthSq() > 1) { i--; continue; }
    d.normalize(); const k = Math.pow(rand(), 0.35), at = c.clone().add(V(d.x * r * k, d.y * r * k * flat, d.z * r * k));
    const nrm = d.clone().multiplyScalar(0.8).add(V(0, 0.45, 0)).normalize();
    const f = V(rr(-1, 1), rr(-0.4, 1), rr(-1, 1)).add(d).normalize(), a = V(0, 1, 0).cross(f); if (a.lengthSq() < 0.01) a.set(1, 0, 0); a.normalize(); const b = f.clone().cross(a), q = rand() * TAU;
    const x = a.clone().multiplyScalar(Math.cos(q)).addScaledVector(b, Math.sin(q)), y = b.clone().multiplyScalar(Math.cos(q)).addScaledVector(a, -Math.sin(q)), s = size * rr(0.7, 1.25) / 2;
    const sh = (low + (1 - low) * (0.5 + 0.5 * d.y)) * (0.55 + 0.45 * k), id = rand(), v = [];
    for (const [u, w] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) v.push(m.vert(at.clone().addScaledVector(x, u * s).addScaledVector(y, w * s), nrm, (u + 1) / 2, (w + 1) / 2, sh, id));
    m.i.push(v[0], v[1], v[2], v[1], v[3], v[2]);
  }
}
// A bent, tapering branch, trunk or bone through points [x, y, z, radius].
function limb(m, pts, seg = 8, lump = 0, vScale = 0.35, shade = 1) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => V(p[0], p[1], p[2]))), n = Math.max(3, (pts.length - 1) * 4), f = curve.computeFrenetFrames(n, false), L = curve.getLength(), ph = rand() * 9;
  let prev = 0;
  for (let i = 0; i <= n; i++) {
    const t = i / n, c = curve.getPoint(t), k = t * (pts.length - 1), a = Math.min(pts.length - 2, k | 0), r = pts[a][3] + (pts[a + 1][3] - pts[a][3]) * (k - a), first = m.p.length / 3;
    for (let j = 0; j <= seg; j++) {
      const b = (j / seg) * TAU, q = f.normals[i].clone().multiplyScalar(Math.cos(b)).addScaledVector(f.binormals[i], Math.sin(b));
      m.vert(c.clone().addScaledVector(q, r * (1 + lump * Math.sin(b * 3 + ph + t * 2) + lump * 0.6 * Math.sin(b * 5 - ph))), q, (j / seg) * Math.max(1, Math.round(r * 4)), t * L * vScale, shade);
    }
    if (i) for (let j = 0; j < seg; j++) m.i.push(prev + j, prev + j + 1, first + j, prev + j + 1, first + j + 1, first + j);
    if (i === 0 || i === n) {   // rounded ends
      const d = f.tangents[i].clone().multiplyScalar(i ? 1 : -1), tip = m.vert(c.clone().addScaledVector(d, r * 0.55), d, 0.5, t * L * vScale, shade);
      for (let j = 0; j < seg; j++) i ? m.i.push(first + j, first + j + 1, tip) : m.i.push(first + j + 1, first + j, tip);
    }
    prev = first;
  }
}

// ---------------------------------------------------------------- plants (small ones about 1 m, scaled when planted)
const make = (f) => { const m = new Mesh3(); f(m); return m.geo(); };
const fern = () => make((m) => { const n = 11, o = rand() * TAU; for (let i = 0; i < n; i++) leaf(m, { yaw: o + (i / n) * TAU + rr(-0.2, 0.2), up: rr(0.75, 1.25), bend: rr(1.4, 2.1), len: rr(0.85, 1.15), wid: 0.34, segs: 6, fold: 0.35, base: 0.3 }); });
const cycad = () => make((m) => { const n = 17, o = rand() * TAU; for (let i = 0; i < n; i++) leaf(m, { from: V(0, 0.28, 0), yaw: o + i * 2.4, up: 0.35 + 1.05 * (i / n), bend: rr(1.1, 1.6), len: rr(1.2, 1.55), wid: 0.36, segs: 7, fold: 0.45, base: 0.35 }); });
const broad = () => make((m) => { const n = 8, o = rand() * TAU; for (let i = 0; i < n; i++) leaf(m, { yaw: o + i * 2.4, up: rr(0.7, 1.35), bend: rr(0.7, 1.3), len: rr(0.34, 0.55), wid: rr(0.34, 0.46), segs: 3, fold: 0.28, base: 0.5, stem: rr(0.22, 0.6), roll: rr(-0.25, 0.25) }); });
const giantLeaf = () => make((m) => { const n = 9, o = rand() * TAU; for (let i = 0; i < n; i++) leaf(m, { yaw: o + i * 2.4, up: rr(0.8, 1.35), bend: rr(1, 1.7), len: rr(0.7, 1.0), wid: rr(0.42, 0.56), segs: 5, fold: 0.3, base: 0.4, stem: rr(0.4, 0.85), roll: rr(-0.2, 0.2) }); });
const creeper = () => make((m) => { for (let i = 0; i < 15; i++) { const a = rand() * TAU, r = Math.sqrt(rand()) * 0.62; leaf(m, { from: V(Math.cos(a) * r, 0, Math.sin(a) * r), yaw: rand() * TAU, up: rr(1.0, 1.5), bend: 0.5, len: rr(0.17, 0.27), wid: rr(0.17, 0.26), segs: 2, fold: 0.2, base: 0.6, stem: rr(0.06, 0.24), roll: rr(-0.3, 0.3) }); } });
const blades = (n, len, wid, spread) => make((m) => { for (let i = 0; i < n; i++) { const a = rand() * TAU, r = rand() * spread; leaf(m, { from: V(Math.cos(a) * r, 0, Math.sin(a) * r), yaw: a + rr(-0.8, 0.8), up: rr(1.15, 1.5), bend: rr(0.5, 1.5), len: len * rr(0.6, 1.1), wid: wid * rr(0.7, 1.2), segs: 4, fold: 0.3, base: 0.35, taper: 0.06 }); } });
const flower = () => make((m) => { const h = rr(0.32, 0.5); leaf(m, { up: 1.5, bend: 0.12, len: h, wid: 0.012, segs: 2, base: 0.35 }); for (let i = 0; i < 6; i++) leaf(m, { from: V(0.012, h, 0), yaw: i / 6 * TAU, up: 0.7, bend: 0.9, len: 0.1, wid: 0.075, segs: 3, fold: 0.2, base: 0.75, taper: 0.4 }); });
const bush = () => make((m) => { for (let k = 0; k < 5; k++) puff(m, V(rr(-0.55, 0.55), rr(0.45, 0.95), rr(-0.55, 0.55)), 0.62, 34, 0.5, 0.8, 0.3); });

// Trees: trunk (bark) and leaves are two meshes planted at the same spots.
function tree({ h, r, lean, crown, puffs, size, bare, roots }) {
  const wood = new Mesh3(), lf = new Mesh3(), tips = [];
  const lx = rr(-lean, lean), lz = rr(-lean, lean), at = (t) => [lx * t * t + Math.sin(t * 5) * lean * 0.12, h * t, lz * t * t];
  limb(wood, [0, 0.03, 0.09, 0.22, 0.45, 0.7, 1].map((t, i) => [...at(t).map((v, k) => (k === 1 && !i ? -0.6 : v)), r * [1.7, 1.35, 1.12, 1, 0.82, 0.58, 0.16][i]]), 12, 0.07);
  for (let i = 0; i < roots; i++) { const a = (i / roots) * TAU + rr(-0.3, 0.3), l = r * rr(3.2, 6), c = Math.cos(a), s = Math.sin(a), b = rr(-0.5, 0.5); limb(wood, [[c * r * 0.3, r * 2.6, s * r * 0.3, r * 0.34], [c * r * 1.15, r * 0.95, s * r * 1.15, r * 0.36], [c * l * 0.55 - s * b, r * 0.18, s * l * 0.55 + c * b, r * 0.27], [c * l, -r * 0.6, s * l, r * 0.1]], 7, 0.05); }
  const nb = puffs;
  for (let i = 0; i < nb; i++) {
    const t = bare + (1 - bare) * (i + 0.5) / nb, p = at(t), a = i * 2.4 + rr(-0.4, 0.4), l = crown * (1.1 - 0.62 * Math.pow((t - bare) / (1 - bare), 1.4)) * rr(0.8, 1.15), rise = l * rr(0.2, 0.6);
    const e = [p[0] + Math.cos(a) * l, p[1] + rise, p[2] + Math.sin(a) * l], mid = [p[0] + Math.cos(a + 0.2) * l * 0.5, p[1] + rise * 0.3, p[2] + Math.sin(a + 0.2) * l * 0.5], br = r * 0.36 * (1.15 - t * 0.7);
    limb(wood, [[...p, br], [...mid, br * 0.65], [...e, br * 0.18]], 6, 0.04); tips.push(V(...e), V(...mid));
  }
  tips.push(V(...at(1)));
  for (const c of tips) puff(lf, c.add(V(0, size * 0.3, 0)), crown * rr(0.36, 0.5), 30, size, 0.62, 0.35);
  return [wood.geo(), lf.geo()];
}
function bambooCane() {
  const wood = new Mesh3(), lf = new Mesh3(), h = 11, lx = rr(-1.2, 1.2), lz = rr(-1.2, 1.2), n = 20, at = (t) => [lx * t * t, h * t, lz * t * t];
  let prev = null; const seg = 9;
  for (let i = 0; i <= n; i++) for (const [o, k, sh] of [[0, 1, 1], [0.07, 0.95, 0.6], [0.12, 1.14, 1.35], [0.2, 0.99, 1.05]]) {   // the ring at each joint
    const t = Math.min(1, (i + o) / n), p = at(t), r = 0.075 * (1 - 0.72 * t * t) * k, first = wood.p.length / 3;
    for (let j = 0; j <= seg; j++) { const a = j / seg * TAU; wood.vert(V(p[0] + Math.cos(a) * r, p[1] - (i ? 0 : 0.2), p[2] + Math.sin(a) * r), V(Math.cos(a), 0, Math.sin(a)), j / seg, t, sh); }
    if (prev !== null) for (let j = 0; j < seg; j++) wood.i.push(prev + j, first + j, prev + j + 1, prev + j + 1, first + j, first + j + 1);
    prev = first;
  }
  for (let i = 0; i < 26; i++) { const t = 0.3 + 0.7 * Math.sqrt(i / 26), p = at(t), a = rand() * TAU, l = rr(0.3, 0.9) * (1.3 - t * 0.6); puff(lf, V(p[0] + Math.cos(a) * l, p[1], p[2] + Math.sin(a) * l), 0.42, 5, 0.85, 0.7, 0.55); }
  return [wood.geo(), lf.geo()];
}
const vine = () => make((m) => { let y = 0; const L = rr(4, 7.5); for (let i = 0; y < L; i++) { const k = 0.34 * (1 - 0.6 * y / L), a = rand() * TAU, c = V(Math.sin(i * 0.8) * 0.1, -y, Math.cos(i * 0.6) * 0.1), x = V(Math.cos(a), 0, Math.sin(a)), id = rand(), v = []; for (const [u, w] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) v.push(m.vert(c.clone().addScaledVector(x, u * k).add(V(0, w * k, 0)), V(x.z, 0.4, -x.x).normalize(), (u + 1) / 2, (w + 1) / 2, 0.55 + 0.45 * rand(), id)); m.i.push(v[0], v[1], v[2], v[1], v[3], v[2]); y += k * 0.8; } });

export function rockGeo(seed, flat = 0.75, detail = 4) {
  let g = new THREE.IcosahedronGeometry(1, detail); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-4);
  const p = g.attributes.position, v = V(0, 0, 0), cuts = Array.from({ length: 9 }, () => [V(rr(-1, 1), rr(-0.7, 1), rr(-1, 1)).normalize(), rr(0.62, 0.9)]);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    for (const [d, k] of cuts) { const q = v.dot(d); if (q > k) v.addScaledVector(d, (k - q) * 0.85); }   // chipped faces
    v.multiplyScalar(1 + 0.12 * noise(v.x * 1.4 + seed, v.z * 1.4 + v.y) + 0.05 * noise(v.x * 4 + seed, v.y * 4 - v.z * 3));
    p.setXYZ(i, v.x, v.y * flat, v.z);
  }
  g.computeVertexNormals(); g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(p.count * 3).fill(1), 3));
  return g;
}

function blockGeo(seed) {   // a worn, squared stone, 2 × 1 × 1.2
  let g = new THREE.BoxGeometry(2, 1, 1.2, 8, 4, 5); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-4);
  const p = g.attributes.position, v = V(0, 0, 0), c = V(0, 0, 0);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); c.set(THREE.MathUtils.clamp(v.x, -0.84, 0.84), THREE.MathUtils.clamp(v.y, -0.36, 0.36), THREE.MathUtils.clamp(v.z, -0.46, 0.46));
    v.sub(c); const l = v.length(); if (l > 0.14) v.multiplyScalar(0.14 / l); v.add(c).multiplyScalar(1 + 0.05 * noise(v.x * 1.9 + seed, v.y * 2.2 + v.z * 1.7) + 0.03 * noise(v.x * 5 + seed, v.z * 5 - v.y * 4)); p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals(); g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(p.count * 3).fill(1), 3)); return g;
}

// ---------------------------------------------------------------- planting
const CELL = 32, dummy = new THREE.Object3D(), tint = new THREE.Color();
const cGreens = ['#3f7d22', '#568f26', '#2f6b26', '#6f9a2a', '#3c7a3a'];
export class Jungle {
  constructor(scene) {
    this.scene = scene; this.meshes = []; this.blocks = [];   // blocks: { x, z, r } you can't pass through
    this.build();
  }
  // Plants of one kind, split in squares so what's off screen or far away isn't drawn.
  plant(geos, mat, spots, { far = 90, cast = true, cell = CELL, thin = true } = {}) {
    const groups = new Map();
    spots.forEach((s, i) => { const v = i % geos.length, k = Math.floor(s.x / cell) + ',' + Math.floor(s.z / cell) + ',' + v; if (!groups.has(k)) groups.set(k, { v, l: [] }); groups.get(k).l.push(s); });
    for (const { v, l } of groups.values()) {
      const im = new THREE.InstancedMesh(geos[v], mat.m || mat, l.length);
      l.forEach((s, i) => { dummy.position.set(s.x, s.y ?? soil(s.x, s.z) - 0.02, s.z); dummy.rotation.set(s.rx || 0, s.yaw ?? rand() * TAU, s.rz || 0); dummy.scale.set(s.s, s.s * (s.h || 1), s.s); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); im.setColorAt(i, tint.set(s.c || '#ffffff').multiplyScalar(s.k || 1)); });
      if (mat.depth) im.customDepthMaterial = mat.depth;
      im.castShadow = cast; im.receiveShadow = true; im.computeBoundingSphere();
      im.userData = { far, full: l.length, thin, c: im.boundingSphere.center.clone(), r: im.boundingSphere.radius };
      this.scene.add(im); this.meshes.push(im);
    }
  }
  // Tries `n` spots; want(x, z) says how welcome this plant is there (0 … 1).
  scatter(n, want, spot, gap = 0) {
    const out = [], grid = new Map(), key = (x, z) => Math.floor(x / gap) + ',' + Math.floor(z / gap);
    for (let i = 0; i < n; i++) {
      let x = rr(-HALF + 6, HALF - 6), z = rr(-HALF + 6, HALF - 6);
      if (gap < 5 && rand() < 0.75) { x *= 0.6; z *= 0.6; }
      if (rand() > want(x, z)) continue;
      if (gap) { let ok = true; for (let a = -1; a <= 1 && ok; a++) for (let b = -1; b <= 1 && ok; b++) for (const q of grid.get(key(x + a * gap, z + b * gap)) || []) if (Math.hypot(q.x - x, q.z - z) < gap) { ok = false; break; } if (!ok) continue; const k = key(x, z); if (!grid.has(k)) grid.set(k, []); grid.get(k).push({ x, z }); }
      out.push({ x, z, ...spot(x, z) });
    }
    return out;
  }
  build() {
    const pick = (a) => a[(rand() * a.length) | 0], near = (x, z) => Math.hypot(x, z);
    // 0 on the trail, sand, pond and ruin; 1 out in the green.
    const open = (x, z, trail = 1.2, rim = 0.8) => { const rd = rimDist(x, z); if (rd < rim || sandAt(x, z) > 0.25 || Math.hypot(x - RUIN.x, z - RUIN.z) < 3) return 0; return ss(trail * 0.7, trail * 1.5, trailDist(x, z)); };
    const patchy = (x, z, s, o, lo = 0.35, hi = 0.65) => ss(lo, hi, noise(x + o * 37, z - o * 53, s) * 0.5 + 0.5);
    const lod = (x, z) => (near(x, z) < 92 ? 1 : 0.25);

    // Trees first: they decide where the shade is.
    const bark = mossy({ tile: T.bark, uv: true, moss: 0.36, bump: 0.045, tint: '#efe2cd' });
    const crownMat = living({ map: T.canopy, sway: 0.004, shed: true, rough: 0.55 }), redMat = living({ map: T.maple, sway: 0.004, shed: true, rough: 0.6 });
    const kinds = {
      tall: { v: [0, 1, 2].map(() => tree({ h: rr(21, 27), r: rr(0.55, 0.8), lean: 2, crown: 5.6, puffs: 9, size: 2.1, bare: 0.5, roots: 7 })), mat: crownMat, cols: ['#3f7a24', '#4d8a2a', '#5f9630', '#356f2a'] },
      gold: { v: [0, 1].map(() => tree({ h: rr(16, 20), r: rr(0.38, 0.5), lean: 1.6, crown: 4.4, puffs: 9, size: 1.7, bare: 0.36, roots: 5 })), mat: crownMat, cols: ['#d99a18', '#e0ad24', '#c97f14', '#a9a02a'] },
      red: { v: [0, 1].map(() => tree({ h: rr(8, 10.5), r: rr(0.2, 0.27), lean: 1.5, crown: 3.1, puffs: 8, size: 1.15, bare: 0.28, roots: 4 })), mat: redMat, cols: ['#b3203a', '#c4322e', '#a51c48', '#d1552a'] },
      small: { v: [0, 1].map(() => tree({ h: rr(7, 10), r: rr(0.16, 0.24), lean: 1.8, crown: 2.7, puffs: 8, size: 1.25, bare: 0.3, roots: 4 })), mat: crownMat, cols: cGreens },
    };
    const trees = this.scatter(5200, (x, z) => open(x, z, 2.6, 6.5) * (Math.hypot(x - START.x, z - START.z) < START.r + 2 ? 0 : 1) * (0.35 + 0.65 * ss(4, 34, rimDist(x, z))), (x, z) => {
      const q = rand(), g = patchy(x, z, 0.018, 1, 0.45, 0.7), k = q < 0.36 ? 'tall' : q < 0.36 + 0.34 * g ? 'gold' : q < 0.68 && patchy(x, z, 0.03, 2, 0.5, 0.7) > 0.3 ? 'red' : 'small';
      return { kind: k, s: rr(0.82, 1.2), yaw: rand() * TAU };
    }, 5.4);
    for (const [k, K] of Object.entries(kinds)) K.v.forEach((v, i) => {
      const l = trees.filter((t, j) => t.kind === k && j % K.v.length === i); if (!l.length) return;
      this.plant([v[0]], bark, l, { far: 260, cell: 64, thin: false });
      for (const t of l) t.leaf = pick(K.cols);
      this.plant([v[1]], K.mat, l.map((t) => ({ ...t, c: t.leaf, k: rr(0.85, 1.15) })), { far: 260, cell: 64, thin: false });
      const wide = { tall: 1.25, gold: 0.8, red: 0.42, small: 0.36 }[k];
      for (const t of l) { this.blocks.push({ x: t.x, z: t.z, r: wide * t.s }); shadeAt(t.x, t.z, 5, 0.35); }
    });
    // Hanging vines under the big crowns.
    this.plant([vine(), vine(), vine()], living({ map: T.ivy, sway: 0.02, shed: true }), trees.filter((t) => t.kind === 'tall').flatMap((t) => Array.from({ length: 5 }, () => { const a = rand() * TAU, r = rr(1.2, 4.6); return { x: t.x + Math.cos(a) * r, z: t.z + Math.sin(a) * r, y: soil(t.x, t.z) + rr(10, 14.5) * t.s, s: rr(1, 1.5), c: pick(cGreens), k: 0.9 }; })), { far: 130, cell: 64 });

    // Bamboo in groves.
    const groves = [[-19, 9], [-24, 25], [24, 20], [-38, -20], [40, -30], [-12, 62], [36, 55]], canes = [];
    for (const [gx, gz] of groves) for (let i = 0; i < 46; i++) { const a = rand() * TAU, r = Math.sqrt(rand()) * 6.5, x = gx + Math.cos(a) * r, z = gz + Math.sin(a) * r; if (open(x, z, 1.4, 1.5) < 0.5 || canes.some((c) => Math.hypot(c.x - x, c.z - z) < 0.42)) continue; canes.push({ x, z, s: rr(0.75, 1.35), yaw: rand() * TAU }); }
    const cane = [0, 1, 2].map(bambooCane), caneMat = living({ sway: 0.012, rough: 0.35 }), caneLeaf = living({ map: T.bamboo, sway: 0.012, shed: true });
    cane.forEach((v, i) => { const l = canes.filter((_, j) => j % 3 === i); this.plant([v[0]], caneMat, l.map((c) => ({ ...c, c: pick(['#6f9a3c', '#86a544', '#5d8a3a']) })), { far: 160, thin: false }); this.plant([v[1]], caneLeaf, l.map((c) => ({ ...c, c: '#7ea93a' })), { far: 160, thin: false }); });
    for (const c of canes) { this.blocks.push({ x: c.x, z: c.z, r: 0.12 * c.s }); shadeAt(c.x, c.z, 1.6, 0.16); }

    // Mossy rocks: a few big ones by the water, more in the green.
    const rocks = [[-15.5, -13, 3.6], [-19.5, -9, 2.4], [-12, -18, 2.1], [17, 9, 1.5], [-9, 18.5, 1.7], [-3, 24, 1.1], [15, 33, 1.8], [-8, 40, 2.6], [20, 44, 2.2], [27, -13, 1.6]].map(([x, z, s]) => ({ x, z, s }));
    rocks.push(...this.scatter(330, (x, z) => open(x, z, 2, 1.5) * 0.4, () => ({ s: Math.pow(rand(), 2.4) * 2.3 + 0.35 }), 3.5));
    this.plant([1, 2, 3, 4].map((s) => rockGeo(s * 3.7, rr(0.62, 0.95))), mossy({ scale: 0.36, moss: 0.5, bump: 0.11 }), rocks.map((q) => ({ ...q, y: soil(q.x, q.z) + q.s * 0.16, rx: rr(-0.2, 0.2), rz: rr(-0.2, 0.2) })), { far: 140, thin: false });
    for (const q of rocks) { this.blocks.push({ x: q.x, z: q.z, r: q.s * 0.88 }); shadeAt(q.x, q.z, q.s * 1.5, 0.5); }
    // Pebbles along the trail and the shore.
    this.plant([rockGeo(21, 0.6, 1), rockGeo(23, 0.55, 1)], mossy({ scale: 1.6, moss: 0.24, bump: 0.02 }), this.scatter(40000, (x, z) => { const t = trailDist(x, z), rd = rimDist(x, z); return sandAt(x, z) > 0.5 ? 0 : Math.max(t > 0.6 && t < 2 ? 0.55 * patchy(x, z, 0.2, 5) : 0.02, rd > -2 && rd < 0.8 ? 0.8 * patchy(x, z, 0.15, 6) : 0) * lod(x, z); }, () => ({ s: 0.035 + 0.15 * Math.pow(rand(), 3), c: pick(['#ffffff', '#d9cdbd', '#b7ada0']) })), { far: 40 });

    // Undergrowth.
    const clearRock = (x, z) => !rocks.some((q) => Math.hypot(q.x - x, q.z - z) < q.s * 0.8), P = (n, geos, mat, want, spot, o = {}) => {
      const l = this.scatter(n, (x, z) => (clearRock(x, z) ? want(x, z) * lod(x, z) : 0), (x, z) => ({ c: pick(cGreens), k: rr(0.8, 1.2), ...spot(x, z) }), o.gap || 0);
      this.plant(geos, mat, l, o); for (const s of l) if (o.shade) shadeAt(s.x, s.z, o.shade * s.s, 0.22);
    };
    P(5200, [bush(), bush()], living({ map: T.canopy, sway: 0.02, shed: true }), (x, z) => open(x, z, 2.4, 5) * patchy(x, z, 0.05, 3, 0.4, 0.7), () => ({ s: rr(0.8, 1.9) }), { far: 120, gap: 2.4, shade: 1 });
    P(3000, [cycad(), cycad()], living({ map: T.palm, sway: 0.02, wilt: 0.55 }), (x, z) => open(x, z, 2.2, 3.4) * 0.75, () => ({ s: rr(0.75, 1.7), c: pick(['#3f7a26', '#5b8f2c', '#8a9a30']) }), { far: 110, gap: 3.8, shade: 1.1 });
    P(7000, [giantLeaf(), giantLeaf()], living({ map: T.broad, sway: 0.03, wilt: 0.7, rough: 0.52 }), (x, z) => open(x, z, 1.7, 1.8) * Math.max(patchy(x, z, 0.07, 4, 0.45, 0.65), 0.5 * ss(9, 2, rimDist(x, z))), () => ({ s: rr(0.8, 1.5), c: pick(['#3f8a2c', '#2f7a34', '#5fa032']) }), { far: 90, gap: 1.7, shade: 0.9 });
    P(46000, [fern(), fern(), fern()], living({ map: T.fern, sway: 0.03, wilt: 0.75 }), (x, z) => open(x, z, 1.3, 0.6) * (0.2 + 0.8 * patchy(x, z, 0.06, 7, 0.3, 0.55)), () => ({ s: rr(0.45, 1.25) }), { far: 75, gap: 0.8, shade: 0.7 });
    P(56000, [broad(), broad(), broad()], living({ map: T.broad, sway: 0.03, wilt: 0.8, rough: 0.55 }), (x, z) => open(x, z, 1.0, 0.4) * (0.18 + 0.82 * patchy(x, z, 0.075, 8, 0.33, 0.58)), () => ({ s: rr(0.4, 0.95), c: pick(['#3f8a2c', '#4f9636', '#2f7a34', '#6fa436']) }), { far: 65, gap: 0.62, shade: 0.5 });
    P(110000, [creeper(), creeper()], living({ map: T.broad, sway: 0.02, wilt: 0.85, rough: 0.58 }), (x, z) => open(x, z, 0.7, 0.2) * (0.3 + 0.7 * patchy(x, z, 0.05, 9, 0.3, 0.6)), () => ({ s: rr(0.5, 1.05), c: pick(['#3f7d3a', '#4f8f3c', '#3a7440', '#67983a']) }), { far: 50, cast: false, shade: 0.4 });
    const grass = living({ sway: 0.07, wilt: 0.5, rough: 0.55 });
    P(90000, [blades(16, 0.5, 0.022, 0.12), blades(18, 0.62, 0.02, 0.16)], grass, (x, z) => { const t = trailDist(x, z); return sandAt(x, z) > 0.55 || rimDist(x, z) < 0 ? 0 : ss(0.5, 1.1, t) * Math.max(0.75 * ss(3.2, 1.2, t), 0.65 * patchy(x, z, 0.09, 10, 0.5, 0.7), 0.7 * ss(3.5, 0.6, rimDist(x, z))); }, () => ({ s: rr(0.5, 1.15), c: pick(['#6f9a2c', '#8aa838', '#557f28', '#a3a83e']) }), { far: 50, cast: false });
    // Reeds at the water's edge.
    P(42000, [blades(12, 1.7, 0.034, 0.14), blades(10, 1.4, 0.04, 0.12)], grass, (x, z) => { const rd = rimDist(x, z); return rd > -1.9 && rd < 0.7 ? patchy(x, z, 0.1, 11, 0.5, 0.62) : 0; }, () => ({ s: rr(0.7, 1.2), c: pick(['#6d9440', '#839c42', '#557f36']) }), { far: 90 });
    P(20000, [flower(), flower()], living({ sway: 0.05, wilt: 0.8, rough: 0.7 }), (x, z) => open(x, z, 0.8, 0.3) * patchy(x, z, 0.11, 12, 0.6, 0.72), (x, z) => ({ s: rr(0.7, 1.3), c: patchy(x, z, 0.04, 13) > 0.5 ? pick(['#ffffff', '#f3e7b0', '#ffd6ea']) : pick(['#e0508a', '#f08a2c', '#c04ad0', '#ffd23a']), k: 1 }), { far: 40, cast: false });
    this.ruin(); this.bones();
  }

  // An old wall, partly fallen, with ivy and ferns on top. (Who built it?)
  ruin() {
    const stones = [], tops = [], g = [blockGeo(31), blockGeo(33), blockGeo(35)], R = 7.5, H = 0.36, W = 0.72;
    const top = (a) => 3.1 * ss(1.35, 0.45, Math.abs(a + 0.1)) * (0.72 + 0.4 * noise(a * 3, 2)) - (Math.abs(a - 0.5) < 0.13 ? 2.0 : 0);
    const spot = (a) => ({ x: RUIN.x + Math.sin(a) * R, z: RUIN.z + 5.5 - Math.cos(a) * R });
    for (let row = 0; row < 10; row++) for (let a = -1.2 + (row % 2) * W / R / 2; a < 1.25; a += W / R) {
      if ((row + 0.6) * H > top(a) + rr(-0.12, 0.12)) continue;
      const { x, z } = spot(a), s = W / 2 * rr(0.95, 1.04);
      stones.push({ x: x + rr(-0.03, 0.03), z: z + rr(-0.03, 0.03), y: soil(x, z) - 0.05 + (row + 0.5) * H, s, h: H / s, yaw: -a + rr(-0.05, 0.05), rx: rr(-0.03, 0.03), rz: rr(-0.03, 0.03), c: pickStone() });
      if ((row + 1.6) * H > top(a) && rand() < 0.7) tops.push({ x, z, y: soil(x, z) - 0.05 + (row + 1) * H, s: rr(0.3, 0.65), c: '#5b8f2c' });
    }
    for (let a = -1.2; a < 1.25; a += 0.07) if (top(a) > 0.2) { const { x, z } = spot(a); this.blocks.push({ x, z, r: 0.5 }); shadeAt(x, z, 1.4, 0.2); }
    for (let i = 0; i < 38; i++) { const a = rand() * TAU, r = rr(1, 6), x = RUIN.x + Math.cos(a) * r, z = RUIN.z - 1 + Math.sin(a) * r; stones.push({ x, z, y: soil(x, z) + 0.05, s: rr(0.2, 0.36), h: 1, rx: rr(-0.5, 0.5), rz: rr(-0.5, 0.5), c: pickStone() }); }
    this.plant(g, mossy({ scale: 0.9, moss: 0.4, bump: 0.05 }), stones, { far: 140, thin: false });
    this.plant([fern()], living({ map: T.fern, sway: 0.03, wilt: 0.75 }), tops, { far: 90, thin: false });
    this.plant([vine()], living({ map: T.ivy, sway: 0.01, shed: true }), tops.filter(() => rand() < 0.8).map((t) => ({ ...t, y: t.y + 0.15, z: t.z + 0.5, s: 0.42, c: '#4f8a2c' })), { far: 90, thin: false });
  }

  // A great beast's skeleton, lying mostly under the pond: only its back shows until the water goes.
  bones() {
    const m = new Mesh3(), bone = (p, s = 7, sh = 1) => limb(m, p, s, 0.05, 0.3, sh), L = 15;
    const spine = (t) => [Math.sin(t * 2.4) * 1.3, 1.5 + 0.75 * Math.sin(Math.PI * Math.min(1, t * 1.15)) - 2.3 * Math.max(0, t - 0.62), -L * t];
    bone(Array.from({ length: 13 }, (_, i) => { const t = i / 12; return [...spine(t), 0.24 * (1 - t * 0.85)]; }), 8);
    for (let i = 0; i < 34; i++) { const t = i / 34, [x, y, z] = spine(t), h = 0.55 * (1 - t * 0.8) * (t < 0.6 ? 1.2 : 1); bone([[x, y, z, 0.15 * (1 - t * 0.7)], [x, y + h * 0.6, z - 0.1, 0.09 * (1 - t * 0.6)], [x, y + h, z - 0.22, 0.035]], 5); }
    for (let i = 0; i < 12; i++) for (const s of [-1, 1]) { const t = 0.1 + i * 0.037, [x, y, z] = spine(t), w = 1.35 * Math.sin(Math.PI * (i + 3) / 16); bone([[x, y - 0.05, z, 0.12], [x + s * w * 0.8, y - 0.2, z - 0.1, 0.11], [x + s * w * 1.15, y - 1.15, z - 0.2, 0.085], [x + s * w * 0.75, y - 2.1, z - 0.05, 0.035]], 6); }
    // The skull: snout, brow, cheek bars, jaw and teeth.
    const [hx, hy] = spine(0);
    for (const s of [-1, 1]) {
      bone([[hx + s * 0.55, hy - 0.35, 0.15, 0.17], [hx + s * 0.6, hy - 0.95, 0.9, 0.16], [hx + s * 0.45, hy - 0.95, 1.8, 0.13], [hx + s * 0.12, hy - 0.8, 2.6, 0.1]]);
      for (let k = 0; k < 9; k++) { const z = 1.25 + k * 0.17; for (const [y, d, w] of [[hy - 0.12, -1, 0.44 - k * 0.026], [hy - 0.86, 1, 0.54 - k * 0.04]]) bone([[hx + s * w, y, z, 0.045], [hx + s * w, y + d * 0.15, z + 0.01, 0.034], [hx + s * (w - 0.02), y + d * 0.29, z - 0.03, 0.006]], 5); }
    }
    {   // one solid shape, pressed in at the eyes, cheeks and nostrils
      const rows = 40, seg = 36, holes = [[0.6, 0.2, 0.95, 0.36, 0.5], [0.6, 0.06, 0.32, 0.26, 0.3], [0.44, 0.1, 1.72, 0.2, 0.2], [0.2, 0.16, 2.58, 0.15, 0.2]], first = m.p.length / 3, at = V(0, 0, 0);
      const ring = (t, a) => {
        const z = -0.25 + 3.15 * t, end = Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(t * 2 - 1), 7))), w = (0.4 + 0.34 * Math.exp(-Math.pow((z - 0.8) / 0.6, 2)) - 0.075 * z) * end, h = (0.42 + 0.12 * Math.exp(-Math.pow((z - 0.85) / 0.5, 2)) - 0.09 * z) * end;
        let c = Math.cos(a), s = Math.sin(a); at.set(Math.sign(c) * Math.pow(Math.abs(c), 0.8) * w, s * h * (s < 0 ? 0.62 : 1) + 0.05, z);
        let dark = 1; for (const [x, y, hz, r, d] of holes) { const q = Math.hypot(Math.abs(at.x) - x, at.y - y, at.z - hz) / r; if (q < 1) { const k = ss(1, 0.35, q); at.x -= Math.sign(at.x) * k * d; dark = Math.min(dark, 1 - 0.9 * k); } }
        return dark;
      };
      const e1 = V(0, 0, 0), e2 = V(0, 0, 0);
      for (let i = 0; i <= rows; i++) for (let k = 0; k <= seg; k++) {
        const t = i / rows, a = k / seg * TAU, dt = i === rows ? -0.01 : 0.01; ring(t + dt, a); e1.copy(at); ring(t, a + 0.05); e2.copy(at); const dark = ring(t, a);
        const nr = e2.sub(at).cross(e1.sub(at)).multiplyScalar(Math.sign(dt)); if (nr.lengthSq() < 1e-12) nr.set(0, 0, i ? 1 : -1);
        m.vert(V(hx + at.x, hy + at.y, at.z), nr.normalize(), 0, 0, dark);
      }
      for (let i = 0; i < rows; i++) for (let k = 0; k < seg; k++) { const a = first + i * (seg + 1) + k, b = a + seg + 1; m.i.push(a, a + 1, b, a + 1, b + 1, b); }
    }
    const s = new THREE.Mesh(m.geo(), mossy({ tile: T.rock, scale: 0.7, moss: 0.34, bump: 0.03, tint: '#fff0d4', dryTint: '2.3' }));
    s.position.set(-7.4, -1.5, 5.5); s.rotation.set(0.05, 0.85, 0.12); s.castShadow = s.receiveShadow = true; this.scene.add(s);
  }

  // Draw only what's near enough. dense: 0 … 1 of the small plants.
  cull(p, dense, reach) {
    for (const m of this.meshes) {
      const u = m.userData, d = Math.hypot(u.c.x - p.x, u.c.z - p.z) - u.r;
      m.visible = d < u.far * (u.thin ? reach : 1);
      if (u.thin && m.visible) m.count = Math.max(1, Math.round(u.full * dense * (d > u.far * reach * 0.55 ? 0.6 : 1)));
    }
  }
}
const pickStone = () => ['#ffffff', '#e6dccb', '#cfc3b0', '#f4ead8'][(rand() * 4) | 0];
