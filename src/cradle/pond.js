// Cradle of Dust: the pond, the living wall of sandlings that seals it, and
// the other sandlings that come to help.
import * as THREE from 'three';
import { makerGeometry, makerMaterial } from '../critters.js';
import { rnd, clamp, angleTo } from '../util.js';
import { GLSL, U, WATER, START, pondR, rimDist, soil, groundAt, normalAt, dryAt, ss } from './land.js';

const SEG = 72, PER = 4, TAU = Math.PI * 2, UP = new THREE.Vector3(0, 1, 0);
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

export class Pond {
  constructor(scene, env) {
    this.fill = new Float32Array(SEG); this.sealed = 0; this.done = false; this.t = 0; this.level = WATER;
    this.uLevel = { value: WATER };
    // Water: a disc a little wider than the pond; what's above the ground's height isn't drawn.
    const rings = 22, pos = [], bed = [], idx = [];
    for (let i = 0; i <= rings; i++) for (let j = 0; j < 96; j++) { const a = (j / 96) * TAU, r = (pondR(a) + 1.5) * Math.pow(i / rings, 0.7), x = Math.cos(a) * r, z = Math.sin(a) * r; pos.push(x, 0, z); bed.push(soil(x, z)); }
    for (let i = 0; i < rings; i++) for (let j = 0; j < 96; j++) { const a = i * 96 + j, b = i * 96 + (j + 1) % 96; idx.push(a, b, a + 96, b, b + 96, a + 96); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aBed', new THREE.Float32BufferAttribute(bed, 1)); g.setIndex(idx);
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.06, metalness: 0, transparent: true, envMap: env, envMapIntensity: 1.5 });
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, U, { uLevel: this.uLevel });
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
          { float e = 0.06, h = wv(vP); vec3 wn = normalize(vec3((h - wv(vP + vec2(e, 0.0))) * 0.75, 1.0, (h - wv(vP + vec2(0.0, e))) * 0.75) * vec3(1.0, 1.0, 1.0));
            normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz); }`);
    };
    this.water = new THREE.Mesh(g, mat); this.water.receiveShadow = true; this.water.renderOrder = 2; scene.add(this.water);

    // The skin stretched between the linked sandlings, along the shore.
    const sp = [], sb = [], sf = [], si = [], W = [0.6, 0.1, -0.5, -1.1, -1.7, -2.3];
    for (let j = 0; j <= SEG; j++) W.forEach((w, k) => { const a = (j / SEG) * TAU, r = pondR(a) + w, x = Math.cos(a) * r, z = Math.sin(a) * r; sp.push(x, 0, z); sb.push(soil(x, z), k / 5); });
    for (let j = 0; j < SEG; j++) for (let k = 0; k < 5; k++) { const a = j * 6 + k; si.push(a, a + 1, a + 6, a + 1, a + 7, a + 6); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); sg.setAttribute('aBed', new THREE.Float32BufferAttribute(sb, 2)); this.sf = new THREE.BufferAttribute(new Float32Array(sp.length / 3), 1); sg.setAttribute('aFill', this.sf); sg.setIndex(si);
    sg.setAttribute('normal', new THREE.Float32BufferAttribute(sp.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    const sm = new THREE.MeshStandardMaterial({ color: '#6e4a35', roughness: 0.5, transparent: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });
    sm.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, U, { uLevel: this.uLevel });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + GLSL + 'attribute vec2 aBed; attribute float aFill; varying float vF, vK, vDry; varying vec2 vP; uniform float uLevel;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvF = aFill; vK = aBed.y; vP = position.xz; vDry = dryOf(landAt(position.xz), 0.0); transformed.y = max(aBed.x, uLevel) + 0.035;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + GLSL + 'varying float vF, vK, vDry; varying vec2 vP;')
        .replace('#include <color_fragment>', `
          float a = atan(vP.y, vP.x), vein = pow(1.0 - abs(sin(a * 58.0 + vnoise(vP * 1.4) * 3.0)), 7.0) + 0.6 * pow(1.0 - abs(sin(length(vP) * 7.0 + vnoise(vP * 2.0) * 4.0)), 7.0);
          float grow = smoothstep(vK * 0.8, vK * 0.8 + 0.2, vF * 1.02 + (vnoise(vP * 2.3) - 0.5) * 0.22);
          diffuseColor.rgb = mix(diffuseColor.rgb * (0.65 + 0.6 * vnoise(vP * 3.0)), vec3(0.1, 0.035, 0.02), clamp(vein, 0.0, 1.0) * 0.8) * (1.0 + 0.12 * sin(uTime * 2.2 + a * 6.0));
          float rag = vnoise(vP * 2.6) * 0.16; diffuseColor.a = grow * 0.94 * smoothstep(0.02 + rag, 0.1 + rag, vK) * (1.0 - smoothstep(0.84 - rag, 1.0 - rag, vK)) * (1.0 - smoothstep(0.5, 0.9, vDry));`);
    };
    this.skin = new THREE.Mesh(sg, sm); this.skin.receiveShadow = true; this.skin.renderOrder = 3; scene.add(this.skin);
    this.wall = new Herd(scene, SEG * PER);
    this.links = Array.from({ length: SEG * PER }, (_, i) => { const a = ((i + 0.5) / (SEG * PER)) * TAU, r = pondR(a) + (i % 2 ? 0.28 : -0.22) + rnd(-0.1, 0.1); return { x: Math.cos(a) * r, z: Math.sin(a) * r, yaw: Math.atan2(-Math.cos(a), -Math.sin(a)) + rnd(-0.35, 0.35) + (i % 2 ? 0 : Math.PI), s: rnd(0.5, 0.68), late: rnd(0, 0.5), ph: rnd(0, 9) }; });
    this.dirty = true;
  }
  seg(x, z) { return ((Math.floor((Math.atan2(z, x) / TAU + 1) * SEG) % SEG) + SEG) % SEG; }
  segAt(i) { const a = ((i + 0.5) / SEG) * TAU, r = pondR(a) + 0.1; return { x: Math.cos(a) * r, z: Math.sin(a) * r, a }; }
  // Someone at the shore adds their skin to the wall. True while there's something to do here.
  work(x, z, amt) {
    if (this.done || Math.abs(rimDist(x, z) + 0.3) > 1.7) return false;
    const i = this.seg(x, z); let did = false;
    for (const [k, w] of [[0, 1], [1, 0.45], [-1, 0.45]]) { const j = (i + k + SEG) % SEG; if (this.fill[j] < 1) { this.fill[j] = Math.min(1, this.fill[j] + amt * w); did = this.dirty = true; } }
    return did;
  }
  // The nearest gap in the wall.
  gap(x, z) {
    const s = this.seg(x, z);
    for (let k = 0; k <= SEG / 2; k++) for (const d of k ? [k, -k] : [0]) { const i = (s + d + SEG) % SEG; if (this.fill[i] < 1) return this.segAt(i); }
    return null;
  }
  update(dt) {
    let sum = 0; for (const f of this.fill) sum += f; this.sealed = sum / SEG;
    if (!this.done && this.sealed > 0.999) { this.done = true; this.t = 0; }
    if (this.done) {
      this.t += dt;
      this.level = WATER - 3.5 * ss(3, 48, this.t);
      U.uFront.value = this.t < 3 ? Math.max(U.uFront.value, 2) : 2 + 0.55 * (this.t - 3) + 1.15 * Math.max(0, this.t - 18);
    } else { this.level = WATER - 0.05 * this.sealed; U.uFront.value = -30 + 32 * this.sealed; }
    this.uLevel.value = this.level; this.water.visible = this.level > -3.35;
    for (let j = 0; j <= SEG; j++) { const f = (this.fill[j % SEG] + this.fill[(j + SEG - 1) % SEG]) / 2; for (let k = 0; k < 6; k++) this.sf.array[j * 6 + k] = f; }
    if (this.dirty) this.sf.needsUpdate = true;
    this.links.forEach((l, i) => { const f = this.fill[(i / PER) | 0], s = clamp((f - l.late) * 2, 0, 1) * (1 - ss(0.45, 0.8, dryAt(l.x, l.z))); l.ph += dt * 1.6; this.wall.pose(i, l.x, l.z, l.yaw, l.s * s, l.ph, Math.max(0, this.level - groundAt(l.x, l.z)) + 0.02); });
    this.wall.done(); this.dirty = false;
  }
}

// The others: they idle until you pass, then follow you and help at the water.
export class Friends {
  constructor(scene, pond, n = 28) {
    this.pond = pond; this.herd = new Herd(scene, n);
    this.list = Array.from({ length: n }, (_, i) => {
      let x, z; const a = rnd(0, TAU);
      if (i < 12) { const r = rnd(3, 9); x = START.x + Math.cos(a) * r; z = START.z + Math.sin(a) * r; } else { const r = pondR(a) + rnd(1, 4); x = Math.cos(a) * r; z = Math.sin(a) * r; }
      return { x, z, hx: x, hz: z, yaw: a, v: 0, s: rnd(0.42, 0.62), ph: rnd(0, 9), with: false, off: rnd(0, TAU), far: rnd(1, 2.6), t: rnd(0, 4), tx: x, tz: z };
    });
  }
  update(dt, you, walk) {
    this.count = 0;
    this.list.forEach((f, i) => {
      const d = Math.hypot(you.x - f.x, you.z - f.z); let want = 0, tx = f.tx, tz = f.tz;
      if (!f.with && d < 6.5) f.with = true;
      if (f.with) this.count++;
      const gap = f.with && !this.pond.done && rimDist(f.x, f.z) < 5 && rimDist(you.x, you.z) < 4.5 ? this.pond.gap(f.x, f.z) : null;
      f.busy = !!gap;
      if (gap) { tx = gap.x; tz = gap.z; const g = Math.hypot(tx - f.x, tz - f.z); want = g > 0.35 ? 2.4 : 0; if (rimDist(f.x, f.z) < 1.2) this.pond.work(f.x, f.z, dt * 0.2); }
      else if (f.with) { tx = you.x + Math.sin(f.off) * f.far; tz = you.z + Math.cos(f.off) * f.far; const g = Math.hypot(tx - f.x, tz - f.z); want = g > 0.5 ? Math.min(5.4, 0.6 + g * 1.3) : 0; }
      else { f.t -= dt; if (f.t < 0) { f.t = rnd(2, 6); f.tx = f.hx + rnd(-1.6, 1.6); f.tz = f.hz + rnd(-1.6, 1.6); } want = Math.hypot(tx - f.x, tz - f.z) > 0.3 ? 0.5 : 0; }
      if (want) f.yaw += clamp(angleTo(f.yaw, Math.atan2(tx - f.x, tz - f.z)), -4 * dt, 4 * dt);
      for (const o of this.list) if (o !== f) { const dx = f.x - o.x, dz = f.z - o.z, e = dx * dx + dz * dz; if (e < 0.3 && e > 1e-6) { const k = (0.55 - Math.sqrt(e)) * dt * 2 / Math.sqrt(e); f.x += dx * k; f.z += dz * k; } }
      f.v += clamp(want - f.v, -8 * dt, 6 * dt); f.ph += dt * (1.5 + f.v * 6);
      if (f.v > 0.01) walk(f, f.v * dt);
      this.herd.pose(i, f.x, f.z, f.yaw, f.s, f.ph, Math.max(0, this.pond.level - groundAt(f.x, f.z)));
    });
    this.herd.done();
  }
}
