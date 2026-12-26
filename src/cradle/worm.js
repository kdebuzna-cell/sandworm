// Cradle of Dust: you as a worm. The body follows the path your head took;
// sand banks up along it, and she lives on the sand you made. (Skin and mouth
// are the deep desert's.)
import * as THREE from 'three';
import { makeMouth, skinMat, skinA, skinB, skinGroove, skinHead, hideRough, hideRidge, hideRidgeTilt, ridgeFade } from '../worms.js';
import { rnd, clamp, tubeGeo, wrapTube } from '../util.js';
import { groundAt, dryAt, normalAt, isDesert, deadly, ss } from './land.js';
import { dot } from './textures.js';

const RINGS = 104, RAD = 22, SP = 0.35, PTS = 340, ZAXIS = new THREE.Vector3(0, 0, 1);
const OFF = [-3, -2.1, -1.5, -1.1, -0.75, 0, 0.75, 1.1, 1.5, 2.1, 3], BW = OFF.length, HUMP = OFF.map((o) => Math.exp(-((o / 1.35) ** 4)) * 0.75 + Math.exp(-((o / 2.1) ** 2)) * 0.25);
const v = new THREE.Vector3(), n3 = new THREE.Vector3(), cDust = new THREE.Color('#c99a6c');
export const girth = (len) => len / 30;   // the body's radius
export const cruise = (len) => { const L = len * 0.6; return 1.25 * (2.2 + 0.35 * Math.min(L, 30) + (L > 30 ? 1.6 * Math.sqrt(L - 30) : 0)); };

export class Worm {
  constructor(scene, groundMat) {
    this.scene = scene; this.path = Array.from({ length: PTS }, () => ({ x: 0, y: 0, z: 0, o: 0 })); this.spine = Array.from({ length: RINGS }, () => new THREE.Vector3());
    const n = RINGS * (RAD + 1), col = new Float32Array(n * 3), uv = new Float32Array(n * 2), c = new THREE.Color(); this.bpos = new Float32Array(n * 3); this.bnor = new Float32Array(n * 3); this.rad = new Float32Array(RINGS); this.thick = new Float32Array(RINGS); this.rough = new Float32Array(n); this.tilt = new Float32Array(n);
    for (let i = 0; i < RINGS; i++) {
      const u = i / (RINGS - 1), s = u * 30, seg = Math.floor(s), ph = s - seg, fade = ridgeFade(u);
      this.thick[i] = (i === RINGS - 1 ? 0 : 1 - 0.8 * ss(0.55, 1, u)) * (0.94 + 0.09 * ph * ph) * (u < 0.02 ? 1.05 : 1);
      for (let j = 0; j <= RAD; j++) {
        const k = i * (RAD + 1) + j, ang = (j / RAD) * Math.PI * 2, top = Math.cos(ang);
        c.copy(skinA).lerp(skinB, ((seg * 7919) % 13) / 13 * 0.8).lerp(skinGroove, Math.pow(1 - ph, 6) * 0.75); if (top > 0.3) c.lerp(cDust, (top - 0.3) * 0.3); c.lerp(cDust, Math.pow(Math.max(0, top), 16) * fade * 0.35); if (u < 0.05) c.lerp(skinHead, 1 - u / 0.05); if (top < -0.2) c.multiplyScalar(0.86 + 0.14 * (top + 1) / 0.8);
        c.multiplyScalar(0.94 + 0.1 * Math.sin(i * 0.37 + j * 1.3) * Math.sin(i * 0.11 - j * 0.7)); c.toArray(col, k * 3); uv[k * 2] = s; uv[k * 2 + 1] = (j / RAD) * 4;
        this.rough[k] = (u < 0.02 ? 1 : hideRough(i, j % RAD, ph, top)) + hideRidge(ang, ph, fade); this.tilt[k] = hideRidgeTilt(ang, ph, fade);
      }
    }
    const g = this.geo = tubeGeo(RINGS, RAD, this.bpos, this.bnor, col, uv); this.body = new THREE.Mesh(g, skinMat); this.body.castShadow = this.body.receiveShadow = true;
    this.ghost = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#ffe2bf', transparent: true, opacity: 0.22, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); this.ghost.renderOrder = 20;
    this.maw = makeMouth(); this.mouth = new THREE.Group(); this.mouth.add(this.maw); this.maw.traverse((m) => { if (m.userData.flap) m.visible = false; if (m.isMesh) m.castShadow = true; });
    // The sand heaped along it: the ground's own material, so it matches wherever it goes.
    const rows = RINGS / 2 + 3, idx = []; this.rows = rows; for (let a = 0; a < rows - 1; a++) for (let w = 0; w < BW - 1; w++) { const i = a * BW + w; idx.push(i, i + 1, i + BW, i + 1, i + BW + 1, i + BW); }
    const b = this.bank = new THREE.BufferGeometry(), at = (m, s) => new THREE.BufferAttribute(new Float32Array(rows * BW * s).fill(m), s); b.setAttribute('position', at(0, 3)); b.setAttribute('normal', at(0, 3)); b.setAttribute('aDune', at(0, 1)); b.setAttribute('aRim', at(99, 1)); b.setIndex(idx);
    this.heap = new THREE.Mesh(b, groundMat); this.heap.receiveShadow = true;
    for (const m of [this.body, this.ghost, this.heap]) m.frustumCulled = false; scene.add(this.body, this.ghost, this.mouth, this.heap); this.plain(); this.show(false);
  }
  // How she's drawn while she forms or comes apart. cut: only the body ahead of here is there; from: only the body behind here is; open: her mouth; ripple: things moving under her skin; shiver: shaking; sunk: how deep she has settled.
  plain() { this.cut = 1; this.from = -1; this.open = 1; this.ripple = this.shiver = this.sunk = 0; this.t = 0; }
  show(on) { this.on = on; for (const m of [this.body, this.mouth, this.heap]) m.visible = on; this.ghost.visible = false; }
  // Lie down behind (x, z), o above the sand.
  lay(x, z, yaw, o) { this.path.forEach((p, i) => { p.x = x - Math.sin(yaw) * SP * i; p.z = z - Math.cos(yaw) * SP * i; p.o = o; p.y = groundAt(p.x, p.z) + o; }); this.plain(); this.amount = 0; }
  // The same along a line of your own: at(s) gives { x, z } s metres back from the head.
  layAlong(at, o) { this.path.forEach((p, i) => { const q = at(SP * i); p.x = q.x; p.z = q.z; p.o = o; p.y = groundAt(p.x, p.z) + o; }); this.plain(); this.amount = 0; }
  sample(s, out) {   // the spot s metres back along the path her head took, up and down included; its height above the sand then in this.off
    const H = this.path, k = Math.max(0, (s - this.d0) / SP), j = Math.min(PTS - 2, k | 0), t = s < this.d0 ? s / this.d0 : Math.min(1, k - j), a = s < this.d0 ? this.at : H[j], b = s < this.d0 ? H[0] : H[j + 1];
    this.off = a.o + (b.o - a.o) * t; return out.set(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t);
  }
  // you: { x, hy, z: the head; yaw, len, o: how far the head is above the sand }
  update(dt, you) {
    const R = girth(you.len), H = this.path, sp = this.spine; this.R = R; this.t += dt;
    const far = () => Math.hypot(you.x - H[0].x, you.hy - H[0].y, you.z - H[0].z);
    for (let n = 0, d; n < 60 && (d = far()) >= SP; n++) { const p = H.pop(), q = H[0], t = SP / d; p.x = q.x + (you.x - q.x) * t; p.y = q.y + (you.hy - q.y) * t; p.z = q.z + (you.z - q.z) * t; p.o = p.y - groundAt(p.x, p.z); H.unshift(p); }
    this.d0 = far(); this.at = { x: you.x, y: you.hy, z: you.z, o: you.o }; const flat = this.gnd || (this.gnd = new Float32Array(RINGS));
    for (let i = 0; i < RINGS; i++) {
      const u = i / (RINGS - 1); this.sample(u * you.len, sp[i]); this.rad[i] = R * this.thick[i] * (this.cut >= 1 ? 1 : Math.sqrt(clamp((this.cut - u) / 0.05, 0, 1))) * (this.from <= -0.1 ? 1 : Math.sqrt(clamp((u - this.from) / 0.09, 0, 1))) * (this.open >= 1 ? 1 : this.open + (1 - this.open) * Math.sqrt(ss(-0.01, 0.07, u)));
      const g = flat[i] = groundAt(sp[i].x, sp[i].z), o = this.off; sp[i].y += (1 - ss(0, R * 1.2 + 0.2, Math.abs(o - 0.35 * R))) * (g + o - sp[i].y + 0.3 * (R - this.rad[i]));   // (at the surface she hugs the sand; deeper down or in the air she follows the head's own path)
    }
    for (let pass = 0; pass < 3; pass++) for (let i = 1, prev = sp[0].y; i < RINGS - 1; i++) { const cur = sp[i].y; sp[i].y = (prev + 2 * cur + sp[i + 1].y) * 0.25; prev = cur; }
    if (this.sunk) for (const p of sp) p.y -= this.sunk * R;
    if (this.shiver) for (let i = 0; i < RINGS; i++) { const a = sp[Math.max(0, i - 1)], b = sp[Math.min(RINGS - 1, i + 1)], l = Math.hypot(a.x - b.x, a.z - b.z) || 1, k = Math.sin(this.t * 21 - i * 0.55) * this.shiver * R * 0.13; sp[i].x += (a.z - b.z) / l * k; sp[i].z -= (a.x - b.x) / l * k; }
    if (this.ripple || this.rippled) {   // lumps the size of a sandling, wandering about under her skin
      if (!this.rough0) this.rough0 = this.rough.slice(); this.rippled = this.ripple > 0; const m = Math.max(2, Math.round(R * 4));
      for (let i = 0, k = 0; i < RINGS; i++) { const s = i / RINGS * you.len * 2.2, e = this.ripple * 0.13 * ss(0, 0.06, i / RINGS); for (let j = 0; j <= RAD; j++, k++) { const a = j / RAD * 6.28319, w = Math.sin(s + this.t * 5 + 2 * Math.sin(a + this.t * 0.9)) * Math.sin(a * m - this.t * 4 + 1.7 * Math.sin(s * 0.4)); this.rough[k] = this.rough0[k] + e * Math.max(-0.35, w); } }
    }
    wrapTube(this, RAD, you.yaw, 1e-10);
    this.mouth.position.copy(sp[0]); this.mouth.quaternion.setFromUnitVectors(ZAXIS, v.subVectors(sp[0], sp[4]).normalize()); { const k = Math.max(0.03, this.open); this.maw.scale.set(R * 0.97 * k, R * 0.97 * k, R * 0.95 * Math.sqrt(k)); } this.mouth.visible = this.on && this.cut > 0.05 && this.from < -0.05;
    this.ghost.visible = this.on && you.o < -R;
    // The heap: up the flanks at the surface, a moving hump when the body is under.
    this.amount = Math.min(1, this.amount + dt * 0.8); const P = this.bank.attributes.position, Nn = this.bank.attributes.normal, e = 0.05 + R * 0.05;
    for (let r = 0; r < this.rows; r++) {
      const i = clamp((r - 2) * 2, 0, RINGS - 1), p = sp[i], q = sp[Math.min(RINGS - 1, i + 2)], o = sp[Math.max(0, i - 2)], ahead = r < 2 ? (2 - r) * R * 0.8 : 0; let tx = o.x - q.x, tz = o.z - q.z; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
      const u = i / (RINGS - 1), w0 = Math.max(this.rad[i], R * 0.3), ride = p.y - flat[i], along = (r < 2 ? 0.25 * r : ss(-0.05, 0.05, u)) * (1 - ss(0.75, 1, u)) * (1 - ss(0.4 * R, 1.2 * R, ride)) * (1 - 0.7 * ss(R * 2.2, R * 6, -ride)) * this.amount * ss(this.cut, this.cut - 0.1, u) * (this.from <= -0.1 ? 1 : ss(this.from, this.from + 0.12, u)) * ss(0.35, 0.8, dryAt(p.x, p.z));
      for (let w = 0; w < BW; w++) { const off = OFF[w] * w0, x = p.x + tx * ahead + tz * off, z = p.z + tz * ahead - tx * off, k = r * BW + w; P.setXYZ(k, x, groundAt(x, z) + (w0 * 0.62 + e) * HUMP[w] * along - e * (w === 0 || w === BW - 1 || along < 0.02 ? 1.6 : 0.4), z); }
    }
    for (let r = 0; r < this.rows; r++) for (let w = 0; w < BW; w++) { const A = Math.max(0, r - 1) * BW + w, B = Math.min(this.rows - 1, r + 1) * BW + w, C = r * BW + Math.max(0, w - 1), D = r * BW + Math.min(BW - 1, w + 1), ax = P.getX(B) - P.getX(A), ay = P.getY(B) - P.getY(A), az = P.getZ(B) - P.getZ(A), bx = P.getX(D) - P.getX(C), by = P.getY(D) - P.getY(C), bz = P.getZ(D) - P.getZ(C); n3.set(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx).normalize(); if (n3.y < 0) n3.negate(); Nn.setXYZ(r * BW + w, n3.x, n3.y, n3.z); }
    P.needsUpdate = Nn.needsUpdate = true;
  }
}

// Dust, thrown-up sand and steam.
export class Puffs {
  constructor(scene, n = 700) {
    this.n = n; this.at = 0; this.p = new Float32Array(n * 3).fill(-999); this.a = new Float32Array(n * 4); this.v = Array.from({ length: n }, () => ({ x: 0, y: 0, z: 0, t: 9, life: 1, s: 1, g: 0, steam: 0 }));
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); g.setAttribute('aLook', new THREE.BufferAttribute(this.a, 4));
    this.u = { map: { value: dot }, uSun: { value: new THREE.Color('#e6ad78') }, uH: { value: 800 } };
    this.m = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false,
      vertexShader: 'attribute vec4 aLook; varying vec4 vL; uniform float uH; void main() { vL = aLook; vec4 p = modelViewMatrix * vec4(position, 1.0); gl_PointSize = min(420.0, aLook.x * uH / max(0.3, -p.z)); gl_Position = projectionMatrix * p; }',
      fragmentShader: 'uniform sampler2D map; uniform vec3 uSun; varying vec4 vL; void main() { vec2 q = gl_PointCoord - 0.5; float a = (1.0 - smoothstep(0.05, 0.5, length(q))) * vL.y; if (a < 0.004) discard; gl_FragColor = vec4(mix(uSun * (0.55 + 0.6 * vL.w), vec3(0.95), vL.z), a); }' }));
    this.m.frustumCulled = false; this.m.renderOrder = 6; scene.add(this.m);
  }
  add(x, y, z, vx, vy, vz, size, life, { g = 0, steam = 0 } = {}) { const i = this.at = (this.at + 1) % this.n; this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z; Object.assign(this.v[i], { x: vx, y: vy, z: vz, t: 0, life, s: size, g, steam }); this.a[i * 4 + 3] = Math.random(); }
  // A burst of n round a spot, thrown r metres wide.
  burst(x, z, r, n, o = {}) { const y = groundAt(x, z); for (let i = 0; i < n; i++) { const a = rnd(0, 6.28), k = Math.sqrt(Math.random()) * r, u = rnd(0.4, 1); this.add(x + Math.cos(a) * k, y + rnd(0, r * 0.3), z + Math.sin(a) * k, Math.cos(a) * r * u, r * rnd(0.4, 1.6), Math.sin(a) * r * u, r * rnd(0.5, 1.2), rnd(0.9, 2.4), { g: 1.2, ...o }); } }
  step(dt, h) {
    this.u.uH.value = h;
    for (let i = 0; i < this.n; i++) { const q = this.v[i], k = i * 3; if (q.t >= q.life) { this.a[i * 4 + 1] = 0; continue; } q.t += dt; const f = Math.min(1, q.t / q.life), d = Math.exp(-1.6 * dt); q.x *= d; q.z *= d; q.y = q.y * d - q.g * dt; this.p[k] += q.x * dt; this.p[k + 1] += q.y * dt; this.p[k + 2] += q.z * dt; this.a[i * 4] = q.s * (0.5 + 1.1 * f); this.a[i * 4 + 1] = 0.45 * Math.min(1, f * 8) * (1 - f) ** 1.3; this.a[i * 4 + 2] = q.steam; }
    this.m.geometry.attributes.position.needsUpdate = this.m.geometry.attributes.aLook.needsUpdate = true;
  }
}

// What there is to eat: every 16 m square of sand feeds her once.
export const CELL = 16;
export class Larder {
  constructor() { this.eaten = new Set(); this.next = null; this.t = 0; }
  id(i, j) { return (i + 1024) * 2048 + j + 1024; }
  // Eat what's within r of (x, z); returns how many squares.
  graze(x, z, r) {
    let n = 0; const a = Math.floor((x - r) / CELL), b = Math.floor((x + r) / CELL), c = Math.floor((z - r) / CELL), d = Math.floor((z + r) / CELL);
    for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) { const u = (i + 0.5) * CELL, w = (j + 0.5) * CELL; if (Math.hypot(u - x, w - z) > r + CELL * 0.3 || this.eaten.has(this.id(i, j)) || dryAt(u, w) < 0.8 || deadly(u, w)) continue; this.eaten.add(this.id(i, j)); n++; }
    return n;
  }
  // The nearest sand she hasn't fed on (looked for twice a second).
  fresh(x, z, dt) {
    if ((this.t -= dt) > 0) return this.next; this.t = 0.5; this.next = null; const a = Math.floor(x / CELL), b = Math.floor(z / CELL); let best = 1e9;
    for (let k = 0; k < 34 && (k - 1) * CELL < best; k++) for (let i = -k; i <= k; i++) for (let j = -k; j <= k; j += Math.abs(i) === k ? 1 : 2 * k || 1) { const u = (a + i + 0.5) * CELL, w = (b + j + 0.5) * CELL, d = Math.hypot(u - x, w - z); if (d < best && !this.eaten.has(this.id(a + i, b + j)) && isDesert(u, w) && !deadly(u, w)) { best = d; this.next = { x: u, z: w, d }; } }
    return this.next;
  }
  // Saved as runs: how far to the next eaten square, and how many in a row.
  pack() { const l = [...this.eaten].sort((a, b) => a - b), out = []; let last = 0; for (let i = 0; i < l.length;) { let n = 1; while (l[i + n] === l[i] + n) n++; out.push((l[i] - last).toString(36) + '.' + n.toString(36)); last = l[i] + n; i += n; } return out.join(' '); }
  unpack(s) { let at = 0; for (const p of (s || '').split(' ')) { const [g, n] = p.split('.').map((v) => parseInt(v, 36)); if (!(n > 0) || !(g >= 0) || n > 4096) continue; at += g; for (let k = 0; k < n; k++) this.eaten.add(at + k); at += n; } }
}
