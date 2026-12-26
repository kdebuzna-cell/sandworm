// Day and night in the Deep Desert (user, 2026-12-26). Ten minutes of day, five
// of night: the sun crosses the sky and sets red, then the stars come out and
// two moons rise over the dunes. In a shared game everyone has the host's time.
//
//   sky.t      seconds since dawn (kept in the save, with the life record)
//   sky.night  0 by day … 1 at night
import * as THREE from 'three';
import { BASE } from './terrain.js';
import { M } from './kit.js';

export const DAY = 600, NIGHT = 300, ROUND = DAY + NIGHT;
const RAD = Math.PI / 180, ss = THREE.MathUtils.smoothstep, NOON = -0.95;   // (the old, fixed sun stood where this one is in mid-afternoon)
const aim = (v, el, az) => v.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az));
const C = (h) => new THREE.Color(h), raw = (h) => new THREE.Color().setStyle(h, THREE.LinearSRGBColorSpace);   // raw: as seen on screen
// By day, at sunset, by night.
const HAZE = [C('#e0a27c'), C('#d97a4c'), C('#2b3a5c')], TOP = [raw('#b8a18c'), raw('#6a5070'), raw('#070b1c')];
const SUN = [C('#ffe6c8'), C('#ff9550')], MOON = C('#6c96ff');
const UP = [C('#ffc9a0'), C('#e08a78'), C('#6a90f2')], DOWN = [C('#8a3a18'), C('#7a3020'), C('#3a4676')];
const TINT = [C('#ffffff'), C('#ffc4a4'), C('#6478a8')], STORM = C('#2a2830');
const mix3 = (out, k, dusk, night) => out.copy(k[0]).lerp(k[1], dusk).lerp(k[2], night);

const DOME = `varying vec3 d; uniform vec3 a, b, s, m1, m2; uniform float t, dusk, night, clear;
  float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
  vec3 stars(vec2 p, float many, float big) {
    vec2 i = floor(p); float r = h(i); if (r < 1.0 - many) return vec3(0.0);
    float k = (r - 1.0 + many) / many; vec2 o = fract(p) - 0.5 - (vec2(h(i + 3.1), h(i + 7.7)) - 0.5) * 0.7;
    return mix(vec3(0.7, 0.82, 1.0), vec3(1.0, 0.82, 0.62), h(i + 5.0)) * smoothstep(big * (0.35 + 0.65 * k * k * k), 0.0, length(o)) * (0.35 + 0.9 * k * k) * (0.85 + 0.35 * sin(t * (1.0 + k * 3.0) + r * 900.0));
  }
  vec3 moon(vec3 c, vec3 v, vec3 m, float r, vec3 col) {   // a lit ball with seas on it, and a soft ring of light
    float q = dot(v, m); if (q < 0.9) return c;
    vec3 x = normalize(cross(vec3(0.0, 1.0, 0.0), m)), y = cross(m, x); vec2 p = vec2(dot(v, x), dot(v, y)) / r; float l = length(p), disc = 1.0 - smoothstep(0.95, 1.0, l);
    vec3 nn = vec3(p, sqrt(max(0.0, 1.0 - l * l))); float lit = smoothstep(-0.1, 0.5, dot(nn, normalize(vec3(-0.6, 0.35, 0.7)))), sea = 0.6 + 0.7 * n(p * 2.3 + r * 90.0) - 0.25 * n(p * 6.0);
    float low = smoothstep(-0.02, 0.16, v.y) * night * clear;   // (it comes up out of the haze)
    return mix(c + col * 0.1 * pow(max(0.0, 1.0 - l * r / 0.4), 3.0) * low, mix(b * 0.8, col, 0.08 + 0.8 * lit * sea), disc * low);
  }
  void main() {
    vec3 v = normalize(d); float hi = smoothstep(0.06, 0.6, v.y), q = max(dot(v, s), 0.0); vec3 c = mix(a, b, hi * clear);
    float over = smoothstep(0.03, 0.2, v.y) * clear;
    c += vec3(0.55, 0.2, 0.02) * dusk * pow(q, 5.0) * over * 0.6;
    if (night > 0.01) {
      vec2 g = v.xz / (1.0 + max(v.y, 0.0)); float band = smoothstep(0.42, 0.0, abs(dot(v, normalize(vec3(0.55, 0.25, -0.8))))) * (0.35 + 0.65 * n(v.xz * 6.0 + v.y * 4.0)), up = smoothstep(0.05, 0.3, v.y) * night * clear;
      c += (stars(g * 95.0, 0.07, 0.13) * 1.5 + stars(g * 210.0 + 40.0, 0.07 + 0.16 * band, 0.2) * 0.75 + vec3(0.13, 0.14, 0.23) * band * band) * up;
    }
    c += mix(vec3(1.0, 0.85, 0.6), vec3(1.0, 0.55, 0.25), dusk) * (smoothstep(0.99955, 0.99975, q) + pow(q, 180.0) * 0.35) * smoothstep(0.0, 0.1, v.y) * clear * (1.0 - night);
    if (night > 0.01) { c = moon(c, v, m1, 0.055, vec3(0.86, 0.92, 1.0)); c = moon(c, v, m2, 0.027, vec3(1.0, 0.76, 0.56)); }
    gl_FragColor = vec4(c, 1.0);
  }`;

// Lamps seen from far off at night: soft glows round the harvesters' searchlights
// and windows, the aircraft and the stronghold. One small cloud of points.
const MAX = 220, WARM = C('#ffb866'), RED = C('#ff3a20'), WHITE = C('#ffe0b0');
const HV = [[-15, 25.5, 60, 110, WARM], [15, 25.5, 60, 110, WARM], [0, 42.3, 44, 60, WHITE], [-26, 22, -58, 36, RED], [26, 22, -58, 36, RED]];
const CAR = [[33, 52, 33, 60, WHITE], [-33, 52, 33, 60, WHITE], [33, 52, -33, 60, WHITE], [-33, 52, -33, 60, WHITE], [0, 106, 51, 60, WARM]];
const HOME = [[250, 178, -330, 260, WARM], [0, 24, -260, 200, WARM], [-150, 74, -456, 150, WARM], [150, 74, -456, 150, WARM]];
{ const R = BASE.r - 16, SEG = Math.round(56 * BASE.r / 640); for (let i = 3; i < SEG; i += 7) { const a = (i / SEG) * Math.PI * 2; if (Math.sin(a) <= 0.95) HOME.push([Math.cos(a) * R, 38, Math.sin(a) * R, 120, WARM]); } }
const v3 = new THREE.Vector3();

export class DayNight {
  // bits: { sun, hemi } lights; terrain's uNight if it has one; the particle clouds the sun lights.
  constructor(scene, bits) {
    Object.assign(this, bits); this.scene = scene;
    this.t = 400; this.night = 0; this.dusk = 0; this.tint = new THREE.Color(1, 1, 1); this.fog = new THREE.Color();
    this.wing = M.wingBlur.color.clone();
    const V = () => new THREE.Vector3(), u = this.u = { a: { value: C('#fff') }, b: { value: C('#fff') }, s: { value: V() }, m1: { value: V() }, m2: { value: V() }, t: { value: 0 }, dusk: { value: 0 }, night: { value: 0 }, clear: { value: 1 } };
    // Drawn at the very back, after the ground, so only the sky you can see costs anything.
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.ShaderMaterial({ uniforms: u, side: THREE.BackSide, depthWrite: false, fog: false, fragmentShader: DOME,
      vertexShader: 'varying vec3 d; void main() { d = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }' }));
    this.dome.frustumCulled = false; this.dome.renderOrder = 1; scene.add(this.dome);

    const g = new THREE.BufferGeometry(); this.pos = new Float32Array(MAX * 3); this.col = new Float32Array(MAX * 3); this.size = new Float32Array(MAX);
    for (const [k, arr, n] of [['position', this.pos, 3], ['aCol', this.col, 3], ['aSize', this.size, 1]]) g.setAttribute(k, new THREE.BufferAttribute(arr, n).setUsage(THREE.DynamicDrawUsage));
    this.lu = { px: { value: 500 }, k: { value: 0 }, far: { value: 4000 } };
    this.lamps = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: this.lu, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec3 aCol; attribute float aSize; uniform float px, k, far; varying vec3 c;
        void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); float z = max(1.0, -p.z); c = aCol * k * exp(-z / far); p.xyz *= 1.0 - min(0.5, aSize * 0.15 / z);
          gl_Position = projectionMatrix * p; gl_PointSize = clamp(aSize * px / z, 0.014 * px, 0.45 * px); }`,
      fragmentShader: `varying vec3 c; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard; float f = 1.0 - r; gl_FragColor = vec4(c * (f * f * f * 0.8 + smoothstep(0.3, 0.0, r) * 0.7), 1.0); }` }));
    this.lamps.frustumCulled = false; this.lamps.renderOrder = 6; this.lamps.visible = false; scene.add(this.lamps);
    this.turn(0);
  }

  // The host's time, in a shared game: jump if far off, else ease over to it.
  hear(t) { if (!Number.isFinite(t)) return; const d = ((t - this.t) % ROUND + ROUND * 1.5) % ROUND - ROUND / 2; this.set(this.t + (Math.abs(d) > 4 ? d : d * 0.1)); }
  set(t) { if (Number.isFinite(t)) this.t = ((t % ROUND) + ROUND) % ROUND; }

  // Where everything stands at this time.
  turn(dt) {
    this.set(this.t + dt);
    const u = this.u, dark = this.t > DAY, p = dark ? (this.t - DAY) / NIGHT : this.t / DAY, h = Math.sin(Math.PI * p), up = dark ? -h : h;
    this.day = ss(up, 0, 0.3); this.moon = ss(-up, 0, 0.35); this.dusk = this.day < 1 || up < 0.6 ? 1 - ss(Math.abs(up), 0.1, 0.55) : 0; this.night = 1 - ss(up, -0.25, 0.08);
    const az = NOON + (p - 0.5) * 2.2, el = (-3 + 40 * h) * RAD;
    aim(u.s.value, dark ? (-3 - 30 * h) * RAD : el, az); aim(u.m1.value, (-7 + 40 * h) * RAD, az + 0.5); aim(u.m2.value, (-7 + 27 * h) * RAD, az - 0.35);
    aim(this.sun.position, Math.max(14 * RAD, dark ? (-7 + 40 * h) * RAD : el), dark ? az + 0.5 : az).multiplyScalar(1000);
  }

  // Each frame. st: how deep in a sandstorm you are; plain: the seismic view, always lit as by day.
  update(dt, st, stormFog, plain) {
    this.turn(dt);
    const u = this.u, night = this.night, dusk = this.dusk * (1 - night), S = this.sun, H = this.hemi, dark = plain ? 0 : night, red = plain ? 0 : dusk;
    mix3(this.fog, HAZE, dusk, night).lerp(v3c.copy(stormFog).lerp(STORM, night * 0.85), st);
    if (plain) { S.color.copy(SUN[0]); S.intensity = 3.6; S.position.set(-550, 420, 720); }
    else if (this.t > DAY) { S.color.copy(MOON); S.intensity = 3.2 * this.moon; } else { S.color.copy(SUN[0]).lerp(SUN[1], dusk); S.intensity = 3.6 * this.day; }
    mix3(H.color, UP, red, dark); mix3(H.groundColor, DOWN, red, dark); H.intensity = 0.7 + 0.6 * red * (1 - dark) + 0.95 * dark;
    mix3(this.tint, TINT, red * 0.8, dark); this.tint.multiplyScalar(1 - 0.45 * dark);
    for (const c of this.clouds) if (c.material.uniforms.uTint) c.material.uniforms.uTint.value.copy(this.tint);
    M.wingBlur.color.copy(this.wing).multiply(this.tint);
    if (this.uNight) this.uNight.value = plain ? 0 : night * (1 - 0.7 * st);
    u.t.value = (u.t.value + dt) % 6283; u.dusk.value = dusk; u.night.value = night; u.clear.value = 1 - st;
    u.a.value.copy(this.fog).convertLinearToSRGB(); mix3(u.b.value, TOP, dusk, night);
  }

  // The lamps, where they are now (only when a frame is drawn).
  light(world, camera, st, far) {
    const L = this.lamps, on = this.night * (1 - 0.8 * st); L.visible = on > 0.02; if (!L.visible) return;
    let n = 0; const { pos, col, size } = this;
    const put = (x, y, z, s, c) => { if (n >= MAX) return; pos[n * 3] = x; pos[n * 3 + 1] = y; pos[n * 3 + 2] = z; col[n * 3] = c.r; col[n * 3 + 1] = c.g; col[n * 3 + 2] = c.b; size[n++] = s; };
    const on1 = (o, list) => { if (o && o.visible) for (const [x, y, z, s, c] of list) { v3.set(x, y, z).applyMatrix4(o.matrixWorld); put(v3.x, v3.y, v3.z, s, c); } };
    for (const c of world.convoys.list) {
      if (!c.lost) on1(c.hv.group, HV); on1(c.car.group, CAR);
      for (const o of c.thopters) if (o.obj.visible) put(o.pos.x, o.pos.y + 1, o.pos.z, 26, WHITE);
    }
    for (const f of world.convoys.flights) for (const o of f.thopters) if (o.obj.visible) put(o.pos.x, o.pos.y + 1, o.pos.z, 26, RED);
    for (const [x, y, z, s, c] of HOME) put(BASE.x + x, BASE.h + y, BASE.z + z, s, c);
    const g = L.geometry; g.setDrawRange(0, n);
    for (const k in g.attributes) { const a = g.attributes[k]; a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
    this.lu.px.value = window.innerHeight * Math.min(2, this.ratio ? this.ratio() : 1) / (2 * Math.tan(camera.fov * RAD / 2)); this.lu.k.value = on; this.lu.far.value = far * 1.6;
  }
}
const v3c = new THREE.Color();
