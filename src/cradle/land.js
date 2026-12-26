// Cradle of Dust: the lie of the land in the test patch, as plain functions of
// position (metres), and how dry each spot is.
import * as THREE from 'three';
import { makeNoise2D, fbm, ridged } from '../noise.js';
import { clamp } from '../util.js';

export const HALF = 160;                      // the patch is 320 m square…
export const ROAM = 82;                       // …and you can go this far from the pond
export const START = { x: 7, z: 50, r: 12 };  // the sand you hatched in
export const RUIN = { x: 21, z: -17 };
export const ss = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

const nHill = makeNoise2D(411), nEdge = makeNoise2D(412), nDune = makeNoise2D(413), nSoft = makeNoise2D(414);
export const noise = (x, z, s = 1) => nSoft(x * s, z * s);

// The pond: an uneven circle round (0, 0).
export const pondR = (a) => 14.5 + 1.8 * Math.sin(2 * a + 1) + 1.1 * Math.sin(3 * a + 0.4) + 0.5 * Math.sin(5 * a);
export const rimDist = (x, z) => Math.hypot(x, z) - pondR(Math.atan2(z, x));   // metres outside its rim (negative: in it)
export const WATER = -0.16;                   // the full pond's surface

// The trail: from the sand to the pond, round it, and on past the ruin.
const TRAIL = [[7, 50], [2, 40], [5, 30], [2, 21], [13, 14], [20, 3], [22, -9], [14, -22], [3, -34], [-8, -48], [-6, -90]];
export function trailDist(x, z) {
  let best = Infinity;
  for (let i = 1; i < TRAIL.length; i++) {
    const [ax, az] = TRAIL[i - 1], [bx, bz] = TRAIL[i], dx = bx - ax, dz = bz - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best + nEdge(x * 0.35, z * 0.35) * 0.5;
}

// The soil, before any sand has blown over it.
export function soil(x, z) {
  const rd = rimDist(x, z);
  if (rd < 0) { const t = Math.min(1, -rd / 12); return -3.3 * (0.5 * t + 0.5 * ss(0, 1, t)); }
  const hills = 3.2 * fbm(nHill, x * 0.016, z * 0.016, 3) + 0.35 * nHill(x * 0.09, z * 0.09) + 1.2;
  return hills * ss(2, 34, rd) + 0.32 * ss(0, 3, rd) - 0.14 * (1 - ss(0.6, 1.6, trailDist(x, z)));
}
// How much sand piles up there once it's bone dry.
export const dune = (x, z) => {
  const rd = rimDist(x, z);
  return 0.18 + 0.95 * Math.pow(ridged(nDune, x * 0.022, z * 0.034, 2), 1.6) * ss(-16, 12, rd) + 0.35 * (1 - ss(-6, 2, rd));
};

// The map: R how far the dryness has to spread to get here, G sand from the
// start, B shade under the plants, A the trail.
const N = 256;
const reach = new Float32Array(N * N), sand0 = new Float32Array(N * N), shade = new Float32Array(N * N), data = new Uint8Array(N * N * 4);
const FAR = 200;
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  const x = ((i + 0.5) / N * 2 - 1) * HALF, z = ((j + 0.5) / N * 2 - 1) * HALF, k = j * N + i;
  reach[k] = clamp(Math.max(0, rimDist(x, z) + 5) + 9 * nEdge(x * 0.03, z * 0.03) + 4 * nEdge(x * 0.11, z * 0.11) + 3, 0, FAR);
  sand0[k] = 1 - ss(START.r - 4, START.r + 2.5, Math.hypot(x - START.x, z - START.z) + 2.5 * nEdge(x * 0.12, z * 0.12));
  data[k * 4 + 3] = 255 * (1 - ss(0.7, 1.9, trailDist(x, z)));
}
export const map = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
map.magFilter = map.minFilter = THREE.LinearFilter;
// A plant's shade on the ground.
export function shadeAt(x, z, r, amt) {
  const c = N / (2 * HALF), ci = (x + HALF) * c - 0.5, cj = (z + HALF) * c - 0.5, rr = r * c;
  for (let j = Math.max(0, Math.ceil(cj - rr)); j <= Math.min(N - 1, cj + rr); j++) for (let i = Math.max(0, Math.ceil(ci - rr)); i <= Math.min(N - 1, ci + rr); i++) {
    const d = Math.hypot(i - ci, j - cj) / Math.max(rr, 0.01); if (d < 1) shade[j * N + i] += amt * (1 - d * d);
  }
}
export function bakeMap() {
  for (let k = 0; k < N * N; k++) { data[k * 4] = 255 * reach[k] / FAR; data[k * 4 + 1] = 255 * sand0[k]; data[k * 4 + 2] = 255 * Math.min(1, shade[k]); }
  map.needsUpdate = true;
}
function look(a, x, z) {
  const u = clamp((x / HALF + 1) / 2 * N - 0.5, 0, N - 1.001), v = clamp((z / HALF + 1) / 2 * N - 0.5, 0, N - 1.001), i = u | 0, j = v | 0, f = u - i, g = v - j, k = j * N + i;
  return (a[k] * (1 - f) + a[k + 1] * f) * (1 - g) + (a[k + N] * (1 - f) + a[k + N + 1] * f) * g;
}
export const sandAt = (x, z) => look(sand0, x, z);

// Shared by every shader: the clock, how far the dryness has spread, and where you are.
export const U = { uMap: { value: map }, uFront: { value: -30 }, uTime: { value: 0 }, uYou: { value: new THREE.Vector3() } };
export const dryAt = (x, z) => Math.max(look(sand0, x, z), ss(0, 18, U.uFront.value - look(reach, x, z)));
export const groundAt = (x, z) => soil(x, z) + dune(x, z) * dryAt(x, z);
export function normalAt(x, z, out, e = 0.35) {
  return out.set(groundAt(x - e, z) - groundAt(x + e, z), 2 * e, groundAt(x, z - e) - groundAt(x, z + e)).normalize();
}
export const GLSL = `
uniform sampler2D uMap; uniform float uFront; uniform float uTime; uniform vec3 uYou;
vec4 landAt(vec2 p) { return texture2D(uMap, p / ${(2 * HALF).toFixed(1)} + 0.5); }
float dryOf(vec4 m, float off) { return max(m.g, smoothstep(0.0, 18.0, uFront - m.r * ${FAR.toFixed(1)} + off)); }
float hash2(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), f.x), f.y); }
`;
