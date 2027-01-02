// Cradle of Dust: the Mudtusk, a wild boar as heavy as a hippo that digs up
// the mud walls round the waters. His feet stand on the real ground (each leg
// bends to reach its foot), and his body leans, sinks and sways with them.
import * as THREE from 'three';
import { rnd, clamp, angleTo } from '../util.js';
import { TAU, waters, rimDist, inside, groundAt, dryAt, ss } from './land.js';
import { waterLift } from './pond.js';
import shape from './mudtusk-shape.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), frac = (v) => v - Math.floor(v);

// ---------- his looks ----------
export function unpack([n, ni, s]) {
  const b = Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); let at = 0;
  const take = (T, k) => { const a = new T(b.buffer, at, k); at = Math.ceil((at + a.byteLength) / 4) * 4; return a; };
  const p = Float32Array.from(take(Int16Array, n * 3), (v) => v / 12000), nr = take(Int8Array, n * 3), c = Float32Array.from(take(Uint8Array, n * 3), (v) => (v / 255) ** 2), f = Float32Array.from(take(Uint8Array, n), (v) => v / 2000);
  const g = new THREE.BufferGeometry(), at4 = (T, k) => new THREE.BufferAttribute(take(T, n * 4), 4, k);
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(nr, (v) => v / 127), 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('aFur', new THREE.BufferAttribute(f, 1));
  g.setAttribute('skinIndex', at4(Uint8Array, false)); g.setAttribute('skinWeight', at4(Uint8Array, true)); g.setIndex(new THREE.BufferAttribute(take(Uint16Array, ni), 1)); return g;
}
export const NOISE = `
  float h3(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  float n3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }`;
const MUD = 'c = mix(c, vec3(.105, .062, .036) * (.7 + .6 * n3(vO * 14.)), smoothstep(.62, .3, vO.y + .22 * n3(vO * 6.)) * .85);';
function hide(key, { shells = false, hard = false } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: hard ? 0.4 : 0.86, side: shells || hard ? THREE.DoubleSide : THREE.FrontSide });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aFur; varying vec3 vO; varying float vF;' + (shells ? 'attribute float aH; varying float vH;' : ''))
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = position; vF = aFur;' + (shells ? `
        vH = aH; { vec3 cb = vec3(0., -.35, -1.); cb = normalize(cb - normal * dot(cb, normal) + 1e-4); transformed += aFur * (normal * aH * (1. - .35 * aH) + cb * aH * aH * .75); }` : ''));
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vO; varying float vF;' + (shells ? 'varying float vH;' : '') + NOISE)
      .replace('#include <color_fragment>', '#include <color_fragment>\n{ vec3 c = diffuseColor.rgb;' + (hard ? `
        if (vF < .06) { c *= .72 + .4 * n3(vO * vec3(9., 30., 9.)); c = mix(c, vec3(.12, .07, .035), smoothstep(.45, .7, n3(vO * 9.) * .6 + n3(vO * 24.) * .4 + (2.1 - vO.z) * -.12)); }` : shells ? `
        if (vF < .004) discard;   // every bristle is a dot that gets smaller, layer by layer
        vec3 q = vO * 92. + 2.6 * vec3(n3(vO * 37.), n3(vO * 41. + 9.), n3(vO * 39. + 23.)), i = floor(q), o = fract(q) - .5 - .5 * (vec3(h3(i), h3(i + 17.), h3(i + 31.)) - .5); float ln = .5 + .5 * n3(vO * 32.);
        if (vH > ln || length(o) > .5 * (1. - vH / ln * .75)) discard;
        c *= mix(.45, 1.9, vH) * (1. + (h3(i) - .5) * .7 * smoothstep(1.2, .3, length(fwidth(q)))) * (.7 + .7 * n3(vO * vec3(18., 18., 4.))); c = mix(c, vec3(dot(c, vec3(.35, .5, .15))) * vec3(1.12, 1., .86), .3); ${MUD}` : `
        c *= mix(1., .5, smoothstep(.004, .03, vF)) * (.8 + .4 * n3(vO * 60.)); ${MUD}`) + ' diffuseColor.rgb = c; }')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + (hard ? 'if (vF > .06) roughnessFactor = .7;' : ''));
  };
  m.customProgramCacheKey = () => 'mudtusk' + key; return m;
}
const eyeMat = () => {   // dark brown, nearly black, with a wet shine
  const m = new THREE.MeshStandardMaterial({ roughness: 0.08 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = normalize(position);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;').replace('#include <color_fragment>', `
      { vec3 v = normalize(vO); float d = length(v.xy); vec3 c = vec3(.05, .035, .028); if (v.z > 0.) { c = mix(c, vec3(.029, .012, .005) * mix(1.6, .4, smoothstep(.45, .84, d)), smoothstep(.87, .81, d)); c *= mix(.15, 1., smoothstep(.92, 1.08, length(v.xy / vec2(.42, .3)))); } diffuseColor.rgb = c; }`);
  };
  m.customProgramCacheKey = () => 'mudtuskeye'; return m;
};
export const furry = (g, n) => { const f = new THREE.InstancedBufferGeometry(); f.index = g.index; for (const k in g.attributes) f.setAttribute(k, g.attributes[k]); f.setAttribute('aH', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n }, (_, i) => (i + 1) / n), 1)); f.instanceCount = n; return f; };
let kit = null;
function parts() {
  if (kit) return kit;
  const near = unpack(shape.near), far = unpack(shape.far), low = unpack(shape.low), hard = unpack(shape.hard);
  const skin = hide('skin'), fur = hide('fur', { shells: true });
  return (kit = { skin, fur, hard: hide('hard', { hard: true }), eye: eyeMat(), ball: new THREE.SphereGeometry(0.029, 20, 14), blind: new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), near, far, low, tusks: hard, fur1: furry(near, 14), fur2: furry(far, 9), fur3: furry(far, 5) });
}

// ---------- his bones ----------
const Jt = shape.joints.map((j) => V(...j)), LEGS = shape.legs.map((l, i) => {
  const hip = V(...l.hip), knee = V(...l.knee), ankle = V(...l.ankle), foot = V(...l.foot);
  return { hip, knee, ankle, foot, pole: l.pole, bone: 8 + i * 3, from: i < 2 ? 1 : 0, a: hip.distanceTo(knee), b: knee.distanceTo(ankle), d1: knee.clone().sub(hip).normalize(), d2: ankle.clone().sub(knee).normalize(), up: ankle.clone().sub(foot) };
});
const WALK = [0.25, 0.75, 0, 0.5], TROT = [0.5, 1, 0, 0.5];   // when in his stride each foot leaves the ground (left front, right front, left hind, right hind)
const e1 = new THREE.Euler(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), qB = new THREE.Quaternion(), m1 = new THREE.Matrix4(), root = new THREE.Matrix4(), one = V(1, 1, 1);
const hip = V(), foot = V(), ank = V(), kn = V(), u = V(), pole = V(), t1 = V(), t2 = V();
// M = parent · (a turn of x, y, z round this joint)
export function turn(M, parent, j, x, y, z) { q1.setFromEuler(e1.set(x, y, z, 'YXZ')); m1.compose(j, q1, one); t1.copy(j).negate(); m1.multiply(root2.makeTranslation(t1.x, t1.y, t1.z)); M.multiplyMatrices(parent, m1); }
const root2 = new THREE.Matrix4();
// M: the bone that lay from `at` (its rest place) now starts at `to`, turned by q.
export function lay(M, at, to, q) { t1.copy(at).negate().applyQuaternion(q).add(to); M.compose(t1, q, one); }
export const spring = (s, to, k, c, dt) => { s.v += (k * (to - s.x) - c * s.v) * dt; s.x += s.v * dt; return s.x; };
// The ground a foot stands on: mud banks too, but not the water's surface.
export const footing = (x, z) => groundAt(x, z) + (rimDist(x, z) > 0 ? waterLift(x, z) : 0);

export class Mudtusk {
  constructor(scene) {
    const k = parts(), G = this.g = new THREE.Group(); G.matrixAutoUpdate = false;
    this.bones = Array.from({ length: 20 }, () => { const b = new THREE.Bone(); b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; return b; });
    this.sk = new THREE.Skeleton(this.bones, this.bones.map(() => new THREE.Matrix4()));
    const mesh = (g, m) => { const o = new THREE.SkinnedMesh(g, m); o.bindMode = 'detached'; o.bind(this.sk, new THREE.Matrix4()); o.boundingSphere = new THREE.Sphere(V(0, 0.9, 0), 2.4); o.receiveShadow = true; G.add(o); return o; };
    this.body = mesh(k.near, k.skin); this.fur = mesh(k.fur1, k.fur); this.tusk = mesh(k.tusks, k.hard); this.tusk.castShadow = true; this.shade = mesh(k.low, k.blind); this.shade.castShadow = true; this.shade.receiveShadow = false;
    this.eyes = [1, -1].map((s) => { const o = new THREE.Mesh(k.ball, k.eye), z = V(shape.gaze[0] * s, shape.gaze[1], shape.gaze[2]).normalize(); o.matrixAutoUpdate = false; o.userData.at = new THREE.Matrix4().compose(V(shape.eye[0] * s, shape.eye[1], shape.eye[2]), new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), z), one); G.add(o); return o; });
    scene.add(G); Object.assign(this, { x: 0, z: 0, y: 0, yaw: 0, v: 0, w: 0, ph: 0, t: rnd(0, 99), want: 0, to: 0, dig: -1, ear: [0, 0], earT: 1, look: 0 });
    this.legs = LEGS.map((l) => ({ l, x: 0, y: 0, z: 0, s: -1, T: 1, a: V(), b: V(), lift: 0, bend: 0 }));
    for (const s of ['by', 'pit', 'rol', 'nkY', 'nkP', 'hdP', 'tlY', 'tlP']) this[s] = { x: 0, v: 0 };
  }
  place(x, z, yaw) {
    Object.assign(this, { x, z, yaw, v: 0, w: 0, to: yaw, dig: -1 }); for (const f of this.legs) { this.home(f, 0, t2); f.x = t2.x; f.z = t2.z; f.y = footing(f.x, f.z); f.s = -1; }
    this.stand(1); this.by.x = this.flat; this.by.v = 0;
  }
  // Where this foot belongs, t seconds from now.
  home(f, t, out) { const y = this.yaw + this.w * t, c = Math.cos(y), s = Math.sin(y), { x, z } = f.l.foot, d = this.v * t; return out.set(this.x + Math.sin(this.yaw + this.w * t / 2) * d + x * c + z * s, 0, this.z + Math.cos(this.yaw + this.w * t / 2) * d + z * c - x * s); }
  lift(f, T, on) { f.s = 0; f.T = T; f.a.set(f.x, f.y, f.z); f.on = on; f.seen = 0; this.aim(f); }
  aim(f) { this.home(f, f.T * (1 - Math.max(0, f.s)) + f.on, f.b); f.b.y = footing(f.b.x, f.b.z); f.seen++; }
  // The lie of the land from his four feet: how high, how steep, how far over to one side.
  stand(k) { const [a, b, c, d] = this.legs.map((f) => (f.s < 0 ? f.y : f.a.y + (f.b.y - f.a.y) * f.s)); this.flat = (a + b + c + d) / 4; const p = Math.atan2((c + d - a - b) / 2, 1.4) * 0.85, r = Math.atan2((a + c - b - d) / 2, 0.65) * 0.7; this.pt = (this.pt || 0) + (p - (this.pt || 0)) * k; this.rl = (this.rl || 0) + (r - (this.rl || 0)) * k; }
  // want: the speed he's after, to: the way he wants to face, dig: 0 … 1 through one scoop (-1: not digging), look: where his head turns.
  move(dt) {
    this.t += dt; const off = angleTo(this.yaw, this.to), top = this.rage && this.v > 3 ? 0.55 : 0.75 + 0.4 * this.v + (this.head > 0.4 ? 1.6 : this.mood === 'go' ? 0.7 : 0), go = this.want * clamp(1.25 - Math.abs(off) * 0.8, 0.12, 1);
    this.a = clamp((go - this.v) * 4, this.rage ? -9 : -5, this.rage ? 9 : 2.6); this.v = Math.max(0, this.v + this.a * dt); const w = clamp(off * 3, -top, top); this.w += (w - this.w) * Math.min(1, dt * 5); this.yaw += this.w * dt;
    this.x += Math.sin(this.yaw) * this.v * dt; this.z += Math.cos(this.yaw) * this.v * dt;
  }
  step(dt) {   // his feet
    const v = this.v, run = ss(1.5, 2.8, v), duty = 0.68 - 0.18 * run - 0.05 * ss(3.4, 4.6, v), len = 0.7 + 0.25 * v, rate = v / len, still = v < 0.12, air = Math.min(0.5, (1 - duty) / Math.max(rate, 0.1)), on = still ? 0.22 : Math.min(0.4, duty / rate * 0.5); if (!still) this.ph += rate * dt;
    let up = 0; for (const f of this.legs) if (f.s >= 0) up++;
    if (still) {   // standing or turning on the spot: the foot furthest from its place steps, and with it the one across
      let worst = null, most = 0.12; for (const f of this.legs) if (f.s < 0) { this.home(f, 0, t2); const d = Math.hypot(f.x - t2.x, f.z - t2.z); if (d > most) { most = d; worst = f; } }
      if (worst && (!up || (up === 1 && this.legs[3 - this.legs.indexOf(worst)].s >= 0))) { this.lift(worst, 0.3, 0.22); up++; }
      if (this.paw && !up && (this.pawT = (this.pawT || 0) - dt) < 0) { this.pawT = 0.16; this.lift(this.legs[0], 0.24, 0); up++; if (this.onFoot) this.onFoot(this.legs[0], 3); }   // (he stamps)
    }
    this.legs.forEach((f, i) => {
      if (f.s < 0) {
        this.home(f, 0, t2); const far = Math.hypot(f.x - t2.x, f.z - t2.z);
        if (!still) { const p = frac(this.ph + WALK[i] + (TROT[i] - WALK[i]) * run), left = (1 - p) / (1 - duty); if ((p >= duty && left > 0.55) || far > 0.62 || (f.over > 0.06 && up < 3)) { this.lift(f, (left < 1 && left > 0.4 ? left : 0.7) * air, on); up++; } }
        if (f.s < 0) { f.bend += (0 - f.bend) * Math.min(1, dt * 12); f.lift = 0; return; }
      }
      f.T = Math.min(f.T, Math.max(air, 0.16)); f.on = on; f.s += dt / f.T; if (f.s < 0.75 && f.s > 0.3 * f.seen) this.aim(f);
      const s = Math.min(1, f.s), k = s * s * (3 - 2 * s), high = 0.09 + 0.035 * v; f.x = f.a.x + (f.b.x - f.a.x) * k; f.z = f.a.z + (f.b.z - f.a.z) * k; f.lift = high * Math.sin(Math.PI * Math.pow(s, 0.8)); f.y = f.a.y + (f.b.y - f.a.y) * k + f.lift; f.bend = (0.75 + 0.08 * v) * Math.sin(Math.PI * Math.min(1, s * 1.35)) - 0.22 * ss(0.6, 0.9, s) * (1 - ss(0.94, 1, s));
      if (f.s >= 1) { f.s = -1; f.y = f.b.y; f.lift = 0; this.by.v -= 0.1 + 0.07 * v; this.pit.v += (i < 2 ? 0.12 : -0.1) * (0.4 + 0.3 * v); if (this.onFoot) this.onFoot(f, v); }
    });
    this.stand(Math.min(1, dt * 9));
  }
  pose(dt) {
    const B = this.bones, M = (i) => B[i].matrixWorld, v = this.v, a = this.ph * TAU, mv = ss(0.05, 0.6, v), run = ss(1.5, 2.8, v), d = this.dig; let dn = this.head || 0, hd = 0, tw = 0, push = 0, low = 0;
    if (d >= 0) { const down = ss(0, 0.3, d) - ss(0.5, 0.64, d), up = ss(0.52, 0.68, d) - ss(0.78, 1, d); dn = 0.62 * down - 0.34 * up; hd = 0.3 * down - 0.5 * up; tw = (this.side || 1) * (0.3 * up - 0.12 * down); push = 0.2 * ss(0.3, 0.52, d) - 0.2 * ss(0.62, 0.95, d); low = 0.09 * down - 0.05 * up; }
    const n = dt > 0.034 ? 3 : 2, h = Math.min(0.06, dt) / n, breath = Math.sin(this.t * 1.9);
    for (let i = 0; i < n; i++) {
      spring(this.by, this.flat - 0.03 - 0.013 * v - low * 0.5 + (0.008 + 0.007 * v) * Math.cos(2 * a + 0.6) * mv, 130, 15, h); if (Math.abs(this.by.x - this.flat) > 0.3) { this.by.x = this.flat; this.by.v = 0; }
      spring(this.pit, -0.035 * (this.a || 0) * 0.5 + low + 0.012 * v * Math.sin(2 * a) * mv, 90, 11, h); spring(this.rol, -this.w * v * 0.035 + 0.028 * Math.sin(a) * mv * (1 - 0.6 * run), 80, 12, h);
      spring(this.nkY, clamp(this.look, -0.75, 0.75) * 0.6 + clamp(this.w * 0.35, -0.35, 0.35), 42, 7.5, h); spring(this.nkP, dn - this.pt * 0.35 + 0.1 * (this.nose || 0) - 0.05 * run + (0.03 + 0.014 * v) * Math.sin(2 * a + 1.9) * mv, d >= 0 ? 150 : 60, d >= 0 ? 17 : 9, h); spring(this.hdP, hd - this.nkP.x * 0.25 + 0.22 * (this.nose || 0) + (0.02 + 0.008 * v) * Math.sin(2 * a + 0.8) * mv, d >= 0 ? 170 : 60, d >= 0 ? 17 : 8, h);
      spring(this.tlY, -this.w * 0.5 + 0.18 * Math.sin(a) * mv + 0.35 * Math.max(0, Math.sin(this.t * 0.7)) ** 6 * Math.sin(this.t * 11), 50, 5, h); spring(this.tlP, 0.25 * run - this.by.v * 0.3, 55, 5, h);
    }
    if ((this.earT -= dt) < 0) { this.earT = rnd(0.6, 4); this.ear[Math.random() * 2 | 0] = 1; } this.ear = this.ear.map((e) => Math.max(0, e - dt * 3.5));
    qB.setFromEuler(e1.set(this.pt + this.pit.x, this.yaw, this.rl + this.rol.x, 'YXZ')); const gy = this.y = this.flat, s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    root.compose(t2.set(s * push, this.by.x - gy, c * push), qB, one); this.g.matrix.makeTranslation(this.x, gy, this.z); this.g.matrixWorldNeedsUpdate = true;
    const sway = 0.05 * mv * (1 - 0.5 * run), bend = clamp(this.w * 0.12, -0.14, 0.14);
    turn(M(0), root, Jt[0], 0, -bend - sway * Math.sin(a) * 0.8, 0.8 * sway * Math.cos(a)); turn(M(1), root, Jt[1], -breath * 0.005, bend + sway * Math.sin(a) * 0.7, -0.6 * sway * Math.cos(a));
    turn(M(2), M(1), Jt[2], this.nkP.x, this.nkY.x * 0.6, tw * 0.4); turn(M(3), M(2), Jt[3], this.hdP.x, this.nkY.x * 0.7, tw); const flick = (e) => Math.sin(e * 16) * e * 0.5, back = 0.35 * run;
    turn(M(4), M(3), Jt[4], -back + flick(this.ear[0]), 0, -flick(this.ear[0]) * 0.6); turn(M(5), M(3), Jt[5], -back + flick(this.ear[1]), 0, flick(this.ear[1]) * 0.6); turn(M(6), M(0), Jt[6], this.tlP.x, this.tlY.x * 0.6, this.tlY.x * 0.5); turn(M(7), M(6), Jt[7], this.tlP.x * 0.8, this.tlY.x, this.tlY.x);
    // Legs: the foot is where it stands; the joints above find their own place.
    let short = 0;
    for (const f of this.legs) {
      const l = f.l; foot.set(f.x - this.x, f.y - gy, f.z - this.z); this.home(f, 0, t2); const ahead = (f.x - t2.x) * s + (f.z - t2.z) * c;
      hip.copy(l.hip); hip.z += clamp(ahead * 0.22, -0.09, 0.09); hip.y -= 0.02 * (f.lift ? 0 : 1); hip.applyMatrix4(M(l.from));
      q2.setFromEuler(e1.set(f.bend - ahead * 0.45, this.yaw, 0, 'YXZ')); ank.copy(l.up).applyQuaternion(q2).add(foot);
      u.subVectors(ank, hip); let D = u.length(); const most = l.a + l.b - 0.002; f.over = D - most; short = Math.max(short, f.over); u.divideScalar(D || 1); if (D > most) { D = most; ank.copy(hip).addScaledVector(u, D); } D = Math.max(D, Math.abs(l.a - l.b) + 0.02);
      const along = (l.a * l.a + D * D - l.b * l.b) / (2 * D), side = Math.sqrt(Math.max(0, l.a * l.a - along * along)); pole.set(0, 0, l.pole).applyQuaternion(qB); pole.addScaledVector(u, -pole.dot(u)).normalize(); kn.copy(hip).addScaledVector(u, along).addScaledVector(pole, side);
      for (const [b, d0, p, r, e] of [[0, l.d1, hip, l.hip, kn], [1, l.d2, kn, l.knee, ank]]) { t2.copy(d0).applyQuaternion(qB); q1.setFromUnitVectors(t2, t1.subVectors(e, p).normalize()).multiply(qB); lay(M(l.bone + b), r, p, q1); }
      lay(M(l.bone + 2), l.ankle, ank, q2);
    }
    this.short = short;   // (how much a leg came short of its foot: tests look at this)
    for (const e of this.eyes) e.matrix.multiplyMatrices(M(3), e.userData.at), e.matrixWorldNeedsUpdate = true;
  }
  // The further away, the plainer.
  dress(d, k = 1) { const p = parts(); d *= k; this.g.visible = d < 130; this.body.geometry = d < 11 ? p.near : p.far; this.fur.visible = d < 38; this.fur.geometry = d < 9 ? p.fur1 : d < 18 ? p.fur2 : p.fur3; for (const e of this.eyes) e.visible = d < 30; }
}

// ---------- what they do ----------
const NOSE = 1.75, clear = V();
// Knocked into the air: whoever it is (o) flies, lands and lies there a moment. False once it's over.
export function toss(o, x, z, v, up, daze) { const l = Math.hypot(o.x - x, o.z - z) || 1; o.fl = { x: (o.x - x) / l * v, z: (o.z - z) / l * v, up, h: 0.01, daze }; o.v = 0; }
export function fly(o, dt, walk) {
  const f = o.fl; if (f.h > 0) { f.up -= 14 * dt; f.h = Math.max(0, f.h + f.up * dt); const y = o.yaw, v = Math.hypot(f.x, f.z); o.yaw = Math.atan2(f.x, f.z); walk(o, v * dt); o.yaw = y + 10 * dt; o.ph += dt * 20; } else { f.daze -= dt; o.ph += dt * 3; }
  if (f.daze < 0) { o.fl = null; return false; } return true;
}
export class Mudtusks {
  // on: { block(x, z): what stands in this 6 m square, scoop(x, z), step(x, z, v), eaten(b) }
  constructor(scene, pond, on) { this.scene = scene; this.pond = pond; this.on = on; this.list = []; this.spare = []; this.wait = 25; this.lookT = 0; this.off = false; }
  // While the jungle loads: one of them drawn once, deep under the ground, so that nothing stutters when the first comes along.
  warm(cam, draw) { const b = new Mudtusk(this.scene), d = cam.getWorldDirection(clear); b.place(cam.position.x + d.x * 12, cam.position.z + d.z * 12, 0); b.flat -= 9; b.by.x = b.flat; b.dress(1); b.pose(0.01); const all = (on) => b.g.children.forEach((o) => { o.frustumCulled = on; }); all(false); draw(); all(true); b.g.visible = false; this.spare.push(b); }
  hides() { return this.list.map((b) => b.g); }
  add(x, z, yaw) { const b = this.spare.pop() || new Mudtusk(this.scene); b.g.visible = true; b.place(x, z, yaw); Object.assign(b, { mood: 'roam', moodT: rnd(2, 6), goal: null, full: 0, job: null, stuck: 0, side: 1, look: 0, nose: 0, want: 0, thinkT: 0, cool: 3, tries: 0, rage: false, paw: false, head: 0 }); b.onFoot = (f, v) => this.on.step(f.x, f.z, v); this.list.push(b); return b; }
  drop(b) { b.g.visible = false; this.spare.push(b); this.list.splice(this.list.indexOf(b), 1); }
  // Good ground for him: green, dry-footed and with nothing in the way.
  open(x, z, r = 0.75) { if (!inside(x, z, 70) || rimDist(x, z) < 0.9 || dryAt(x, z) > 0.55) return false; for (const b of this.on.block(x, z)) if (Math.hypot(x - b.x, z - b.z) < b.r + r) return false; return true; }
  // Whose wall smells of fresh mud? (Never the first pond's.)
  smell(b) {
    let best = null, far = 75;
    for (const w of waters) { if (w.id === 0 || w.done || !w.fill || w.sealed < 0.06) continue; if (Math.hypot(w.x - b.x, w.z - b.z) - w.max > far) continue;
      for (let i = 0; i < w.seg; i++) { if (w.fill[i] < 0.35) continue; const a = (i + 0.5) / w.seg * TAU, c = Math.cos(a), s = Math.sin(a), r = w.R(a), x = w.x + c * (r + NOSE), z = w.z + s * (r + NOSE), d = Math.hypot(x - b.x, z - b.z) + (b.job && b.job.w === w ? 0 : 4); if (d < far && !this.list.some((o) => o !== b && o.job && o.job.w === w && Math.abs(o.job.i - i) < 4) && !(b.no && b.no.has(w.id + ':' + i)) && this.open(x, z, 0.4)) { far = d; best = { w, i, x, z, yaw: Math.atan2(-c, -s) }; } } }
    return best;
  }
  scare(b, x, z, s = 13) { b.mood = 'flee'; b.moodT = s; b.job = null; b.dig = -1; b.full = rnd(60, 90); b.rage = b.paw = false; b.head = 0; b.cool = 10; b.tries = 0; b.away = { x, z }; }
  warnOff(b, s) { b.mood = 'warn'; b.moodT = s; b.dig = -1; b.rage = false; b.paw = true; b.head = 0.45; b.want = 0; this.on.snort(b); }
  calm(b, s) { b.rage = b.paw = false; b.head = 0; b.tries = 0; b.cool = s; b.mood = b.job ? 'go' : 'roam'; b.moodT = b.job ? 45 : 1; b.thinkT = 0; b.goal = null; }
  spent(b, s) { b.mood = 'spent'; b.moodT = s; b.rage = b.paw = false; b.head = 0.5; b.want = 0; b.to = b.yaw; }
  // Against sandlings he stands his ground: he stamps, then charges. He's fast, but hardly turns: into a tree he knocks himself silly, and after three misses he's out of breath. That's when a dash sends him off.
  fight(b, you, dt, dx, dz, d) {
    const s = Math.sin(b.yaw), c = Math.cos(b.yaw), a = Math.atan2(dx, dz);
    if (b.mood === 'warn') { b.want = 0; b.to = a; if (d > 17 || you.binding) this.calm(b, 3); else if (b.moodT < 0 && Math.abs(angleTo(b.yaw, a)) < 0.2) { b.mood = 'charge'; b.moodT = 2.6; b.rage = true; b.paw = false; b.head = 0.3; b.gone = 0; } return; }
    if (b.mood === 'spent') { b.want = 0; b.look = 0.9 * Math.sin(b.t * 3.2); if (b.moodT < 0) this.calm(b, 3); return; }
    const past = dx * s + dz * c < -0.4; if (!past) b.to = a; b.gone = past ? b.gone + b.v * dt : 0; b.want = 8;
    const hit = (f, r, v, up, daze) => { const x = f.x - b.x, z = f.z - b.z, k = clamp(x * s + z * c, 0, 1.5); if (f.fl || Math.hypot(x - s * k, z - c * k) > 0.62 + r) return false; toss(f, b.x - s, b.z - c, v, up, daze); return true; };
    if (b.v > 2.5) {
      for (const f of this.on.others()) if (Math.abs(f.x - b.x) < 3 && Math.abs(f.z - b.z) < 3) hit(f, f.s * 0.4, rnd(3, 5), rnd(3, 5), rnd(1.5, 3));
      if (!you.binding && hit(you, 0.2, 6.5, 5.5, 0.9)) { b.nkP.v -= 7; b.hdP.v -= 6; this.on.hit(b); this.calm(b, 9); return; }
      for (const o of [1.35, 1.75]) for (const k of this.on.block(b.x + s * o, b.z + c * o)) if (k.r > 0.14 && Math.hypot(b.x + s * o - k.x, b.z + c * o - k.z) < k.r + 0.25) { b.v *= 0.1; b.nkP.v += 5; this.spent(b, 4.5); this.on.crash(b, k); return; }
    }
    const x = b.x + s * (1.4 + b.v * 0.3), z = b.z + c * (1.4 + b.v * 0.3);
    if (b.moodT < 0 || b.gone > 4 || rimDist(x, z) < 0.9 || !inside(x, z, 70)) { if (++b.tries >= 3) this.spent(b, 5); else this.warnOff(b, 0.8); }
  }
  // The way to go to get to (x, z) without walking into anything.
  steer(b, x, z) {
    const a0 = Math.atan2(x - b.x, z - b.z), D = Math.hypot(x - b.x, z - b.z); let best = a0, top = -1e9;
    for (let k = 0; k < 13; k++) { const o = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.32, a = a0 + o, sn = Math.sin(a), cs = Math.cos(a); let free = 0; for (const d of [1, 2, 3.2, 4.6]) { if (d > D + 0.6) { free = 4.6; break; } if (!this.open(b.x + sn * d, b.z + cs * d, b.job && D < 3 ? 0.4 : 0.7)) break; free = d; } const sc = free * 1.1 - Math.abs(o) * 1.5 - Math.abs(angleTo(b.yaw, a)) * 0.45; if (sc > top) { top = sc; best = a; } }
    return best;
  }
  think(b, you, dt) {
    const dx = you.x - b.x, dz = you.z - b.z, d = Math.hypot(dx, dz), s = Math.sin(b.yaw), c = Math.cos(b.yaw), along = clamp(dx * s + dz * c, -0.9, 1.5), near = Math.hypot(dx - s * along, dz - c * along); b.near = near; b.full -= dt; b.moodT -= dt; b.nose = 0; b.look = 0; b.cool -= dt;
    if (you.kind === 'worm') { const R = you.len / 30; if (near < R + 0.55 && !you.deep) { this.on.eaten(b); return false; } if (d < 12 + R * 6 && b.mood !== 'flee') this.scare(b, you.x, you.z, 9); }
    else if (near < 1.15 && Math.abs(you.v) > 3.9 && !you.fl && b.mood !== 'flee' && b.mood !== 'charge') {   // a dash into him: he's off if he's spent; if not, you bounce, and he's cross
      this.on.bump(b); if (b.mood === 'spent') this.scare(b, you.x, you.z, 14); else { toss(you, b.x + s * along, b.z + c * along, 3.5, 2.6, 0.15); if (b.mood !== 'warn') this.warnOff(b, 0.9); }
    } else if (b.cool < 0 && d < 9 && !you.fl && !you.binding && (b.mood === 'roam' || b.mood === 'go' || b.mood === 'dig')) this.warnOff(b, 1.1);
    if (b.mood === 'warn' || b.mood === 'charge' || b.mood === 'spent') { if (you.kind === 'sand') this.fight(b, you, dt, dx, dz, d); else this.calm(b, 3); return true; }
    if (b.mood === 'flee') { const f = b.away; if (b.moodT < 0) { b.mood = 'roam'; b.moodT = 3; b.goal = null; } else { const l = Math.hypot(b.x - f.x, b.z - f.z) || 1; if ((b.thinkT -= dt) < 0) { b.thinkT = 0.25; b.to = this.steer(b, b.x + (b.x - f.x) / l * 14, b.z + (b.z - f.z) / l * 14); } b.want = 4.5; return true; } }
    if (b.full < 0 && !b.job && (b.smellT = (b.smellT || 0) - dt) < 0) { b.smellT = 1.2; b.job = this.smell(b); if (b.job) { b.mood = 'go'; b.moodT = 45; b.scoops = b.scoops > 0 ? b.scoops : 18; b.thinkT = 0; } }
    const j = b.job;
    if (j) {
      const D = Math.hypot(j.x - b.x, j.z - b.z);
      if (j.w.done || b.moodT < 0) { if (!j.w.done) { (b.no || (b.no = new Set())).add(j.w.id + ':' + j.i); } b.job = null; b.mood = 'roam'; b.moodT = 2; b.dig = -1; return true; }
      if (b.mood === 'go') {
        if (D < 0.5) { b.want = 0; b.to = j.yaw; if (Math.abs(angleTo(b.yaw, j.yaw)) < 0.15 && b.v < 0.15) { b.mood = 'dig'; b.dig = 0; b.here = 0; b.moodT = 40; } }
        else { if ((b.thinkT -= dt) < 0) { b.thinkT = 0.25; b.to = D < 2.2 ? Math.atan2(j.x - b.x, j.z - b.z) : this.steer(b, j.x, j.z); } b.want = D > 9 ? 4 : D > 2 ? 2 : 0.9; }
        return true;
      }
      b.want = 0; b.to = j.yaw; const was = b.dig; b.dig += dt / 1.45;
      if (was < 0.55 && b.dig >= 0.55) { const w = j.w, x = j.x + Math.sin(j.yaw) * NOSE, z = j.z + Math.cos(j.yaw) * NOSE; for (const [o, q] of [[0, 1], [1, 0.8], [-1, 0.8], [2, 0.35], [-2, 0.35]]) { const i = (j.i + o + w.seg) % w.seg; w.fill[i] = Math.max(0, w.fill[i] - q); } w.dirty = w.moved = true; b.scoops--; this.on.scoop(x, z, b); for (const f of this.on.others()) if (!f.fl && Math.abs(f.x - x) < 2.4 && Math.abs(f.z - z) < 2.4 && Math.hypot(f.x - x, f.z - z) < 2.4) toss(f, x + Math.sin(j.yaw) * 0.6, z + Math.cos(j.yaw) * 0.6, rnd(2, 4), rnd(3, 4.6), rnd(2, 3.5)); }   // (and whoever is building there goes flying)
      if (b.dig >= 1) { b.dig = 0; b.side = -b.side; if (b.scoops <= 0) { b.job = null; b.dig = -1; b.full = rnd(35, 60); b.mood = 'roam'; b.moodT = 0; b.goal = null; } else if (++b.here >= 6) { b.dig = -1; b.job = this.smell(b); if (b.job) { b.mood = 'go'; b.moodT = 30; b.thinkT = 0; } else { b.mood = 'roam'; b.moodT = 0; } } }
      return true;
    }
    // Nothing to dig: he wanders and roots about in the leaves.
    if (b.goal) { const D = Math.hypot(b.goal.x - b.x, b.goal.z - b.z); if ((b.thinkT -= dt) < 0) { b.thinkT = 0.3; b.to = this.steer(b, b.goal.x, b.goal.z); } b.want = 1.05; if (D < 1.2 || b.moodT < 0) { b.goal = null; b.moodT = rnd(4, 10); } }
    else { b.want = 0; b.nose = ss(0, 1, Math.sin(b.t * 0.55) * 1.6 + 0.6) * (1 + 0.25 * Math.sin(b.t * 5)); if (d < 9) { b.look = clamp(angleTo(b.yaw, Math.atan2(dx, dz)), -1.1, 1.1); b.nose *= 0.2; } if (b.moodT < 0) for (let i = 0; i < 8 && !b.goal; i++) { const a = b.yaw + rnd(-1.6, 1.6), r = rnd(6, 16), x = b.x + Math.sin(a) * r, z = b.z + Math.cos(a) * r; if (this.open(x, z, 1.2)) { b.goal = { x, z }; b.moodT = 22; } } }
    return true;
  }
  update(dt, you, cam) {
    if (this.off) return;
    // One of them somewhere near, two round a big lake: he comes out of the trees where you aren't looking.
    const w = this.pond.near, most = !this.pond.sealed && !waters[0].done ? 0 : w && w.r > 60 && this.pond.nearD < 60 ? 2 : 1;
    if ((this.wait -= dt) < 0 && this.list.length < most) { this.wait = 2; cam.getWorldDirection(clear); for (let i = 0; i < 6; i++) { const a = rnd(0, TAU), r = rnd(38, 55), x = you.x + Math.sin(a) * r, z = you.z + Math.cos(a) * r; if ((Math.sin(a) * clear.x + Math.cos(a) * clear.z) > 0.25 * Math.hypot(clear.x, clear.z) || !this.open(x, z, 1.5) || dryAt(x, z) > 0.15) continue; this.add(x, z, rnd(0, TAU)); this.wait = 70; break; } }
    for (const b of [...this.list]) {
      const d = Math.hypot(b.x - you.x, b.z - you.z); if (d > 110) { this.drop(b); this.wait = Math.min(this.wait, 15); continue; }
      if (!this.think(b, you, dt)) { this.drop(b); this.wait = 80; continue; }
      b.move(dt); this.shove(b, you, dt); b.step(dt); const far = cam.position.distanceTo(clear.set(b.x, b.y + 0.9, b.z)); b.dress(far); if (b.g.visible) b.pose(dt);
    }
  }
  // Trunks, stones and water stop him; sandlings make way for him.
  shove(b, you, dt) {
    const x0 = b.x, z0 = b.z, s = Math.sin(b.yaw), c = Math.cos(b.yaw);
    for (const o of [0.9, -0.5]) { const x = b.x + s * o, z = b.z + c * o; for (const k of this.on.block(x, z)) { const dx = x - k.x, dz = z - k.z, d = Math.hypot(dx, dz) || 0.001, m = k.r + 0.42; if (d < m) { b.x += dx / d * (m - d); b.z += dz / d * (m - d); } } }
    const rd = rimDist(b.x, b.z); if (rd < 0.8) { const e = 0.4, x = rimDist(b.x + e, b.z) - rimDist(b.x - e, b.z), z = rimDist(b.x, b.z + e) - rimDist(b.x, b.z - e), l = Math.hypot(x, z) || 1, k = Math.min(0.8 - rd, dt * 5); b.x += x / l * k; b.z += z / l * k; }
    const lost = Math.hypot(b.x - x0, b.z - z0); b.stuck = lost > b.v * dt * 0.7 && b.v > 0.3 ? b.stuck + dt : Math.max(0, b.stuck - dt); if (b.stuck > 2.5) { b.stuck = 0; b.goal = null; if (b.job) b.moodT = -1; else b.moodT = 0; }
    const part = (f, r) => { const dx = f.x - b.x, dz = f.z - b.z; if (Math.abs(dx) > 3 || Math.abs(dz) > 3) return; const a = clamp(dx * s + dz * c, -0.9, 1.5), x = dx - s * a, z = dz - c * a, d = Math.hypot(x, z) || 0.01, m = 0.5 + r; if (d < m) { const k = Math.min(m - d, dt * 6); f.x += x / d * k; f.z += z / d * k; } };
    if (this.on.others) for (const f of this.on.others()) part(f, f.s * 0.4); if (you.kind === 'sand') part(you, 0.2);
  }
}
