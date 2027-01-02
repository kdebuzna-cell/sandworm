// Cradle of Dust: the shapes of the jungle, and where everything grows.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import * as T from './textures.js';
import { rand, rr, reseed } from './textures.js';
import { living, mossy, cragRock, coralSkin } from './materials.js';
import { cragGeo } from './crags.js';
import { START, TAU, waters, WATER, dune, soil, noise, rimDist, rimWater, trailDist, sand0At, addShade, shades, seeded, ss, isDesert, deadly } from './land.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------- pieces
// The same shape is also kept with fewer triangles, for drawing it further off: far[0] about a third, far[1] about a tenth (they share its corners).
const every = (n, k) => { const m = Math.max(1, Math.round(n / k)); return Array.from({ length: m + 1 }, (_, i) => Math.round(i * n / m)); };   // 0 … n in steps of about k
class Mesh3 {   // collects triangles
  constructor() { this.far = [[], []]; this.big = []; this.p = []; this.n = []; this.u = []; this.c = []; this.r = []; this.i = []; }
  vert(p, n, u, v, shade, r = 0) { this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.u.push(u, v); this.c.push(shade, shade, shade); this.r.push(r); return this.p.length / 3 - 1; }
  geo() {
    const g = new THREE.BufferGeometry(), f = (a, k) => new THREE.Float32BufferAttribute(a, k);
    g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('uv', f(this.u, 2)); g.setAttribute('color', f(this.c, 3)); g.setAttribute('aR', f(this.r, 1)); g.computeBoundingBox(); g.computeBoundingSphere();
    if (this.big.length) { for (const [l, v] of this.big) { const a = v.map((q) => this.vert(...q)); this.far[l].push(a[0], a[1], a[2], a[1], a[3], a[2]); } const b = this.geo2(f); b.boundingBox = g.boundingBox; b.boundingSphere = g.boundingSphere; b.setIndex(this.i); return this.lods(b); }
    g.setIndex(this.i); return this.lods(g);
  }
  geo2(f) { const g = new THREE.BufferGeometry(); g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('uv', f(this.u, 2)); g.setAttribute('color', f(this.c, 3)); g.setAttribute('aR', f(this.r, 1)); return g; }
  lods(g) {
    if (this.far[0].length && this.far[1].length) g.userData.lod = [g, ...this.far.map((i) => { const q = new THREE.BufferGeometry(); for (const k in g.attributes) q.setAttribute(k, g.attributes[k]); q.setIndex(i); q.boundingBox = g.boundingBox; q.boundingSphere = g.boundingSphere; return q; })];
    return g;
  }
}
// A leaf: a folded strip that leaves `from` heading `yaw`, rising at `up` and bending down by `bend`.
function leaf(m, { from = V(0, 0, 0), yaw = 0, up = 1, bend = 1, len = 1, wid = 0.3, segs = 4, fold = 0.2, base = 0.45, taper = 1, stem = 0, roll = 0 }) {
  const p = from.clone(), out = V(Math.sin(yaw), 0, Math.cos(yaw)), side0 = V(Math.cos(yaw), 0, -Math.sin(yaw));
  let a = up, prev = null; const rows = [];
  if (stem) { const q = p.clone().addScaledVector(out, Math.cos(up) * stem).add(V(0, Math.sin(up) * stem, 0)), s = side0.clone().multiplyScalar(0.012 + stem * 0.008), k = [];
    for (const [pt, sh] of [[p, base * 0.7], [q, base]]) for (const d of [-1, 1]) k.push(m.vert(pt.clone().addScaledVector(s, d), V(0, 1, 0), 0.5, 0.02, sh * 0.8));
    m.i.push(k[0], k[1], k[2], k[1], k[3], k[2]); m.far[0].push(k[0], k[1], k[2], k[1], k[3], k[2]); p.copy(q); a = up * 0.35; }
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, dir = out.clone().multiplyScalar(Math.cos(a)).add(V(0, Math.sin(a), 0)), nor = out.clone().multiplyScalar(-Math.sin(a)).add(V(0, Math.cos(a), 0));
    const side = side0.clone().multiplyScalar(Math.cos(roll)).addScaledVector(nor, Math.sin(roll)), w = wid * (1 - (1 - taper) * t) / 2, sh = base + (1 - base) * Math.min(1, t * 1.6);
    const nn = nor.clone().multiplyScalar(0.7).add(V(0, 0.45, 0)).addScaledVector(out, 0.15);
    const row = [-1, 0, 1].map((d) => m.vert(p.clone().addScaledVector(side, d * w).addScaledVector(nor, Math.abs(d) * fold * w), nn.clone().addScaledVector(side, -d * fold * 0.8).normalize(), 0.5 + d * 0.5, t, sh));
    if (prev) for (const k of [0, 1]) m.i.push(prev[k], prev[k + 1], row[k], prev[k + 1], row[k + 1], row[k]);
    rows.push(row); prev = row; p.addScaledVector(dir, len / segs); a -= bend / segs;
  }
  for (const [l, k, cols] of [[0, 2, wid < 0.05 ? [0, 2] : [0, 1, 2]], [1, 3, [0, 2]]]) every(segs, k).forEach((i, n, all) => { if (n) for (let c = 1; c < cols.length; c++) { const a = rows[all[n - 1]], b = rows[i], q = cols[c - 1], r = cols[c]; m.far[l].push(a[q], a[r], b[q], a[r], b[r], b[q]); } });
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
    for (const [l, n2, k2] of [[0, 2, 1.38], [1, 4, 1.85]]) if (i % n2 === 0) m.big.push([l, [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([u, w]) => [at.clone().addScaledVector(x, u * s * k2).addScaledVector(y, w * s * k2), nrm, (u + 1) / 2, (w + 1) / 2, sh, id])]);   // (fewer, larger cards)
  }
}
// A bent, tapering branch, trunk or bone through points [x, y, z, radius].
function limb(m, pts, seg = 8, lump = 0, vScale = 0.35, shade = 1) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => V(p[0], p[1], p[2]))), n = Math.max(3, (pts.length - 1) * 4), f = curve.computeFrenetFrames(n, false), L = curve.getLength(), ph = rand() * 9, wrap = Math.max(1, Math.round(pts.reduce((s, p) => s + p[3], 0) / pts.length * 4));   // (wrap: how often the bark goes round. The same all the way up, or it twists where it changes)
  let prev = 0; const rings = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, c = curve.getPoint(t), k = t * (pts.length - 1), a = Math.min(pts.length - 2, k | 0), r = pts[a][3] + (pts[a + 1][3] - pts[a][3]) * (k - a), first = m.p.length / 3;
    for (let j = 0; j <= seg; j++) {
      const b = (j / seg) * TAU, q = f.normals[i].clone().multiplyScalar(Math.cos(b)).addScaledVector(f.binormals[i], Math.sin(b));
      m.vert(c.clone().addScaledVector(q, r * (1 + lump * Math.sin(b * 3 + ph + t * 2) + lump * 0.6 * Math.sin(b * 5 - ph))), q, (j / seg) * wrap, t * L * vScale, shade);
    }
    if (i) for (let j = 0; j < seg; j++) m.i.push(prev + j, prev + j + 1, first + j, prev + j + 1, first + j + 1, first + j);
    if (i === 0 || i === n) {   // rounded ends
      const d = f.tangents[i].clone().multiplyScalar(i ? 1 : -1), tip = m.vert(c.clone().addScaledVector(d, r * 0.55), d, 0.5, t * L * vScale, shade);
      for (let j = 0; j < seg; j++) i ? m.i.push(first + j, first + j + 1, tip) : m.i.push(first + j + 1, first + j, tip);
    }
    prev = first; rings.push(first);
  }
  tube(m, rings, seg, 2, 2); tube(m, rings, seg, 4, 3, 1);
}
// A tube once more with only every so many of its rings, and of the corners round them.
function tube(m, rings, seg, along, round, l = 0) {
  const J = every(seg, round); every(rings.length - 1, along).forEach((i, n, all) => { if (n) for (let c = 1; c < J.length; c++) { const a = rings[all[n - 1]], b = rings[i], q = J[c - 1], r = J[c]; m.far[l].push(a + q, a + r, b + q, a + r, b + r, b + q); } });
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
  let prev = null; const seg = 9, rings = [];
  for (let i = 0; i <= n; i++) for (const [o, k, sh] of [[0, 1, 1], [0.07, 0.95, 0.6], [0.12, 1.14, 1.35], [0.2, 0.99, 1.05]]) {   // the ring at each joint
    const t = Math.min(1, (i + o) / n), p = at(t), r = 0.075 * (1 - 0.72 * t * t) * k, first = wood.p.length / 3;
    for (let j = 0; j <= seg; j++) { const a = j / seg * TAU; wood.vert(V(p[0] + Math.cos(a) * r, p[1] - (i ? 0 : 0.2), p[2] + Math.sin(a) * r), V(Math.cos(a), 0, Math.sin(a)), j / seg, t, sh); }
    if (prev !== null) for (let j = 0; j < seg; j++) wood.i.push(prev + j, first + j, prev + j + 1, prev + j + 1, first + j, first + j + 1);
    prev = first; rings.push(first);
  }
  for (const [l, k, r] of [[0, 4, 2], [1, 20, 3]]) { const a = wood.far[l].length; tube(wood, rings, seg, k, r, l); for (let i = a; i < wood.far[l].length; i += 3) [wood.far[l][i + 1], wood.far[l][i + 2]] = [wood.far[l][i + 2], wood.far[l][i + 1]]; }   // (wound the other way)
  for (let i = 0; i < 26; i++) { const t = 0.3 + 0.7 * Math.sqrt(i / 26), p = at(t), a = rand() * TAU, l = rr(0.3, 0.9) * (1.3 - t * 0.6); puff(lf, V(p[0] + Math.cos(a) * l, p[1], p[2] + Math.sin(a) * l), 0.42, 5, 0.85, 0.7, 0.55); }
  return [wood.geo(), lf.geo()];
}
const vine = () => make((m) => { let y = 0; const L = rr(4, 7.5); for (let i = 0; y < L; i++) { const k = 0.34 * (1 - 0.6 * y / L), a = rand() * TAU, c = V(Math.sin(i * 0.8) * 0.1, -y, Math.cos(i * 0.6) * 0.1), x = V(Math.cos(a), 0, Math.sin(a)), id = rand(), v = []; for (const [u, w] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) v.push(m.vert(c.clone().addScaledVector(x, u * k).add(V(0, w * k, 0)), V(x.z, 0.4, -x.x).normalize(), (u + 1) / 2, (w + 1) / 2, 0.55 + 0.45 * rand(), id)); m.i.push(v[0], v[1], v[2], v[1], v[3], v[2]); y += k * 0.8; } });

// ---------------------------------------------------------------- coral (about 1 m, scaled when planted)
const stag = () => make((m) => {   // antlers
  const grow = (p, d, l, r, k) => { const q = p.clone().addScaledVector(d, l); limb(m, [[p.x, p.y, p.z, r], [q.x, q.y, q.z, r * 0.62]], 6, 0.06, 1, 1 - 0.2 * k); if (k) for (let i = 0; i < 2 + (k > 1 && rand() < 0.4); i++) grow(q, d.clone().add(V(rr(-0.75, 0.75), rr(0, 0.5), rr(-0.75, 0.75))).normalize(), l * rr(0.68, 0.88), r * 0.66, k - 1); };
  for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + rr(-0.4, 0.4); grow(V(Math.cos(a) * 0.08, -0.25, Math.sin(a) * 0.08), V(Math.cos(a) * 0.55, 1, Math.sin(a) * 0.55).normalize(), 0.55, 0.085, 2); }
});
const seaFan = () => make((m) => { const grow = (x, y, a, l, r, k) => { const u = x + Math.sin(a) * l, v = y + Math.cos(a) * l, b = (w) => 0.18 * w * w; limb(m, [[x, y, b(x), r], [u, v, b(u), r * 0.7]], 5, 0, 1, 1 - 0.13 * k); if (k) for (const s of [-1, 1]) grow(u, v, a + s * rr(0.22, 0.5), l * rr(0.74, 0.92), r * 0.7, k - 1); }; grow(0, -0.25, 0, 0.45, 0.06, 4); });
const tubes = () => make((m) => { for (let i = 0; i < 7; i++) { const a = i * 2.4, q = i ? 0.24 : 0, h = rr(0.5, 1.15), x = Math.cos(a) * q, z = Math.sin(a) * q; limb(m, [[x * 0.6, -0.25, z * 0.6, 0.07], [x, h * 0.5, z, 0.1], [x * 1.5, h, z * 1.5, 0.14]], 8, 0.05, 1, rr(0.8, 1)); } });
const table = () => make((m) => {   // a wide, flat top on a short foot
  limb(m, [[0, -0.25, 0, 0.2], [0, 0.3, 0, 0.13], [0, 0.56, 0, 0.3]], 8, 0.08, 1, 0.55); const n = 20, ph = rand() * 9, edge = (a) => 1 + 0.13 * Math.sin(a * 3 + ph) + 0.08 * Math.sin(a * 7 - ph) + 0.04 * Math.sin(a * 13);
  for (const up of [1, -1]) { let prev = null; for (const k of [0, 0.45, 0.8, 1]) { const row = []; for (let j = 0; j <= n; j++) { const a = j / n * TAU, r = k * edge(a); row.push(m.vert(V(Math.cos(a) * r, 0.6 + 0.1 * k * k + 0.03 * Math.sin(a * 5 + k * 6 + ph) + (up > 0 ? 0.05 * (1 - k * k) : -0.12 * (1 - k)), Math.sin(a) * r), V(-0.15 * k * Math.cos(a), up, -0.15 * k * Math.sin(a)).normalize(), 0, 0, up > 0 ? 0.75 + 0.25 * k : 0.4)); }
    if (prev) for (let j = 0; j < n; j++) { const t = up > 0 ? [prev[j], prev[j + 1], row[j], prev[j + 1], row[j + 1], row[j]] : [prev[j], row[j], prev[j + 1], prev[j + 1], row[j], row[j + 1]]; m.i.push(...t); m.far[0].push(...t); m.far[1].push(...t); } prev = row; } }
});
const brain = () => make((m) => { const n = 18, k = 9, ph = rand() * 9; for (let i = 0; i <= k; i++) for (let j = 0; j <= n; j++) { const b = -0.35 + (Math.PI / 2 + 0.35) * i / k, a = j / n * TAU, c = Math.cos(b), d = V(Math.cos(a) * c, Math.sin(b), Math.sin(a) * c), r = 1 + (0.09 * Math.sin(a * 2 + ph) + 0.06 * Math.sin(a * 5 - ph)) * c; m.vert(V(d.x * r, d.y * 0.72, d.z * r), V(d.x, d.y * 1.4, d.z).normalize(), 0, 0, 0.6 + 0.4 * Math.max(0, d.y)); } for (let i = 0; i < k; i++) for (let j = 0; j < n; j++) { const a = i * (n + 1) + j, b = a + n + 1; m.i.push(a, b, a + 1, a + 1, b, b + 1); } });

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
// The jungle grows in squares round you: big ones (64 m) hold trees, bamboo,
// rocks and finds; small ones (32 m) hold the undergrowth. Each square always
// grows back the same.
const BIG = 64, SMALL = 32, dummy = new THREE.Object3D(), tint = new THREE.Color();
const cGreens = ['#3f7d22', '#568f26', '#2f6b26', '#6f9a2a', '#3c7a3a'], pickStone = () => ['#ffffff', '#e6dccb', '#cfc3b0', '#f4ead8'][(rand() * 4) | 0];
const pick = (a) => a[(rand() * a.length) | 0], some = (n, f) => Array.from({ length: n }, f);
const patchy = (x, z, s, o, lo = 0.35, hi = 0.65) => ss(lo, hi, noise(x + o * 37, z - o * 53, s) * 0.5 + 0.5);
// What lies at each water: a skeleton under it, or a ruin beside it.
export const finds = waters.map((w, i) => {
  const R = seeded(700 + i * 31), a = i ? R() * TAU : -0.68, kind = !i ? 'both' : R() < 0.45 ? 'bones' : R() < 0.65 ? 'ruin' : '';
  const d = i ? w.R(a) + 9 : 27, b = i ? R() * TAU : 2.5, rb = i ? w.R(b) - 5 : 9.2;
  return { w, ruin: (kind === 'ruin' || kind === 'both') && { x: i ? w.x + Math.cos(a) * d : 21, z: i ? w.z + Math.sin(a) * d : -17, turn: i ? R() * TAU : 0 },
    bones: (kind === 'bones' || kind === 'both') && { x: i ? w.x + Math.cos(b) * rb : -7.4, z: i ? w.z + Math.sin(b) * rb : 5.5, yaw: i ? -b + Math.PI / 2 + (R() - 0.5) : 0.85, s: i ? 0.8 + R() * 0.9 : 1 } };
});
for (const f of finds) if (f.ruin && rimDist(f.ruin.x, f.ruin.z) < 2.5) f.ruin = false;   // (a river runs there)
const ruins = finds.map((f) => f.ruin).filter(Boolean);

const tag = (o) => o.x.toFixed(1) + ',' + o.z.toFixed(1), fm = new THREE.Matrix4(), fr = new THREE.Matrix4(), axis = new THREE.Vector3();
const DARK = new THREE.Color('#1d1612');
// Always the same number, 0 … 1, for a place.
const lot = (x, z) => { const h = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return h - Math.floor(h); };
// Is there nothing but sand for r metres around?
const allSand = (x, z, r) => {
  if (!isDesert(x, z)) return false; const n0 = r > 70 ? 20 : 12;
  for (const [k, n] of r > 70 ? [[1, n0], [0.7, 14], [0.4, 8], [0.15, 4]] : [[1, n0], [0.5, 6]]) for (let i = 0; i < n; i++) { const a = i / n * TAU + k, u = x + Math.cos(a) * r * k, v = z + Math.sin(a) * r * k; if (!isDesert(u, v) || deadly(u, v)) return false; }
  return true;
};
// Has the desert taken what stands here? How far in: 40 to 60 m, each its own, so the last ones standing don't make a neat line.
const swallowed = (x, z) => allSand(x, z, 40 + 20 * lot(x, z));
// The great lake: rocks and coral lie on its bed. How long has the bed at height y been bare (seconds; below 0: still under water)?
const lake = waters.find((w) => w.r > 300);
const bareFor = (y) => (lake.done ? lake.t - lake.slow * (3 + 45 * (0.5 - Math.sin(Math.asin(1 - 2 * THREE.MathUtils.clamp((WATER - y) / lake.drop, 0, 1)) / 3))) : -1);
// What stood on the bed isn't swallowed at once: the coral bleaches first. Each waits its own time, 90 to 150 s.
const early = (b) => b.bed != null && bareFor(b.bed) < 90 + 60 * lot(b.z, b.x);
const spotId = (x, z) => (Math.floor(x / 2) + 8192) * 16384 + Math.floor(z / 2) + 8192;   // the 2 m square a buried plant stood in
export class Jungle {
  constructor(scene) {
    this.scene = scene; this.sunk = new Set(); this.big = new Map(); this.small = new Map(); this.queue = []; this.meshes = new Set(); this.blockCells = new Map(); this.felled = new Set(); this.falling = []; this.pause = 0; this.buried = new Set(); this.sinking = []; this.rising = [];
    reseed(77); this.shapes();
  }
  shapes() {
    const live = (o) => living(o), S = this.S = {};
    const crown = live({ tree: true, map: T.canopy, sway: 0.004, shed: true, rough: 0.55 }), red = live({ tree: true, glow: 'crown', map: T.maple, sway: 0.004, shed: true, rough: 0.6 }), grass = live({ glow: 'tips', sway: 0.07, wilt: 0.5, rough: 0.55 }), fernM = live({ glow: 'fern', map: T.fern, sway: 0.03, wilt: 0.75 });
    S.bark = mossy({ tree: true, tile: T.bark, uv: true, moss: 0.36, bump: 0.045, tint: '#efe2cd' });
    S.trees = {
      tall: { v: some(3, () => tree({ h: rr(21, 27), r: rr(0.55, 0.8), lean: 2, crown: 5.6, puffs: 9, size: 2.1, bare: 0.5, roots: 7 })), mat: crown, cols: ['#3f7a24', '#4d8a2a', '#5f9630', '#356f2a'], wide: 1.25 },
      gold: { v: some(2, () => tree({ h: rr(16, 20), r: rr(0.38, 0.5), lean: 1.6, crown: 4.4, puffs: 9, size: 1.7, bare: 0.36, roots: 5 })), mat: crown, cols: ['#d99a18', '#e0ad24', '#c97f14', '#a9a02a'], wide: 0.8 },
      red: { v: some(2, () => tree({ h: rr(8, 10.5), r: rr(0.2, 0.27), lean: 1.5, crown: 3.1, puffs: 8, size: 1.15, bare: 0.28, roots: 4 })), mat: red, cols: ['#b3203a', '#c4322e', '#a51c48', '#d1552a'], wide: 0.42 },
      small: { v: some(2, () => tree({ h: rr(7, 10), r: rr(0.16, 0.24), lean: 1.8, crown: 2.7, puffs: 8, size: 1.25, bare: 0.3, roots: 4 })), mat: crown, cols: cGreens, wide: 0.36 },
    };
    S.vines = { g: some(3, vine), m: live({ tree: true, glow: 'drip', map: T.ivy, sway: 0.02, shed: true }) };
    S.cane = some(3, bambooCane); S.caneM = live({ tree: true, sway: 0.012, rough: 0.35 }); S.caneL = live({ tree: true, map: T.bamboo, sway: 0.012, shed: true });
    S.rocks = { g: [1, 2, 3, 4].map((s) => rockGeo(s * 3.7, rr(0.62, 0.95))), m: mossy({ scale: 0.36, moss: 0.5, bump: 0.11 }) };
    S.crags = { g: [1, 2, 3, 4, 5].map(cragGeo), m: cragRock() };
    S.pebbles = { g: [rockGeo(21, 0.6, 1), rockGeo(23, 0.55, 1)], m: mossy({ scale: 1.6, moss: 0.24, bump: 0.02 }) };
    S.wall = { g: [blockGeo(31), blockGeo(33), blockGeo(35)], m: mossy({ scale: 0.9, moss: 0.4, bump: 0.05 }) }; S.fernTop = { g: [fern()], m: fernM }; S.ivy = { g: [vine()], m: live({ glow: 'drip', map: T.ivy, sway: 0.01, shed: true }) };
    S.bones = { g: skeleton(), m: mossy({ tile: T.rock, scale: 0.7, moss: 0.34, bump: 0.03, tint: '#fff0d4', dryTint: '2.3' }) };
    const broadM = (o) => live({ map: T.broad, ...o });
    // Undergrowth: [tries per m², shapes, material, how welcome at p, one plant, options]. p: x, z, rd (to water), td (to the trail), o(trail, rim) openness.
    this.uBare = { value: new THREE.Vector3(0, 1, 1) };
    this.under = [
      [0.128, [bush(), bush()], live({ map: T.canopy, sway: 0.02, shed: true }), (p) => p.o(2.4, 5) * patchy(p.x, p.z, 0.05, 3, 0.4, 0.7), () => ({ s: rr(0.8, 1.9) }), { far: 125, gap: 2.4, shade: 1 }],
      [0.074, [cycad(), cycad()], live({ glow: 'fern', map: T.palm, sway: 0.02, wilt: 0.55 }), (p) => p.o(2.2, 3.4) * 0.75, () => ({ s: rr(0.75, 1.7), c: pick(['#3f7a26', '#5b8f2c', '#8a9a30']) }), { far: 115, gap: 3.8, shade: 1.1 }],
      [0.172, [giantLeaf(), giantLeaf()], broadM({ glow: 'veins', sway: 0.03, wilt: 0.7, rough: 0.52 }), (p) => p.o(1.7, 1.8) * Math.max(patchy(p.x, p.z, 0.07, 4, 0.45, 0.65), 0.5 * ss(9, 2, p.rd)), () => ({ s: rr(0.8, 1.5), c: pick(['#3f8a2c', '#2f7a34', '#5fa032']) }), { far: 90, gap: 1.7, shade: 0.9 }],
      [1.13, some(3, fern), fernM, (p) => p.o(1.3, 0.6) * (0.2 + 0.8 * patchy(p.x, p.z, 0.06, 7, 0.3, 0.55)), () => ({ s: rr(0.45, 1.25) }), { far: 75, gap: 0.8, shade: 0.7 }],
      [1.38, some(3, broad), broadM({ glow: 'veins', sway: 0.03, wilt: 0.8, rough: 0.55 }), (p) => p.o(1.0, 0.4) * (0.18 + 0.82 * patchy(p.x, p.z, 0.075, 8, 0.33, 0.58)), () => ({ s: rr(0.4, 0.95), c: pick(['#3f8a2c', '#4f9636', '#2f7a34', '#6fa436']) }), { far: 65, gap: 0.62, shade: 0.5 }],
      [2.7, some(2, creeper), broadM({ glow: 'dots', sway: 0.02, wilt: 0.85, rough: 0.58 }), (p) => p.o(0.7, 0.2) * (0.3 + 0.7 * patchy(p.x, p.z, 0.05, 9, 0.3, 0.6)), () => ({ s: rr(0.5, 1.05), c: pick(['#3f7d3a', '#4f8f3c', '#3a7440', '#67983a']) }), { far: 50, cast: false, shade: 0.4 }],
      [2.2, [blades(16, 0.5, 0.022, 0.12), blades(18, 0.62, 0.02, 0.16)], grass, (p) => (p.sand > 0.55 || p.rd < 0 ? 0 : ss(0.5, 1.1, p.td) * Math.max(0.75 * ss(3.2, 1.2, p.td), 0.65 * patchy(p.x, p.z, 0.09, 10, 0.5, 0.7), 0.7 * ss(3.5, 0.6, p.rd))), () => ({ s: rr(0.5, 1.15), c: pick(['#6f9a2c', '#8aa838', '#557f28', '#a3a83e']) }), { far: 50, cast: false }],
      [1.03, [blades(12, 1.7, 0.034, 0.14), blades(10, 1.4, 0.04, 0.12)], grass, (p) => (p.rd > -1.9 && p.rd < 0.7 ? patchy(p.x, p.z, 0.1, 11, 0.5, 0.62) : 0), () => ({ s: rr(0.7, 1.2), c: pick(['#6d9440', '#839c42', '#557f36']) }), { far: 90 }],
      [0.49, [flower(), flower()], live({ glow: 'petals', sway: 0.05, wilt: 0.8, rough: 0.7 }), (p) => p.o(0.8, 0.3) * patchy(p.x, p.z, 0.11, 12, 0.6, 0.72), (p) => ({ s: rr(0.7, 1.3), c: patchy(p.x, p.z, 0.04, 13) > 0.5 ? pick(['#ffffff', '#f3e7b0', '#ffd6ea']) : pick(['#e0508a', '#f08a2c', '#c04ad0', '#ffd23a']), k: 1 }), { far: 40, cast: false }],
      [0.7, S.pebbles.g, S.pebbles.m, (p) => (p.sand > 0.5 ? 0 : Math.max(p.td > 0.6 && p.td < 2 ? 0.75 * patchy(p.x, p.z, 0.2, 5) : 0.02, p.rd > -2 && p.rd < 0.8 ? 0.9 * patchy(p.x, p.z, 0.15, 6) : 0)), () => ({ s: 0.035 + 0.15 * Math.pow(rand(), 3), c: pick(['#ffffff', '#d9cdbd', '#b7ada0']), k: 1 }), { far: 40 }],
    ];
    // Coral: [shapes, material, how wide its foot is, smallest, largest, colours]. (Last, so that every other shape stays as it was.)
    const fine = coralSkin(this.uBare, 0), lined = coralSkin(this.uBare, 1);
    S.coral = [
      [[stag(), stag()], fine, 0.3, 1.2, 3, ['#ff7a3c', '#ff5a6e', '#e8b23a', '#7a6cff']],
      [[table(), table()], fine, 0.24, 1.1, 2.6, ['#d98a4a', '#5fb3a0', '#c06ad0', '#e0c060']],
      [[brain(), brain()], lined, 0.92, 0.5, 1.9, ['#e8a23c', '#8fbf4a', '#e56a86', '#4fb0a8']],
      [[seaFan(), seaFan()], fine, 0.2, 1.1, 2.4, ['#c03ad0', '#ff4a5a', '#ffb02e']],
      [[tubes()], fine, 0.36, 1, 2.2, ['#ffd23a', '#ff6ab0', '#8a5cf0', '#3fb8d8']],
    ];
  }
  spot(x, z) {
    const rd = rimDist(x, z), td = trailDist(x, z), sand = Math.hypot(x - START.x, z - START.z) < 20 ? sand0At(x, z) : 0; let wall = false;
    for (const r of ruins) if (Math.abs(r.x - x) < 3 && Math.hypot(x - r.x, z - r.z) < 3) wall = true;
    return { x, z, rd, td, sand, o: (trail, rim) => (rd < rim || sand > 0.25 || wall ? 0 : ss(trail * 0.7, trail * 1.5, td)) };
  }
  // Plants of one kind in one square.
  plant(cell, geos, mat, spots, { far = 90, cast = true, thin = true, bed = false } = {}) {
    for (let v = 0; v < geos.length; v++) {
      const l = spots.filter((s, i) => (s.v ?? i) % geos.length === v); if (!l.length) continue;
      const im = new THREE.InstancedMesh(geos[v], mat.m || mat, l.length);
      l.forEach((s, i) => { dummy.position.set(s.x, s.y ?? soil(s.x, s.z) - 0.02, s.z); dummy.rotation.set(s.rx || 0, s.yaw ?? rand() * TAU, s.rz || 0); dummy.scale.set(s.s, s.s * (s.h || 1), s.s); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); if (s.b) { const p = { im, i, m: dummy.matrix.clone() }; s.b.parts.push(p); (im.userData.own || (im.userData.own = []))[i] = p; } im.setColorAt(i, tint.set(s.c || '#ffffff').multiplyScalar(s.k || 1)); });
      if (mat.depth) im.customDepthMaterial = mat.depth;
      im.castShadow = cast; im.receiveShadow = true; im.computeBoundingSphere(); if (!geos[v].boundingBox) geos[v].computeBoundingBox(); im.visible = false;
      im.userData = { lod: geos[v].userData.lod, x: (cell.ci + 0.5) * cell.size, z: (cell.cj + 0.5) * cell.size, h: cell.size / 2, near: thin ? 7 : 12, own: im.userData.own, far, full: l.length, thin, top: bed ? Math.max(...l.map((s) => s.y + geos[v].boundingBox.max.y * s.s)) : null, c: im.boundingSphere.center.clone(), r: im.boundingSphere.radius };
      this.scene.add(im); cell.meshes.push(im); this.meshes.add(im);
    }
  }
  scatter(x0, z0, size, n, want, one, gap = 0) {
    const out = [];
    for (let i = 0; i < n; i++) {
      const x = x0 + rand() * size, z = z0 + rand() * size, p = this.spot(x, z); if (rand() > want(p)) continue;
      if (gap && out.some((q) => Math.abs(q.x - x) < gap && Math.hypot(q.x - x, q.z - z) < gap)) continue;
      out.push({ x, z, ...one(p) });
    }
    return out;
  }
  // The random stream is shared, so every step of a square's growth restarts its own.
  *growBig(cell, ci, cj) {
    const S = this.S, x0 = ci * BIG, z0 = cj * BIG, shade = [], blocks = cell.blocks, key = ci * 7919 + cj * 104729, all = { far: 260, thin: false }; let step = 0;
    const next = () => reseed(1 + (Math.abs(key * 31 + 977 * step++) % 2147483000));
    next();
    const trees = [];
    for (let i = 0; i < 230; i++) {
      const x = x0 + rr(2, BIG - 2), z = z0 + rr(2, BIG - 2), p = this.spot(x, z), q = rand();
      if (rand() > p.o(2.6, 6.5) * (Math.hypot(x - START.x, z - START.z) < START.r + 2 ? 0 : 1) * (0.35 + 0.65 * ss(4, 34, p.rd)) * 0.75 || trees.some((t) => Math.hypot(t.x - x, t.z - z) < 5.4)) continue;
      const g = patchy(x, z, 0.018, 1, 0.45, 0.7), kind = q < 0.36 ? 'tall' : q < 0.36 + 0.34 * g ? 'gold' : q < 0.68 && patchy(x, z, 0.03, 2, 0.5, 0.7) > 0.3 ? 'red' : 'small', K = S.trees[kind];
      const t = { x, z, y: soil(x, z) - 0.02, kind, v: (rand() * K.v.length) | 0, s: rr(0.82, 1.2), yaw: rand() * TAU, leaf: pick(K.cols), k: rr(0.85, 1.15) };
      trees.push(t); t.b = { x, z, r: K.wide * t.s, kind: 'tree', tall: 14 * t.s, parts: [] }; t.gone = this.felled.has(tag(t)); shade.push([x, z, 5, 0.35]);
    }
    for (let i = 0; i < trees.length; i++) { const t = trees[i]; if (i % 12 === 11) yield; if (!t.gone && !(t.gone = swallowed(t.x, t.z))) blocks.push(t.b); }
    yield;
    for (const [k, K] of Object.entries(S.trees)) { const l = trees.filter((t) => t.kind === k && !t.gone); this.plant(cell, K.v.map((v) => v[0]), S.bark, l.map((t) => ({ ...t, k: 1 })), all); yield; this.plant(cell, K.v.map((v) => v[1]), K.mat, l.map((t) => ({ ...t, c: t.leaf })), all); yield; }
    next(); this.plant(cell, S.vines.g, S.vines.m, trees.filter((t) => t.kind === 'tall').flatMap((t) => some(5, () => { const a = rand() * TAU, r = rr(1.2, 4.6); return { x: t.x + Math.cos(a) * r, z: t.z + Math.sin(a) * r, y: t.y + rr(10, 14.5) * t.s, s: rr(1, 1.5), c: pick(cGreens), k: 0.9, gone: t.gone }; })).filter((v) => !v.gone), { far: 130 });
    yield; next();
    const canes = [], groves = ci === -1 && cj === 0 ? [[-19, 9], [-24, 25]] : ci === 0 && cj === 0 ? [[24, 20]] : some(rand() < 0.55 ? 1 : rand() < 0.4 ? 2 : 0, () => [x0 + rr(8, BIG - 8), z0 + rr(8, BIG - 8)]);
    for (const [gx, gz] of groves) for (let i = 0; i < 46; i++) { const a = rand() * TAU, r = Math.sqrt(rand()) * 6.5, x = gx + Math.cos(a) * r, z = gz + Math.sin(a) * r; if (this.spot(x, z).o(1.4, 1.5) < 0.5 || canes.some((c) => Math.hypot(c.x - x, c.z - z) < 0.42)) continue; const c = { x, z, s: rr(0.75, 1.35), yaw: rand() * TAU, v: canes.length % 3 }; c.b = { x, z, r: 0.12 * c.s, kind: 'cane', tall: 8, parts: [] }; canes.push(c); }
    for (let i = canes.length; i--;) if (this.felled.has(tag(canes[i])) || swallowed(canes[i].x, canes[i].z)) canes.splice(i, 1);
    this.plant(cell, S.cane.map((c) => c[0]), S.caneM, canes.map((c) => ({ ...c, c: pick(['#6f9a3c', '#86a544', '#5d8a3a']) })), { far: 170, thin: false }); this.plant(cell, S.cane.map((c) => c[1]), S.caneL, canes.map((c) => ({ ...c, c: '#7ea93a' })), { far: 170, thin: false });
    for (const c of canes) { blocks.push(c.b); shade.push([c.x, c.z, 1.6, 0.16]); }
    yield; next();
    // Mossy rocks: some big ones by the water, the rest in the green.
    const rocks = this.scatter(x0, z0, BIG, 26, (p) => p.o(2, 1.5) * (p.rd < 7 ? 0.75 : 0.4), (p) => ({ s: Math.pow(rand(), p.rd < 7 ? 1.1 : 2.4) * (p.rd < 7 ? 3 : 2.3) + 0.35 }), 3.5);
    if (ci >= -1 && ci <= 0 && cj >= -1 && cj <= 0) for (const [x, z, s] of [[-15.5, -13, 3.6], [-19.5, -9, 2.4], [-12, -18, 2.1], [17, 9, 1.5], [-9, 18.5, 1.7], [-3, 24, 1.1], [15, 33, 1.8], [-8, 40, 2.6], [20, 44, 2.2], [27, -13, 1.6]]) if (Math.floor(x / BIG) === ci && Math.floor(z / BIG) === cj) rocks.push({ x, z, s });
    for (const q of rocks) q.b = { x: q.x, z: q.z, r: q.s * 0.88, kind: 'rock', tall: q.s * 1.7, parts: [] };
    const seat = this.seat(ci, cj, rocks); if (seat) seat.b.crag = this.carve(seat);   // this rock will become a crag
    for (let i = rocks.length; i--;) { const q = rocks[i], f = this.felled.has(tag(q)); if (!f && !swallowed(q.x, q.z)) continue; if (!f && q.b.crag) this.crag(cell, q.b, 1); rocks.splice(i, 1); }
    this.plant(cell, S.rocks.g, S.rocks.m, rocks.map((q) => ({ ...q, y: soil(q.x, q.z) + q.s * 0.16, rx: rr(-0.2, 0.2), rz: rr(-0.2, 0.2) })), { far: 200, thin: false });
    for (const q of rocks) { blocks.push(q.b); shade.push([q.x, q.z, q.s * 1.5, 0.5]); }
    cell.rocks = rocks;
    for (const f of finds) {
      const r = f.ruin, b = f.bones;
      if (r && Math.floor(r.x / BIG) === ci && Math.floor(r.z / BIG) === cj) { next(); this.ruin(cell, r, shade); }
      if (b && Math.floor(b.x / BIG) === ci && Math.floor(b.z / BIG) === cj) { const m = new THREE.Mesh(settle(S.bones.g, b), S.bones.m); m.position.set(b.x, 0, b.z); m.rotation.y = b.yaw; m.scale.setScalar(b.s); this.sunk.add(m); m.userData.w = f.w; m.castShadow = m.receiveShadow = true; Object.assign(m.userData, { keep: true, far: 230, full: 1, c: m.position.clone(), r: 16 * b.s, up: Math.max(0, WATER + 0.15 - bedAt(b, 0, -4.5) - 1.75 * b.s) }); this.scene.add(m); cell.meshes.push(m); this.meshes.add(m); }
    }
    if (Math.hypot(x0 + BIG / 2 - lake.x, z0 + BIG / 2 - lake.z) < lake.max + BIG) { yield; next(); yield* this.lakeBed(cell, x0, z0, seat); }
    addShade('b' + cell.k, shade); this.block(cell); cell.done = true;
  }
  // Rocks and coral on the great lake's bed, all of it under water until that's gone.
  *lakeBed(cell, x0, z0, seat) {
    const S = this.S, rocks = [], corals = S.coral.map(() => []), all = [], free = (x, z, r) => !all.some((q) => Math.hypot(q.x - x, q.z - z) < q.r + r) && !finds.some((f) => f.bones && Math.hypot(f.bones.x - x, f.bones.z - z) < 14 * f.bones.s);
    const bed = (x, z) => { const rd = rimDist(x, z); return rimWater === lake && rd < -7 ? soil(x, z) : null; };
    for (let i = 0; i < 16; i++) {
      const x = x0 + rand() * BIG, z = z0 + rand() * BIG, y = bed(x, z), s = 0.5 + 3.6 * Math.pow(rand(), 2.2), rx = rr(-0.2, 0.2), rz = rr(-0.2, 0.2); if (y == null || y + s * 1.2 > WATER - 0.4 || !free(x, z, s + 1)) continue;
      const q = { x, z, s, rx, rz, y: y + s * 0.16, r: s }; q.b = { x, z, r: s * 0.88, kind: 'rock', tall: s * 1.7, parts: [], bed: y }; rocks.push(q); all.push(q);
    }
    if (!seat) { const q = this.seat(cell.ci, cell.cj, rocks); if (q) q.b.crag = this.carve(q); }
    yield;
    for (let i = 0; i < 150; i++) {
      if (i % 50 === 49) yield; const x = x0 + rand() * BIG, z = z0 + rand() * BIG, luck = rand(), k = Math.floor(rand() * 4.999), [geos, , wide, lo, hi, cols] = S.coral[k], s = lo + (hi - lo) * rand() ** 1.6, v = (rand() * geos.length) | 0, c = pick(cols), yaw = rand() * TAU, light = rr(0.85, 1.15);
      if (luck > 0.08 + 0.75 * patchy(x, z, 0.03, 21, 0.45, 0.7)) continue; const y = bed(x, z); if (y == null || y + s * 1.7 > WATER - 0.4 || !free(x, z, s * 0.7)) continue;   // (in gardens, with bare floor between)
      const q = { x, z, s, v, c, yaw, k: light, y: y - 0.02, r: s * 0.7 }; q.b = { x, z, r: wide * s, kind: k === 2 ? 'rock' : 'coral', tall: s * 1.3, parts: [], bed: y }; corals[k].push(q); all.push(q);
    }
    const left = (q) => { const f = this.felled.has(tag(q)); if (!f && (early(q.b) || !swallowed(q.x, q.z))) { cell.blocks.push(q.b); return true; } if (!f && q.b.crag) this.crag(cell, q.b, 1); return false; };
    this.plant(cell, S.rocks.g, S.rocks.m, rocks.filter(left), { far: 200, thin: false, bed: true }); yield;
    for (let k = 0; k < corals.length; k++) { this.plant(cell, S.coral[k][0], S.coral[k][1], corals[k].filter(left), { far: 190, thin: false, bed: true }); yield; }
  }
  // How a rock will look as a crag.
  carve(q) { return { R: 5 + 7 * lot(q.z, q.x) ** 1.4, h: 0.85 + 0.55 * lot(q.x + 9, q.z), v: Math.floor(lot(q.x, q.z + 5) * 5), yaw: lot(q.x + 3, q.z + 3) * TAU }; }
  *growSmall(cell, ci, cj) {
    const x0 = ci * SMALL, z0 = cj * SMALL, bk = Math.floor(ci / 2) + ',' + Math.floor(cj / 2), key = ci * 6151 + cj * 98317, shade = [], pts = [];
    const sand = yield* this.deep(ci, cj); if (sand === true) { cell.done = cell.bare = true; return; }   // (nothing left here but sand)
    while (!this.big.get(bk)?.done) { if (!this.big.has(bk)) return; yield 'wait'; }
    const rocks = this.big.get(bk).rocks.filter((q) => q.x > x0 - 4 && q.x < x0 + SMALL + 4 && q.z > z0 - 4 && q.z < z0 + SMALL + 4);
    for (let u = 0; u < this.under.length; u++) {
      const [n, geos, mat, want, one, o] = this.under[u], out = []; let r = 1 + (Math.abs(key * 37 + u * 7877) % 2147483000);
      const grid = o.gap ? new Map() : null, tries = Math.round(n * SMALL * SMALL);
      for (let i = 0; i < tries; i++) {
        if (i % 60 === 0) { if (i) { yield; } reseed(r); r = (r * 48271) % 2147483647; }
        const x = x0 + rand() * SMALL, z = z0 + rand() * SMALL, luck = rand(), p = this.spot(x, z); if (luck > want(p) || rocks.some((q) => Math.hypot(q.x - x, q.z - z) < q.s * 0.8)) continue;
        if (grid) { const a = Math.floor(x / o.gap), b = Math.floor(z / o.gap); let ok = true; for (let i2 = -1; i2 <= 1 && ok; i2++) for (let j2 = -1; j2 <= 1; j2++) { const q = grid.get((a + i2) * 65536 + b + j2); if (q && Math.hypot(q.x - x, q.z - z) < o.gap) { ok = false; break; } } if (!ok) continue; grid.set(a * 65536 + b, { x, z }); }
        out.push({ x, z, y: soil(x, z) - 0.02, yaw: rand() * TAU, c: pick(cGreens), k: rr(0.8, 1.2), ...one(p) });
      }
      this.plant(cell, geos, mat, this.buried.size || sand ? out.map((s, v) => ({ ...s, v })).filter((s) => !this.buried.has(spotId(s.x, s.z)) && !(sand && sand(s.x, s.z))) : out, o); if (o.shade) for (const s of out) shade.push([s.x, s.z, o.shade * s.s, 0.22]);
      yield;
    }
    addShade('s' + cell.k, shade); cell.done = true;
  }
  // The rock in a square that the wind will carve into a crag, if there is one: a big one with room round it.
  seat(ci, cj, rocks) {
    if (lot(ci * 3.7, cj * 5.3) > 0.45) return null; let best = null;
    for (const q of rocks) if (q.s > 0.7 && (!best || q.s > best.s) && (q.b.bed != null || rimDist(q.x, q.z) > 16) && Math.hypot(q.x - START.x, q.z - START.z) > 34 && !finds.some((f) => [f.ruin, f.bones].some((o) => o && Math.hypot(o.x - q.x, o.z - q.z) < 30))) best = q;
    return best;
  }
  // The crag that grows where rock b lies; k: how big already (1: full size). Solid, like the deep desert's mountains.
  crag(cell, b, k) {
    const c = b.crag, m = new THREE.Mesh(this.S.crags.g[c.v], this.S.crags.m); let low = 1e9; for (let i = 0; i < 8; i++) { const a = i / 8 * TAU, u = b.x + Math.cos(a) * c.R * 0.75, w = b.z + Math.sin(a) * c.R * 0.75; low = Math.min(low, soil(u, w) + dune(u, w)); }   // (its foot stays in the sand on a slope too)
    m.position.set(b.x, low - 0.1, b.z); m.rotation.y = c.yaw; m.castShadow = m.receiveShadow = true;
    m.userData = { keep: true, far: 300, full: 1, c: m.position.clone(), r: c.R * 1.3 }; const o = { m, c, b: { x: b.x, z: b.z, r: c.R * 0.66, kind: 'crag', tall: c.R * c.h } };
    this.scene.add(m); cell.meshes.push(m); this.meshes.add(m); cell.blocks.push(o.b); if (cell.done) this.enter(cell, o.b); this.scale(o, k); return o;
  }
  scale(o, k) { o.m.scale.set(o.c.R * k, o.c.R * o.c.h * k, o.c.R * k); o.b.r = o.c.R * 0.66 * k; }
  // Rocks turning into crags: the rock darkens, then it grows. wind(x, z, r): sand blowing off it.
  raise(dt, wind) {
    if (!this.rising.length) return;
    this.rising = this.rising.filter((r) => {
      if (r.cell.gone) return false; r.t += dt; const { b } = r;
      if (r.t < 12) { for (const p of b.parts) { p.im.getColorAt(p.i, tint); r.c0 ||= tint.clone(); p.im.setColorAt(p.i, tint.copy(r.c0).lerp(DARK, ss(0, 12, r.t))); p.im.instanceColor.needsUpdate = true; } }
      else if (!r.o) { r.o = this.crag(r.cell, b, r.k = Math.min(0.5, b.r * 1.5 / b.crag.R)); this.leave(b); this.gone(r); for (let i = 0; i < 24; i++) wind(b.x, b.z, r.o.b.r * 1.3); }   // (in a gust of sand)
      else this.scale(r.o, r.k + (1 - r.k) * ss(0, 1, (r.t - 12) / 50));
      if (Math.random() < dt * 5) wind(b.x, b.z, r.o ? r.o.b.r : b.r); return r.t < 62;
    });
  }
  enter(cell, b) {
    for (let i = Math.floor((b.x - b.r - 1) / 6); i <= Math.floor((b.x + b.r + 1) / 6); i++) for (let j = Math.floor((b.z - b.r - 1) / 6); j <= Math.floor((b.z + b.r + 1) / 6); j++) { const k = i + ',' + j; if (!this.blockCells.has(k)) this.blockCells.set(k, []); this.blockCells.get(k).push(b); b.cell = cell; cell.bk.add(k); }
  }
  leave(b) {
    for (let i = Math.floor((b.x - b.r - 1) / 6); i <= Math.floor((b.x + b.r + 1) / 6); i++) for (let j = Math.floor((b.z - b.r - 1) / 6); j <= Math.floor((b.z + b.r + 1) / 6); j++) { const k = i + ',' + j, c = this.blockCells.get(k); if (c) this.blockCells.set(k, c.filter((o) => o !== b)); }
  }
  block(cell) {
    cell.bk = new Set(); for (const b of cell.blocks) this.enter(cell, b);
  }
  // The worm runs into something: a dead tree topples away from her, a rock sinks into the sand.
  fell(b, dx, dz, below = false, desert = false) {   // below: she swims deep under it, and it's pulled straight down (desert: the desert takes it; that needn't be saved)
    if (below && !b.high) { b.high = 0.3 + (b.kind === 'rock' ? b.tall : 0); for (const p of b.parts) { const e = p.m.elements; b.high = Math.max(b.high, p.im.geometry.boundingBox.max.y * Math.hypot(e[4], e[5], e[6]) + 0.3); } }
    if (b.down) return; b.down = true; if (!desert) this.felled.add(tag(b)); const l = Math.hypot(dx, dz) || 1;
    this.leave(b);
    const side = below ? (Math.random() - 0.5) * 2.4 : 0, c = Math.cos(side), s = Math.sin(side), ax = dz / l, az = -dx / l;   // (sinking, each leans its own way)
    this.falling.push({ b, ax: ax * c - az * s, az: ax * s + az * c, y: soil(b.x, b.z), t: 0, below: below && (desert || b.kind !== 'rock'), lean: 0.25 + Math.random() * 0.2 });
  }
  // It's gone for good: its place in the mesh goes to the last one, so there's one less to draw.
  gone(f) {
    for (const p of f.b.parts) {
      const { im } = p, { own } = im.userData, n = im.count - 1, q = own[n];
      if (q !== p) { im.getMatrixAt(n, fr); im.setMatrixAt(p.i, fr); im.getColorAt(n, tint); im.setColorAt(p.i, tint); im.instanceColor.needsUpdate = true; own[p.i] = q; q.i = p.i; }
      im.instanceMatrix.needsUpdate = true; own.length = im.count = n; if (!n) im.visible = false;
    }
    f.b.parts = [];
  }
  // Far enough inside the desert the sand takes every dead tree: looks at a few each frame. dust(b): one near you starts to go.
  reclaim(dt, x, z, dust) {
    if ((this.pause -= dt) > 0) return;   // (one after another, not in waves)
    for (let i = 0; i < 14; i++) {
      if (!this.look || this.look.done) this.look = this.standing(); const b = this.look.next().value; if (!b) { this.look = null; return; }
      if (b.down || early(b) || !swallowed(b.x, b.z)) continue; const d = Math.hypot(b.x - x, b.z - z);
      if (b.crag) { b.down = true; const cell = b.cell; if (d > 200) { this.crag(cell, b, 1); this.leave(b); this.gone({ b }); } else { this.pause = 0.2; this.rising.push({ b, cell, t: 0 }); } }
      else if (d > 170) { this.fell(b, 1, 0, true, true); this.falling[this.falling.length - 1].t = 99; }   // (too far off to see it go)
      else { this.pause = 0.2 * Math.random(); const a = Math.random() * TAU; this.fell(b, Math.cos(a), Math.sin(a), true, true); if (d < 70) dust(b); return; }
    }
  }
  *standing() { for (const c of [...this.big.values()]) if (c.done && !c.gone) for (const b of [...c.blocks]) if (b.parts && !b.down) yield b; }
  fall(dt, thud) {
    if (!this.falling.length) return;
    this.falling = this.falling.filter((f) => {
      f.t += dt; const { b } = f, rock = b.kind === 'rock', T = rock ? 1.6 : b.kind === 'cane' ? 1 : 1.9, slow = rock ? 0 : b.kind === 'cane' ? 45 : 80, q = Math.min(1, f.t / T); if (b.cell && b.cell.gone) return false;
      if (f.below) {
        const k = Math.min(1, f.t / (6 + b.high * 0.6));
        fm.makeTranslation(b.x, f.y - b.high * k ** 1.5, b.z).multiply(fr.makeRotationAxis(axis.set(f.ax, 0, f.az), f.lean * ss(0, 0.65, k))).multiply(fr.makeTranslation(-b.x, -f.y, -b.z)); if (k >= 1) { this.gone(f); return false; }
        for (const p of b.parts) { p.im.setMatrixAt(p.i, fr.multiplyMatrices(fm, p.m)); p.im.instanceMatrix.needsUpdate = true; }
        return true;
      }
      if (q >= 1 && f.hit && f.t < (f.next || 0)) return true; f.next = f.t + 0.1;   // (once it's down it sinks so slowly that ten steps a second will do)
      const end = f.t >= T + 4 + slow, a = rock ? 0 : 1.5 * q * q * q + (q >= 1 ? 0 : 0.04 * q), sink = rock ? b.tall * q * q : (b.kind === 'cane' ? 1.8 : 0.18 * b.tall + 4.5 * b.r) * Math.max(0, Math.min(1, (f.t - T - 4) / slow)) ** 1.3;   // the sand slowly takes it (coral is so low that it has to come to rest on top)
      fm.makeTranslation(b.x, f.y - sink + (b.kind === 'coral' ? q * dune(b.x, b.z) : 0), b.z).multiply(fr.makeRotationAxis(axis.set(f.ax, 0, f.az), a)).multiply(fr.makeTranslation(-b.x, -f.y, -b.z)); if (end) { this.gone(f); return false; }
      for (const p of b.parts) { p.im.setMatrixAt(p.i, fr.multiplyMatrices(fm, p.m)); p.im.instanceMatrix.needsUpdate = true; }
      if (q >= 1 && !f.hit) { f.hit = true; thud(b, -f.az, f.ax); }
      return true;
    });
  }
  // Small plants the worm touches at (x, z), within r: swum over they're pressed flat and the sand closes over them, from below they're pulled under. ok(x, z): is it sand there? Returns where some of them were.
  bury(x, z, r, dx, dz, below, ok) {
    const out = [], q = r + 1.5, l = Math.hypot(dx, dz) || 1;
    for (let i = Math.floor((x - q) / SMALL); i <= Math.floor((x + q) / SMALL); i++) for (let j = Math.floor((z - q) / SMALL); j <= Math.floor((z + q) / SMALL); j++) {
      const cell = this.small.get(i + ',' + j); if (!cell) continue;
      for (const im of cell.meshes) {
        const a = im.instanceMatrix.array, u = im.userData, g = im.geometry, wide = Math.min(1.5, g.boundingSphere.radius * 0.35);
        for (let n = 0, k = 12; n < u.full; n++, k += 16) {
          const ex = a[k] - x; if (ex > q || ex < -q) continue; const ez = a[k + 2] - z; if (ez > q || ez < -q || (u.hit && u.hit[n])) continue;
          const s = Math.hypot(a[k - 12], a[k - 11], a[k - 10]), m = r + wide * s; if (ex * ex + ez * ez > m * m || !ok(a[k], a[k + 2])) continue;
          (u.hit || (u.hit = new Uint8Array(u.full)))[n] = 1; this.buried.add(spotId(a[k], a[k + 2]));
          this.sinking.push({ im, n, cell, below, t: 0, T: below ? rr(2, 3.2) : rr(3, 4.5), x: a[k], y: a[k + 1], z: a[k + 2], ax: dz / l, az: -dx / l, tall: g.boundingBox.max.y * s + 0.15, m: new THREE.Matrix4().fromArray(a, k - 12) });
          out.push({ x: a[k], z: a[k + 2], s });
        }
      }
    }
    if (this.buried.size > 25000) for (const id of this.buried) { this.buried.delete(id); if (this.buried.size <= 24000) break; }   // (the oldest are forgotten, so a save stays small)
    return out;
  }
  // Which small plants of a square has the desert taken? null: none, true: all, or a test for one at (x, z): each has its own distance, 40 to 60 m.
  *deep(ci, cj) {
    const x0 = ci * SMALL, z0 = cj * SMALL, cx = x0 + SMALL / 2, cz = z0 + SMALL / 2;
    if (allSand(cx, cz, 84)) return true; if (![[cx, cz], [x0, z0], [x0 + SMALL, z0], [x0, z0 + SMALL], [x0 + SMALL, z0 + SMALL]].some(([x, z]) => isDesert(x, z))) return null;
    const g = []; let any = false; for (let j = 0; j < 5; j++) { yield; for (let i = 0; i < 5; i++) { const x = x0 + i * SMALL / 4, z = z0 + j * SMALL / 4, d = !allSand(x, z, 40) ? 32 : !allSand(x, z, 50) ? 45 : !allSand(x, z, 60) ? 55 : 66; any = any || d > 40; g.push(d); } }
    return any ? (x, z) => { const u = Math.min(3.999, Math.max(0, (x - x0) / SMALL * 4)), v = Math.min(3.999, Math.max(0, (z - z0) / SMALL * 4)), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * 5 + i; return (g[k] * (1 - a) + g[k + 1] * a) * (1 - b) + (g[k + 5] * (1 - a) + g[k + 6] * a) * b > 40 + 20 * lot(x, z); } : null;
  }
  // The same for the squares already grown, one after another, a little each frame: the plants it has reached sink.
  weather(x, z) {
    const t = performance.now(); do { if (!this.weathering) this.weathering = this.wither(); if (this.weathering.next([x, z]).done) { this.weathering = null; return; } } while (performance.now() - t < 0.3);
  }
  *wither() {
    let [x, z] = (yield) || [0, 0];
    for (const cell of [...this.small.values()]) {
      if (!cell.done || cell.gone || cell.bare) continue; const sand = yield* this.deep(cell.ci, cell.cj); if (cell.gone || !sand) continue; let left = 0;
      for (const im of [...cell.meshes]) {
        [x, z] = (yield) || [x, z]; if (cell.gone) break; const a = im.instanceMatrix.array, u = im.userData, g = im.geometry, sight = Math.min(80, u.far || 80), full = this.sinking.length > 2500; let lo = 1e9, hi = 0;
        for (let n = 0, k = 12; n < u.full; n++, k += 16) {
          if (u.hit && u.hit[n]) continue; if (sand !== true && !sand(a[k], a[k + 2])) { left++; continue; }
          const seen = n < im.count && Math.hypot(a[k] - x, a[k + 2] - z) < sight; if (seen && full) { left++; continue; }
          (u.hit || (u.hit = new Uint8Array(u.full)))[n] = 1; if (!seen) { a.fill(0, k - 12, k - 1); lo = Math.min(lo, k - 12); hi = k + 4; continue; }   // (nobody sees it go)
          const s = Math.hypot(a[k - 12], a[k - 11], a[k - 10]), r = Math.random() * TAU;
          this.sinking.push({ im, n, cell, below: true, t: -Math.random() * 15, T: 7 + Math.random() * 6, x: a[k], y: a[k + 1], z: a[k + 2], ax: Math.cos(r), az: Math.sin(r), tall: g.boundingBox.max.y * s + 0.15, m: new THREE.Matrix4().fromArray(a, k - 12) });
        }
        if (hi) this.touch(im, lo, hi);
      }
      if (!cell.gone && sand === true && !left && !this.sinking.some((p) => p.cell === cell)) { for (const m of cell.meshes) { this.scene.remove(m); this.meshes.delete(m); m.dispose(); } cell.meshes = []; cell.bare = true; }
    }
  }
  // Numbers from … to of a mesh's places have changed: only those are sent to the graphics card.
  touch(im, from, to) {
    const b = im.instanceMatrix, u = b.updateRanges; b.needsUpdate = true;
    if (u.length) { const e = Math.max(u[0].start + u[0].count, to); u[0].start = Math.min(u[0].start, from); u[0].count = e - u[0].start; } else b.addUpdateRange(from, to - from);
  }
  sink(dt) {
    if (!this.sinking.length) return;
    this.sinking = this.sinking.filter((p) => {
      if (p.cell.gone) return false;
      p.t += dt; if (p.t < 0) return true; const q = Math.min(1, p.t / p.T), flat = p.below ? 0 : ss(0, 0.45, p.t), h = 1 - 0.75 * flat, down = p.tall * h * (p.below ? q * q : ss(0.15, 1, q));
      fm.makeTranslation(p.x, p.y - down, p.z).multiply(fr.makeRotationAxis(axis.set(p.ax, 0, p.az), p.below ? 0.35 * q : 0.12 * flat)).multiply(fr.makeScale(1, h, 1)).multiply(fr.makeTranslation(-p.x, -p.y, -p.z)); if (q >= 1) fm.makeScale(0, 0, 0);
      p.im.setMatrixAt(p.n, fr.multiplyMatrices(fm, p.m)); this.touch(p.im, p.n * 16, p.n * 16 + 16);
      return q < 1;
    });
  }
  drop(map, k, tag) {
    const cell = map.get(k); map.delete(k); cell.gone = true; shades.delete(tag + k);
    for (const m of cell.meshes) { this.scene.remove(m); this.meshes.delete(m); if (m.isInstancedMesh) m.dispose(); if (this.sunk.delete(m)) m.geometry.dispose(); }
    if (cell.bk) for (const b of cell.bk) { const l = (this.blockCells.get(b) || []).filter((o) => o.cell !== cell); if (l.length) this.blockCells.set(b, l); else this.blockCells.delete(b); }
  }
  // Grow what's coming into reach and clear what's far behind; ms: time to spend on it this frame.
  update(x, z, ms) {
    this.uBare.value.set(lake.done ? lake.t : 0, lake.slow, lake.drop);
    for (const m of this.sunk) m.position.y = Math.max(0, m.userData.up + m.userData.w.level - WATER);   // its back shows above the water, and it sinks to the bed as the water goes
    const ci = Math.floor(x / SMALL), cj = Math.floor(z / SMALL);
    if (ci !== this.ci || cj !== this.cj) {
      this.ci = ci; this.cj = cj;
      for (const [map, size, reach, tag, grow] of [[this.big, BIG, 262, 'b', 'growBig'], [this.small, SMALL, 128, 's', 'growSmall']]) {
        const n = Math.ceil(reach / size) + 1, a = Math.floor(x / size), b = Math.floor(z / size), off = (i, j) => Math.hypot(Math.max(0, Math.abs(x - (i + 0.5) * size) - size / 2), Math.max(0, Math.abs(z - (j + 0.5) * size) - size / 2));
        for (const [k, c] of [...map]) if (off(c.ci, c.cj) > reach + size * 0.8) this.drop(map, k, tag);
        for (let i = a - n; i <= a + n; i++) for (let j = b - n; j <= b + n; j++) { const k = i + ',' + j, d = off(i, j); if (d > reach || map.has(k)) continue; const c = { k, ci: i, cj: j, size, meshes: [], blocks: [], rocks: [] }; map.set(k, c); c.job = this[grow](c, i, j); this.queue.push(c); }
        for (const c of this.queue) if (map.get(c.k) === c) c.d = off(c.ci, c.cj) + (tag === 's' ? 70 : 0);
      }
      this.queue = this.queue.filter((c) => !c.gone).sort((p, q) => p.d - q.d);
    }
    const t = performance.now(); let at = 0;
    while (this.queue.length > at && performance.now() - t < ms) { const c = this.queue[at], r = c.job.next(); if (r.done) this.queue.splice(at, 1); else if (r.value === 'wait') at++; }
    return this.queue.length;
  }

  // An old wall, partly fallen, with ivy and ferns on top. (Who built it?)
  ruin(cell, at, shade) {
    const S = this.S, stones = [], tops = [], R = 7.5, H = 0.36, W = 0.72, cs = Math.cos(at.turn), sn = Math.sin(at.turn);
    const turn = (dx, dz) => ({ x: at.x + dx * cs + dz * sn, z: at.z - dx * sn + dz * cs }), ph = at.turn * 3;
    const top = (a) => 3.1 * ss(1.35, 0.45, Math.abs(a + 0.1)) * (0.72 + 0.4 * noise(a * 3 + ph, 2 + ph)) - (Math.abs(a - 0.5) < 0.13 ? 2.0 : 0), spot = (a) => turn(Math.sin(a) * R, 5.5 - Math.cos(a) * R);
    for (let row = 0; row < 10; row++) for (let a = -1.2 + (row % 2) * W / R / 2; a < 1.25; a += W / R) {
      if ((row + 0.6) * H > top(a) + rr(-0.12, 0.12)) continue;
      const { x, z } = spot(a), s = W / 2 * rr(0.95, 1.04), y = soil(x, z) - 0.05;
      stones.push({ x: x + rr(-0.03, 0.03), z: z + rr(-0.03, 0.03), y: y + (row + 0.5) * H, s, h: H / s, yaw: at.turn - a + rr(-0.05, 0.05), rx: rr(-0.03, 0.03), rz: rr(-0.03, 0.03), c: pickStone() });
      if ((row + 1.6) * H > top(a) && rand() < 0.7) tops.push({ x, z, y: y + (row + 1) * H, s: rr(0.3, 0.65), c: '#5b8f2c' });
    }
    for (let a = -1.2; a < 1.25; a += 0.07) if (top(a) > 0.2) { const { x, z } = spot(a); cell.blocks.push({ x, z, r: 0.5 }); shade.push([x, z, 1.4, 0.2]); }
    for (let i = 0; i < 38; i++) { const a = rand() * TAU, r = rr(1, 6), { x, z } = turn(Math.cos(a) * r, -1 + Math.sin(a) * r); if (rimDist(x, z) > 0.5) stones.push({ x, z, y: soil(x, z) + 0.05, s: rr(0.2, 0.36), h: 1, rx: rr(-0.5, 0.5), rz: rr(-0.5, 0.5), c: pickStone() }); }
    this.plant(cell, S.wall.g, S.wall.m, stones, { far: 170, thin: false }); this.plant(cell, S.fernTop.g, S.fernTop.m, tops, { far: 90, thin: false });
    this.plant(cell, S.ivy.g, S.ivy.m, tops.filter(() => rand() < 0.8).map((t) => ({ ...t, y: t.y + 0.15, x: t.x + 0.5 * sn, z: t.z + 0.5 * cs, s: 0.42, c: '#4f8a2c' })), { far: 90, thin: false });
  }

  // For the shadows alone the simpler shapes will do: swapped in just while they're drawn, by draw().
  shadows(draw) {
    const was = []; for (const m of this.meshes) { const l = m.userData.lod; if (l && m.visible && m.castShadow && m.geometry === l[0]) { was.push(m); m.geometry = l[1]; } }
    draw(); for (const m of was) m.geometry = m.userData.lod[0];
  }
  // Draw only what's near enough. dense: 0 … 1 of the small plants.
  cull(p, dense, reach) {
    for (const m of this.meshes) {
      const u = m.userData, d = Math.hypot(u.c.x - p.x, u.c.z - p.z) - u.r;
      m.visible = d < u.far * (u.thin ? reach : 1) && m.count !== 0 && !(u.top < lake.level - 2.5 && u.top != null); u.d = d;   // (deep under the lake nothing shows)
      if (u.lod && m.visible) { const e = Math.hypot(Math.max(0, Math.abs(u.x - p.x) - u.h), Math.max(0, Math.abs(u.z - p.z) - u.h)); m.geometry = u.lod[e < u.near ? 0 : e < u.near * 4.5 ? 1 : 2]; }
      if (u.thin && m.visible) m.count = Math.max(1, Math.round(u.full * dense * (d > u.far * reach * 0.55 ? 0.6 : 1)));
    }
  }
}


// The ground a skeleton will lie on once its water is gone, and its bones bent to follow it: every rib's end stands a little way in the sand.
const bedAt = (b, x, z) => { const c = Math.cos(b.yaw), s = Math.sin(b.yaw), u = b.x + b.s * (x * c + z * s), v = b.z + b.s * (z * c - x * s); return soil(u, v) + dune(u, v); };
function settle(bones, b) {
  const clamp = THREE.MathUtils.clamp, g = bones.clone(), p = g.attributes.position, row = [];
  for (let z = -17; z <= 4; z++) { let h = 0; for (const o of [-1.5, 0, 1.5]) h += bedAt(b, 0, z + o) / 3; row.push([h, clamp((bedAt(b, 1.2, z) - bedAt(b, -1.2, z)) / 2.4, -0.3 * b.s, 0.3 * b.s)]); }
  for (let i = 0; i < p.count; i++) { const t = clamp(p.getZ(i) + 17, 0, 20.99), k = Math.floor(t), e = t - k, at = (q) => row[k][q] * (1 - e) + row[k + 1][q] * e; p.setY(i, p.getY(i) - 0.55 - 0.3 * ss(-8, -15, p.getZ(i)) + (at(0) + at(1) * p.getX(i)) / b.s); }
  return g;
}
// A great beast's skeleton, lying mostly under a water: only its back shows until the water goes.
function skeleton() {
    const m = new Mesh3(), bone = (p, s = 7, sh = 1) => limb(m, p, s, 0.05, 0.3, sh), L = 15;
    const spine = (t) => [Math.sin(t * 2.4) * 1.3, 1.5 + 0.75 * Math.sin(Math.PI * Math.min(1, t * 1.15)) - 2.3 * Math.max(0, t - 0.62), -L * t];
    bone(Array.from({ length: 13 }, (_, i) => { const t = i / 12; return [...spine(t), 0.24 * (1 - t * 0.85)]; }), 8);
    for (let i = 0; i < 34; i++) { const t = i / 34, [x, y, z] = spine(t), h = 0.55 * (1 - t * 0.8) * (t < 0.6 ? 1.2 : 1); bone([[x, y, z, 0.15 * (1 - t * 0.7)], [x, y + h * 0.6, z - 0.1, 0.09 * (1 - t * 0.6)], [x, y + h, z - 0.22, 0.035]], 5); }
    for (let i = 0; i < 12; i++) for (const s of [-1, 1]) { const t = 0.1 + i * 0.037, [x, y, z] = spine(t), w = 1.35 * Math.sin(Math.PI * (i + 3) / 16); bone([[x, y - 0.05, z, 0.12], [x + s * w * 0.8, y - 0.2, z - 0.1, 0.11], [x + s * w * 1.15, y - 1.15, z - 0.2, 0.085], [x + s * w * 0.75, y - 2.1, z - 0.05, 0.035]], 6); }
    // The skull: snout, brow, cheek bars, jaw and teeth.
    const [hx, hy] = spine(0);
    const wide = (z) => 0.4 + 0.34 * Math.exp(-(((z - 0.8) / 0.6) ** 2)) - 0.075 * z, tall = (z) => 0.42 + 0.12 * Math.exp(-(((z - 0.85) / 0.5) ** 2)) - 0.09 * z;
    const jaw = [[0.4, -0.06, 0.02, 0.15], [0.55, -0.5, 0.3, 0.17], [0.58, -0.92, 0.9, 0.16], [0.45, -0.95, 1.8, 0.13], [0.27, -0.86, 2.4, 0.11], [0, -0.82, 2.68, 0.1]];   // hinged up inside the skull, its two halves meeting at the chin
    const along = (z) => { let k = 2; while (k < 3 && jaw[k + 1][2] < z) k++; const a = jaw[k], b = jaw[k + 1], t = (z - a[2]) / (b[2] - a[2]); return a.map((v, n) => v + (b[n] - v) * t); };
    for (const s of [-1, 1]) {
      bone(jaw.map(([x, y, z, r]) => [hx + s * x, hy + y, z, r]));
      for (let k = 0; k < 9; k++) {   // every tooth rooted in the bone it grows from
        const z = 1.15 + k * 0.155, [jx, jy, , jr] = along(z); for (const [x, y, d] of [[wide(z) * 0.66, 0.1 - tall(z) * 0.5, -1], [jx - 0.02, jy + jr * 0.7, 1]]) bone([[hx + s * x, hy + y - d * 0.09, z, 0.05], [hx + s * x, hy + y + d * 0.13, z + 0.01, 0.038], [hx + s * (x - 0.02), hy + y + d * 0.32, z - 0.03, 0.006]], 5);
      }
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
    return m.geo();
}
