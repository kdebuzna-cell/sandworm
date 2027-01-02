// Cradle of Dust: the Lantern cat. By night it circles the sandlings, creeps up
// on one that has strayed, leaps, and runs off with it. Its glowing spots give it
// away. (Feet and bones work as the Mudtusk's do: see beast.js.)
import * as THREE from 'three';
import { rnd, clamp, angleTo } from '../util.js';
import { U, TAU, rimDist, inside, groundAt, dryAt, ss } from './land.js';
import { Mudtusk, unpack, furry, NOISE, turn, lay, spring, footing, toss } from './beast.js';
import shape from './cat-shape.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), frac = (v) => v - Math.floor(v), mix = (a, b, k) => a + (b - a) * k;

// ---------- its looks ----------
const glow = { value: 0 }, shine = { value: 0 }, lift = { value: 1 };   // how bright its spots are, and its eyes; how much of its black coat shows
// Where the spots lie: how far every point of its hide is from the middle of the nearest one, kept as a small block of numbers (worked out once; far too slow to do for every hair).
const BOX = { lo: [0, 0.35, -2.15], hi: [0.34, 1.1, 1.05] };
function spots() {
  const fr = (v) => v - Math.floor(v), h = (x, y, z) => { x = fr(x * 0.1031); y = fr(y * 0.103); z = fr(z * 0.0973); const d = x * (y + 33.33) + y * (x + 33.33) + z * (z + 33.33); return fr((x + d + y + d) * (z + d)); };
  const no = (x, y, z) => { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), s = (v) => v * v * (3 - 2 * v), a = s(x - i), b = s(y - j), c = s(z - k); let r = 0; for (let q = 0; q < 8; q++) { const u = q & 1, v = q >> 1 & 1, w = q >> 2; r += h(i + u, j + v, k + w) * (u ? a : 1 - a) * (v ? b : 1 - b) * (w ? c : 1 - c); } return r; };
  const { lo, hi } = BOX, n = lo.map((a, i) => Math.ceil((hi[i] - a) / 0.0125)), out = new Uint8Array(n[0] * n[1] * n[2]), pts = new Map(); let at = 0;
  const pt = (i, j, k) => { const key = (i + 50) * 1e4 + (j + 50) * 100 + k + 50; let p = pts.get(key); if (!p) pts.set(key, p = [i + h(i, j, k), j + h(i + 17, j + 17, k + 17), k + h(i + 31, j + 31, k + 31)]); return p; };
  for (let c = 0; c < n[2]; c++) for (let b = 0; b < n[1]; b++) for (let a = 0; a < n[0]; a++) {
    const x = lo[0] + (a + 0.5) / n[0] * (hi[0] - lo[0]), y = lo[1] + (b + 0.5) / n[1] * (hi[1] - lo[1]), z = lo[2] + (c + 0.5) / n[2] * (hi[2] - lo[2]), w = no(x * 9, y * 9, z * 9) * 0.35, X = x * 6 + w, Y = y * 7 + w, Z = z * 6 + w, i = Math.floor(X), j = Math.floor(Y), k = Math.floor(Z); let m = 9;
    for (let u = -1; u < 2; u++) for (let v = -1; v < 2; v++) for (let t = -1; t < 2; t++) { const p = pt(i + u, j + v, k + t), e = (p[0] - X) ** 2 + (p[1] - Y) ** 2 + (p[2] - Z) ** 2; if (e < m) m = e; }
    out[at++] = Math.min(255, Math.sqrt(m) * 255);
  }
  const t = new THREE.Data3DTexture(out, ...n); t.format = THREE.RedFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return { value: t };
}
const PATTERN = `
  uniform highp sampler3D uSpots; uniform float uGlow, uLift; vec3 gGlow = vec3(0.);
  float near1(vec3 p) { vec3 i = floor(p), f = fract(p); float a = 9.; for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) { vec3 g = vec3(x, y, z), c = i + g; a = min(a, length(g + vec3(h3(c), h3(c + 17.), h3(c + 31.)) - f)); } return a; }
  void spotty(vec3 p, inout vec3 c) {
    float d = texture(uSpots, (vec3(abs(p.x), p.yz) - vec3(${BOX.lo.map((v) => v.toFixed(2))})) / vec3(${BOX.hi.map((v, i) => (v - BOX.lo[i]).toFixed(2))})).r;
    float up = smoothstep(.42, .7, p.y + .12 * step(p.z, -.95)), hd = smoothstep(.98, .86, p.z), ring = smoothstep(.36, .29, d) * smoothstep(.14, .21, d), dt = smoothstep(.13, .07, d);
    c = mix(c, vec3(.010, .016, .02), smoothstep(.45, .36, d) * .8 * up * hd); float g = (ring + dt * .6) * up * hd;
    if (p.y > .93 && p.z > .9) g += .55 * smoothstep(.27, .15, near1(vec3(abs(p.x), p.yz) * 26.)) * smoothstep(.93, .96, p.y) * smoothstep(1.17, 1.1, p.z) * smoothstep(.9, .98, p.z) * step(abs(p.x), .085);
    c = mix(c, vec3(.25, .62, .55), g * .7); gGlow = vec3(.05, .95, .72) * g;
  }`;
function hide(shells, uSpots) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: shells ? 0.85 : 0.65, side: shells ? THREE.DoubleSide : THREE.FrontSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.uSpots = uSpots; s.uniforms.uGlow = glow; s.uniforms.uLift = lift;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aFur; varying vec3 vO; varying float vF;' + (shells ? 'attribute float aH; varying float vH;' : ''))
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = position; vF = aFur;' + (shells ? 'vH = aH; { vec3 cb = vec3(0., -.45, -1.); cb = normalize(cb - normal * dot(cb, normal) + 1e-4); transformed += aFur * (normal * aH * (1. - .35 * aH) + cb * aH * aH * .75); }' : ''));
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vO; varying float vF;' + (shells ? 'varying float vH;' : '') + NOISE + PATTERN)
      .replace('#include <color_fragment>', '#include <color_fragment>\n{ vec3 c = diffuseColor.rgb;' + (shells ? `
        if (vF < .004) discard; vec3 q = vO * 165. + n3(vO * 7.) * .8, i = floor(q), o = fract(q) - .5 - .6 * (vec3(h3(i), h3(i + 17.), h3(i + 31.)) - .5); float ln = .55 + .45 * n3(vO * 58.);
        if (vH > ln || length(o) > .56 * (1. - vH / ln * .8)) discard;
        spotty(vO, c); c *= uLift * mix(.7, 1.8, vH) * (.75 + .5 * h3(i)); gGlow *= .4 + vH;` : ' c *= uLift * (1. + .6 * n3(vO * 40.)); spotty(vO, c);') + ' diffuseColor.rgb = c; }')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += gGlow * uGlow;');
  };
  m.customProgramCacheKey = () => 'cat' + shells; return m;
}
const eyeMat = () => {   // yellow, with a small round pupil; they shine in the dark
  const m = new THREE.MeshStandardMaterial({ roughness: 0.07 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uShine = shine; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = normalize(position);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vO; uniform float uShine; vec3 gI = vec3(0.);' + NOISE).replace('#include <color_fragment>', `
      { vec3 v = normalize(vO); float d = length(v.xy), a = atan(v.y, v.x); vec3 c = vec3(.05, .035, .028); if (v.z > 0.) { vec3 ic = vec3(.392, .275, .027) * (.7 + .5 * n3(vec3(cos(a) * 11., sin(a) * 11., d * 5.))) * mix(1.2, .22, smoothstep(.46, .84, d)); float k = smoothstep(.87, .81, d), pu = smoothstep(.92, 1.08, length(v.xy / vec2(.24, .26))); c = mix(c, ic, k) * mix(.02, 1., pu); gI = ic * k * pu; } diffuseColor.rgb = c; }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += gI * uShine;');
  };
  m.customProgramCacheKey = () => 'cateye'; return m;
};
// Its light through the leaves: a soft glow round it, and its eyes shining back at you. Drawn a little nearer to you than it is, so ferns don't hide them but trees do.
const soft = (hard) => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), q = g.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, '#fff'); q.addColorStop(hard, hard > 0.2 ? '#ddd' : '#666'); q.addColorStop(hard + (1 - hard) * 0.45, '#222'); q.addColorStop(1, '#000'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); };
const light = (color, hard) => new THREE.SpriteMaterial({ map: soft(hard), color, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, opacity: 0 });
let kit = null;
function parts() {
  if (kit) return kit;
  const near = unpack(shape.near), far = unpack(shape.far), low = unpack(shape.low), sp = spots(), w = new THREE.BufferGeometry(); w.setAttribute('position', new THREE.Float32BufferAttribute(shape.whiskers, 3));
  return (kit = { halo: light('#18d9a6', 0.12), spark: light('#ffc23a', 0.3), skin: hide(false, sp), fur: hide(true, sp), eye: eyeMat(), ball: new THREE.SphereGeometry(0.0205, 24, 16), blind: new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), near, far, low, fur1: furry(near, 14), fur2: furry(far, 9), fur3: furry(far, 5), whisk: w, hair: new THREE.LineBasicMaterial({ color: '#cfd8d2', transparent: true, opacity: 0.28 }) });
}

// ---------- its bones: 0 hips 1 chest 2 neck 3 head 4 5 ears 6-9 tail, then three to a leg ----------
const Jt = shape.joints.map((j) => V(...j)), LEGS = shape.legs.map((l, i) => {
  const hip = V(...l.hip), knee = V(...l.knee), ankle = V(...l.ankle), foot = V(...l.foot);
  return { hip, knee, ankle, foot, pole: l.pole, bone: 10 + i * 3, from: i < 2 ? 1 : 0, a: hip.distanceTo(knee), b: knee.distanceTo(ankle), d1: knee.clone().sub(hip).normalize(), d2: ankle.clone().sub(knee).normalize(), up: ankle.clone().sub(foot) };
});
const WALK = [0.25, 0.75, 0, 0.5], TROT = [0.5, 1, 0, 0.5], RUN = [0.52, 0.66, 0, 0.12];   // (running: hind feet together, then the front ones)
const e1 = new THREE.Euler(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), qB = new THREE.Quaternion(), root = new THREE.Matrix4(), one = V(1, 1, 1);
const hip = V(), foot = V(), ank = V(), kn = V(), u = V(), pole = V(), t1 = V(), t2 = V();

export class Cat {
  constructor(scene) {
    const k = parts(), G = this.g = new THREE.Group(); G.matrixAutoUpdate = false;
    this.bones = Array.from({ length: 22 }, () => { const b = new THREE.Bone(); b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; return b; });
    this.sk = new THREE.Skeleton(this.bones, this.bones.map(() => new THREE.Matrix4()));
    const mesh = (g, m) => { const o = new THREE.SkinnedMesh(g, m); o.bindMode = 'detached'; o.bind(this.sk, new THREE.Matrix4()); o.boundingSphere = new THREE.Sphere(V(0, 0.6, -0.3), 2.6); o.receiveShadow = true; G.add(o); return o; };
    this.body = mesh(k.near, k.skin); this.fur = mesh(k.fur1, k.fur); this.shade = mesh(k.low, k.blind); this.shade.castShadow = true; this.shade.receiveShadow = false;
    this.eyes = [1, -1].map((s) => { const o = new THREE.Mesh(k.ball, k.eye), z = V(0.16 * s, -0.02, 1).normalize(); o.matrixAutoUpdate = false; o.userData.at = new THREE.Matrix4().compose(V(shape.eye[0] * s, shape.eye[1], shape.eye[2]), new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), z), one); G.add(o); return o; });
    const w = new THREE.LineSegments(k.whisk, k.hair); w.matrixAutoUpdate = false; w.frustumCulled = false; w.userData.at = new THREE.Matrix4(); G.add(w); this.whisk = w;
    this.lights = [k.halo, k.spark, k.spark].map((m) => { const o = new THREE.Sprite(m); o.visible = false; G.add(o); return o; });
    scene.add(G); Object.assign(this, { x: 0, z: 0, y: 0, yaw: 0, v: 0, w: 0, ph: 0, t: rnd(0, 99), want: 0, to: 0, ear: [0, 0], earT: 1, look: 0, crouch: 0, low: 0, leap: null, jaw: V(), lit: 0.5, wig: 0, flat: 0, pt: 0, rl: 0, a: 0 });
    this.legs = LEGS.map((l) => ({ l, x: 0, y: 0, z: 0, s: -1, T: 1, a: V(), b: V(), lift: 0, bend: 0 }));
    for (const s of ['by', 'pit', 'rol', 'nkY', 'nkP', 'hdP', 'tlY', 'tlP']) this[s] = { x: 0, v: 0 };
  }
  place(x, z, yaw) { this.leap = null; Mudtusk.prototype.place.call(this, x, z, yaw); }
  stand(k) { const [a, b, c, d] = this.legs.map((f) => (f.s < 0 ? f.y : f.a.y + (f.b.y - f.a.y) * f.s)); this.flat = (a + b + c + d) / 4; const p = Math.atan2((c + d - a - b) / 2, 1.2) * 0.85, r = Math.atan2((a + c - b - d) / 2, 0.28) * 0.35; this.pt += (p - this.pt) * k; this.rl += (r - this.rl) * k; }
  // One leap to (x, z).
  spring(x, z, up = 0.75) { const D = Math.hypot(x - this.x, z - this.z); const h0 = this.leap ? Math.max(0, this.leap.h || 0) : 0; this.leap = { h0, s: 0, T: 0.36 + D * 0.035, x0: this.x, z0: this.z, x, z, up: up * clamp(D / 5, 0.5, 1.1), back: Math.cos(Math.atan2(x - this.x, z - this.z) - this.yaw) < 0 }; }
  move(dt) {
    this.t += dt; const off = angleTo(this.yaw, this.to);
    if (this.leap) { const l = this.leap; l.s = Math.min(1, l.s + dt / l.T); this.x = mix(l.x0, l.x, l.s); this.z = mix(l.z0, l.z, l.s); this.v = Math.hypot(l.x - l.x0, l.z - l.z0) / l.T; this.a = 0; this.w = 0; this.yaw += clamp(off, -2 * dt, 2 * dt); return; }
    const top = this.v < 0.2 ? 2.6 : 2 + 0.25 * this.v, go = this.want * clamp(1.3 - Math.abs(off) * 0.7, 0.1, 1);
    this.a = clamp((go - this.v) * 6, -11, 8); this.v = Math.max(0, this.v + this.a * dt); this.w += (clamp(off * 4, -top, top) - this.w) * Math.min(1, dt * 8); this.yaw += this.w * dt;
    this.x += Math.sin(this.yaw) * this.v * dt; this.z += Math.cos(this.yaw) * this.v * dt;
  }
  step(dt) {
    const v = this.v;
    if (this.leap) {   // all four off the ground: the front ones reach out, the hind ones trail and then swing under
      const l = this.leap, s = l.s, h = l.h = l.up * 4 * s * (1 - s) + l.h0 * (1 - s) * (1 - s), sn = Math.sin(this.yaw), cs = Math.cos(this.yaw), dir = l.back ? -0.4 : 1;
      this.legs.forEach((f, i) => { if (!l.on) f.was = [f.x - this.x, f.z - this.z]; this.home(f, 0, t2); const k = ss(0, 0.28, s), fr = i < 2, dz = dir * (fr ? 0.34 * k - 0.2 * ss(0.8, 1, s) : -0.42 * ss(0, 0.2, s) + 0.5 * ss(0.5, 1, s)), dy = h + (fr ? 0.16 : 0.1) * Math.sin(Math.PI * s); const X = this.x + mix(f.was[0], t2.x - this.x, k), Z = this.z + mix(f.was[1], t2.z - this.z, k); f.s = -1; f.x = X + sn * dz; f.z = Z + cs * dz; f.y = mix(groundAt(l.x0, l.z0), footing(l.x, l.z), s) + dy; f.lift = dy; f.bend = (fr ? 0.5 : 0.9) * Math.sin(Math.PI * s); });
      l.on = true; this.stand(Math.min(1, dt * 9));
      if (s >= 1) { this.leap = null; for (const f of this.legs) { f.y = footing(f.x, f.z); f.lift = 0; if (this.onFoot) this.onFoot(f, 4); } this.by.v -= 1.6; this.pit.v += 1.2; this.v *= 0.35; this.ph = 0.3; this.landed = true; }
      return;
    }
    const run = ss(1.7, 2.8, v), gal = ss(3.4, 4.4, v), duty = 0.66 - 0.16 * run - 0.14 * gal, len = 0.6 + 0.3 * v, rate = v / len, still = v < 0.1, air = Math.min(0.42, (1 - duty) / Math.max(rate, 0.1)), on = still ? 0.16 : Math.min(0.36, duty / rate * 0.5); if (!still) this.ph += rate * dt;
    let up = 0; for (const f of this.legs) if (f.s >= 0) up++;
    if (still) { let worst = null, most = 0.1; for (const f of this.legs) if (f.s < 0) { this.home(f, 0, t2); const d = Math.hypot(f.x - t2.x, f.z - t2.z); if (d > most) { most = d; worst = f; } } if (worst && (!up || (up === 1 && this.legs[3 - this.legs.indexOf(worst)].s >= 0))) { this.lift(worst, 0.2, 0.12); up++; } }
    this.legs.forEach((f, i) => {
      if (f.s < 0) {
        this.home(f, 0, t2); const far = Math.hypot(f.x - t2.x, f.z - t2.z);
        if (!still) { const p = frac(this.ph + mix(WALK[i] + (TROT[i] - WALK[i]) * run, RUN[i], gal)), left = (1 - p) / (1 - duty); if ((p >= duty && left > 0.55) || far > 0.5 || (f.over > 0.04 && up < 3)) { this.lift(f, (left < 1 && left > 0.4 ? left : 0.7) * air, on); up++; } }
        if (f.s < 0) { f.bend += (0 - f.bend) * Math.min(1, dt * 14); f.lift = 0; return; }
      }
      f.T = Math.min(f.T, Math.max(air, 0.13)); f.on = on; f.s += dt / f.T; if (f.s < 0.75 && f.s > 0.3 * f.seen) this.aim(f);
      const s = Math.min(1, f.s), k = s * s * (3 - 2 * s), high = 0.07 + 0.03 * v; f.x = mix(f.a.x, f.b.x, k); f.z = mix(f.a.z, f.b.z, k); f.lift = high * Math.sin(Math.PI * Math.pow(s, 0.8)); f.y = mix(f.a.y, f.b.y, k) + f.lift; f.bend = (0.8 + 0.07 * v) * Math.sin(Math.PI * Math.min(1, s * 1.3)) - 0.25 * ss(0.6, 0.9, s) * (1 - ss(0.94, 1, s));
      if (f.s >= 1) { f.s = -1; f.y = f.b.y; f.lift = 0; this.by.v -= 0.03 + 0.03 * v; if (this.onFoot) this.onFoot(f, v); }
    });
    this.stand(Math.min(1, dt * 9));
  }
  pose(dt) {
    const B = this.bones, M = (i) => B[i].matrixWorld, v = this.v, a = this.ph * TAU, mv = ss(0.05, 0.6, v), run = ss(1.7, 2.8, v), gal = this.leap ? 0 : ss(3.4, 4.4, v), L = this.leap, n = dt > 0.034 ? 3 : 2, h = Math.min(0.06, dt) / n;
    this.low += (this.crouch - this.low) * Math.min(1, dt * 5); const low = this.low, fly = L ? Math.sin(Math.PI * L.s) : 0, sink = 0.02 + 0.17 * low + 0.02 * run, tip = L ? (L.back ? -0.15 : -0.5 * (1 - ss(0.1, 0.45, L.s)) + 0.38 * ss(0.45, 0.95, L.s)) : 0;
    for (let i = 0; i < n; i++) {
      spring(this.by, this.flat - sink + 0.012 * mv * (1 - gal) * Math.cos(2 * a + 0.6) + 0.07 * gal * Math.sin(a + 0.4), L ? 900 : 150, L ? 60 : 16, h); if (Math.abs(this.by.x - this.flat) > 0.35) { this.by.x = this.flat - sink; this.by.v = 0; }
      spring(this.pit, tip + 0.1 * gal * Math.sin(a - 0.5) - 0.012 * clamp(this.a, -6, 6), 120, 15, h); spring(this.rol, clamp(-this.w * v * 0.05, -0.3, 0.3) + 0.03 * Math.sin(a) * mv * (1 - gal), 80, 12, h);
      spring(this.nkY, clamp(this.look, -0.9, 0.9) * 0.6 + clamp(this.w * 0.25, -0.3, 0.3), 60, 10, h); spring(this.nkP, (0.02 + 0.4 * low + 0.12 * run) - this.pt * 0.5 - this.pit.x * 0.8 + 0.03 * Math.sin(2 * a + 1.9) * mv, 80, 12, h); spring(this.hdP, 0.02 - 0.36 * low - 0.1 * run - this.pt * 0.3 - this.pit.x * 0.2, 80, 12, h);
      spring(this.tlY, -this.w * 0.35 + 0.12 * Math.sin(a) * mv, 30, 5, h); spring(this.tlP, 0.12 * run + 0.16 * gal + 0.12 * low - 0.5 * fly, 36, 6, h);
    }
    if ((this.earT -= dt) < 0) { this.earT = rnd(0.5, 3); this.ear[Math.random() * 2 | 0] = 1; } this.ear = this.ear.map((e) => Math.max(0, e - dt * 4));
    qB.setFromEuler(e1.set(this.pt + this.pit.x, this.yaw, this.rl + this.rol.x, 'YXZ')); const gy = this.y = this.flat, s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    root.compose(t2.set(0, this.by.x - gy, 0), qB, one); this.g.matrix.makeTranslation(this.x, gy, this.z); this.g.matrixWorldNeedsUpdate = true;
    // The back bends: side to side as it walks, up and down as it runs.
    const sway = 0.07 * mv * (1 - 0.7 * run), bend = clamp(this.w * 0.11, -0.24, 0.24), arch = 0.24 * gal * Math.sin(a + 0.9) + (L && !L.back ? 0.3 * ss(0.6, 1, L.s) - 0.18 * (1 - ss(0.3, 0.6, L.s)) : 0) + 0.05 * low, breath = Math.sin(this.t * 2.3) * 0.005, wig = this.wig * Math.sin(this.t * 17) * 0.07;
    turn(M(0), root, Jt[0], -arch - 0.07 * low, -bend - sway * Math.sin(a) + wig, 0.06 * Math.cos(a) * mv * (1 - run) + wig); turn(M(1), root, Jt[1], arch + 0.06 * low - breath, bend + sway * Math.sin(a) * 0.8, -0.05 * Math.cos(a) * mv * (1 - run));
    turn(M(2), M(1), Jt[2], this.nkP.x - arch * 0.7, this.nkY.x * 0.7 - sway * Math.sin(a) * 0.8, 0); turn(M(3), M(2), Jt[3], this.hdP.x - arch * 0.3, this.nkY.x * 0.6, 0); const flick = (e) => Math.sin(e * 16) * e * 0.4, back = 0.5 * gal + 0.55 * (this.cross || 0);
    turn(M(4), M(3), Jt[4], -back + flick(this.ear[0]), 0, -flick(this.ear[0]) * 0.6 - 0.3 * back); turn(M(5), M(3), Jt[5], -back + flick(this.ear[1]), 0, flick(this.ear[1]) * 0.6 + 0.3 * back);
    for (let i = 0; i < 4; i++) { const wave = Math.sin(this.t * 1.5 - i * 0.9) * (0.06 + 0.05 * i) + (this.wig + (this.cross || 0)) * Math.sin(this.t * 9 - i) * 0.09 * i; turn(M(6 + i), M(i ? 5 + i : 0), Jt[6 + i], [0, 0.1, 0.26, 0.34][i] + this.tlP.x * [0.9, 0.5, 0.2, 0][i] + 0.06 * gal * Math.sin(a - i * 0.8), this.tlY.x * 0.6 + wave, 0); }
    let short = 0;
    for (const f of this.legs) {
      const l = f.l; foot.set(f.x - this.x, f.y - gy, f.z - this.z); this.home(f, 0, t2); const ahead = (f.x - t2.x) * s + (f.z - t2.z) * c;
      hip.copy(l.hip); hip.z += clamp(ahead * 0.3, -0.1, 0.1); hip.y += (l.pole < 0 ? 0.03 : 0.01) * low; hip.applyMatrix4(M(l.from));   // (the shoulder blades stick up as it creeps)
      q2.setFromEuler(e1.set(f.bend - ahead * (l.pole > 0 ? 0.9 : 0.6) + (l.pole > 0 ? 0.3 : 0) * low, this.yaw, 0, 'YXZ')); ank.copy(l.up).applyQuaternion(q2).add(foot);
      u.subVectors(ank, hip); let D = u.length(); const most = l.a + l.b - 0.002; f.over = D - most; short = Math.max(short, f.over); u.divideScalar(D || 1); if (D > most) { D = most; ank.copy(hip).addScaledVector(u, D); } D = Math.max(D, Math.abs(l.a - l.b) + 0.02);
      const along = (l.a * l.a + D * D - l.b * l.b) / (2 * D), side = Math.sqrt(Math.max(0, l.a * l.a - along * along)); pole.set(0, 0, l.pole).applyQuaternion(qB); pole.addScaledVector(u, -pole.dot(u)).normalize(); kn.copy(hip).addScaledVector(u, along).addScaledVector(pole, side);
      for (const [b, d0, p, r, e] of [[0, l.d1, hip, l.hip, kn], [1, l.d2, kn, l.knee, ank]]) { t2.copy(d0).applyQuaternion(qB); q1.setFromUnitVectors(t2, t1.subVectors(e, p).normalize()).multiply(qB); lay(M(l.bone + b), r, p, q1); }
      lay(M(l.bone + 2), l.ankle, ank, q2);
    }
    this.short = short; for (const e of [...this.eyes, this.whisk]) e.matrix.multiplyMatrices(M(3), e.userData.at), e.matrixWorldNeedsUpdate = true;
    this.jaw.set(0, 0.77, 1.21).applyMatrix4(M(3)); this.jaw.x += this.x; this.jaw.y += gy; this.jaw.z += this.z;
  }
  // (cam: where you look from; n: how dark it is)
  gleam(cam, d, n) {
    const k = kit, [h, ...e] = this.lights, on = n > 0.05 && d < 60; for (const o of this.lights) o.visible = on; if (!on) return; const far = ss(3, 7, d);
    t1.copy(cam).sub(t2.setFromMatrixPosition(this.g.matrix)); h.position.set(0, 0.55, -0.2).applyMatrix4(this.bones[1].matrixWorld); pole.copy(t1).sub(h.position).normalize(); h.position.addScaledVector(pole, 1.6 * far); h.scale.set(3.4, 2.1, 1); k.halo.opacity = n * far * 0.3 * Math.max(0, this.lit - 0.12);
    u.set(0, 0, 1).transformDirection(this.bones[3].matrixWorld); const look = ss(0.25, 0.75, u.dot(foot.set(t1.x, 0, t1.z).normalize())), blink = ((this.t * 0.31) % 1) < 0.035 ? 0 : 1; k.spark.opacity = n * look * blink * ss(2.5, 5, d);
    e.forEach((o, i) => { o.position.setFromMatrixPosition(this.eyes[i].matrix); pole.copy(t1).sub(o.position).normalize(); o.position.addScaledVector(pole, 0.05 + 1.3 * far); o.scale.setScalar(0.06 + 0.0065 * d); });
  }
  dress(d) { const p = parts(); this.g.visible = d < 130; this.body.geometry = d < 9 ? p.near : p.far; this.fur.visible = d < 34; this.fur.geometry = d < 7 ? p.fur1 : d < 16 ? p.fur2 : p.fur3; this.whisk.visible = d < 8; for (const e of this.eyes) e.visible = d < 45; }
}
for (const k of ['home', 'lift', 'aim']) Cat.prototype[k] = Mudtusk.prototype[k];

// ---------- how it hunts ----------
const clear = V(), DASH = 3.9;   // (walking on sand is 3.6: that's no dash)
export class Cats {
  // on: { block, others(), step(x, z, v), growl(b), hiss(b), grab(b, f), hit(b), land(b), eat(f), eaten(b) }
  constructor(scene, pond, on) { this.scene = scene; this.pond = pond; this.on = on; this.list = []; this.spare = []; this.wait = 14; this.off = false; }
  warm(cam, draw) { const b = new Cat(this.scene), d = cam.getWorldDirection(clear); b.place(cam.position.x + d.x * 5, cam.position.z + d.z * 5, 0); b.flat -= 9; b.by.x = b.flat; b.dress(1); b.pose(0.01); const all = (on) => b.g.children.forEach((o) => { o.frustumCulled = on; }); all(false); draw(); all(true); b.whisk.frustumCulled = false; b.g.visible = false; this.spare.push(b); }
  hides() { return this.list.map((b) => b.g); }
  add(x, z, yaw) { const b = this.spare.pop() || new Cat(this.scene); b.g.visible = true; b.place(x, z, yaw); Object.assign(b, { mood: 'prowl', moodT: rnd(9, 16), prey: null, held: null, hurt: 0, misses: 0, fails: 0, round: 0, roundTo: 0, best: 1e9, stall: 0, tries: 0, hurtYou: false, landed: false, seen: null, vx: 0, vz: 0, pv: 0, side: Math.random() < 0.5 ? 1 : -1, thinkT: 0, crouch: 0.35, wig: 0, cross: 0, look: 0, stuck: 0, lit: 0.5, want: 0 }); b.onFoot = (f, v) => this.on.step(f.x, f.z, v); this.list.push(b); return b; }
  drop(b) { this.free(b); b.g.visible = false; this.spare.push(b); this.list.splice(this.list.indexOf(b), 1); }
  // No trunk between it and (x, z).
  way(b, x, z, short = 0) { const D = Math.hypot(x - b.x, z - b.z) || 1, q = Math.max(0, 1 - short / D); for (let i = 1; i < 9; i++) { const X = mix(b.x, x, q * i / 8), Z = mix(b.z, z, q * i / 8); for (const k of this.on.block(X, Z)) if (Math.hypot(X - k.x, Z - k.z) < k.r + 0.22) return false; } return true; }
  // Something's in the way (a stream, a thicket): over it in one bound, more or less towards a0.
  hop(b, a0) {
    if (b.leap) return true; for (const o of [0, 0.3, -0.3, 0.6, -0.6, 1, -1]) for (const r of [6.5, 5, 3.6]) { const a = a0 + o, x = b.x + Math.sin(a) * r, z = b.z + Math.cos(a) * r; if (!this.open(x, z, 0.45)) continue; let ok = true; for (let i = 1; i < 8 && ok; i++) { const X = mix(b.x, x, i / 8), Z = mix(b.z, z, i / 8); for (const k of this.on.block(X, Z)) if (k.r > 0.3 && Math.hypot(X - k.x, Z - k.z) < k.r + 0.25) ok = false; } if (!ok) continue; b.to = a; b.spring(x, z, 0.9); b.stuck = 0; b.thinkT = 0.2; return true; }
    return false;
  }
  // Dry land all the way from it to (x, z)?
  dry(x0, z0, x, z) { for (let i = 1; i < 14; i++) if (rimDist(mix(x0, x, i / 14), mix(z0, z, i / 14)) < 0.3) return false; return true; }
  seen(b) { return (b.x - this.cx) * this.dx + (b.z - this.cz) * this.dz > 0 && Math.hypot(b.x - this.cx, b.z - this.cz) < 45; }
  // The way to go to get to (x, z): straight there, or round what's in the way, keeping on round the same side.
  steer(b, x, z) {
    const a0 = Math.atan2(x - b.x, z - b.z), D = Math.hypot(x - b.x, z - b.z); let best = a0, top = -1e9, clearWay = true; for (const d of [1, 2, 3.2, 4.6, 6.5]) if (d < D + 0.5 && !this.open(b.x + Math.sin(a0) * d, b.z + Math.cos(a0) * d, 0.45)) { clearWay = false; break; }
    if (clearWay) { b.round = 0; return a0; }
    for (let k = 0; k < 20; k++) { const o = (k / 20 - 0.5) * TAU, a = a0 + o, sn = Math.sin(a), cs = Math.cos(a); let free = 0; for (const d of [1, 2, 3.2, 4.6]) { if (d > D + 0.6) { free = 4.6; break; } if (!this.open(b.x + sn * d, b.z + cs * d, 0.45)) break; free = d; } const sc = free * 1.1 - (free < 1 ? 5 : 0) - Math.abs(o) * 1.3 + 1.6 * Math.cos(a - b.yaw) + (b.round && Math.sign(o) === b.round ? 2.2 : 0); if (sc > top) { top = sc; best = a; if (Math.abs(o) > 0.5) b.roundTo = Math.sign(o); } }
    if (!b.round) b.round = b.roundTo || 0; return best;
  }
  // Away from you, by whichever way is open furthest; round whatever is in the way.
  escape(b, d, dx, dz, v, dt) {
    b.want = b.stuck > 0.8 ? Math.min(v, 1.2) : v; if ((b.thinkT -= dt) > 0) return; b.thinkT = 0.25; const a0 = Math.atan2(-dx, -dz); if (b.stuck > 1.2 && this.hop(b, a0)) return; let top = -1e9;
    for (let k = 0; k < 16; k++) { const a = k / 16 * TAU, sn = Math.sin(a), cs = Math.cos(a); let free = 0; for (const e of [0.9, 1.8, 3, 4.5, 6.5, 9]) { if (!this.open(b.x + sn * e, b.z + cs * e, 0.45)) break; free = e; } const sc = free - (free < 1.5 ? 7 : 0) + 4.5 * Math.cos(a - a0) * clamp(1.4 - d / 50, 0.4, 1) + 2.6 * Math.cos(a - b.yaw) + (b.stuck > 0.6 ? rnd(0, 7) : 0); if (sc > top) { top = sc; b.to = a; } }
  }
  // Lets go of the sandling in its mouth: back to you.
  free(b) { const f = b.held; if (!f) return; b.held = null; f.held = null; f.with = true; toss(f, b.x, b.z, 1.5, 2, 0.8); }
  leave(b, s = 14, v = 6) { this.free(b); b.mood = 'flee'; b.moodT = s; b.want = v; b.run = v; b.prey = null; b.wig = 0; b.crouch = 0; b.thinkT = 0; this.wait = rnd(70, 100); }
  // Is this one out of its reach? Close to you, or with three others, it doesn't dare.
  safe(f, you) { if (Math.hypot(you.x - f.x, you.z - f.z) < 5) return true; let n = 0; for (const o of this.on.others()) if (o !== f && o.with && !o.fl && Math.abs(o.x - f.x) < 3 && Math.abs(o.z - f.z) < 3 && ++n > 2) return true; return false; }
  // Who has strayed? The nearest one, rather one far from you.
  stray(b, you) { let best = null, top = 1e9; for (const f of this.on.others()) { if (!f.with || f.fl || f.held) continue; const d = Math.hypot(f.x - b.x, f.z - b.z); if (d > 42 || dryAt(f.x, f.z) > 0.9 || this.safe(f, you)) continue; const s = d - 0.5 * Math.min(20, Math.hypot(f.x - you.x, f.z - you.z)); if (s < top) { top = s; best = f; } } return best; }
  // You dashed into it: it drops what it has. The first time it only gets angry, and comes for you.
  struck(b, you) {
    this.on.hit(b); this.free(b); b.wig = 0; if (++b.hurt > 1) return this.leave(b); this.on.hiss(b); b.cross = 1; b.mood = 'back'; b.prey = null; let ok = false;
    const a0 = Math.atan2(b.x - you.x, b.z - you.z); b.to = a0 + Math.PI; for (const o of [0, 0.5, -0.5, 1, -1, 1.5, -1.5]) { const x = b.x + Math.sin(a0 + o) * 4.5, z = b.z + Math.cos(a0 + o) * 4.5; if (this.open(x, z, 0.5)) { b.spring(x, z, 0.6); ok = true; break; } } if (!ok) this.leave(b);
  }
  think(b, you, dt, night) {
    const dx = you.x - b.x, dz = you.z - b.z, d = Math.hypot(dx, dz), s = Math.sin(b.yaw), c = Math.cos(b.yaw), along = clamp(dx * s + dz * c, -0.9, 1.15), near = Math.hypot(dx - s * along, dz - c * along); b.moodT -= dt; b.look = 0;
    if (you.kind === 'worm') { const R = you.len / 30; if (near < R + 0.45 && !you.deep && !b.leap) { this.on.eaten(b); return false; } if (b.mood !== 'flee') this.leave(b, 14, 6.5); }
    else if (near < (b.leap ? 1.15 : 0.9) && you.v > DASH && Math.sin(you.yaw) * -dx + Math.cos(you.yaw) * -dz > 0.35 * d && !you.fl && (!b.leap || b.mood === 'leap') && b.mood !== 'flee') this.struck(b, you);
    if (you.binding && b.mood !== 'flee') this.leave(b);
    if (night < 0.12 && b.mood !== 'flee' && !b.held) this.leave(b, 30, 2.6);
    const go = (x, z, v) => { if ((b.thinkT -= dt) < 0) { b.thinkT = 0.2; b.to = this.steer(b, x, z); } b.want = b.stuck > 0.5 ? Math.min(v, 1.2) : v; }, p = b.prey, face = (q) => { b.want = 0; b.to = Math.atan2(q.x - b.x, q.z - b.z); };
    const lost = (q) => q !== you && (q.held || q.fl || !this.on.others().includes(q));
    const prowl = (t) => { b.mood = 'prowl'; b.moodT = t; b.prey = null; b.wig = 0; b.crouch = 0.35; };
    if (p) { const k = Math.min(1, dt * 5); if (b.seen !== p) { b.seen = p; b.vx = b.vz = 0; } else { const vx = (p.x - b.px) / dt, vz = (p.z - b.pz) / dt; if (vx * vx + vz * vz < 81) { b.vx += (vx - b.vx) * k; b.vz += (vz - b.vz) * k; } } b.px = p.x; b.pz = p.z; b.pv = Math.hypot(b.vx, b.vz); } else b.seen = null;
    if (b.mood === 'flee') { b.crouch = 0; b.cross = 0; this.escape(b, d, dx, dz, b.run, dt); return !(d > 55 || (b.moodT < 0 && (d > 32 || (b.moodT < -5 && !this.seen(b)) || b.moodT < -25))); }
    if (b.mood === 'back') { if (!b.leap) { b.landed = false; prowl(rnd(4, 7)); } return true; }
    if (b.mood === 'prowl') {   // round and round, out among the trees
      const a = Math.atan2(-dx, -dz) + b.side * 0.55, r = b.cross ? 8 : 13; go(you.x + Math.sin(a) * r, you.z + Math.cos(a) * r, d > 24 ? 4.2 : b.cross ? 2.3 : 1.5); b.look = clamp(angleTo(b.yaw, Math.atan2(dx, dz)), -1.2, 1.2); if (b.stuck > 1) { b.side = -b.side; b.round = -b.round; b.stuck = 0; b.thinkT = 0; if (++b.fails > 4) { this.leave(b, 8, 3.4); this.wait = rnd(15, 30); return true; } if (d > 16) this.hop(b, Math.atan2(dx, dz)); } if (d > 48) { this.leave(b, 6, 3); this.wait = rnd(10, 20); return true; }
      if (b.moodT < 0 && !you.fl) { const f = b.cross ? null : this.stray(b, you); b.tries = (b.tries || 0) + 1; if (f || b.cross || b.tries > 2) { b.prey = f || you; b.tries = 0; b.mood = 'stalk'; b.moodT = 18; b.best = 1e9; b.stall = 0; b.thinkT = 0; } else { b.moodT = rnd(4, 7); } }
      return true;
    }
    if (b.mood === 'stalk') {
      if (lost(p) || b.moodT < 0 || (p !== you && this.safe(p, you))) { prowl(rnd(3, 6)); return true; } const D = Math.hypot(p.x - b.x, p.z - b.z); const fast = ss(0.8, 2.4, b.pv); if (D < b.best - 0.5) { b.best = D; b.stall = 0; } else if ((b.stall += dt) > 3.5) { b.stall = 0; b.best = D; if (++b.fails > 3) { this.leave(b, 8, 3.4); this.wait = rnd(15, 30); return true; } if (b.pv < 3) this.hop(b, Math.atan2(p.x - b.x, p.z - b.z)); } b.crouch = D < 15 ? 1 - 0.55 * fast : 0.4; b.look = clamp(angleTo(b.yaw, Math.atan2(p.x - b.x, p.z - b.z)), -1, 1);
      if (D < 5.6 && (D < 1.6 || (this.way(b, p.x, p.z, 1) && rimDist(mix(p.x, b.x, 0.9 / D), mix(p.z, b.z, 0.9 / D)) > 0.45))) { b.mood = 'ready'; b.moodT = 0.95 - 0.2 * ss(1, 3, b.pv); b.wig = 1; this.on.growl(b); } else { const k = clamp(D / 5, 0, 1.8) * fast; go(p.x + b.vx * k, p.z + b.vz * k, Math.max(D > 15 ? 3.8 : b.cross ? 2.6 : 1.9, Math.min(5, b.pv + 1.7) * fast)); } return true;
    }
    if (b.mood === 'ready') {   // low, hindquarters wriggling, every spot ablaze: now is the time to get out of the way
      if (lost(p)) { prowl(3); return true; } face(p); b.crouch = 1; const D = Math.hypot(p.x - b.x, p.z - b.z); if (b.pv > 1) b.want = Math.min(4.2, b.pv + 0.3); if (D > 9) { b.mood = 'stalk'; b.wig = 0; b.moodT = 10; return true; }
      if (b.moodT < 0) { const k = 0.34 + D * 0.045, x = p.x + b.vx * k, z = p.z + b.vz * k, a = Math.atan2(x - b.x, z - b.z); let r = clamp(Math.hypot(x - b.x, z - b.z) - 0.7, 1.5, 7.5); while (r > 0.6 && (!this.way(b, b.x + Math.sin(a) * r, b.z + Math.cos(a) * r) || rimDist(b.x + Math.sin(a) * r, b.z + Math.cos(a) * r) < 0.45)) r -= 0.25; if (r < 0.8 && Math.hypot(x - b.x, z - b.z) > 2.2) { if (++b.misses > 2) this.leave(b); else prowl(3); return true; } b.to = a; b.landed = false; b.spring(b.x + Math.sin(a) * r, b.z + Math.cos(a) * r); b.mood = 'leap'; b.wig = 0; b.crouch = 0.1; }
      return true;
    }
    if (b.mood === 'leap') {
      if (!b.landed) return true; b.landed = false; this.on.land(b); const X = b.x + s * 0.8, Z = b.z + c * 0.8, hit = (f, r) => !f.fl && !f.held && Math.hypot(f.x - X, f.z - Z) < r; b.v *= 0.3;
      if (hit(you, 1.05)) { toss(you, b.x, b.z, 5, 4, 1); b.hurtYou = true; this.on.hit(b); }
      let f = p !== you && !lost(p) && hit(p, 1.25) ? p : null; if (!f && p !== you) for (const o of this.on.others()) if (o.with && hit(o, 0.9)) { f = o; break; }
      for (const o of this.on.others()) if (o !== f && hit(o, 1)) toss(o, b.x, b.z, rnd(2, 3.5), rnd(2, 3.5), rnd(1, 2));
      if (f) { b.held = f; f.held = b; f.with = false; f.seg = -1; b.mood = 'carry'; b.moodT = 15; b.thinkT = 0; b.cross = 0; this.on.grab(b, f); } else { b.mood = 'missed'; b.moodT = 1.7; b.misses++; this.on.hiss(b); } return true;
    }
    if (b.mood === 'missed') { b.crouch = 0.2; b.cross = Math.max(b.cross, 0.6); face(you); if (b.moodT < 0) { if (b.hurtYou || b.misses > 2) { b.hurtYou = false; this.leave(b); } else prowl(rnd(5, 9)); } return true; }
    if (b.mood === 'carry') { const f = b.held; if (!f || !this.on.others().includes(f)) { b.held = null; this.leave(b); return true; } b.crouch = 0; this.escape(b, d, dx, dz, 4.1, dt); if ((b.moodT < 0 && d > 12) || d > 48) { b.held = null; f.held = null; this.on.eat(f); this.leave(b, 12, 4); this.wait = rnd(110, 150); } return true; }
    return true;
  }
  update(dt, you, cam, night) {
    this.hush = false; const dim = U.uCat.value, cat = this.list[0]; if (cat) { dim.x = cat.x; dim.y = cat.z; } dim.z = clamp(dim.z + (cat && cat.mood !== 'flee' ? dt : -dt) * 0.7, 0, 0.94); if (this.off) return; cam.getWorldDirection(clear); this.cx = cam.position.x; this.cz = cam.position.z; this.dx = clear.x; this.dz = clear.z;
    if (night > 0.45 && you.kind === 'sand' && (this.pond.sealed || (this.pond.near && this.pond.near.id > 0)) && (this.wait -= dt) < 0 && !this.list.length) { this.wait = 2; cam.getWorldDirection(clear); for (let i = 0; i < 6; i++) { const a = rnd(0, TAU), r = rnd(28, 40), x = you.x + Math.sin(a) * r, z = you.z + Math.cos(a) * r; if ((Math.sin(a) * clear.x + Math.cos(a) * clear.z) > 0.25 * Math.hypot(clear.x, clear.z) || !this.open(x, z, 1) || dryAt(x, z) > 0.15 || (i < 5 && !this.dry(x, z, you.x, you.z))) continue; this.add(x, z, rnd(0, TAU)); this.wait = 60; break; } }
    for (const b of [...this.list]) {
      const d = Math.hypot(b.x - you.x, b.z - you.z); if (d > 120 || !this.think(b, you, dt, night)) { this.drop(b); continue; }
      b.move(dt); this.shove(b, dt); b.step(dt); b.dress(cam.position.distanceTo(clear.set(b.x, b.y + 0.6, b.z))); if (b.g.visible) { b.pose(dt); b.gleam(cam.position, cam.position.distanceTo(clear.set(b.x, b.y + 0.6, b.z)), night); }
      if (d < 32 && (b.mood === 'stalk' || b.mood === 'ready')) this.hush = true;   // (the crickets fall silent)
      const f = b.held; if (f) { f.x = b.jaw.x; f.z = b.jaw.z; f.up = b.jaw.y; f.yaw = b.yaw + 1.57; }
      const want = { prowl: 0.6, stalk: 0.42 + 0.3 * Math.sin(b.t * 2.6), ready: 1.5 + 0.5 * Math.sin(b.t * 22), leap: 1.7, back: 1.4, missed: 1.1, carry: 1, flee: 0.9 }[b.mood]; b.lit += (want - b.lit) * Math.min(1, dt * 7); glow.value = b.lit * (0.04 + 1.1 * night); shine.value = 0.14 + 1.3 * night; lift.value = 1.5 - 0.6 * night;
    }
  }
  shove(b, dt) {
    if (b.leap) return; const x0 = b.x, z0 = b.z, s = Math.sin(b.yaw), c = Math.cos(b.yaw);
    for (const o of [0.8, -0.5, 0]) { const x = b.x + s * o, z = b.z + c * o; for (const k of this.on.block(x, z)) { const dx = x - k.x, dz = z - k.z, d = Math.hypot(dx, dz) || 0.001, m = k.r + 0.2; if (d < m) { b.x += dx / d * (m - d); b.z += dz / d * (m - d); } } }
    const rd = rimDist(b.x, b.z); if (rd < 0.68) { const e = 0.4, x = rimDist(b.x + e, b.z) - rimDist(b.x - e, b.z), z = rimDist(b.x, b.z + e) - rimDist(b.x, b.z - e), l = Math.hypot(x, z) || 1, k = Math.min(0.68 - rd, dt * 6); b.x += x / l * k; b.z += z / l * k; }
    const lost = Math.hypot(b.x - x0, b.z - z0); b.stuck = lost > b.v * dt * 0.6 && b.v > 0.3 ? b.stuck + dt : Math.max(0, b.stuck - dt);
  }
}
Cats.prototype.open = function (x, z, r = 0.4) { if (!inside(x, z, 70) || rimDist(x, z) < 0.6) return false; for (const b of this.on.block(x, z)) if (Math.hypot(x - b.x, z - b.z) < b.r + Math.min(r, 0.45)) return false; return true; };   // (it goes over sand as well)
