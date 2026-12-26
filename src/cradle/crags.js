// Cradle of Dust: crags, small cousins of the deep desert's mountains. Deep in
// the desert the wind carves some of the rocks into them.
import * as THREE from 'three';
import { TAU, noise, seeded, ss } from './land.js';

// About 1 m in radius and 1 high (scaled when placed): a few steep peaks grown together, with ledges and gullies.
export function cragGeo(seed) {
  const R = seeded(900 + seed * 77), rings = 34, seg = 84, pos = [], idx = [], peaks = [{ x: 0, z: 0, h: 1, w: 0.62 }];
  for (let i = 0, a = R() * TAU; i < 3; i++, a += 1.5 + R() * 1.4) { const d = 0.34 + R() * 0.2; peaks.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, h: 0.38 + R() * 0.4, w: 0.36 + R() * 0.16 }); }
  const high = (x, z) => {
    let h = 0;
    for (const p of peaks) {
      const dx = x - p.x, dz = z - p.z, a = Math.atan2(dz, dx), gully = 0.16 * noise(Math.cos(a) * 2.2 + seed * 5, Math.sin(a) * 2.2 + p.h * 9) + 0.045 * noise(Math.cos(a) * 5 + seed, Math.sin(a) * 5 + p.h * 5), d = Math.hypot(dx, dz) / (p.w * (1 + 1.5 * gully));
      h = Math.max(h, p.h * (1 - ss(0.2, 1, d)) * (1 + 0.1 * noise(x * 5 + seed, z * 5)));
    }
    const k = h / 0.13, f = Math.floor(k); return (f + ss(0.3, 0.95, k - f)) * 0.13 * 0.6 + h * 0.4 + 0.018 * noise(x * 12, z * 12 + seed) * ss(0, 0.2, h);   // ledges
  };
  for (let i = 0; i <= rings; i++) for (let j = 0; j < seg; j++) {
    const a = j / seg * TAU, r = Math.pow(i / rings, 0.85), x = Math.cos(a) * r, z = Math.sin(a) * r, y = high(x, z);
    pos.push(x, y - 0.5 * ss(0.72, 1, r) - 0.02, z);
  }
  for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) { const a = i * seg + j, b = i * seg + (j + 1) % seg; idx.push(a, b, a + seg, b, b + seg, a + seg); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
