// Patrols: crews from the stronghold (the people who run the harvesters, not
// the sand folk) crossing the open desert in groups: 1 to 4 jeeps and 2 to 6
// people on foot, in fatigues, helmets and goggles, with packs and vests.
//
// Some carry rifles, and some jeeps have a mounted gun: when they spot a
// worm at the surface close by, the gunmen stop and shoot at it. The others
// (and the unarmed jeeps) run. A worm that dives out of sight is lost to
// them after a while, and they carry on.
//
// Damage is a fixed amount per bullet, a little less the bigger you are,
// while your health grows with every level: their guns can kill a worm not
// much bigger than a jeep, but a big worm can ride out the fire and eat them.
// From 8 m long you can swallow one on foot (a quarter of a level each); from
// 20 m a whole jeep with the crew in it (a quarter of a level for each one).
//
// Patrols are made out of sight, 1 to 1.5 km off, cross the land round you,
// and are taken away once they're far behind.
//
// How they treat you depends on your size (tierOf):
//   under 20 m   they hunt you;
//   20–60 m      they fight but keep their distance, and the jeeps pull back
//                when you charge (their guns still firing);
//   60–150 m     they shoot for a second or two, then run for it: jeeps flee
//                at full speed with their turrets firing back, and the crew
//                radio for two ornithopters (convoy.js callBackup), ~30 s out;
//   150 m and up they panic and scatter on sight; one or two radio for help
//                (2–4 ornithopters), and some drop explosive charges in the
//                sand as they flee: they tick (your vibration sense feels
//                them), and go off when the fuse runs out or a worm touches
//                them. Deep under the sand, the sand takes most of the blast.
// Bullets: an average patrol (1–2 jeep guns, 2–3 rifles) firing nonstop
// takes about 1350/length % of your health per 10 s (about 90% at 15 m,
// 22% at 60 m, 9% at 149 m): measured as 600/length on 2026-12-16, then
// raised 50% twice.
//
// Three patrols in ten bring a rocket truck (rocketTruck.js). It stops, drops
// its jacks, swings its launcher round and fires one rocket at a time: you
// feel the rumble just before. The rocket climbs to 70 m, turns over and homes
// on any part of you showing above the sand. Get all of you under before it
// arrives and it hits the sand instead; a worm 25 m or shorter it kills
// outright, bigger ones it badly hurts (90% of your health … 55% from 150 m).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { surfaceInfo } from './terrain.js';
import { groundAt, groundBase } from './ecology.js';
import { xpNeeded, bodyLength } from './player.js';
import { EAT_LEN } from './folk.js';
import { quickAt } from './gulp.js';
import { glide, heard } from './share.js';
import { makeRocketTruck, poseRocketTruck, makeRocket, TRUCK } from './rocketTruck.js';

// One material for everything (colours painted on per piece), as for the sand folk.
const folkMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.05, flatShading: true, side: THREE.DoubleSide });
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

const JEEP_EAT_LEN = 20;          // body length (m) from which you can swallow a jeep
const MAX_PATROLS = 2;
const SPAWN_MIN = 900, SPAWN_MAX = 1400, GONE = 3000;
const SIGHT = 280;                 // they spot a worm at the surface this close
const RIFLE_RANGE = 190, GUN_RANGE = 260;
const RIFLE_DMG = 11.25, GUN_DMG = 18;  // health per bullet that hits (before the size factor); 2.25× the old 5 and 8 (user raised it 50% twice, 2026-12-16)
const BULLET_SPEED = 420;
const MODES = ['walk', 'run', 'aim', 'stand'];
const r2 = (v) => Math.round(v * 100) / 100;
const WALK = 1.4, RUN = 4.6, DRIVE = 4, FLEE_DRIVE = 15;
const LOSE_SIGHT = 8;              // seconds without seeing the worm before they give up
const TRUCK_CHANCE = 0.3;          // patrols that bring a rocket truck
const TRUCK_EAT_LEN = 50;          // body length (m) from which you can swallow the rocket truck
const ROCKET_RANGE = 650;          // the truck fires at a worm it can see this close
const ROCKET_APEX = 70;            // a rocket climbs this high (m above its launcher) before it turns over
const ROCKET_CD = 14;              // seconds between rockets
const RUMBLE = 2.5;                // seconds of warning (the rumble) before each launch
const CHARGE_FUSE = 25, CHARGE_BLAST = 16;
// Your size decides how they treat you: 0 hunt · 1 keep their distance · 2 shoot, then run · 3 panic.
export const tierOf = (len) => (len < 20 ? 0 : len < 60 ? 1 : len < 150 ? 2 : 3);

const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const angleTo = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
// Rock, or the foot of a cliff: the drawn ground there (a mesh triangle
// spanning sand and rock) climbs the cliff face well above the sand itself, so
// anything standing there would be stuck up on the wall. Treat it as rock.
const rock = (x, z) => { const i = surfaceInfo(x, z); return i.rock || groundBase(x, z) > i.sand + 1.5; };
// The ground under one wheel, never more than a little off the ground under
// the middle: a wheel touching a cliff mustn't lift the whole vehicle up the
// rock face and tip it on end.
// (At most as steep as a steep dune face, ~32 degrees, out to that wheel.)
const wheelGround = (x, z, g0, d) => clamp(groundAt(x, z), g0 - d * 0.62, g0 + d * 0.62);
const cDust = new THREE.Color('#c99a6c'), cFlash = new THREE.Color('#ffe4a0');
const UP = new THREE.Vector3(0, 1, 0), ZF = new THREE.Vector3(0, 0, 1), tv = new THREE.Vector3();
const cFire = new THREE.Color('#ff9a3c'), cHot = new THREE.Color('#ffd27a'), cSmoke = new THREE.Color('#3b3430'), cTrail = new THREE.Color('#b9b2a6');

// ---------------------------------------------------------------- models
// Fatigues, vest and helmet colours (three kits), and skins.
const KITS = [
  { cloth: '#6b6a52', vest: '#4a4e3c', helm: '#565c46', patch: '#8a7a4e' },
  { cloth: '#7d7260', vest: '#5a5244', helm: '#6a6050', patch: '#4e5a3c' },
  { cloth: '#5f6466', vest: '#43494b', helm: '#4f5558', patch: '#7a6a4a' },
];
const SKINS = ['#c49070', '#9a6a4c', '#6e4a34', '#dcae8c'];
const GLOVE = '#2b2723', BOOT = '#2a241f', SOLE = '#151210', STRAP = '#33302a', GLASS = '#1a2a33', METAL = '#2a2a2a', BUCKLE = '#a8946a';
const HIP = 0.95;
const SHOULDER = [0.23, 1.47];

function bodyGeometry(kit, skin, radio) {
  const L = [], c = kit.cloth, v = kit.vest, dk = new THREE.Color(v).multiplyScalar(0.75);
  // Hips and torso.
  paint(L, new THREE.CylinderGeometry(0.16, 0.17, 0.22, 10), c, 0, 1.0, 0, 0, 0, 0, 1, 1, 0.8);
  paint(L, new THREE.CylinderGeometry(0.21, 0.16, 0.5, 10), c, 0, 1.26, 0, 0, 0, 0, 1, 1, 0.74);
  for (const s of [-1, 1]) paint(L, new THREE.SphereGeometry(0.08, 8, 6), c, s * 0.21, 1.46, 0);
  // Vest: front and back plates, pouches, shoulder straps, a collar.
  paint(L, new THREE.BoxGeometry(0.38, 0.4, 0.07), v, 0, 1.27, 0.115);
  paint(L, new THREE.BoxGeometry(0.38, 0.42, 0.07), v, 0, 1.28, -0.115);
  for (const s of [-1, 1]) paint(L, new THREE.BoxGeometry(0.06, 0.42, 0.22), v, s * 0.19, 1.27, 0);
  for (let k = -1; k <= 1; k++) paint(L, new THREE.BoxGeometry(0.095, 0.13, 0.06), dk, k * 0.115, 1.17, 0.17);   // magazine pouches
  for (const s of [-1, 1]) paint(L, new THREE.BoxGeometry(0.08, 0.08, 0.05), dk, s * 0.1, 1.36, 0.165);          // chest pockets
  paint(L, new THREE.BoxGeometry(0.06, 0.05, 0.012), kit.patch, -0.1, 1.42, 0.152);                              // a name tape
  for (const s of [-1, 1]) paint(L, new THREE.BoxGeometry(0.07, 0.03, 0.3), STRAP, s * 0.13, 1.49, 0);
  paint(L, new THREE.CylinderGeometry(0.1, 0.12, 0.06, 10), c, 0, 1.52, 0);                                      // collar
  // Belt, buckle, holster, canteen.
  paint(L, new THREE.CylinderGeometry(0.172, 0.172, 0.065, 12), STRAP, 0, 1.05, 0, 0, 0, 0, 1, 1, 0.82);
  paint(L, new THREE.BoxGeometry(0.06, 0.045, 0.02), BUCKLE, 0, 1.05, 0.142);
  paint(L, new THREE.BoxGeometry(0.06, 0.16, 0.08), STRAP, 0.19, 0.96, 0.02);
  paint(L, new THREE.CylinderGeometry(0.045, 0.045, 0.15, 8), '#4b4a3a', -0.19, 0.97, -0.03);
  // Pack: body, flap, a rolled mat on top; the radio man's has a whip aerial.
  paint(L, new THREE.BoxGeometry(0.32, 0.4, 0.16), v, 0, 1.25, -0.23);
  paint(L, new THREE.BoxGeometry(0.33, 0.1, 0.17), dk, 0, 1.43, -0.23);
  paint(L, new THREE.CylinderGeometry(0.06, 0.06, 0.36, 8), '#5e5848', 0, 1.51, -0.24, 0, 0, Math.PI / 2);
  for (const s of [-1, 1]) paint(L, new THREE.BoxGeometry(0.05, 0.16, 0.06), dk, s * 0.18, 1.2, -0.23);
  if (radio) {
    paint(L, new THREE.BoxGeometry(0.2, 0.14, 0.08), '#3b3b33', 0.06, 1.13, -0.33);
    paint(L, new THREE.CylinderGeometry(0.006, 0.008, 1.0, 4), METAL, 0.13, 1.85, -0.3);
  }
  // Neck, scarf and head.
  paint(L, new THREE.CylinderGeometry(0.055, 0.06, 0.1, 8), skin, 0, 1.58, 0);
  paint(L, new THREE.TorusGeometry(0.07, 0.03, 6, 12), '#a89878', 0, 1.56, 0, Math.PI / 2, 0, 0);               // scarf round the neck
  paint(L, new THREE.SphereGeometry(0.1, 12, 10), skin, 0, 1.7, 0.01, 0, 0, 0, 0.9, 1.08, 1);                   // head
  for (const s of [-1, 1]) paint(L, new THREE.SphereGeometry(0.025, 6, 4), skin, s * 0.09, 1.69, 0, 0, 0, 0, 0.5, 1, 0.8);   // ears
  paint(L, new THREE.BoxGeometry(0.03, 0.045, 0.035), skin, 0, 1.69, 0.1);                                      // nose
  paint(L, new THREE.BoxGeometry(0.05, 0.008, 0.01), '#5a3a2a', 0, 1.645, 0.095);                               // mouth
  // Goggles pushed down over the eyes, with a strap round the helmet.
  for (const s of [-1, 1]) {
    paint(L, new THREE.CylinderGeometry(0.03, 0.03, 0.03, 10), METAL, s * 0.037, 1.725, 0.09, Math.PI / 2, 0, 0);
    paint(L, new THREE.CylinderGeometry(0.024, 0.024, 0.01, 10), GLASS, s * 0.037, 1.725, 0.106, Math.PI / 2, 0, 0);
  }
  paint(L, new THREE.TorusGeometry(0.098, 0.009, 4, 16), STRAP, 0, 1.73, 0, Math.PI / 2, 0, 0, 1, 1.05, 1);
  // Helmet: a dome, a rim, chin straps.
  paint(L, new THREE.SphereGeometry(0.125, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), kit.helm, 0, 1.74, -0.005, 0, 0, 0, 1, 0.85, 1.08);
  paint(L, new THREE.CylinderGeometry(0.135, 0.14, 0.025, 14), kit.helm, 0, 1.745, -0.005, 0, 0, 0, 1, 1, 1.1);
  for (const s of [-1, 1]) paint(L, new THREE.BoxGeometry(0.008, 0.12, 0.015), STRAP, s * 0.085, 1.67, 0.02);
  const g = mergeGeometries(L); g.translate(0, -HIP, 0);
  return g;
}
function armGeometry(kit, skin) {
  const up = [], fore = [];
  paint(up, new THREE.CylinderGeometry(0.058, 0.05, 0.3, 8), kit.cloth, 0, -0.15, 0);
  paint(up, new THREE.BoxGeometry(0.02, 0.08, 0.07), kit.patch, 0.055, -0.08, 0);        // shoulder patch
  paint(fore, new THREE.CylinderGeometry(0.053, 0.053, 0.06, 8), kit.cloth, 0, -0.03, 0);   // rolled sleeve
  paint(fore, new THREE.CylinderGeometry(0.044, 0.038, 0.22, 8), skin, 0, -0.14, 0);
  paint(fore, new THREE.SphereGeometry(0.048, 8, 6), GLOVE, 0, -0.29, 0.005, 0, 0, 0, 0.8, 1.2, 0.65);
  return { upper: mergeGeometries(up), fore: mergeGeometries(fore) };
}
function legGeometry(kit) {
  const th = [], sh = [];
  paint(th, new THREE.CylinderGeometry(0.08, 0.063, 0.46, 8), kit.cloth, 0, -0.23, 0);
  paint(th, new THREE.BoxGeometry(0.03, 0.14, 0.12), kit.cloth, 0.075, -0.25, 0.01);   // cargo pocket
  paint(sh, new THREE.BoxGeometry(0.1, 0.1, 0.05), '#2e2e28', 0, -0.03, 0.05);           // knee pad
  paint(sh, new THREE.CylinderGeometry(0.06, 0.05, 0.3, 8), kit.cloth, 0, -0.15, 0);
  paint(sh, new THREE.CylinderGeometry(0.065, 0.06, 0.14, 8), BOOT, 0, -0.34, 0);
  paint(sh, new THREE.BoxGeometry(0.11, 0.08, 0.26), BOOT, 0, -0.43, 0.04);
  paint(sh, new THREE.BoxGeometry(0.115, 0.025, 0.27), SOLE, 0, -0.475, 0.04);
  return { thigh: mergeGeometries(th), shin: mergeGeometries(sh) };
}
// A rifle along +z, held at z = 0 (the grip).
function rifleGeometry() {
  const L = [], wood = '#4a3a2c';
  paint(L, new THREE.BoxGeometry(0.05, 0.11, 0.24), wood, 0, -0.01, -0.2);                 // stock
  paint(L, new THREE.BoxGeometry(0.055, 0.08, 0.3), METAL, 0, 0.02, 0.08);                 // receiver
  paint(L, new THREE.BoxGeometry(0.035, 0.1, 0.04), wood, 0, -0.05, 0.0, 0.3);             // grip
  paint(L, new THREE.BoxGeometry(0.04, 0.16, 0.06), METAL, 0, -0.07, 0.15, -0.25);         // magazine
  paint(L, new THREE.BoxGeometry(0.06, 0.06, 0.22), wood, 0, 0.02, 0.33);                  // handguard
  paint(L, new THREE.CylinderGeometry(0.013, 0.013, 0.32, 6), METAL, 0, 0.03, 0.58, Math.PI / 2);   // barrel
  paint(L, new THREE.CylinderGeometry(0.02, 0.02, 0.16, 8), '#1d1d1d', 0, 0.09, 0.1, Math.PI / 2);   // sight
  return mergeGeometries(L);
}

// A jeep along +z: open top, roll bar, spare wheel, jerry cans. `gun`: a
// mounted gun on a post in the back.
const JEEP_COLS = ['#9a8a62', '#7e7a5c', '#8c7d66'];
function jeepGeometry(col, gun) {
  const L = [], dk = new THREE.Color(col).multiplyScalar(0.7), tyre = '#1c1a18';
  paint(L, new THREE.BoxGeometry(1.7, 0.45, 4.1), col, 0, 0.8, 0);                          // body tub
  paint(L, new THREE.BoxGeometry(1.6, 0.35, 1.3), col, 0, 1.15, 1.35, -0.06);               // bonnet
  paint(L, new THREE.BoxGeometry(1.5, 0.5, 0.08), dk, 0, 0.95, 2.06);                       // grille
  for (const s of [-1, 1]) {
    paint(L, new THREE.CylinderGeometry(0.1, 0.1, 0.06, 10), '#e8e0b8', s * 0.55, 1.05, 2.11, Math.PI / 2);   // headlights
    paint(L, new THREE.BoxGeometry(0.35, 0.06, 1.0), dk, s * 0.9, 1.1, 1.35);                // front wings
    paint(L, new THREE.BoxGeometry(0.35, 0.06, 0.9), dk, s * 0.9, 1.1, -1.35);               // rear wings
    paint(L, new THREE.BoxGeometry(0.05, 0.12, 0.5), dk, s * 0.87, 0.6, 0);                  // step
  }
  paint(L, new THREE.BoxGeometry(1.9, 0.14, 0.14), '#2a2826', 0, 0.62, 2.12);               // bumpers
  paint(L, new THREE.BoxGeometry(1.8, 0.14, 0.14), '#2a2826', 0, 0.62, -2.08);
  // Windscreen frame and glass.
  paint(L, new THREE.BoxGeometry(1.6, 0.06, 0.06), dk, 0, 1.35, 0.68);
  paint(L, new THREE.BoxGeometry(1.6, 0.06, 0.06), dk, 0, 1.85, 0.62);
  for (const s of [-1, 1]) paint(L, new THREE.BoxGeometry(0.06, 0.55, 0.06), dk, s * 0.78, 1.6, 0.65, -0.1);
  paint(L, new THREE.BoxGeometry(1.5, 0.45, 0.02), GLASS, 0, 1.6, 0.65, -0.1);
  // Seats, steering wheel, dash.
  for (const s of [-1, 1]) { paint(L, new THREE.BoxGeometry(0.5, 0.12, 0.5), '#2e2a24', s * 0.4, 1.05, 0.0); paint(L, new THREE.BoxGeometry(0.5, 0.5, 0.1), '#2e2a24', s * 0.4, 1.3, -0.25, -0.15); }
  paint(L, new THREE.BoxGeometry(1.5, 0.15, 0.2), dk, 0, 1.25, 0.55);
  paint(L, new THREE.TorusGeometry(0.17, 0.02, 5, 12), '#1a1a1a', -0.4, 1.4, 0.38, -0.9, 0, 0);
  // Roll bar.
  for (const s of [-1, 1]) paint(L, new THREE.CylinderGeometry(0.04, 0.04, 0.9, 6), METAL, s * 0.78, 1.45, -0.55);
  paint(L, new THREE.CylinderGeometry(0.04, 0.04, 1.6, 6), METAL, 0, 1.9, -0.55, 0, 0, Math.PI / 2);
  // Spare wheel, jerry cans, aerial.
  paint(L, new THREE.CylinderGeometry(0.42, 0.42, 0.24, 14), tyre, 0, 1.05, -2.2, Math.PI / 2);
  paint(L, new THREE.CylinderGeometry(0.15, 0.15, 0.26, 8), '#55554a', 0, 1.05, -2.25, Math.PI / 2);
  for (const s of [-1, 1]) paint(L, new THREE.BoxGeometry(0.16, 0.4, 0.3), '#3f4a32', s * 0.72, 1.2, -1.7);
  paint(L, new THREE.CylinderGeometry(0.008, 0.01, 1.6, 4), METAL, 0.8, 1.8, -1.95);
  if (gun) {
    paint(L, new THREE.CylinderGeometry(0.06, 0.08, 0.9, 8), METAL, 0, 1.45, -1.05);        // post
    paint(L, new THREE.BoxGeometry(0.3, 0.25, 0.35), '#3f4a32', 0.3, 1.15, -1.3);           // ammo box
  }
  return mergeGeometries(L);
}
function wheelGeometry() {
  const L = [];
  paint(L, new THREE.CylinderGeometry(0.45, 0.45, 0.3, 16), '#1c1a18', 0, 0, 0, 0, 0, Math.PI / 2);
  paint(L, new THREE.CylinderGeometry(0.22, 0.22, 0.32, 10), '#5a5648', 0, 0, 0, 0, 0, Math.PI / 2);
  for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; paint(L, new THREE.BoxGeometry(0.34, 0.06, 0.06), '#141210', 0, Math.sin(a) * 0.42, Math.cos(a) * 0.42, a); }   // tread blocks
  return mergeGeometries(L);
}
function mountedGunGeometry() {
  const L = [];
  paint(L, new THREE.BoxGeometry(0.16, 0.2, 0.6), METAL, 0, 0, 0.1);
  paint(L, new THREE.CylinderGeometry(0.035, 0.035, 0.9, 8), METAL, 0, 0.02, 0.85, Math.PI / 2);
  paint(L, new THREE.CylinderGeometry(0.06, 0.06, 0.25, 8), '#1a1a1a', 0, 0.02, 0.5, Math.PI / 2);   // barrel jacket
  paint(L, new THREE.BoxGeometry(0.4, 0.3, 0.03), '#4a5038', 0, 0.15, 0.25);                        // shield
  paint(L, new THREE.BoxGeometry(0.1, 0.08, 0.18), '#3f4a32', 0.13, -0.05, 0.05);                   // belt box
  return mergeGeometries(L);
}

let PARTS = null;
function parts() {
  if (PARTS) return PARTS;
  PARTS = { body: {}, arm: {}, leg: {}, rifle: rifleGeometry(), jeep: {}, wheel: wheelGeometry(), mgun: mountedGunGeometry() };
  return PARTS;
}
const key = (...a) => a.join('|');
function bodyFor(ki, si, radio) { const P = parts(), k = key(ki, si, radio); return P.body[k] || (P.body[k] = bodyGeometry(KITS[ki], SKINS[si], radio)); }
function armFor(ki, si) { const P = parts(), k = key(ki, si); return P.arm[k] || (P.arm[k] = armGeometry(KITS[ki], SKINS[si])); }
function legFor(ki) { const P = parts(); return P.leg[ki] || (P.leg[ki] = legGeometry(KITS[ki])); }
function jeepFor(ci, gun) { const P = parts(), k = key(ci, gun); return P.jeep[k] || (P.jeep[k] = jeepGeometry(JEEP_COLS[ci], gun)); }

// A person's figure: legs and arms that bend, a rifle if armed.
function makeFigure(kit, armed, radio) {
  const si = Math.floor(Math.random() * SKINS.length), root = new THREE.Group();
  const upper = new THREE.Group(); upper.position.y = HIP; root.add(upper);
  upper.add(new THREE.Mesh(bodyFor(kit, si, radio), folkMat));
  const legs = [-1, 1].map((s) => {
    const hip = new THREE.Group(); hip.position.set(s * 0.095, HIP, 0); root.add(hip);
    hip.add(new THREE.Mesh(legFor(kit).thigh, folkMat));
    const knee = new THREE.Group(); knee.position.y = -0.46; hip.add(knee);
    knee.add(new THREE.Mesh(legFor(kit).shin, folkMat));
    return { hip, knee };
  });
  const arms = [-1, 1].map((s) => {
    const sh = new THREE.Group(); sh.position.set(s * SHOULDER[0], SHOULDER[1] - HIP, 0); upper.add(sh);
    sh.add(new THREE.Mesh(armFor(kit, si).upper, folkMat));
    const el = new THREE.Group(); el.position.y = -0.3; sh.add(el);
    el.add(new THREE.Mesh(armFor(kit, si).fore, folkMat));
    return { sh, el };
  });
  let rifle = null;
  if (armed) { rifle = new THREE.Group(); rifle.add(new THREE.Mesh(parts().rifle, folkMat)); upper.add(rifle); }
  root.scale.setScalar(rnd(0.94, 1.06));
  return { root, upper, legs, arms, rifle, ph: Math.random() * 6 };
}
// Pose a figure: `mode` walk | run | stand | aim | sit | gunner.
function poseFigure(m, mode, speed, dt, aimPitch = 0) {
  const walking = speed > 0.2 && mode !== 'sit' && mode !== 'gunner', run = mode === 'run';
  if (walking) m.ph += dt * (run ? 11 : 6.5) * clamp(speed / (run ? RUN : WALK), 0.6, 1.4);
  const amp = walking ? (run ? 0.8 : 0.45) : 0, sw = Math.sin(m.ph) * amp;
  const [aL, aR] = m.arms;
  if (mode === 'sit') {
    for (const l of m.legs) { l.hip.rotation.x = -1.45; l.knee.rotation.x = 1.35; l.hip.position.y = HIP; }
    m.upper.position.y = HIP; m.upper.rotation.x = -0.05;
    aL.sh.rotation.set(-0.9, 0, -0.1); aL.el.rotation.x = -0.6; aR.sh.rotation.set(-0.9, 0, 0.1); aR.el.rotation.x = -0.6;
    return;
  }
  for (let i = 0; i < 2; i++) {
    const s = i ? -sw : sw, l = m.legs[i];
    const lift = walking ? Math.max(0, Math.sin(m.ph + (i ? Math.PI : 0) + 1.2)) * (run ? 1.1 : 0.55) : 0;
    l.hip.position.y = HIP; l.hip.rotation.x = s - lift * 0.25; l.knee.rotation.x = lift + (walking ? 0.08 : 0);
  }
  m.upper.position.y = HIP + (walking ? Math.abs(Math.cos(m.ph)) * (run ? 0.05 : 0.025) : 0);
  m.upper.rotation.x = run ? 0.22 : walking ? 0.05 : 0;
  if (mode === 'aim' || mode === 'gunner') {
    // Rifle (or the gun's grips) up at the shoulder, both hands on it.
    m.upper.rotation.x = 0.06;
    aR.sh.rotation.set(-1.25 + aimPitch, 0.25, 0.05); aR.el.rotation.x = -0.75;
    aL.sh.rotation.set(-1.45 + aimPitch, -0.35, -0.1); aL.el.rotation.x = -0.25;
    if (m.rifle) { m.rifle.position.set(0.13, 0.5, 0.2); m.rifle.rotation.set(-aimPitch, 0, 0); }
    return;
  }
  aL.sh.rotation.set(-sw * 0.9, 0, -0.08); aL.el.rotation.x = run ? -1.1 : walking ? -0.3 : -0.12;
  if (m.rifle) {
    // Carried across the chest.
    aR.sh.rotation.set(-0.55, 0.2, 0.1); aR.el.rotation.x = -1.2;
    aL.sh.rotation.set(-0.7, -0.3, -0.1); aL.el.rotation.x = -1.1;
    m.rifle.position.set(0.02, 0.32, 0.2); m.rifle.rotation.set(-0.15, 0, 0.9);
  } else { aR.sh.rotation.set(sw * 0.9, 0, 0.08); aR.el.rotation.x = run ? -1.1 : walking ? -0.3 : -0.12; }
}

// ---------------------------------------------------------------- units
const tally = (P, k, n = 1) => { const s = P.stats || (P.stats = {}); s[k] = (s[k] || 0) + n; };   // life record (main.js cards)
class Walker {
  constructor(pat, kit, armed, radio) {
    this.pat = pat; this.armed = armed;
    this.fig = makeFigure(kit, armed, radio);
    this.x = 0; this.z = 0; this.y = 0; this.yaw = 0; this.speed = 0;
    this.slot = { x: 0, z: 0 }; this.mode = 'walk'; this.radio = radio;
    this.shotT = rnd(0.5, 1.5); this.burst = 0; this.flash = 0;
    pat.mgr.group.add(this.fig.root);
  }
  get crew() { return 1; }
  dispose() { this.pat.mgr.group.remove(this.fig.root); this.gone = true; }
  moveTo(tx, tz, v, dt) {
    const dx = tx - this.x, dz = tz - this.z, d = Math.hypot(dx, dz);
    if (d < 0.3) { this.speed = 0; return; }
    const want = Math.atan2(dx, dz);
    this.yaw += clamp(angleTo(this.yaw, want), -4 * dt, 4 * dt);
    this.speed = Math.min(v, d / Math.max(dt, 1e-3));
    const nx = this.x + Math.sin(this.yaw) * this.speed * dt, nz = this.z + Math.cos(this.yaw) * this.speed * dt;
    if (!rock(nx, nz) || rock(this.x, this.z)) { this.x = nx; this.z = nz; }
  }
  update(dt, threat) {
    if (threat && threat.near) threat = threat.near(this.x, this.z);   // the nearest part of you
    const P = this.pat;
    let mode = 'walk';
    if (threat && P.alert && P.flee) {
      // Running for it: scattering away from the worm. Some drop a charge on the way.
      mode = 'run';
      if (this.scatter === undefined) this.scatter = rnd(-0.9, 0.9);
      const a = Math.atan2(this.x - threat.x, this.z - threat.z) + this.scatter;
      this.moveTo(this.x + Math.sin(a) * 20, this.z + Math.cos(a) * 20, RUN, dt);
      if (this.planter && (this.plantT -= dt) <= 0) { this.planter = false; P.mgr.plantCharge(this.x, this.z); }
    } else if (threat && P.alert) {
      // (A worm 20 m or longer: they keep 90 m off it.)
      const d = Math.hypot(threat.x - this.x, threat.z - this.z), panic = Math.max(threat.R * 3 + 14, threat.tier >= 1 ? 90 : 0);
      // A dune in the way? Then move up for a clear shot (checked twice a second).
      this.losT = (this.losT || 0) - dt;
      if (this.armed && threat.seen && this.losT <= 0) { this.losT = 0.5; this.los = this.pat.mgr.canSee(this.x, this.y + 1.48, this.z, threat.w); }
      if (this.armed && d > panic && threat.seen && (d > RIFLE_RANGE || !this.los) && d < SIGHT + threat.R * 4) {
        mode = 'run';
        this.moveTo(threat.x, threat.z, RUN * 0.6, dt);
      } else if (this.armed && d > panic && d < RIFLE_RANGE && threat.seen) {
        mode = 'aim'; this.speed = 0;
        const want = Math.atan2(threat.x - this.x, threat.z - this.z);
        this.yaw += clamp(angleTo(this.yaw, want), -5 * dt, 5 * dt);
        this.shoot(dt, threat, d);
      } else if (d < (this.armed ? panic : 160)) {
        // Too close: run, straight away from it.
        mode = 'run';
        const a = Math.atan2(this.x - threat.x, this.z - threat.z);
        this.moveTo(this.x + Math.sin(a) * 20, this.z + Math.cos(a) * 20, RUN, dt);
      } else { mode = 'stand'; this.speed = 0; this.yaw += clamp(angleTo(this.yaw, Math.atan2(threat.x - this.x, threat.z - this.z)), -3 * dt, 3 * dt); }
    } else {
      const far = Math.hypot(this.slot.x - this.x, this.slot.z - this.z);
      this.moveTo(this.slot.x, this.slot.z, far > 12 ? RUN * 0.7 : WALK * (far > 3 ? 1.3 : 1), dt);
      mode = this.speed > WALK * 1.5 ? 'run' : 'walk';
    }
    this.y = groundAt(this.x, this.z);
    const r = this.fig.root; r.position.set(this.x, this.y, this.z); r.rotation.y = this.yaw;
    this.aimPitch = this.aimPitch || 0;
    poseFigure(this.fig, mode, this.speed, dt, this.aimPitch);
    this.mode = mode;
  }
  // Another player's game runs this one (share.js): follow it, and fire when it says so.
  netFollow(dt, threat) {
    const n = this.net; glide(this, n, dt);
    this.yaw += angleTo(this.yaw, n.yaw) * Math.min(1, dt * 8);
    this.y = groundAt(this.x, this.z);
    const r = this.fig.root; r.position.set(this.x, this.y, this.z); r.rotation.y = this.yaw;
    if (n.hot && threat && this.armed) { const t = threat.near(this.x, this.z); this.shoot(dt, t, Math.hypot(t.x - this.x, t.z - this.z)); }
    this.mode = n.mode; this.speed = n.speed;
    poseFigure(this.fig, n.mode, n.speed, dt, this.aimPitch || 0);
  }
  shoot(dt, t, d) {
    this.hotT = performance.now();
    this.shotT -= dt;
    if (this.shotT > 0) return;
    if (this.burst <= 0) this.burst = Math.floor(rnd(2, 5));
    this.burst--;
    this.shotT = this.burst > 0 ? rnd(0.18, 0.3) : rnd(0.9, 1.8);
    const mx = this.x + Math.sin(this.yaw) * 0.85, mz = this.z + Math.cos(this.yaw) * 0.85, my = this.y + 1.48;
    const aim = this.pat.mgr.aimAt(t, mx, my, mz);
    this.aimPitch = clamp(Math.atan2(aim.y - my, Math.hypot(aim.x - mx, aim.z - mz)), -0.6, 0.6);
    this.pat.mgr.fire(mx, my, mz, aim, 0.02, RIFLE_DMG, d);
  }
}

class Jeep {
  constructor(pat, kit, gun, col) {
    this.pat = pat; this.gun = gun;
    const root = new THREE.Group(), ci = this.col = col ?? Math.floor(Math.random() * JEEP_COLS.length);
    root.add(new THREE.Mesh(jeepFor(ci, gun), folkMat));
    this.wheels = [];
    for (const [x, z] of [[-0.9, 1.35], [0.9, 1.35], [-0.9, -1.35], [0.9, -1.35]]) {
      const w = new THREE.Mesh(parts().wheel, folkMat); w.position.set(x, 0.45, z); root.add(w); this.wheels.push(w);
    }
    // The driver, and a gunner standing at the gun.
    const driver = makeFigure(kit, false, false); driver.root.position.set(-0.4, 1.1 - HIP, 0.05); root.add(driver.root);
    poseFigure(driver, 'sit', 0, 0);
    this.figs = [driver];
    if (gun) {
      this.turret = new THREE.Group(); this.turret.position.set(0, 1.95, -1.05); root.add(this.turret);
      this.turret.add(new THREE.Mesh(parts().mgun, folkMat));
      const gunner = makeFigure(kit, false, false); gunner.root.position.set(0, -1.0, -0.65); this.turret.add(gunner.root);
      this.gunner = gunner; this.figs.push(gunner);
      poseFigure(gunner, 'gunner', 0, 0);
    }
    this.root = root;
    this.x = 0; this.z = 0; this.y = 0; this.yaw = 0; this.speed = 0; this.pitch = 0; this.roll = 0;
    this.slot = { x: 0, z: 0 }; this.shotT = rnd(0.5, 1.2); this.burst = 0; this.tYaw = 0;
    pat.mgr.group.add(root);
  }
  get crew() { return this.gun ? 2 : 1; }
  get armed() { return this.gun; }
  dispose() { this.pat.mgr.group.remove(this.root); this.gone = true; }
  drive(tx, tz, v, dt) {
    const dx = tx - this.x, dz = tz - this.z, d = Math.hypot(dx, dz);
    const want = Math.atan2(dx, dz), turn = angleTo(this.yaw, want);
    const target = d < 1 ? 0 : Math.min(v, d * 0.8) * (Math.abs(turn) > 1.2 ? 0.4 : 1);
    this.speed += clamp(target - this.speed, -8 * dt, 4 * dt);
    this.yaw += clamp(turn, -1, 1) * Math.min(1, this.speed / 3) * 1.2 * dt;
    // Rock ahead: steer round it.
    const ax = this.x + Math.sin(this.yaw) * 6, az = this.z + Math.cos(this.yaw) * 6;
    if (rock(ax, az)) { this.yaw += 1.5 * dt * (turn >= 0 ? 1 : -1); this.speed *= Math.exp(-2 * dt); }
    const nx = this.x + Math.sin(this.yaw) * this.speed * dt, nz = this.z + Math.cos(this.yaw) * this.speed * dt;
    if (!rock(nx, nz) || rock(this.x, this.z)) { this.x = nx; this.z = nz; } else this.speed = 0;
  }
  netFollow(dt, threat) {
    const n = this.net; glide(this, n, dt);
    this.yaw += angleTo(this.yaw, n.yaw) * Math.min(1, dt * 6); this.speed = n.speed; this.tYaw += angleTo(this.tYaw, n.t) * Math.min(1, dt * 8);
    this.sit(dt);
    if (this.turret) this.turret.rotation.y = this.tYaw;
    if (n.hot && threat && this.gun) { const t = threat.near(this.x, this.z); this.shoot(dt, t, Math.hypot(t.x - this.x, t.z - this.z)); }
  }
  update(dt, threat) {
    if (threat && threat.near) threat = threat.near(this.x, this.z);   // the nearest part of you
    const P = this.pat;
    if (threat && P.alert) {
      const d = Math.hypot(threat.x - this.x, threat.z - this.z), panic = threat.R * 3 + 20;
      const closing = this.lastD === undefined ? 0 : (this.lastD - d) / Math.max(dt, 1e-3);
      this.lastD = d;
      this.losT = (this.losT || 0) - dt;
      if (this.gun && threat.seen && this.losT <= 0) { this.losT = 0.5; this.los = P.mgr.canSee(this.x, this.y + 2.0, this.z, threat.w); }
      const away = Math.atan2(this.x - threat.x, this.z - threat.z);
      if (P.flee || (threat.tier >= 1 && d < 140 + threat.R * 4 && closing > 3)) {
        // Fleeing (or pulling back from a charging worm) at full speed; the
        // gunner keeps firing back, except in a panic.
        this.drive(this.x + Math.sin(away) * 60, this.z + Math.cos(away) * 60, FLEE_DRIVE, dt);
        if (this.gun && threat.seen && d < GUN_RANGE && threat.tier < 3) this.shoot(dt, threat, d);
      } else if (this.gun && d > panic * 1.5 && threat.seen && (d > GUN_RANGE || !this.los) && d < SIGHT + threat.R * 4) {
        this.drive(threat.x, threat.z, DRIVE * 2, dt);   // closing in for a clear line of fire
      } else if (this.gun && d > panic && d < GUN_RANGE && threat.seen) {
        this.speed = Math.max(0, this.speed - 10 * dt);
        this.shoot(dt, threat, d);
      } else if (d < (this.gun ? panic : 260)) {
        const a = Math.atan2(this.x - threat.x, this.z - threat.z);
        this.drive(this.x + Math.sin(a) * 60, this.z + Math.cos(a) * 60, FLEE_DRIVE, dt);
      } else this.speed = Math.max(0, this.speed - 6 * dt);
    } else this.drive(this.slot.x, this.slot.z, Math.hypot(this.slot.x - this.x, this.slot.z - this.z) > 20 ? DRIVE * 2.5 : DRIVE, dt);
    this.sit(dt);
    if (this.turret) {
      const want = threat && P.alert && threat.seen ? angleTo(this.yaw, Math.atan2(threat.x - this.x, threat.z - this.z)) : 0;
      this.tYaw += clamp(angleTo(this.tYaw, want), -2.5 * dt, 2.5 * dt);
      this.turret.rotation.y = this.tYaw;
    }
  }
  // Sit on the ground: pitch and roll from the sand under the wheels.
  sit(dt) {
    const P = this.pat, s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    const g0 = groundAt(this.x, this.z);
    const gF = wheelGround(this.x + s * 1.35, this.z + c * 1.35, g0, 1.35), gB = wheelGround(this.x - s * 1.35, this.z - c * 1.35, g0, 1.35);
    const gL = wheelGround(this.x - c * 0.9, this.z + s * 0.9, g0, 0.9), gR = wheelGround(this.x + c * 0.9, this.z - s * 0.9, g0, 0.9);
    this.y = (gF + gB + gL + gR) / 4;
    this.pitch += (Math.atan2(gB - gF, 2.7) - this.pitch) * Math.min(1, dt * 8);
    this.roll += (Math.atan2(gR - gL, 1.8) - this.roll) * Math.min(1, dt * 8);
    const r = this.root; r.position.set(this.x, this.y, this.z); r.rotation.set(this.pitch, this.yaw, this.roll, 'YXZ');
    for (const w of this.wheels) w.rotation.x += this.speed * dt / 0.45;
    // Dust off the wheels.
    if (this.speed > 3 && Math.random() < dt * this.speed * 0.6) {
      const D = P.mgr.world.dust;
      D.emit(this.x - s * 2, this.y + 0.3, this.z - c * 2, -s * 2, 1.2, -c * 2, 1.6, 1.2, 5, 0.25, cDust, 1);
    }
  }
  shoot(dt, t, d) {
    this.hotT = performance.now();
    this.shotT -= dt;
    if (this.shotT > 0) return;
    if (this.burst <= 0) this.burst = Math.floor(rnd(6, 12));
    this.burst--;
    this.shotT = this.burst > 0 ? 0.11 : rnd(1.2, 2.2);
    const a = this.yaw + this.tYaw, mx = this.x + Math.sin(a) * 0.5 - Math.sin(this.yaw) * 1.05, mz = this.z + Math.cos(a) * 0.5 - Math.cos(this.yaw) * 1.05, my = this.y + 2.0;
    this.pat.mgr.fire(mx, my, mz, this.pat.mgr.aimAt(t, mx, my, mz), 0.018, GUN_DMG, d);
  }
}

// The rocket truck: drives with the patrol; when it sees a worm in range it
// stops, drops its jacks, turns its launcher and fires, one rocket at a time.
class Truck {
  constructor(pat, kit) {
    this.pat = pat;
    this.m = makeRocketTruck(); this.root = this.m.root;
    // The commander stands in the roof hatch, head and shoulders out.
    const cmd = makeFigure(kit, false, true); cmd.root.position.set(0.45, 1.62, 3.55); this.root.add(cmd.root);
    poseFigure(cmd, 'stand', 0, 0);
    this.figs = [cmd];
    this.x = 0; this.z = 0; this.y = 0; this.yaw = 0; this.speed = 0; this.pitch = 0; this.roll = 0;
    this.slot = { x: 0, z: 0 };
    this.tYaw = 0; this.elev = 0; this.jack = 0; this.cd = rnd(1, 3); this.rumbleT = 0; this.rounds = 12; this.tube = 0;
    pat.mgr.group.add(this.root);
  }
  get crew() { return 3; }
  get armed() { return false; }
  dispose() { this.pat.mgr.group.remove(this.root); this.gone = true; }
  drive(tx, tz, v, dt) {
    if (this.jack > 0.02 || this.elev > 0.02) { this.speed = Math.max(0, this.speed - 8 * dt); return; }   // pack up first
    Jeep.prototype.drive.call(this, tx, tz, v * 0.85, dt);
  }
  netFollow(dt) {
    const n = this.net, k = Math.min(1, dt * 6); glide(this, n, dt);
    this.yaw += angleTo(this.yaw, n.yaw) * k; this.speed = n.speed;
    this.tYaw += angleTo(this.tYaw, n.t) * k; this.elev += (n.elev - this.elev) * k; this.jack += (n.jack - this.jack) * k;
    this.sit(dt);
  }
  update(dt, threat) {
    if (threat && threat.near) threat = threat.near(this.x, this.z);   // the nearest part of you
    const P = this.pat, mgr = P.mgr;
    let deploy = false, aimYaw = 0;
    const d = threat ? Math.hypot(threat.x - this.x, threat.z - this.z) : Infinity;
    if (threat && P.alert) {
      if (d < 120 + threat.R * 4 && this.rumbleT <= 0) {
        // Too close: pack up and get away.
        const a = Math.atan2(this.x - threat.x, this.z - threat.z);
        this.drive(this.x + Math.sin(a) * 60, this.z + Math.cos(a) * 60, FLEE_DRIVE, dt);
      } else if ((threat.seen && d < ROCKET_RANGE && this.rounds > 0) || this.rumbleT > 0) {
        this.speed = Math.max(0, this.speed - 6 * dt);
        deploy = this.speed < 0.5;
        aimYaw = angleTo(this.yaw, Math.atan2(threat.x - this.x, threat.z - this.z));
      } else this.speed = Math.max(0, this.speed - 4 * dt);
    } else this.drive(this.slot.x, this.slot.z, Math.hypot(this.slot.x - this.x, this.slot.z - this.z) > 20 ? DRIVE * 2.5 : DRIVE, dt);
    // Jacks down, then the launcher swings round and lifts; packing up runs it backwards.
    this.jack = clamp(this.jack + (deploy ? 0.9 : -0.9) * dt, 0, 1);
    if (deploy && this.jack > 0.95) {
      this.tYaw += clamp(angleTo(this.tYaw, aimYaw), -0.7 * dt, 0.7 * dt);
      this.elev += clamp(0.75 - this.elev, -0.4 * dt, 0.4 * dt);
    } else if (!deploy) {
      this.elev = Math.max(0, this.elev - 0.5 * dt);
      if (this.elev < 0.05) this.tYaw += clamp(angleTo(this.tYaw, 0), -0.7 * dt, 0.7 * dt);
    }
    const ready = this.jack > 0.95 && Math.abs(angleTo(this.tYaw, aimYaw)) < 0.1 && this.elev > 0.72;
    this.cd -= dt;
    if (deploy && ready && this.cd <= 0 && this.rumbleT <= 0 && threat && threat.seen && threat.player) { this.rumbleT = RUMBLE; this.aimed = threat.net; mgr.rumble(this, d, threat.net); }
    if (this.rumbleT > 0) {
      this.rumbleT -= dt;
      if (this.rumbleT <= 0) { this.fire(); this.cd = ROCKET_CD; this.rounds--; }
    }
    this.sit(dt);
  }
  // Sit on the sand (held level by the jacks once they're down).
  sit(dt) {
    const mgr = this.pat.mgr;
    if (this.jack < 0.5) {
      const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
      const g0 = groundAt(this.x, this.z);
      const gF = wheelGround(this.x + s * 3.4, this.z + c * 3.4, g0, 3.4), gB = wheelGround(this.x - s * 3.4, this.z - c * 3.4, g0, 3.4);
      const gL = wheelGround(this.x - c * 1.1, this.z + s * 1.1, g0, 1.1), gR = wheelGround(this.x + c * 1.1, this.z - s * 1.1, g0, 1.1);
      this.y = (gF + gB + gL + gR) / 4;
      this.pitch += (Math.atan2(gB - gF, 6.8) - this.pitch) * Math.min(1, dt * 6);
      this.roll += (Math.atan2(gR - gL, 2.2) - this.roll) * Math.min(1, dt * 6);
    }
    const r = this.root; r.position.set(this.x, this.y, this.z); r.rotation.set(this.pitch, this.yaw, this.roll, 'YXZ');
    for (const w of this.m.wheels) w.rotation.x += this.speed * dt / TRUCK.wheelR;
    poseRocketTruck(this.m, this.tYaw, this.elev, this.jack);
    if (this.speed > 3 && Math.random() < dt * this.speed * 0.8) {
      const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
      mgr.world.dust.emit(this.x - s * 5, this.y + 0.3, this.z - c * 5, -s * 2, 1.2, -c * 2, 1.8, 1.6, 7, 0.25, cDust, 1);
    }
  }
  // One rocket out of the next tube, with a blast of smoke out of the back.
  fire() {
    this.root.updateMatrixWorld(true);
    const t = TRUCK.tubes[this.tube++ % TRUCK.tubes.length];
    const pod = this.m.pod, mz = pod.localToWorld(new THREE.Vector3(t.x, t.y, t.z)), ahead = pod.localToWorld(new THREE.Vector3(t.x, t.y, t.z + 1));
    const back = pod.localToWorld(new THREE.Vector3(t.x, t.y, -0.5));
    this.pat.mgr.launchRocket(mz, ahead.sub(mz).normalize(), groundAt(this.x, this.z), back, this.aimed);
  }
}

// ---------------------------------------------------------------- a patrol
class Patrol {
  constructor(mgr, x, z, heading) {
    this.mgr = mgr; this.x = x; this.z = z; this.yaw = heading;
    this.alert = false; this.lostT = 0; this.told = false;
    const kit = this.kit = Math.floor(Math.random() * KITS.length);
    const nJ = 1 + Math.floor(Math.random() * 4), nW = 2 + Math.floor(Math.random() * 5);
    this.units = [];
    // Jeeps in a column down the middle, people walking either side.
    // About 60% of the walkers have rifles, and half the jeeps a gun: at least one gun in every patrol.
    const jeepGuns = Array.from({ length: nJ }, () => Math.random() < 0.5), rifles = Array.from({ length: nW }, () => Math.random() < 0.6);
    if (!jeepGuns.some(Boolean) && !rifles.some(Boolean)) rifles[0] = true;
    for (let i = 0; i < nJ; i++) { const j = new Jeep(this, kit, jeepGuns[i]); j.off = { x: 0, z: -i * 9 }; this.units.push(j); }
    for (let i = 0; i < nW; i++) {
      const w = new Walker(this, kit, rifles[i], i === 0 && Math.random() < 0.5);
      w.off = { x: (i % 2 ? 1 : -1) * rnd(3.5, 5.5), z: -Math.floor(i / 2) * 5 + rnd(-1, 1) + 2 };
      this.units.push(w);
    }
    if (Math.random() < TRUCK_CHANCE) { const t = new Truck(this, kit); t.off = { x: 0, z: -nJ * 9 - 9 }; this.units.push(t); this.truck = t; }
    // (A place in the column that falls on rock or a cliff: start in the middle instead.)
    for (const u of this.units) { const p = this.slotOf(u), bad = rock(p.x, p.z); u.x = bad ? this.x + rnd(-2, 2) : p.x; u.z = bad ? this.z + rnd(-2, 2) : p.z; u.yaw = heading; }
  }
  // Another player's patrol, as they send it (netHear): it follows their game.
  static puppet(mgr, e) {
    const p = Object.create(Patrol.prototype);
    Object.assign(p, { mgr, net: true, uid: e.u, x: 0, z: 0, yaw: 0, alert: false, flee: false, lostT: 0, told: true, called: true, units: [], aim: null });
    return p;
  }
  netState(uid) {
    const now = performance.now();
    return { u: uid(this), k: this.kit, al: this.alert ? 1 : 0, fl: this.flee ? 1 : 0, tg: this.alert ? this.aim : null, l: this.live.map((u) => {
      const jeep = u instanceof Jeep, truck = u instanceof Truck, hot = now - (u.hotT || -1e9) < 350 ? 1 : 0;
      const a = [uid(u), truck ? 2 : jeep ? 1 : 0, r2(u.x), r2(u.z), r2(u.yaw), r2(u.speed), hot];
      return truck ? [...a, r2(u.tYaw), r2(u.elev), r2(u.jack)] : jeep ? [...a, u.gun ? 1 : 0, u.col, r2(u.tYaw)] : [...a, u.armed ? 1 : 0, u.radio ? 1 : 0, MODES.indexOf(u.mode)];
    }) };
  }
  netHear(e) {
    const S = this.mgr.world.share, seen = new Set();
    this.alert = !!e.al; this.flee = !!e.fl; this.aim = typeof e.tg === 'string' ? e.tg : null;
    const kit = clamp(Math.floor(+e.k) || 0, 0, KITS.length - 1);
    for (const a of e.l.slice(0, 16)) {
      if (!Array.isArray(a) || a.length < 10 || !a.slice(1).every(Number.isFinite)) continue;
      seen.add(a[0]);
      if (S.gone.has(a[0])) continue;   // you've just eaten it
      let u = this.units.find((q) => q.uid === a[0] && !q.gone);
      if (!u) {
        u = a[1] === 2 ? new Truck(this, kit) : a[1] === 1 ? new Jeep(this, kit, !!a[7], clamp(Math.floor(a[8]), 0, JEEP_COLS.length - 1)) : new Walker(this, kit, !!a[7], !!a[8]);
        u.uid = a[0]; u.x = a[2]; u.z = a[3]; u.yaw = a[4]; this.units.push(u);
        if (a[1] === 2) this.truck = u;
      }
      const n = u.net = heard(u.net, a[2], 0, a[3]); n.yaw = a[4]; n.speed = clamp(a[5], 0, 30); n.hot = !!a[6];
      if (a[1] === 2) { n.t = a[7]; n.elev = clamp(a[8], 0, 1); n.jack = clamp(a[9], 0, 1); } else if (a[1] === 1) n.t = a[9]; else n.mode = MODES[a[9]] || 'walk';
    }
    for (const u of this.units) if (!u.gone && !seen.has(u.uid)) u.dispose();
  }
  netFollow(dt) {
    const S = this.mgr.world.share, who = this.aim && S ? S.target(this.aim) : null;
    const threat = who ? this.mgr.threatOf(who) : null;
    for (const u of this.units) if (!u.gone) u.netFollow(dt, threat);
    this.units = this.units.filter((u) => !u.gone);
  }
  slotOf(u) {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    return { x: this.x + c * u.off.x + s * u.off.z, z: this.z - s * u.off.x + c * u.off.z };
  }
  get live() { return this.units.filter((u) => !u.gone); }
  update(dt, threat) {
    if (threat) this.aim = threat.net || 'host';   // (which player: share.js)
    // Seen: a worm at the surface (or in the air) within sight of any of them.
    if (threat) {
      let near = Infinity;
      for (const u of this.units) { const t = threat.near ? threat.near(u.x, u.z) : threat; near = Math.min(near, Math.hypot(u.x - t.x, u.z - t.z)); }
      // Camouflaged: they only make you out at about a third of the distance.
      threat.seen = !threat.deep && near < (SIGHT + threat.R * 4) * (threat.camo ? 0.35 : 1);
      if (threat.seen) { this.lostT = 0; if (!this.alert) this.spotted(threat); }
      else if (this.alert) { this.lostT += dt; if (this.lostT > LOSE_SIGHT) this.calm(); }
    } else if (this.alert) this.calm();
    // A big worm: a big one makes them shoot for a moment and then run; a huge one, panic at once.
    if (this.alert && threat && threat.seen && !this.flee && threat.tier >= 2) {
      if (threat.tier >= 3) this.startFlee(threat);
      else if ((this.shootT = (this.shootT ?? rnd(1, 2)) - dt) <= 0) this.startFlee(threat);
    }
    if (!this.alert) {
      // Walk on, round any rock ahead.
      const look = 30, ax = this.x + Math.sin(this.yaw) * look, az = this.z + Math.cos(this.yaw) * look;
      if (rock(ax, az)) {
        for (const da of [0.5, -0.5, 1, -1, 1.6, -1.6, 2.4, -2.4]) {
          const a = this.yaw + da;
          if (!rock(this.x + Math.sin(a) * look, this.z + Math.cos(a) * look)) { this.yaw += clamp(da, -0.8 * dt, 0.8 * dt) * 4; break; }
        }
      } else this.yaw += clamp(angleTo(this.yaw, this.heading), -0.05 * dt, 0.05 * dt);
      // The group's centre moves at walking pace, but waits for stragglers.
      const lag = Math.max(...this.live.map((u) => { const p = this.slotOf(u); return Math.hypot(p.x - u.x, p.z - u.z); }), 0);
      const v = WALK * (lag > 8 ? 0.3 : 1);
      this.x += Math.sin(this.yaw) * v * dt; this.z += Math.cos(this.yaw) * v * dt;
    }
    for (const u of this.units) {
      if (u.gone) continue;
      const p = this.slotOf(u); u.slot.x = p.x; u.slot.z = p.z;
      // Caught in the quicksand over a rising worm's mouth (gulp.js): stuck fast.
      if (quickAt(this.mgr.world, u.x, u.z)) { u.speed = 0; continue; }
      u.update(dt, threat);
    }
    this.units = this.units.filter((u) => !u.gone);
  }
  spotted(threat) {
    this.alert = true;
    const guns = this.units.filter((u) => u.armed).length, told = this.toldWho || (this.toldWho = new Set());
    if (threat.player && !told.has(threat.net)) {
      told.add(threat.net); this.told = true;
      this.mgr.say(threat, `A patrol has spotted you! ${guns} of them ${guns === 1 ? 'has a gun' : 'have guns'}${this.truck ? ', and they have a rocket truck' : ''}. Dive (Z) to hide, or eat them: a quarter of a level each.`, 6);
    }
  }
  // Running for it, and calling for help (once per patrol).
  startFlee(threat) {
    this.flee = true;
    const walkers = this.units.filter((u) => u instanceof Walker);
    if (this.called) return;
    this.called = true;
    const callers = threat.tier >= 3 ? 1 + (Math.random() < 0.5 ? 1 : 0) : 1;
    const n = this.mgr.radio(callers, threat.net);
    if (threat.tier >= 3) {
      // Some drop charges in the sand behind them as they run (at least one, if any are on foot).
      for (const w of walkers) if (Math.random() < 0.4) { w.planter = true; w.plantT = rnd(2, 5); }
      if (walkers.length && !walkers.some((w) => w.planter)) { walkers[0].planter = true; walkers[0].plantT = rnd(2, 4); }
      if (threat.player) this.mgr.say(threat, `The patrol panics and scatters! ${callers === 1 ? 'One of them radios' : 'Two of them radio'} for help: ${n} ornithopters on the way.${walkers.some((w) => w.planter) ? ' Some are dropping explosive charges as they run: feel for the ticking.' : ''}`, 6);
    } else if (threat.player) this.mgr.say(threat, `Your size scares them: the patrol stops shooting and runs, radioing for help. ${n} ornithopters will be here in about 30 seconds.`, 6);
  }
  calm() {
    this.alert = false; this.lostT = 0; this.flee = false; this.shootT = undefined;
    // Regroup round where they are now, and carry on.
    const L = this.live;
    if (L.length) { this.x = L.reduce((s, u) => s + u.x, 0) / L.length; this.z = L.reduce((s, u) => s + u.z, 0) / L.length; }
  }
  centre() { const L = this.live; return L.length ? { x: L.reduce((s, u) => s + u.x, 0) / L.length, z: L.reduce((s, u) => s + u.z, 0) / L.length } : { x: this.x, z: this.z }; }
  dispose() { for (const u of this.units) u.dispose(); this.units = []; }
}

// ---------------------------------------------------------------- manager
export class Patrols {
  constructor(world) {
    this.world = world; this.player = world.player;
    this.group = new THREE.Group(); world.scene.add(this.group);
    this.list = []; this.spawnT = 25; this.eaten = 0; this.hurtT = 0; this.hurtSum = 0;
    // Bullets: short bright streaks.
    this.bullets = []; this.pool = [];
    this.bGeo = new THREE.BoxGeometry(0.07, 0.07, 2.4);
    this.bMat = new THREE.MeshBasicMaterial({ color: '#ffe0a0', transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.rockets = []; this.charges = [];
    this.chargeGeo = (() => { const L = []; paint(L, new THREE.BoxGeometry(0.5, 0.26, 0.36), '#4f5833', 0, 0.08, 0); paint(L, new THREE.CylinderGeometry(0.05, 0.05, 0.12, 6), '#2a2a26', 0.15, 0.25, 0.1); paint(L, new THREE.CylinderGeometry(0.006, 0.006, 0.5, 4), '#222', -0.18, 0.45, -0.1); return mergeGeometries(L); })();
    this.lightGeo = new THREE.SphereGeometry(0.09, 8, 6);
    this.lightMat = new THREE.MeshBasicMaterial({ color: '#ff3020', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  }

  // ---- radio, rockets, charges, blasts
  // Tell the player it's about (net: another player's id, or null for you).
  say(threat, text, t) { if (threat.net) this.world.share.tell(threat.net, text, t); else this.player.say(text, t); }
  // A worm as the patrols see it: yours, or another player's (share.js foe).
  threatOf(who) {
    const w = who && who.stage === 'worm' && who.worm && !who.gulped && !(who === this.player && who.paused && this.world.net && this.world.net.online) ? who.worm : null;
    if (!w || !w.spine) return null;
    const len = bodyLength(w.L), foe = who.netId, st = foe ? this.world.net.avatars.get(foe).s : null;
    const threat = { x: w.head.x, z: w.head.z, R: w.R, w, who, net: foe || null, deep: foe ? !!(st.cv ?? st.dp) && !who.air : (who.covered ?? who.deep) && !who.air, player: true, len, tier: tierOf(len),
      camo: foe ? !!(st.gn && st.gn.m === 'camo') : !!(who.genes && who.genes.mut === 'camo') };
    // Each of them sees (aims at, runs from) the nearest part of you, not just
    // your head; diving, only the part still out (user, 2026-12-21).
    threat.near = (x, z) => {
      let b = null, bd = Infinity;
      for (let k = 0; k < w.spine.length; k += 2) {
        if (who.deep && !this.exposed(w, k)) continue;
        const q = w.spine[k], d = (q.x - x) ** 2 + (q.z - z) ** 2;
        if (d < bd) { bd = d; b = q; }
      }
      if (!b) return threat;
      const t = Object.create(threat); t.x = b.x; t.z = b.z; return t;
    };
    return threat;
  }
  radio(callers, net) {
    const n = 2 * callers, C = this.world.convoys;
    if (net) { this.world.share.send(net, { a: 'backup', n }); return n; }   // (they fly in that player's game)
    if (C && C.callBackup) C.callBackup(n);
    return n;
  }
  rumble(truck, d, net) {
    if (net) { this.world.share.send(net, { a: 'rumble', d: Math.round(d) }); return; }
    const P = this.player;
    P.say('You feel the rumbling of a rocket! Dive (Z) and get ALL of you under the sand before it comes down.', 4);
    P.shake = Math.max(P.shake || 0, 0.25);
    if (this.world.sfx) this.world.sfx.play('rumble', clamp(1 - d / 900, 0.3, 1));
  }
  // to: the other player it's after (null: you). Every game flies its own copy; it can only hurt you in yours.
  launchRocket(pos, dir, g0, back, to = null) {
    const S = this.world.share;
    if (S && S.hosting) S.all({ a: 'rocket', p: pos.toArray().map(r2), d: dir.toArray(), b: back.toArray().map(r2), g: r2(g0), to: to || 'host' });
    const m = makeRocket(); this.group.add(m.root);
    m.root.position.copy(pos);
    this.rockets.push({ m, pos: pos.clone(), vel: dir.clone().multiplyScalar(25), phase: 'climb', g0, t: 0, aim: null, peak: pos.y - g0, to });
    const W = this.world;
    for (let i = 0; i < 30; i++) W.dust.emit(back.x + rnd(-1, 1), back.y + rnd(-0.5, 0.5), back.z + rnd(-1, 1), -dir.x * rnd(8, 20) + rnd(-3, 3), rnd(0, 4), -dir.z * rnd(8, 20) + rnd(-3, 3), rnd(2, 4), 2, 9, 0.5, cTrail, 0.9, 0.5);
    for (let i = 0; i < 20; i++) W.sparks.emit(pos.x, pos.y, pos.z, dir.x * 20 + rnd(-6, 6), dir.y * 20 + rnd(-6, 6), dir.z * 20 + rnd(-6, 6), rnd(0.2, 0.5), 2, 1, 1, cHot, 1, -4);
    const P = this.player, w = P.worm;
    if (this.world.sfx) this.world.sfx.play('launch', w ? clamp(1 - Math.hypot(pos.x - w.head.x, pos.z - w.head.z) / 900, 0.2, 1) : 0.3);
  }
  // Parts of your worm showing above the sand (what a rocket can lock on to).
  exposed(w, k) { const q = w.spine[k], rr = w.rad ? w.rad[k] : w.R; return q.y + rr > groundAt(q.x, q.z) + 0.05; }
  updateRockets(dt) {
    const me = this.player, mine = me.stage === 'worm' && me.worm && !me.gulped && !me.paused ? me.worm : null, S = this.world.share;
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i], p = r.pos, v = r.vel;
      const P = r.to ? (S && S.target(r.to)) || {} : me, w = r.to ? P.worm || null : mine;   // who it's after
      r.t += dt;
      let sp = v.length();
      if (r.phase === 'climb') {
        // Up off the rails, bending toward straight up, to the top of its climb.
        sp = Math.min(60, sp + 45 * dt);
        v.normalize().lerp(UP, Math.min(1, dt * 1.6)).normalize().multiplyScalar(sp);
        if (p.y - r.g0 > ROCKET_APEX - 27) r.phase = 'dive';   // it carries on up ~27 m while it turns over
      } else {
        // Homing: on the part of you that's showing nearest to it, or, once
        // you're diving, on the last of you still out (your tail). All of you
        // under? Then on the sand where it last saw you.
        let best = null, bk = -1, bd = Infinity;
        if (w) for (let k = 0; k < w.spine.length; k++) {
          if (!this.exposed(w, k)) continue;
          const q = w.spine[k], dd = (q.x - p.x) ** 2 + (q.y - p.y) ** 2 + (q.z - p.z) ** 2;
          if (P.deep ? k > bk : dd < bd) { bd = dd; best = q; bk = k; }
        }
        // (aimed at the top of the body, where it shows above the sand)
        if (best) r.aim = { x: best.x, y: Math.max(best.y + (w.rad ? w.rad[bk] : w.R) * 0.7, groundAt(best.x, best.z) + 0.3), z: best.z, live: true };
        else if (!r.aim) r.aim = w ? { x: w.head.x, y: groundAt(w.head.x, w.head.z), z: w.head.z } : { x: p.x + v.x, y: groundAt(p.x + v.x, p.z + v.z), z: p.z + v.z };
        else if (r.aim.live) { r.aim.live = false; r.aim.y = groundAt(r.aim.x, r.aim.z) - 0.5; }
        sp = Math.min(140, sp + 70 * dt);
        tv.set(r.aim.x - p.x, r.aim.y - p.y, r.aim.z - p.z).normalize();
        const close = Math.hypot(r.aim.x - p.x, r.aim.y - p.y, r.aim.z - p.z) < 60;   // steers harder at the end
        const cur = v.normalize(), ang = Math.acos(clamp(cur.dot(tv), -1, 1)), turn = (close ? 7 : 2.8) * dt;
        if (ang > 1e-4) cur.lerp(tv, Math.min(1, turn / ang)).normalize();
        v.copy(cur).multiplyScalar(sp);
      }
      const x0 = p.x, y0 = p.y, z0 = p.z;
      p.addScaledVector(v, dt);
      r.peak = Math.max(r.peak, p.y - r.g0);
      let done = false;
      // Into you? (Only a part above the sand can be hit.)
      if (w) {
        const sx = p.x - x0, sy = p.y - y0, sz = p.z - z0, l2 = sx * sx + sy * sy + sz * sz;
        for (let k = 0; k < w.spine.length && !done; k++) {
          if (!this.exposed(w, k)) continue;
          const q = w.spine[k], rr = (w.rad ? w.rad[k] : w.R) + 1.2;
          const u = l2 > 0 ? clamp(((q.x - x0) * sx + (q.y - y0) * sy + (q.z - z0) * sz) / l2, 0, 1) : 0;
          const cx = x0 + sx * u - q.x, cy = y0 + sy * u - q.y, cz = z0 + sz * u - q.z;
          if (cx * cx + cy * cy + cz * cz < rr * rr) { const l = Math.hypot(v.x, v.z) || 1; if (r.to) this.blast(q.x, q.y, q.z, 1.3); else { P.hitFrom = { x: p.x - v.x / l * 300, z: p.z - v.z / l * 300, t: 1.5 }; this.rocketHit(w, k); } done = true; }
        }
      }
      const g = groundAt(p.x, p.z);
      if (!done && (p.y < g || r.t > 16)) {
        // Into the sand: a big blast, but sand all round you takes it.
        this.blast(p.x, Math.max(p.y, g), p.z, 1.2);
        if (mine) {
          const dd = Math.hypot(p.x - mine.head.x, p.z - mine.head.z);
          if (dd < 250) me.shake = Math.max(me.shake || 0, 0.7 * (1 - dd / 250));
          if (!r.to && dd < mine.len + 60) me.say('The rocket slams into the sand over you. The sand takes the blast!', 3);
        }
        done = true;
      }
      if (done) { this.lastRocketPeak = r.peak; this.group.remove(r.m.root); this.rockets.splice(i, 1); continue; }
      // Fly it: point along its path, flame flickering, a trail of smoke.
      r.m.root.position.copy(p);
      r.m.root.quaternion.setFromUnitVectors(ZF, tv.copy(v).normalize());
      r.m.flame.scale.set(1, 1, 0.7 + Math.random() * 0.6);
      const W = this.world, bx = p.x - tv.x * 2.4, by = p.y - tv.y * 2.4, bz = p.z - tv.z * 2.4;
      W.dust.emit(bx, by, bz, rnd(-0.6, 0.6), rnd(0.2, 1.2), rnd(-0.6, 0.6), rnd(2.5, 4.5), 0.8, 4.5, 0.55, cTrail, 0.6, 0.3);
      if (Math.random() < 0.7) W.sparks.emit(bx, by, bz, -tv.x * 15 + rnd(-3, 3), -tv.y * 15 + rnd(-3, 3), -tv.z * 15 + rnd(-3, 3), rnd(0.1, 0.25), 1.6, 0.6, 1, cHot, 1, 0);
    }
  }
  // A rocket struck the part of you at ring k.
  rocketHit(w, k) {
    const P = this.player, q = w.spine[k], len = bodyLength(w.L), u = k / (w.spine.length - 1);
    this.blast(q.x, q.y, q.z, 1.3);
    P.shake = Math.max(P.shake || 0, 1.3);
    if (this.world.sfx) this.world.sfx.play('hit', 1);
    if (len <= 25) { P.hp = 0; P.perish('A rocket blew you apart.'); return; }
    const n = P.maxHp * clamp(0.9 - 0.35 * (len - 25) / 125, 0.55, 0.9) * P.tk('hide');   // kills up to 25 m; 90% of your health just over … 55% from 150 m (user, 2026-12-16)
    P.hp -= n;
    if (P.hp <= 0) { P.hp = 0; P.perish('A rocket killed you.'); return; }
    P.say(`The rocket slams into your ${u > 0.6 ? 'tail' : u < 0.2 ? 'head' : 'body'} where it showed above the sand! (−${Math.round(n)} health)`, 4);
  }
  plantCharge(x, z, uid) {
    if (rock(x, z)) return;
    const S = this.world.share;
    if (!uid && S && S.hosting) { uid = S.uid({}); S.all({ a: 'charge', x: r2(x), z: r2(z), u: uid }); }
    const m = new THREE.Mesh(this.chargeGeo, folkMat), light = new THREE.Mesh(this.lightGeo, this.lightMat);
    const g = groundAt(x, z);
    m.position.set(x, g - 0.12, z); m.rotation.y = Math.random() * 6.28; light.position.set(x + 0.1, g + 0.22, z);
    this.group.add(m, light);
    this.charges.push({ x, z, m, light, fuse: CHARGE_FUSE, tickT: 0, blink: 0, touched: false, trig: 0, arm: 1.5, uid });
  }
  // Another player set this one off.
  netBoom(uid) { const c = this.charges.find((q) => q.uid && q.uid === uid); if (c) { c.fuse = 0; c.told = true; } }
  nearestCharge(x, z) {
    let best = null;
    for (const c of this.charges) { const d = Math.hypot(c.x - x, c.z - z); if (d < 600 && (!best || d < best.d)) best = { d, x: c.x, z: c.z, what: 'charge' }; }
    return best;
  }
  updateCharges(dt) {
    const P = this.player, w = P.stage === 'worm' && P.worm && !P.gulped && !P.paused ? P.worm : null;
    for (let i = this.charges.length - 1; i >= 0; i--) {
      const c = this.charges[i];
      c.fuse -= dt; c.arm -= dt; c.blink -= dt;
      // Ticking: once a second, faster near the end, very fast once touched.
      if ((c.tickT -= dt) <= 0) {
        c.tickT = c.touched ? 0.1 : c.fuse < 6 ? 0.35 : 1; c.blink = 0.08;
        const d = w ? Math.hypot(c.x - w.head.x, c.z - w.head.z) : Infinity;
        if (d < 400 && this.world.sfx) this.world.sfx.play('tick', 0.7 * (1 - d / 400));
      }
      c.light.visible = c.blink > 0;
      // Touched by any part of a worm: a click, and it goes.
      let near = Infinity, nk = 0;
      if (w) for (let k = 0; k < w.spine.length; k++) { const q = w.spine[k], d = Math.hypot(q.x - c.x, q.z - c.z) - (w.rad ? w.rad[k] : w.R); if (d < near) { near = d; nk = k; } }
      if (!c.touched && c.arm <= 0 && near < 2.5) { c.touched = true; c.trig = 0.4; }
      if (c.touched) c.trig -= dt;
      if (c.fuse > 0 && !(c.touched && c.trig <= 0)) continue;
      // Boom.
      const g = groundAt(c.x, c.z);
      if (c.touched && c.uid && !c.told && this.world.share) this.world.share.all({ a: 'boom', u: c.uid });
      this.blast(c.x, g, c.z, 1.1);
      this.group.remove(c.m, c.light); this.charges.splice(i, 1);
      if (!w) continue;
      const BR = CHARGE_BLAST + w.R * 1.5;
      if (near < BR) {
        const deep = !this.exposed(w, nk), n = P.maxHp * 0.4 * Math.pow(1 - Math.max(0, near) / BR, 0.7) * (deep ? 0.25 : 1) * P.tk('hide');
        P.hp -= n; P.shake = Math.max(P.shake || 0, deep ? 0.6 : 1.1); P.hitFrom = { x: c.x, z: c.z, t: 1.3 };
        if (P.hp <= 0) { P.hp = 0; P.perish('An explosive charge blew you apart.'); continue; }
        P.say(deep ? `A charge goes off above you: the sand takes most of it (−${Math.round(n)} health).` : `A charge explodes against you! (−${Math.round(n)} health)`, 4);
      } else if (Math.hypot(c.x - w.head.x, c.z - w.head.z) < 200) P.shake = Math.max(P.shake || 0, 0.3);
    }
  }
  // Fireball, sparks, sand thrown up, smoke: k scales it.
  blast(x, y, z, k) {
    const W = this.world, g = groundAt(x, z);
    for (let i = 0; i < 70 * k; i++) W.sparks.emit(x + rnd(-2, 2) * k, y + rnd(0, 3) * k, z + rnd(-2, 2) * k, rnd(-35, 35) * k, rnd(10, 50) * k, rnd(-35, 35) * k, rnd(0.4, 1.1), 3, 1.2, 1, Math.random() < 0.5 ? cFire : cHot, 0.8, -9.8);
    for (let i = 0; i < 16 * k; i++) W.dust.emit(x + rnd(-4, 4) * k, y + rnd(0, 4) * k, z + rnd(-4, 4) * k, rnd(-9, 9), rnd(6, 18), rnd(-9, 9), rnd(0.8, 1.5), 6 * k, 18 * k, 0.9, cFire, 1.2, 3);
    for (let i = 0; i < 28 * k; i++) W.dust.emit(x + rnd(-5, 5) * k, y + rnd(0, 8) * k, z + rnd(-5, 5) * k, rnd(-3, 3), rnd(4, 14), rnd(-3, 3), rnd(5, 11), 7 * k, 32 * k, 0.6, cSmoke, 0.5, 2);
    for (let i = 0; i < 45 * k; i++) { const a = Math.random() * 6.28, s = rnd(6, 22) * k; W.sand.emit(x + Math.cos(a) * 2, g + 0.5, z + Math.sin(a) * 2, Math.cos(a) * s, rnd(8, 24) * k, Math.sin(a) * s, rnd(1.2, 2.6), 1.5 * k, 6 * k, 0.6, cDust, 0.8, -9); }
    const w = this.player.worm;
    if (this.world.sfx) this.world.sfx.play('boom', w ? clamp(1 - Math.hypot(x - w.head.x, z - w.head.z) / 1500, 0.1, 1) : 0.2);
  }

  // Can a gun at (x, y, z) see the worm's back over the sand in between?
  canSee(x, y, z, w = this.player.worm) {
    if (!w) return false;
    const sp = w.spine, n = Math.min(sp.length, Math.max(3, Math.floor(sp.length * 0.4)));
    for (let i = 0; i < n; i += Math.max(1, Math.floor(n / 4))) {
      const q = sp[i], ty = Math.max(q.y, groundAt(q.x, q.z) + w.R * 0.25);
      let ok = true;
      for (let k = 1; k < 12 && ok; k++) {
        const t = k / 12, px = x + (q.x - x) * t, pz = z + (q.z - z) * t;
        if (Math.hypot(px - q.x, pz - q.z) < w.R * 2) break;   // at the worm itself
        if (groundAt(px, pz) > y + (ty - y) * t - 0.05) ok = false;
      }
      if (ok) return true;
    }
    return false;
  }
  // Where to aim: a point on the worm's body near its head, led a little for its speed.
  aimAt(t, mx, my, mz) {
    const w = t.w || this.player.worm, sp = w.spine, i = Math.floor(Math.random() * Math.min(sp.length, Math.max(3, sp.length * 0.4)));
    const p = sp[i], d = Math.hypot(p.x - mx, p.z - mz), lead = d / BULLET_SPEED;
    const P = t.who || this.player, vx = P.netId ? P.vel.x : Math.sin(P.yaw) * P.speed, vz = P.netId ? P.vel.z : Math.cos(P.yaw) * P.speed;
    return { x: p.x + vx * lead, y: Math.max(p.y, groundAt(p.x, p.z) + w.R * 0.25), z: p.z + vz * lead };
  }
  fire(mx, my, mz, aim, spread, dmg, d) {
    const dir = new THREE.Vector3(aim.x - mx, aim.y - my, aim.z - mz).normalize();
    dir.x += rnd(-spread, spread); dir.y += rnd(-spread, spread) * 0.6; dir.z += rnd(-spread, spread);
    dir.normalize();
    const m = this.pool.pop() || new THREE.Mesh(this.bGeo, this.bMat);
    m.position.set(mx, my, mz); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
    this.group.add(m);
    this.bullets.push({ m, vel: dir.multiplyScalar(BULLET_SPEED), life: 1.0, dmg });
    this.world.sparks.emit(mx, my, mz, 0, 0, 0, 0.05, 0.35, 0.15, 1, cFlash, 0);
    if (this.world.sfx && d < 400 && Math.random() < 0.7) this.world.sfx.play('shot', clamp(1 - d / 400, 0.05, 0.6));
  }
  // A bullet struck your worm at ring q.
  hit(b, q, rr, sizeK) {
    const P = this.player, n = b.dmg * sizeK * P.tk('hide'), g = Math.max(q.y + rr * 0.5, groundAt(q.x, q.z));
    P.hp -= n; this.hurtSum += n;
    { const v = b.vel, l = Math.hypot(v.x, v.z) || 1; P.hitFrom = { x: q.x - v.x / l * 300, z: q.z - v.z / l * 300, t: 1 }; }   // the red arrow (fightui.js)
    for (let s = 0; s < 3; s++) this.world.sparks.emit(q.x, g, q.z, rnd(-8, 8), rnd(4, 10), rnd(-8, 8), 0.25, 0.6, 0.2, 0.9, cFlash, 2);
    if (P.hp <= 0) { P.hp = 0; this.hurtSum = 0; P.perish('The patrol\'s gunfire killed you.'); }
  }
  updateBullets(dt) {
    const P = this.player, w = P.stage === 'worm' && P.worm && !P.paused && !(P.covered ?? P.deep) ? P.worm : null;
    const sizeK = w ? clamp(14 / bodyLength(w.L), 0.3, 1.2) : 1;   // the bigger you are, the less each bullet hurts (a 15 m worm takes 9/10, a 30 m one half, from 47 m 0.3)
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i], p = b.m.position;
      const x0 = p.x, y0 = p.y, z0 = p.z;
      p.addScaledVector(b.vel, dt); b.life -= dt;
      let dead = b.life <= 0;
      if (!dead && w) {
        // Did this frame's path pass through the body? (Every other ring is enough.)
        const sx = p.x - x0, sy = p.y - y0, sz = p.z - z0, l2 = sx * sx + sy * sy + sz * sz;
        for (let k = 0; k < w.spine.length; k += 2) {
          const q = w.spine[k], rr = (w.rad ? w.rad[k] : w.R) + 0.25;
          const u = l2 > 0 ? clamp(((q.x - x0) * sx + (q.y - y0) * sy + (q.z - z0) * sz) / l2, 0, 1) : 0;
          const cx = x0 + sx * u - q.x, cy = y0 + sy * u - q.y, cz = z0 + sz * u - q.z;
          if (cx * cx + cy * cy + cz * cz < rr * rr) { this.hit(b, q, rr, sizeK); dead = true; break; }
        }
      }
      if (!dead && p.y < groundAt(p.x, p.z)) {
        dead = true;
        // Into the sand right over the body: it hits the worm's back where it breaks the surface.
        if (w) {
          for (let k = 0; k < w.spine.length; k += 2) {
            const q = w.spine[k], rr = (w.rad ? w.rad[k] : w.R) + 0.4;
            if (P.deep && !this.exposed(w, k)) continue;   // diving: that part is already under
            if (Math.hypot(q.x - p.x, q.z - p.z) < rr && q.y > groundAt(q.x, q.z) - rr * 1.6) { this.hit(b, q, rr, sizeK); break; }
          }
        }
        this.world.dust.emit(p.x, groundAt(p.x, p.z) + 0.2, p.z, 0, 2, 0, 0.8, 0.4, 2.5, 0.4, cDust, 1);
      }
      if (dead) { this.group.remove(b.m); this.pool.push(b.m); this.bullets.splice(i, 1); }
    }
    // Now and then, say what it cost you.
    this.hurtT -= dt;
    if (this.hurtSum > 0 && this.hurtT <= 0) {
      this.hurtT = 2.5;
      P.say(`Gunfire from the patrol! (−${Math.round(this.hurtSum)} health)`, 2);
      if (this.world.sfx) this.world.sfx.play('hit', 0.4);
      this.hurtSum = 0;
    }
  }

  spawn(at) {   // (at: the player to spawn it round; you, if not given)
    const P = this.player, c = at || (P.worm && P.stage === 'worm' ? P.worm.head : P);
    for (let k = 0; k < 12; k++) {
      const a = Math.random() * Math.PI * 2, d = rnd(SPAWN_MIN, SPAWN_MAX);
      const x = c.x + Math.sin(a) * d, z = c.z + Math.cos(a) * d;
      if (rock(x, z) || surfaceInfo(x, z).depth < 3) continue;
      // Heading across the land round you (not straight at you).
      const toward = Math.atan2(c.x - x, c.z - z) + rnd(-0.6, 0.6);
      const p = new Patrol(this, x, z, toward);
      p.heading = toward;
      this.list.push(p);
      return p;
    }
    return null;
  }

  update(dt, view) {
    const P = this.player, S = this.world.share, w = P.stage === 'worm' && P.worm && !P.gulped && !P.paused ? P.worm : null;
    // Hosting, there are patrols round every player; a guest's game draws the host's.
    const me = P.worm && P.stage === 'worm' ? P.worm.head : P, spots = [me, ...(S && S.hosting ? S.points() : [])];
    if (!(S && S.guest)) this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this.spawnT = rnd(70, 160) / spots.length;
      const at = spots[Math.floor(Math.random() * spots.length)], near = (p) => { const c = p.centre(); return Math.hypot(c.x - at.x, c.z - at.z) < GONE; };
      if (spots.length === 1 ? this.list.length < MAX_PATROLS : this.list.filter(near).length < MAX_PATROLS) this.spawn(at);
    }
    const worms = [this.threatOf(P), ...(S && S.hosting ? S.worms().map((o) => this.threatOf(S.foe(o.id))) : [])].filter(Boolean);
    for (const p of this.list) {
      const c = p.centre(), far = Math.hypot(c.x - view.x, c.z - view.z);
      if (p.net) p.netFollow(dt);
      else {
        // (The nearest player worm; one at the surface before one that's under.)
        let threat = worms[0] || null, bd = Infinity;
        if (worms.length > 1) for (const t of worms) { const d = Math.hypot(t.x - c.x, t.z - c.z) + (t.deep ? 2000 : 0); if (d < bd) { bd = d; threat = t; } }
        p.update(dt, threat);
      }
      for (const u of p.units) (u.root || u.fig.root).visible = far < 1300;
      if (!p.units.length || (!p.net && far > GONE && spots.every((q, i) => i === 0 || Math.hypot(c.x - q.x, c.z - q.z) > GONE))) p.dispose();
    }
    this.list = this.list.filter((p) => p.units.length);
    this.updateBullets(dt);
    this.updateRockets(dt);
    this.updateCharges(dt);
    if (w) this.eat(w);
  }

  // Swallowing them: people on foot from 8 m long, jeeps (with the crew) from 20 m.
  eat(w) {
    const P = this.player;
    if (P.deep || P.ridden || (P.surf && !P.gulpAt)) return;   // (rising for a gulp: only once the mouth is out)
    const len = bodyLength(w.L), R = w.R;
    if (len < EAT_LEN) return;
    // (Come up under them, mouth up (gulp.js): it's the whole mouth, right above the head.)
    const G = P.gulpAt, fx = Math.sin(P.yaw), fz = Math.cos(P.yaw), mx = G ? G.x : w.head.x + fx * R, mz = G ? G.z : w.head.z + fz * R;
    const low = (y, hgt) => { const h = w.head.y - y; return P.air ? h < R * 2.5 + hgt && h > -R * 1.3 : h < R * 2 + hgt; };
    for (const p of this.list) {
      for (const u of p.units) {
        if (u.gone) continue;
        const isTruck = u instanceof Truck, isJeep = u instanceof Jeep || isTruck;
        if (isJeep && len < (isTruck ? TRUCK_EAT_LEN : JEEP_EAT_LEN)) continue;
        const reach = (G ? G.r : R * 1.3) + (isTruck ? 4.5 : isJeep ? 2.2 : 0.4);
        if (Math.hypot(u.x - mx, u.z - mz) > reach || !low(groundAt(u.x, u.z), isTruck ? 3.5 : isJeep ? 2 : 1.8)) continue;
        const n = u.crew, xp = Math.max(1, Math.round(xpNeeded(w.L) / 4)) * n;
        P.xp += xp; this.eaten += n;
        u.dispose();
        if (u.net) this.world.share.ate(u);   // (the host's: tell it)
        P.snack = { t: 0, u: 0.04, amt: clamp((isJeep ? 1.2 : 0.3) / (w.D * 2.5), 0.12, 0.4) };
        const S = this.world.sand;
        for (let k = 0; k < (isJeep ? 30 : 12); k++) S.emit(u.x + rnd(-0.5, 0.5), u.y + 0.2, u.z + rnd(-0.5, 0.5), rnd(-1.5, 1.5), rnd(0.5, 2.5), rnd(-1.5, 1.5), rnd(0.5, 1.2), 0.08, isJeep ? 0.8 : 0.3, 0.5, cDust, 2, -4);
        p.alert = true; p.lostT = 0;
        if (this.world.sfx) { this.world.sfx.play('gulp', 0.8); if (isJeep) this.world.sfx.play('crunch', 0.8); }
        tally(P, isJeep || isTruck ? 'vehicles' : 'people');
        P.say(isTruck ? `You swallowed the rocket truck, launcher, crew and all! +${xp} growth.` : isJeep ? `You swallowed a jeep with ${n === 1 ? 'its driver' : `its ${n} crew`}! +${xp} growth.` : `You swallowed one of the patrol! +${xp} growth (a quarter of a level)${this.eaten > 1 ? `, ${this.eaten} eaten so far` : ''}.`, 3);
      }
    }
  }

  // A line for the HUD while a patrol is after you.
  status() {
    let s = '';
    if (this.rockets.length) s += '<b style="color:#ff5a40">ROCKET INCOMING</b>: dive (Z) and get all of you under the sand<br>';
    const eta = this.world.convoys && this.world.convoys.backupETA ? this.world.convoys.backupETA() : null;
    if (eta !== null) s += `<b style="color:#ff8a70">Ornithopters coming</b> in about ${Math.max(1, Math.round(eta))} s<br>`;
    const S = this.world.share, me = S && S.online ? S.me : 'host';
    const p = this.list.find((q) => q.alert && q.units.length && (!S || !S.online || q.aim === me));
    if (!p) return s;
    const guns = p.units.filter((u) => u.armed).length, w = this.player.worm, c = p.centre();
    const d = w ? Math.round(Math.hypot(c.x - w.head.x, c.z - w.head.z)) : 0;
    if (p.flee) return s + `<b style="color:#ff8a70">The patrol is running from you</b>, ${d} m off${p.truck && !p.truck.gone ? ' · its rocket truck is still firing' : ''}<br>`;
    return s + `<b style="color:#ff8a70">A patrol is after you</b>, ${d} m off: ${p.units.length} left, ${guns} with guns. Dive (Z) to hide · eat them for a quarter of a level each<br>`;
  }
  // ---- multiplayer (share.js)
  netList(x, z, range) {
    const S = this.world.share;
    return this.list.filter((p) => { const c = p.centre(); return !p.net && p.units.length && Math.hypot(c.x - x, c.z - z) < range; }).map((p) => p.netState((o) => S.uid(o)));
  }
  netSee(list) {
    const seen = new Set();
    for (const e of list.slice(0, 24)) {
      if (!e || typeof e.u !== 'string' || !Array.isArray(e.l)) continue;
      seen.add(e.u);
      let p = this.list.find((q) => q.uid === e.u);
      if (!p) { p = Patrol.puppet(this, e); this.list.push(p); }
      p.netHear(e);
    }
    for (const p of this.list) if (p.net && !seen.has(p.uid)) p.dispose();
    this.list = this.list.filter((p) => p.units.length);
  }
  // A friend swallowed one of yours.
  netAte(uid) {
    for (const p of this.list) for (const u of p.units) if (!u.net && !u.gone && u.uid === uid) { u.dispose(); p.alert = true; p.lostT = 0; return true; }
    return false;
  }
  netReset() { for (const p of this.list) p.dispose(); this.list = []; this.spawnT = 25; }
  // For the map: one mark per patrol.
  mapDots() { return this.list.map((p) => p.centre()); }
}
