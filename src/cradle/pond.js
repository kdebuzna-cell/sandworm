// Cradle of Dust: the pond, the living wall of sandlings that seals it, and
// the other sandlings that come to help.
import { fly } from './beast.js';
import * as THREE from 'three';
import { makerGeometry, makerMaterial } from '../critters.js';
import { rnd, clamp, angleTo } from '../util.js';
import * as tex from './textures.js';
import { GLSL, U, TAU, WATER, START, waters, rivers, watersAt, rimDist, rimWater, nearestWater, soil, noise, groundAt, normalAt, dryAt, touchDry, ss } from './land.js';

const PER = 4, WALL = 420, UP = new THREE.Vector3(0, 1, 0);
const q = new THREE.Quaternion(), qy = new THREE.Quaternion(), n3 = new THREE.Vector3(), m4 = new THREE.Matrix4(), p3 = new THREE.Vector3(), s3 = new THREE.Vector3();

// Sandlings, drawn in one go: pose(i, …) places one.
export class Herd {
  constructor(scene, n) {
    const g = makerGeometry(); this.ph = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); g.setAttribute('aPhase', this.ph);
    this.m = new THREE.InstancedMesh(g, makerMaterial(), n); this.m.frustumCulled = false; this.m.castShadow = this.m.receiveShadow = true; scene.add(this.m);
  }
  pose(i, x, z, yaw, size, phase, lift = 0, tilt = null) {
    q.setFromUnitVectors(UP, tilt || normalAt(x, z, n3).lerp(UP, ss(0.02, 0.2, lift)).normalize());   // (flat on the water, whatever the bed below does)
    q.multiply(qy.setFromAxisAngle(UP, yaw));
    this.m.setMatrixAt(i, m4.compose(p3.set(x, groundAt(x, z) + 0.015 + lift, z), q, s3.setScalar(Math.max(size, 0.0001)))); this.ph.array[i] = phase;
  }
  done() { this.m.instanceMatrix.needsUpdate = true; this.ph.needsUpdate = true; }
}

// How each water stands: how much of its shore is sealed, how far it has sunk, how far the dryness has come.
const BED = 3.3;   // how deep most waters are
// (drop: how far a sealed water's surface sinks in all. The deeper the middle, the faster it sinks, so a deep lake is empty in the very second a shallow one of its size would be.)
for (const w of waters) { w.drop = 3.5 * (w.deep - 0.34) / (BED - 0.34); w.gone = WATER - w.drop * 0.983; w.seg = Math.max(72, Math.round(TAU * w.r / 1.27)); w.fill = null; w.sealed = 0; w.done = false; w.t = 0; w.level = WATER; w.front = w.far = 0; w.slow = Math.sqrt(w.r / 14.5); w.full = w.slow * (18 + (w.range / w.slow - 10.25) / 1.7); }   // (full: the second its own circle is dry. From then on only the land between sealed waters goes on drying: w.far)

// Where the shore is sealed it rises out of the water as a bank of drying mud, and the water draws back from it. o: metres outside the water's edge, f: how sealed it is here. The bank's height (the bed's own where there's no bank); the shaders do the same.
const BANK = `
float bankAt(float bed, float o, float f, vec2 p) {
  float g = smoothstep(0.0, 1.0, f), rag = (vnoise(p * 0.9) - 0.5) * 0.7, top = ${WATER.toFixed(2)} - 0.12 + 0.2 * g + 0.05 * (vnoise(p * 1.9) - 0.5) - 0.3 * max(0.0, -o - 1.5 * g - rag * g) - 0.55 * max(0.0, o - 0.35);   // (outside it slopes down into a river's bed)
  return mix(bed, max(bed, top), smoothstep(0.02, 0.3, f) * smoothstep(-3.2, -2.6, o)); }`;
const bankAt = (bed, o, f) => { const g = ss(0, 1, f), top = WATER - 0.12 + 0.2 * g - 0.3 * Math.max(0, -o - 1.5 * g) - 0.55 * Math.max(0, o - 0.35); return bed + (Math.max(bed, top) - bed) * ss(0.02, 0.3, f) * ss(-3.2, -2.6, o); };
// How sealed its shore is in this direction.
const fillAt = (w, a) => { if (!w.fill) return 0; const s = ((a / TAU + 1) % 1) * w.seg - 0.5, i = Math.floor(s), t = s - i, n = w.seg; return w.fill[(i + n) % n] * (1 - t) + w.fill[(i + 1) % n] * t; };

// Where a river meets a lake: how far outside the lake's edge the lake's water gives way to the river's (behind a wall, at the wall), and how high the lake's water still stands o metres out in a bed that has run dry.
const cutAt = (f) => 1.4 - 1.5 * ss(0.3, 0.9, f), tongue = (w, o, f) => w.level - 0.25 * Math.max(0, o - 1.4) - 4 * f;
for (const w of waters) w.rv = rivers.filter((r) => r.from === w || r.to === w);

// How many sandlings it takes to hold a wall round this water.
export const needed = (w) => (w.r < 25 ? 0 : w.r < 40 ? 30 : w.r < 60 ? 60 : w.r < 90 ? 100 : w.r < 200 ? 150 : 200);

// The water's surface. flow: how fast it runs (m/s; rivers).
function waterMaterial(env, uLevel, flow) {
  const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.06, metalness: 0, transparent: true, envMap: env, envMapIntensity: 1.5 });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, { uLevel, uFlow: { value: flow } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + (flow ? 'uniform float uTime;' : GLSL + BANK + 'attribute float aOut, aFill;') + (flow ? 'attribute float aRise, aCut; ' : '') + 'varying float vCut; attribute float aBed; attribute vec2 aFlow; uniform float uFlow; varying float vDeep; varying vec2 vP; uniform float uLevel;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat top = ' + (flow ? 'max(uLevel, aRise)' : 'uLevel') + '; vCut = ' + (flow ? 'aCut' : '1.4 - 1.5 * smoothstep(0.3, 0.9, aFill) - aOut') + '; vDeep = top - ' + (flow ? 'aBed' : 'bankAt(aBed, aOut, aFill, position.xz)') + '; vP = aFlow - vec2(0.0, uTime * uFlow); transformed.y = top - 0.02 * step(0.01, uFlow);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + GLSL + `varying float vDeep, vCut; varying vec2 vP;
      float wv(vec2 p) { return vnoise(p * 1.6 + uTime * vec2(0.35, 0.2)) * 0.5 + vnoise(p * 3.7 - uTime * vec2(0.3, 0.5)) * 0.3 + vnoise(p * 9.0 + uTime * 0.8) * 0.12; }
      // The small life that shines at night: soft threads that curl and drift (x), and round sparks among them that come and go (y). Every layer is turned and bent, so the noise's own squares never show.
      const mat2 TURN = mat2(0.8, 0.6, -0.6, 0.8);
      float soft(vec2 p) { float s = 0.0, a = 0.53; for (int i = 0; i < 3; i++) { s += a * vnoise(p); p = TURN * p * 2.03 + 17.0; a *= 0.5; } return s; }
      vec2 shine(vec2 p) {
        vec2 q = p + 0.9 * vec2(vnoise(p * 0.9 + uTime * 0.06), vnoise(TURN * p * 0.9 - uTime * 0.05 + 40.0));
        float n = soft(q * 1.1 + uTime * vec2(0.05, 0.03)), th = 1.0 - abs(2.0 * n - 0.93) * 3.2, wide = smoothstep(0.3, 0.75, vnoise(p * 0.45 - uTime * 0.04 + 9.0));
        vec2 c = TURN * p * 3.4 + 0.5 * vec2(vnoise(p * 1.7), vnoise(p * 1.7 + 50.0)), i = floor(c), o = fract(c) - 0.5; float h = hash2(i), a = h * 6.283 + uTime * 0.4, px = max(fwidth(c.x), fwidth(c.y));
        float d = length(o - 0.62 * (vec2(fract(h * 91.7), fract(h * 57.3)) - 0.5) - 0.05 * vec2(cos(a), sin(a))), r = 0.06 + 0.08 * fract(h * 37.0);
        float sp = smoothstep(r, 0.0, d) * step(0.4, h) * pow(0.5 + 0.5 * sin(uTime * (0.6 + h) + h * 50.0), 2.0) * smoothstep(0.7, 0.25, px);
        return vec2(pow(max(th, 0.0), 2.0) * (0.25 + 0.75 * wide), sp * (0.35 + 0.65 * wide)); }`)
      .replace('#include <color_fragment>', `
        if (vDeep < 0.0 || vCut < 0.0) discard;
        vec3 deep = mix(vec3(0.10, 0.17, 0.07), vec3(0.012, 0.055, 0.045), smoothstep(0.1, 1.6, vDeep));
        float lily = 0.0;
        diffuseColor = vec4(deep, clamp(0.25 + 0.72 * (1.0 - exp(-vDeep * 2.2)), 0.0, 1.0) * smoothstep(0.0, 0.05, vDeep));`)
      .replace('#include <normal_fragment_maps>', `
        { float e = 0.06, h = wv(vP), calm = 0.75 / (1.0 + pow(length(vViewPosition) * 0.035, 2.0)); vec3 wn = normalize(vec3((h - wv(vP + vec2(e, 0.0))) * calm, 1.0, (h - wv(vP + vec2(0.0, e))) * calm));
          normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz); }`)
      .replace('#include <emissivemap_fragment>', `
        if (uNight > 0.0) { float k = vnoise(vP * 0.8 + uTime * vec2(0.08, 0.03)), rim = smoothstep(0.7, 0.0, vDeep); vec2 g = vDeep < 2.4 ? shine(vP) : vec2(0.0);   // brightest along the edge, none far out
          totalEmissiveRadiance += mix(vec3(0.02, 0.45, 1.0), vec3(0.05, 1.0, 0.6), smoothstep(0.25, 0.75, k)) * uNight * (rim * (0.1 + 0.45 * k * k) + (g.x * 0.42 + g.y * 1.5) * smoothstep(2.2, 0.2, vDeep)); }`);
  };
  mat.customProgramCacheKey = () => 'water' + (flow ? 1 : 0);
  return mat;
}

class Look {   // a water's surface and the bank along its shore, drawn while you're near
  constructor(scene, env, w) {
    this.w = w; this.uLevel = { value: w.level }; this.uDone = { value: 0 };
    // Water: a disc a little wider than the pond; what's above the ground's height isn't drawn.
    const { uLevel } = this, SEG = w.seg, cuts = [1.5, 0.7, 0, -0.5, -1, -1.6, -2.4, -3.5, -5, -7.5, -11, ...(w.deep > BED ? [0.05, 0.1, 0.16, 0.22, 0.28, 0.34, 0.4, 0.46, 0.52, 0.58, 0.64, 0.7].map((k) => -k * w.r) : [])].filter((c) => -c <= w.r * 0.7), m = Math.max(96, Math.round(w.r * 5)), rows = cuts.length, pos = [], bed = [], out = [], idx = [];
    for (const c of cuts) for (let j = 0; j < m; j++) { const a = (j / m) * TAU, r = w.R(a) + c, x = w.x + Math.cos(a) * r, z = w.z + Math.sin(a) * r; pos.push(x, 0, z); bed.push(soil(x, z)); out.push(c); }
    pos.push(w.x, 0, w.z); bed.push(soil(w.x, w.z)); out.push(-99); this.m = m; this.rows = rows;
    for (let i = 0; i < rows - 1; i++) for (let j = 0; j < m; j++) { const a = i * m + j, b = i * m + (j + 1) % m; idx.push(a, a + m, b, b, a + m, b + m); }
    for (let j = 0; j < m; j++) idx.push((rows - 1) * m + j, rows * m, (rows - 1) * m + (j + 1) % m);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aBed', new THREE.Float32BufferAttribute(bed, 1)); g.setAttribute('aOut', new THREE.Float32BufferAttribute(out, 1)); this.wf = new THREE.BufferAttribute(new Float32Array(bed.length), 1); g.setAttribute('aFill', this.wf); g.setIndex(idx);
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setAttribute('aFlow', new THREE.Float32BufferAttribute(pos.filter((_, i) => i % 3 !== 1), 2)); const mat = waterMaterial(env, uLevel, 0);
    this.water = new THREE.Mesh(g, mat); this.water.receiveShadow = true; this.water.renderOrder = 2; this.water.frustumCulled = false; scene.add(this.water);

    // The bank of drying mud between the linked sandlings, along the shore.
    const sp = [], sb = [], si = [], W = this.W = [4.6, 3.6, 2.8, 2, 1.5, 1.1, 0.8, 0.4, 0, -0.4, -0.8, -1.2, -1.6, -2, -2.5, -3.1], B = W.length;
    for (let j = 0; j <= SEG; j++) W.forEach((o) => { const a = (j / SEG) * TAU, r = w.R(a) + o, x = w.x + Math.cos(a) * r, z = w.z + Math.sin(a) * r; sp.push(x, 0, z); sb.push(soil(x, z), o); });
    for (let j = 0; j < SEG; j++) for (let k = 0; k < B - 1; k++) { const a = j * B + k; si.push(a, a + 1, a + B, a + 1, a + B + 1, a + B); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); sg.setAttribute('aBed', new THREE.Float32BufferAttribute(sb, 2)); this.sf = new THREE.BufferAttribute(new Float32Array(sp.length / 3), 1); sg.setAttribute('aFill', this.sf); sg.setIndex(si);
    sg.setAttribute('normal', new THREE.Float32BufferAttribute(sp.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    const sm = new THREE.MeshStandardMaterial({ roughness: 0.95, transparent: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 });
    sm.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, U, { uLevel, uDirt: { value: tex.dirt }, uCrack: { value: tex.cracks }, uDone: this.uDone });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + GLSL + BANK + 'attribute vec2 aBed; attribute float aFill; varying float vF, vO, vUp; varying vec3 vWP;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvF = aFill; vO = aBed.y; transformed.y = bankAt(aBed.x, vO, aFill, position.xz); vUp = transformed.y - aBed.x; transformed.y += 0.012; vWP = transformed;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + GLSL + 'uniform sampler2D uDirt, uCrack; uniform float uLevel, uDone; varying float vF, vO, vUp; varying vec3 vWP; float gH, gWet;')
        .replace('#include <color_fragment>', `
          { vec2 p = vWP.xz; float n = vnoise(p * 1.7) * 0.6 + vnoise(p * 5.0) * 0.4, up = vWP.y - uLevel;
            vec4 d = texture2D(uDirt, p * 0.36), c = texture2D(uCrack, p * 0.8 + n * 0.04); c.rgb = mix(c.rgb * vec3(0.72, 0.68, 0.62), d.rgb, 0.3);
            gWet = 1.0 - smoothstep(-0.02, 0.09, up + (n - 0.5) * 0.06);                      // dark and shining at the water's edge, pale and cracked above it
            vec4 m = mix(vec4(d.rgb * 0.8, d.a), c, smoothstep(0.45, 0.95, vF) * (1.0 - gWet) * 0.9);
            gH = m.a; diffuseColor.rgb = m.rgb * (1.0 - 0.5 * gWet);
            diffuseColor.a = smoothstep(0.03, 0.09, vUp + (n - 0.5) * 0.05) * (1.0 - smoothstep(0.55, 1.05, vO + (n - 0.5) * 0.5) * smoothstep(0.3, 0.12, vUp)) * (1.0 - uDone * smoothstep(0.5, 0.9, dryOf(landAt(p), 0.0)));
            if (diffuseColor.a < 0.04) discard; }`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.3, gWet * 0.85);')
        .replace('#include <normal_fragment_maps>', `{ vec3 P = -vViewPosition, dx = dFdx(P), dy = dFdy(P), n = normalize(cross(dx, dy)); if (dot(n, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz) < 0.0) n = -n;
          vec3 a = cross(dy, n), b = cross(n, dx); float d = dot(dx, a); normal = normalize(max(abs(d), 1e-12) * n - 0.04 * sign(d) * (dFdx(gH) * a + dFdy(gH) * b)); }`);
    };
    this.skin = new THREE.Mesh(sg, sm); this.skin.receiveShadow = true; this.skin.renderOrder = 1.5; this.skin.frustumCulled = false; scene.add(this.skin);   // (before the water, which then lies over its foot)
    this.fresh = true;
    // Across a big lake the far shore is further than the trees are drawn: a hazy line of treetops stands in for it.
    if (w.r < 60) return;
    const n = Math.round(w.r * 3), tp = [], ti = [];
    for (let j = 0; j <= n; j++) { const a = ((j % n) / n) * TAU, r = w.R(a) + 14, x = w.x + Math.cos(a) * r, z = w.z + Math.sin(a) * r, h = 15 + 7 * noise(x, z, 0.045) + 3.5 * noise(x, z, 0.17) + 1.5 * noise(x, z, 0.6); tp.push(x, -1, z, x, h, z); if (j < n) { const k = j * 2; ti.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
    const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3)); tg.setIndex(ti);
    const tm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uHaze: { value: scene.fog.color }, uGreen: { value: 1 }, uLit: U.uLit, uMid: { value: new THREE.Vector2(w.x, w.z) } },
      vertexShader: 'varying vec3 vW; varying float vD; void main() { vW = position; vec4 p = viewMatrix * vec4(position, 1.0); vD = length(p.xyz); gl_Position = projectionMatrix * p; gl_Position.z = min(gl_Position.z, gl_Position.w * 0.99999); }',
      fragmentShader: `uniform vec3 uHaze; uniform vec2 uMid; uniform float uGreen, uLit; varying vec3 vW; varying float vD;
        void main() { if (dot(vW.xz - cameraPosition.xz, vW.xz - uMid) < 0.0) discard;   // only the far shore: never the near one from behind
          vec3 c = vec3(0.045, 0.12, 0.04) * (0.7 + 0.03 * vW.y) * uLit; gl_FragColor = vec4(mix(c, uHaze, 0.62 + 0.16 * smoothstep(200.0, 850.0, vD)), smoothstep(150.0, 215.0, vD) * uGreen); }` });
    this.far = new THREE.Mesh(tg, tm); this.far.renderOrder = 1; this.far.frustumCulled = false; scene.add(this.far);
  }
  update() {
    const w = this.w; this.uLevel.value = w.level; if (this.far) { this.far.material.uniforms.uGreen.value = 1 - ss(10, 40, w.front); this.far.visible = w.front < 40; }   // (its trees die with the lake)
    this.water.visible = w.level > -w.deep - 0.05; this.uDone.value = ss(3, 12, w.t); this.skin.visible = w.sealed > 0 && (w.t < 90 * w.slow || w.rv.some((r) => !r.done));   // (it goes on holding back a river that still runs)
    if (!w.dirty && !this.fresh) return; this.fresh = w.dirty = false;
    for (let j = 0; j <= w.seg; j++) { const f = fillAt(w, j / w.seg * TAU), B = this.W.length; this.sf.array.fill(f, j * B, j * B + B); }
    for (let j = 0; j < this.m; j++) { const f = fillAt(w, j / this.m * TAU); for (let i = 0; i < this.rows; i++) this.wf.array[i * this.m + j] = f; }
    this.sf.needsUpdate = this.wf.needsUpdate = true;
  }
  drop(scene) { for (const m of [this.water, this.skin, this.far]) if (m) { scene.remove(m); m.geometry.dispose(); m.material.dispose(); } }
}

class RiverLook {   // a river's surface: a ribbon along its course
  constructor(scene, env, r) {
    this.w = r; this.uLevel = { value: r.level }; const pos = [], bed = [], flow = [], idx = [], C = 9, line = r.line, pts = [], ends = this.ends = []; let run = 0;
    for (let i = 1; i < line.length; i++) { const [a, b] = line[i - 1], [c, d] = line[i], n = Math.round(Math.hypot(c - a, d - b) / 3.4); for (let k = 0; k < n; k++) pts.push([a + (c - a) * k / n, b + (d - b) * k / n]); } pts.push(line[line.length - 1]);
    pts.forEach(([x, z], i) => {
      const p = pts[Math.max(0, i - 3)], q = pts[Math.min(pts.length - 1, i + 3)], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, nx = (q[1] - p[1]) / l, nz = -(q[0] - p[0]) / l; if (i) run += Math.hypot(x - pts[i - 1][0], z - pts[i - 1][1]);
      for (let c = 0; c < C; c++) { const o = (c / (C - 1) * 2 - 1) * (r.half + 2.4), u = x + nx * o, v = z + nz * o; pos.push(u, 0, v); { const i = bed.length, a = r.from.rim(u, v), b = r.to.rim(u, v), w = a < b ? r.from : r.to, o = Math.min(a, b); if (o < 16) ends.push([i, w, o, Math.atan2(v - w.z, u - w.x)]); } bed.push(soil(u, v)); flow.push(o * 1.3, run * 0.55); }
      if (i) for (let c = 0; c < C - 1; c++) { const a = (i - 1) * C + c; idx.push(a, a + 1, a + C, a + 1, a + C + 1, a + C); }
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setAttribute('aBed', new THREE.Float32BufferAttribute(bed, 1)); g.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 2)); g.setIndex(idx);
    g.setAttribute('aRise', this.rise = new THREE.BufferAttribute(new Float32Array(bed.length).fill(-99), 1)); g.setAttribute('aCut', this.cut = new THREE.BufferAttribute(new Float32Array(bed.length).fill(9), 1));
    const m = waterMaterial(env, this.uLevel, 0.9); m.side = THREE.DoubleSide; this.water = new THREE.Mesh(g, m); this.water.receiveShadow = true; this.water.renderOrder = 2; this.water.frustumCulled = false; scene.add(this.water);
  }
  update() {
    const r = this.w, { from: a, to: b } = r, now = a.sealed * 7 + b.sealed * 13 + a.level + b.level * 3; this.uLevel.value = r.level; this.water.visible = r.level > -2.5 || !a.done || !b.done;
    if (Math.abs(now - this.was) < 0.004) return; this.was = now;
    for (const [i, w, o, t] of this.ends) { const f = fillAt(w, t); this.cut.array[i] = o - cutAt(f); this.rise.array[i] = tongue(w, o, f); }
    this.cut.needsUpdate = this.rise.needsUpdate = true;
  }
  drop(scene) { scene.remove(this.water); this.water.geometry.dispose(); this.water.material.dispose(); }
}

export class Waters {
  constructor(scene, env) { this.scene = scene; this.env = env; this.looks = new Map(); this.wall = new Herd(scene, WALL); this.sealed = 0; this.dryT = 0; }
  seg(w, x, z) { return ((Math.floor((Math.atan2(z - w.z, x - w.x) / TAU + 1) * w.seg) % w.seg) + w.seg) % w.seg; }
  // Someone at the shore adds their skin to the wall. True while there's something to do here.
  work(x, z, amt) {
    const w = watersAt(x, z).find((q) => !q.done && Math.abs(q.rim(x, z) + 0.3) < 1.7); if (!w || (this.helpers || 0) < needed(w)) return false;
    if (!w.fill) w.fill = new Float32Array(w.seg);
    const i = this.seg(w, x, z); let did = false;
    for (const [k, q] of [[0, 1], [1, 0.45], [-1, 0.45]]) { const j = (i + k + w.seg) % w.seg; if (w.fill[j] < 1) { w.fill[j] = Math.min(1, w.fill[j] + amt * q); did = w.dirty = w.moved = true; } }
    return did;
  }
  // The nearest gap in this water's wall that no one else (taken) is on.
  gap(w, x, z, taken) {
    const s = this.seg(w, x, z), half = w.seg >> 1;
    for (let k = 0; k <= half; k++) for (const d of k ? [k, -k] : [0]) { const i = (s + d + w.seg) % w.seg; if ((!w.fill || w.fill[i] < 1) && !taken.has(i)) return i; }
    return -1;
  }
  spot(w, i) { const a = ((i + 0.5) / w.seg) * TAU, r = w.R(a) + 0.1; return { x: w.x + Math.cos(a) * r, z: w.z + Math.sin(a) * r }; }
  update(dt, you) {
    let spread = false, creep = false; this.sealed = 0;
    for (const w of waters) {
      if (w.moved) { w.moved = false; let sum = 0; for (const f of w.fill) sum += f; w.sealed = sum / w.seg; if (w.sealed > 0.999) { w.done = true; w.sealed = 1; w.t = 0; if (!w.others) this.just = w; } }
      if (w.done) {
        this.sealed++; const top = w.range;
        if (w.front < top || w.level > w.gone) { w.t += dt; const t = w.t / w.slow; w.level = WATER - w.drop * ss(3, 48, t); w.front = Math.min(top, w.slow * (t < 3 ? 2 * t / 3 : 2 + 0.55 * (t - 3) + 1.15 * Math.max(0, t - 18))); spread = true; }
        else if (w.far < 6000) { w.t += dt; creep = true; }
        const s = Math.max(0, w.t - w.full); w.far = w.front + 2.5 * s + 10 * Math.max(0, s - 200);
      } else w.level = WATER - 0.05 * w.sealed;
      const d = Math.hypot(w.x - you.x, w.z - you.z) - w.max, l = this.looks.get(w);
      if (!l && d < 270) this.looks.set(w, new Look(this.scene, this.env, w)); else if (l && d > 340) { l.drop(this.scene); this.looks.delete(w); }
    }
    for (const r of rivers) {
      if (r.from.done && !r.done) { r.done = true; if (!r.from.others) this.cut = r; }
      if (r.done && r.t < 120) { r.t += dt; r.level = WATER - 2.6 * ss(3, 45, r.t); r.front = 42 * ss(12, 95, r.t); spread = true; }
      const d = Math.hypot(r.cx - you.x, r.cz - you.z) - r.reach, l = this.looks.get(r);
      if (!l && d < 270) this.looks.set(r, new RiverLook(this.scene, this.env, r)); else if (l && d > 340) { l.drop(this.scene); this.looks.delete(r); }
    }
    if (spread && (this.dryT -= dt) < 0) { this.dryT = 0.12; touchDry(); }
    if (creep && (this.creepT = (this.creepT || 0) - dt) < 0) { this.creepT = 0.7; touchDry(true); }
    for (const l of this.looks.values()) l.update();
    // The linked sandlings nearest you.
    const near = nearestWater(you.x, you.z), w = near.w; this.near = w; this.nearD = near.d; let n = 0;
    if (near.d < 90 && w.fill && w.t < 90 * w.slow) {
      const half = Math.min(w.seg >> 1, (WALL / PER) >> 1), s = this.seg(w, you.x, you.z);
      for (let k = -half; k < half; k++) { const j = (s + k + w.seg) % w.seg, f = w.fill[j]; if (!f) continue; for (let q = 0; q < PER; q++) {
        const i = j * PER + q, h = (v) => { const e = Math.sin(i * 12.9898 + v * 78.233 + w.id) * 43758.5453; return e - Math.floor(e); }, a = ((i + 0.5) / (w.seg * PER)) * TAU, r = w.R(a) + (i % 2 ? 0.28 : -0.22) + h(1) * 0.2 - 0.1, x = w.x + Math.cos(a) * r, z = w.z + Math.sin(a) * r, size = clamp((f - h(2) * 0.5) * 2, 0, 1) * (w.done ? 1 - ss(0.45, 0.8, dryAt(x, z)) : 1);
        if (size > 0.01) this.wall.pose(n++, x, z, Math.atan2(-Math.cos(a), -Math.sin(a)) + h(3) * 0.7 - 0.35 + (i % 2 ? 0 : Math.PI), (0.5 + h(4) * 0.18) * size, U.uTime.value * 1.6 + h(5) * 9, waterLift(x, z) + 0.02);
      } }
    }
    this.wall.m.count = n; this.wall.done();
  }
}

// How far the water's surface is above the ground here.
export const waterLift = (x, z) => {
  const g = groundAt(x, z), rd = rimDist(x, z), r = rd < 0 && rimWater.river ? rimWater : null; let top = g, bank = g, lake = false; if (rd > 4.6) return 0;
  for (const w of watersAt(x, z)) {
    if (Math.hypot(x - w.x, z - w.z) - w.max > 16) continue;
    const o = w.rim(x, z); if (o > 16) continue; const f = fillAt(w, Math.atan2(z - w.z, x - w.x));
    if (o < 0 || (r && o < cutAt(f))) { if (o < cutAt(f) || !r) { lake = true; top = Math.max(top, w.level); } } else if (r) top = Math.max(top, tongue(w, o, f));
    if (f && o < 4.6 && o > -3.2) { const b = bankAt(soil(x, z), o, f); bank = Math.max(bank, g + Math.max(0, b - g) * (1 - ss(3, 12, w.t) * ss(0.5, 0.9, dryAt(x, z)))); }   // (or the bank's top)
  }
  if (r && !lake) top = Math.max(top, r.level);
  if (top > bank) top = Math.max(bank, top - 0.07 * ss(0, 0.25, top - bank));   // swimmers lie in the water, not on it
  return Math.max(top, bank) - g;
};
// The others don't care to get wet: they turn aside before the water, and only swim a river (ford) when you have crossed it.
const EDGE = 0.15, bank = { rd: 99, x: 0, z: 0 };
// How near f is to water it won't enter, and which way is away from it (false: none near, or it may go in).
function atBank(f) {
  const rd = bank.rd = rimDist(f.x, f.z), w = rimWater; if (rd > 1.8 || (w.river && (f.ford === w || (f.busy && (w.from === f.job || w.to === f.job)))) || (w.done && w.level < groundAt(f.x, f.z) - 0.12)) return false;   // (sealed: the bed has dried)
  const e = 0.3, x = rimDist(f.x + e, f.z) - rimDist(f.x - e, f.z), z = rimDist(f.x, f.z + e) - rimDist(f.x, f.z - e), l = Math.hypot(x, z) || 1; bank.x = x / l; bank.z = z / l; return true;
}
// Is the middle of this river still between a and b?
const between = (r, a, b) => { const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.min(160, Math.ceil(d)); for (let i = 0; i <= n; i++) { const t = i / Math.max(1, n); if (rimDist(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t) < -0.6 * r.half && rimWater === r) return true; } return false; };
// The others: they idle until you pass, then follow you and help at the water.
export const MOST = 260;
export class Friends {
  constructor(scene, pond, n = 46) {
    this.pond = pond; this.herd = new Herd(scene, MOST); this.wild = n; this.job = null; this.list = [];
    for (let i = 0; i < n; i++) { const a = rnd(0, TAU), r = i < 12 ? rnd(3, 9) : waters[0].R(a) + rnd(1, 4); this.add(Math.cos(a) * r + (i < 12 ? START.x : 0), Math.sin(a) * r + (i < 12 ? START.z : 0), false); }
  }
  add(x, z, mine) { if (this.list.length >= MOST) return null; for (let i = 0, p = { x, z }; i < 12 && atBank(p) && bank.rd < EDGE; i++) { x = p.x += bank.x * 0.5; z = p.z += bank.z * 0.5; }   // (never hatched in the water)
    const f = { x, z, hx: x, hz: z, yaw: rnd(0, TAU), v: 0, s: rnd(0.42, 0.62), ph: rnd(0, 9), with: mine, off: rnd(0, TAU), far: rnd(1, 2.6), t: rnd(0, 4), tx: x, tz: z, seg: -1, pop: mine ? 0 : 1 }; this.list.push(f); return f; }
  // Binding into a worm: everyone with you gets a place in her body, those nearest the head end the ones nearest the head. at(s, side): that place on the ground, u: how far back along her it is (0 … 1).
  lineUp(at, n) {
    const l = this.list.filter((f) => f.with), a = at(0, 0), b = at(1, 0), dx = b.x - a.x, dz = b.z - a.z; l.sort((p, q) => (p.x - q.x) * dx + (p.z - q.z) * dz);
    l.forEach((f, i) => { const u = Math.min(0.97, (i + 0.5) / l.length), p = at(u, [0, 0.75, -0.75, 0.38, -0.38][i % 5] * (1 - 0.7 * ss(0.55, 1, u))); f.slot = { x: p.x, z: p.z, u, yaw: Math.atan2(a.x - b.x, a.z - b.z) }; f.seg = -1; });
  }
  bound() { this.list = this.list.filter((f) => !f.slot); while (this.list.length < this.wild) this.add(1e6, 1e6, false); }   // they're part of her now
  update(dt, you, walk) {
    const had = this.count || 0; this.count = 0; const P = this.pond, w = P.near, small = you.kind === 'sand', ring = 1 + Math.sqrt(this.list.length) * 0.14;
    if (small && P.nearD < 4.5 && !w.done && had >= needed(w)) this.job = w; else if (this.job && (this.job.done || !small || had < needed(this.job) || this.job.rim(you.x, you.z) > 40)) this.job = null;
    const job = this.job, taken = new Set(), cells = new Map(); let n = 0;
    for (const f of this.list) { if (!job) f.seg = -1; else if (f.seg >= 0) { if (f.seg >= job.seg || (job.fill && job.fill[f.seg] >= 1)) f.seg = -1; else taken.add(f.seg); } const k = Math.floor(f.x) * 65536 + Math.floor(f.z); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(f); }
    // Wild ones: up to 46 in all while you're few; with a bigger family, only as many as it has lost.
    const alone = this.list.reduce((s, f) => s + !f.with, 0), free = small && !you.binding && you.split == null ? clamp(Math.max(this.wild, you.family || 0) - had, 0, this.wild) : this.wild;
    for (let i = alone; i < free && this.list.length < MOST; i++) this.add(1e6, 1e6, false);
    if (alone > free) { let extra = alone - free; this.list = this.list.filter((f) => f.with || extra <= 0 || Math.hypot(you.x - f.x, you.z - f.z) < 90 || !extra--); }   // the ones you left behind
    const yr = rimDist(you.x, you.z) < -1 && rimWater.river && !rimWater.done ? rimWater : null;
    let seek = 12;   // looking for a gap takes a while: a few of them each frame
    for (const f of this.list) {
      const d = Math.hypot(you.x - f.x, you.z - f.z); let want = 0, tx = f.tx, tz = f.tz;
      if (f.held) { f.seg = -1; f.busy = false; f.ph += dt * 16; if (d < 130) this.herd.pose(n++, f.x, f.z, f.yaw, f.s * f.pop, f.ph, f.up - groundAt(f.x, f.z) + 0.03, UP); continue; }   // (in a Lantern cat's mouth)
      if (small && !you.binding && !f.with && d < 6.5) f.with = true;
      if (f.seg >= 0) f.out = true; else if (d < 60) f.out = false;   // (at work far along the shore: it finds its way back to you)
      if (f.with && d > (f.out ? 1200 : 160)) f.with = f.out = false;
      if (!f.with && d > 75) {   // the wild ones wait by the next water you come to
        if (P.nearD > 60 || P.nearD < 25 || w.done) continue;
        const a = rnd(0, TAU), r = w.R(a) + rnd(1, 4); f.x = f.hx = f.tx = w.x + Math.cos(a) * r; f.z = f.hz = f.tz = w.z + Math.sin(a) * r;
      }
      if (f.with) this.count++;
      f.pop = Math.min(1, f.pop + dt * 1.6);
      if (f.fl) { if (you.binding) f.fl = null; else if (fly(f, dt, walk)) { f.seg = -1; f.busy = false; this.herd.pose(n++, f.x, f.z, f.yaw, f.s * f.pop, f.ph, waterLift(f.x, f.z) + f.fl.h, null); continue; } }   // (thrown by a Mudtusk)
      if (yr && f.with) f.ford = yr; else if (f.ford && (!f.with || (Math.random() < dt * 4 && !between(f.ford, f, you)))) f.ford = null;
      if (f.with && job && f.seg < 0 && seek > 0 && Math.abs(job.rim(f.x, f.z)) < 9) { seek--; f.seg = P.gap(job, f.x, f.z, taken); if (f.seg >= 0) taken.add(f.seg); }
      f.busy = f.with && job && f.seg >= 0; f.job = f.busy ? job : null;
      let swell = 1;
      if (you.binding) { if (f.slot) {   // to its place, then pressed close until her skin closes over it
        const b = you.binding, s = f.slot, e = Math.hypot(s.x - f.x, s.z - f.z); tx = s.x; tz = s.z; want = e > 0.25 ? clamp(e / Math.max(0.5, b.tGather * 0.8 - b.t), Math.min(3, 1 + e), 20) : 0;
        if (e < 1.5) { const k = Math.min(1, dt * 3); f.x += (s.x - f.x) * k; f.z += (s.z - f.z) * k; f.yaw += clamp(angleTo(f.yaw, s.yaw), -6 * dt, 6 * dt); if (e < 0.6) want = 0; }
        const near = ss(s.u + 0.45, s.u + 0.05, b.from); swell = 1 + (clamp(b.press / f.s, 1, 2.6) - 1) * near; f.ph += dt * near * 9; if (b.from < s.u - 0.06) f.pop = Math.max(0, f.pop - dt * 4.6);
      } }
      else if (f.loose && you.split != null) { tx = f.hx; tz = f.hz; want = Math.hypot(tx - f.x, tz - f.z) > 0.3 ? 1.7 : 0; }   // just come out of her: it wriggles free
      else if (f.busy) { const g = P.spot(job, f.seg); tx = g.x; tz = g.z; const e = Math.hypot(tx - f.x, tz - f.z); want = e > 0.35 ? Math.min(8, 2.2 + e * 0.6) : 0;
        if (e > 5) { const a = Math.atan2(f.z - job.z, f.x - job.x), b = Math.atan2(g.z - job.z, g.x - job.x), q = a + Math.sign(angleTo(a, b)) * Math.min(3.5 / job.r, 0.4), r = job.R(q) + 0.3 + (f.far - 1) * 0.8; tx = job.x + Math.cos(q) * r; tz = job.z + Math.sin(q) * r; }   // round along the shore
        const left = e > 5 ? Math.abs(angleTo(Math.atan2(f.z - job.z, f.x - job.x), Math.atan2(g.z - job.z, g.x - job.x))) * job.r : e;
        if (f.for !== f.seg || left < f.left - 0.3) { f.for = f.seg; f.left = left; f.jam = 0; } else f.jam += dt;   // no nearer for a while: something's in the way
        if (e < 1.6) P.work(f.x, f.z, dt * 0.2); else if (e < 5 && f.jam > 3) P.work(g.x, g.z, dt * 0.2);   // (a stone lies on its spot: it reaches round)
        else if (f.jam > 1.2) { const a = Math.atan2(tx - f.x, tz - f.z) + (Math.floor(f.jam / 1.5) % 2 ? 1.3 : -1.3); tx = f.x + Math.sin(a) * 3; tz = f.z + Math.cos(a) * 3; } }
      else if (f.with) { tx = you.x + Math.sin(f.off) * f.far * ring; tz = you.z + Math.cos(f.off) * f.far * ring; const g = Math.hypot(tx - f.x, tz - f.z); want = g > 0.5 ? Math.min(9, 0.6 + g * 1.3) : 0; }
      else { f.t -= dt; if (f.t < 0) { f.t = rnd(2, 6); f.tx = f.hx + rnd(-1.6, 1.6); f.tz = f.hz + rnd(-1.6, 1.6); } want = Math.hypot(tx - f.x, tz - f.z) > 0.3 ? 0.5 : 0; }
      const shy = !you.binding && atBank(f), rd = bank.rd, nx = bank.x, nz = bank.z, x0 = f.x, z0 = f.z;
      if (shy && rd < 0) { tx = f.x + nx * 2; tz = f.z + nz * 2; want = Math.max(want, 2.4); }   // in it all the same: swim out
      else if (shy && want) { const e = Math.hypot(tx - f.x, tz - f.z) || 1; let ux = (tx - f.x) / e, uz = (tz - f.z) / e; const to = -(ux * nx + uz * nz); if (to > 0) { const k = to * (1 - ss(EDGE, 1.6, rd)); ux += nx * k; uz += nz * k; want *= Math.min(1, Math.hypot(ux, uz)); if (want > 0.15) { tx = f.x + ux * e; tz = f.z + uz * e; } else want = 0; } }   // bend along the shore; stop if there's only water ahead
      if (want && !(you.binding && Math.hypot(tx - f.x, tz - f.z) < 1.5)) f.yaw += clamp(angleTo(f.yaw, Math.atan2(tx - f.x, tz - f.z)), -5 * dt, 5 * dt);
      if (!you.binding) { const ci = Math.floor(f.x), cj = Math.floor(f.z); for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) for (const o of cells.get(i * 65536 + j) || []) if (o !== f) { const dx = f.x - o.x, dz = f.z - o.z, e = dx * dx + dz * dz; if (e < 0.3 && e > 1e-6) { const k = (0.55 - Math.sqrt(e)) * dt * 2 / Math.sqrt(e); f.x += dx * k; f.z += dz * k; } } }
      f.v += clamp(want - f.v, -8 * dt, (you.binding ? 22 : 6) * dt); f.ph += dt * (1.5 + f.v * 6);
      if (f.v > 0.01) walk(f, f.v * dt);
      if (shy) { const k = -((f.x - x0) * nx + (f.z - z0) * nz) - Math.max(0, rd - EDGE); if (k > 0) { f.x += nx * k; f.z += nz * k; } }   // no step takes it further in
      if (d < 130) this.herd.pose(n++, f.x, f.z, f.yaw, f.s * f.pop * swell, f.ph, waterLift(f.x, f.z) + (1 - f.pop) * f.pop * 2.4, d > 35 ? UP : null);
    }
    this.herd.m.count = n; this.herd.done(); P.helpers = this.count;
  }
}
