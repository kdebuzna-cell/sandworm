// Vehicle models, built from primitives. Each returns the group plus the
// moving parts that the animation code drives. Forward is +z, up is +y.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { M, Builder, box, cyl, chamferBox, strut } from './kit.js';

// ---------------------------------------------------------------- harvester
// Low, wide armoured slab on rows of track pods. Origin at the bottom of the tracks.
export const HARVESTER_TOP = 44;          // height of the grapple lugs the carrier grabs
export const HARVESTER_LUGS = [[-20, -30], [20, -30], [-20, 30], [20, 30]];

function treadTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 32;
  const g = c.getContext('2d');
  g.fillStyle = '#24211e'; g.fillRect(0, 0, 128, 32);
  for (let x = 0; x < 128; x += 8) {
    g.fillStyle = '#4f4940'; g.fillRect(x, 0, 5, 32);           // track shoes
    g.fillStyle = '#6a6256'; g.fillRect(x, 0, 5, 3);            // worn edge
    g.fillStyle = '#3a352f'; g.fillRect(x + 1, 12, 3, 8);       // grouser
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 1);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Louvred grille: a frame with a row of slanted slats.
function grille(b, x, y, z, w, d, n, mat = M.steel) {
  b.add(box(w + 1, 0.8, d + 1), M.hullDark, x, y, z);
  for (let i = 0; i < n; i++) b.add(box(w, 0.4, d / n * 0.7), mat, x, y + 0.6, z - d / 2 + (i + 0.5) * d / n, -0.5, 0, 0);
}

// Hazard stripes: alternating ochre / dark blocks along x.
function stripes(b, x, y, z, w, h, n, ry = 0) {
  for (let i = 0; i < n; i++) b.add(box(w / n, h, 0.4), i % 2 ? M.rubber : M.hazard, x - w / 2 + (i + 0.5) * w / n, y, z, 0, ry, 0);
}

// Every harvester is the same shape, and so is every carrier and ornithopter:
// each set of parts is built the first time it's needed, then shared.
const built = new Map();
function parts(name, parent, fill) {
  if (!built.has(name)) { const b = new Builder(); fill(b); built.set(name, b.build(new THREE.Group()).children); }
  for (const m of built.get(name)) parent.add(new THREE.Mesh(m.geometry, m.material));
}
const PODS_Z = [-44, -22, 0, 22, 44];
let treadGeo = null;

export function makeHarvester() {
  const group = new THREE.Group();
  parts('harvester', group, (b) => {

  // --- running gear: five track units per side, each with road wheels and a housing
  for (const s of [-1, 1]) for (const z of PODS_Z) {
    b.add(chamferBox(17, 6, 21, 2.5), M.grime, s * 23, 11, z);                 // housing
    b.add(box(18, 1.2, 22), M.hullDark, s * 23, 17.4, z);                       // mudguard
    for (const wz of [-6, 0, 6]) b.add(cyl(3.2, 3.2, 1.2, 12), M.steel, s * 31.2, 5.2, z + wz, 0, 0, Math.PI / 2);   // road wheels
    b.add(cyl(4.6, 4.6, 1.4, 10), M.hullDark, s * 31.3, 6.2, z + 8.5, 0, 0, Math.PI / 2);                            // sprocket
    b.add(cyl(1.4, 1.4, 1.8, 8), M.hazard, s * 31.6, 6.2, z + 8.5, 0, 0, Math.PI / 2);
    b.add(box(4, 10, 4), M.steel, s * 15, 13, z);                               // suspension strut
    b.add(cyl(1.5, 1.5, 9, 8), M.hullLight, s * 15, 13, z + 3.2);               // damper
  }

  // --- main hull: two chamfered tiers, lower one sand-stained
  b.add(chamferBox(62, 6, 112, 11), M.grime, 0, 16, 0);
  b.add(chamferBox(62, 7, 112, 11), M.hull, 0, 22, 0);
  b.add(chamferBox(54, 9, 96, 13), M.hull, 0, 28.5, -3);
  b.add(chamferBox(40, 3, 70, 10), M.hullDark, 0, 37.5, -10);                   // top deck
  for (const s of [-1, 1]) {
    // armour skirts over the tracks, in four plates with gaps
    for (let i = 0; i < 4; i++) b.add(box(1.4, 8, 24), M.hull, s * 31.6, 19.5, -39 + i * 26, 0, 0, s * 0.12);
    // side fuel tanks
    b.add(cyl(3.6, 3.6, 66, 14), M.hullLight, s * 25.5, 33.5, -10, Math.PI / 2, 0, 0, 1, 1, 1, { smooth: true });
    for (const z of [-38, -20, 0, 18]) b.add(cyl(3.9, 3.9, 1.2, 14), M.steel, s * 25.5, 33.5, z, Math.PI / 2, 0, 0);
    // side vents and access ladders
    for (let i = 0; i < 6; i++) b.add(box(0.8, 4.5, 8), M.steel, s * 31.4, 25, -46 + i * 15);
    strut(b, M.steel, s * 31.8, 17, 30, s * 31.8, 37, 30, 0.35);
    strut(b, M.steel, s * 31.8, 17, 34, s * 31.8, 37, 34, 0.35);
    for (let y = 19; y < 37; y += 2.5) b.add(box(0.5, 0.5, 4), M.steel, s * 31.8, y, 32);
    // deck railings
    for (let z = -44; z <= 26; z += 10) strut(b, M.steel, s * 19.6, 39, z, s * 19.6, 42.5, z, 0.25, 4);
    strut(b, M.steel, s * 19.6, 42.5, -44, s * 19.6, 42.5, 26, 0.22, 4);
    b.add(box(1, 1, 96), M.hullDark, s * 27.2, 37.3, -3);                       // panel seams
    b.add(box(0.6, 6, 0.6), M.hullDark, s * 31.1, 22, -10);
    b.add(box(0.6, 6, 0.6), M.hullDark, s * 31.1, 22, 20);
  }
  for (let i = 0; i < 5; i++) b.add(box(52, 0.5, 0.8), M.hullDark, 0, 37.6, -45 + i * 20);

  // --- spine conveyor carrying spice from the intake back to the hopper
  b.add(box(12, 6, 74), M.hullLight, 0, 40.5, 2, 0.05, 0, 0);
  for (let z = -30; z <= 36; z += 8) b.add(box(13, 6.6, 1), M.steel, 0, 40.5, z, 0.05, 0, 0);
  b.add(chamferBox(26, 10, 24, 5), M.hull, 0, 40.5, -32);                        // hopper / separator
  grille(b, 0, 50.6, -32, 22, 20, 7);
  for (const s of [-1, 1]) grille(b, s * 11, 40.8, 12, 10, 26, 8);             // engine louvres

  // --- exhaust stacks: octagonal, ringed, capped
  for (const s of [-1, 1]) {
    b.add(cyl(4.6, 5.2, 16, 8), M.steel, s * 15, 46, -44);
    for (const y of [41, 46, 51]) b.add(cyl(5.4, 5.4, 0.9, 8), M.hullDark, s * 15, y, -44);
    b.add(cyl(5.6, 4.6, 1.6, 8), M.rubber, s * 15, 54.6, -44);
  }

  // --- bridge: raised cab at the front with a wraparound window band
  b.add(chamferBox(34, 9, 16, 4), M.hull, 0, 37, 34);
  b.add(box(30, 2.4, 0.4), M.glow, 0, 42.3, 42.1);
  b.add(box(31, 3.2, 1), M.glass, 0, 42.2, 41.8, -0.3, 0, 0);
  for (const s of [-1, 1]) b.add(box(0.4, 2.4, 10), M.glow, s * 17.05, 42.3, 34.5);
  b.add(box(36, 1.2, 18), M.hullDark, 0, 46.5, 34);
  strut(b, M.steel, 12, 47, 30, 12, 60, 30, 0.3);                                 // antenna
  strut(b, M.steel, -13, 47, 36, -13, 54, 36, 0.25);
  b.add(box(1.2, 1.2, 1.2), M.blinkRed, 12, 60.6, 30);
  b.add(cyl(1.4, 1.4, 1.6, 8), M.beacon, -8, 48, 28);                             // warning beacons
  b.add(cyl(1.4, 1.4, 1.6, 8), M.beacon, 8, 48, -46);

  // --- front: sloped intake cowling, cheeks, cutter teeth, searchlights, hazard band
  b.add(box(58, 13, 16), M.hull, 0, 16, 57, -0.6, 0, 0);
  for (const s of [-1, 1]) b.add(box(4, 16, 18), M.grime, s * 29, 10, 61);
  b.add(box(60, 3, 6), M.steel, 0, 9.5, 62);
  for (let i = 0; i < 13; i++) b.add(cyl(0, 1.4, 4, 4), M.steel, -27 + i * 4.5, 7, 65.5, Math.PI / 2 + 0.4, 0, 0);
  stripes(b, 0, 12.6, 64.2, 56, 2.2, 14);
  for (const s of [-1, 1]) for (const x of [10, 20]) {
    b.add(box(3.4, 2.4, 1.6), M.hullDark, s * x, 25.5, 56.6);
    b.add(box(2.6, 1.6, 0.3), M.glow, s * x, 25.5, 57.5);
  }

  // --- rear: radiator bank and tail lights
  grille(b, 0, 26, -56.6, 40, 8, 6);
  b.add(box(42, 9, 2), M.hullDark, 0, 26, -56);
  for (let i = 0; i < 8; i++) b.add(box(3.5, 7, 0.6), M.steel, -17.5 + i * 5, 26, -57.2);
  for (const s of [-1, 1]) b.add(box(4, 1.5, 0.4), M.red, s * 26, 22, -56.3);

  // --- grapple lugs for the carrier's cables
  for (const [x, z] of HARVESTER_LUGS) {
    b.add(box(8, 2, 8), M.hullDark, x, 41.5, z);
    b.add(new THREE.TorusGeometry(2.4, 0.7, 6, 12), M.hazard, x, 44.2, z);
  }
  });

  // Track treads (one merged mesh, scrolling texture).
  const treadTex = treadTexture();
  treadGeo ||= mergeGeometries([-1, 1].flatMap((s) => PODS_Z.map((z) => box(15, 10, 19).translate(s * 23, 5, z))));
  group.add(new THREE.Mesh(treadGeo, new THREE.MeshStandardMaterial({ map: treadTex, roughness: 0.9, metalness: 0.3 })));

  // Spinning intake drum under the front lip, with helical cutter blades.
  const drum = new THREE.Group();
  drum.position.set(0, 6.5, 63);
  parts('drum', drum, (db) => {
  db.add(cyl(4.6, 4.6, 54, 14), M.steel, 0, 0, 0, 0, 0, Math.PI / 2);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    db.add(box(54, 1.3, 2.6), i % 2 ? M.hullDark : M.hazard, 0, Math.cos(a) * 5.2, Math.sin(a) * 5.2, a, 0.08, 0);
  }
  for (const s of [-1, 1]) db.add(cyl(5.8, 5.8, 1.4, 14), M.hullDark, s * 26.5, 0, 0, 0, 0, Math.PI / 2);
  });
  group.add(drum);

  // Small rotating radar on the bridge roof.
  const radar = new THREE.Group();
  radar.position.set(0, 47.2, 34);
  parts('radar', radar, (rb) => {
  rb.add(cyl(0.6, 0.6, 3, 6), M.steel, 0, 1.5, 0);
  rb.add(box(9, 1.8, 0.5), M.hullLight, 0, 3.4, 0.3, -0.25, 0, 0);
  });
  group.add(radar);

  return {
    group, drum, treadTex, radar,
    stacks: [new THREE.Vector3(-15, 56, -44), new THREE.Vector3(15, 56, -44)],
    intake: new THREE.Vector3(0, 3, 66),
  };
}

// ---------------------------------------------------------------- carrier
// Huge rounded lifting pod above a square clamp frame. Cables and four clamp
// arms hang from the frame. Origin at the frame (cables start at y = -3).
export const CARRIER_FRAME = 3;

const cableGeo = cyl(0.7, 0.7, 1, 6).translate(0, -0.5, 0);

export function makeCarrier() {
  const group = new THREE.Group();
  parts('carrier', group, (b) => {

  for (const s of [-1, 1]) {
    b.add(box(6, 6, 108), M.steel, s * 36, 0, 0);
    b.add(box(80, 6, 6), M.steel, 0, 0, s * 51);
  }
  b.add(box(84, 4, 5), M.steel, 0, 0, 0, 0, 0.58, 0);
  b.add(box(84, 4, 5), M.steel, 0, 0, 0, 0, -0.58, 0);
  b.add(box(28, 12, 28), M.hullDark, 0, 8, 0);                      // winch hub
  b.add(cyl(9, 13, 24, 12), M.steel, 0, 25, 0);                       // neck

  // Lifting pod: a tall rounded body.
  const profile = [[0, 0], [14, 0], [20, 6], [32, 17], [43, 34], [49, 56], [50, 78], [46, 100], [37, 118], [22, 131], [0, 137]]
    .map(([r, y]) => new THREE.Vector2(r, y));
  b.add(new THREE.LatheGeometry(profile, 40), M.carrier, 0, 36, 0, 0, 0, 0, 1, 1, 1, { smooth: true });
  for (const [r, y] of [[49.6, 56], [50.4, 78], [46.4, 100], [33, 22]])
    b.add(new THREE.TorusGeometry(r, 1.3, 6, 48), M.steel, 0, 36 + y, 0, Math.PI / 2, 0, 0);
  for (let i = 0; i < 8; i++) {                                       // vertical ribs
    const a = (i / 8) * Math.PI * 2;
    b.add(box(2, 60, 2.5), M.steel, Math.cos(a) * 49.5, 36 + 67, Math.sin(a) * 49.5, 0, -a, 0);
  }
  for (let i = 0; i < 4; i++) {                                       // thruster pods
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const x = Math.cos(a) * 47, z = Math.sin(a) * 47;
    b.add(cyl(5, 6.5, 16, 10), M.hullDark, x, 62, z);
    b.add(cyl(4.5, 4.5, 0.6, 10), M.engine, x, 53.6, z);
  }
  b.add(box(10, 2, 0.5), M.glow, 0, 36 + 70, 50.2);                   // running lights
  });

  // Clamp arms at the frame corners (rotate outward to release).
  const arms = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(sx * 36, -3, sz * 44);
    parts('arm' + sx, pivot, (b) => b.add(box(4.5, 20, 7), M.hullDark, 0, -10, 0).add(box(8, 3.5, 7), M.steel, -sx * 3, -19, 0));
    group.add(pivot);
    arms.push({ pivot, side: sx });
  }

  // Cables to the harvester's grapple lugs.
  const cables = HARVESTER_LUGS.map(([x, z]) => {
    const mesh = new THREE.Mesh(cableGeo, M.cable);
    mesh.position.set(x, -CARRIER_FRAME, z);
    group.add(mesh);
    return mesh;
  });

  return { group, arms, cables };
}

// ---------------------------------------------------------------- ornithopter
// Based on the film's look: a long, angular, faceted body tapering to a
// pointed tail; a cockpit glazed with flat framed panes that wrap the nose and
// chin; four narrow wing blades per side on round shoulder hubs; and six
// jointed insect legs that fold flat under the belly in flight.
// Origin at the body centre, nose toward +z.

// Octagonal loft through cross-sections {z, w, top, bot}; `isGlass(j, k)` picks
// which facets (segment j, side k) are glazed. j = -1 is the nose cap.
function loft(sections, isGlass) {
  const ring = sections.map((s) => {
    const H = s.top - s.bot, c = 0.55;
    return [[c * s.w, s.top], [s.w, s.top - 0.3 * H], [s.w, s.bot + 0.3 * H], [c * s.w, s.bot],
      [-c * s.w, s.bot], [-s.w, s.bot + 0.3 * H], [-s.w, s.top - 0.3 * H], [-c * s.w, s.top]]
      .map(([x, y]) => new THREE.Vector3(x, y, s.z));
  });
  const body = [], glass = [];
  const tri = (arr, a, b, c) => arr.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  for (let j = 0; j < ring.length - 1; j++) for (let k = 0; k < 8; k++) {
    const a = ring[j][k], b = ring[j][(k + 1) % 8], c = ring[j + 1][(k + 1) % 8], d = ring[j + 1][k];
    const arr = isGlass(j, k) ? glass : body;
    tri(arr, a, b, c); tri(arr, a, c, d);
  }
  const cap = (r, front) => {
    const C = r.reduce((m, p) => m.add(p), new THREE.Vector3()).multiplyScalar(1 / 8);
    for (let k = 0; k < 8; k++) front ? tri(isGlass(-1, k) ? glass : body, C, r[(k + 1) % 8], r[k]) : tri(body, C, r[k], r[(k + 1) % 8]);
  };
  cap(ring[0], true); cap(ring[ring.length - 1], false);
  const geo = (arr) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3)); return g; };
  return { body: geo(body), glass: geo(glass), ring };
}

function wingGeometry() {
  const s = new THREE.Shape();
  s.moveTo(0, -0.6); s.lineTo(3, -0.75); s.lineTo(15.8, -0.35); s.lineTo(17, 0.05);
  s.lineTo(15.6, 0.45); s.lineTo(3, 0.7); s.lineTo(0, 0.6); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.14, bevelEnabled: false });
  g.translate(0, 0, -0.07);
  g.rotateX(-Math.PI / 2);
  return g;
}

// One wing blade: thin panel, leading-edge spar, cross ribs and a root cuff.
function addWing(to) {
  parts('wing', to, (b) => {
  b.add(wingGeometry(), M.wing);
  b.add(cyl(0.16, 0.1, 16, 6), M.wingFrame, 8.5, 0.04, 0.62, 0, 0, Math.PI / 2);
  for (const x of [4, 8, 12]) b.add(box(0.2, 0.22, 1.3), M.wingFrame, x, 0.05, 0);
  b.add(box(2.2, 0.5, 1.6), M.thopterDark, 1, 0, 0);
  });
}

export const WING_AMPLITUDE = 0.5;

// Leg joints for each of the six legs: hip, then knee and foot when deployed
// (standing) and when tucked (folded flat under the belly, pointing aft).
const LEGS = [];
for (const side of [-1, 1]) for (const [z, kz, fz] of [[5, 1.3, 2.6], [1, 0, 0.2], [-3.5, -1.1, -2.4]]) {
  LEGS.push({
    hip: new THREE.Vector3(side * 1.6, -1.5, z),
    kneeOut: new THREE.Vector3(side * 4.4, -0.4, z + kz), footOut: new THREE.Vector3(side * 5.2, -4.45, z + fz),
    kneeIn: new THREE.Vector3(side * 2.1, -1.9, z - 1.4), footIn: new THREE.Vector3(side * 1.3, -2.15, z - 4.2),
  });
}

const segGeo = cyl(1, 1, 1, 6).translate(0, 0.5, 0), footGeo = box(1.1, 0.28, 1.9);
const fanGeo = new THREE.CircleGeometry(17, 14, -WING_AMPLITUDE + 0.08, WING_AMPLITUDE * 2);

export function makeOrnithopter() {
  const group = new THREE.Group();
  parts('ornithopter', group, (b) => {

  // ---- faceted fuselage, nose to tail, with the cockpit glass built in
  const S = [
    { z: 13.6, w: 0.7, top: 0.2, bot: -1.0 },
    { z: 12.1, w: 2.0, top: 1.5, bot: -1.95 },
    { z: 9.0, w: 2.6, top: 2.3, bot: -2.1 },
    { z: 5.0, w: 2.6, top: 2.6, bot: -2.0 },
    { z: 1.5, w: 2.4, top: 2.8, bot: -1.8 },
    { z: -2.5, w: 2.1, top: 2.4, bot: -1.5 },
    { z: -7.5, w: 1.4, top: 1.6, bot: -0.9 },
    { z: -12.5, w: 0.8, top: 1.1, bot: -0.2 },
    { z: -16.5, w: 0.25, top: 0.9, bot: 0.4 },
  ];
  const isGlass = (j, k) => j === -1 || (j === 0 && k !== 3) || (j === 1 && k !== 3 && k !== 7) || (j === 2 && (k === 1 || k === 5));
  const L = loft(S, isGlass);
  b.add(L.body, M.thopter);
  b.add(L.glass, M.glass);

  // Window frames: heavy mullions along the glazed facet edges and across them.
  const R = L.ring, F = M.thopterDark;
  const glassEdge = (j, k) => isGlass(j, k) || isGlass(j, (k + 7) % 8);
  for (let j = 0; j <= 2; j++) for (let k = 0; k < 8; k++) {
    if (glassEdge(j, k)) strut(b, F, R[j][k].x, R[j][k].y, R[j][k].z, R[j + 1][k].x, R[j + 1][k].y, R[j + 1][k].z, 0.13, 4);
    if (isGlass(j, k)) {
      const a = R[j][k], c = R[j][(k + 1) % 8];
      strut(b, F, a.x, a.y, a.z, c.x, c.y, c.z, 0.13, 4);
      const a2 = R[j + 1][k], c2 = R[j + 1][(k + 1) % 8];
      strut(b, F, a2.x, a2.y, a2.z, c2.x, c2.y, c2.z, 0.13, 4);
      // split each big pane: one cross bar in the windshield, two in the side windows
      const bars = j === 2 ? [1 / 3, 2 / 3] : j === 1 ? [0.5] : [];
      for (const t of bars) {
        const p = new THREE.Vector3().lerpVectors(a, a2, t), q = new THREE.Vector3().lerpVectors(c, c2, t);
        strut(b, F, p.x, p.y, p.z, q.x, q.y, q.z, 0.09, 4);
      }
    }
  }
  for (let k = 0; k < 8; k++) strut(b, F, R[0][k].x, R[0][k].y, R[0][k].z, R[0][(k + 1) % 8].x, R[0][(k + 1) % 8].y, R[0][(k + 1) % 8].z, 0.12, 4);

  // Panel lines and the belly keel.
  for (const j of [3, 4, 5, 6]) for (let k = 0; k < 8; k++) {
    const a = R[j][k], c = R[j][(k + 1) % 8];
    strut(b, F, a.x, a.y, a.z, c.x, c.y, c.z, 0.05, 3);
  }
  b.add(box(0.9, 0.5, 14), F, 0, -2.0, 2.5);

  // ---- shoulders: wing gearbox on top and a round hub for each wing stack
  b.add(chamferBox(4.6, 1.3, 7.5, 0.9), F, 0, 2.55, 1.0);
  for (let i = 0; i < 5; i++) b.add(box(4.2, 0.25, 0.35), M.steel, 0, 3.9, -2 + i * 1.4);
  for (const side of [-1, 1]) {
    for (const z of [2.7, -0.6]) {
      b.add(cyl(1.25, 1.25, 0.7, 16), F, side * 2.75, 2.4, z, 0, 0, Math.PI / 2);
      b.add(cyl(0.55, 0.55, 0.9, 10), M.steel, side * 2.85, 2.4, z, 0, 0, Math.PI / 2);
    }
    b.add(box(0.3, 0.9, 2.6), M.steel, side * 2.25, 0.6, 3.6);                          // intake grille
    b.add(box(0.25, 0.4, 2.2), M.engine, side * 1.05, 1.0, -12.2, 0, side * 0.08, 0);   // exhaust slots
    b.add(box(0.3, 0.3, 0.3), side < 0 ? M.red : M.green, side * 2.5, 1.2, 5.2);
    b.add(box(2.6, 0.18, 1.6), F, side * 1.4, 0.6, -14.6, 0, 0, side * -0.25);          // tail stabilisers
  }
  b.add(box(0.2, 2.2, 2.6), F, 0, -0.9, -14.3, 0.3, 0, 0);                             // ventral fin
  b.add(box(0.35, 0.35, 0.35), M.blinkRed, 0, 0.75, -16.6);

  // ---- chin turret and gun
  b.add(new THREE.SphereGeometry(0.6, 10, 8), F, 0, -1.95, 10.8);
  b.add(cyl(0.16, 0.16, 2.6, 6), M.steel, 0, -2.05, 12.2, Math.PI / 2, 0, 0);
  });

  // ---- legs: two segments and a foot each, posed by setGear (0 tucked … 1 standing)
  const legs = LEGS.map((L0) => {
    const upper = new THREE.Mesh(segGeo, M.thopterDark), lower = new THREE.Mesh(segGeo, M.thopterDark), foot = new THREE.Mesh(footGeo, M.thopterDark);
    group.add(upper, lower, foot);
    return { ...L0, upper, lower, foot };
  });
  const knee = new THREE.Vector3(), footP = new THREE.Vector3(), dir = new THREE.Vector3(), UPV = new THREE.Vector3(0, 1, 0);
  const place = (mesh, a, c, r) => {
    dir.subVectors(c, a);
    const len = dir.length();
    mesh.position.copy(a);
    mesh.quaternion.setFromUnitVectors(UPV, dir.divideScalar(len));
    mesh.scale.set(r, len, r);
  };
  function setGear(g) {
    const t = g * g * (3 - 2 * g);
    for (const L1 of legs) {
      knee.lerpVectors(L1.kneeIn, L1.kneeOut, t);
      footP.lerpVectors(L1.footIn, L1.footOut, t);
      place(L1.upper, L1.hip, knee, 0.24);
      place(L1.lower, knee, footP, 0.17);
      L1.foot.position.copy(footP);
      L1.foot.rotation.set(0, 0, 0);
      L1.foot.quaternion.slerp(L1.lower.quaternion, 1 - t);
    }
  }
  setGear(1);

  // ---- wings: per side a fore and an aft stack, each an upper and a lower blade
  const wings = [], blurs = [];
  for (const side of [-1, 1]) {
    for (const [stack, z, sweep] of [[0, 2.7, 0.06], [1, -0.6, 0.22]]) {
      for (const [layer, y] of [[0, 2.75], [1, 2.05]]) {
        const pivot = new THREE.Group();
        pivot.position.set(side * 3.0, y, z);
        const inner = new THREE.Group();
        inner.scale.x = side;
        inner.rotation.y = side * sweep;
        addWing(inner);
        pivot.add(inner);
        group.add(pivot);
        wings.push({ pivot, side, phase: stack * Math.PI + layer * 0.45 });
        if (layer === 0) {
          const fan = new THREE.Mesh(fanGeo, M.wingBlur);
          fan.position.set(side * 3.0, y - 0.35, z);
          fan.scale.x = side;
          fan.rotation.y = side * sweep;
          group.add(fan);
          blurs.push(fan);
        }
      }
    }
  }

  return { group, wings, blurs, setGear, muzzle: new THREE.Vector3(0, -2.05, 13.6) };
}
