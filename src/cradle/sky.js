// Cradle of Dust: day and night. Ten minutes of day, five of night; where the
// sun and the two moons stand, how light it is, and what glows in the dark.
import * as THREE from 'three';
import { U, TAU, ss } from './land.js';
import { clamp } from '../util.js';

export const DAY = 600, NIGHT = 300, N = 96, CELL = 0.75;
const dir = (out, el, az) => out.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)), RAD = Math.PI / 180, NOON = 1.03;
// t: seconds since dawn. up: the sun's height, 1 at noon, 0 on the horizon, -1 at midnight.
export const sky = { t: 90, up: 0.4, day: 1, dusk: 0, moon: 0, night: 0, sun: new THREE.Vector3(), moonA: new THREE.Vector3(), moonB: new THREE.Vector3(), light: new THREE.Vector3() };
export function turnSky(dt) {
  const s = sky; s.t = (s.t + dt) % (DAY + NIGHT); const dark = s.t > DAY, p = dark ? (s.t - DAY) / NIGHT : s.t / DAY, h = Math.sin(Math.PI * p);
  s.up = dark ? -h : h; s.day = ss(0, 0.3, s.up); s.moon = ss(0, 0.35, -s.up); s.dusk = s.day * ss(0.6, 0.12, s.up); s.night = ss(0.14, -0.2, s.up);
  const az = NOON + (p - 0.5) * 2.3, el = (-5 + 60 * h) * RAD;
  dir(s.sun, dark ? -0.3 : el, az); dir(s.moonA, dark ? el * 0.9 : -0.3, az); dir(s.moonB, dark ? el * 0.62 : -0.3, az - 0.75);
  dir(s.light, Math.max(16 * RAD, dark ? el * 0.9 : el), az);   // (what casts the shadows never lies flatter than this; it has faded out by then)
  U.uNight.value = s.night; U.uLit.value = 0.1 + 0.9 * s.day; return s;
}

// Where something alive has just brushed past, the plants light up: a small map round you that fades again.
const data = new Uint8Array(N * N), left = new Float32Array(N * N), map = new THREE.DataTexture(data, N, N, THREE.RedFormat); let live = false;
map.wrapS = map.wrapT = THREE.RepeatWrapping; map.magFilter = map.minFilter = THREE.LinearFilter; map.unpackAlignment = 1; map.needsUpdate = true; U.uTouch.value = map;
export function touch(x, z, r = 1.1, k = 1) {
  if (sky.night < 0.02) return; live = true; const c = Math.ceil(r / CELL), a = Math.floor(x / CELL), b = Math.floor(z / CELL);
  for (let j = b - c; j <= b + c; j++) for (let i = a - c; i <= a + c; i++) { const d = Math.hypot((i + 0.5) * CELL - x, (j + 0.5) * CELL - z) / r; if (d < 1) { const n = ((j % N) + N) % N * N + ((i % N) + N) % N; left[n] = Math.max(left[n], k * Math.min(1, (1 - d) * 2)); } }
}
export function fade(dt) {
  if (!live) return; live = false; const k = Math.exp(-dt / 1.6);
  for (let n = 0; n < left.length; n++) if (left[n]) { left[n] = left[n] > 0.01 ? left[n] * k : 0; data[n] = clamp(left[n], 0, 1) * 255; live = true; }
  map.needsUpdate = true;
}

// The dome: haze, clouds, sun, stars and two moons.
export const DOME = `varying vec3 d; uniform vec3 a, b, s, m1, m2, glow; uniform float t, day, dusk, night;
    float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); } float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
    vec3 moon(vec3 c, vec3 v, vec3 m, float r, vec3 col) {   // a lit ball with seas on it, and a soft ring of light
      float q = dot(v, m); if (q < 0.9) return c; vec3 x = normalize(cross(vec3(0.0, 1.0, 0.0), m)), y = cross(m, x); vec2 p = vec2(dot(v, x), dot(v, y)) / r; float l = length(p), in1 = 1.0 - smoothstep(0.94, 1.0, l);
      vec3 nn = vec3(p, sqrt(max(0.0, 1.0 - l * l))); float lit = smoothstep(-0.1, 0.5, dot(nn, normalize(vec3(-0.6, 0.35, 0.7)))), sea = 0.55 + 0.75 * n(p * 2.3 + r * 90.0) - 0.25 * n(p * 6.0);
      return mix(c + col * 0.05 * pow(max(0.0, 1.0 - l * r / 0.4), 3.0) * night, col * (0.03 + 0.55 * lit * sea * sea), in1 * night); }
    void main() { vec3 v = normalize(d); float hi = smoothstep(0.02, 0.5, v.y); vec3 c = mix(a, b, hi); float q = max(dot(v, s), 0.0);
      float over = smoothstep(-0.01, 0.06, v.y);   // below the horizon there's only haze, like the ground's: it hides what has set, also where the land is too far off to be drawn
      c = mix(c, glow, over * dusk * (0.55 * pow(q, 3.0) + 0.3 * (1.0 - hi)));
      if (night > 0.01) {
        vec2 g = v.xz / (1.0 + max(v.y, 0.0)) * 150.0, i = floor(g); float r = h(i); vec2 o = fract(g) - 0.5 - (vec2(h(i + 3.1), h(i + 7.7)) - 0.5) * 0.7; float band = smoothstep(0.42, 0.0, abs(dot(v, normalize(vec3(0.55, 0.25, -0.8))))) * n(v.xz * 6.0 + v.y * 4.0);
        c += (mix(vec3(0.7, 0.82, 1.0), vec3(1.0, 0.8, 0.6), h(i + 5.0)) * smoothstep(0.05 + 0.14 * r * r * r, 0.0, length(o)) * smoothstep(0.9 - 0.16 * band, 1.0, r) * (1.1 + 0.6 * sin(t * (1.0 + r * 3.0) + r * 90.0)) * 1.6 + vec3(0.05, 0.06, 0.11) * band) * night * smoothstep(0.03, 0.3, v.y); }
      vec2 p = v.xz / max(v.y + 0.15, 0.1) * 1.6 + t * 0.008; float k = n(p) * 0.5 + n(p * 2.3) * 0.28 + n(p * 5.1) * 0.15;
      c = mix(c, mix(vec3(0.06, 0.08, 0.13), mix(vec3(1.0), glow * 1.15, dusk * 0.7), day), smoothstep(0.48, 0.75, k) * mix(0.35, 0.75, day) * smoothstep(0.05, 0.3, v.y));
      c += over * mix(vec3(1.0, 0.85, 0.6), vec3(1.0, 0.5, 0.2), dusk) * (pow(q, 900.0) * 12.0 + pow(q, 24.0) * 0.25) * smoothstep(-0.03, 0.05, s.y);
      if (night > 0.01 && over > 0.0) c = mix(c, moon(moon(c, v, m1, 0.052, vec3(0.85, 0.92, 1.0)), v, m2, 0.026, vec3(1.0, 0.78, 0.58)), over);
      gl_FragColor = vec4(c, 1.0); }`;
