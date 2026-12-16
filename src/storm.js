// Sand and dust a worm churns up swimming at the surface: a bow wave at the
// head, dust boiling up along the flanks (half hiding the body), sand
// streaming off its back and a plume trailing off on the wind. It grows with
// the worm: a young one leaves a light haze, one hundreds of metres long
// raises a sandstorm, and from 100 m it gets noticeably thicker. Used for
// your worm and for the wild ones. Visual only.
//
//   w: { spine, rad, R, head }   o: { dt, yaw, speed, base (cruising speed),
//   len (body length), buried (body under a sand mound: dust from the ground
//   along it), span (fraction of the body to use), scale (rate multiplier),
//   share (most of the shared dust/sand pools it may fill: wild worms get
//   only part, so they never crowd out your own storm or other effects),
//   over (share of the flank dust that settles over the back instead, so the
//   body is veiled from above too: wild worms) }
import * as THREE from 'three';
import { WIND } from './terrain.js';
import { groundAt } from './ecology.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const cDust = new THREE.Color('#c99a6c'), cDustDark = new THREE.Color('#a8774c');

export function wormStorm(world, w, o) {
  const { dt, yaw, speed, base, len } = o, buried = !!o.buried, span = o.span ?? 1, scale = o.scale ?? 1, share = o.share ?? 1, over = o.over ?? 0;
  const R = w.R, sp = w.spine, N = sp.length, last = Math.max(2, Math.floor(span * (N - 1)));
  const k = clamp(Math.log2(R / 0.3) / Math.log2(20 / 0.3), 0, 1);   // how big you are: 0 at 9 m long, ~0.5 at 100 m, 1 from ~600 m
  const m = clamp(speed / base, 0, 1.6);                           // how hard it's swimming
  if (k < 0.01 && m < 0.2) return;
  // Worms 100 m and longer raise noticeably thicker dust.
  const thick = 1 + 0.45 * THREE.MathUtils.smoothstep(len, 85, 110);
  const S0 = world.sand, D0 = world.dust;
  if (D0.count > D0.max * share && S0.count > S0.max * share) return;
  // Stop adding once this worm's share of a pool is used up.
  const S = { emit: (...a) => { if (S0.count < S0.max * share) S0.emit(...a); } };
  const D = { emit: (...a) => { if (D0.count < D0.max * share) D0.emit(...a); } };
  const fx = Math.sin(yaw), fz = Math.cos(yaw), h = w.head;
  const windX = Math.cos(WIND) * (1.5 + 4 * k), windZ = Math.sin(WIND) * (1.5 + 4 * k);
  const count = (rate) => Math.floor(rate * scale * dt + Math.random());
  const sq = Math.sqrt(R + 0.5);
  // Bow wave: sand heaped up and flung aside ahead of the mouth.
  for (let n = count((15 + 220 * k) * m); n > 0; n--) {
    const side = Math.random() < 0.5 ? -1 : 1, off = rnd(0.3, 1.4);
    const x = h.x + fx * R * 1.1 + fz * side * R * off, z = h.z + fz * R * 1.1 - fx * side * R * off;
    const out = rnd(1.5, 5) * sq * Math.min(1, m);
    S.emit(x, groundAt(x, z) + R * 0.1, z, fz * side * out + fx * out * 0.5, rnd(1, 3.5) * sq * Math.min(1, m), -fx * side * out + fz * out * 0.5,
      rnd(0.8, 1.6), R * 0.25, R * 1.1, 0.6, Math.random() < 0.6 ? cDust : cDustDark, 0.6, -9.8);
  }
  if (m > 0.2) for (let n = count((2 + 70 * k) * m); n > 0; n--) {
    const a = Math.random() * Math.PI * 2;
    D.emit(h.x + fx * R + Math.cos(a) * R, groundAt(h.x, h.z) + R * 0.6, h.z + fz * R + Math.sin(a) * R, fx * sq + windX * 0.3, rnd(0.5, 2) * sq * 0.5, fz * sq + windZ * 0.3,
      rnd(2.5, 5), R * 1.5, R * 5, 0.35 + 0.3 * k, Math.random() < 0.5 ? cDust : cDustDark, 0.8, 0.3);
  }
  // Dust boiling up along the flanks, low and thick enough to veil the body.
  const veil = (6 + 420 * k) * (0.3 + 0.7 * Math.min(1, m)) * thick;
  for (let n = count(veil); n > 0; n--) {
    const i = Math.floor(rnd(0.04, 1) * last), p = sp[i], rr = Math.max(w.rad[i], R * 0.3), g = groundAt(p.x, p.z);
    // Over the back wherever the top of the back shows; beside it only where the flanks do.
    const onBack = Math.random() < over && (buried || p.y + rr > g);
    if (!onBack && !buried && p.y + rr * 0.3 < g) continue;   // that part is under the sand
    const nx = i > 0 ? sp[i - 1].x - p.x : fx, nz = i > 0 ? sp[i - 1].z - p.z : fz, nl = Math.hypot(nx, nz) || 1;
    const side = Math.random() < 0.5 ? -1 : 1, sx = (nz / nl) * side, sz = (-nx / nl) * side;
    if (onBack) {
      // Over the back: a blanket lying on top of the body, drifting with the wind.
      const top = Math.max(p.y + rr * rnd(0.5, 1.1), g + rr * 0.5), off = rr * rnd(-0.5, 0.5);
      D.emit(p.x + sx * off, top, p.z + sz * off,
        windX * 0.8 + sx * rnd(-0.3, 0.3) * sq, rnd(0.1, 0.5) * sq * 0.3, windZ * 0.8 + sz * rnd(-0.3, 0.3) * sq,
        rnd(3, 6) * (1 + 0.6 * k), rr * 1.6, rr * rnd(3, 5.5), Math.min(0.85, (0.25 + 0.35 * k) * (0.85 + 0.15 * thick)), Math.random() < 0.55 ? cDust : cDustDark, 0.6, 0.15);
      continue;
    }
    const off = rr * rnd(0.7, 1.4);
    D.emit(p.x + sx * off, g + rr * rnd(0.1, 1.2), p.z + sz * off,
      sx * rnd(0.3, 1.5) * sq * 0.5 + windX, rnd(0.3, 1.2) * sq * 0.4, sz * rnd(0.3, 1.5) * sq * 0.5 + windZ,
      rnd(3, 6) * (1 + 0.6 * k), rr * 1.4, rr * rnd(3.5, 6.5), Math.min(0.85, (0.25 + 0.35 * k) * (0.85 + 0.15 * thick)), Math.random() < 0.55 ? cDust : cDustDark, 0.6, 0.25);
  }
  // Sand streaming off the back of the moving body.
  if (!buried) for (let n = count((6 + 130 * k) * m); n > 0; n--) {
    const i = Math.floor(rnd(0.03, 1) * (N - 1)), p = sp[i], rr = w.rad[i];
    if (p.y + rr * 0.6 < groundAt(p.x, p.z)) continue;
    S.emit(p.x + rnd(-rr, rr) * 0.6, p.y + rr * 0.85, p.z + rnd(-rr, rr) * 0.6, rnd(-1, 1) * sq * 0.4 + windX * 0.3, rnd(0, 1) * sq * 0.3, rnd(-1, 1) * sq * 0.4 + windZ * 0.3,
      rnd(0.8, 1.6), rr * 0.15, rr * 0.5, 0.55, Math.random() < 0.6 ? cDust : cDustDark, 0.4, -9.8);
  }
  // A plume trailing behind, rising and drifting off on the wind.
  if (m > 0.2) for (let n = count((1 + 70 * k) * m * thick); n > 0; n--) {
    const i = Math.floor(rnd(0.7, 1) * last), p = sp[i], rr = Math.max(w.rad[i], R * 0.6), g = groundAt(p.x, p.z);
    D.emit(p.x + rnd(-rr, rr), g + rr * rnd(0.3, 1.2), p.z + rnd(-rr, rr), windX * 1.5 - fx * sq * 0.5, rnd(1, 3) * sq * 0.5, windZ * 1.5 - fz * sq * 0.5,
      rnd(6, 11), rr * 2, rr * rnd(7, 12), (0.2 + 0.3 * k) * (0.85 + 0.15 * thick), Math.random() < 0.5 ? cDust : cDustDark, 0.4, 0.5);
  }
}

