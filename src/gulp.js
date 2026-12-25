// Surface gulp. A worm deep under the sand comes straight up beneath a spot:
// its mouth breaks the surface, it swallows whatever is standing there, and
// its three lips fold in over the meal. Its body stays buried below. Your
// worm does it with C (player.js); wild worms do it to people, and to a worm
// small enough to eat, you included (rivals.js).
//
// The worm vibrates the sand to swim through it: right over the rising mouth
// the sand turns to quicksand, and anyone standing there is stuck. Further out
// people feel it coming and run. The churned sand is plain to see, so patrols
// and ornithopters spot a worm doing this.
import * as THREE from 'three';
import { groundAt } from './ecology.js';
import { surfaceInfo } from './terrain.js';

export const SURF_CD = 4;        // seconds before your worm can do it again
export const SURF_TOP = 0.8;     // how far the head comes up out of the sand (in worm radii)
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const rnd = (a, b) => a + Math.random() * (b - a);
const cDust = new THREE.Color('#c99a6c'), cDustDark = new THREE.Color('#a8774c');

// Where it comes up: just ahead of the head. Deep enough sand needed for the curl.
export function surfSpot(w, yaw) {
  const x = w.head.x + Math.sin(yaw) * w.R * 2, z = w.head.z + Math.cos(yaw) * w.R * 2;
  const info = surfaceInfo(x, z);
  return info.rock || info.depth < w.R * 4 + 2 ? null : { x, z };
}

// The way up: down and on past the spot, curling round beneath it, then
// straight up, so the body ends up hanging below the mouth (like lurking).
export function risePath(w, x, z, yaw) {
  const R = w.R, g = groundAt(x, z), info = surfaceInfo(x, z);
  const dd = clamp(Math.min(w.len * 0.16, info.depth - R * 2 - 1), R * 2.5, 220);
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  return [
    new THREE.Vector3(x + fx * dd * 0.35, g - dd, z + fz * dd * 0.35),
    new THREE.Vector3(x + fx * dd * 0.08, g - dd * 0.6, z + fz * dd * 0.08),
    new THREE.Vector3(x, g - R * 1.4, z),
    new THREE.Vector3(x, g + R * SURF_TOP, z),
  ];
}
// And back down: straight down a little, then on and level under the sand.
export function sinkPath(w, x, z, yaw) {
  const R = w.R, g = groundAt(x, z), fx = Math.sin(yaw), fz = Math.cos(yaw);
  const deepY = g - R - 0.5 - w.D;
  return [
    new THREE.Vector3(x, g - R * 1.5, z),
    new THREE.Vector3(x + fx * R * 3, deepY - R, z + fz * R * 3),
    new THREE.Vector3(x + fx * R * 7, deepY, z + fz * R * 7),
  ];
}
// Move the head along a path at speed v. True once it's at the end.
export function followPath(h, path, v) {
  while (path.length) {
    const t = path[0], dx = t.x - h.x, dy = t.y - h.y, dz = t.z - h.z, d = Math.hypot(dx, dy, dz);
    if (d <= v) { h.copy(t); v -= d; path.shift(); continue; }
    h.x += (dx / d) * v; h.y += (dy / d) * v; h.z += (dz / d) * v;
    return false;
  }
  return true;
}

// Quicksand over a rising mouth: world.quick, a list of {x, z, r}.
export function addQuick(world, x, z, r) {
  const q = { x, z, r };
  (world.quick || (world.quick = [])).push(q);
  return q;
}
export function dropQuick(world, q) {
  if (q && world.quick) world.quick = world.quick.filter((o) => o !== q);
}
export function quickAt(world, x, z) {
  for (const Q of [world.quick, world.quickNet]) {   // (quickNet: over other players' worms, share.js)
    if (Q) for (const q of Q) if ((x - q.x) ** 2 + (z - q.z) ** 2 < q.r * q.r) return true;
  }
  return false;
}

// The sand round the mouth slumps in and pours down into it; a spray as it breaks out.
export function surfSand(world, x, z, R, dt, burst) {
  const S = world.sand, g = groundAt(x, z);
  if (!S) return;
  const n = burst ? 40 : Math.floor(dt * 30 + Math.random());
  for (let k = 0; k < n; k++) {
    const a = Math.random() * Math.PI * 2, rr = R * rnd(1.1, 2.2), c = Math.cos(a), s = Math.sin(a);
    if (burst) S.emit(x + c * R, g + 0.2, z + s * R, c * rnd(1, 4), rnd(2, 6), s * rnd(1, 4), rnd(0.8, 1.6), R * 0.3, R * 0.8, 0.6, Math.random() < 0.5 ? cDust : cDustDark, 1.5, -6);
    else S.emit(x + c * rr, g + 0.05, z + s * rr, -c * rr * 0.8, -0.2, -s * rr * 0.8, rnd(0.6, 1.1), R * 0.25, R * 0.1, 0.5, cDust, 1);
  }
}

// People nearby feel the sand start to shake and run (or the patrol takes notice).
export function warnNear(world, x, z, r, len) {
  if (world.share) world.share.warn(x, z, r, len);   // (a guest: the host's people feel it)
  const F = world.folk;
  if (F && F.people) for (const p of F.people) {
    if (p.dead || p.state !== 'out' || p.riding || p.onRock || p.mode === 'flee') continue;
    const d = Math.hypot(p.x - x, p.z - z);
    if (d < r && !quickAt(world, p.x, p.z)) p.startFlee(F, { x, z, len });
  }
  const PM = world.patrols;
  if (PM && PM.list) for (const p of PM.list) {
    const c = p.centre();
    if (Math.hypot(c.x - x, c.z - z) < r) { p.alert = true; p.lostT = 0; }
  }
}

// A wild worm's gulp: the people (and patrol) standing over its mouth are gone.
// Returns how many.
export function eatHumans(world, x, z, r, len) {
  let n = 0;
  const F = world.folk;
  if (F && F.people && len >= 8) {
    for (const p of F.people) {
      if (p.dead || p.state !== 'out' || p.riding || p.onRock || (p.inTunnel && p.inTunnel())) continue;
      if (Math.hypot(p.x - x, p.z - z) > r + 0.4) continue;
      p.dead = true; p.state = 'inside'; p.mesh.root.visible = false; p.dispose();
      if (p.outing) p.outing.left(p);
      if (p.home && p.home.people) p.home.people = p.home.people.filter((q) => q !== p);
      if (p.net) world.share.ate(p);
      n++;
    }
    if (n) F.people = F.people.filter((p) => !p.dead);
  }
  const PM = world.patrols;
  if (PM && PM.list) {
    for (const p of PM.list) {
      for (const u of p.units) {
        if (u.gone) continue;
        const truck = typeof u.fire === 'function' && typeof u.drive === 'function', jeep = typeof u.drive === 'function';
        if (jeep && len < (truck ? 50 : 20)) continue;
        if (Math.hypot(u.x - x, u.z - z) > r + (truck ? 4.5 : jeep ? 2.2 : 0.4)) continue;
        n += u.crew || 1; u.dispose();
        if (u.net) world.share.ate(u);
        p.alert = true; p.lostT = 0;
      }
    }
  }
  return n;
}
