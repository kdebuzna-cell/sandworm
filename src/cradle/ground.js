// Cradle of Dust: the ground, in 64 m tiles: fine near you, coarse further off.
import * as THREE from 'three';
import { soil, dune, rimDist, drawn } from './land.js';

const T = 64, FAR = 285;
export class Ground {
  constructor(scene, mat) { this.scene = scene; this.mat = mat; this.tiles = new Map(); this.queue = []; this.index = {}; }
  // Rows reach one step past the tile on every side: those hang down as a hem, so no gap shows where fine meets coarse.
  idx(n) {
    if (this.index[n]) return this.index[n];
    const w = n + 3, a = []; for (let j = 0; j < w - 1; j++) for (let i = 0; i < w - 1; i++) { const k = j * w + i; a.push(k, k + w, k + 1, k + 1, k + w, k + w + 1); }
    return (this.index[n] = new THREE.BufferAttribute(new Uint16Array(a), 1));
  }
  *build(t, n) {
    const w = n + 3, s = T / n, x0 = t.ci * T, z0 = t.cj * T, H = new Float32Array(w * w), D = new Float32Array(w * w), S = new Float32Array(w * w), slope = new Float32Array(w * w * 2), pos = new Float32Array(w * w * 3), nor = new Float32Array(w * w * 3), du = new Float32Array(w * w), rim = new Float32Array(w * w), v = new THREE.Vector3();
    for (let j = 0; j < w; j++) { for (let i = 0; i < w; i++) { const k = j * w + i, x = x0 + (i - 1) * s, z = z0 + (j - 1) * s; H[k] = soil(x, z); rim[k] = rimDist(x, z); D[k] = dune(x, z); S[k] = dune.filled ? dune.filled(x, z, rim[k]) : 0; } if (j % 6 === 5) yield; }
    for (let j = 0; j < w; j++) {
      for (let i = 0; i < w; i++) {
        const k = j * w + i, a = Math.min(n + 1, Math.max(1, i)), b = Math.min(n + 1, Math.max(1, j)), c = b * w + a, x = x0 + (a - 1) * s, z = z0 + (b - 1) * s;
        pos[k * 3] = x; pos[k * 3 + 1] = H[c] - (a !== i || b !== j ? 1.5 : 0); pos[k * 3 + 2] = z;
        v.set(H[c - 1] - H[c + 1], 2 * s, H[c - w] - H[c + w]).normalize().toArray(nor, k * 3); du[k] = D[c]; slope[k * 2] = (S[c + 1] - S[c - 1]) / (2 * s); slope[k * 2 + 1] = (S[c + w] - S[c - w]) / (2 * s);
      }
      if (j % 6 === 5) yield;
    }
    const g = new THREE.BufferGeometry(); for (const [name, arr, q] of [['position', pos, 3], ['normal', nor, 3], ['aDune', du, 1], ['aRim', rim, 1], ['aSlope', slope, 2]]) g.setAttribute(name, new THREE.BufferAttribute(arr, q));
    g.setIndex(this.idx(n)); g.computeBoundingSphere(); g.boundingSphere.radius += 2;
    if (t.mesh) { this.scene.remove(t.mesh); t.mesh.geometry.dispose(); }
    t.mesh = new THREE.Mesh(g, this.mat); t.mesh.receiveShadow = true; this.scene.add(t.mesh); t.n = n; const at = t.ci + ',' + t.cj; if (n === 64) drawn.tiles.set(at, { n, pos, du }); else drawn.tiles.delete(at);
  }
  update(x, z, ms) {
    const ci = Math.floor(x / 16), cj = Math.floor(z / 16);
    if (ci !== this.ci || cj !== this.cj) {
      this.ci = ci; this.cj = cj; const a = Math.floor(x / T), b = Math.floor(z / T), n = Math.ceil(FAR / T) + 1, off = (i, j) => Math.hypot(Math.max(0, Math.abs(x - (i + 0.5) * T) - T / 2), Math.max(0, Math.abs(z - (j + 0.5) * T) - T / 2));
      for (const [k, t] of this.tiles) if (off(t.ci, t.cj) > FAR + 40) { if (t.mesh) { this.scene.remove(t.mesh); t.mesh.geometry.dispose(); } this.tiles.delete(k); drawn.tiles.delete(k); t.gone = true; }
      for (let i = a - n; i <= a + n; i++) for (let j = b - n; j <= b + n; j++) {
        const d = off(i, j), k = i + ',' + j; if (d > FAR) continue;
        let t = this.tiles.get(k); if (!t) this.tiles.set(k, t = { ci: i, cj: j, want: 0 });
        const want = d < 70 ? 64 : d < 110 && t.want === 64 ? 64 : 12; t.d = d;
        if (want !== t.want) { t.want = want; t.job = this.build(t, want); if (!this.queue.includes(t)) this.queue.push(t); }
      }
      this.queue = this.queue.filter((t) => !t.gone).sort((p, q) => p.d - q.d);
    }
    const t0 = performance.now();
    while (this.queue.length && performance.now() - t0 < ms) if (this.queue[0].job.next().done) this.queue.shift();
    return this.queue.length;
  }
}
