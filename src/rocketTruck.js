// The rocket truck: a big eight-wheeled launcher that rides with some patrols
// (patrols.js). A cab up front, an equipment body with a railed roof behind
// it, and at the back a turntable carrying two pods of six rocket tubes that
// swing round and lift to fire. Stabiliser jacks drop to the sand before it
// shoots. Painted in olive and maroon camouflage, with a few tufts of dry
// scrub tucked into the back as cover.
//
// Built along +z (the cab at the front), from the sand up (y = 0).
// Also the rocket itself (makeRocket).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.1, flatShading: true });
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
const box = (L, c, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) => paint(L, new THREE.BoxGeometry(w, h, d), c, x, y, z, rx, ry, rz);
const cyl = (L, c, r0, r1, h, seg, x, y, z, rx = 0, ry = 0, rz = 0) => paint(L, new THREE.CylinderGeometry(r0, r1, h, seg), c, x, y, z, rx, ry, rz);

const OLIVE = '#6c7843', OLIVE_LT = '#86904f', OLIVE_DK = '#4f5833', MAROON = '#6b3c35', MAROON_DK = '#552e2a';
const FRAME = '#2f3124', TYRE = '#1b1a17', HUB = '#5b6338', GLASS = '#1f2c33', METAL = '#3a3a36', RED = '#9c2a22', LAMP = '#e8e0b8', AMBER = '#d9902a';

export const TRUCK = {
  len: 10.6, wide: 2.6,
  wheelR: 0.6,
  axles: [3.55, 2.25, -1.75, -3.05],     // wheel z positions
  wheelX: 1.12,
  podPivot: { y: 2.05, z: -4.15 },       // where the launcher hinges, on the turntable
  turntable: { y: 1.45, z: -2.6 },
  jacks: [[-1.3, -4.6], [1.3, -4.6], [-1.45, -0.27], [1.45, -0.27]],
  tubes: [],                              // muzzle positions in the pod's frame (filled below)
};

// A camouflage blotch: a thin irregular patch laid on a flat side.
function blotch(L, c, x, y, z, w, h, side, rot = 0) {
  // side: 'x' (on a face pointing ±x) or 'z' (±z)
  const t = 0.02;
  if (side === 'x') { box(L, c, t, h, w, x, y, z, rot, 0, 0); box(L, c, t, h * 0.6, w * 0.6, x, y + h * 0.35, z + w * 0.3, rot * 0.5); }
  else { box(L, c, w, h, t, x, y, z, 0, 0, rot); box(L, c, w * 0.6, h * 0.55, t, x + w * 0.35, y - h * 0.3, z, 0, 0, rot * 0.5); }
}

function bodyGeometry() {
  const L = [];
  // ---- chassis: two long rails, cross members, bumpers
  for (const s of [-1, 1]) box(L, FRAME, 0.22, 0.32, 9.6, s * 0.55, 0.95, -0.1);
  for (const z of [4.4, 2.9, 1.0, -0.8, -2.4, -4.1]) box(L, FRAME, 1.3, 0.18, 0.2, 0, 0.95, z);
  box(L, FRAME, 2.5, 0.32, 0.28, 0, 0.75, 5.05);                         // front bumper
  for (const s of [-1, 1]) { box(L, '#1f1f1c', 0.14, 0.2, 0.18, s * 0.85, 0.72, 5.24); paint(L, new THREE.TorusGeometry(0.09, 0.03, 5, 10), METAL, s * 0.85, 0.55, 5.25, 0, Math.PI / 2, 0); }   // tow hooks
  box(L, FRAME, 2.3, 0.26, 0.2, 0, 0.85, -4.95);                         // rear bumper
  for (const s of [-1, 1]) { box(L, RED, 0.26, 0.12, 0.04, s * 0.9, 0.9, -5.06); box(L, AMBER, 0.12, 0.12, 0.04, s * 0.6, 0.9, -5.06); }   // tail lights
  // ---- axles, diffs and springs
  for (const z of TRUCK.axles) {
    cyl(L, METAL, 0.09, 0.09, 2.1, 8, 0, 0.6, z, 0, 0, Math.PI / 2);
    paint(L, new THREE.SphereGeometry(0.22, 8, 6), METAL, 0, 0.6, z);
    for (const s of [-1, 1]) box(L, '#26261f', 0.14, 0.12, 1.0, s * 0.62, 0.82, z);
  }
  // ---- cab
  const cz = 3.85, cw = 2.5;
  box(L, OLIVE, cw, 1.5, 2.1, 0, 2.05, cz);                              // cab block
  box(L, OLIVE, cw, 0.55, 0.7, 0, 1.55, cz + 1.15);                       // nose under the windscreen
  box(L, OLIVE_DK, cw + 0.04, 0.12, 2.15, 0, 2.83, cz - 0.02);            // roof edge
  box(L, OLIVE, 2.3, 0.12, 1.8, 0, 2.92, cz - 0.1);                        // roof
  // windscreen (two panes, raked back) and its frame
  for (const s of [-1, 1]) box(L, GLASS, 1.08, 0.72, 0.05, s * 0.6, 2.38, cz + 1.07, -0.18);
  box(L, OLIVE_DK, 0.1, 0.76, 0.07, 0, 2.38, cz + 1.08, -0.18);
  box(L, OLIVE_DK, 2.42, 0.08, 0.08, 0, 2.77, cz + 1.0);
  box(L, OLIVE_DK, 2.42, 0.08, 0.08, 0, 2.0, cz + 1.12);
  // side windows and doors
  for (const s of [-1, 1]) {
    box(L, GLASS, 0.04, 0.55, 0.95, s * (cw / 2 + 0.01), 2.42, cz + 0.35);
    box(L, OLIVE_DK, 0.03, 1.2, 0.04, s * (cw / 2 + 0.02), 1.95, cz + 0.88);    // door seams
    box(L, OLIVE_DK, 0.03, 1.2, 0.04, s * (cw / 2 + 0.02), 1.95, cz - 0.25);
    box(L, METAL, 0.05, 0.05, 0.22, s * (cw / 2 + 0.04), 2.0, cz - 0.1);        // handle
    box(L, METAL, 0.05, 0.06, 0.5, s * (cw / 2 + 0.05), 1.15, cz + 0.3);        // step
    box(L, METAL, 0.05, 0.06, 0.5, s * (cw / 2 + 0.05), 0.72, cz + 0.3);
    // mirror on an arm
    box(L, METAL, 0.35, 0.04, 0.04, s * (cw / 2 + 0.18), 2.6, cz + 0.95);
    box(L, '#20201c', 0.08, 0.42, 0.2, s * (cw / 2 + 0.38), 2.45, cz + 0.95);
    box(L, '#8fa3ad', 0.01, 0.36, 0.16, s * (cw / 2 + 0.33), 2.45, cz + 0.95);
    // headlights, indicators, mudguards over the front wheels
    cyl(L, LAMP, 0.13, 0.13, 0.06, 12, s * 0.92, 1.55, cz + 1.53, Math.PI / 2);
    cyl(L, '#2a2a26', 0.16, 0.16, 0.04, 12, s * 0.92, 1.55, cz + 1.5, Math.PI / 2);
    box(L, AMBER, 0.14, 0.08, 0.04, s * 1.12, 1.55, cz + 1.53);
    for (const z of [3.55, 2.25]) { box(L, OLIVE_DK, 0.5, 0.06, 1.35, s * 1.12, 1.32, z); box(L, OLIVE_DK, 0.5, 0.35, 0.06, s * 1.12, 1.15, z - 0.67); }
    // camouflage on the cab sides
    blotch(L, MAROON, s * (cw / 2 + 0.015), 1.85, cz - 0.5, 0.9, 0.7, 'x', 0.2);
    blotch(L, MAROON, s * (cw / 2 + 0.015), 2.55, cz + 0.75, 0.5, 0.3, 'x', -0.3);
  }
  // grille with slats, and the badge plate
  box(L, '#262722', 1.4, 0.48, 0.05, 0, 1.55, cz + 1.52);
  for (let i = 0; i < 6; i++) box(L, OLIVE_DK, 1.36, 0.035, 0.06, 0, 1.36 + i * 0.075, cz + 1.54);
  box(L, MAROON, 2.4, 0.3, 0.02, 0, 2.62, cz - 1.06);                      // a maroon band on the cab's back
  // roof: hatch ring, light bar, aerial
  cyl(L, OLIVE_DK, 0.42, 0.42, 0.12, 14, 0.45, 3.02, cz - 0.3);
  cyl(L, '#191a16', 0.34, 0.34, 0.13, 14, 0.45, 3.03, cz - 0.3);
  box(L, '#20201c', 1.3, 0.1, 0.16, -0.3, 3.03, cz + 0.65);
  for (let i = 0; i < 4; i++) box(L, LAMP, 0.18, 0.06, 0.04, -0.8 + i * 0.33, 3.04, cz + 0.74);
  cyl(L, METAL, 0.01, 0.014, 2.2, 4, -1.05, 4.0, cz - 0.8);
  cyl(L, '#20201c', 0.05, 0.05, 0.12, 6, -1.05, 2.95, cz - 0.8);
  // ---- equipment body behind the cab: lockers, railings, spare wheel
  const ez = 1.55;
  box(L, OLIVE, 2.4, 1.6, 1.7, 0, 2.0, ez);
  for (const s of [-1, 1]) {
    // locker doors with handles and hinges
    for (const dz of [-0.42, 0.42]) {
      box(L, OLIVE_DK, 0.03, 1.2, 0.04, s * 1.215, 2.0, ez + dz + 0.38);
      box(L, METAL, 0.04, 0.2, 0.05, s * 1.225, 2.0, ez + dz);
    }
    blotch(L, MAROON, s * 1.212, 2.1, ez - 0.2, 1.0, 1.05, 'x', 0.1);
    blotch(L, MAROON_DK, s * 1.214, 1.55, ez + 0.5, 0.45, 0.35, 'x', -0.4);
    // railing on the roof: posts and two rails
    for (const z of [ez - 0.8, ez - 0.27, ez + 0.27, ez + 0.8]) cyl(L, METAL, 0.025, 0.025, 0.5, 5, s * 1.12, 3.05, z);
    for (const y of [3.05, 3.28]) cyl(L, METAL, 0.022, 0.022, 1.65, 5, s * 1.12, y, ez, Math.PI / 2);
    // side fuel tank and battery box under the body
    cyl(L, OLIVE_LT, 0.3, 0.3, 1.1, 14, s * 1.05, 0.9, 0.35, Math.PI / 2);
    for (const dz of [-0.4, 0.4]) cyl(L, '#262722', 0.31, 0.31, 0.04, 14, s * 1.05, 0.9, 0.35 + dz, Math.PI / 2);
    box(L, OLIVE_DK, 0.4, 0.45, 0.5, s * 1.05, 0.95, -0.6);
    // rear mudguards
    for (const z of [-1.75, -3.05]) box(L, OLIVE_DK, 0.5, 0.06, 1.3, s * 1.12, 1.32, z);
  }
  for (const z of [ez - 0.8, ez + 0.8]) cyl(L, METAL, 0.022, 0.022, 2.24, 5, 0, 3.28, z, 0, 0, Math.PI / 2);
  box(L, OLIVE_DK, 0.6, 0.35, 0.45, 0.55, 2.98, ez + 0.2);                 // a crate on the roof
  box(L, '#3d4a2c', 0.45, 0.25, 0.7, -0.5, 2.93, ez - 0.25);              // rolled tarp
  cyl(L, TYRE, 0.55, 0.55, 0.32, 16, 0, 2.0, ez - 0.95, Math.PI / 2);    // spare wheel on the back of the body
  cyl(L, HUB, 0.25, 0.25, 0.34, 10, 0, 2.0, ez - 0.95, Math.PI / 2);
  // ---- rear deck that the turntable stands on
  box(L, OLIVE_DK, 2.3, 0.22, 4.4, 0, 1.25, -2.65);
  for (const s of [-1, 1]) { box(L, OLIVE, 0.08, 0.32, 4.4, s * 1.15, 1.25, -2.65); blotch(L, MAROON, s * 1.2, 1.25, -3.2, 1.3, 0.28, 'x'); }
  // dry scrub tucked into the back as cover (the photo look)
  const scrub = ['#7d7046', '#6e6540', '#8a7c52', '#5d5a3a'];
  for (let i = 0; i < 9; i++) {
    const a = i * 2.1, x = Math.sin(a) * 0.9, z = -3.2 - (i % 3) * 0.55;
    paint(L, new THREE.IcosahedronGeometry(0.35 + (i % 3) * 0.12, 0), scrub[i % 4], x, 1.6 + (i % 2) * 0.25, z, i, i * 0.7, 0, 1, 0.7, 1);
  }
  return mergeGeometries(L);
}

function turntableGeometry() {
  const L = [];
  cyl(L, OLIVE_DK, 1.0, 1.05, 0.3, 18, 0, 0.0, 0);
  cyl(L, FRAME, 0.85, 0.85, 0.05, 18, 0, 0.17, 0);
  // the two side cheeks the pod hinges between, and the ram mounts
  for (const s of [-1, 1]) {
    box(L, OLIVE, 0.16, 0.75, 1.3, s * 1.0, 0.45, -1.2);
    box(L, OLIVE_DK, 0.2, 0.16, 0.2, s * 0.55, 0.25, 0.6);
  }
  box(L, METAL, 0.5, 0.4, 0.5, 0.4, 0.35, 0.3);                           // hydraulic pump
  cyl(L, OLIVE_LT, 0.14, 0.14, 0.55, 10, -0.45, 0.42, 0.2, Math.PI / 2);   // accumulator
  return mergeGeometries(L);
}

// The pod: hinged at its back end (origin), along +z, two blocks of six tubes.
const POD_LEN = 5.3;
function podGeometry() {
  const L = [];
  for (const s of [-1, 1]) {
    const bx = s * 0.52;
    box(L, OLIVE_LT, 0.98, 0.72, POD_LEN, bx, 0.45, POD_LEN / 2);         // block shell
    // ribs and cross braces down the sides and top
    for (let i = 0; i <= 6; i++) {
      const z = 0.25 + i * (POD_LEN - 0.5) / 6;
      box(L, OLIVE, 1.02, 0.78, 0.08, bx, 0.45, z);
    }
    for (let i = 0; i < 3; i++) {
      const z0 = 0.5 + i * 1.6;
      box(L, OLIVE_DK, 0.03, 0.06, 1.75, s * 1.02, 0.45, z0 + 0.8, 0.38);
      box(L, OLIVE_DK, 0.03, 0.06, 1.75, s * 1.02, 0.45, z0 + 0.8, -0.38);
    }
    box(L, OLIVE_DK, 0.04, 0.1, POD_LEN, s * 1.02, 0.8, POD_LEN / 2);     // top rail
    blotch(L, MAROON, s * 1.015, 0.42, POD_LEN * 0.55, 1.6, 0.5, 'x', 0.15);
    // the muzzle face: a dark plate with six tube mouths, rocket noses showing
    box(L, '#1e1f1a', 0.92, 0.66, 0.05, bx, 0.45, POD_LEN + 0.01);
    for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) {
      const x = bx + (c - 1) * 0.28, y = 0.3 + r * 0.3;
      cyl(L, '#0c0c0b', 0.12, 0.12, 0.06, 10, x, y, POD_LEN + 0.03, Math.PI / 2);
      paint(L, new THREE.ConeGeometry(0.09, 0.18, 8), '#8d8f86', x, y, POD_LEN - 0.04, Math.PI / 2);
      TRUCK.tubes.push({ x, y, z: POD_LEN + 0.2 });
    }
    // red end caps at the back, like covers over the tube breeches
    box(L, RED, 0.94, 0.68, 0.06, bx, 0.45, -0.02);
    for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) cyl(L, '#b33a2e', 0.11, 0.11, 0.05, 10, bx + (c - 1) * 0.28, 0.3 + r * 0.3, -0.06, Math.PI / 2);
  }
  // the cradle frame under the pods, and lifting lugs
  box(L, FRAME, 1.9, 0.14, POD_LEN - 0.4, 0, 0.02, POD_LEN / 2);
  for (const z of [1.2, 3.8]) for (const s of [-1, 1]) paint(L, new THREE.TorusGeometry(0.07, 0.02, 4, 8), METAL, s * 0.75, 0.86, z, 0, Math.PI / 2, 0);
  cyl(L, METAL, 0.12, 0.12, 2.2, 10, 0, 0.05, 0.05, 0, 0, Math.PI / 2);   // the hinge pin
  return mergeGeometries(L);
}

function wheelGeometry() {
  const L = [], r = TRUCK.wheelR;
  cyl(L, TYRE, r, r, 0.42, 18, 0, 0, 0, 0, 0, Math.PI / 2);
  for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2; box(L, '#121110', 0.46, 0.09, 0.12, 0, Math.sin(a) * (r - 0.02), Math.cos(a) * (r - 0.02), a); }   // tread lugs
  cyl(L, HUB, r * 0.52, r * 0.52, 0.44, 12, 0, 0, 0, 0, 0, Math.PI / 2);
  cyl(L, '#3c4226', r * 0.2, r * 0.2, 0.48, 8, 0, 0, 0, 0, 0, Math.PI / 2);
  for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; cyl(L, METAL, 0.025, 0.025, 0.47, 5, 0, Math.sin(a) * r * 0.35, Math.cos(a) * r * 0.35, 0, 0, Math.PI / 2); }   // wheel nuts
  return mergeGeometries(L);
}
function jackGeometry() {   // the outer sleeve, fixed to the frame (its top at the origin)
  const L = [];
  cyl(L, OLIVE_DK, 0.12, 0.12, 0.6, 8, 0, -0.3, 0);
  box(L, FRAME, 0.3, 0.12, 0.3, 0, -0.02, 0);
  return mergeGeometries(L);
}
function footGeometry() {    // the rod and foot pad that slide down out of it (pad at the origin)
  const L = [];
  cyl(L, METAL, 0.075, 0.075, 0.8, 8, 0, 0.4, 0);
  cyl(L, FRAME, 0.3, 0.34, 0.08, 10, 0, 0.04, 0);
  return mergeGeometries(L);
}

let G = null;
const geos = () => G || (G = { body: bodyGeometry(), turn: turntableGeometry(), pod: podGeometry(), wheel: wheelGeometry(), jack: jackGeometry(), foot: footGeometry(), ram: (() => { const L = []; cyl(L, METAL, 0.09, 0.09, 1, 8, 0, 0.5, 0); cyl(L, OLIVE_LT, 0.13, 0.13, 0.55, 8, 0, 0.28, 0); return mergeGeometries(L); })() });

// The parts that move: wheels, turntable, pod (elevation), rams, jacks.
export function makeRocketTruck() {
  const g = geos(), root = new THREE.Group();
  root.add(new THREE.Mesh(g.body, mat));
  const wheels = [];
  for (const z of TRUCK.axles) for (const s of [-1, 1]) {
    const w = new THREE.Mesh(g.wheel, mat); w.position.set(s * TRUCK.wheelX, TRUCK.wheelR, z); root.add(w); wheels.push(w);
  }
  const turn = new THREE.Group(); turn.position.set(0, TRUCK.turntable.y, TRUCK.turntable.z); root.add(turn);
  turn.add(new THREE.Mesh(g.turn, mat));
  const pod = new THREE.Group(); pod.position.set(0, TRUCK.podPivot.y - TRUCK.turntable.y, TRUCK.podPivot.z - TRUCK.turntable.z); turn.add(pod);
  pod.add(new THREE.Mesh(g.pod, mat));
  const rams = [-1, 1].map((s) => { const m = new THREE.Mesh(g.ram, mat); turn.add(m); return { m, s }; });
  const jacks = TRUCK.jacks.map(([x, z]) => { const m = new THREE.Mesh(g.jack, mat); m.position.set(x, 1.15, z); root.add(m); const f = new THREE.Mesh(g.foot, mat); f.position.set(x, 0.62, z); root.add(f); return f; });
  return { root, wheels, turn, pod, rams, jacks };
}

// Pose the moving parts: yaw of the turntable, elevation of the pod (rad), jacks 0 up … 1 down.
const va = new THREE.Vector3(), vb = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
export function poseRocketTruck(t, yaw, elev, jacks) {
  t.turn.rotation.y = yaw;
  t.pod.rotation.x = -elev;
  // rams: from a mount on the turntable to a point under the pod
  for (const r of t.rams) {
    va.set(r.s * 0.55, 0.25, 0.6);
    vb.set(r.s * 0.55, -0.05, 2.6).applyEuler(t.pod.rotation).add(t.pod.position);
    const d = vb.clone().sub(va), len = d.length();
    r.m.position.copy(va); r.m.quaternion.setFromUnitVectors(up, d.normalize()); r.m.scale.set(1, len, 1);
  }
  for (const j of t.jacks) j.position.y = 0.62 - jacks * 0.62;   // foot pad from tucked up to the sand
}

// A rocket: a slim olive body along +z with a red-banded nose, fins, and a flame.
let RG = null;
export function makeRocket() {
  if (!RG) {
    const L = [];
    cyl(L, '#7c8452', 0.13, 0.13, 2.6, 10, 0, 0, 0, Math.PI / 2);
    paint(L, new THREE.ConeGeometry(0.13, 0.55, 10), '#8d8f86', 0, 0, 1.57, Math.PI / 2);
    cyl(L, RED, 0.135, 0.135, 0.12, 10, 0, 0, 1.1, Math.PI / 2);
    cyl(L, '#2a2a26', 0.1, 0.12, 0.2, 10, 0, 0, -1.38, Math.PI / 2);
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; box(L, OLIVE_DK, 0.02, 0.3, 0.45, Math.sin(a) * 0.2, Math.cos(a) * 0.2, -1.05, 0, 0, a); }
    RG = { body: mergeGeometries(L), flame: new THREE.ConeGeometry(0.16, 1.6, 8).rotateX(-Math.PI / 2).translate(0, 0, -2.25),
      flameMat: new THREE.MeshBasicMaterial({ color: '#ffb54a', transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }) };
  }
  const g = new THREE.Group();
  g.add(new THREE.Mesh(RG.body, mat));
  const flame = new THREE.Mesh(RG.flame, RG.flameMat); g.add(flame);
  return { root: g, flame };
}
