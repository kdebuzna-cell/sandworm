// You: a worm larva in the sand plankton, then a sandling, then a worm.
//
//   plankton – soak up sunlight at the surface and eat mineral grains. Little
//              makers eat surface plankton: burrow (Space) to hide.
//   maker    – eat plankton to grow, follow your moisture sense to a buried
//              water pocket and soak it up. Then you seal yourself in a cyst.
//   worm     – hatch as a 5 m sandworm. Your round mouth, lined with baleen,
//              is always open: swimming at the surface you filter-feed through
//              plankton-rich sand (a little slower); dive (Z) to travel fast and
//              hidden, and launch out of the sand (Space while deep). Water is poison. The sense arrow now points
//              to the richest plankton within the sense map's range.
import * as THREE from 'three';
import { surfaceInfo, toneAt, HALF, BASE, WIND } from './terrain.js';
import { food, minerals, plankton, graze, grazeWake, pocketsNear, pocketAt, groundAt, groundNormal } from './ecology.js';
import { larvaGeometry, critterMaterial, blobTexture } from './critters.js';
import { makerMesh, poseMaker } from './makers.js';
import { wormStorm } from './storm.js';
import { freshGenes, rollGenes, geneTint, traitK, genesText } from './genes.js';
import { SURF_CD, SURF_TOP, surfSpot, risePath, sinkPath, followPath, addQuick, dropQuick, surfSand, warnNear } from './gulp.js';
import { makeMouth, makeScarMaterial, MAX_SCARS, skinMat, skinA, skinB, skinGroove, skinHead, hideRough, hideRidge, hideRidgeTilt, ridgeFade, SideBerm } from './worms.js';

// The grub (first stage) hatches 2-4 cm long and becomes a sand trout at 25 cm.
const GRUB_START = [0.02, 0.04], GRUB_END = 0.25;
const HP_PER_LEVEL = 25;   // extra health for every level you gain as a worm
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const STAMINA = 1.4;      // how much stamina worms have (1.4 = 40% more than at first): surges and rides last this much longer
const LURK_PEEK = 0.35;   // how far the mouth rim pokes out of the sand while lurking (in body radii)
const angleTo = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
export const WORM_SENSE_SPAN = 2400;   // metres across the worm's sense map
const SUN = new THREE.Vector3(-0.55, 0.42, 0.72).normalize();
const UP = new THREE.Vector3(0, 1, 0), ZAXIS = new THREE.Vector3(0, 0, 1);
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), n3 = new THREE.Vector3(), Nv = new THREE.Vector3(), Bv = new THREE.Vector3();
const _cFlat = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); _cFlat.needsUpdate = true;
const CAMO_K = 8, _cv = new THREE.Vector3(), _cw = new THREE.Color(), _cg = new THREE.Color(), _cs = new THREE.Color();
const cCamoDark = new THREE.Color('#c46a35'), cCamoSand = new THREE.Color('#e38a4c'), cCamoLight = new THREE.Color('#f2a868'), cCamoShallow = new THREE.Color('#b0785a'), cCamoRock = new THREE.Color('#7a5a42');   // the ground's colours (chunks.js)
const cDust = new THREE.Color('#c99a6c'), cDustDark = new THREE.Color('#a8774c'), cWater = new THREE.Color('#9fc4d6'), cSpark = new THREE.Color('#ffd28a');

// Growth needed for the next metre: grows in step with your length, and since
// bigger worms also filter more, each level takes only a little longer than the last.
// A worm's "size" L sets its girth (L / 9 across) and drives speed, XP, fights
// and so on; its body is longer than that, so it isn't stubby: 5/3 L, so a
// newly hatched worm (size 0.6) is 1 m long, and size 3 is 5 m.
export const BODY = 5 / 3;
const GRAVITY = 9.8, THRUST = 0.3;
// Growth by level: you hatch 1 m long (size 0.6). Below 5 m (size 3) each
// level makes you about 31% longer, so you reach 5 m in six levels; from
// there each level adds one unit of size (1.7 m), as it always has.
export const HATCH_L = 0.6, SMALL_L = 3, SMALL_LEVELS = 6;
const SMALL_STEP = Math.pow(SMALL_L / HATCH_L, 1 / SMALL_LEVELS);
export const nextL = (L) => {
  if (L >= SMALL_L - 1e-4) return L + 1;
  const k = Math.round(Math.log(L / HATCH_L) / Math.log(SMALL_STEP)) + 1;
  return k >= SMALL_LEVELS ? SMALL_L : HATCH_L * Math.pow(SMALL_STEP, k);
};
export const levelSize = (level) => { let L = HATCH_L; for (let k = 1; k < level; k++) L = nextL(L); return L; };
export const TROUT_EATER_L = SMALL_L - 1e-4;   // from 5 m long you can eat sand trout
// Growth from eating: a quarter as much while you're under 100 m long (a slow
// start), then 80%.
export const foodK = (worm) => (worm && worm.len < 100 ? 0.25 : 0.8);
export const bodyLength = (L) => { const m = L * BODY; return m < 10 ? Math.round(m * 10) / 10 : Math.round(m); };
// Width of the open mouth (m): the inside of the rim when gaping to feed.
// The rim ring (radius 1, 0.13 thick) is scaled by 1.02 × the body radius (L / 18).
export const mouthWidth = (L) => 2 * 0.87 * 1.02 * (L / 18);
const fmtM = (m) => (m < 1 ? `${Math.round(m * 100)} cm` : m < 10 ? `${m.toFixed(1)} m` : `${Math.round(m)} m`);
export const mouthText = (L) => `mouth ${fmtM(mouthWidth(L))} wide`;
// Cruising speed (m/s) for a worm of size L: grows steadily while young, then
// more and more gently past about 50 m long (L = 30), so big worms don't race.
// Used for you and for rival worms alike.
const SPEED_KNEE = 30;
export const cruiseSpeed = (L) => L <= SPEED_KNEE ? 2.2 + L * 0.35
  : 2.2 + SPEED_KNEE * 0.35 + 0.7 * Math.sqrt(SPEED_KNEE) * (Math.sqrt(L) - Math.sqrt(SPEED_KNEE));
// XP to grow from size L to the next. At 5 m (L = 3) a level needs 240, and each
// level after needs 32 more than the one before (it was 80 more: 60% less).
// Below 5 m a level is a smaller step, so it costs less: in step with how fast
// a small worm filters plankton and how much it grows.
export const xpNeeded = (L) => L >= SMALL_L - 1e-4 ? Math.round(240 + 32 * (L - 3))
  : Math.max(8, Math.round(240 * Math.pow(L / 3, 0.8) * (nextL(L) - L)));
// XP worth n whole levels from size L (for big rewards).
export const xpForLevels = (L, n) => { let s = 0; for (let k = 0; k < n; k++) { s += xpNeeded(L); L = nextL(L); } return s; };
// The same for a part number of levels (2.5 levels: two levels and half the next).
export const xpForLevelsF = (L, n) => { const whole = Math.floor(n); let s = xpForLevels(L, whole); for (let k = 0; k < whole; k++) L = nextL(L); return s + (n - whole) * xpNeeded(L); };
// Which level a worm of size L is (1 at 1 m, 7 at 5 m, then one per unit of size).
export const levelOf = (L) => L >= SMALL_L - 1e-4 ? SMALL_LEVELS + 1 + Math.round(L - SMALL_L) : 1 + Math.round(Math.log(L / HATCH_L) / Math.log(SMALL_STEP));
export const RIVAL_LEVELS = 3, HARVESTER_LEVELS = 8;   // levels for driving off a rival / wrecking a harvester

// Catmull-Rom between b and c (a and d are the neighbours either side).
const _pa = new THREE.Vector3(), _pd = new THREE.Vector3();
function catmull1(a, b, c, d, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3);
}
function catmull(out, a, b, c, d, t) {
  const t2 = t * t, t3 = t2 * t;
  const f = (pa, pb, pc, pd) => 0.5 * (2 * pb + (pc - pa) * t + (2 * pa - 5 * pb + 4 * pc - pd) * t2 + (3 * pb - pa - 3 * pc + pd) * t3);
  return out.set(f(a.x, b.x, c.x, d.x), f(a.y, b.y, c.y, d.y), f(a.z, b.z, c.z, d.z));
}

// ---------------------------------------------------------------- small worm body
// The same follow-the-leader tube as the giants, at player scale, with the
// giants' round maw: a rim of crystal teeth and rings of baleen bristles that
// sieve plankton from the sand. It gapes a little wider when feeding or rearing.
const RINGS = 72, RAD = 22, HIST = 96;
const ghostMat = new THREE.MeshBasicMaterial({ color: '#ffe2bf', transparent: true, opacity: 0.28, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });

// Courtship poses (see mating.js), laid over the body after it follows its path.
// pose: { kind: 'dance' | 'mate', amt: 0 … 1 (how far into the pose), t (time), … }
//  dance: the front third curls up off the sand until the head points at the
//    sky, like a rearing cobra, swaying side to side, while the rest of the
//    body slithers in place. fx, fz: which way to lean (toward the partner).
//  mate: the front half of both worms winds round one another in a spiral
//    round a centre between them (cx, cy, cz), radius rr, turns, phi (where
//    round it this one starts), spin. The spiral keeps the body's true length
//    (its height follows from that); rise 1 … 0 slides it back down into the
//    sand through its foot, as if screwing down together.
// A pose with fade set lingers `hold` s (or until the worm moves), then eases
// out at `fade` per second. pose2, if set, is laid on top of pose (to blend one into the next).
const smooth01 = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
function applyPose(w, sp, P) {
  const a = P.amt, n = sp.length, s = w.len / (n - 1), R = w.R;
  const lerpTo = (p, x, y, z) => { p.x += (x - p.x) * a; p.y += (y - p.y) * a; p.z += (z - p.z) * a; };
  // Behind the part that rises, the body stays down under the sand (out of sight).
  const bury = (b, ramp = 5) => {
    for (let i = b + 1; i < n; i++) {
      const k = smooth01((i - b) / ramp), down = groundAt(sp[i].x, sp[i].z) - w.rad[i] * 1.6 - 0.3;
      if (sp[i].y > down) sp[i].y += (down - sp[i].y) * k * (P.bury ?? a);   // bury: how far down, if not with amt
    }
  };
  if (P.kind === 'dance') {
    // The front third rises out of the sand where the head is: it comes up
    // at a slant, stands straight, and the head bows forward toward the
    // partner, like a rearing cobra's. Everything behind it stays under the sand.
    const b = Math.round(0.3 * (n - 1));
    bury(b, 1);
    let fx = P.fx, fz = P.fz;
    if (fx === undefined) { fx = sp[0].x - sp[b].x; fz = sp[0].z - sp[b].z; const l = Math.hypot(fx, fz) || 1; fx /= l; fz /= l; }
    const th = (v) => Math.PI * (0.22 + 0.27 * smooth01(v / 0.55)) - smooth01((v - 0.72) / 0.28) * Math.PI * 0.3;
    // How far forward the column reaches, so its top stands over the head.
    let reach = 0;
    for (let i = b - 1; i >= 0; i--) reach += Math.cos(th((b - i) / b)) * s;
    const bx = sp[0].x - fx * reach, bz = sp[0].z - fz * reach;
    let x = bx, y = groundAt(bx, bz) - w.rad[b] * 1.2, z = bz;
    lerpTo(sp[b], x, y, z);
    for (let i = b - 1; i >= 0; i--) {
      const v = (b - i) / b, t = th(v);
      x += fx * Math.cos(t) * s; z += fz * Math.cos(t) * s; y += Math.sin(t) * s;
      const sw = Math.sin(P.t * 2.4 - v * 2.2) * R * 1.2 * v;  // swaying, most at the top
      lerpTo(sp[i], x + fz * sw, y, z - fx * sw);
    }
    // The column's foot moved (under the head, toward the partner): the body
    // behind follows it, so no segment stretches across the gap.
    for (let i = b + 1; i < n; i++) {
      const p = sp[i], q = sp[i - 1], dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz);
      if (d <= s) break;
      p.x = q.x + dx / d * s; p.z = q.z + dz / d * s;
    }
    bury(b, 1);
  } else if (P.kind === 'mate') {
    // Only the spiral shows: the rest of each body runs in to its foot under the sand.
    const b = Math.round(0.6 * (n - 1)), B = sp[b], v0 = 0.2;
    bury(b, 1);
    const ph0 = P.phi + P.spin, hx = P.cx + Math.cos(ph0) * P.rr, hz = P.cz + Math.sin(ph0) * P.rr, footY = P.cy - R * 1.3;   // the spiral starts down in the sand and rises out of it
    const under = (x, z, i) => groundAt(x, z) - w.rad[i] * 1.6 - 0.3;
    // The spiral holds the body's own length: as many turns as fit, and the height that leaves.
    // (Both worms share one spiral, Lsh long: a longer body's extra stays down the shaft.)
    const Lown = (1 - v0) * b * s, Lsp = P.Lsh ? Math.min(P.Lsh, Lown) : Lown, circ = Math.PI * 2 * P.rr;
    const turns = Math.min(P.turns, (Lsp * 0.8) / circ), H = Math.sqrt(Math.max(0, Lsp * Lsp - (turns * circ) ** 2));
    const drop = (1 - P.rise) * Lsp + (Lown - Lsp);   // how much of it is down in the sand, below the foot
    for (let i = b; i >= 0; i--) {
      const v = (b - i) / b;
      if (v < v0) {   // under the sand, in to below the foot of the spiral
        const k = smooth01(v / v0), x = B.x + (hx - B.x) * k, z = B.z + (hz - B.z) * k;
        lerpTo(sp[i], x, under(x, z, i) - k * Math.max(0, drop - w.rad[i] * 1.6), z);
      } else {
        const sg = ((v - v0) / (1 - v0)) * Lown - drop;   // distance up the spiral from its foot
        if (sg < 0) { lerpTo(sp[i], hx, footY + sg, hz); continue; }   // still down the shaft below the foot
        const q = sg / Lsp, ph = ph0 + q * turns * Math.PI * 2;
        lerpTo(sp[i], P.cx + Math.cos(ph) * P.rr, footY + q * H, P.cz + Math.sin(ph) * P.rr);
      }
    }
  }
}

export class SmallWorm {
  constructor(scene, L, x, y, z, yaw, oldPath = null, tint = null) {
    this.scene = scene;
    this.L = L; this.D = L / 9; this.R = this.D / 2;
    this.len = L * BODY;                       // body length: longer than the size, same girth
    this.ds = this.len / (HIST - 6);
    this.head = new THREE.Vector3(x, y, z);
    this.hist = [];
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    for (let k = 0; k < HIST; k++) {
      const d = (k + 1) * this.ds;
      if (oldPath) this.hist.push(oldPath(d));
      else {
        // A fresh body lies along the sand behind the head, at the head's depth.
        const px = x - fx * d, pz = z - fz * d;
        this.hist.push(new THREE.Vector3(px, groundAt(px, pz) + (y - groundAt(x, z)), pz));
      }
    }
    this.d0 = this.ds;
    // How far above or below the sand the head was at each point of its path:
    // each ring copies that as it passes the same spot, so the body dives and
    // comes up exactly where, and as steeply as, the head did.
    this.histO = this.hist.map((p) => p.y - groundAt(p.x, p.z));
    this.spine = Array.from({ length: RINGS }, () => new THREE.Vector3());
    this.berm = new SideBerm(scene, RINGS);   // sand banked against your sides at the surface

    const n = RINGS * (RAD + 1);
    this.bpos = new Float32Array(n * 3); this.bnor = new Float32Array(n * 3);
    const col = new Float32Array(n * 3), uv = new Float32Array(n * 2);
    this.rad = new Float32Array(RINGS);
    this.rough = new Float32Array(n); this.tilt = new Float32Array(n);
    const segLen = this.D * 0.5, c = new THREE.Color();
    for (let i = 0; i < RINGS; i++) {
      const u = i / (RINGS - 1), s = u * this.len, ph = (s / segLen) % 1, seg = Math.floor(s / segLen), fade = ridgeFade(u);
      const taper = i === RINGS - 1 ? 0 : 1 - 0.8 * THREE.MathUtils.smoothstep(u, 0.55, 1);
      this.rad[i] = this.R * taper * (0.94 + 0.09 * ph * ph) * (u < 0.02 ? 1.05 : 1);
      for (let j = 0; j <= RAD; j++) {
        const k = i * (RAD + 1) + j, top = Math.cos((j / RAD) * Math.PI * 2);
        c.copy(skinA).lerp(skinB, ((seg * 7919) % 13) / 13 * 0.8);
        c.lerp(skinGroove, Math.pow(1 - ph, 6) * 0.75);
        if (top > 0.3) c.lerp(cDust, (top - 0.3) * 0.3);
        c.lerp(cDust, Math.pow(Math.max(0, top), 16) * fade * 0.35);       // the ridge's crest, scoured pale
        if (u < 0.05) c.lerp(skinHead, 1 - u / 0.05);
        if (top < -0.2) c.multiplyScalar(0.86 + 0.14 * (top + 1) / 0.8);     // the belly, in shadow and less weathered
        const blot = Math.sin(i * 0.37 + j * 1.3) * Math.sin(i * 0.11 - j * 0.7);
        c.multiplyScalar(0.94 + 0.1 * blot * (top < 0 ? 1 + top * 0.7 : 1));   // weathering blotches, fainter underneath
        if (tint) { if (tint.isColor) c.multiply(tint); else { if (tint.mul) c.multiply(tint.mul); if (tint.to) c.lerp(tint.to, tint.k); } }   // tint: a Color, or genes.js geneTint
        col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
        uv[k * 2] = s / segLen; uv[k * 2 + 1] = (j / RAD) * 4;
        const ang = (j / RAD) * Math.PI * 2;
        this.rough[k] = (u < 0.02 ? 1 : hideRough(i, j % RAD, ph, top)) + hideRidge(ang, ph, fade);
        this.tilt[k] = hideRidgeTilt(ang, ph, fade);
      }
    }
    const idx = [];
    for (let i = 0; i < RINGS - 1; i++) for (let j = 0; j < RAD; j++) {
      const a = i * (RAD + 1) + j, b = a + RAD + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setIndex(idx);
    g.setAttribute('position', new THREE.BufferAttribute(this.bpos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(this.bnor, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    // Camouflage: keep the skin's light-and-dark pattern, and colour it like
    // the sand under the head, fading over a second or so as the sand changes.
    if (tint && tint.camo) {
      let mean = 0; const lum = new Float32Array(col.length / 3);
      for (let k = 0; k < lum.length; k++) { lum[k] = col[k * 3] * 0.3 + col[k * 3 + 1] * 0.55 + col[k * 3 + 2] * 0.15; mean += lum[k]; }
      mean /= lum.length;
      for (let k = 0; k < lum.length; k++) lum[k] = 1 + (lum[k] / mean - 1) * 0.35;
      this.camo = { lum, attr: g.getAttribute('color'), cur: null, t: 0, gain: Array.from({ length: CAMO_K }, () => new THREE.Color(1, 1, 1)), sampleT: 0 };
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    this.geo = g;
    this.body = new THREE.Mesh(g, skinMat);
    this.ghost = new THREE.Mesh(g, ghostMat);
    this.ghost.renderOrder = 20;
    for (const m of [this.body, this.ghost]) m.frustumCulled = false;

    // Mouth: the round maw, always open.
    this.mouth = new THREE.Group();
    this.maw = makeMouth();
    this.maw.scale.setScalar(this.R * 0.98);
    this.mouth.add(this.maw);
    this.flaps = this.maw.children.filter((c) => c.userData.flap);   // the three lips (worms.js)
    this.fold = 0; this.foldTo = 0;
    this.open = 0;
    scene.add(this.body, this.ghost, this.mouth);
  }

  dispose() {
    if (this.camo && this.camo.pbo && this.camo.gl) { this.camo.gl.deleteBuffer(this.camo.pbo); if (this.camo.job && this.camo.job.sync) this.camo.gl.deleteSync(this.camo.job.sync); }
    this.scene.remove(this.body, this.ghost, this.mouth);
    this.geo.dispose();
    if (this.berm) this.berm.dispose();
    // (the mouth's geometry is shared by every worm: leave it)
  }

  // The head's height above the sand, s metres back along its path (a smooth curve too).
  sampleO(s, headO) {
    const d0 = this.d0, O = this.histO;
    if (s <= d0) return d0 > 1e-6 ? catmull1(2 * headO - O[0], headO, O[0], O[1], s / d0) : headO;
    const k = (s - d0) / this.ds, j = Math.floor(k);
    if (j + 1 >= HIST) return O[HIST - 1];
    return catmull1(j === 0 ? headO : O[j - 1], O[j], O[j + 1], j + 2 < HIST ? O[j + 2] : 2 * O[j + 1] - O[j], k - j);
  }

  // A point s metres back along the path the head took. The path is a smooth
  // curve through the recorded points (Catmull-Rom), so the body bends
  // smoothly instead of in straight pieces with corners.
  samplePath(s, out) {
    const d0 = this.d0, H = this.hist;
    if (s <= d0) {
      if (d0 < 1e-6) return out.copy(this.head);
      const t = s / d0, b = this.head, c = H[0];
      _pa.subVectors(b, c).add(b);                         // before the head: carry on straight
      return catmull(out, _pa, b, c, H[1], t);
    }
    const k = (s - d0) / this.ds, j = Math.floor(k);
    if (j + 1 >= HIST) {
      // Past the recorded path: carry on straight.
      const a = H[HIST - 2], b = H[HIST - 1];
      return out.subVectors(b, a).setLength(s - d0 - (HIST - 1) * this.ds).add(b);
    }
    const a = j === 0 ? this.head : H[j - 1];
    const d = j + 2 < HIST ? H[j + 2] : _pd.subVectors(H[j + 1], H[j]).add(H[j + 1]);
    return catmull(out, a, H[j], H[j + 1], d, k - j);
  }

  advance() {
    while (this.head.distanceTo(this.hist[0]) >= this.ds) {
      const p = this.hist.pop();
      p.subVectors(this.head, this.hist[0]).setLength(this.ds).add(this.hist[0]);
      this.hist.unshift(p);
      this.histO.pop(); this.histO.unshift(p.y - groundAt(p.x, p.z));
    }
    this.d0 = this.head.distanceTo(this.hist[0]);
  }

  // Camouflage (genes.js 'camo'): the sand's colour here, as the ground is
  // painted (chunks.js), and the skin fades toward it.
  camoStep(dt) {
    const m = this.camo, h = this.head;
    if ((m.t -= dt || 0) > 0 && m.cur) return;
    m.t = 0.15;
    const info = surfaceInfo(h.x, h.z), tone = toneAt(h.x, h.z), d = info.depth;
    const want = tone < 0.5 ? cCamoDark.clone().lerp(cCamoSand, tone * 2) : cCamoSand.clone().lerp(cCamoLight, (tone - 0.5) * 2);
    if (d < 16) want.lerp(cCamoShallow, (1 - d / 16) * 0.35);
    if (info.rock) want.lerp(cCamoRock, 0.8);
    if (!m.cur) m.cur = want; else m.cur.lerp(want, 0.18);
    this.camoPaint();
  }
  camoPaint() {
    // No striped hide texture on a camouflaged worm (its bumps still show):
    // its own copy of the material, so other worms keep theirs.
    let mat = this.body.material;
    if (mat.map !== _cFlat) { if (mat === skinMat) mat = this.body.material = skinMat.clone(); mat.map = _cFlat; mat.needsUpdate = true; }
    const m = this.camo, a = m.attr.array, L = m.lum, c = m.cur, G = m.gain, per = RAD + 1;
    for (let k = 0; k < L.length; k++) {
      const f = Math.floor(k / per) / (RINGS - 1) * (CAMO_K - 1), j = Math.min(CAMO_K - 2, Math.floor(f)), t = f - j, g0 = G[j], g1 = G[j + 1];
      a[k * 3] = c.r * L[k] * (g0.r + (g1.r - g0.r) * t); a[k * 3 + 1] = c.g * L[k] * (g0.g + (g1.g - g0.g) * t); a[k * 3 + 2] = c.b * L[k] * (g0.b + (g1.b - g0.b) * t);
    }
    m.attr.needsUpdate = true;
  }
  // Your camouflage looks at the frame just drawn (main.js calls this right
  // after rendering): along the body it compares how the worm came out on
  // screen with the sand beside it, and nudges each part's colour until they
  // match, light, shadow and all (user, 2026-12-18: it didn't change enough).
  camoSample(renderer, camera, dt) {
    const m = this.camo;
    if (!m || !m.cur) return;
    const gl = renderer.getContext();
    // The pixels are copied on the graphics card and read back a frame or two
    // later, so the game never waits for them (WebGL 2; else read at once).
    if (m.job) {
      const J = m.job;
      if (J.sync && gl.getSyncParameter(J.sync, gl.SYNC_STATUS) !== gl.SIGNALED) return;
      if (J.sync) {
        gl.deleteSync(J.sync);
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, m.pbo); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, m.buf); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      }
      m.job = null;
      this.camoApply(J.list, m.buf);
    }
    if ((m.sampleT -= dt) > 0) return;
    m.sampleT = 0.2;
    const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, sp = this.spine;
    const gl2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
    if (!m.buf) { m.buf = new Uint8Array(CAMO_K * 3 * 100); if (gl2) { m.pbo = gl.createBuffer(); m.gl = gl; gl.bindBuffer(gl.PIXEL_PACK_BUFFER, m.pbo); gl.bufferData(gl.PIXEL_PACK_BUFFER, m.buf.byteLength, gl.STREAM_READ); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); } }
    const list = [];
    let slot = 0;
    const read = (x, y, z) => {
      _cv.set(x, y, z).project(camera);
      if (_cv.z > 1 || Math.abs(_cv.x) > 0.97 || Math.abs(_cv.y) > 0.97) return -1;
      const o = slot++ * 100, X = Math.round((_cv.x + 1) / 2 * W) - 2, Y = Math.round((_cv.y + 1) / 2 * H) - 2;
      if (gl2) gl.readPixels(X, Y, 5, 5, gl.RGBA, gl.UNSIGNED_BYTE, o);
      else gl.readPixels(X, Y, 5, 5, gl.RGBA, gl.UNSIGNED_BYTE, m.buf.subarray(o, o + 100));
      return o;
    };
    if (gl2) gl.bindBuffer(gl.PIXEL_PACK_BUFFER, m.pbo);
    for (let s = 0; s < CAMO_K; s++) {
      const i = Math.round((0.06 + 0.88 * s / (CAMO_K - 1)) * (RINGS - 2)), p = sp[i], q = sp[i + 1], R = this.rad[i] || this.R;
      const top = p.y + R * 0.85;
      if (top < groundAt(p.x, p.z) + 0.2) continue;   // under the sand here: nothing to match
      let dx = q.x - p.x, dz = q.z - p.z; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
      const w = read(p.x, top, p.z);
      if (w < 0) continue;
      const gr = [];
      for (const side of [-1, 1]) {
        const off = R * 4 + 4, gx = p.x - dz * side * off, gz = p.z + dx * side * off;   // clear of its shadow and the sand banked at its sides
        const o = read(gx, groundAt(gx, gz) + 0.3, gz);
        if (o >= 0) gr.push(o);
      }
      list.push({ s, w, gr });
    }
    if (gl2) { gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); m.job = { list, sync: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) }; gl.flush(); }
    else this.camoApply(list, m.buf);
  }
  camoApply(list, buf) {
    const m = this.camo;
    const lin = (b) => { const v = b / 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    const avg = (o, out) => { let r = 0, g = 0, b = 0; for (let k = o; k < o + 100; k += 4) { r += lin(buf[k]); g += lin(buf[k + 1]); b += lin(buf[k + 2]); } return out.setRGB(r / 25, g / 25, b / 25); };
    for (const e of list) {
      if (!e.gr.length) continue;
      avg(e.w, _cw); _cg.setRGB(0, 0, 0);
      for (const o of e.gr) _cg.add(avg(o, _cs));
      _cg.multiplyScalar(1 / e.gr.length);
      const g = m.gain[e.s]; m.seen = m.seen || []; m.seen[e.s] = true;
      for (const ch of ['r', 'g', 'b']) {
        const r = Math.min(1.6, Math.max(0.6, (_cg[ch] + 0.002) / (_cw[ch] + 0.002)));
        g[ch] = Math.min(3, Math.max(0.25, g[ch] * Math.pow(r, 0.35)));
      }
    }
    // Parts it couldn't see (the tail, down in the sand) take their neighbour's colour.
    if (m.seen) {
      const first = m.seen.findIndex(Boolean);
      for (let s = first + 1; first >= 0 && s < CAMO_K; s++) if (!m.seen[s]) m.gain[s].copy(m.gain[s - 1]);
      for (let s = first - 1; s >= 0; s--) m.gain[s].copy(m.gain[s + 1]);
    }
    this.camoPaint();
  }

  // rear: 0 … 1 lifts the front third of the body clear of the sand (threat display, lunge).
  updateMesh(yaw, deep, open, dt, rear = 0) {
    if (this.camo) this.camoStep(dt);
    const sp = this.spine;
    // Each ring follows the path the head took. Where the head was riding the
    // surface, the ring settles onto the sand there (back showing); where the
    // head went down or up, the ring follows it, so the body dives and comes
    // up behind the head, one ring after another.
    const R = this.R, headO = this.head.y - groundAt(this.head.x, this.head.z);
    for (let i = 0; i < RINGS; i++) {
      const s = (i / (RINGS - 1)) * this.len;
      this.samplePath(s, sp[i]);
      const off = this.sampleO(s, headO);
      // Near the surface the ring hugs the sand's exact shape, and the thinner
      // rings toward the tail sit a little higher so their backs show too.
      // Deeper down (or up in the air) it simply follows the head's smooth path.
      const atSurface = 1 - THREE.MathUtils.smoothstep(Math.abs(off + R * 0.3), 0, R * 1.2 + 0.2);
      if (atSurface > 0) sp[i].y += atSurface * (groundAt(sp[i].x, sp[i].z) + off - sp[i].y + 0.3 * (R - this.rad[i]));
      if (rear > 0) {
        const u = i / (RINGS - 1) / 0.3;   // the front 30% of the body lifts
        if (u < 1) sp[i].y += rear * this.L * 0.2 * (1 - u) * (1 - u);
      }
    }
    // Being swallowed (see rivals.js): the part still outside thrashes, a wave
    // whipping side to side down to the tail and lifting it off the sand.
    // thrash: { from (metres from the head already inside), t (time), amp }
    if (this.thrash) {
      const th = this.thrash, lam = Math.max(this.len * 0.45, R * 6), side = [];
      for (let i = 0; i < RINGS; i++) {
        const a = sp[Math.max(0, i - 1)], b = sp[Math.min(RINGS - 1, i + 1)];
        let tx = a.x - b.x, tz = a.z - b.z; const tl = Math.hypot(tx, tz) || 1;
        side.push(-tz / tl, tx / tl);
      }
      for (let i = 0; i < RINGS; i++) {
        const s = (i / (RINGS - 1)) * this.len;
        if (s <= th.from) continue;
        const env = THREE.MathUtils.smoothstep(s, th.from, th.from + R * 5) * (0.6 + 0.4 * (s / this.len));
        const wv = Math.sin(((s - th.from) / lam) * Math.PI * 2 - th.t * 11);
        const amp = th.amp * R * env;
        sp[i].x += side[i * 2] * wv * amp; sp[i].z += side[i * 2 + 1] * wv * amp;
        sp[i].y += Math.max(0, Math.sin(((s - th.from) / lam) * Math.PI * 2 - th.t * 11 + 1.3)) * amp * 0.35;
      }
    }
    // A thick body bridges sharp creases in the sand (dune crests) instead of
    // folding into them: soften the heights along it a little (about one
    // body-width; the head itself stays put).
    for (let pass = 0; pass < 2; pass++) {
      let prev = sp[0].y;
      for (let i = 1; i < RINGS - 1; i++) { const cur = sp[i].y; sp[i].y = (prev + 2 * cur + sp[i + 1].y) * 0.25; prev = cur; }
    }
    const pz = this.pose;
    if (pz && pz.fade) {
      // A lingering pose: it eases out once the worm moves off (or after a while).
      const moved = this._ph ? Math.hypot(this.head.x - this._ph.x, this.head.z - this._ph.z) : 0;
      pz.hold = (pz.hold || 0) - dt;
      if (pz.hold <= 0 || moved > dt * (R * 0.6 + 0.5)) pz.going = true;
      if (pz.going) pz.amt -= dt * pz.fade;
      if (pz.amt <= 0) this.pose = null;
    }
    this._ph = (this._ph || new THREE.Vector3()).copy(this.head);
    if (this.pose && this.pose.amt > 0.001) applyPose(this, sp, this.pose);
    if (this.pose2 && this.pose2.amt > 0.001) applyPose(this, sp, this.pose2);
    Nv.copy(UP);
    for (let i = 0; i < RINGS; i++) {
      const T = v1.subVectors(sp[Math.max(i - 1, 0)], sp[Math.min(i + 1, RINGS - 1)]);
      if (T.lengthSq() < 1e-10) T.set(Math.sin(yaw), 0, Math.cos(yaw)); else T.normalize();
      Nv.addScaledVector(T, -Nv.dot(T));
      if (Nv.lengthSq() < 1e-6) Nv.set(1, 0, 0).addScaledVector(T, -T.x);
      Nv.normalize();
      Bv.crossVectors(T, Nv);
      let r = this.rad[i], lift = 0; const p = sp[i];
      // A swallowed worm: a lump travelling down the body, swelling it and
      // pushing that part up out of the sand.
      if (this.bulge && this.bulge.amt > 0) {
        const b = this.bulge.amt * Math.exp(-((((i / (RINGS - 1)) - this.bulge.u) / 0.07) ** 2));
        lift = r * b * 0.9; r *= 1 + b;
      }
      for (let j = 0; j <= RAD; j++) {
        const a = (j / RAD) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        const nx = c * Nv.x + s * Bv.x, ny = c * Nv.y + s * Bv.y, nz = c * Nv.z + s * Bv.z;
        const kk = i * (RAD + 1) + j, k = kk * 3, rr = r * this.rough[kk];
        this.bpos[k] = p.x + nx * rr; this.bpos[k + 1] = p.y + lift + ny * rr; this.bpos[k + 2] = p.z + nz * rr;
        // the ridge's flanks face a little sideways, so light picks it out
        const tl = this.tilt[kk], mx = nx + tl * (c * Bv.x - s * Nv.x), my = ny + tl * (c * Bv.y - s * Nv.y), mz = nz + tl * (c * Bv.z - s * Nv.z);
        const ml = 1 / Math.hypot(mx, my, mz);
        this.bnor[k] = mx * ml; this.bnor[k + 1] = my * ml; this.bnor[k + 2] = mz * ml;
      }
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.normal.needsUpdate = true;
    this.geo.computeBoundingSphere();

    const snap = open > 1.2 || this.open > 1.2 ? 12 : 3;   // biting: the jaws snap open and shut fast
    this.open += clamp(open - this.open, -snap * dt, snap * dt);
    this.mouth.position.copy(sp[0]);
    v2.subVectors(sp[0], sp[3]).normalize();
    this.mouth.quaternion.setFromUnitVectors(ZAXIS, v2);
    // Gaping: the rim stretches a little wider and the bristles fan out.
    const gape = this.R * (0.9 + 0.12 * this.open);
    this.maw.scale.set(gape, gape, this.R * (0.98 - 0.15 * Math.min(1, this.open)));
    // The three lips fold in over the mouth (a surface gulp: gulp.js), or back out of the way.
    if (this.flaps && this.flaps.length) {
      this.fold += clamp((this.foldTo || 0) - this.fold, -2.2 * (dt || 0), 2.2 * (dt || 0));
      // (two shapes: standing up off the rim half way, then folded shut over the mouth)
      const k = this.fold, a = k < 0.5 ? k * 2 : 2 - k * 2, b = k < 0.5 ? 0 : k * 2 - 1;
      for (const f of this.flaps) {
        f.visible = k > 0.01;
        const m = f.morphTargetInfluences;
        if (m) { m[0] = a; if (m.length > 1) m[1] = b; }
      }
    }
    // The see-through outline shows once your head is under the sand.
    this.ghost.visible = deep && this.head.y + this.R * 0.5 < groundAt(this.head.x, this.head.z);
  }
}

// ---------------------------------------------------------------- player
// Scars from a fight (you, or a wild worm: rivals.js), for the winner only
// (callers see to that): one scar, and only if the win cost it at least a
// quarter of its health, on one of the places it was hit (the harder the blow,
// the likelier) (user, 2026-12-18). A log with no blows in it (escaping a
// giant's throat) goes by the health it cost. Adds them to `list`, returns how many.
export function rollScars(list, log, maxHp) {
  const f = log.taken / maxHp;
  if (log.hits.length) {
    if (f < 0.25) return 0;
    let t = Math.random() * log.hits.reduce((s, h) => s + h.n, 0), h = log.hits[0];
    for (const q of log.hits) { t -= q.n; if (t <= 0) { h = q; break; } }
    list.push(oneScar(clamp(h.u, 0.04, 0.9), h.ang + rnd(-0.25, 0.25), log.rivalR * rnd(0.9, 1.6) * (h.n / maxHp > 0.12 ? 1.2 : 1), h.n / maxHp > 0.12, 0));
    while (list.length > MAX_SCARS) list.shift();
    return 1;
  }
  const n = f < 0.15 ? 0 : f < 0.35 ? 1 : f < 0.6 ? 2 : 3;
  const hits = log.hits.slice().sort((a, b) => b.n - a.n);
  for (let k = 0; k < n; k++) {
    const h = hits[k % Math.max(1, hits.length)] || { u: rnd(0.08, 0.6), ang: rnd(-1.2, 1.2), n: 1 };
    const big = h.n / maxHp > 0.12;
    list.push(oneScar(clamp(h.u + (k >= hits.length ? rnd(-0.06, 0.06) : 0), 0.04, 0.9), h.ang + rnd(-0.25, 0.25), log.rivalR * rnd(0.9, 1.6) * (big ? 1.2 : 1), big, 0));
  }
  while (list.length > MAX_SCARS) list.shift();   // the oldest heal over
  return n;
}
// u: 0 head … 1 tail; ang round the body (0 on top); size in metres (the
// biter's bite); type 0 cracked plate, 1 plates torn off, 2 raking slashes, 3 one long gash.
export function oneScar(u, ang, size, big, age) {
  const r = Math.random();
  return { u, ang, size, type: big ? (r < 0.4 ? 1 : r < 0.7 ? 3 : 2) : (r < 0.35 ? 0 : r < 0.75 ? 2 : 3), age, seed: Math.random() * 0.99 };
}
// Draw o.scars on o.worm's hide (o: you, or a wild worm).
export function paintScars(o) {
  const w = o.worm;
  if (!w) return;
  if (!o.scarMat) o.scarMat = makeScarMaterial();
  const u = o.scarMat.uniforms;
  w.body.material = o.scarMat.material;
  u.uLen.value = w.len; u.uSeg.value = w.D * 0.5; u.uRad.value = w.R;
  const list = o.scars || [];
  for (let i = 0; i < MAX_SCARS; i++) {
    const s = list[i];
    if (s) u.uScars.value[i].set(s.u, s.ang, s.size, s.type + s.seed); else u.uScars.value[i].set(0, 0, 0, 0);
    u.uScarAge.value[i] = s ? Math.min(1, (s.age || 0) / 600) : 0;
  }
}

export class Player {
  constructor(world, swarm, grains, flocks) {
    this.world = world; this.swarm = swarm; this.grains = grains; this.flocks = flocks;
    const scene = world.scene;

    // Plankton body + soft halo so you can find yourself among the others.
    this.larva = new THREE.Mesh(larvaGeometry(), critterMaterial('#ff9a4a', 0.35));
    this.larva.frustumCulled = false;
    this.halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: blobTexture('rgba(255,236,200,0.9)', 'rgba(255,220,170,0.25)'), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }));
    this.halo.renderOrder = 3;
    this.makerMesh = makerMesh(1);
    this.makerMesh.count = 1;
    this.makerMesh.setColorAt(0, new THREE.Color('#d8c0a8'));
    const mg = new THREE.SphereGeometry(1, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2), mp = mg.attributes.position;
    for (let i = 0; i < mp.count; i++) {
      const x = mp.getX(i), y = mp.getY(i), z = mp.getZ(i), k = 1 + 0.08 * Math.sin(x * 9 + z * 4) * Math.sin(z * 7 - y * 5) + 0.05 * Math.sin(x * 23 + z * 19);
      mp.setXYZ(i, x * k, y * k, z * k);
    }
    mg.computeVertexNormals();
    this.mound = new THREE.Mesh(mg, new THREE.MeshStandardMaterial({ color: '#d9935c', roughness: 1, flatShading: true }));
    scene.add(this.larva, this.halo, this.makerMesh, this.mound);
    this.worm = null;

    this.x = 0; this.z = 0; this.y = 0; this.yaw = 0; this.speed = 0; this._vel = new THREE.Vector3();
    this.stamina = 1;
    this.msg = ''; this.msgT = 0; this.msgs = [];
    this.deaths = 0;
    this.genes = freshGenes();   // your shade, mutation and traits (genes.js)
    this.sense = null;       // { x, z, label } — where the sense arrow points
    this.placed = false;
    this.setStage('plankton');
  }

  // Messages stack: the newest on top, older ones pushed down below it and
  // faded (main.js), each staying its own time (+3 s, so there's time to read).
  // The same message again (or a running one, like a count) just replaces the top one.
  say(text, time = 4) {
    const t = time + 3, list = this.msgs || (this.msgs = []), top = list[0];
    if (top && (top.text === text || top.text.slice(0, 14) === String(text).slice(0, 14))) { top.text = text; top.t = Math.max(top.t, t); }
    else { list.unshift({ text, t }); if (list.length > 3) list.length = 3; }
    this.msg = text; this.msgT = list[0].t;
  }

  setStage(s) {
    this.stage = s;
    this.lurk = null; this.trappedIn = null; this.digS = null;
    this.larva.visible = s === 'plankton' || s === 'morph';
    this.halo.visible = s === 'plankton' || s === 'maker' || s === 'morph';
    this.makerMesh.visible = s === 'maker' || s === 'cyst';
    this.mound.visible = s === 'cyst';
    if (s === 'plankton') { this.growth = 0; this.buried = false; this.size0 = rnd(GRUB_START[0], GRUB_START[1]); this.size = this.size0; }
    if (s === 'maker') { this.fed = 0; this.water = 0; this.size = GRUB_END; this.buried = false; }
    if (s === 'worm') { this.level = this.level || 1; this.xp = 0; this.hp = this.maxHp; this.deep = false; this.feeding = false; this.sense = null; this.senseT = 0; this.wormTime = 0; this.richTime = 0; this.air = false; this.vy = 0; }
  }

  // Somewhere good to begin: rich sand with a water pocket a few hundred metres off.
  findStart() {
    let best = null, bs = -1;
    for (let t = 0; t < 500 && bs < 1.5; t++) {
      const a = Math.random() * Math.PI * 2, d = rnd(3500, 12000);
      const x = BASE.x + Math.cos(a) * d, z = BASE.z + Math.sin(a) * d;
      if (Math.abs(x) > HALF - 2000 || Math.abs(z) > HALF - 2000) continue;
      const info = surfaceInfo(x, z);
      if (info.rock || info.depth < 15) continue;
      const p = plankton(x, z, info), m = minerals(x, z, info);
      if (p < 0.45 || m < 0.35) continue;
      const ps = pocketsNear(x, z, 420).filter((q) => Math.hypot(q.x - x, q.z - z) > 140);
      if (!ps.length) continue;
      const s = p + m;
      if (s > bs) { bs = s; best = { x, z }; }
    }
    return best || { x: BASE.x + 5000, z: BASE.z };
  }

  place() {
    const s = this.findStart();
    this.x = s.x; this.z = s.z; this.yaw = Math.random() * 6.28;
    this.y = groundAt(this.x, this.z);
    this.placed = true;   // (a new game says hello in main.js; a loaded save says welcome back in save.js)
  }

  focus() {
    if (this.gulped) { const h = this.gulped.g.head; return v1.set(h.x, Math.max(h.y, groundAt(h.x, h.z)), h.z); }
    if (this.stage === 'worm' && this.worm) {
      // In a launch the camera rises only half as high as your head, so it doesn't bob.
      const h = this.worm.head, gy = groundAt(h.x, h.z);
      return v1.set(h.x, h.y > gy ? gy + (h.y - gy) * 0.5 : gy, h.z);
    }
    return v1.set(this.x, this.y, this.z);
  }
  get removed() { return false; }

  // Camera zoom limits for the current body size.
  camRange() {
    if (this.stage === 'plankton' || this.stage === 'morph') return { min: Math.max(0.12, this.size * 3), max: 14, def: Math.max(0.3, this.size * 10) };
    if (this.stage === 'maker' || this.stage === 'cyst') return { min: 1.0, max: 30, def: 3.6 };
    const L = this.worm ? this.worm.L : 3;
    return { min: Math.max(Math.min(1.2, L * 0.8), L * 0.5), max: L * 14 + 60, def: L * BODY * 1.1 + 3 * Math.min(1, L / 3) };
  }
  swarmRadius() {
    if (this.stage === 'plankton' || this.stage === 'morph') return 12;
    if (this.stage === 'maker' || this.stage === 'cyst') return 22;
    return clamp((this.worm ? this.worm.L : 3) * 5 + 15, 25, 80);
  }

  // Steering from camera-relative input. Returns the wanted heading and throttle 0..1.
  // While you drag the camera (two-finger drag), you turn to face where it looks:
  // W swims forward, W+A / W+D bear left or right, S stops.
  // A and D always turn you to *your* left and right; W swims forward; S turns
  // you round to swim toward the camera. While you drag the camera you face
  // where it looks, so A/D then bear left/right of the camera's forward.
  steer(input, camYaw) {
    // Roblox-style controls (pause menu): the keys give a direction on screen,
    // and you swim round to it at your usual turning speed (user, 2026-12-21).
    if (input.dirYaw != null) return { yaw: input.dirYaw, throttle: 1 };
    if (input.f < 0) return { yaw: camYaw - input.r * 0.6, throttle: -input.f };   // camYaw points from you to the camera
    const base = input.look ? camYaw + Math.PI : this.yaw;   // camera forward, or your own heading
    const yaw = base - input.r * (input.look ? 0.6 : 1.2);   // yaw decreases to the right
    const throttle = input.f > 0 ? input.f : input.r ? 0.35 : 0;
    return { yaw, throttle };
  }

  // Wild giants filter-feed through the sand: anything small near the mouth is gone.
  giantNear(x, y, z, extra) {
    // While you're a worm, the giants live as rival worms: one much bigger than you can swallow you whole.
    for (const r of (this.world.rivals && this.world.rivals.list) || []) {
      if (!r.giant || r.removed || ['eaten', 'beaten'].includes(r.state) || !!r.isDeep !== !!this.deep) continue;
      const dx = r.head.x - x, dz = r.head.z - z;
      if (dx * dx + dz * dz < (r.R * 1.1 + extra) ** 2 && Math.abs(r.head.y - y) < r.R * 1.5 + 10) return { D: r.R * 2, twin: r };
    }
    for (const w of this.world.worms.list) {
      if (w.dormant) continue;
      if (w.state === 'deep' && !(this.stage === 'worm' && this.deep)) continue;
      const dx = w.head.x - x, dz = w.head.z - z;
      if (dx * dx + dz * dz < (w.R * 1.1 + extra) ** 2 && Math.abs(w.head.y - y) < w.R * 1.5 + 10) return w;
    }
    return null;
  }
  tremorNear(r) {
    let best = null, bd = r;
    for (const w of this.world.worms.list) {
      if (w.state === 'deep' || w.dormant) continue;
      const d = Math.hypot(w.head.x - this.x, w.head.z - this.z);
      if (d < bd) { bd = d; best = w; }
    }
    // A giant living as a wild worm (rivals.js r.giant, while you're a grown
    // worm) is felt the same way, unless it's deep (user, 2026-12-21).
    const mgr = this.world.rivals;
    if (mgr) for (const g of mgr.list) {
      if (!g.giant || g.removed || g.deep || !g.worm) continue;
      const d = Math.hypot(g.head.x - this.x, g.head.z - this.z);
      if (d < bd) { bd = d; best = g; }
    }
    return best ? { w: best, d: bd } : null;
  }

  die(text) {
    if (this.dead) return;
    this.deaths++;
    if (this.surf) this.endSurf();
    if (this.ridden) this.ridden.end(false);
    this.exhaustT = 0;
    const brood = this.world.brood, kids = brood ? brood.young.length : 0;
    this.say(text, 6);
    this.dancing = false;
    const P = this.world.sand;
    for (let k = 0; k < 20; k++) P.emit(this.x + rnd(-0.3, 0.3), this.y + 0.05, this.z + rnd(-0.3, 0.3), rnd(-0.6, 0.6), rnd(0.3, 1.2), rnd(-0.6, 0.6), rnd(0.8, 1.6), 0.05, 0.3, 0.6, cDust, 2, -2);
    // One of your brood carries on nearby.
    if (this.stage !== 'worm') {
      const p = this.safeSpotNear(this.x, this.z, 3, 8, 1, this.stage === 'maker');
      this.x = p.x; this.z = p.z;
    }
    if (this.stage === 'plankton') { this.growth *= 0.5; this.buried = false; }
    if (this.stage === 'maker') { this.fed *= 0.5; this.water *= 0.5; }
    if (this.stage === 'worm') {
      this.xp = 0; this.hp = this.maxHp;
      const p = this.safeSpotNear(this.worm.head.x, this.worm.head.z, 60, 250);
      this.rebuildWorm(this.worm.L, p.x, p.z);
    }
  }

  // A real death (as a worm: gunfire, ornithopters, rockets, charges, water,
  // spears): no respawn. The worm lies where it fell and the death screen
  // (main.js) offers carrying on as one of your young, or the home screen.
  perish(cause) {
    if (this.dead) return;
    this.dead = true; this.deadCause = cause; this.hp = 0;
    this.deaths++;
    if (this.surf) this.endSurf();
    if (this.ridden) this.ridden.end(false);
    this.exhaustT = 0; this.dancing = false;
    const P = this.world.sand;
    for (let k = 0; k < 20; k++) P.emit(this.x + rnd(-0.3, 0.3), this.y + 0.05, this.z + rnd(-0.3, 0.3), rnd(-0.6, 0.6), rnd(0.3, 1.2), rnd(-0.6, 0.6), rnd(0.8, 1.6), 0.05, 0.3, 0.6, cDust, 2, -2);
    if (this.world.onDeath) this.world.onDeath(cause);
  }

  // Swallowed by a giant (one more than 3 times as thick as you). You have a
  // few seconds inside to tear free: mash Shift (surge) and A / D (thrash).
  // The bigger it is next to you, the harder. Break free: half your health
  // gone and deep scars, but you keep your size. Fail: digested down to half
  // your length.
  startGulp(giant) {
    const g = giant.twin || giant, ratio = giant.D / this.worm.D;
    this.gulped = { g, ratio, word: giant.word || 'giant', t: 0, dur: 6.5, power: 0, need: clamp(15 + (ratio - 3) * 14, 15, 150), sprint: false, side: 0 };
    this.speed = 0; this.dancing = false; this.lurk = null; this.lurkPath = null;
    if (this.ridden) this.ridden.end(false);
    for (const m of [this.worm.body, this.worm.ghost, this.worm.mouth]) if (m) m.visible = false;
    this.shake = 1;
    if (this.world.sfx) this.world.sfx.play('gulp', 1);
  }
  updateGulped(dt, input) {
    const G = this.gulped;
    G.t += dt;
    // Each fresh press counts: Shift, and A / D in turn.
    if (input.sprint && !G.sprint) G.power += 1;
    G.sprint = !!input.sprint;
    const side = Math.sign(input.r || 0);
    if (side && side !== G.side) { G.power += 1; G.side = side; }   // A, D, A, D… (holding one gets you nothing more)
    G.power = Math.max(0, G.power - dt * 1.2);
    const p = Math.min(1, G.power / G.need), left = Math.max(0, G.dur - G.t);
    this.veil = Math.min(0.9, G.t * 3);
    const bar = '█'.repeat(Math.round(p * 20)) + '░'.repeat(20 - Math.round(p * 20));
    this.veilText = `SWALLOWED BY A ${(G.word || 'giant').toUpperCase()} ${G.ratio.toFixed(1)}× YOUR SIZE!\nMash Shift and A / D to tear your way out\n${bar}  ${Math.round(p * 100)}%\n${left.toFixed(1)} s`;
    this.shake = 0.4 + 0.6 * p;
    if (G.power >= G.need) { this.endGulp(true); return; }
    if (G.t >= G.dur) this.endGulp(false);
  }
  heShe(g) { return g.sex === 'F' ? 'she' : g.sex === 'M' ? 'he' : 'it'; }
  // How much faster you grow here: your own land (lands.js), a spice bloom (events.js).
  groundBoost() { const W = this.world; return (W.lands ? W.lands.boost() : 1) * (W.events ? W.events.boost(this.x, this.z) : 1); }
  endGulp(free) {
    const G = this.gulped, h = G.g.head, L = this.worm.L;
    this.gulped = null; this.veil = 0.9; this.veilText = ''; this.gulpCD = 12; this.shake = 1;
    for (const m of [this.worm.body, this.worm.ghost, this.worm.mouth]) if (m) m.visible = true;
    if (free) {
      // Out through the side of its mouth, torn up.
      const a = Math.random() * Math.PI * 2, gR = (G.g.R || 10);
      const p = this.safeSpotNear(h.x + Math.cos(a) * (gR * 2 + L * 0.3), h.z + Math.sin(a) * (gR * 2 + L * 0.3), 0, L * 0.5);
      this.yaw = a + Math.PI / 2;
      this.rebuildWorm(L, p.x, p.z);
      this.deep = false; this.hp = Math.max(1, this.hp - this.maxHp * 0.5); this.healWait = 8;
      const n = this.addScars({ taken: this.maxHp, hits: [], rivalR: gR * 0.35 });
      this.say(`You tore your way out of the ${G.word || 'giant'}'s throat! It cost you half your health (${n} deep scars once you heal), but you're still ${bodyLength(L)} m long. Get away before ${this.heShe(G.g)} turns!`, 8);
      return;
    }
    // Digested: down to the level at half your length.
    const was = this.level, half = L / 2;
    let k = 1; while (levelSize(k + 1) <= half) k++;
    this.level = Math.min(was, k);
    this.rebuildWorm(levelSize(this.level), h.x, h.z);
    this.die(`The ${G.word || 'giant'} swallowed you and you couldn't break free. Half digested, you slip out of ${G.g.sex === 'F' ? 'her' : G.g.sex === 'M' ? 'his' : 'its'} gut: down from level ${was} to ${this.level} (${bodyLength(L)} m to ${bodyLength(this.worm.L)} m).`);
  }

  safeSpotNear(x, z, rMin, rMax, minDepth = 6, waterOk = false) {
    for (let t = 0; t < 80; t++) {
      const a = Math.random() * 6.28, r = rnd(rMin, rMax) * (1 + t / 20), px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      const info = surfaceInfo(px, pz);
      if (!info.rock && info.depth > minDepth && (waterOk || !pocketAt(px, pz))) return { x: px, z: pz };
    }
    return { x, z };
  }

  update(dt, input, camYaw) {
    if (!this.placed) this.place();
    this.msgT -= dt;
    if (this.msgs && this.msgs.length) { for (const m of this.msgs) m.t -= dt; this.msgs = this.msgs.filter((m) => m.t > 0); }
    // Diving, but is all of you under yet? Until the tail is in too, what still
    // shows can be shot, bitten and blown up (user, 2026-12-21).
    if (this.stage === 'worm' && this.worm && this.deep) {
      const w = this.worm; let out = false;
      for (let k = 0; k < w.spine.length; k += 2) { const q = w.spine[k], rr = w.rad ? w.rad[k] : w.R; if (q.y + rr > groundAt(q.x, q.z) + 0.05) { out = true; break; } }
      this.covered = !out;
    } else this.covered = false;
    this.layingT = (this.layingT || 0) - dt; this.gulpCD = (this.gulpCD || 0) - dt; this.surfCD = (this.surfCD || 0) - dt;
    if (this.gulped) { this.updateGulped(dt, input); return; }
    if (this.stage === 'plankton') this.updatePlankton(dt, input, camYaw);
    else if (this.stage === 'morph') this.updateMorph(dt);
    else if (this.stage === 'maker') this.updateMaker(dt, input, camYaw);
    else if (this.stage === 'cyst') this.updateCyst(dt);
    else if (this.stage === 'worm') this.updateWorm(dt, input, camYaw);
    this.swarm.extra = this.stage === 'plankton' && !this.buried ? [this] : [];
    const w = this.worm;
    this.swarm.toucher = this.stage === 'worm' && w ? (this.deep ? null : (this._touch = this._touch || {}, Object.assign(this._touch, { x: w.head.x, z: w.head.z, size: w.R * 1.2 }))) : this;
    // The dark veil of the cyst lifts after you hatch.
    if (this.stage !== 'cyst' && !this.gulped && this.veil > 0) { this.veil = Math.max(0, this.veil - dt * 1.2); this.veilText = ''; }
  }
  get live() { return this.stage === 'plankton' && !this.buried; }

  // Shared ground movement for the two small stages.
  crawl(dt, input, camYaw, maxSpeed, turnRate) {
    const { yaw, throttle } = this.steer(input, camYaw);
    const sprint = input.sprint && this.stamina > 0.05 && throttle > 0;
    this.stamina = clamp(this.stamina + (sprint ? -0.0625 / STAMINA : 0.24) * dt, 0, 1);   // dash lasts 22 s, refills in ~4 s
    const want = throttle * maxSpeed * (sprint ? 2.2 : 1);
    this.yaw += clamp(angleTo(this.yaw, yaw), -turnRate * dt, turnRate * dt);
    this.speed += clamp(want - this.speed, -maxSpeed * 4 * dt, maxSpeed * 3 * dt);
    // Rock is a wall to small creatures: slide along its edge rather than stopping dead.
    const step = this.speed * dt;
    if (step <= 0) return;
    for (const off of [0, 0.5, -0.5, 1.0, -1.0, 1.5, -1.5]) {
      const a = this.yaw + (this.slide && off ? Math.sign(this.slide) * Math.abs(off) : off);
      const nx = this.x + Math.sin(a) * step, nz = this.z + Math.cos(a) * step;
      const probe = surfaceInfo(this.x + Math.sin(a) * Math.max(step, 0.6), this.z + Math.cos(a) * Math.max(step, 0.6));
      if (probe.rock || probe.depth < 0.5) continue;
      this.x = nx; this.z = nz;
      this.slide = off;               // keep sliding the same way round the obstacle
      if (off) { this.yaw += clamp(angleTo(this.yaw, a), -turnRate * dt, turnRate * dt); this.speed *= 1 - 0.3 * dt; }
      return;
    }
    this.speed = 0; this.slide = 0;
  }

  // ---------------- stage 1: plankton
  updatePlankton(dt, input, camYaw) {
    if (input.action) {
      this.buried = !this.buried;
      const P = this.world.sand;
      for (let k = 0; k < 10; k++) P.emit(this.x + rnd(-0.1, 0.1), groundAt(this.x, this.z) + 0.02, this.z + rnd(-0.1, 0.1), rnd(-0.2, 0.2), rnd(0.15, 0.4), rnd(-0.2, 0.2), rnd(0.5, 1), 0.03, 0.12, 0.5, cDust, 2, -1.2);
    }
    this.crawl(dt, input, camYaw, this.buried ? 0.16 : 0.28, 4);
    const g = groundAt(this.x, this.z);
    this.bury = (this.bury || 0) + clamp((this.buried ? 1 : 0) - (this.bury || 0), -3 * dt, 3 * dt);
    this.y = g + this.size * 0.07 - this.bury * this.size * 0.3;
    const s0 = this.size0 || GRUB_START[0];
    this.size = s0 + (GRUB_END - s0) * (this.growth / 100);
    // How far you reach for grains and how easy you are to catch stay as they
    // were, so the stage plays the same (only your body is smaller).
    const reach = 0.24 + 0.14 * (this.growth / 100);

    // Sunlight: strongest on slopes facing the sun, none when buried.
    groundNormal(this.x, this.z, n3);
    this.sun = this.buried ? 0 : clamp(0.3 + 1.1 * n3.dot(SUN), 0, 1);
    this.growth += this.sun * 0.45 * dt;
    // Mineral grains drift to you and are absorbed.
    const gained = this.grains.feed(this.x, this.z, 0.1 + reach * 0.4, 0.45 + reach * 1.2, dt, (it) => {
      this.world.sparks.emit(it.x, it.y + 0.03, it.z, 0, 0.25, 0, 0.5, 0.06, 0.02, 0.7, cSpark, 2);
    });
    this.growth += gained * 1.4;
    this.minerals = minerals(this.x, this.z);

    // Danger.
    this.hunted = !this.buried && this.flocks.members.some((m) => m.target === this);
    if (!this.buried) {
      const h = this.flocks.hunterNear(this.x, this.z, reach * 0.3);
      if (h) { this.die('A sandling ate you! Another of your brood carries on. (Burrow with Space to hide.)'); return; }
    }
    if (this.giantNear(this.x, this.y, this.z, 2)) { this.die('A giant worm filter-fed right through your patch of sand. Another of your brood carries on.'); return; }

    this.sense = null;
    if (this.growth >= 100) {
      this.growth = 100; this.morphT = 0; this.setStage('morph');
      this.say('You are changing…', 3);
    }
    this.poseLarva(dt);
  }

  // The halo lies on the slope of the sand under you.
  placeHalo(size) {
    groundNormal(this.x, this.z, n3);
    this.halo.position.set(this.x, groundAt(this.x, this.z) + 0.006, this.z);
    this.halo.quaternion.setFromUnitVectors(UP, n3);
    this.halo.scale.setScalar(size);
  }

  poseLarva(dt) {
    this.wig = (this.wig || 0) + dt * (4 + this.speed * 30);
    const s = this.size;
    this.larva.position.set(this.x, this.y, this.z);
    groundNormal(this.x, this.z, n3);
    this.larva.quaternion.setFromUnitVectors(UP, n3).multiply(new THREE.Quaternion().setFromAxisAngle(UP, this.yaw + Math.sin(this.wig) * 0.21));   // side-to-side wiggle (was 0.3)
    this.larva.scale.setScalar(s);
    this.larva.material.opacity = 1;
    this.placeHalo(s * 3.2);
    this.halo.material.opacity = this.buried ? 0.35 : 0.6;
  }

  updateMorph(dt) {
    this.morphT += dt;
    const P = this.world.sand, g = groundAt(this.x, this.z);
    if (Math.random() < dt * 30) P.emit(this.x + rnd(-0.2, 0.2), g + 0.02, this.z + rnd(-0.2, 0.2), rnd(-0.3, 0.3), rnd(0.2, 0.5), rnd(-0.3, 0.3), rnd(0.6, 1.2), 0.04, 0.18, 0.5, cDust, 2, -1);
    this.y = g;
    // Curl up, swell, and split open as a sandling.
    this.larva.rotation.z = 0;
    this.poseLarva(dt * 4);
    this.larva.scale.setScalar(this.size * (1 + 0.4 * Math.sin(this.morphT * 9) * Math.min(1, this.morphT)));
    if (this.morphT > 3) {
      this.setStage('maker');
      for (let k = 0; k < 30; k++) P.emit(this.x + rnd(-0.2, 0.2), g + 0.03, this.z + rnd(-0.2, 0.2), rnd(-0.6, 0.6), rnd(0.3, 1), rnd(-0.6, 0.6), rnd(0.8, 1.6), 0.05, 0.3, 0.6, cDust, 2, -2);
      this.say('You are a sandling now. Eat plankton to grow, and follow your sense for moisture to find buried water.', 8);
    }
  }

  // ---------------- stage 2: sandling
  updateMaker(dt, input, camYaw) {
    if (input.action) this.buried = !this.buried;
    this.crawl(dt, input, camYaw, this.buried ? 2.6 : 1.5, 3);
    this.size = GRUB_END + 0.27 * Math.min(1, this.fed / 45);
    this.bury = (this.bury || 0) + clamp((this.buried ? 1 : 0) - (this.bury || 0), -2 * dt, 2 * dt);
    this.y = groundAt(this.x, this.z) + 0.004 - this.bury * this.size * 0.17;
    this.ph = (this.ph || 0) + dt * (1.5 + this.speed * 9);

    // Eat plankton you swim over.
    if (!this.buried) {
      const n = this.swarm.eat(this.x + Math.sin(this.yaw) * this.size * 0.3, this.z + Math.cos(this.yaw) * this.size * 0.3, this.size * 0.5);
      if (n) this.fed += n;
    }

    // Moisture sense: the nearest pocket that still holds water.
    const senseR = 260 + 500 * Math.min(1, this.fed / 45);
    let best = null, bd = senseR;
    for (const p of pocketsNear(this.x, this.z, senseR)) {
      if (p.water < 0.1) continue;
      const d = Math.hypot(p.x - this.x, p.z - this.z);
      if (d < bd) { bd = d; best = p; }
    }
    this.sense = best ? { x: best.x, z: best.z, d: bd, label: bd < best.r ? 'water here' : bd < 60 ? 'moisture: strong' : bd < 200 ? 'moisture' : 'moisture: faint' } : null;

    const pk = pocketAt(this.x, this.z);
    this.inWater = !!pk;
    if (pk) {
      const rate = 7 + 9 * Math.min(1, this.fed / 45);
      this.water += rate * dt;
      pk.water = Math.max(0.05, pk.water - dt * 0.01);
      if (Math.random() < dt * 12) this.world.sparks.emit(this.x + rnd(-0.3, 0.3), this.y + 0.05, this.z + rnd(-0.3, 0.3), 0, rnd(0.1, 0.3), 0, rnd(0.5, 1), 0.04, 0.02, 0.6, cWater, 1);
      if (this.water >= 100) {
        this.water = 100; this.cystT = 0; this.setStage('cyst');
        this.say('You seal the water inside your body and bury yourself in a cyst…', 6);
      }
    }
    if (this.giantNear(this.x, this.y, this.z, 2)) { this.die('A giant worm swallowed the sand you were in. Another sandling of your brood carries on.'); return; }

    poseMaker(this.makerMesh, 0, this.x, this.y, this.z, this.yaw, this.size * (1 + (this.water / 100) * 0.25));
    this.makerMesh.geometry.attributes.aPhase.array[0] = this.ph;
    this.makerMesh.geometry.attributes.aPhase.needsUpdate = true;
    this.makerMesh.instanceMatrix.needsUpdate = true;
    this.placeHalo(this.size * 2.6);
    this.halo.material.opacity = 0.4;
  }

  // ---------------- the cyst: years pass in a few seconds
  updateCyst(dt) {
    this.cystT += dt;
    const t = this.cystT, g = groundAt(this.x, this.z), P = this.world.sand;
    const sink = Math.min(1, t / 1.6);
    poseMaker(this.makerMesh, 0, this.x, g - sink * this.size * 0.3, this.z, this.yaw, this.size * 1.25 * (1 - sink * 0.4));
    this.makerMesh.instanceMatrix.needsUpdate = true;
    const mr = 0.25 + 0.5 * Math.min(1, t / 2.5);
    this.mound.position.set(this.x, g - 0.05, this.z);
    this.mound.scale.set(mr, mr * 0.45, mr);
    if (t < 2.5 && Math.random() < dt * 25) P.emit(this.x + rnd(-mr, mr), g + 0.05, this.z + rnd(-mr, mr), rnd(-0.2, 0.2), rnd(0.1, 0.4), rnd(-0.2, 0.2), rnd(0.8, 1.4), 0.05, 0.25, 0.5, cDust, 2, -1);
    this.veil = t < 2.5 ? 0 : t < 3.5 ? (t - 2.5) : t < 6.5 ? 1 : Math.max(0, 1 - (t - 6.5) * 1.2);
    this.veilText = t > 2.8 && t < 6.6 ? (t < 4.6 ? 'The water ferments inside the cyst…' : 'Years pass under the sand…') : '';
    if (t > 6.5 && !this.worm) {
      // Hatch.
      this.makerMesh.visible = false; this.mound.visible = false; this.halo.visible = false;
      this.level = 1;
      // Hatch beside the pocket, not in it: water is poison to a worm.
      const pk = pocketAt(this.x, this.z);
      if (pk) {
        // Try the side you were on first, then all round the pocket, for sand deep enough to swim.
        const a0 = Math.atan2(this.x - pk.x, this.z - pk.z);
        for (let k = 0; k < 16; k++) {
          const a = a0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.4, r = pk.r + 3 + Math.floor(k / 8) * 3;
          const hx = pk.x + Math.sin(a) * r, hz = pk.z + Math.cos(a) * r, info = surfaceInfo(hx, hz);
          if (!info.rock && info.depth > 3 && !pocketAt(hx, hz)) { this.x = hx; this.z = hz; this.yaw = a; break; }
        }
      }
      this.rebuildWorm(HATCH_L, this.x, this.z);
      this.stage = 'worm'; this.xp = 0; this.hp = this.maxHp; this.deep = false; this.air = false; this.vy = 0; this.feeding = false; this.sense = null; this.senseT = 0;
      for (let k = 0; k < 60; k++) P.emit(this.x + rnd(-0.5, 0.5), g + 0.05, this.z + rnd(-0.5, 0.5), rnd(-1.5, 1.5), rnd(1, 3), rnd(-1.5, 1.5), rnd(1, 2), 0.1, 0.6, 0.6, Math.random() < 0.5 ? cDust : cDustDark, 1.5, -6);
      // Carrying on as one of your young: you spin the wheel of luck now, as they all do.
      let luck = '';
      if (this.young && !this.genes.rolled) {
        const tone = this.genes.tone;
        this.genes = { ...rollGenes(this.parentMut || null), tone, rolled: true };
        this.rebuildWorm(HATCH_L, this.x, this.z);
        const t = genesText(this.genes);
        luck = ` The wheel of luck spins for you: ${t || 'nothing this time'}.`;
      }
      this.say('You hatch as a little sandworm, 1 m long. Swim along the surface through plankton-rich sand: your open mouth filters it out as you go. Z dives (faster, hidden). Water is poison now!' + luck, 9);
    }
  }

  // ---------------- stage 3: sandworm
  rebuildWorm(L, x, z) {
    let oldPath = null;
    const old = this.worm;
    if (old) {
      // Keep the body's current curve: sample the old path, straight beyond it.
      oldPath = (d) => old.samplePath(d, new THREE.Vector3());
    }
    const yaw = this.yaw;
    const sameSpot = old && Math.hypot(old.head.x - x, old.head.z - z) < 0.01;
    const g = groundAt(x, z);
    const R = L / 18;
    const y = sameSpot ? old.head.y : g - R * 0.55;
    if (old) old.dispose();
    if (!sameSpot) { this.air = false; this.vy = 0; }
    this.worm = new SmallWorm(this.world.scene, L, x, y, z, yaw, sameSpot ? oldPath : null, geneTint(this.genes));
    this.x = x; this.z = z;
    this.applyScars();
  }

  // Scars from rival fights (see rivals.js): the more of your health a fight
  // cost you, the more it leaves, where the hardest blows landed. Win or lose.
  // They show once you're back to full health (user, 2026-12-18): until then
  // they wait in scarsPending (saved with the rest, see save.js).
  addScars(log) {
    if (!log || !this.worm) return 0;
    const fresh = [], n = rollScars(fresh, log, this.maxHp);
    if (n) this.scarsPending = (this.scarsPending || []).concat(fresh);
    return n;
  }
  healScars() {
    const k = this.scarsPending.length;
    this.scars = (this.scars || []).concat(this.scarsPending); this.scarsPending = [];
    while (this.scars.length > MAX_SCARS) this.scars.shift();   // the oldest heal over
    this.applyScars();
    this.say(`Your wounds have healed, leaving ${k === 1 ? 'a scar' : k + ' scars'}.`, 4);
  }
  applyScars() { paintScars(this); }

  updateWorm(dt, input, camYaw) {
    const w = this.worm, L = w.L, R = w.R;
    let { yaw, throttle } = this.steer(input, camYaw);
    // Dancing or mating (mating.js): you stay where you are.
    if (this.dancing || this.mating || this.layingT > 0) { throttle = 0; yaw = this.yaw; input.dive = false; input.action = false; input.lurk = false; input.surf = false; }
    const base = cruiseSpeed(L);                 // cruising speed
    const pits = this.world.pits;
    // Lurking at the bottom of your pit: L or W (or Z) climbs out.
    if (this.lurk && (this.lurk.removed || this.lurk.collapsing)) { this.lurk = null; this.say('Your pit has caved in.', 2.5); }
    if (input.lurk) this.toggleLurk(pits);
    else if (this.lurk && (input.f > 0 || input.dive)) { this.lurk = null; this.lurkPath = null; this.say('You slip back down out of your pit.', 2); }
    if (this.lurk) { throttle = 0; this.speed = 0; this.deep = false; input.dive = false; input.action = false; }
    // Surface gulp (C, from deep: gulp.js): straight up under whatever's above you.
    if (this.surf && (this.surf.w !== w || this.ridden || this.gulped)) this.endSurf();
    if (input.surf) this.startSurf();
    if (this.surf) { throttle = 0; yaw = this.yaw; this.speed = 0; input.dive = false; input.action = false; input.lurk = false; }
    // Ridden by sand folk (folk.js): they steer, the tail rider drives you on,
    // and the plate they've hooked open stops you diving.
    const ride = this.ridden;
    let resist = 0;
    if (ride) {
      if (this.lurk) { this.lurk = null; this.lurkPath = null; }
      input.action = false;
      if (input.dive) {
        input.dive = false;
        this.hp -= this.maxHp * 0.04; this.shake = Math.max(this.shake || 0, 0.6);
        this.say('Sand pours in under your hooked-open plate! It burns. You surge back up.', 3);
        if (this.hp <= 0) { this.hp = 1; }
      }
      this.deep = false;
      resist = input.r ? Math.abs(input.r) : 0;
      // Your pull against theirs: hold A/D and you win some of the turn, at a cost.
      yaw = ride.yaw - (input.r || 0) * 1.0;
      throttle = ride.phase === 'ride' ? 1 : 0;
    }
    if (this.exhaustT > 0) {
      this.exhaustT -= dt;
      if (this.exhaustT <= 0) this.say('You\'ve got your strength back.', 2);
    }
    const margin = 0.5 + w.D;                    // sand kept over you when deep
    let g = groundAt(w.head.x, w.head.z);
    const here = surfaceInfo(w.head.x, w.head.z);
    const canDeep = here.depth > R * 2 + margin + 0.5;

    if (input.dive && !this.air) {
      this.deep = !this.deep;
      this.say(this.deep ? 'Diving: hidden and faster, but no plankton down here. Space: launch out of the sand.' : 'Rising: just under the surface, where the plankton are. You feed as you swim.', 3);
    }
    if (input.action && !this.air) {
      if (this.deep) this.launch(g, base);
      else this.say('To launch, dive first (Z), then press Space.', 2.5);
    }
    // Slid into a rival's pit (one dug by a worm at least your size): the
    // loose sand holds you and drags you down toward its middle.
    const wasTrapped = this.trappedIn;
    this.trappedIn = !this.deep && !this.air && !this.lurk && !this.surf && pits ? pits.trapFor(this, L, w.head.x, w.head.z) : null;
    if (this.trappedIn && !wasTrapped) {
      this.say('You slid into a rival\'s pit! The sand drags you down. Dive (Z) to slip out under it.', 4);
      const o = this.trappedIn.owner;
      if (o && o.state === 'lurk' && o.notice) o.notice();
    }
    // Your mouth is always open: at the surface you're always feeding.
    const feeding = this.feeding = !this.deep && !this.air;
    const sprint = ride ? ride.phase === 'ride' : input.sprint && this.stamina > 0.05 && throttle > 0 && !this.air && !(this.exhaustT > 0);
    if (ride) this.stamina = clamp(this.stamina - (ride.phase === 'ride' && ride.t >= ride.grace ? (0.028 + resist * 0.05) / STAMINA : 0) * dt, 0, 1);   // the first 20 s cost nothing   // driven on: ~50 s, sooner if you fight them; no rest
    else this.stamina = clamp(this.stamina + (sprint ? -0.05 / (STAMINA * this.tk('tireless')) : this.air ? 0 : this.exhaustT > 0 ? 0.05 : 0.2) * dt, 0, 1);     // surge lasts 28 s, refills in 5 s
    const maxSpeed = base * this.tk('swift') * (sprint ? 1.8 : feeding ? 0.75 : 1) * (this.swallowing ? 0.12 : 1) * (this.trappedIn ? 0.35 : 1) * (this.exhaustT > 0 ? 0.3 : 1);   // sieving sand slows you; a surge (or diving) doesn't; swallowing a worm nearly stops you
    const turn = clamp(2.6 / Math.sqrt(L / 3), 0.5, 2.6) * (this.air ? 0.25 : 1);   // little steering in mid-air
    this.yaw += clamp(angleTo(this.yaw, yaw), -turn * dt, turn * dt);
    // Circling tightly under the sand churns it into a pit (pits.js).
    if (this.noDig) this.digS = null;   // funnel digging switched off (U)
    else if (pits) this.pitNotes(pits.digTick(this, dt, w.head, this.yaw, this.speed, this.deep && !this.air, L, w.D, turn));
    if (this.deep && !canDeep && !this.air && !this.surf) { this.deep = false; this.say('The sand is too thin here to stay hidden.', 2.5); }

    // Up and down. In the air you fly an arc; in the sand the head eases toward
    // where it wants to be, quickly when just following the dunes, and in a
    // smooth slanting swim when diving or coming up, always moving forward, so
    // the head leads and the body follows it down or up.
    const surfY = g - R * 0.3, deepY = g - R - margin;
    let transit = false, floorSpd = 0;
    const speedBefore = this.speed;
    if (this.air) {
      if (this.thrust > 0) {
        // The launch: a short hard push up and forward through the sand.
        const k = Math.min(dt, this.thrust) / THRUST;
        this.speed = Math.min(this.speed + (this.launchSpeed - this.speed0) * k, this.launchSpeed);
        // A body can't bend tighter than a few of its own widths: from a
        // standstill it surges forward first and tips up as it gains speed.
        // (Still heading down when you launch? It curves up out of the dive.)
        const pitch = Math.atan2(this.vy, Math.max(this.speed, 0.01)) + (this.speed / (R * 4 + 0.5)) * dt;
        const vyCap = this.speed * Math.tan(clamp(pitch, -1.45, 1.45));
        this.vy = Math.min(this.vy + this.vy0 * k, this.vy0, vyCap);
        this.thrust -= dt;
        // still short of full climbing speed: keep pushing a little longer
        if (this.thrust <= 0 && this.vy < this.vy0 * 0.99 && this.thrustExtra < 1.2) { this.thrust = dt; this.thrustExtra += dt; }
      } else this.vy -= (this.vy > 0 ? this.gUp || GRAVITY : this.gDown || GRAVITY) * dt;
    } else {
      const err = (this.deep ? deepY : surfY) - w.head.y;
      // tb: 0 riding the dunes … 1 diving or rising; blended so nothing jumps.
      const thr = R * 0.6 + 0.15;
      const tb = THREE.MathUtils.smoothstep(Math.abs(err), thr * 0.5, thr * 1.5);
      transit = tb > 0.5;
      // Keep swimming forward while you dive or rise, right to the end, so the
      // head always makes a slope the body can follow, never a straight drop.
      floorSpd = base * 0.45 * THREE.MathUtils.smoothstep(Math.abs(err), 0.03, thr);
      if (this.layingT > 0) floorSpd = 0;   // laying eggs: you hold still, even if still settling
      this.speed = Math.max(this.speed, Math.min(this.speed + base * 2 * dt, floorSpd));
      // The sand ahead rising or falling: follow it before falling behind.
      const hx = Math.sin(this.yaw), hz = Math.cos(this.yaw), lk = Math.max(R, 0.5);
      const ff = ((groundAt(w.head.x + hx * lk, w.head.z + hz * lk) - groundAt(w.head.x - hx * lk, w.head.z - hz * lk)) / (2 * lk)) * this.speed;
      // (a knock-back moves you along too, so it counts like swimming speed)
      const vmaxS = (this.speed + Math.hypot(this.kickX || 0, this.kickZ || 0)) * 1.2 + 0.05, vmaxT = Math.max(this.speed, base * 0.45) * 0.8;
      const vmax = vmaxS + (vmaxT - vmaxS) * tb;
      const want = ff + clamp(err * (6 - 4 * tb), -vmax, vmax);
      const acc = (9 - 6.8 * tb) * Math.max(vmax, 1);
      this.vy = this.vy || 0;
      // Plunging back in from a launch, the sand brakes you hard.
      if (Math.abs(this.vy) > vmax * 1.2) this.vy *= Math.exp(-5 * dt);
      this.vy += clamp(want - this.vy, -acc * dt, acc * dt);
    }
    if (!this.air) {
      this.speed += clamp(throttle * maxSpeed - this.speed, -maxSpeed * 2 * dt, maxSpeed * 1.2 * dt) * (transit && throttle * maxSpeed < this.speed ? 0 : 1);
      this.speed = Math.max(this.speed, Math.min(speedBefore, floorSpd));   // don't stop mid-dive
    }

    // Can't swim into rock, and can only dive where the sand is deep enough to cover you.
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    if (!this.air) {
      const ahead = surfaceInfo(w.head.x + fx * (R * 2 + this.speed * dt), w.head.z + fz * (R * 2 + this.speed * dt));
      // Only rock you can see stops you; thin sand over buried rock just keeps
      // you at the surface (you can't dive there).
      if (ahead.rock) { this.speed = Math.min(this.speed, 0.2); if (!this.bumpT || this.bumpT < 0) { this.say('Rock! You can\'t swim through it.', 2); this.bumpT = 3; } }
    }
    this.bumpT = (this.bumpT || 0) - dt; this.unriddenT = (this.unriddenT || 0) - dt; this.bigScrapT = (this.bigScrapT || 0) - dt;
    const vy = this.vy;
    // Knock-back from a rival's blow slides you sideways for a moment.
    const kx = this.kickX || 0, kz = this.kickZ || 0;
    if (kx || kz) {
      const kk = surfaceInfo(w.head.x + kx * dt * 3, w.head.z + kz * dt * 3);
      if (kk.rock) { this.kickX = this.kickZ = 0; }
      else { w.head.x += kx * dt; w.head.z += kz * dt; }
      const decay = Math.exp(-4 * dt); this.kickX = kx * decay; this.kickZ = kz * decay;
      if (Math.hypot(this.kickX, this.kickZ) < 0.05) this.kickX = this.kickZ = 0;
    }
    const wasAbove = w.head.y > g;
    w.head.x += fx * this.speed * dt; w.head.z += fz * this.speed * dt; w.head.y += vy * dt;
    this.wormTime = (this.wormTime || 0) + dt;
    g = groundAt(w.head.x, w.head.z);
    if (this.air) {
      if (!wasAbove && w.head.y > g) this.splash(w.head.x, w.head.z, g, 0.8);         // bursting out
      if (this.thrust <= 0 && this.vy < 0 && w.head.y <= g - R * 0.3) {   // coming down, once the push is over
        // Back into the sand: plunge under again if it's deep enough here.
        this.air = false;
        const info = surfaceInfo(w.head.x, w.head.z);
        this.deep = info.depth > R * 2 + margin + 0.5;
        this.splash(w.head.x, w.head.z, g, 1);
        this.say(this.deep ? 'You plunge back under the sand.' : 'You land in shallow sand.', 2);
      }
    }
    if (this.lurk) {
      this.lurkMove(dt, base);
      this.speed = 0; this.vy = 0;
    } else if (this.surf) {
      this.surfMove(dt, base, input);
      this.speed = 0; this.vy = 0;
    } else if (this.trappedIn) {
      const p = this.trappedIn, dx = p.x - w.head.x, dz = p.z - w.head.z, d = Math.hypot(dx, dz);
      if (d > R * 0.5) { const v = Math.min(d, (0.4 + 0.6 * p.danger) * base * 0.5 * dt); w.head.x += (dx / d) * v; w.head.z += (dz / d) * v; }
    }
    w.advance();
    this.x = w.head.x; this.z = w.head.z; this.y = w.head.y;

    // Filter-feeding.
    this.foodHere = food(w.head.x, w.head.z);
    const fam = this.famBoost(L);   // a small worm in a big family funnel: a feast
    if (feeding && this.speed > 0.2) {
      const gain = this.foodHere * 21 * Math.pow(L, 0.8) * (this.speed / cruiseSpeed(L)) * dt * foodK(w) * this.tk('glutton') * fam * this.groundBoost();
      this.xp += gain;
      if (this.foodHere > 0.3) this.richTime = (this.richTime || 0) + dt;   // rivals notice worms feeding well
      grazeWake(w.head.x, w.head.z, fx, fz, Math.max(2, R * 4), this.speed, dt);   // each pass takes about a third
      const r = R * 1.6 + 0.3;
      this.swarm.eat(w.head.x + fx * R, w.head.z + fz * R, r);
      const P = this.world.sand;
      if (Math.random() < dt * 25 * this.foodHere) {
        const a = Math.random() * 6.28;
        P.emit(w.head.x + fx * R * 3 + Math.cos(a) * R * 1.5, g + 0.05, w.head.z + fz * R * 3 + Math.sin(a) * R * 1.5, -fx * this.speed * 1.2, 0.2, -fz * this.speed * 1.2, 0.6, R * 0.4, R * 0.15, 0.5, cDust, 1);
      }
    }
    // Lurking: whatever has collected at the bottom slides into your mouth.
    if (this.lurk) {
      const p = this.lurk, E = p.food;
      if (E > 0.005) {
        const k = Math.min(1, E / 0.3), take = (dt / 25) * k, t1 = Math.min(p.trapped, take);
        p.trapped -= t1; p.stir = Math.max(0, p.stir - (take - t1));
        this.xp += 21 * 0.95 * Math.pow(L, 0.8) * k * dt * foodK(this.worm) * this.tk('glutton') * fam * this.groundBoost();   // a bit better than swimming through rich sand
        if (k > 0.3) this.richTime = (this.richTime || 0) + dt;   // rivals notice a worm feeding well
        if (Math.random() < dt * 12 * k) {
          const a = Math.random() * 6.28, rr = R * rnd(1.5, 3);
          this.world.sand.emit(w.head.x + Math.cos(a) * rr, groundAt(w.head.x, w.head.z) + 0.05, w.head.z + Math.sin(a) * rr, -Math.cos(a) * rr, 0.1, -Math.sin(a) * rr, 0.8, R * 0.3, R * 0.1, 0.5, cDust, 1);
        }
      }
    }
    const need = xpNeeded(L);
    if (this.xp >= need) {
      this.xp -= need; this.level++;
      const fold = w.fold;
      this.hp += HP_PER_LEVEL;   // the new health comes filled in
      const L2 = nextL(L);
      this.rebuildWorm(L2, w.head.x, w.head.z);
      if (this.surf) { this.surf.w = this.worm; this.worm.fold = fold; this.worm.foldTo = w.foldTo; if (this.gulpAt) this.gulpAt.r = this.worm.R * 1.5; }   // mid-gulp: carry on with the bigger body
      if (L < TROUT_EATER_L && L2 >= TROUT_EATER_L) this.troutNote = true;
      // Several levels at once (a big reward): one message at the end, with the reward's.
      if (this.xp < xpNeeded(L2)) {
        const trout = this.troutNote ? ' You are big enough to eat sandlings now: surge (Shift) into a group to catch them.' : '';
        this.say(`${this.rewardNote ? this.rewardNote + ' ' : ''}Level ${this.level}! You are now ${bodyLength(L2)} m long.${trout}`, this.rewardNote || trout ? 8 : 4);
        this.rewardNote = null; this.troutNote = false;
      }
      const P = this.world.sand;
      for (let k = 0; k < 40; k++) P.emit(this.x + rnd(-1, 1), g + 0.1, this.z + rnd(-1, 1), rnd(-1, 1), rnd(1, 2.5), rnd(-1, 1), rnd(1, 2), 0.2, 0.8, 0.5, cDust, 1.2, -5);
      return;
    }

    // Water burns.
    const pk = !this.air && pocketAt(w.head.x, w.head.z);
    this.inWater = !!pk;
    const hpK = this.maxHp / 100;   // water and healing scale with your health, so they feel the same at any size
    // Healing is slow, and only starts once you've gone 8 s without being hurt.
    if (this.hp < (this.lastHp ?? this.hp) - 0.01) this.healWait = 8;
    this.healWait = (this.healWait || 0) - dt;
    if (pk) { this.hp -= 15 * hpK * this.scarArmor() * dt; if (Math.random() < dt * 20) this.world.sparks.emit(this.x + rnd(-R, R), g + 0.1, this.z + rnd(-R, R), 0, rnd(0.3, 0.8), 0, 0.6, R * 0.6, R * 0.2, 0.6, cWater, 1); }
    else this.hp = Math.min(this.maxHp, this.hp + (this.inFight || this.healWait > 0 ? 0 : 0.7 * hpK * this.tk('healer')) * dt);   // 0.7% a second (was 0.5%); none mid-fight
    this.lastHp = this.hp;
    if (this.scarsPending && this.scarsPending.length && !this.inFight && this.hp >= this.maxHp - 0.01) this.healScars();
    // Scars darken as they age (fully after about 10 minutes).
    if (this.scars && this.scars.length) {
      for (const s of this.scars) s.age = (s.age || 0) + dt;
      this.scarT = (this.scarT || 0) - dt;
      if (this.scarT <= 0 && this.scarMat) { this.scarT = 2; const a = this.scarMat.uniforms.uScarAge.value; for (let i = 0; i < MAX_SCARS; i++) a[i] = this.scars[i] ? Math.min(1, this.scars[i].age / 600) : 0; }
    }
    if (this.hp <= 0) { this.perish('The water poisoned you. (Water kills worms: keep off the damp, dark sand.)'); return; }
    const giant = this.giantNear(w.head.x, w.head.y, w.head.z, R);
    if (giant && giant.D > w.D * 3 && this.gulpCD <= 0) { this.startGulp(giant); return; }

    // Vibration sense: the rhythmic thump of working harvesters carries far through the sand.
    this.thump = null;
    for (const c of this.world.convoys.list) {
      if (c.lost || c.attached || c.harvesterMode !== 'harvest') continue;
      const d = Math.hypot(c.hvPos.x - w.head.x, c.hvPos.z - w.head.z);
      if (d < 6000 && (!this.thump || d < this.thump.d)) this.thump = { d, x: c.hvPos.x, z: c.hvPos.z, what: 'machine' };
    }
    // …and the steady beat of the sand folk's thumpers.
    const th = this.world.folk && this.world.folk.nearestThumper(w.head.x, w.head.z);
    if (th && (!this.thump || th.d < this.thump.d)) this.thump = th;
    // …and, close by, the ticking of a patrol's explosive charge (that matters most).
    const ch = this.world.patrols && this.world.patrols.nearestCharge && this.world.patrols.nearestCharge(w.head.x, w.head.z);
    if (ch) this.thump = ch;

    // Sense: the best plankton patch within the sense map's range (the same
    // square the minimap shows with V). Each spot is judged as a patch (a few
    // samples averaged), less the cost of getting there: a patch a kilometre
    // off has to be a lot richer to be worth the trip.
    this.senseT = (this.senseT || 0) - dt;
    if (this.senseT <= 0) {
      this.senseT = 1.5;
      const half = WORM_SENSE_SPAN / 2, N = 20, cell = WORM_SENSE_SPAN / N, ps = cell * 0.3;
      let best = null, bs = -1;
      const judge = (x, z, bonus = 0, spot = false) => {
        const info = surfaceInfo(x, z);
        if (info.rock) return;
        // Where you are is judged by what's under your mouth right now, so once
        // you've grazed it bare the arrow moves on.
        const f = spot ? food(x, z, info) : (food(x, z, info) + food(x + ps, z) + food(x - ps, z) + food(x, z + ps) + food(x, z - ps)) / 5;
        const d = Math.hypot(x - w.head.x, z - w.head.z);
        const score = f - (d / half) * 0.45 + bonus;
        if (score > bs) { bs = score; best = { x, z, f }; }
      };
      // Where you are now, and the last target, get a small edge so the arrow
      // doesn't send you off for a barely-better patch or flick between two.
      judge(w.head.x, w.head.z, 0.04, true);
      if (this.sense) judge(this.sense.x, this.sense.z, 0.03);
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) judge(w.head.x - half + (i + 0.5) * cell, w.head.z - half + (j + 0.5) * cell);
      if (best && Math.hypot(best.x - w.head.x, best.z - w.head.z) < 1) best = { ...best, x: w.head.x, z: w.head.z };
      let here = false;
      // At the patch: look closely round you for sand you haven't grazed yet,
      // and only call it "here" if what's under your mouth is good.
      if (best && Math.hypot(best.x - w.head.x, best.z - w.head.z) < 150) {
        this.senseT = 0.5;
        const fHere = food(w.head.x, w.head.z);
        let fine = { x: w.head.x, z: w.head.z, f: fHere }, fs = fHere + 0.03;
        // Skip spots inside your turning circles: you'd only swim round them.
        const hx = Math.sin(this.yaw), hz = Math.cos(this.yaw);
        const tr = Math.max(this.speed, maxSpeed * 0.6) / turn * 1.1;
        const inTurn = (x, z) => Math.hypot(x - (w.head.x + hz * tr), z - (w.head.z - hx * tr)) < tr || Math.hypot(x - (w.head.x - hz * tr), z - (w.head.z + hx * tr)) < tr;
        for (const r of [R * 3 + 4, 15, 28, 45, 65, 90]) {
          for (let k = 0; k < 16; k++) {
            const a = (k / 16) * Math.PI * 2 + r, x = w.head.x + Math.sin(a) * r, z = w.head.z + Math.cos(a) * r;
            if (inTurn(x, z)) continue;
            const info = surfaceInfo(x, z);
            if (info.rock) continue;
            const f = food(x, z, info), sc = f - r * 0.0015;
            if (sc > fs) { fs = sc; fine = { x, z, f }; }
          }
        }
        here = fHere > 0.15 && fHere >= fine.f * 0.85;
        best = here ? { x: w.head.x, z: w.head.z, f: fHere } : fine;
      }
      this.sense = best ? { x: best.x, z: best.z, f: best.f, here, label: 'best plankton' } : null;
    }
    if (this.sense) {
      this.sense.d = Math.hypot(this.sense.x - w.head.x, this.sense.z - w.head.z);
      if (!this.sense.here && this.sense.d < R * 3 + 2) this.senseT = 0;   // arrived: pick the next spot now
    }

    // Sand thrown off the back when swimming at the surface.
    if (!this.deep && !this.air && this.speed > 0.5) {
      const P = this.world.sand;
      for (let n = Math.floor(this.speed * 3 * dt + Math.random()); n > 0; n--) {
        const side = Math.random() < 0.5 ? -1 : 1;
        P.emit(w.head.x + fz * side * R, g + 0.05, w.head.z - fx * side * R, fz * side * this.speed * 0.4, rnd(0.3, 1), -fx * side * this.speed * 0.4, rnd(0.6, 1.1), R * 0.3, R * 1.4, 0.4, cDust, 1.5, -3);
      }
    }
    // Rear up when charging at a rival, as they do at you.
    this.rearT = clamp((this.rearT || 0) + ((this.inFight && sprint && !this.deep) ? 3 : -2) * dt, 0, 1);
    const mouthOpen = feeding || this.air ? 1 : this.inFight ? 0.6 * this.rearT : 0;
    this.huntSandlings(dt, sprint);
    // Eating a worm (see rivals.js): the bite gapes wider and lifts the head.
    this.netOpen = Math.max(mouthOpen, this.biteOpen || 0, this.snackOpen || 0, this.lurk ? 1.5 : 0, this.surf && this.surf.phase === 'eat' ? 1.5 : 0);   // (net.js sends these to other players)
    if (this.surf && ['close', 'hold', 'open'].includes(this.surf.phase)) this.netOpen = 0;   // lips shut over a gulp
    this.netRear = Math.max(this.rearT * 0.5, this.biteRear || 0);
    w.updateMesh(this.yaw, this.deep, this.netOpen, dt, this.netRear);
    if (this.lurk || this.surf) w.ghost.visible = false;
    this.sandOff(dt);
    if (!this.deep && !this.air && !this.lurk && !this.surf) this.surfaceStorm(dt, base);
    if (w.pose) w.berm.mesh.visible = false; else w.berm.update(w, !this.deep && !this.air && !this.lurk && !this.surf, dt);
  }

  // Sand and dust you churn up at the surface (see storm.js).
  surfaceStorm(dt, base) {
    wormStorm(this.world, this.worm, { dt, yaw: this.yaw, speed: this.speed, base, len: this.worm.len });
  }

  // Burst up out of the sand from deep below, fly a short arc and plunge back
  // in. Costs stamina; needs open sand to land in.
  launch(g, base) {
    const w = this.worm, R = w.R;
    if (w.head.y > g - R * 0.3 - R * 0.8) { this.say('Dive deeper first to build up a launch.', 2); return; }
    if (this.stamina < 0.15 / STAMINA) { this.say('Too tired to launch: let your stamina refill.', 2); return; }
    // A low, rolling arch rather than a leap clean out of the sand: the head
    // rises only a few body-widths and dives back in while the rear of the
    // body is still coming out, so part of you always stays in the sand.
    const apex = clamp(w.len * 0.12, 0.5, 32);             // how high the head goes above the sand: about 2 body-widths
    const depth = g - w.head.y;
    const speed = Math.max(this.speed, base * 1.3);
    // Big worms are heavy: they pull back down harder, most of all once past
    // the top, so a huge body doesn't hang in the air and sail a long way.
    const heavy = THREE.MathUtils.smoothstep(w.L, 8, 55);
    const ratio = (1 + 2.5 * heavy) / (1 + 0.8 * heavy);     // falling vs rising pull
    // The arch out of the sand may use at most 3/4 of the body. Its length for
    // a run d and height h is about d + 8h²/(3d); solve for the run, then the
    // pull that brings the head down within it (heavier when you come in fast).
    const S = w.len * 0.75, disc = S * S - (32 / 3) * apex * apex;
    const run = disc > 0 ? (S + Math.sqrt(disc)) / 2 : S * 0.7;
    const tAir = run / speed;
    const gNeed = 2 * apex * ((1 + 1 / Math.sqrt(ratio)) / tAir) ** 2;
    const gUp = clamp(gNeed, GRAVITY * (1 + 0.8 * heavy), GRAVITY * 4), gDown = gUp * ratio;
    // Speed builds up over the push (THRUST s, climbing THRUST/2·vy0 on the
    // way), then it's a free arc: vy0²/2g + THRUST/2·vy0 = apex + depth.
    const H = apex + depth, b = THRUST / 2;
    const vy0 = gUp * (-b + Math.sqrt(b * b + (2 * H) / gUp));
    // Where you'd come down: there has to be sand to dive back into.
    // up to the top, then down to where the head goes back under
    const peak = b * vy0 + (vy0 * vy0) / (2 * gUp);
    const tFlight = THRUST + vy0 / gUp + Math.sqrt((2 * Math.max(0, peak - (depth - R * 0.3))) / gDown);
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    for (const f of [0.35, 0.7, 1, 1.2]) {
      const x = w.head.x + fx * speed * tFlight * f, z = w.head.z + fz * speed * tFlight * f;
      const info = surfaceInfo(x, z);
      if (info.rock || pocketAt(x, z)) { this.say('No room to launch that way: rock or water ahead.', 2.5); return; }
    }
    this.air = true; this.deep = false; this.feeding = false;
    this.vy0 = vy0; this.vy = this.vy || 0; this.thrust = THRUST; this.thrustExtra = 0; this.gUp = gUp; this.gDown = gDown;
    this.speed0 = this.speed; this.launchSpeed = speed;
    this.stamina -= 0.15 / STAMINA;
    this.breachId = (this.breachId || 0) + 1;
    this.say('You launch out of the sand!', 2);
  }

  // A burst of sand where you break out of, or crash back into, the surface.
  // Sand streaming off the body where it comes out of the sand or goes back
  // in, while any of it is out in the air after a launch. Visual only.
  // Growth multiplier in a funnel dug by family (your mother's or father's,
  // or a mate's or young's) much bigger than you: a small worm in a giant's
  // funnel is swimming in food. 1 elsewhere; up to 25x.
  famBoost(L) {
    const pits = this.world.pits, w = this.worm;
    if (!pits || !w) return 1;
    let best = 1;
    for (const p of pits.list) {
      if (p.collapsing || p.food < 0.05 || !(p.owner === this || pits.family(p, this))) continue;
      if (Math.hypot(p.x - w.head.x, p.z - w.head.z) > p.r) continue;
      const k = p.L / L;
      if (k > 1.5) best = Math.max(best, Math.min(25, 1.6 * k));
    }
    this.famK = best;
    return best;
  }
  // Press L in your own pit: settle at the bottom, mouth up; or climb out again.
  toggleLurk(pits) {
    if (this.lurk) { this.lurk = null; this.say('You climb out of your pit.', 2); return; }
    const w = this.worm;
    if (this.air || !pits) return;
    const p = pits.list.find((q) => q.owner === this && !q.collapsing && q.dig > 0.2 && Math.hypot(q.x - w.head.x, q.z - w.head.z) < q.r * 1.05);
    if (!p) {
      const have = pits.list.some((q) => q.owner === this && !q.collapsing);
      this.say(have ? 'Swim into your pit first, then press L to lurk at the bottom.' : 'To lurk you need a pit: dive (Z), then circle tightly (W + A or D) for about 15 seconds.', 4);
      return;
    }
    this.lurk = p; p.lurker = this; this.deep = false; this.speed = 0;
    this.lurkPath = this.planLurk(p);
    this.say(`You settle at the bottom of ${p.byParent ? `your ${p.byParent}'s` : 'your'} pit, mouth up. Plankton, sandlings and stuck rivals slide down to you.${this.famBoost(w.L) > 1.5 ? ` It's huge next to you: you grow ${Math.round(this.famK)}x faster here.` : ''} L or W: climb out.`, 6);
  }
  // How you settle into your pit: swim down and on under its middle, curl
  // round, and come straight up beneath the funnel until your mouth just peeks
  // out of the sand at the bottom. The body follows the head's path, so it
  // ends up hidden below, hanging straight down under the funnel.
  planLurk(p) {
    const w = this.worm, R = w.R, h = w.head;
    const g = groundAt(p.x, p.z), info = surfaceInfo(p.x, p.z);
    // How far down: about a third of your length, if the sand is deep enough.
    const dd = clamp(Math.min(w.len * 0.32, info.depth - R * 2 - 1), R * 3, 400);
    let ux = p.x - h.x, uz = p.z - h.z, ul = Math.hypot(ux, uz);
    if (ul < R) { ux = Math.sin(this.yaw); uz = Math.cos(this.yaw); ul = 1; }
    ux /= ul; uz /= ul;
    const top = g + R * LURK_PEEK;   // mouth just peeking out
    return [
      new THREE.Vector3(p.x + ux * dd * 0.45, g - dd, p.z + uz * dd * 0.45),       // down and past the middle
      new THREE.Vector3(p.x, g - dd * 0.55, p.z),                                   // curling back up under it
      new THREE.Vector3(p.x, top, p.z),                                             // straight up to the bottom of the funnel
    ];
  }
  // Surface gulp (C, while deep): curl round under the spot just ahead and come
  // straight up, the mouth breaking out of the sand; swallow what's standing
  // there; the three lips fold shut over it. W/A/S/D: open up and swim on.
  startSurf() {
    const w = this.worm;
    if (this.stage !== 'worm' || !w || this.surf || this.air || this.lurk || this.ridden || this.gulped || this.swallowing) return;
    if (!this.deep) { this.say('Dive first (Z). From deep under the sand, C brings you straight up under whatever is above you, to gulp it.', 4); return; }
    if (this.surfCD > 0) { this.say(`Not yet: you can rise again in ${Math.ceil(this.surfCD)} s.`, 1.5); return; }
    const spot = surfSpot(w, this.yaw);
    if (!spot) { this.say('The sand just above you is too thin (or there\'s rock) to come up through here.', 2.5); return; }
    this.surf = { w, phase: 'rise', t: 0, x: spot.x, z: spot.z, path: risePath(w, spot.x, spot.z, this.yaw), xp0: this.xp, q: null };
    this.digS = null; this.speed = 0;
    this.say('You curl round under the sand and rise straight up. The sand above you starts to shake…', 3);
  }
  surfMove(dt, base, input) {
    const S = this.surf, w = this.worm, h = w.head, R = w.R, g = groundAt(S.x, S.z);
    S.t += dt;
    const top = () => { const k = Math.min(1, dt * 3); h.x += (S.x - h.x) * k; h.z += (S.z - h.z) * k; h.y += (g + R * SURF_TOP - h.y) * k; };
    switch (S.phase) {
      case 'rise': {
        const done = followPath(h, S.path, Math.max(base * 1.1, 3) * dt);
        this.deep = h.y < g - R;
        // Nearly there: the sand over you turns to quicksand, and people further off feel it and run.
        if (!S.q && h.y > g - R * 5 - 3) {
          S.q = addQuick(this.world, S.x, S.z, R * 1.5 + 1);
          warnNear(this.world, S.x, S.z, R * 6 + 60, w.len);
          this.shake = Math.max(this.shake || 0, 0.4);
        }
        if (S.q) surfSand(this.world, S.x, S.z, R, dt, false);
        if (done) {
          S.phase = 'eat'; S.t = 0; this.deep = false;
          this.gulpAt = { x: S.x, z: S.z, r: R * 1.5 };   // patrols.js, folk.js and rivals.js eat from here
          surfSand(this.world, S.x, S.z, R, dt, true);
          this.shake = Math.max(this.shake || 0, 0.8);
        }
        break;
      }
      case 'eat': {
        top(); surfSand(this.world, S.x, S.z, R, dt, false);
        const meal = this.world.rivals && this.world.rivals.meal;
        if (S.t > 0.6 && !meal) { S.phase = 'close'; S.t = 0; w.foldTo = 1; if (this.world.sfx) this.world.sfx.play('gulp', 0.6); }
        break;
      }
      case 'close': {
        top();
        if (w.fold > 0.95) {
          S.phase = 'hold'; S.t = 0; this.gulpAt = null;
          dropQuick(this.world, S.q); S.q = null;
          const ate = this.xp > S.xp0 + 1e-6;
          this.say(`${ate ? 'Your lips fold shut over your meal.' : 'Your lips fold shut, on nothing but sand.'} W, A, S or D: open up and swim on.`, 4);
        }
        break;
      }
      case 'hold': {
        top();
        if (input.f || input.r) { S.phase = 'open'; S.t = 0; w.foldTo = 0; }
        break;
      }
      case 'open': {
        top();
        if (w.fold < 0.1) { S.phase = 'sink'; S.t = 0; S.path = sinkPath(w, S.x, S.z, this.yaw); }
        break;
      }
      case 'sink': {
        const done = followPath(h, S.path, Math.max(base * 1.2, 3) * dt);
        this.deep = h.y < g - R;
        if (done) {
          const info = surfaceInfo(h.x, h.z);
          this.endSurf();
          this.deep = info.depth > R * 2 + 0.5 + w.D + 0.5;
        }
        break;
      }
    }
  }
  endSurf() {
    const S = this.surf;
    if (!S) return;
    dropQuick(this.world, S.q);
    this.surf = null; this.gulpAt = null; this.surfCD = SURF_CD;
    if (this.worm) this.worm.foldTo = 0;
  }
  lurkMove(dt, base) {
    const w = this.worm, h = w.head, path = this.lurkPath;
    const p = this.lurk;
    if (!path || !path.length) {
      // Holding: the funnel slowly fills in, so keep the mouth at its bottom.
      const k = Math.min(1, dt * 2);
      h.x += (p.x - h.x) * k; h.z += (p.z - h.z) * k;
      h.y += (groundAt(p.x, p.z) + w.R * LURK_PEEK - h.y) * k;
      return;
    }
    const t = path[0], dx = t.x - h.x, dy = t.y - h.y, dz = t.z - h.z, d = Math.hypot(dx, dy, dz);
    const v = Math.max(base * 0.9, 2) * dt;
    if (d <= v) { h.copy(t); path.shift(); return; }
    h.x += (dx / d) * v; h.y += (dy / d) * v; h.z += (dz / d) * v;
    if (Math.hypot(dx, dz) > 0.1 * d) this.yaw += clamp(angleTo(this.yaw, Math.atan2(dx, dz)), -3 * dt, 3 * dt);
  }

  // Messages as a pit forms under you, and when it's done.
  pitNotes(ds) {
    const p = ds.pit;
    if (!p || p.owner !== this) return;
    if (!p.saidForm) { p.saidForm = true; this.say('The churned sand above you starts to slump into a pit. Keep circling…', 3); }
    if (p.dig >= 1 && !p.saidDone) { p.saidDone = true; this.say('Your pit is dug! Press L to lurk at the bottom, or leave it to collect plankton and come back later.', 6); }
  }

  // From 5 m long you can eat sandlings. Surging near a group scatters it;
  // any your mouth reaches is snapped up (a quick bite and a small lump that
  // slides down to your tail), and that startles the rest of them nearby.
  huntSandlings(dt, sprint) {
    const w = this.worm, R = w.R;
    const sn = this.snack;
    if (sn) {
      sn.t += dt;
      this.snackOpen = sn.t < 0.12 ? 2.6 : Math.max(0, 2.6 - (sn.t - 0.12) * 6);
      // The lump: only if no worm is going down at the same time (that has its own).
      if (!(this.world.rivals && this.world.rivals.meal)) {
        sn.u += (1.02 - sn.u) * Math.min(1, dt * 1.6);
        w.bulge = sn.t < 2.2 ? { u: sn.u, amt: sn.amt * (1 - THREE.MathUtils.smoothstep(sn.t, 1.5, 2.2)) } : null;
      }
      if (sn.t >= 2.2) { this.snack = null; this.snackOpen = 0; }
    }
    if (w.L < TROUT_EATER_L || !this.flocks || this.deep) return;
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const hx = w.head.x, hz = w.head.z;
    if (sprint && this.speed > cruiseSpeed(w.L) * 0.9) this.flocks.scare(hx, hz, (10 + w.L * 1.5) * (this.world.weather ? this.world.weather.vis(hx, hz) : 1), 3.5);
    // Lunging out of the sand, you snap up any your mouth passes close over:
    // bursting out right under one, or coming down on it.
    const low = this.air ? (s) => { const h = w.head.y - groundAt(s.x, s.z); return h < R * 2.5 + s.size * 0.3 && h > -R * 1.3; } : null;
    const m = this.flocks.takeAt(hx + fx * R, hz + fz * R, R * 2 + 0.45, low);
    if (!m) return;
    // Snap: dust and a gulp; the rest of the group nearby bolts.
    this.flocks.scare(m.x, m.z, 15 + w.L, 4.5);
    const xp = Math.max(1, Math.round(60 * m.size / 0.4 * foodK(w) * this.famBoost(w.L)));   // a quarter of a level at 5 m long, before foodK
    this.xp += xp;
    this.snack = { t: 0, u: 0.04, amt: clamp(0.5 * m.size / (w.D * 2.5), 0.12, 0.4) };
    const P = this.world.sand, g = groundAt(m.x, m.z);
    for (let k = 0; k < 14; k++) P.emit(m.x + rnd(-0.2, 0.2), g + 0.03, m.z + rnd(-0.2, 0.2), rnd(-0.8, 0.8), rnd(0.4, 1.2), rnd(-0.8, 0.8), rnd(0.5, 1), m.size * 0.2, m.size * 0.8, 0.5, cDust, 2, -2);
    this.troutEaten = (this.troutEaten || 0) + 1;
    if (!this.msgT || this.msgT < 0.5 || /^You snapped up/.test(this.msg || '')) this.say(`You snapped up a sandling! +${xp} growth${this.troutEaten > 1 ? ` (${this.troutEaten} eaten)` : ''}.`, 2.5);
  }

  sandOff(dt) {
    this.sinceAir = this.air ? 0 : (this.sinceAir ?? 99) + dt;
    const w = this.worm;
    this.shake = Math.max(0, (this.shake || 0) - dt * 1.6);
    // Rising for a launch, just under the surface: the sand above the head
    // heaves, bulges and starts to pour aside before it breaks.
    if (this.air && this.thrust > 0) {
      const h = w.head, g0 = groundAt(h.x, h.z), under = g0 - h.y;
      if (under > 0 && under < w.R * 4) {
        const S = this.world.sand, R = w.R, n = Math.floor((60 + 40 * R) * dt + Math.random());
        for (let k = 0; k < n; k++) {
          const a = Math.random() * Math.PI * 2, rr = R * rnd(0.3, 2.2), x = h.x + Math.cos(a) * rr, z = h.z + Math.sin(a) * rr;
          S.emit(x, groundAt(x, z) + 0.05, z, Math.cos(a) * rnd(0.5, 2) * Math.sqrt(R + 0.5), rnd(0.8, 2.5) * Math.sqrt(R + 0.5), Math.sin(a) * rnd(0.5, 2) * Math.sqrt(R + 0.5),
            rnd(0.5, 1), R * 0.25, R * 0.8, 0.5, Math.random() < 0.5 ? cDust : cDustDark, 0.8, -9.8);
        }
        this.shake = Math.max(this.shake, 0.25);
      }
    }
    if (this.sinceAir > w.len / Math.max(this.speed, 1) + 1) return;
    const sp = w.spine, R = w.R, P = this.world.sand, N = sp.length;
    let prev = null;
    const reach = Math.max(2, Math.round((2 * R / w.len) * (N - 1)));
    for (let i = 0; i < N; i += 2) {
      const above = sp[i].y - w.rad[i] * 0.4 > groundAt(sp[i].x, sp[i].z);
      if (prev !== null && above !== prev) {
        // A crossing between ring i-2 and i. While the body is still rising out
        // after a launch, sand fountains up around it where it tears free and
        // dust boils off; on the way back in, a spray kicks out sideways.
        const c = sp[i], cr = w.rad[i], cg = groundAt(c.x, c.z), up = this.air && this.vy > 0;
        if (this.air) {
          const sq = Math.sqrt(cr * 2 + 0.5), m = Math.floor((260 + 160 * R) * dt + Math.random());
          for (let k = 0; k < m; k++) {
            const a = Math.random() * Math.PI * 2, out = up ? rnd(0.5, 2.5) * sq : rnd(2, 5) * sq;
            P.emit(c.x + Math.cos(a) * cr * 1.1, cg + 0.1, c.z + Math.sin(a) * cr * 1.1,
              Math.cos(a) * out, up ? rnd(0.35, 0.85) * this.vy + rnd(1, 3) : rnd(2, 5) * sq, Math.sin(a) * out,
              rnd(0.9, 1.8), cr * 0.4, cr * 1.2, 0.8, Math.random() < 0.5 ? cDust : cDustDark, 0.3, -9.8);
          }
          const Dd = this.world.dust, md = Math.floor((8 + 5 * R) * dt + Math.random());
          for (let k = 0; k < md; k++) {
            const a = Math.random() * Math.PI * 2;
            Dd.emit(c.x + Math.cos(a) * cr * 1.4, cg + cr * 0.5, c.z + Math.sin(a) * cr * 1.4, Math.cos(a) * rnd(0.5, 2), rnd(1, 3), Math.sin(a) * rnd(0.5, 2),
              rnd(2, 3.5), cr * 1.2, cr * 4.5, 0.4, Math.random() < 0.5 ? cDust : cDustDark, 0.8, 0.4);
          }
        }
        // sand sloughs off the rings just out of it
        const n = Math.floor((40 + 30 * R) * dt + Math.random());
        for (let k = 0; k < n; k++) {
          const ii = clamp(i + Math.round(rnd(-reach, reach)), 0, N - 1), p = sp[ii], rr = w.rad[ii];
          if (p.y - rr * 0.4 < groundAt(p.x, p.z)) continue;
          P.emit(p.x + rnd(-rr, rr) * 0.7, p.y + rr * 0.8, p.z + rnd(-rr, rr) * 0.7, rnd(-0.8, 0.8), rnd(-0.5, 0.6), rnd(-0.8, 0.8),
            rnd(0.9, 1.6), rr * 0.18, rr * 0.55, 0.55, Math.random() < 0.6 ? cDust : cDustDark, 0.3, -9.8);
        }
      }
      prev = above;
    }
  }

  splash(x, z, g, k) {
    this.shake = Math.max(this.shake || 0, 0.6 + 0.4 * k);   // the camera jolts
    // A slow, rolling plume of dust that hangs over the spot for a while.
    const D = this.world.dust, Rw = this.worm.R;
    const sq = Math.sqrt(Rw * 2 + 0.5);
    // A wave of sand rolling out across the ground in a ring, in two pulses.
    for (const [pulse, spd] of [[1, 1], [0.6, 0.55]]) {
      const m = Math.round((40 + Rw * 24) * k * pulse);
      for (let i = 0; i < m; i++) {
        const a = (i / m) * Math.PI * 2 + rnd(-0.1, 0.1), v = rnd(5, 8) * sq * spd;
        D.emit(x + Math.cos(a) * Rw * 1.3, g + Rw * 0.2, z + Math.sin(a) * Rw * 1.3, Math.cos(a) * v, rnd(0.5, 1.5) * sq, Math.sin(a) * v,
          rnd(1.4, 2.4), Rw * 1, Rw * 4, 0.55, Math.random() < 0.6 ? cDust : cDustDark, 1.6, -1.5);
      }
    }
    // Clods and grit flung high, falling back hard.
    const S = this.world.sand, fx0 = Math.sin(this.yaw), fz0 = Math.cos(this.yaw);
    for (let i = 0; i < Math.round((80 + Rw * 60) * k); i++) {
      const a = Math.random() * Math.PI * 2, out = rnd(1, 4) * sq;
      S.emit(x + Math.cos(a) * Rw * 0.8, g + Rw * 0.3, z + Math.sin(a) * Rw * 0.8,
        Math.cos(a) * out + fx0 * this.speed * 0.4, rnd(4, 9) * sq, Math.sin(a) * out + fz0 * this.speed * 0.4,
        rnd(1.2, 2.4), Rw * rnd(0.15, 0.3), Rw * rnd(0.25, 0.45), 1, Math.random() < 0.7 ? cDustDark : cDust, 0.15, -9.8);
    }
    // A curtain of sand thrown forward and up, like a bow wave.
    for (let i = 0; i < Math.round((40 + Rw * 28) * k); i++) {
      const sx = rnd(-1, 1), side = Math.sign(sx) || 1, v = rnd(2, 5) * sq;
      S.emit(x + fz0 * sx * Rw * 1.2, g, z - fx0 * sx * Rw * 1.2,
        fz0 * side * v * 0.8 + fx0 * this.speed * 0.6, rnd(3, 6) * sq, -fx0 * side * v * 0.8 + fz0 * this.speed * 0.6,
        rnd(1, 1.8), Rw * 0.4, Rw * 1.6, 0.6, cDust, 0.5, -9.8);
    }
    for (let i = 0; i < Math.round((10 + Rw * 8) * k); i++) {
      const a = Math.random() * Math.PI * 2, rr = Rw * rnd(0.5, 2);
      D.emit(x + Math.cos(a) * rr, g + Rw * rnd(0.3, 1.2), z + Math.sin(a) * rr, Math.cos(a) * rnd(0.5, 2), rnd(0.4, 1.4) * Math.sqrt(Rw + 0.5), Math.sin(a) * rnd(0.5, 2),
        rnd(3, 5), Rw * 1.4, Rw * 6, 0.28, Math.random() < 0.5 ? cDust : cDustDark, 0.7, 0.3);
    }
    const R = this.worm.R, P = this.world.sand, n = Math.round(30 + R * 20);
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    for (let i = 0; i < n * k; i++) {
      const a = Math.random() * Math.PI * 2, sp = rnd(1, 3.5) * Math.sqrt(R * 2 + 0.5);
      P.emit(x + Math.cos(a) * R * 1.2, g + 0.1, z + Math.sin(a) * R * 1.2,
        Math.cos(a) * sp + fx * this.speed * 0.3, rnd(1.5, 4) * Math.sqrt(R * 2 + 0.5), Math.sin(a) * sp + fz * this.speed * 0.3,
        rnd(1, 2.2), R * 0.6, R * 3, 0.6, cDust, 1.2, -6);
    }
  }

  // Shortcut (Ctrl+Shift+X): fill the current bar so you move on to the next
  // stage, or the next level as a worm. Stamina and health fill up too.
  skipAhead() {
    this.stamina = 1;
    if (this.hp !== undefined) this.hp = this.maxHp;
    if (this.stage === 'plankton') this.growth = 100;                       // changes next frame
    else if (this.stage === 'morph') this.morphT = Math.max(this.morphT, 3);
    else if (this.stage === 'maker') {
      this.fed = Math.max(this.fed, 45); this.water = 100; this.cystT = 0; this.setStage('cyst');
      this.say('You seal the water inside your body and bury yourself in a cyst…', 6);
    } else if (this.stage === 'cyst') this.cystT = Math.max(this.cystT, 6.5);
    else if (this.stage === 'worm' && this.worm) this.xp = Math.max(this.xp, xpNeeded(this.worm.L));   // levels up next frame
  }

  // For testing: jump straight to a stage.
  debugStage(s, level = 1) {
    if (!this.placed) this.place();
    if (this.worm) { this.worm.dispose(); this.worm = null; }
    if (s === 'worm') {
      this.setStage('worm'); this.level = level; this.hp = this.maxHp;
      this.makerMesh.visible = false; this.halo.visible = false; this.larva.visible = false;
      this.rebuildWorm(levelSize(level), this.x, this.z);
    } else this.setStage(s);
  }

  // Shot by escorts when near the surface (once big enough to notice).
  get pos() { return this.worm ? this.worm.head : v1.set(this.x, this.y, this.z); }
  get radius() { return this.worm ? this.worm.R * 2 + 1 : 0; }
  get vel() { return this._vel.set(Math.sin(this.yaw) * this.speed, 0, Math.cos(this.yaw) * this.speed); }
  get alive() { return !this.dead && !(this.paused && this.world.net && this.world.net.online) && this.stage === 'worm' && this.worm && this.worm.L >= 15 && !(this.covered ?? this.deep); }
  // You smashed a harvester: the spice it held spills into you.
  wreckedHarvester() {
    if (!this.worm) return;
    this.xp += xpForLevels(this.worm.L, HARVESTER_LEVELS);
    { const s = this.stats || (this.stats = {}); s.harvesters = (s.harvesters || 0) + 1; }
    this.rewardNote = `You wrecked the harvester! Its spice spills into you: +${HARVESTER_LEVELS} levels.`;
    if (this.world.sfx) this.world.sfx.play('boom');
    this.say(this.rewardNote, 6);
  }

  // Your health grows as you level up (see maxHp), so a big worm can take far
  // more ornithopter fire than a young one.
  get maxHp() { return Math.round((100 + HP_PER_LEVEL * Math.max(0, (this.level || 1) - 1)) * traitK(this.genes, 'hardy')); }
  // A trait's multiplier (genes.js): strong, hardy, swift, glutton, hide, healer, tireless.
  tk(key) {
    let k = traitK(this.genes, key);
    if (key === 'hide') k *= this.scarArmor();
    if (key === 'healer' && (this.scars || []).length >= 12) k *= 1.1;   // 12 scars: +10% healing (user)
    return k;
  }
  // 11 scars: 5% less damage; 12 scars: 10% less (user, 2026-12-20).
  scarArmor() { const n = (this.scars || []).length; return n >= 12 ? 0.9 : n >= 11 ? 0.95 : 1; }
  damage(n) { if (this.dead) return; this.hp -= n * 2 * this.tk('hide'); if (this.hp <= 0) this.perish('Ornithopter fire cut you down.'); }
}
