// Cradle of Dust: the pond, the living wall of sandlings that seals it, and
// the other sandlings that come to help.
import * as THREE from 'three';
import { makerGeometry, makerMaterial } from '../critters.js';
import { rnd, clamp, angleTo } from '../util.js';
import { GLSL, U, TAU, WATER, START, waters, rimDist, rimWater, nearestWater, soil, noise, groundAt, normalAt, dryAt, touchDry, ss } from './land.js';

const PER = 4, WALL = 420, UP = new THREE.Vector3(0, 1, 0);
const q = new THREE.Quaternion(), qy = new THREE.Quaternion(), n3 = new THREE.Vector3(), m4 = new THREE.Matrix4(), p3 = new THREE.Vector3(), s3 = new THREE.Vector3();

// Sandlings, drawn in one go: pose(i, …) places one.
export class Herd {
  constructor(scene, n) {
    const g = makerGeometry(); this.ph = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); g.setAttribute('aPhase', this.ph);
    this.m = new THREE.InstancedMesh(g, makerMaterial(), n); this.m.frustumCulled = false; this.m.castShadow = this.m.receiveShadow = true; scene.add(this.m);
  }
  pose(i, x, z, yaw, size, phase, lift = 0, tilt = null) {
    q.setFromUnitVectors(UP, tilt || normalAt(x, z, n3)); q.multiply(qy.setFromAxisAngle(UP, yaw));
    this.m.setMatrixAt(i, m4.compose(p3.set(x, groundAt(x, z) + 0.015 + lift, z), q, s3.setScalar(Math.max(size, 0.0001)))); this.ph.array[i] = phase;
  }
  done() { this.m.instanceMatrix.needsUpdate = true; this.ph.needsUpdate = true; }
}

// How each water stands: how much of its shore is sealed, how far it has sunk, how far the dryness has come.
for (const w of waters) { w.seg = Math.max(72, Math.round(TAU * w.r / 1.27)); w.fill = null; w.sealed = 0; w.done = false; w.t = 0; w.level = WATER; w.front = 0; w.slow = Math.sqrt(w.r / 14.5); }

class Look {   // a water's surface and the skin along its shore, drawn while you're near
  constructor(scene, env, w) {
    this.w = w; this.uLevel = { value: w.level };
    // Water: a disc a little wider than the pond; what's above the ground's height isn't drawn.
    const { uLevel } = this, SEG = w.seg, cuts = [1.5, 0.7, 0, -0.5, -1, -1.6, -2.4, -3.5, -5, -7.5, -11].filter((c) => -c < w.r * 0.7), m = Math.max(96, Math.round(w.r * 5)), rows = cuts.length, pos = [], bed = [], idx = [];
    for (const c of cuts) for (let j = 0; j < m; j++) { const a = (j / m) * TAU, r = w.R(a) + c, x = w.x + Math.cos(a) * r, z = w.z + Math.sin(a) * r; pos.push(x, 0, z); bed.push(soil(x, z)); }
    pos.push(w.x, 0, w.z); bed.push(soil(w.x, w.z));
    for (let i = 0; i < rows - 1; i++) for (let j = 0; j < m; j++) { const a = i * m + j, b = i * m + (j + 1) % m; idx.push(a, a + m, b, b, a + m, b + m); }
    for (let j = 0; j < m; j++) idx.push((rows - 1) * m + j, rows * m, (rows - 1) * m + (j + 1) % m);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aBed', new THREE.Float32BufferAttribute(bed, 1)); g.setIndex(idx);
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.06, metalness: 0, transparent: true, envMap: env, envMapIntensity: 1.5 });
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, U, { uLevel });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aBed; varying float vDeep; varying vec2 vP; uniform float uLevel;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDeep = uLevel - aBed; vP = position.xz; transformed.y = uLevel;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + GLSL + `varying float vDeep; varying vec2 vP;
        float wv(vec2 p) { return vnoise(p * 1.6 + uTime * vec2(0.35, 0.2)) * 0.5 + vnoise(p * 3.7 - uTime * vec2(0.3, 0.5)) * 0.3 + vnoise(p * 9.0 + uTime * 0.8) * 0.12; }`)
        .replace('#include <color_fragment>', `
          if (vDeep < 0.0) discard;
          vec3 deep = mix(vec3(0.10, 0.17, 0.07), vec3(0.012, 0.055, 0.045), smoothstep(0.1, 1.6, vDeep));
          float lily = 0.0;
          diffuseColor = vec4(deep, clamp(0.25 + 0.72 * (1.0 - exp(-vDeep * 2.2)), 0.0, 1.0) * smoothstep(0.0, 0.05, vDeep));`)
        .replace('#include <normal_fragment_maps>', `
          { float e = 0.06, h = wv(vP), calm = 0.75 / (1.0 + pow(length(vViewPosition) * 0.035, 2.0)); vec3 wn = normalize(vec3((h - wv(vP + vec2(e, 0.0))) * calm, 1.0, (h - wv(vP + vec2(0.0, e))) * calm));
            normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz); }`);
    };
    this.water = new THREE.Mesh(g, mat); this.water.receiveShadow = true; this.water.renderOrder = 2; this.water.frustumCulled = false; scene.add(this.water);

    // The skin stretched between the linked sandlings, along the shore.
    const sp = [], sb = [], sf = [], si = [], W = [0.6, 0.1, -0.5, -1.1, -1.7, -2.3];
    for (let j = 0; j <= SEG; j++) W.forEach((o, k) => { const a = (j / SEG) * TAU, r = w.R(a) + o, x = w.x + Math.cos(a) * r, z = w.z + Math.sin(a) * r; sp.push(x, 0, z); sb.push(soil(x, z), k / 5); });
    for (let j = 0; j < SEG; j++) for (let k = 0; k < 5; k++) { const a = j * 6 + k; si.push(a, a + 1, a + 6, a + 1, a + 7, a + 6); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); sg.setAttribute('aBed', new THREE.Float32BufferAttribute(sb, 2)); this.sf = new THREE.BufferAttribute(new Float32Array(sp.length / 3), 1); sg.setAttribute('aFill', this.sf); sg.setIndex(si);
    sg.setAttribute('normal', new THREE.Float32BufferAttribute(sp.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    const sm = new THREE.MeshStandardMaterial({ color: '#6e4a35', roughness: 0.5, transparent: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });
    sm.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, U, { uLevel, uMid: { value: new THREE.Vector2(w.x, w.z) }, uVeins: { value: Math.round(w.seg * 0.8) } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + GLSL + 'attribute vec2 aBed; attribute float aFill; varying float vF, vK, vDry; varying vec2 vP; uniform vec2 uMid; uniform float uLevel;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvF = aFill; vK = aBed.y; vP = position.xz - uMid; vDry = dryOf(landAt(position.xz), 0.0); transformed.y = max(aBed.x, uLevel) + 0.035;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + GLSL + 'uniform float uVeins; varying float vF, vK, vDry; varying vec2 vP;')
        .replace('#include <color_fragment>', `
          float a = atan(vP.y, vP.x), vein = pow(1.0 - abs(sin(a * uVeins + vnoise(vP * 1.4) * 3.0)), 7.0) + 0.6 * pow(1.0 - abs(sin(length(vP) * 7.0 + vnoise(vP * 2.0) * 4.0)), 7.0);
          float grow = smoothstep(vK * 0.8, vK * 0.8 + 0.2, vF * 1.02 + (vnoise(vP * 2.3) - 0.5) * 0.22);
          diffuseColor.rgb = mix(diffuseColor.rgb * (0.65 + 0.6 * vnoise(vP * 3.0)), vec3(0.1, 0.035, 0.02), clamp(vein, 0.0, 1.0) * 0.8) * (1.0 + 0.12 * sin(uTime * 2.2 + a * 6.0));
          float rag = vnoise(vP * 2.6) * 0.16; diffuseColor.a = grow * 0.94 * smoothstep(0.02 + rag, 0.1 + rag, vK) * (1.0 - smoothstep(0.84 - rag, 1.0 - rag, vK)) * (1.0 - smoothstep(0.5, 0.9, vDry));`);
    };
    this.skin = new THREE.Mesh(sg, sm); this.skin.receiveShadow = true; this.skin.renderOrder = 3; this.skin.frustumCulled = false; scene.add(this.skin);
    this.fresh = true;
    // Across a big lake the far shore is further than the trees are drawn: a hazy line of treetops stands in for it.
    if (w.r < 60) return;
    const n = Math.round(w.r * 3), tp = [], ti = [];
    for (let j = 0; j <= n; j++) { const a = ((j % n) / n) * TAU, r = w.R(a) + 14, x = w.x + Math.cos(a) * r, z = w.z + Math.sin(a) * r, h = 15 + 7 * noise(x, z, 0.045) + 3.5 * noise(x, z, 0.17) + 1.5 * noise(x, z, 0.6); tp.push(x, -1, z, x, h, z); if (j < n) { const k = j * 2; ti.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
    const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3)); tg.setIndex(ti);
    const tm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uHaze: { value: scene.fog.color }, uGreen: { value: 1 } },
      vertexShader: 'varying vec3 vW; varying float vD; void main() { vW = position; vec4 p = viewMatrix * vec4(position, 1.0); vD = length(p.xyz); gl_Position = projectionMatrix * p; gl_Position.z = min(gl_Position.z, gl_Position.w * 0.99999); }',
      fragmentShader: `uniform vec3 uHaze; uniform float uGreen; varying vec3 vW; varying float vD;
        void main() { vec3 c = mix(vec3(0.20, 0.12, 0.06), vec3(0.045, 0.12, 0.04), uGreen) * (0.7 + 0.03 * vW.y); gl_FragColor = vec4(mix(c, uHaze, 0.62 + 0.16 * smoothstep(200.0, 850.0, vD)), smoothstep(150.0, 215.0, vD)); }` });
    this.far = new THREE.Mesh(tg, tm); this.far.renderOrder = 1; this.far.frustumCulled = false; scene.add(this.far);
  }
  update() {
    const w = this.w; this.uLevel.value = w.level; if (this.far) this.far.material.uniforms.uGreen.value = 1 - ss(10, 40, w.front); this.water.visible = w.level > -3.35; this.skin.visible = w.sealed > 0 && w.t < 90 * w.slow;
    if (!w.dirty && !this.fresh) return; this.fresh = w.dirty = false;
    for (let j = 0; j <= w.seg; j++) { const f = w.fill ? (w.fill[j % w.seg] + w.fill[(j + w.seg - 1) % w.seg]) / 2 : 0; for (let k = 0; k < 6; k++) this.sf.array[j * 6 + k] = f; }
    this.sf.needsUpdate = true;
  }
  drop(scene) { for (const m of [this.water, this.skin, this.far]) if (m) { scene.remove(m); m.geometry.dispose(); m.material.dispose(); } }
}

export class Waters {
  constructor(scene, env) { this.scene = scene; this.env = env; this.looks = new Map(); this.wall = new Herd(scene, WALL); this.sealed = 0; this.dryT = 0; }
  seg(w, x, z) { return ((Math.floor((Math.atan2(z - w.z, x - w.x) / TAU + 1) * w.seg) % w.seg) + w.seg) % w.seg; }
  // Someone at the shore adds their skin to the wall. True while there's something to do here.
  work(x, z, amt) {
    const rd = rimDist(x, z), w = rimWater; if (!w || w.done || Math.abs(rd + 0.3) > 1.7) return false;
    if (!w.fill) w.fill = new Float32Array(w.seg);
    const i = this.seg(w, x, z); let did = false;
    for (const [k, q] of [[0, 1], [1, 0.45], [-1, 0.45]]) { const j = (i + k + w.seg) % w.seg; if (w.fill[j] < 1) { w.fill[j] = Math.min(1, w.fill[j] + amt * q); did = w.dirty = w.moved = true; } }
    return did;
  }
  // The nearest gap in this water's wall.
  gap(w, x, z) {
    const s = this.seg(w, x, z);
    for (let k = 0; k <= 40; k++) for (const d of k ? [k, -k] : [0]) { const i = (s + d + w.seg) % w.seg; if (!w.fill || w.fill[i] < 1) { const a = ((i + 0.5) / w.seg) * TAU, r = w.R(a) + 0.1; return { x: w.x + Math.cos(a) * r, z: w.z + Math.sin(a) * r }; } }
    return null;
  }
  update(dt, you) {
    let spread = false; this.sealed = 0;
    for (const w of waters) {
      if (w.moved) { w.moved = false; let sum = 0; for (const f of w.fill) sum += f; w.sealed = sum / w.seg; if (w.sealed > 0.999) { w.done = true; w.sealed = 1; w.t = 0; this.just = w; } }
      if (w.done) {
        this.sealed++; const top = w.range;
        if (w.front < top || w.level > -3.6) { w.t += dt; const t = w.t / w.slow; w.level = WATER - 3.5 * ss(3, 48, t); w.front = Math.min(top, w.slow * (t < 3 ? 2 * t / 3 : 2 + 0.55 * (t - 3) + 1.15 * Math.max(0, t - 18))); spread = true; }
      } else w.level = WATER - 0.05 * w.sealed;
      const d = Math.hypot(w.x - you.x, w.z - you.z) - w.max, l = this.looks.get(w);
      if (!l && d < 270) this.looks.set(w, new Look(this.scene, this.env, w)); else if (l && d > 340) { l.drop(this.scene); this.looks.delete(w); }
    }
    if (spread && (this.dryT -= dt) < 0) { this.dryT = 0.12; touchDry(); }
    for (const l of this.looks.values()) l.update();
    // The linked sandlings nearest you.
    const near = nearestWater(you.x, you.z), w = near.w; this.near = w; this.nearD = near.d; let n = 0;
    if (near.d < 90 && w.fill && w.t < 90 * w.slow) {
      const half = Math.min(w.seg >> 1, (WALL / PER) >> 1), s = this.seg(w, you.x, you.z);
      for (let k = -half; k < half; k++) { const j = (s + k + w.seg) % w.seg, f = w.fill[j]; if (!f) continue; for (let q = 0; q < PER; q++) {
        const i = j * PER + q, h = (v) => { const e = Math.sin(i * 12.9898 + v * 78.233 + w.id) * 43758.5453; return e - Math.floor(e); }, a = ((i + 0.5) / (w.seg * PER)) * TAU, r = w.R(a) + (i % 2 ? 0.28 : -0.22) + h(1) * 0.2 - 0.1, x = w.x + Math.cos(a) * r, z = w.z + Math.sin(a) * r, size = clamp((f - h(2) * 0.5) * 2, 0, 1) * (w.done ? 1 - ss(0.45, 0.8, dryAt(x, z)) : 1);
        if (size > 0.01) this.wall.pose(n++, x, z, Math.atan2(-Math.cos(a), -Math.sin(a)) + h(3) * 0.7 - 0.35 + (i % 2 ? 0 : Math.PI), (0.5 + h(4) * 0.18) * size, U.uTime.value * 1.6 + h(5) * 9, Math.max(0, w.level - groundAt(x, z)) + 0.02);
      } }
    }
    this.wall.m.count = n; this.wall.done();
  }
}

// How far the water's surface is above the ground here.
export const waterLift = (x, z) => { const g = groundAt(x, z); return rimDist(x, z) < 0 ? Math.max(0, rimWater.level - g) : 0; };
// The others: they idle until you pass, then follow you and help at the water.
export class Friends {
  constructor(scene, pond, n = 46) {
    this.pond = pond; this.herd = new Herd(scene, n);
    this.list = Array.from({ length: n }, (_, i) => {
      let x, z; const a = rnd(0, TAU), r = i < 12 ? rnd(3, 9) : waters[0].R(a) + rnd(1, 4); x = Math.cos(a) * r + (i < 12 ? START.x : 0); z = Math.sin(a) * r + (i < 12 ? START.z : 0);
      return { x, z, hx: x, hz: z, yaw: a, v: 0, s: rnd(0.42, 0.62), ph: rnd(0, 9), with: false, off: rnd(0, TAU), far: rnd(1, 2.6), t: rnd(0, 4), tx: x, tz: z };
    });
  }
  update(dt, you, walk) {
    this.count = 0; const w = this.pond.near, close = this.pond.nearD < 4.5 && !w.done;
    this.list.forEach((f, i) => {
      const d = Math.hypot(you.x - f.x, you.z - f.z); let want = 0, tx = f.tx, tz = f.tz;
      if (!f.with && d < 6.5) f.with = true;
      if (f.with && d > 45) f.with = false;
      if (!f.with && d > 75 && (this.count < 40)) {   // the wild ones wait by the next water you come to
        if (this.pond.nearD > 60 || this.pond.nearD < 25 || w.done) return this.herd.pose(i, f.x, f.z, f.yaw, 0, 0);
        const a = rnd(0, TAU), r = w.R(a) + rnd(1, 4); f.x = f.hx = f.tx = w.x + Math.cos(a) * r; f.z = f.hz = f.tz = w.z + Math.sin(a) * r;
      }
      if (f.with) this.count++;
      const gap = f.with && close && w.rim(f.x, f.z) < 5 ? this.pond.gap(w, f.x, f.z) : null;
      f.busy = !!gap;
      if (gap) { tx = gap.x; tz = gap.z; const g = Math.hypot(tx - f.x, tz - f.z); want = g > 0.35 ? 2.4 : 0; if (rimDist(f.x, f.z) < 1.2) this.pond.work(f.x, f.z, dt * 0.2); }
      else if (f.with) { tx = you.x + Math.sin(f.off) * f.far; tz = you.z + Math.cos(f.off) * f.far; const g = Math.hypot(tx - f.x, tz - f.z); want = g > 0.5 ? Math.min(5.4, 0.6 + g * 1.3) : 0; }
      else { f.t -= dt; if (f.t < 0) { f.t = rnd(2, 6); f.tx = f.hx + rnd(-1.6, 1.6); f.tz = f.hz + rnd(-1.6, 1.6); } want = Math.hypot(tx - f.x, tz - f.z) > 0.3 ? 0.5 : 0; }
      if (want) f.yaw += clamp(angleTo(f.yaw, Math.atan2(tx - f.x, tz - f.z)), -4 * dt, 4 * dt);
      for (const o of this.list) if (o !== f) { const dx = f.x - o.x, dz = f.z - o.z, e = dx * dx + dz * dz; if (e < 0.3 && e > 1e-6) { const k = (0.55 - Math.sqrt(e)) * dt * 2 / Math.sqrt(e); f.x += dx * k; f.z += dz * k; } }
      f.v += clamp(want - f.v, -8 * dt, 6 * dt); f.ph += dt * (1.5 + f.v * 6);
      if (f.v > 0.01) walk(f, f.v * dt);
      this.herd.pose(i, f.x, f.z, f.yaw, f.s, f.ph, waterLift(f.x, f.z));
    });
    this.herd.done();
  }
}
