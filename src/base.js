// The stronghold: a brutalist fortress on a flat rock mesa, with a giant
// wedge-shaped keep, sloped-wall bunkers, a perimeter wall, a control tower,
// carrier landing pads and an ornithopter flight line.
import * as THREE from 'three';
import { BASE } from './terrain.js';
import { M, Builder, box, cyl, frustum, strut } from './kit.js';

const Y = BASE.h;

// Landing pads, in world coordinates (y = pad surface).
// The inner three, then two rings of pads across the enlarged base (none
// toward +z, where the flight lines run out to the gap in the wall).
const ring = (r, degs) => degs.map((deg) => [Math.cos((deg * Math.PI) / 180) * r, Math.sin((deg * Math.PI) / 180) * r]);
const RING = [...ring(770, [10, 50, 130, 170, -40, -140]), ...ring(1300, [0, 35, 145, 180, -30, -70, -110, -150])];
export const CARRIER_PADS = [[-330, 60], [0, 230], [330, 60], ...RING].map(([x, z]) => ({ x: BASE.x + x, y: Y + 2, z: BASE.z + z, r: 78 }));
// Four flight lines: the old one in front of the hangar, and three more behind it.
export const THOPTER_PADS = [430, 640, 850, 1060].flatMap((z) => Array.from({ length: 8 }, (_, i) => ({ x: BASE.x - 168 + i * 48, y: Y + 1, z: BASE.z + z })));

function wedge(width, depth, height, frontRun) {
  // Side profile: low front lip rising along a long slope to a flat roof.
  const s = new THREE.Shape();
  s.moveTo(0, 0); s.lineTo(0, height * 0.08); s.lineTo(frontRun, height); s.lineTo(depth, height); s.lineTo(depth, 0); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: width, bevelEnabled: false });
  g.rotateY(Math.PI / 2);       // profile now runs along -z, extrusion along +x
  g.translate(-width / 2, 0, 0);
  return g;                     // front edge at z=0, building extends to z=-depth
}

// Lattice mast: four legs with cross bracing, blinking light on top.
function mast(b, x, z, h, w = 6, y0 = 0) {
  const t = w * 0.25;
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) strut(b, M.steel, x + sx * w, y0, z + sz * w, x + sx * t, y0 + h, z + sz * t, 0.5, 4);
  for (let y = 0; y < h - 10; y += 14) {
    const k0 = w - (w - t) * (y / h), k1 = w - (w - t) * ((y + 14) / h), ya = y0 + y, yb = y0 + y + 14;
    strut(b, M.steel, x - k0, ya, z - k0, x + k1, yb, z - k1, 0.25, 3);
    strut(b, M.steel, x + k0, ya, z + k0, x - k1, yb, z + k1, 0.25, 3);
    strut(b, M.steel, x - k0, ya, z + k0, x - k1, yb, z - k1, 0.25, 3);
    strut(b, M.steel, x + k0, ya, z - k0, x + k1, yb, z + k1, 0.25, 3);
  }
  b.add(box(2.4, 2.4, 2.4), M.blinkRed, x, y0 + h + 1.2, z);
}

// Dish antenna on a pedestal, facing direction `ry`, tilted up.
function dish(b, x, y, z, r, ry) {
  b.add(cyl(r * 0.15, r * 0.25, r * 0.8, 8), M.concreteDark, x, y + r * 0.4, z);
  const g = new THREE.SphereGeometry(r, 18, 6, 0, Math.PI * 2, 0, 0.6).rotateX(-Math.PI / 2 + 0.7).rotateY(ry);
  b.add(g, M.hullLight, x, y + r * 0.9, z, 0, 0, 0, 1, 1, 1, { smooth: true });
}

function truck(b, x, z, ry) {
  const c = Math.cos(ry), s = Math.sin(ry);
  const at = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
  let [px, pz] = at(0, -2); b.add(box(6, 4.5, 10), M.hull, px, 3, pz, 0, ry, 0);
  [px, pz] = at(0, 5); b.add(box(5.6, 4, 4), M.hullDark, px, 3, pz, 0, ry, 0);
  [px, pz] = at(0, 7.1); b.add(box(4.4, 1.2, 0.3), M.glow, px, 4, pz, 0, ry, 0);
  for (const lz of [-5, 0, 5]) for (const lx of [-3, 3]) { [px, pz] = at(lx, lz); b.add(cyl(1.2, 1.2, 1, 8), M.rubber, px, 1.2, pz, 0, ry, Math.PI / 2); }
}

export function buildBase(scene) {
  const group = new THREE.Group();
  group.position.set(BASE.x, Y, BASE.z);
  const b = new Builder();
  const rand = (() => { let s = 4242; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
  const blocked = [];   // [x, z, radius] areas kept clear of filler buildings
  const block = (x, z, r) => blocked.push([x, z, r]);

  // ---- The keep: an enormous slanted wedge with a second tier.
  b.add(wedge(300, 190, 120, 120), M.concrete, 0, 0, -300);
  b.add(wedge(150, 70, 50, 50), M.concreteDark, 0, 120, -420);
  for (let i = 0; i < 9; i++) b.add(box(4, 60, 1.5), M.padDark, -120 + i * 30, 55, -490.6);   // rear slits
  for (let i = 0; i < 7; i++) b.add(box(260, 1.2, 1.5), M.concreteDark, 0, 16 + i * 14, -300 - 10 - i * 14.5, -0.82, 0, 0);
  // buttress fins standing proud of the slope
  for (const x of [-140, -100, -60, 60, 100, 140]) b.add(wedge(4, 128, 126, 126), M.concreteDark, x, 0, -296);
  // monumental gatehouse with a lit doorway
  b.add(frustum(84, 44, 46, 0.78), M.concreteDark, 0, 0, -286);
  b.add(box(44, 30, 1), M.padDark, 0, 15, -263.6);
  b.add(box(44, 1.6, 1.2), M.glow, 0, 31, -263.4);
  for (const s of [-1, 1]) b.add(box(1.6, 30, 1.2), M.glow, s * 22.6, 15, -263.4);
  // window slits along the side walls
  for (const s of [-1, 1]) for (const y of [30, 52, 74, 96]) for (let z = -430; z >= -484; z -= 9) b.add(box(0.8, 2.4, 5), M.glow, s * 150.4, y, z);
  // rooftop: dishes, vents, mast on the upper tier
  dish(b, -110, 120, -450, 16, 0.6);
  dish(b, 110, 120, -450, 16, -0.6);
  dish(b, -110, 120, -478, 10, 2.4);
  for (const [x, z] of [[-132, -428], [132, -428], [132, -482], [92, -482]]) {
    b.add(box(14, 6, 10), M.concreteDark, x, 123, z);
    grilleTop(b, x, 126.2, z, 12, 8);
  }
  mast(b, 0, -478, 70, 5, 170);   // on the upper tier roof
  block(0, -395, 190);
  block(0, -275, 60);

  // ---- Control tower with a rotating radar.
  b.add(frustum(34, 34, 170, 0.35), M.concreteDark, 250, 0, -330);
  b.add(box(30, 3, 30), M.concrete, 250, 92, -330);
  b.add(box(30.5, 1, 30.5), M.glow, 250, 90.4, -330);
  b.add(cyl(16, 12, 12, 8), M.concrete, 250, 176, -330);
  b.add(cyl(16.3, 16.3, 3, 8), M.glow, 250, 178, -330);
  b.add(cyl(17.5, 17.5, 2, 8), M.concreteDark, 250, 183, -330);
  b.add(cyl(0.8, 0.8, 50, 6), M.steel, 250, 205, -330);
  b.add(box(2, 2, 2), M.blinkRed, 250, 231, -330);
  block(250, -330, 40);

  // ---- Carrier pads: raised discs with markings, edge lights, floodlight masts, fuel points.
  for (const p of CARRIER_PADS) {
    const x = p.x - BASE.x, z = p.z - BASE.z;
    b.add(cyl(p.r, p.r + 4, 2, 48), M.padDark, x, 1, z);
    b.add(new THREE.TorusGeometry(p.r * 0.62, 1.6, 4, 48), M.concrete, x, 2.1, z, Math.PI / 2, 0, 0);
    b.add(box(p.r * 1.2, 0.5, 4), M.concrete, x, 2.1, z);
    b.add(box(4, 0.5, p.r * 1.2), M.concrete, x, 2.1, z);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      b.add(box(2.5, 1.2, 2.5), M.glow, x + Math.cos(a) * (p.r + 1), 2.4, z + Math.sin(a) * (p.r + 1));
      if (i % 2) b.add(box(7, 0.4, 3), i % 4 === 1 ? M.hazard : M.rubber, x + Math.cos(a) * (p.r - 6), 2.2, z + Math.sin(a) * (p.r - 6), 0, -a, 0);
    }
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4, mx = x + Math.cos(a) * (p.r + 14), mz = z + Math.sin(a) * (p.r + 14);
      strut(b, M.steel, mx, 0, mz, mx, 38, mz, 0.9, 6);
      b.add(box(7, 3, 3), M.hullDark, mx, 39, mz, 0.4, -a + Math.PI / 2, 0);
      b.add(box(6, 2, 0.4), M.glow, mx - Math.cos(a) * 1.7, 38.6, mz - Math.sin(a) * 1.7, 0.4, -a + Math.PI / 2, 0);
    }
    // refuelling point: tank, pump and hose stand
    const fx = x + (x < 0 ? -1 : 1) * (p.r + 24), fz = z - 30;
    b.add(cyl(6, 6, 18, 14), M.hullLight, fx, 9, fz, 0, 0, Math.PI / 2, 1, 1, 1, { smooth: true });
    b.add(box(12, 2, 4), M.concreteDark, fx, 1, fz);
    b.add(box(4, 6, 4), M.hazard, fx, 3, fz + 9);
    block(x, z, p.r + 40);
  }

  // ---- Spice silos: a cluster of domed tanks joined by catwalks.
  const SX = -380, SZ = -200;
  const silos = [[-40, -40], [10, -55], [55, -20], [-50, 15], [0, 0], [45, 35]];
  for (const [x, z] of silos) {
    b.add(cyl(15, 15, 52, 20), M.concrete, SX + x, 26, SZ + z, 0, 0, 0, 1, 1, 1, { smooth: true });
    b.add(new THREE.SphereGeometry(15, 20, 6, 0, Math.PI * 2, 0, Math.PI / 2), M.concreteDark, SX + x, 52, SZ + z, 0, 0, 0, 1, 0.45, 1, { smooth: true });
    for (const y of [10, 24, 38]) b.add(cyl(15.4, 15.4, 1.2, 20), M.concreteDark, SX + x, y, SZ + z);
    b.add(box(1.5, 52, 1.5), M.steel, SX + x + 15.5, 26, SZ + z);
  }
  for (let i = 1; i < silos.length; i++) {
    const [x0, z0] = silos[4], [x1, z1] = silos[i];
    if (i === 4) continue;
    strut(b, M.steel, SX + x0, 58, SZ + z0, SX + x1, 58, SZ + z1, 1.2, 4);
  }
  block(SX, SZ, 110);

  // ---- Fuel farm: horizontal tanks on saddles.
  const FX = 410, FZ = -150;
  for (let i = 0; i < 4; i++) {
    b.add(cyl(8, 8, 54, 16), M.hullLight, FX - 36 + i * 24, 10, FZ, Math.PI / 2, 0, 0, 1, 1, 1, { smooth: true });
    for (const z of [-18, 18]) b.add(box(14, 4, 3), M.concreteDark, FX - 36 + i * 24, 2, FZ + z);
  }
  strut(b, M.steel, FX - 40, 19, FZ - 30, FX + 40, 19, FZ - 30, 0.8);
  block(FX, FZ, 80);

  // ---- Ornithopter flight line.
  for (const p of THOPTER_PADS) {
    const x = p.x - BASE.x, z = p.z - BASE.z;
    b.add(box(38, 1, 38), M.padDark, x, 0.5, z);
    b.add(box(30, 0.3, 1.2), M.concrete, x, 1.1, z);
    b.add(box(1.2, 0.3, 30), M.hazard, x, 1.1, z);
    for (const c of [[-18, -18], [18, -18], [-18, 18], [18, 18]]) b.add(box(1.5, 1, 1.5), M.glow, x + c[0], 1.4, z + c[1]);
  }
  for (const z of [430, 640, 850, 1060]) block(0, z, 230);
  b.add(frustum(260, 50, 22, 0.75), M.concreteDark, 0, 0, 500);                                // hangar bunker
  b.add(box(220, 7, 1), M.glow, 0, 5, 474.7);
  for (let i = 0; i < 6; i++) b.add(box(30, 14, 1), M.padDark, -100 + i * 40, 7, 475.4);         // hangar doors

  // ---- Roads linking gate, pads, silos and flight line.
  const roads = [[0, -262, 0, 380], [-330, 60, 330, 60], [-330, 60, SX, SZ], [0, 0, FX, FZ],
    // out to the new pads on the outer ring
    ...RING.map(([x, z]) => { const r = Math.hypot(x, z), k = r > 1000 ? 0.62 : 0.5; return [x * (1 - 90 / r), z * (1 - 90 / r), x * k, z * k]; })];
  for (const [x0, z0, x1, z1] of roads) {
    const len = Math.hypot(x1 - x0, z1 - z0), a = Math.atan2(x1 - x0, z1 - z0);
    b.add(box(22, 0.3, len), M.padDark, (x0 + x1) / 2, 0.15, (z0 + z1) / 2, 0, a, 0);
    for (let d = 0; d < len; d += 30) b.add(box(1, 0.35, 12), M.concrete, x0 + Math.sin(a) * d, 0.2, z0 + Math.cos(a) * d, 0, a, 0);
    for (let d = 0; d < len; d += 35) block(x0 + Math.sin(a) * d, z0 + Math.cos(a) * d, 16);
    for (let k = 0; k < len / 90; k++) {
      const d = rand() * len, side = rand() < 0.5 ? -1 : 1;
      truck(b, x0 + Math.sin(a) * d + Math.cos(a) * side * 18, z0 + Math.cos(a) * d - Math.sin(a) * side * 18, a + (rand() < 0.5 ? 0 : Math.PI));
    }
  }

  // ---- Perimeter wall: battered segments with watchtowers.
  const R = BASE.r - 16, SEG = Math.round(56 * BASE.r / 640);
  for (let i = 0; i < SEG; i++) {
    const a = (i / SEG) * Math.PI * 2;
    if (Math.sin(a) > 0.95) continue;  // gap facing the flight line
    const len = (2 * Math.PI * R) / SEG * 0.9;
    const wx = Math.cos(a) * R, wz = Math.sin(a) * R;
    b.add(frustum(len, 10, 18, 0.55), M.concrete, wx, 0, wz, 0, -a + Math.PI / 2, 0);
    if (i % 7 === 3) {
      b.add(frustum(24, 24, 36, 0.6), M.concreteDark, wx, 0, wz, 0, -a, 0);
      b.add(box(16, 6, 16), M.concrete, wx, 38, wz, 0, -a, 0);
      b.add(box(16.4, 1.2, 16.4), M.glow, wx, 37, wz, 0, -a, 0);
      b.add(box(1.6, 1.6, 1.6), M.blinkRed, wx, 42, wz);
    }
  }
  mast(b, -520, 230, 110);
  mast(b, 480, 300, 90);
  mast(b, -200, -560, 100);
  mast(b, 0, -820, 120);
  mast(b, -720, 420, 95);
  mast(b, 720, 420, 95);
  [-90, -10, 60, 120, 190, 15, -130, -50, 165].forEach((deg, i) => {   // round the outer ring
    const a = (deg * Math.PI) / 180, r = i % 2 ? 1460 : 1050;
    mast(b, Math.cos(a) * r, Math.sin(a) * r, 90 + (i % 3) * 12);
  });

  // ---- Filler: sloped-wall bunkers and slabs packed between the major structures.
  let placed = 0;
  for (let tries = 0; tries < 7000 && placed < 380; tries++) {
    const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * (BASE.r - 70);
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    const w = 25 + rand() * 60, dd = 25 + rand() * 60, h = 8 + rand() * rand() * 45;
    const r = Math.hypot(w, dd) / 2;
    if (blocked.some(([bx, bz, br]) => Math.hypot(x - bx, z - bz) < br + r)) continue;
    const ry = Math.round(rand() * 4) * (Math.PI / 2);
    const top = 0.55 + rand() * 0.3;
    b.add(frustum(w, dd, h, top), rand() < 0.7 ? M.concrete : M.concreteDark, x, 0, z, 0, ry, 0);
    if (rand() < 0.6) b.add(box(w * 0.3, 1, 1), M.glow, x, h * 0.4, z + dd / 2 * (1 - 0.4 * (1 - top)) + 0.3);
    if (rand() < 0.6) {                                    // rooftop plant
      b.add(box(w * top * 0.35, 3, dd * top * 0.3), M.concreteDark, x + w * 0.1, h + 1.5, z);
      if (rand() < 0.5) b.add(cyl(2, 2, 6, 8), M.steel, x - w * top * 0.25, h + 3, z - dd * top * 0.2);
    }
    block(x, z, r + 6);
    placed++;
  }

  b.build(group);

  // Moving part: the tower radar.
  const radar = new THREE.Group();
  radar.position.set(250, 184, -330);
  const rb = new Builder();
  rb.add(cyl(1.5, 2, 5, 8), M.steel, 0, 2.5, 0);
  rb.add(box(34, 5, 1.5), M.hullLight, 0, 7, 1, -0.2, 0, 0);
  rb.add(box(30, 0.8, 4), M.steel, 0, 4.6, 0);
  rb.build(radar);
  group.add(radar);

  scene.add(group);
  return {
    group,
    update(t) { radar.rotation.y = t * 0.9; },
  };
}

function grilleTop(b, x, y, z, w, d) {
  for (let i = 0; i < 6; i++) b.add(box(w, 0.4, d / 6 * 0.7), M.steel, x, y, z - d / 2 + (i + 0.5) * d / 6, -0.5, 0, 0);
}
