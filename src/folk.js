// The sand folk: desert people who live in caves cut into the rock.
//
// Each settlement is a cave at the foot of a cliff (found where a rock mass
// rises steeply out of open sand), with a few people living inside and a
// lookout or two standing on the rock above. Now and then a small party
// walks out onto the sand: to gather, or to plant a thumper, a stake that
// beats the sand in a steady rhythm a worm can feel from kilometres away
// (it shows in your vibration sense, like a working harvester).
//
// The rock is safe for them: worms can't go on it. Out on the sand they
// feel a big worm coming (less so one swimming deep) and run for the nearest
// rock or back into their cave. From 8 m long you can swallow one caught out
// on the sand (a sixth of a level). While you're small (under 4 m), the ones
// with spears come at you and jab you if you stay at the surface near them.
//
// Riding: a party waiting by its thumper may leap onto a worm 30 m or longer
// that charges the thumper. One rider hooks a plate of its armour open, so it
// can't dive (sand would pour in under the plate); the other beats its tail to
// drive it on, fast. They steer it where they want to go. The only way to get
// them off is to run out of strength: then they stop driving it, it stops,
// they slip off, let go of the plate and run for it, and the worn-out worm
// would rather rest than turn on them. They ride wild worms the same way.
//
// Settlements are made (always the same ones: it's all worked out from the
// map) as you come near them and taken away when you're far off.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { surfaceInfo, SEED, BASE } from './terrain.js';
import { groundAt, pocketAt } from './ecology.js';
import { xpNeeded, cruiseSpeed, foodK } from './player.js';
import { quickAt } from './gulp.js';
import { glide, heard } from './share.js';

export const EAT_LEN = 8;        // body length (m) from which you can swallow a person
export const SMALL_LEN = 4;      // under this they'll attack you with spears
export const RIDE_LEN = 30;      // worms this long or longer can be ridden
const RIDE_CHANCE = 0.65;
export const RIDE_GRACE = 20;    // seconds at the start of a ride before you begin to tire        // a worm charging a thumper with a party waiting gets ridden this often
const ropeMat = new THREE.LineBasicMaterial({ color: '#2a2018' });
const CELL = 1100;               // one settlement at most per cell this size
const NEAR = 3000, FAR = 3800;   // settlements are made within NEAR of the camera, dropped past FAR
const MAX_CAVES = 16;
export const CAVE_LEN = 10;      // how far the tunnel runs into the rock
const CAVE_W = 2.2, CAVE_H = 3.4;
const WALK = 1.4, RUN = 4.6;
const THUMP_SENSE = 3000;        // how far you can feel a thumper

const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const angleTo = (a, b) => { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
const cDust = new THREE.Color('#c99a6c');
const r2 = (v) => Math.round(v * 100) / 100;

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0; let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const cellSeed = (cx, cz) => (Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663) ^ Math.imul(SEED + 7, 83492791)) >>> 0;

// ---------------------------------------------------------------- finding a cave site
// A cliff foot: open sand in front, rock rising well above head height behind,
// deep enough into the rock for a tunnel.
// A route over open sand from (x0, z0) to (x1, z1), as world points every
// CELL metres, or null if there is none shorter than maxLen. A* on a coarse grid
// round the two ends; the end cell (a cave mouth, by the rock) always counts as open.
const PCELL = 25;
function sandPath(x0, z0, x1, z1, maxLen = Infinity) {
  const pad = 450, minX = Math.min(x0, x1) - pad, minZ = Math.min(z0, z1) - pad;
  const W = Math.ceil((Math.max(x0, x1) + pad - minX) / PCELL), H = Math.ceil((Math.max(z0, z1) + pad - minZ) / PCELL);
  const cx = (x) => Math.floor((x - minX) / PCELL), cz = (z) => Math.floor((z - minZ) / PCELL);
  const s = cz(z0) * W + cx(x0), g = cz(z1) * W + cx(x1), gx = cx(x1), gz = cz(z1);
  const open = new Int8Array(W * H).fill(-1);   // -1 not yet looked at, 0 blocked, 1 sand
  const isOpen = (i) => {
    if (i === s || i === g) return true;
    if (open[i] < 0) {
      // Open only if the whole cell is sand (centre and four points near its edges): a margin from rock.
      const x = minX + ((i % W) + 0.5) * PCELL, z = minZ + (Math.floor(i / W) + 0.5) * PCELL;
      open[i] = 1;
      for (const [ox, oz] of [[0, 0], [10, 0], [-10, 0], [0, 10], [0, -10]]) { const v = surfaceInfo(x + ox, z + oz); if (v.rock || v.depth < 2) { open[i] = 0; break; } }
      if (open[i] && pocketAt(x, z)) open[i] = 0;
    }
    return open[i] === 1;
  };
  const cost = new Float32Array(W * H).fill(Infinity), from = new Int32Array(W * H).fill(-1);
  const heap = [];   // [f, i], a small binary heap
  const push = (f, i) => { heap.push([f, i]); let k = heap.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
  const hEst = (i) => Math.hypot((i % W) - gx, Math.floor(i / W) - gz) * PCELL;
  cost[s] = 0; push(hEst(s), s);
  let n = 0;
  while (heap.length && n++ < 40000) {
    const [f, i] = pop();
    if (i === g) break;
    if (f > cost[i] + hEst(i) + 0.01) continue;
    if (cost[i] + hEst(i) > maxLen) return null;
    const ix = i % W, iz = Math.floor(i / W);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const jx = ix + dx, jz = iz + dz; if (jx < 0 || jz < 0 || jx >= W || jz >= H) continue;
      const j = jz * W + jx; if (!isOpen(j)) continue;
      if (dx && dz && (!isOpen(iz * W + jx) || !isOpen(jz * W + ix))) continue;   // no cutting rock corners
      const c = cost[i] + (dx && dz ? 1.414 : 1) * PCELL;
      if (c < cost[j]) { cost[j] = c; from[j] = i; push(c + hEst(j), j); }
    }
  }
  if (from[g] < 0 || cost[g] > maxLen) return null;
  const pts = [];
  for (let i = g; i !== s && i >= 0; i = from[i]) pts.push({ x: minX + ((i % W) + 0.5) * PCELL, z: minZ + (Math.floor(i / W) + 0.5) * PCELL });
  pts.reverse(); pts[pts.length - 1] = { x: x1, z: z1 };
  return { pts, len: cost[g] };
}

function findSite(cx, cz) {
  const r = mulberry(cellSeed(cx, cz));
  if (r() > 0.6) return null;
  let rockTries = 0;
  for (let t = 0; t < 40 && rockTries < 5; t++) {
    const x = (cx + r()) * CELL, z = (cz + r()) * CELL;
    if (Math.hypot(x - BASE.x, z - BASE.z) < BASE.r + 600) continue;   // not at the stronghold
    const i0 = surfaceInfo(x, z);
    if (!i0.rock || i0.bed - i0.sand < 8) continue;
    rockTries++;
    let best = null;
    const a0 = r() * Math.PI * 2;
    for (let k = 0; k < 8; k++) {
      const a = a0 + (k * Math.PI) / 4, dx = Math.sin(a), dz = Math.cos(a);
      for (let s = 4; s <= 200; s += 4) {
        const q = surfaceInfo(x + dx * s, z + dz * s);
        if (q.rock) continue;
        // Narrow down the cliff foot (where the rock starts).
        let lo = s - 4, hi = s;
        for (let n = 0; n < 4; n++) { const m = (lo + hi) / 2; if (surfaceInfo(x + dx * m, z + dz * m).rock) lo = m; else hi = m; }
        const fx = x + dx * hi, fz = z + dz * hi;
        const front = surfaceInfo(fx + dx, fz + dz);
        if (front.rock || front.depth < 3) break;
        const base = front.surface;
        // Rock well above the tunnel all the way in, and to both sides.
        const lx = Math.cos(a), lz = -Math.sin(a);
        let ok = true;
        for (const b of [2, 4.5, 7, 10, 13]) {
          for (const l of b > 3 ? [-3, 0, 3] : [0]) {
            const v = surfaceInfo(fx - dx * b + lx * l, fz - dz * b + lz * l);
            if (!v.rock || v.surface < base + (b < 3 ? 3.5 : 5.5)) { ok = false; break; }
          }
          if (!ok) break;
        }
        // Open, fairly level sand in front to walk out on.
        if (ok) for (const o of [12, 30, 60]) {
          const v = surfaceInfo(fx + dx * o, fz + dz * o);
          if (v.rock || Math.abs(v.surface - base) > 4 + o * 0.25) { ok = false; break; }
        }
        if (ok) {
          const drop = surfaceInfo(fx - dx * 13, fz - dz * 13).surface - base;
          const score = Math.min(drop, 30) + r() * 4;
          if (!best || score > best.score) best = { x: fx, z: fz, yaw: a, score };
        }
        break;
      }
    }
    if (best) {
      // Lookout spots: on top of the rock, fairly level, above the cave.
      const tops = [], base = surfaceInfo(best.x + Math.sin(best.yaw), best.z + Math.cos(best.yaw)).surface;
      const dx = Math.sin(best.yaw), dz = Math.cos(best.yaw), lx = Math.cos(best.yaw), lz = -Math.sin(best.yaw);
      for (let n = 0; n < 30 && tops.length < 3; n++) {
        const b = 10 + r() * 40, l = (r() - 0.5) * 50;
        const px = best.x - dx * b + lx * l, pz = best.z - dz * b + lz * l, v = surfaceInfo(px, pz);
        if (!v.rock || v.surface < base + 5) continue;
        const e = 3, s1 = surfaceInfo(px + e, pz).surface, s2 = surfaceInfo(px, pz + e).surface;
        if (Math.abs(s1 - v.surface) > 2.5 || Math.abs(s2 - v.surface) > 2.5) continue;
        if (tops.some((q) => Math.hypot(q.x - px, q.z - pz) < 8)) continue;
        tops.push({ x: px, z: pz });
      }
      best.tops = tops;
      best.pop = 3 + Math.floor(r() * 4);
      return best;
    }
  }
  return null;
}

// ---------------------------------------------------------------- models
const rockMat = new THREE.MeshStandardMaterial({ color: '#7a5640', roughness: 0.95, metalness: 0, flatShading: true });
const darkMat = new THREE.MeshStandardMaterial({ color: '#1d130c', roughness: 1, metalness: 0, side: THREE.BackSide });
const capMat = new THREE.MeshStandardMaterial({ color: '#140d08', roughness: 1, metalness: 0 });
const floorMat = new THREE.MeshStandardMaterial({ color: '#3d2a1d', roughness: 1, metalness: 0 });
const clothMat = new THREE.MeshStandardMaterial({ color: '#6e5038', roughness: 1, metalness: 0, side: THREE.DoubleSide });
const folkMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.05, flatShading: true, side: THREE.DoubleSide });   // double-sided: the hood and robe are open

// Geometry pieces painted one colour each, merged into one mesh.
const tm = new THREE.Matrix4(), tq = new THREE.Quaternion(), te = new THREE.Euler(), tp = new THREE.Vector3(), ts = new THREE.Vector3();
function paint(list, geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const n of Object.keys(g.attributes)) if (n !== 'position' && n !== 'normal') g.deleteAttribute(n);
  g.applyMatrix4(tm.compose(tp.set(x, y, z), tq.setFromEuler(te.set(rx, ry, rz)), ts.set(sx, sy, sz)));
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  list.push(g);
}

const CLOAK = ['#8a6a4c', '#766050', '#987858', '#6d5846'], SUIT = '#574a3e', MASK = '#2a2420', BOOT = '#2e2721', STRAP = '#3a2c20';
const SKINS = ['#a87858', '#8c5f43', '#6e4a34'];
const HIP = 0.9;                       // hip height: legs pivot here, and the upper body bends here
const SHOULDER = [0.215, 1.4];         // shoulder (x, y) where the arms hang from
// Upper body (pelvis up, head and robe), built standing on the ground and
// then moved so it pivots at the hips.
function bodyGeometry(cloak, skin) {
  const L = [], dark = new THREE.Color(cloak).multiplyScalar(0.72);
  paint(L, new THREE.CylinderGeometry(0.155, 0.165, 0.2, 10), SUIT, 0, 0.96, 0, 0, 0, 0, 1, 1, 0.8);            // pelvis
  paint(L, new THREE.CylinderGeometry(0.2, 0.15, 0.48, 10), SUIT, 0, 1.2, 0, 0, 0, 0, 1, 1, 0.72);              // torso: broad shoulders, narrower waist
  for (const s of [-1, 1]) paint(L, new THREE.SphereGeometry(0.075, 8, 6), SUIT, s * 0.2, 1.39, 0);             // shoulders
  paint(L, new THREE.BoxGeometry(0.07, 0.62, 0.025), dark, 0, 1.2, 0.112, 0, 0, 0.62);                          // sash across the chest
  paint(L, new THREE.CylinderGeometry(0.163, 0.163, 0.07, 10), STRAP, 0, 1.0, 0, 0, 0, 0, 1, 1, 0.8);            // belt
  for (const s of [-1, 1]) paint(L, new THREE.BoxGeometry(0.08, 0.09, 0.05), STRAP, s * 0.08, 0.97, 0.12);       // pouches
  paint(L, new THREE.CylinderGeometry(0.04, 0.04, 0.17, 8), '#5b4a39', 0.17, 0.95, -0.05);                      // water flask
  paint(L, new THREE.BoxGeometry(0.11, 0.09, 0.05), STRAP, -0.08, 1.31, 0.11);                                  // chest pouch the mask hose runs to
  // Robe: open at the front so the legs show; a cloak down the back.
  paint(L, new THREE.CylinderGeometry(0.175, 0.31, 0.62, 14, 1, true, 0.75, Math.PI * 2 - 1.5), cloak, 0, 0.72, 0, 0, 0, 0, 1, 1, 0.85);
  paint(L, new THREE.BoxGeometry(0.42, 1.08, 0.04), cloak, 0, 0.92, -0.17, 0.07);
  for (const s of [-1, 1]) paint(L, new THREE.BoxGeometry(0.16, 0.95, 0.035), cloak, s * 0.2, 0.95, -0.09, 0.05, s * 1.1, 0);
  // Head: face, eyes and nose inside an open hood; the hood's cloth drapes over the neck.
  paint(L, new THREE.CylinderGeometry(0.165, 0.075, 0.17, 10), cloak, 0, 1.475, -0.025, 0, 0, 0, 1, 1, 0.8);       // hood's drape over neck and shoulders
  paint(L, new THREE.SphereGeometry(0.098, 10, 8), skin, 0, 1.635, 0.02, 0, 0, 0, 0.88, 1.12, 1);                // face
  for (const s of [-1, 1]) paint(L, new THREE.SphereGeometry(0.016, 6, 4), '#14100c', s * 0.034, 1.655, 0.105);  // eyes
  paint(L, new THREE.BoxGeometry(0.11, 0.022, 0.03), dark, 0, 1.685, 0.1);                                       // brow shadow / headband
  paint(L, new THREE.BoxGeometry(0.025, 0.04, 0.03), skin, 0, 1.625, 0.115);                                     // nose
  paint(L, new THREE.SphereGeometry(0.128, 12, 8, Math.PI / 2 + 0.85, Math.PI * 2 - 1.7), cloak, 0, 1.655, -0.015, 0, 0, 0, 1, 1.1, 1.08);   // hood, open at the front
  // Breathing mask over mouth and nose, with a hose down to the chest pouch.
  paint(L, new THREE.CylinderGeometry(0.06, 0.055, 0.075, 8, 1, false, -1.3, 2.6), MASK, 0, 1.585, 0.035, 0, 0, 0, 1, 1, 1.25);
  paint(L, new THREE.CylinderGeometry(0.012, 0.012, 0.25, 5), MASK, -0.05, 1.45, 0.12, 0.15, 0, -0.25);
  const g = mergeGeometries(L); g.translate(0, -HIP, 0);
  return g;
}
// One arm: the upper arm (pivots at the shoulder) and the forearm with its
// hand (pivots at the elbow, 0.29 m down).
function armGeometry(skin) {
  const up = [], fore = [];
  paint(up, new THREE.CylinderGeometry(0.055, 0.048, 0.3, 7), SUIT, 0, -0.145, 0);
  paint(fore, new THREE.CylinderGeometry(0.046, 0.038, 0.26, 7), SUIT, 0, -0.13, 0);
  paint(fore, new THREE.CylinderGeometry(0.05, 0.05, 0.05, 7), STRAP, 0, -0.24, 0);                 // cuff
  paint(fore, new THREE.SphereGeometry(0.045, 7, 5), skin, 0, -0.3, 0.005, 0, 0, 0, 0.75, 1.25, 0.6); // hand
  return { upper: mergeGeometries(up), fore: mergeGeometries(fore) };
}
// One leg: thigh (pivots at the hip) and shin with its boot (pivots at the knee, 0.44 m down).
function legGeometry() {
  const th = [], sh = [];
  paint(th, new THREE.CylinderGeometry(0.078, 0.06, 0.44, 7), SUIT, 0, -0.22, 0);
  paint(sh, new THREE.CylinderGeometry(0.057, 0.046, 0.38, 7), SUIT, 0, -0.19, 0);
  paint(sh, new THREE.CylinderGeometry(0.062, 0.062, 0.09, 7), STRAP, 0, -0.3, 0);                  // boot wrapping
  paint(sh, new THREE.BoxGeometry(0.1, 0.09, 0.24), BOOT, 0, -0.415, 0.045);                        // boot
  return { thigh: mergeGeometries(th), shin: mergeGeometries(sh) };
}
function spearGeometry() {
  const L = [];
  paint(L, new THREE.CylinderGeometry(0.016, 0.016, 2.2, 5), '#4a3828', 0, 0.6, 0);
  paint(L, new THREE.ConeGeometry(0.035, 0.2, 5), '#9a9488', 0, 1.8, 0);
  return mergeGeometries(L);
}
function thumperParts() {
  const post = [], striker = [];
  paint(post, new THREE.CylinderGeometry(0.05, 0.06, 1.5, 6), '#3a3128', 0, 0.35, 0);       // stake (0.4 m in the sand)
  paint(post, new THREE.CylinderGeometry(0.16, 0.18, 0.08, 8), '#5a5147', 0, 0.22, 0);      // anvil collar
  paint(post, new THREE.CylinderGeometry(0.09, 0.09, 0.06, 8), '#6b6257', 0, 1.1, 0);       // spring cap
  paint(post, new THREE.BoxGeometry(0.02, 0.32, 0.22), '#8c5a32', 0.0, 1.0, 0.12);           // a strip of cloth
  paint(striker, new THREE.CylinderGeometry(0.13, 0.13, 0.26, 8), '#57504a', 0, 0.13, 0);  // the weight that falls
  return { post: mergeGeometries(post), striker: mergeGeometries(striker) };
}

function caveMesh(s) {
  const g = new THREE.Group();
  g.position.set(s.x, s.y, s.z); g.rotation.y = s.yaw;
  // Half-tube into the rock (local -z is into the cliff): dark inside, rock outside.
  const tube = new THREE.CylinderGeometry(CAVE_W, CAVE_W, CAVE_LEN, 18, 1, true, -Math.PI / 2, Math.PI);
  tube.rotateX(-Math.PI / 2); tube.scale(1, CAVE_H / CAVE_W, 1); tube.translate(0, 0, -CAVE_LEN / 2 + 0.2);
  g.add(new THREE.Mesh(tube, darkMat));
  g.add(new THREE.Mesh(tube, rockMat));
  const cap = new THREE.CircleGeometry(CAVE_W, 18, 0, Math.PI); cap.scale(1, CAVE_H / CAVE_W, 1);
  const capM = new THREE.Mesh(cap, capMat); capM.position.z = -CAVE_LEN + 0.25; g.add(capM);
  const floor = new THREE.PlaneGeometry(CAVE_W * 2, CAVE_LEN); floor.rotateX(-Math.PI / 2); floor.translate(0, 0.03, -CAVE_LEN / 2 + 0.2);
  g.add(new THREE.Mesh(floor, floorMat));
  // Rough stone round the mouth and a heavy lintel over it.
  const r = mulberry(cellSeed(Math.round(s.x), Math.round(s.z)));
  const L = [];
  for (let k = 0; k <= 8; k++) {
    const th = (k / 8) * Math.PI, rr = 0.6 + r() * 0.55;
    const geo = new THREE.DodecahedronGeometry(1, 0);
    L.push((geo.index ? geo.toNonIndexed() : geo).applyMatrix4(tm.compose(tp.set(Math.cos(th) * (CAVE_W + 0.5), Math.sin(th) * (CAVE_H + 0.45), 0.1 - r() * 0.5),
      tq.setFromEuler(te.set(r() * 3, r() * 3, r() * 3)), ts.set(rr, rr * (0.7 + r() * 0.5), rr))));
  }
  L.push(new THREE.BoxGeometry(CAVE_W * 2 + 2.4, 1.1, 2.6).toNonIndexed().translate(0, CAVE_H + 0.75, -0.9));
  for (const geo of L) { geo.deleteAttribute('uv'); }
  const frame = mergeGeometries(L); frame.computeVertexNormals();
  g.add(new THREE.Mesh(frame, rockMat));
  // A cloth hung across part of the opening, and a couple of jars outside.
  const cl = new THREE.Mesh(new THREE.PlaneGeometry(1.7, CAVE_H * 0.82), clothMat);
  cl.position.set(-1.0, CAVE_H * 0.41, -1.4); g.add(cl);
  const jars = [];
  paint(jars, new THREE.CylinderGeometry(0.22, 0.17, 0.55, 8), '#8a5d3b', CAVE_W + 0.9, 0.27, 0.9);
  paint(jars, new THREE.CylinderGeometry(0.17, 0.14, 0.42, 8), '#7a5034', CAVE_W + 1.4, 0.21, 1.3);
  g.add(new THREE.Mesh(mergeGeometries(jars), folkMat));
  return g;
}

// ---------------------------------------------------------------- people
const tally = (P, k, n = 1) => { const s = P.stats || (P.stats = {}); s[k] = (s[k] || 0) + n; };   // life record (main.js cards)
class Person {
  constructor(folk, home, lookout) {
    this.folk = folk; this.home = home; this.lookout = lookout;
    this.spear = lookout || Math.random() < 0.6;
    if (home) { this.x = home.inX; this.z = home.inZ; this.y = home.y; this.yaw = home.yaw; } else this.x = this.z = this.y = this.yaw = 0;   // (no home: another game's, netHear)
    this.state = 'inside';     // inside (hidden in the cave) | out
    this.mode = null;          // null (following its plan) | flee | attack
    this.plan = []; this.onRock = true; this.senseT = Math.random() * 0.3;
    this.ph = Math.random() * 6; this.moving = 0; this.crouch = 0; this.jab = 0; this.jabT = 0;
    const m = folk.parts, root = new THREE.Group(), sk = Math.floor(Math.random() * SKINS.length);
    const upper = new THREE.Group(); upper.position.y = HIP; root.add(upper);
    upper.add(new THREE.Mesh(m.body[Math.floor(Math.random() * CLOAK.length) * SKINS.length + sk], folkMat));
    // Legs: thigh and shin (bending at the knee). Index 0 is the left (-x).
    const legs = [-1, 1].map((s) => {
      const hip = new THREE.Group(); hip.position.set(s * 0.092, HIP, 0); root.add(hip);
      hip.add(new THREE.Mesh(m.leg.thigh, folkMat));
      const knee = new THREE.Group(); knee.position.y = -0.44; hip.add(knee);
      knee.add(new THREE.Mesh(m.leg.shin, folkMat));
      return { hip, knee };
    });
    // Arms: upper arm and forearm (bending at the elbow).
    const arms = [-1, 1].map((s) => {
      const sh = new THREE.Group(); sh.position.set(s * SHOULDER[0], SHOULDER[1] - HIP, 0); upper.add(sh);
      sh.add(new THREE.Mesh(m.arm[sk].upper, folkMat));
      const el = new THREE.Group(); el.position.y = -0.29; sh.add(el);
      el.add(new THREE.Mesh(m.arm[sk].fore, folkMat));
      return { sh, el };
    });
    let spear = null;
    if (this.spear) { spear = new THREE.Group(); spear.position.set(0, -0.3, 0.01); spear.add(new THREE.Mesh(m.spear, folkMat)); arms[1].el.add(spear); }   // in the right hand
    const sc = rnd(0.9, 1.07); root.scale.setScalar(sc);
    root.visible = false;
    folk.group.add(root);
    this.mesh = { root, upper, legs, arms, spear };
  }

  dispose() { this.folk.group.remove(this.mesh.root); }
  setSpear(on) {
    if (on === !!this.mesh.spear) { this.spear = on; return; }
    this.spear = on;
    if (on) { const g = this.mesh.spear = new THREE.Group(); g.position.set(0, -0.3, 0.01); g.add(new THREE.Mesh(this.folk.parts.spear, folkMat)); this.mesh.arms[1].el.add(g); }
    else { this.mesh.arms[1].el.remove(this.mesh.spear); this.mesh.spear = null; }
  }

  // ---- multiplayer (share.js): someone another player's game runs
  // [uid, x, y, z, yaw, flags, crouch, home key, worm ridden]
  // flags: 1 spear, 2 lookout, 4 out of a worm's reach, 8 attacking, 16 a jab, 32 riding, 64 …with the hooks
  netState(uid) {
    const jab = this.jab > 0.5 && !this.riding ? 16 : 0, R = this.riding;
    const f = (this.spear ? 1 : 0) | (this.lookout ? 2 : 0) | (this.onRock || this.inTunnel() ? 4 : 0) | (this.mode === 'attack' ? 8 : 0) | jab | (R ? 32 : 0) | (R && this.rideRole === 'hook' ? 64 : 0);
    return [uid(this), r2(this.x), r2(this.y), r2(this.z), r2(this.yaw), f, r2(this.crouch), this.home ? this.home.key : '', R ? (R.player ? 'me' : uid(R.who)) : 0];
  }
  netHear(e, from) {
    const first = !this.net, f = e[5];
    this.from = from; this.net = heard(this.net, e[1], e[2], e[3]); this.net.yaw = e[4]; this.net.crouch = clamp(e[6], 0, 1);
    this.state = 'out'; this.onRock = !!(f & 4); this.mode = f & 8 ? 'attack' : null; if (f & 16 && this.jab <= 0) this.jab = 1;
    this.home = this.folk.homes.get(e[7]) || null;
    this.riding = f & 32 ? { net: true, on: e[8] === 'me' ? { player: from } : { uid: e[8] } } : null; this.rideRole = f & 64 ? 'hook' : 'tail';
    if (first) { this.x = e[1]; this.y = e[2]; this.z = e[3]; this.yaw = e[4]; }
  }
  netFollow(dt, F) {
    const n = this.net, R = this.riding;
    this.jab = Math.max(0, this.jab - dt * 3); this.lean = 0;
    // On a worm's back: just where the riders sit on it, here.
    let w = null;
    if (R) {
      if (R.on.player) { const T = F.world.share && F.world.share.target(R.on.player); w = T && T.worm; }
      else { const r = F.world.rivals && F.world.rivals.list.find((q) => q.uid === R.on.uid && !q.removed); w = r && r.worm; }
    }
    if (w && w.spine && w.rad) {
      const sp = w.spine, i = Math.round((this.rideRole === 'hook' ? 0.1 : 0.78) * (sp.length - 1)), a = sp[Math.max(0, i - 1)], b = sp[Math.min(sp.length - 1, i + 1)];
      this.x = sp[i].x; this.z = sp[i].z; this.y = sp[i].y + w.rad[i] * 0.95; this.yaw = Math.atan2(a.x - b.x, a.z - b.z);
      this.moving = 0; this.crouch = 0.3; this.lean = this.rideRole === 'hook' ? -0.4 : 0.15;
      if (this.rideRole === 'tail' && this.jab <= 0 && Math.random() < dt) this.jab = 1;
    } else {
      glide(this, n, dt);
      this.yaw += angleTo(this.yaw, n.yaw) * Math.min(1, dt * 8);
      this.crouch += (n.crouch - this.crouch) * Math.min(1, dt * 6);
      const v = Math.hypot(n.vx, n.vz); this.moving = v < 0.3 ? 0 : v > 2.6 ? RUN : WALK;
    }
    this.pose(dt);
  }

  inTunnel() {
    if (this.net) return false;   // (onRock says it)
    const h = this.home, dx = this.x - h.x, dz = this.z - h.z;
    const along = dx * Math.sin(h.yaw) + dz * Math.cos(h.yaw), lat = dx * Math.cos(h.yaw) - dz * Math.sin(h.yaw);
    return along < 0.4 && along > -CAVE_LEN && Math.abs(lat) < CAVE_W;
  }
  groundY() {
    const h = this.home, dx = this.x - h.x, dz = this.z - h.z;
    const along = dx * Math.sin(h.yaw) + dz * Math.cos(h.yaw), lat = dx * Math.cos(h.yaw) - dz * Math.sin(h.yaw);
    if (Math.abs(lat) < CAVE_W && along < 1.5 && along > -CAVE_LEN) {
      if (along <= 0) return h.y;
      return h.y + (groundAt(this.x, this.z) - h.y) * clamp(along / 1.5, 0, 1);
    }
    return groundAt(this.x, this.z);
  }

  // Out of the cave, a step inside the mouth.
  emerge() {
    this.state = 'out'; this.wentOut = true; this.x = this.home.inX; this.z = this.home.inZ; this.yaw = this.home.yaw;
    this.mesh.root.visible = true; this.home.inside--;
  }
  hide() { this.state = 'inside'; this.mode = null; this.plan = []; this.mesh.root.visible = false; this.home.inside++; this.abortGo = false; }
  goHome(run = false) {
    const h = this.home, v = run ? RUN : WALK;
    this.plan = [{ k: 'go', x: h.frontX, z: h.frontZ, v }, { k: 'go', x: h.inX, z: h.inZ, v }, { k: 'hide' }];
  }

  update(dt, F) {
    if (this.net) { this.netFollow(dt, F); return; }
    if (this.riding) { this.jab = Math.max(0, this.jab - dt * 3); this.pose(dt); return; }   // on a worm's back: the ride places them
    if (this.state === 'inside') { if (this.plan.length) this.follow(dt, F); return; }   // waiting to come out
    // Their party broke up (someone ran from a worm): everyone hurries home.
    if (this.outing && this.outing.aborted && !this.mode && !this.abortGo) { this.abortGo = true; this.goHome(true); }
    this.senseT -= dt;
    if (this.senseT <= 0) {
      this.senseT = 0.25 + Math.random() * 0.1;
      this.onRock = this.inTunnel() || surfaceInfo(this.x, this.z).rock;
      this.sense(F);
    }
    this.moving = 0;
    // Over a worm's rising mouth the sand turns to quicksand (gulp.js): they sink in and can't get out.
    if (!this.onRock && quickAt(F.world, this.x, this.z)) {
      this.sinkT = (this.sinkT || 0) + dt; this.crouch = 1;
      this.y = this.groundY() - Math.min(0.9, this.sinkT * 0.6);
      this.pose(dt);
      return;
    }
    this.sinkT = 0;
    if (this.mode === 'flee') this.flee(dt);
    else if (this.mode === 'attack') this.attack(dt, F);
    else this.follow(dt, F);
    this.jabT -= dt; this.jab = Math.max(0, this.jab - dt * 3);
    this.y = this.groundY();
    this.pose(dt);
  }

  // Feeling for worms through the sand. On the rock they're safe.
  sense(F) {
    if (this.mode === 'flee') return;
    let flee = null, attack = null;
    const vis = F.world.weather ? F.world.weather.vis(this.x, this.z) : 1;   // in a sandstorm they notice a worm only close by
    for (const th of F.threats) {
      const d = Math.hypot(th.x - this.x, th.z - this.z) / vis;
      if (th.len >= EAT_LEN) {
        // Waiting by their thumper for a worm big enough to ride: that's what they called it for.
        const o = this.outing;
        // (They still jump clear of one about to swallow them.)
        if (th.len >= RIDE_LEN && o && o.kind === 'thumper' && !o.aborted && o.thumper && o.thumper.on && !o.thumper.removed && d > th.len / 30 + 8) continue;
        if (!this.onRock && d < Math.min(500, 25 + 4 * th.len) * (th.deep ? 0.35 : 1)) flee = th;
      } else if (th.player && !th.deep && !th.air) {
        if (th.len < SMALL_LEN) { if (this.spear && d < 35 && !this.lookout) attack = th; }
        else if (!this.onRock && d < 10 + th.len) flee = th;
      }
    }
    if (flee) this.startFlee(F, flee);
    else if (attack && this.mode !== 'attack') { this.prey = attack.who; this.resume = this.plan; this.mode = 'attack'; }
  }

  startFlee(F, th) {
    if (this.net) return;   // (their own game decides)
    this.mode = 'flee'; this.fleeFrom = th; this.crouch = 0;
    const h = this.home;
    if (this.outing) this.outing.aborted = true;
    if (Math.hypot(this.x - h.frontX, this.z - h.frontZ) < 120) { this.fleeTo = { x: h.inX, z: h.inZ, cave: true }; return; }
    this.fleeTo = F.nearestRock(this.x, this.z) || { x: h.inX, z: h.inZ, cave: true };
  }
  // Running for safety, they keep clear of the worm's whole body, not just its
  // head: heading into it, they turn along it instead (user, 2026-12-21).
  dodge(tx, tz) {
    const w = this.fleeFrom && this.fleeFrom.w;
    if (!w || !w.spine || w.removed) return null;
    let b = null, bd = Infinity, br = 0, bk = 0;
    const n = w.spine.length;
    for (let k = 0; k < n; k += 2) {
      const q = w.spine[k], d = Math.hypot(q.x - this.x, q.z - this.z);
      if (d < bd) { bd = d; b = q; br = w.rad ? w.rad[k] : w.R; bk = k; }
    }
    if (!b || bd > br * 1.5 + 8) return null;
    let ax = (this.x - b.x) / Math.max(bd, 1e-3), az = (this.z - b.z) / Math.max(bd, 1e-3);
    const dl = Math.hypot(tx - this.x, tz - this.z) || 1;
    let dx = (tx - this.x) / dl, dz = (tz - this.z) / dl;
    const into = -(dx * ax + dz * az);
    if (into <= 0) return null;   // already heading away from it
    // Round the nearer end of the body (head or tail), keeping a little off it.
    const head = bk < n / 2, e = w.spine[head ? 0 : n - 1], f = w.spine[head ? Math.min(8, n - 1) : Math.max(0, n - 9)];
    const el = Math.hypot(e.x - f.x, e.z - f.z) || 1;   // along the body, out past that end
    dx += ax * (into + 0.4) + (e.x - f.x) / el * into; dz += az * (into + 0.4) + (e.z - f.z) / el * into;
    const l = Math.hypot(dx, dz) || 1;
    return { x: this.x + dx / l * 10, z: this.z + dz / l * 10 };
  }
  flee(dt) {
    const t = this.fleeTo;
    if (t.cave !== 'in' && !this.inTunnel()) {
      const av = this.dodge(t.cave === true ? this.home.frontX : t.x, t.cave === true ? this.home.frontZ : t.z);
      if (av) { this.step(av.x, av.z, RUN, dt); return; }
    }
    // Into the cave: to the mouth first, then inside.
    if (t.cave === true) { if (this.inTunnel() || this.step(this.home.frontX, this.home.frontZ, RUN, dt, 1.5)) t.cave = 'in'; return; }
    if (this.step(t.x, t.z, RUN, dt)) {
      if (t.cave) { this.hide(); return; }
      // Safe on the rock: watch the sand a while, then go home.
      this.mode = null;
      const th = this.fleeFrom, face = Math.atan2(th.x - this.x, th.z - this.z);
      this.plan = [{ k: 'wait', t: rnd(15, 30), face }];
      if (this.outing) { this.outing.left(this); this.outing = null; }
      this.plan.push({ k: 'home' });
    }
  }

  // Small worm at the surface: run at it and jab with the spear.
  attack(dt, F) {
    const P = this.prey && (this.prey.netId ? this.prey.worm : true) ? this.prey : F.player, w = P.worm;   // you, or another player
    const stop = () => { this.mode = null; this.plan = this.resume && this.resume.length ? this.resume : [{ k: 'home' }]; this.resume = null; };
    if (P.stage !== 'worm' || !w || P.deep || P.air || w.len >= SMALL_LEN) { stop(); return; }
    const d = Math.hypot(w.head.x - this.x, w.head.z - this.z);
    if (d > 50) { stop(); return; }
    const reach = w.R + 1.5;
    if (d > reach) { this.step(w.head.x, w.head.z, RUN, dt, reach * 0.8); return; }
    this.yaw += clamp(angleTo(this.yaw, Math.atan2(w.head.x - this.x, w.head.z - this.z)), -8 * dt, 8 * dt);
    if (this.jabT <= 0) {
      this.jabT = rnd(1.1, 1.6); this.jab = 1;
      F.spearHit(this);
    }
  }

  // Working through the plan, one step at a time.
  follow(dt, F) {
    const s = this.plan[0];
    if (!s) { this.crouch += (0 - this.crouch) * Math.min(1, dt * 3); return; }
    let done = false;
    switch (s.k) {
      case 'go': done = this.step(s.x, s.z, s.v || WALK, dt); this.crouch += (0 - this.crouch) * Math.min(1, dt * 4); break;
      case 'wait':
        s.t -= dt; done = s.t <= 0;
        this.crouch += ((s.crouch ? 1 : 0) - this.crouch) * Math.min(1, dt * 3);
        if (s.face !== undefined) this.yaw += clamp(angleTo(this.yaw, s.face), -2 * dt, 2 * dt);
        else if (Math.random() < dt * 0.15) s.face = this.yaw + rnd(-1.2, 1.2);
        break;
      case 'until': done = s.f(); this.crouch += ((s.crouch ? 1 : 0) - this.crouch) * Math.min(1, dt * 3); break;
      case 'call': s.f(this); done = true; break;
      case 'hide': this.hide(); return;
      case 'home': this.goHome(); return;
      case 'delay': s.t -= dt; done = s.t <= 0; break;
      case 'emerge': this.emerge(); done = true; break;
    }
    if (done && this.plan[0] === s) this.plan.shift();
  }

  step(tx, tz, v, dt, near = 0.4) {
    const dx = tx - this.x, dz = tz - this.z, d = Math.hypot(dx, dz);
    if (d < near) return true;
    const s = Math.min(d, v * dt);
    this.x += (dx / d) * s; this.z += (dz / d) * s;
    this.yaw += clamp(angleTo(this.yaw, Math.atan2(dx, dz)), -7 * dt, 7 * dt);
    this.moving = v;
    return false;
  }

  pose(dt) {
    const m = this.mesh, r = m.root;
    r.position.set(this.x, this.y, this.z); r.rotation.y = this.yaw;
    const run = this.moving > WALK * 1.5, walking = this.moving > 0;
    if (walking) this.ph += dt * (run ? 11 : 6.5);
    const amp = walking ? (run ? 0.8 : 0.45) : 0, sw = Math.sin(this.ph) * amp;
    // Crouching: the hips drop, thighs tip forward and knees bend so the feet stay put.
    const c = this.crouch, drop = c * 0.36;
    const bend = Math.acos(clamp((HIP - drop) / HIP, -1, 1));
    for (let i = 0; i < 2; i++) {
      const s = i ? -sw : sw, l = m.legs[i];
      // A leg swinging forward lifts its foot: the knee bends most as it comes through.
      const lift = walking ? Math.max(0, Math.sin(this.ph + (i ? Math.PI : 0) + 1.2)) * (run ? 1.1 : 0.55) : 0;
      l.hip.position.y = HIP - drop;
      l.hip.rotation.x = s - bend - lift * 0.25;
      l.knee.rotation.x = bend * 2 + lift + (walking ? 0.08 : 0);
    }
    m.upper.position.y = HIP - drop + (walking ? Math.abs(Math.cos(this.ph)) * (run ? 0.05 : 0.025) : 0);
    m.upper.rotation.x = (run ? 0.25 : walking ? 0.06 : 0) + c * 0.5 + (this.lean || 0);
    // Arms swing against the legs; elbows bend more when running.
    const [aL, aR] = m.arms, elb = run ? -1.1 : walking ? -0.3 : -0.12;
    aL.sh.rotation.set(-sw * 0.9 - c * 0.4, 0, -0.09); aL.el.rotation.x = elb - c * 0.5;
    aR.sh.rotation.set(sw * 0.9 - c * 0.4, 0, 0.09); aR.el.rotation.x = elb - c * 0.5;
    const j = this.jab > 0 ? Math.sin(Math.min(1, this.jab) * Math.PI) : 0;
    if (this.riding && this.rideRole === 'hook') {
      // Both hands forward on the ropes, leaning back against them.
      aL.sh.rotation.set(-1.25, 0, -0.15); aL.el.rotation.x = -0.25;
      aR.sh.rotation.set(-1.25, 0, 0.15); aR.el.rotation.x = -0.25;
    }
    if (m.spear) {
      let tilt;
      if (this.riding && this.rideRole === 'tail') {
        // Raised high, then driven down into the tail.
        aR.sh.rotation.x = -2.3 + j * 1.5; aR.el.rotation.x = -0.4; tilt = -2.6 + j * 0.9;
      } else if (this.mode === 'attack') {
        // Levelled at the worm; a jab thrusts it forward.
        aR.sh.rotation.x = -1.0 - j * 0.45; aR.el.rotation.x = -0.6 + j * 0.55; tilt = 1.45;
      } else {
        // Carried upright in the right hand.
        aR.sh.rotation.x = run ? -0.35 : -0.2 + sw * 0.25; aR.el.rotation.x = -1.0; tilt = run ? 0.5 : 0.1;
        if (c > 0.2) { aR.sh.rotation.x = -0.6; tilt = 0.2; }
      }
      m.spear.rotation.x = tilt - (aR.sh.rotation.x + aR.el.rotation.x + m.upper.rotation.x);
    }
  }
}

// ---------------------------------------------------------------- thumpers
class Thumper {
  constructor(folk, x, z, outing) {
    this.folk = folk; this.x = x; this.z = z; this.outing = outing;
    this.y = groundAt(x, z);
    this.life = rnd(110, 170); this.t = 0; this.on = true; this.ph = Math.random(); this.spentT = 0;
    const g = new THREE.Group();
    g.add(new THREE.Mesh(folk.parts.thumper.post, folkMat));
    this.striker = new THREE.Mesh(folk.parts.thumper.striker, folkMat); g.add(this.striker);
    g.position.set(x, this.y - 0.1, z); g.rotation.y = Math.random() * 6.28;
    folk.group.add(g); this.mesh = g;
  }
  dispose() { this.folk.group.remove(this.mesh); this.removed = true; }
  update(dt, view) {
    if (this.net) this.t = 0;   // (its own game says when it runs down)
    this.y = groundAt(this.x, this.z); this.mesh.position.y = this.y - 0.1;
    this.mesh.visible = Math.hypot(this.x - view.x, this.z - view.z) < 900 && view.dist < 1500;
    if (!this.on) { this.spentT += dt; this.striker.position.y = 0.26; return; }
    this.t += dt;
    if (this.t > this.life) { this.on = false; return; }
    // Slowly wound up, then dropped: thump… thump… thump…
    const P = 1.15, prev = this.ph;
    this.ph = (this.ph + dt / P) % 1;
    const c = this.ph;
    if (prev < 0.86 && c >= 0.86) {   // the striker lands: a beat you hear from a long way off
      const W = this.folk.world, pl = W.player, d = pl && pl.placed ? Math.hypot(pl.x - this.x, pl.z - this.z) : 1e9;
      if (W.sfx && d < 3000) W.sfx.play('thump', Math.pow(1 - d / 3000, 1.5));
    }
    this.striker.position.y = c < 0.78 ? 0.26 + 0.6 * (c / 0.78) : c < 0.86 ? 0.86 - 0.6 * ((c - 0.78) / 0.08) : 0.26;
    if (prev < 0.86 && c >= 0.86 && this.mesh.visible) {
      const S = this.folk.world.sand;
      for (let k = 0; k < 7; k++) {
        const a = Math.random() * 6.28, v = rnd(0.6, 1.4);
        S.emit(this.x + Math.cos(a) * 0.2, this.y + 0.03, this.z + Math.sin(a) * 0.2, Math.cos(a) * v, rnd(0.3, 0.8), Math.sin(a) * v, rnd(0.4, 0.8), 0.05, 0.25, 0.5, cDust, 2, -4);
      }
    }
  }
}

// ---------------------------------------------------------------- settlements and the manager
export class SandFolk {
  constructor(world, uCaves) {
    this.world = world; this.uCaves = uCaves;
    this.group = new THREE.Group(); world.scene.add(this.group);
    this.parts = { body: CLOAK.flatMap((c) => SKINS.map((k) => bodyGeometry(c, k))), arm: SKINS.map(armGeometry), leg: legGeometry(), spear: spearGeometry(), thumper: thumperParts() };
    this.sites = new Map();      // cell key -> site or null (worked out once)
    this.homes = new Map();      // cell key -> settlement (only near you)
    this.queue = []; this.checkT = 0;
    this.people = []; this.thumpers = []; this.threats = [];
    this.eaten = 0; this.spearMsgT = 0;
    this.rides = [];
  }

  // Nearest rock to stand on (a few metres in from its edge).
  nearestRock(x, z) {
    for (let r = 8; r <= 260; r += 8) {
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2, px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r;
        if (surfaceInfo(px, pz).rock) {
          const qx = x + Math.sin(a) * (r + 4), qz = z + Math.cos(a) * (r + 4);
          return surfaceInfo(qx, qz).rock ? { x: qx, z: qz } : { x: px, z: pz };
        }
      }
    }
    return null;
  }

  makeHome(key, site) {
    const dx = Math.sin(site.yaw), dz = Math.cos(site.yaw);
    const y = groundAt(site.x + dx * 1.2, site.z + dz * 1.2);   // the ground as drawn, just outside
    const h = {
      key, x: site.x, z: site.z, y, yaw: site.yaw, tops: site.tops,
      inX: site.x - dx * (CAVE_LEN - 2.5), inZ: site.z - dz * (CAVE_LEN - 2.5),
      frontX: site.x + dx * 3, frontZ: site.z + dz * 3,
      inside: 0, people: [], outing: null, outT: rnd(10, 60),
    };
    h.mesh = caveMesh(h); this.group.add(h.mesh);
    if (this.world.share && this.world.share.guest) return h;   // the host's game has the people
    for (let i = 0; i < site.pop; i++) { const p = new Person(this, h, false); h.people.push(p); this.people.push(p); h.inside++; }
    // A couple wander out in front of the cave.
    for (const p of h.people.slice(0, 1 + Math.floor(Math.random() * 2))) {
      p.emerge(); this.loiter(p, true);
    }
    for (const t of site.tops.slice(0, 2)) {
      const p = new Person(this, h, true); h.people.push(p); this.people.push(p);
      p.state = 'out'; p.mesh.root.visible = true; p.x = t.x; p.z = t.z; p.yaw = site.yaw + rnd(-0.6, 0.6); p.onRock = true;
      this.lookoutPlan(p);
    }
    return h;
  }
  dropHome(h) {
    this.group.remove(h.mesh);
    h.mesh.traverse((o) => { if (o.geometry && !Object.values(this.parts).includes(o.geometry)) o.geometry.dispose(); });
    // Anyone out riding a worm stays (they're far from home); they're let go once out of sight.
    for (const p of h.people) if (!p.riding) p.dispose();
    this.people = this.people.filter((p) => p.home !== h || p.riding);
    for (const t of this.thumpers) if (t.home === h) t.dispose();
    this.thumpers = this.thumpers.filter((t) => !t.removed);
  }

  // Hang about in front of the cave, then go back in.
  loiter(p, first = false) {
    const h = p.home, dx = Math.sin(h.yaw), dz = Math.cos(h.yaw), lx = Math.cos(h.yaw), lz = -Math.sin(h.yaw);
    const plan = [];
    for (let n = 0; n < 2 + Math.floor(Math.random() * 3); n++) {
      const a = rnd(3, 12), l = rnd(-7, 7);
      plan.push({ k: 'go', x: h.x + dx * a + lx * l, z: h.z + dz * a + lz * l }, { k: 'wait', t: rnd(4, 14), crouch: Math.random() < 0.3 });
    }
    if (first) { const f = plan[0]; p.x = f.x; p.z = f.z; }
    plan.push({ k: 'home' });
    p.plan = plan;
  }
  lookoutPlan(p) {
    const tops = p.home.tops, plan = [];
    for (let n = 0; n < 6; n++) {
      const t = tops[Math.floor(Math.random() * tops.length)];
      plan.push({ k: 'go', x: t.x + rnd(-2, 2), z: t.z + rnd(-2, 2) }, { k: 'wait', t: rnd(8, 25), face: p.home.yaw + rnd(-0.9, 0.9) });
    }
    plan.push({ k: 'call', f: (q) => this.lookoutPlan(q) });
    p.plan = plan;
  }

  // A party walks out onto the sand: to gather, or to plant a thumper.
  startOuting(h) {
    const inside = h.people.filter((p) => p.state === 'inside');
    if (inside.length < 2) return;
    // Not with a big worm about.
    if (this.threats.some((t) => t.len >= EAT_LEN && !t.deep && Math.hypot(t.x - h.x, t.z - h.z) < 300)) return;
    const dx = Math.sin(h.yaw), dz = Math.cos(h.yaw);
    let F = null;
    for (let n = 0; n < 12 && !F; n++) {
      const a = h.yaw + rnd(-0.7, 0.7), d = rnd(45, 200);
      const x = h.x + Math.sin(a) * d, z = h.z + Math.cos(a) * d, v = surfaceInfo(x, z);
      if (!v.rock && v.depth > 3) F = { x, z };
    }
    if (!F) return;
    const kind = Math.random() < 0.55 ? 'thumper' : 'gather';
    // A thumper goes on a dune ridge if there's one near: up on the crest it carries further.
    if (kind === 'thumper') F = this.ridgeNear(F.x, F.z, h) || F;
    const n = Math.min(inside.length, 2 + Math.floor(Math.random() * 3));
    const o = {
      home: h, kind, field: F, members: inside.slice(0, n), arrived: 0, aborted: false, thumper: null, phase: 'out',
      left: (p) => { o.members = o.members.filter((q) => q !== p); },
    };
    h.outing = o;
    // Where they wait while the thumper calls: back toward the cave, off to one side.
    const back = Math.atan2(h.x - F.x, h.z - F.z) + rnd(-0.5, 0.5);
    o.wait = { x: F.x + Math.sin(back) * 28, z: F.z + Math.cos(back) * 28 };
    const lead = o.members[0];
    const thumperDone = () => o.aborted || !o.members.includes(lead) || (o.thumper && (!o.thumper.on || o.thumper.removed));
    o.members.forEach((p, i) => {
      p.outing = o; p.wentOut = false; p.abortGo = false;
      const off = { x: rnd(-2.5, 2.5), z: rnd(-2.5, 2.5) };
      p.plan = [{ k: 'delay', t: i * 1.6 }, { k: 'emerge' }, { k: 'go', x: h.frontX, z: h.frontZ }, { k: 'go', x: F.x + off.x, z: F.z + off.z }, { k: 'call', f: () => { o.arrived++; } },
        { k: 'until', f: () => o.arrived >= o.members.length || o.aborted }];
      if (o.kind === 'gather') p.plan.push({ k: 'wait', t: rnd(25, 50), crouch: true }, { k: 'home' });
      else if (i === 0) {
        p.plan.push({ k: 'wait', t: 3, crouch: true }, { k: 'call', f: () => { if (!o.aborted) o.thumper = this.plant(F.x, F.z, h, o); } },
          { k: 'go', x: o.wait.x, z: o.wait.z }, { k: 'until', f: () => !o.thumper || !o.thumper.on || o.thumper.removed, crouch: true },
          { k: 'call', f: (q) => { if (o.thumper && !o.thumper.removed) q.plan.splice(1, 0, { k: 'go', x: F.x + 0.6, z: F.z }, { k: 'wait', t: 2, crouch: true }, { k: 'call', f: () => { if (o.thumper && !o.thumper.removed) o.thumper.dispose(); } }); } },
          { k: 'home' });
      } else {
        p.plan.push({ k: 'go', x: o.wait.x + off.x, z: o.wait.z + off.z }, { k: 'until', f: thumperDone, crouch: true }, { k: 'home' });
      }
    });
  }
  // The highest dune crest within about 100 m of (x, z), on open sand, not too
  // far from the cave, if it stands clearly above the sand round about.
  ridgeNear(x, z, h) {
    const g0 = groundAt(x, z);
    let best = null;
    for (let i = 0; i < 40; i++) {
      const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * 100;
      const px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d;
      if (Math.hypot(px - h.frontX, pz - h.frontZ) > 280) continue;
      const v = surfaceInfo(px, pz);
      if (v.rock || v.depth < 3 || pocketAt(px, pz)) continue;
      const g = groundAt(px, pz);
      // A crest: higher than the sand 12 m away on most sides.
      let lower = 0;
      for (let k = 0; k < 6; k++) { const b = (k / 6) * Math.PI * 2; if (groundAt(px + Math.sin(b) * 12, pz + Math.cos(b) * 12) < g - 0.4) lower++; }
      if (lower < 4 || g < g0 + 1.5) continue;
      if (!best || g > best.g) best = { x: px, z: pz, g };
    }
    return best ? { x: best.x, z: best.z, ridge: true } : null;
  }

  plant(x, z, h, o) {
    const t = new Thumper(this, x, z, o); t.home = h; this.thumpers.push(t);
    return t;
  }

  // The nearest working thumper, for your vibration sense.
  nearestThumper(x, z) {
    let best = null;
    for (const t of this.thumpers) {
      if (!t.on || t.removed) continue;
      const d = Math.hypot(t.x - x, t.z - z);
      if (d < THUMP_SENSE && (!best || d < best.d)) best = { d, x: t.x, z: t.z, what: 'thumper', obj: t };
    }
    return best;
  }

  spearHit(p) {
    if (p && p.prey && p.prey.netId) { this.world.share.send(p.prey.netId, { a: 'spear' }); return; }
    const P = this.player, w = P.worm;
    if (P.dead) return;
    P.hp -= P.maxHp * 0.045 * P.tk('hide');
    const S = this.world.sand;
    for (let k = 0; k < 5; k++) S.emit(w.head.x + rnd(-w.R, w.R), w.head.y + w.R * 0.5, w.head.z + rnd(-w.R, w.R), rnd(-0.5, 0.5), rnd(0.3, 0.9), rnd(-0.5, 0.5), 0.5, 0.04, 0.15, 0.6, cDust, 2, -4);
    if (P.hp <= 0) { P.perish('The sand folk speared you to death. (While you\'re small, keep away from people on the sand, or dive.)'); return; }
    if (this.spearMsgT <= 0) { this.spearMsgT = 6; P.say('Sand folk are jabbing you with spears! Dive (Z) or swim away from them.', 3); }
  }

  update(dt, player, view) {
    this.player = player; this.view = view;
    this.spearMsgT -= dt;
    // Hosting, the people live round every player (share.js); otherwise just round you.
    const S = this.world.share, others = S && S.hosting ? S.points() : [], spots = [view, ...others];
    const away = (x, z) => { let d = Infinity; for (const q of spots) d = Math.min(d, Math.hypot(q.x - x, q.z - z)); return d; };
    // Settlements near you come and go.
    this.checkT -= dt;
    if (this.checkT <= 0) {
      this.checkT = 1;
      for (const at of spots) {
      const c0x = Math.floor((at.x - NEAR) / CELL), c1x = Math.floor((at.x + NEAR) / CELL);
      const c0z = Math.floor((at.z - NEAR) / CELL), c1z = Math.floor((at.z + NEAR) / CELL);
      for (let cx = c0x; cx <= c1x; cx++) for (let cz = c0z; cz <= c1z; cz++) {
        const key = cx + ',' + cz;
        if (!this.sites.has(key) && !this.queue.includes(key)) this.queue.push(key);
        else if (this.sites.get(key) && !this.homes.has(key)) {
          const s = this.sites.get(key);
          if (Math.hypot(s.x - at.x, s.z - at.z) < NEAR && this.homes.size < MAX_CAVES * spots.length) this.homes.set(key, this.makeHome(key, s));
        }
      }
      }
      for (const [key, h] of this.homes) if (away(h.x, h.z) > FAR) { this.dropHome(h); this.homes.delete(key); }
    }
    if (this.queue.length) {
      // Work out one cell per frame (searching the rock is slow-ish).
      const key = this.queue.shift(), [cx, cz] = key.split(',').map(Number);
      this.sites.set(key, findSite(cx, cz));
    }
    // The tunnels cut through the ground (material.js).
    const u = this.uCaves.value; let n = 0;
    const caves = [...this.homes.values()];
    if (caves.length > u.length) caves.sort((a, b) => Math.hypot(a.x - view.x, a.z - view.z) - Math.hypot(b.x - view.x, b.z - view.z));   // the nearest
    for (const h of caves) { if (n < u.length) u[n++].set(h.x, h.z, h.yaw, h.y); }
    for (; n < u.length; n++) u[n].set(0, 0, 0, -1e5);

    // What they can feel coming: you, wild worms, giants.
    const T = this.threats; T.length = 0;
    const P = player, w = P.worm;
    if (P.stage === 'worm' && w && !(P.paused && S && S.online)) T.push({ x: w.head.x, z: w.head.z, len: w.len, deep: P.deep, air: P.air, player: true, w, who: P });
    if (S && S.hosting) {
      for (const o of S.worms()) { const f = S.foe(o.id); T.push({ x: o.head.x, z: o.head.z, len: o.a.worm.len, deep: f.deep, air: f.air, player: true, w: o.a.worm, who: f }); }
      for (const l of S.wild.values()) for (const [x, z, len, deep] of l) T.push({ x, z, len, deep: !!deep });   // the wild worms their games run
    }
    const RV = this.world.rivals;
    if (RV) for (const r of RV.list) if (!r.removed && r.state !== 'eaten' && away(r.head.x, r.head.z) < NEAR) T.push({ x: r.head.x, z: r.head.z, len: r.worm.len, deep: r.isDeep, w: r.worm });
    for (const g of this.world.worms.list) if (g.state !== 'deep' && Math.hypot(g.head.x - view.x, g.head.z - view.z) < NEAR + 500) T.push({ x: g.head.x, z: g.head.z, len: g.L, deep: false });

    for (const h of this.homes.values()) {
      if (h.outing) {
        const o = h.outing;
        if (o.members.every((p) => p.dead || (p.state === 'inside' && p.wentOut))) { for (const p of o.members) p.outing = null; h.outing = null; h.outT = rnd(40, 110); }
      } else {
        h.outT -= dt;
        if (h.outT <= 0) {
          h.outT = rnd(40, 110);
          if (Math.random() < 0.75) this.startOuting(h);
          else { const p = h.people.find((q) => q.state === 'inside' && !q.lookout); if (p) { p.emerge(); this.loiter(p); } }
        }
      }
      h.mesh.visible = Math.hypot(h.x - view.x, h.z - view.z) < 2600;
    }
    const showPeople = view.dist < 1500;
    // Riders whose settlement was left behind: once they're off the worm and out of sight, they're gone.
    for (const p of this.people) if (!p.net && !p.riding && !p.dead && ![...this.homes.values()].includes(p.home) && away(p.x, p.z) > 900) { p.dead = true; p.dispose(); }
    for (const p of this.people) {
      p.update(dt, this);
      if (p.state !== 'inside') p.mesh.root.visible = showPeople && Math.hypot(p.x - view.x, p.z - view.z) < 800;
    }
    for (const t of this.thumpers) {
      t.update(dt, view);
      if (!t.on && t.spentT > 60 && !t.removed) t.dispose();   // left behind: buried by the sand
    }
    this.thumpers = this.thumpers.filter((t) => !t.removed);
    this.people = this.people.filter((p) => !p.dead);
    this.checkMounts(player);
    for (const r of this.rides) r.update(dt);
    this.rides = this.rides.filter((r) => !r.done);
    if (!(player.paused && S && S.online)) this.worm(player);
  }

  // ---------------------------------------------------------------- multiplayer (share.js)
  // Those out on the sand near a friend, from this game (a guest's: only riders on its worms).
  netPeople(x, z, range) {
    const S = this.world.share;
    return this.people.filter((p) => !p.net && !p.dead && p.state === 'out' && (range === Infinity || Math.hypot(p.x - x, p.z - z) < range)).slice(0, 90).map((p) => p.netState((o) => S.uid(o)));
  }
  netThumpers(x, z, range) {
    const S = this.world.share;
    return this.thumpers.filter((t) => !t.net && !t.removed && Math.hypot(t.x - x, t.z - z) < range)
      .map((t) => [S.uid(t), r2(t.x), r2(t.z), t.on ? 1 : 0, t.rolled ? [] : this.party(t).map((p) => S.uid(p))]);
  }
  // Those waiting by a thumper, ready to leap onto a worm.
  party(t) {
    if (t.net) return this.people.filter((p) => p.net && !p.dead && !p.riding && p.home && t.waiting.includes(p.uid));
    const o = t.outing;
    return o && !o.aborted ? o.members.filter((p) => p.state === 'out' && !p.dead && !p.mode && !p.riding) : [];
  }
  netSeePeople(list, from) {
    const S = this.world.share, now = performance.now(), seen = new Set(), have = new Map();
    for (const p of this.people) if (p.uid) have.set(p.uid, p);
    for (const e of list.slice(0, 100)) {
      if (!Array.isArray(e) || typeof e[0] !== 'string' || !e.slice(1, 7).every(Number.isFinite) || S.gone.has(e[0])) continue;
      seen.add(e[0]);
      let p = have.get(e[0]);
      if (p && !p.net) continue;   // one of yours (it's riding your worm)
      if (!p) { p = new Person(this, null, !!(e[5] & 2)); this.people.push(p); p.uid = e[0]; p.setSpear(!!(e[5] & 1)); p.mesh.root.visible = true; }
      p.keepT = 0; p.netHear(e, from);
    }
    for (const p of this.people) if (p.net && p.from === from && !seen.has(p.uid) && !(p.keepT > now)) { p.dead = true; p.dispose(); }
    this.people = this.people.filter((p) => !p.dead);
  }
  netSeeThumpers(list) {
    const S = this.world.share, seen = new Set();
    for (const e of list.slice(0, 40)) {
      if (!Array.isArray(e) || typeof e[0] !== 'string' || !Number.isFinite(e[1]) || !Number.isFinite(e[2]) || S.gone.has(e[0])) continue;
      seen.add(e[0]);
      let t = this.thumpers.find((q) => q.uid === e[0] && !q.removed);
      if (!t) { t = new Thumper(this, e[1], e[2], null); t.net = true; t.uid = e[0]; this.thumpers.push(t); }
      t.on = !!e[3]; t.waiting = Array.isArray(e[4]) ? e[4] : [];
    }
    for (const t of this.thumpers) if (t.net && !seen.has(t.uid) && !t.removed) t.dispose();
    this.thumpers = this.thumpers.filter((t) => !t.removed);
  }
  // Someone's gone for good: out of every list.
  lost(p) {
    p.dead = true; p.state = 'inside'; p.mesh.root.visible = false; p.dispose();
    if (p.outing) { p.outing.left(p); p.outing = null; }
    if (p.home && p.home.people) p.home.people = p.home.people.filter((q) => q !== p);
  }
  // A friend's worm swallowed one of them (or smashed a thumper). True if it was here.
  netAte(uid, foe) {
    const t = this.thumpers.find((q) => !q.net && !q.removed && q.uid === uid);
    if (t) { this.smash(t); return true; }
    const p = this.people.find((q) => !q.net && !q.dead && q.uid === uid);
    if (!p) return false;
    this.lost(p); this.people = this.people.filter((q) => q !== p);
    const w = foe && foe.worm;
    if (w) for (const q of this.people) if (!q.dead && q.state === 'out' && q.mode !== 'flee' && !q.onRock && !q.riding && Math.hypot(q.x - p.x, q.z - p.z) < 200) q.startFlee(this, { x: w.head.x, z: w.head.z, len: w.len, w });
    return true;
  }
  // Two of them have leapt onto a worm in a friend's game: that game has them now.
  netMounted(tu, h, g) {
    const t = this.thumpers.find((q) => !q.net && !q.removed && q.uid === tu), o = t && t.outing;
    const two = this.people.filter((p) => !p.net && (p.uid === h || p.uid === g));
    for (const p of two) this.lost(p);
    this.people = this.people.filter((p) => !p.dead);
    if (o) { o.aborted = true; for (const p of o.members) if (!p.dead && p.state === 'out') p.goHome(); }
    if (t) this.smash(t);
  }
  // …or missed, and they scatter.
  netScatter(tu, foe) {
    const t = this.thumpers.find((q) => !q.net && !q.removed && q.uid === tu), w = foe && foe.worm;
    if (!t || t.rolled) return;
    const ready = this.party(t); t.rolled = true;
    if (t.outing) t.outing.aborted = true;
    if (w) for (const p of ready) p.startFlee(this, { x: w.head.x, z: w.head.z, len: w.len, w });
  }
  // A guest: riders who've got off go back to the host's game.
  netGiveBack(send) {
    for (const p of this.people) {
      if (p.net || p.riding || p.dead) continue;
      if (p.home && p.home.people) p.home.people = p.home.people.filter((q) => q !== p);
      if (p.state === 'inside') { p.dead = true; p.dispose(); continue; }
      send({ a: 'back', p: [p.uid, r2(p.x), r2(p.z), p.spear ? 1 : 0, p.home ? p.home.key : ''], fl: p.mode === 'flee' ? 1 : 0 });
      p.net = heard(null, p.x, p.y, p.z); p.net.yaw = p.yaw; p.net.crouch = 0; p.from = 'host'; p.keepT = performance.now() + 2000;
    }
    this.people = this.people.filter((p) => !p.dead);
  }
  netBack(e, fl, foe) {
    const h = this.homes.get(e[4]) || [...this.homes.values()].sort((a, b) => Math.hypot(a.x - e[1], a.z - e[2]) - Math.hypot(b.x - e[1], b.z - e[2]))[0];
    if (!h || typeof e[0] !== 'string' || !Number.isFinite(e[1]) || !Number.isFinite(e[2])) return;
    for (const q of this.people) if (q.uid === e[0]) { if (!q.net) return; q.dead = true; q.dispose(); }   // (how they were drawn while riding)
    this.people = this.people.filter((q) => !q.dead);
    const p = new Person(this, h, false); p.setSpear(!!e[3]); p.uid = e[0];
    p.x = e[1]; p.z = e[2]; p.y = groundAt(p.x, p.z); p.state = 'out'; p.wentOut = true; p.onRock = surfaceInfo(p.x, p.z).rock; p.mesh.root.visible = true;
    h.people.push(p); this.people.push(p);
    const w = foe && foe.worm;
    if (fl && w) p.startFlee(this, { x: w.head.x, z: w.head.z, len: w.len, w }); else p.goHome(true);
  }
  netDropPuppets() {
    for (const p of this.people) if (p.net) { p.dead = true; p.dispose(); }
    this.people = this.people.filter((p) => !p.dead);
  }
  // Start afresh: the host's people take over from yours, or yours come back.
  netReset() {
    for (const r of this.rides) if (!r.done) r.end(false);
    this.rides = [];
    for (const p of this.people) p.dispose();
    for (const t of this.thumpers) if (!t.removed) t.dispose();
    this.people = []; this.thumpers = [];
    for (const h of this.homes.values()) this.dropHome(h);
    this.homes.clear(); this.checkT = 0;
  }

  // ---------------------------------------------------------------- riding
  // Worms charging a thumper whose party is waiting beside it.
  checkMounts(P) {
    const cands = [];
    if (P.stage === 'worm' && P.worm && P.worm.len >= RIDE_LEN && !P.deep && !P.air && !P.ridden && !(P.exhaustT > 0) && !P.lurk)
      cands.push({ who: P, player: true, w: P.worm, speed: P.speed, L: P.worm.L });
    const RV = this.world.rivals;
    if (RV) for (const r of RV.list) {
      if (r.removed || r.remote || r.ridden || r.isDeep || r.worm.len < RIDE_LEN || ['eaten', 'beaten'].includes(r.state) || r.restT > 0) continue;
      cands.push({ who: r, player: false, w: r.worm, speed: r.speed, L: r.L });
    }
    if (!cands.length) return;
    for (const t of this.thumpers) {
      const o = t.outing;
      if (!t.on || t.removed) continue;
      for (const c of cands) {
        const h = c.w.head;
        if (Math.hypot(h.x - t.x, h.z - t.z) > c.w.R * 1.5 + 8) continue;
        const ready = this.party(t);
        if (t.rolled || ready.length < 2 || c.speed < cruiseSpeed(c.L) * 0.5) {
          // Nobody to ride it: a wild worm that reaches the thumper just smashes it
          // (yours is smashed when your mouth reaches it, in worm()).
          if (!c.player && Math.hypot(h.x - t.x, h.z - t.z) < c.w.R * 1.2 + 1) { this.smash(t); break; }
          continue;
        }
        t.rolled = true;
        if (Math.random() < RIDE_CHANCE) this.mount(c, t, o, ready);
        else {
          // Missed: they scatter.
          if (t.net) this.world.share.toHost({ a: 'scatter', t: t.uid }); else o.aborted = true;
          for (const p of ready) p.startFlee(this, { x: h.x, z: h.z, len: c.w.len, w: c.w });
          if (!c.player) this.smash(t);
          if (c.player) P.say('Sand folk were waiting by the thumper! They scatter as you burst through.', 3);
        }
        break;
      }
    }
  }

  mount(c, t, o, ready) {
    // The tail rider carries the goad (a spear-carrier if there is one).
    const tail = ready.find((p) => p.spear) || ready[1], hook = ready.find((p) => p !== tail);
    if (t.net) {
      // They're the host's: this game takes over the two on the worm's back.
      this.world.share.toHost({ a: 'mount', t: t.uid, h: hook.uid, g: tail.uid });
      this.world.share.gone.set(t.uid, performance.now());
      for (const p of [hook, tail]) p.net = null;
      t.net = false; o = { aborted: true, members: [], left() {} };
    }
    o.aborted = true;
    for (const p of [hook, tail]) { o.left(p); p.outing = null; p.mode = null; p.plan = []; p.crouch = 0; }
    for (const p of o.members) if (!p.dead && p.state === 'out') p.goHome();
    this.smash(t);
    const ride = new Ride(this, c.who, c.player, hook, tail);
    this.rides.push(ride);
    if (c.player) {
      c.who.ridden = ride;
      const RV = this.world.rivals;
      if (RV && RV.engaged) { RV.engaged.setState('roam'); RV.engaged.cooldown = 40; RV.release(RV.engaged); }
      c.who.say('Sand folk leapt onto your back! One has hooked a plate of your armour open, so you can\'t dive; another is beating your tail to drive you on. They\'ll only get off once you\'re worn out. (A/D: pull against them. It tires you faster.)', 9);
    } else {
      c.who.ridden = ride;
      const RV = this.world.rivals;
      if (RV && RV.engaged === c.who) RV.release(c.who);
      if (c.who.setState) c.who.setState('roam');
      c.who.lurkPit = null;
      if (Math.hypot(c.w.head.x - this.player.x, c.w.head.z - this.player.z) < 600) this.player.say('Sand folk leapt onto a wild worm\'s back! They\'ll ride it until it tires.', 4);
    }
    return ride;
  }

  smash(t) {
    t.dispose();
    if (t.net) this.world.share.ate(t);
    const S = this.world.sand;
    for (let k = 0; k < 18; k++) S.emit(t.x + rnd(-0.3, 0.3), t.y + 0.3, t.z + rnd(-0.3, 0.3), rnd(-2, 2), rnd(1, 3), rnd(-2, 2), rnd(0.6, 1.2), 0.06, 0.3, 0.6, cDust, 1.5, -6);
  }

  // Somewhere for the riders to go: another settlement, or on across the sand.
  // Another settlement, one the worm can reach before it tires (range: how far
  // it should get, in metres). Failing that, the nearest beyond; failing that,
  // straight on across the sand.
  // They know the way: a settlement they can reach by a route over open sand.
  rideDest(x, z, yaw, range, own) {
    const all = [...this.homes.values()].filter((h) => h !== own).map((h) => ({ h, d: Math.hypot(h.frontX - x, h.frontZ - z) }));
    const inReach = all.filter((o) => o.d > Math.min(400, range * 0.3) && o.d < range).sort(() => Math.random() - 0.5);
    for (const o of inReach.slice(0, 4)) {
      const p = sandPath(x, z, o.h.frontX, o.h.frontZ, range);
      if (p) return { x: o.h.frontX, z: o.h.frontZ, home: o.h, path: p.pts };
    }
    for (const o of all.filter((o) => o.d >= range).sort((a, b) => a.d - b.d).slice(0, 2)) {
      const p = sandPath(x, z, o.h.frontX, o.h.frontZ, o.d * 2.5);
      if (p) return { x: o.h.frontX, z: o.h.frontZ, home: o.h, path: p.pts };
    }
    return { x: x + Math.sin(yaw) * 1500, z: z + Math.cos(yaw) * 1500 };
  }


  // Your worm: swallowing people caught on the sand; smashing thumpers.
  worm(P) {
    const w = P.worm;
    if (P.stage !== 'worm' || !w || P.deep || (P.surf && !P.gulpAt)) return;   // (rising for a gulp: only once the mouth is out)
    const G = P.gulpAt, R = w.R, fx = Math.sin(P.yaw), fz = Math.cos(P.yaw), mx = G ? G.x : w.head.x + fx * R, mz = G ? G.z : w.head.z + fz * R;   // (come up under them: gulp.js)
    const low = (y, hgt) => { if (!P.air) return true; const h = w.head.y - y; return h < R * 2.5 + hgt && h > -R * 1.3; };
    for (const t of this.thumpers) {
      if (t.removed || Math.hypot(t.x - mx, t.z - mz) > R * 1.2 + 0.5 || !low(t.y, 1.2)) continue;
      const xp = Math.round(xpNeeded(w.L) / 10);
      P.xp += xp; t.dispose();
      if (t.net) this.world.share.ate(t);
      const S = this.world.sand;
      for (let k = 0; k < 18; k++) S.emit(t.x + rnd(-0.3, 0.3), t.y + 0.3, t.z + rnd(-0.3, 0.3), rnd(-2, 2), rnd(1, 3), rnd(-2, 2), rnd(0.6, 1.2), 0.06, 0.3, 0.6, cDust, 1.5, -6);
      this.world.sparks.emit(t.x, t.y + 0.5, t.z, 0, 1, 0, 0.3, 0.3, 0.05, 0.8, new THREE.Color('#ffd08f'), 1);
      P.say(`You smashed the thumper! +${xp} growth.`, 3);
    }
    // Ridden (or only just let go), the riders keep its mouth off their people.
    if (w.len < EAT_LEN || P.ridden || P.unriddenT > 0) return;
    for (const p of this.people) {
      if (p.state === 'inside' || p.dead || p.riding || p.onRock || p.inTunnel()) continue;
      if (Math.hypot(p.x - mx, p.z - mz) > (G ? G.r : R * 1.3) + 0.4 || !low(p.y, 1.8)) continue;
      // Swallowed.
      p.dead = true; p.state = 'inside'; p.mesh.root.visible = false; p.dispose();
      if (p.outing) p.outing.left(p);
      if (p.home) p.home.people = p.home.people.filter((q) => q !== p);
      if (p.net) this.world.share.ate(p);   // (the host's: tell it)
      const xp = Math.max(1, Math.round(xpNeeded(w.L) / 6 * foodK(w)));
      P.xp += xp; this.eaten++;
      P.snack = { t: 0, u: 0.04, amt: clamp(0.3 / (w.D * 2.5), 0.12, 0.4) };
      const S = this.world.sand;
      for (let k = 0; k < 12; k++) S.emit(p.x + rnd(-0.3, 0.3), p.y + 0.1, p.z + rnd(-0.3, 0.3), rnd(-0.8, 0.8), rnd(0.4, 1.4), rnd(-0.8, 0.8), rnd(0.5, 1), 0.06, 0.3, 0.5, cDust, 2, -3);
      // Everyone else nearby runs for it.
      for (const q of this.people) if (!q.dead && q.state === 'out' && q.mode !== 'flee' && !q.onRock && Math.hypot(q.x - p.x, q.z - p.z) < 200) q.startFlee(this, { x: w.head.x, z: w.head.z, len: w.len, w });
      tally(P, 'people');
      P.say(`You swallowed one of the sand folk! +${xp} growth${this.eaten > 1 ? ` (${this.eaten} so far)` : ''}.`, 3);
      if (this.world.sfx) this.world.sfx.play('gulp', 0.8);
    }
    this.people = this.people.filter((p) => !p.dead);
  }
}


class Ride {
  constructor(F, who, player, hook, tail) {
    this.F = F; this.who = who; this.player = player; this.hook = hook; this.tail = tail;
    this.phase = 'ride'; this.t = 0; this.stopT = 0; this.done = false;
    this.life = player ? Infinity : rnd(63, 112);   // a wild worm's strength (40% more than at first); yours is your stamina bar
    this.grace = player ? RIDE_GRACE : 0;           // your stamina holds for this long first
    for (const p of [hook, tail]) { p.riding = this; p.state = 'out'; p.mesh.root.visible = true; }
    hook.rideRole = 'hook'; tail.rideRole = 'tail';
    const w = this.body();
    // How far they can get on it: driven at a surge until it tires (allowing for detours round rock).
    const time = player ? this.grace + who.stamina * 50 : this.life;
    const speed = cruiseSpeed(w.L) * (player ? 1.8 : 1.6);
    this.dest = F.rideDest(w.head.x, w.head.z, who.yaw, speed * time * 0.8, hook.home);
    this.yaw = this.aim = who.yaw; this.goadT = 0; this.lookT = 0; this.side = Math.random() < 0.5 ? 1 : -1;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3));
    this.ropes = new THREE.LineSegments(g, ropeMat); this.ropes.frustumCulled = false;
    F.group.add(this.ropes);
  }
  body() { return this.who.worm; }

  update(dt) {
    const F = this.F, who = this.who, w = this.body();
    const gone = (p) => !p || p.dead || !F.people.includes(p);
    if (!w || gone(this.hook) || gone(this.tail) || (this.player ? who.stage !== 'worm' : who.removed || who.state === 'eaten')) { this.end(false); return; }
    this.t += dt;
    const h = w.head;
    // Steering for where they're going. A settlement: they stop by its cave and
    // get off there. Open sand: on past it, once there.
    const dd = Math.hypot(this.dest.x - h.x, this.dest.z - h.z);
    if (this.dest.home && ![...F.homes.values()].includes(this.dest.home)) this.dest = F.rideDest(h.x, h.z, who.yaw, 1500, this.hook.home);
    if (this.dest.home && this.phase === 'ride' && dd < w.R * 4 + 100) {   // pull up short of the cave: they walk the last bit
      this.phase = 'stop'; this.arrived = true;
      if (this.player) who.say('The riders have reached their settlement! The tail rider stops beating you and you slow down…', 4);
    } else if (!this.dest.home && dd < 150) {
      const a = Math.atan2(this.dest.x - h.x, this.dest.z - h.z);
      this.dest = { x: h.x + Math.sin(a) * 1200, z: h.z + Math.cos(a) * 1200 };
    }
    // Aim for it, steering round any rock ahead (they can see where they're going).
    this.lookT -= dt;
    if (!(this.lookT > 0)) {
      this.lookT = 0.4;
      let tx = this.dest.x, tz = this.dest.z;
      const path = this.dest.path;
      if (path) {
        // Follow the route: aim for the furthest point of it, within 160 m, that
        // there's a clear run of sand to. Wandered off it? Plan again.
        let near = 0, nd = Infinity;
        for (let i = this.pathI || 0; i < path.length; i++) { const d = Math.hypot(path[i].x - h.x, path[i].z - h.z); if (d < nd) { nd = d; near = i; } if (d > nd + 300) break; }
        this.pathI = near;
        if (nd > 140 && !(this.replanT > 0)) {
          this.replanT = 5;
          const p = sandPath(h.x, h.z, this.dest.x, this.dest.z, Infinity);
          if (p) { this.dest.path = p.pts; this.pathI = 0; }
        }
        const run = (px, pz) => {
          const L = Math.hypot(px - h.x, pz - h.z), ux = (px - h.x) / L, uz = (pz - h.z) / L, wd = w.R + 2;
          for (let d = 5; d < L - 12; d += 5) for (const o of [0, wd, -wd]) { const v = surfaceInfo(h.x + ux * d - uz * o, h.z + uz * d + ux * o); if (v.rock || v.depth < 2) return false; }
          return true;
        };
        let aimI = Math.min(near + 1, path.length - 1);
        for (let i = aimI + 1; i < path.length; i++) { if (Math.hypot(path[i].x - h.x, path[i].z - h.z) > 160 || !run(path[i].x, path[i].z)) break; aimI = i; }
        tx = this.dest.path[aimI].x; tz = this.dest.path[aimI].z;
      }
      const want = Math.atan2(tx - h.x, tz - h.z);
      const x = (a, d) => h.x + Math.sin(a) * d, z = (a, d) => h.z + Math.cos(a) * d;
      const clear = (a) => { for (const d of [w.R * 4 + 6, w.R * 8 + 20, w.R * 14 + 45]) { if (this.dest.home && d > dd - 15) continue; const v = surfaceInfo(h.x + Math.sin(a) * d, h.z + Math.cos(a) * d); if (v.rock || v.depth < 2 || pocketAt(x(a, d), z(a, d))) return false; } return true; };
      let best = want;
      // Keep going round the same way once they've picked a side.
      for (const k of [0, 1, 2, 3, 4, 5, 6, 7, 8]) {
        const offs = k === 0 ? [0] : [k * 0.35 * this.side, -k * 0.35 * this.side];
        const hit = offs.find((o) => clear(want + o));
        if (hit !== undefined) { best = want + hit; if (hit) this.side = Math.sign(hit); break; }
      }
      this.aim = best;
      // Nose against rock and stopped: turn for the nearest way out, open sand
      // just ahead, and plan the route again from here.
      if (this.phase === 'ride' && Math.abs(who.speed || 0) < 2 && this.t > 3) {
        this.stuckT = (this.stuckT || 0) + 0.4;
        if (this.stuckT > 1) {
          const open = (a) => [w.R * 2 + 3, w.R * 4 + 8, w.R * 6 + 16].every((d) => { const v = surfaceInfo(h.x + Math.sin(a) * d, h.z + Math.cos(a) * d); return !v.rock && v.depth >= 2; });
          for (let k = 1; k <= 12; k++) { const a = want + k * 0.26 * this.side; if (open(a)) { this.aim = a; break; } const b = want - k * 0.26 * this.side; if (open(b)) { this.aim = b; this.side = -this.side; break; } }
          if (this.dest.path) { this.replanT = 0; this.pathI = 0; const p = sandPath(h.x + Math.sin(this.aim) * 30, h.z + Math.cos(this.aim) * 30, this.dest.x, this.dest.z, Infinity); if (p) this.dest.path = p.pts; }
          this.stuckT = 0;
        }
      } else this.stuckT = 0;
    }
    this.yaw = this.aim; this.replanT = (this.replanT || 0) - dt;
    // Worn out: they stop driving it, it stops, they get off.
    if (this.phase === 'ride' && (this.player ? who.stamina <= 0.001 : this.t > this.life)) {
      this.phase = 'stop';
      if (this.player) who.say('You\'re worn out. The tail rider stops beating you and you slow to a halt…', 4);
    }
    if (this.phase === 'stop') { this.stopT += dt; if (this.stopT > 2.5 && who.speed < cruiseSpeed(w.L) * 0.3) { this.dismount(); return; } }

    // Riders on the back: the hook rider just behind the head, leaning back on
    // the ropes; the tail rider far back, striking down at the tail.
    const sp = w.spine, n = sp.length, hi = Math.round(0.1 * (n - 1)), ti = Math.round(0.78 * (n - 1));
    const place = (p, i) => {
      const a = sp[Math.max(0, i - 1)], b = sp[Math.min(n - 1, i + 1)];
      p.x = sp[i].x; p.z = sp[i].z; p.y = sp[i].y + w.rad[i] * 0.95;
      p.yaw = Math.atan2(a.x - b.x, a.z - b.z);
      p.mesh.root.position.set(p.x, p.y, p.z); p.mesh.root.rotation.y = p.yaw;
      p.moving = 0;
    };
    place(this.hook, hi); place(this.tail, ti);
    this.hook.crouch = 0.35; this.hook.lean = -0.4;
    this.tail.crouch = 0.25; this.tail.lean = 0.15;
    this.goadT -= dt;
    if (this.phase === 'ride' && this.goadT <= 0) {
      this.goadT = rnd(0.8, 1.3); this.tail.jab = 1;
      const q = sp[Math.min(n - 1, ti + 4)];
      if (Math.hypot(q.x - F.view.x, q.z - F.view.z) < 600) for (let k = 0; k < 4; k++) F.world.sand.emit(q.x, q.y + w.rad[ti] * 0.8, q.z, rnd(-0.5, 0.5), rnd(0.3, 0.8), rnd(-0.5, 0.5), 0.4, 0.05, 0.2, 0.5, cDust, 2, -4);
    }
    // Ropes from the hook rider's hands to the hooks, either side of the plate ahead.
    const pa = this.ropes.geometry.attributes.position, j = Math.max(0, hi - 3), c = sp[j];
    const fa = sp[Math.max(0, j - 1)], fb = sp[Math.min(n - 1, j + 1)];
    let sx = -(fa.z - fb.z), sz = fa.x - fb.x; const sl = Math.hypot(sx, sz) || 1; sx /= sl; sz /= sl;
    const hx = this.hook.x + Math.sin(this.hook.yaw) * 0.45, hy = this.hook.y + 1.12, hz = this.hook.z + Math.cos(this.hook.yaw) * 0.45;   // the hook rider's hands
    for (let s = 0; s < 2; s++) {
      const side = s ? 1 : -1, r = w.rad[j] * 0.75;
      pa.setXYZ(s * 2, hx, hy, hz);
      pa.setXYZ(s * 2 + 1, c.x + sx * side * r, c.y + w.rad[j] * 0.65, c.z + sz * side * r);
    }
    pa.needsUpdate = true;
    this.ropes.visible = this.hook.mesh.root.visible;
  }

  // They slip off, let go of the plate and run; the worm is too tired to care.
  dismount() {
    const F = this.F, w = this.body(), who = this.who;
    const sp = w.spine, n = sp.length;
    // Arrived, or close enough to walk the rest of the way: they're going home.
    const left = this.dest.home ? Math.hypot(this.dest.x - w.head.x, this.dest.z - w.head.z) : Infinity;
    const there = this.dest.home && [...F.homes.values()].includes(this.dest.home) && (this.arrived || left < 800) ? this.dest.home : null;
    for (const [p, i, side] of [[this.hook, Math.round(0.1 * (n - 1)), 1], [this.tail, Math.round(0.78 * (n - 1)), -1]]) {
      const a = sp[Math.max(0, i - 1)], b = sp[Math.min(n - 1, i + 1)];
      let sx = -(a.z - b.z), sz = a.x - b.x; const sl = Math.hypot(sx, sz) || 1;
      p.x = sp[i].x + (sx / sl) * side * (w.rad[i] + 1.5); p.z = sp[i].z + (sz / sl) * side * (w.rad[i] + 1.5);
      p.riding = null; p.lean = 0; p.crouch = 0;
      if (there) {
        // They've arrived: they join this settlement and run into its cave.
        const old = p.home; if (old && old.people) old.people = old.people.filter((q) => q !== p);
        p.home = there; there.people.push(p);
        p.mode = null; p.plan = []; p.goHome(true);
      } else p.startFlee(F, { x: w.head.x, z: w.head.z, len: w.len, w });
    }
    if (this.player) {
      who.ridden = null; who.unriddenT = 4;
      if (there) {
        if (who.stamina < 0.25) who.exhaustT = 12;
        who.say(this.arrived ? 'The riders let go of your plate and jump off, running into their cave. You\'re free!' + (who.exhaustT > 0 ? ' (But worn out: rest a moment.)' : '')
          : 'You\'re worn out, but they\'re nearly there: the riders slip off your back and run the rest of the way to their cave.', 6);
      } else {
        who.exhaustT = 12;
        who.say('The riders let go of your plates and slip off your back, running for the rocks. You\'re too worn out to chase them: you only want to rest.', 7);
      }
    } else {
      who.ridden = null; who.restT = 40; who.cooldown = Math.max(who.cooldown || 0, 60);
      if (who.setState) who.setState('roam');
    }
    this.end(true);
  }

  end(clean) {
    this.done = true;
    this.F.group.remove(this.ropes); this.ropes.geometry.dispose();
    for (const p of [this.hook, this.tail]) if (p && p.riding === this) { p.riding = null; p.lean = 0; if (!p.dead) p.goHome(); }
    if (!clean && this.who && this.who.ridden === this) this.who.ridden = null;
  }
}
