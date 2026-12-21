// Wild sandworms.
//
// Each worm swims through the sand in one of three ways:
//   deep    — far below the surface, invisible (shows as a ghost in seismic view)
//   surface — just under the sand: a travelling heave of sand and a dust cloud (tremor)
//   breach  — the head bursts out, the body arcs through the air and plunges back in
// Big worms are drawn to working harvesters and try to swallow them.
//
// The body is a segmented tube that follows the path the head has travelled,
// so it bends exactly where the head went, like a train on a track.
import * as THREE from 'three';
import { surfaceInfo, toneAt, HALF, WIND, BASE } from './terrain.js';
import { seisDepth } from './seisdepth.js';
import { Builder } from './kit.js';
import { food, graze } from './ecology.js';
import { wormStorm } from './storm.js';

const RINGS = 160, RAD = 24, HIST = 240;
const UP = new THREE.Vector3(0, 1, 0), ZAXIS = new THREE.Vector3(0, 0, 1);
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3();
const cw = Math.cos(WIND), sw = Math.sin(WIND);
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const angleTo = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const ground = (x, z) => surfaceInfo(x, z).surface;

// A breach follows a smooth S-curve: pitch = P·sin(2π·d/T) over the climb
// (d = 0 … T/2), then the mirror image going down. Curvature changes gradually,
// so the arch has no sharp elbows. lift(P) = height gained per metre of T.
function lift(P) {
  let s = 0;
  for (let i = 0; i < 40; i++) s += Math.sin(P * Math.sin(Math.PI * (i + 0.5) / 40));
  return (s / 40) * 0.5;
}

// ---------------------------------------------------------------- materials
// The hide: weathered, rock-like plates. One texture tile covers one body
// plate along the worm and a quarter of the way round it. It holds the deep
// fold where each plate meets the next, wrinkles running round the body,
// a network of cracks and a fine grit. The same heights drive the colour
// (cracks dark) and a bump map (so the light catches every ridge).
function hideMaps() {
  const W = 256, H = 512;
  let seed = 4242;
  const r01 = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const wrap = (a, n) => ((a % n) + n) % n;
  const sm = (t) => t * t * (3 - 2 * t);
  // Tileable value noise on a gx × gy lattice.
  const vnoise = (gx, gy) => {
    const a = Float32Array.from({ length: gx * gy }, r01);
    return (u, v) => {
      const x = u * gx, y = v * gy, x0 = Math.floor(x), y0 = Math.floor(y), fx = sm(x - x0), fy = sm(y - y0);
      const at = (i, j) => a[wrap(j, gy) * gx + wrap(i, gx)];
      const t = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * fx, b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * fx;
      return t + (b - t) * fy;
    };
  };
  // Tileable cell noise: distance to the nearest and second-nearest point.
  const worley = (cx, cy) => {
    const px = Float32Array.from({ length: cx * cy }, r01), py = Float32Array.from({ length: cx * cy }, r01);
    return (u, v) => {
      const x = u * cx, y = v * cy, ix = Math.floor(x), iy = Math.floor(y);
      let f1 = 9, f2 = 9;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const ci = ix + di, cj = iy + dj, k = wrap(cj, cy) * cx + wrap(ci, cx);
        const d = Math.hypot(x - (ci + px[k]), y - (cj + py[k]));
        if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
      }
      return [f1, f2];
    };
  };
  const ragged = vnoise(4, 16), plates = worley(2, 4), cracks = worley(8, 14), fade = vnoise(5, 9);
  const wob = vnoise(6, 12), grit = vnoise(64, 128), pits = vnoise(32, 64), mott = vnoise(4, 8);
  const cMap = document.createElement('canvas'), cBump = document.createElement('canvas');
  cMap.width = cBump.width = W; cMap.height = cBump.height = H;
  const gm = cMap.getContext('2d'), gb = cBump.getContext('2d');
  const im = gm.createImageData(W, H), ib = gb.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = x / W, v = y / H;
    // The fold between plates (at the tile's edge), with a ragged line.
    const ph = wrap(u + 0.06 * (ragged(u, v) - 0.5), 1);
    const rise = 0.3 + 0.7 * sm(Math.min(1, ph / 0.16)) - 0.12 * sm(Math.max(0, (ph - 0.9) / 0.1));
    // Wrinkles running round the body.
    const wr = Math.pow(0.5 + 0.5 * Math.sin(2 * Math.PI * (ph * 9 + 1.1 * wob(u, v))), 4);
    const [p1] = plates(u, v);
    const [c1, c2] = cracks(u, v);
    const crack = (1 - sm(Math.min(1, (c2 - c1) / 0.07))) * sm(Math.min(1, Math.max(0, (fade(u, v) - 0.35) / 0.35)));
    const g = grit(u, v), pit = pits(u, v) < 0.22 ? (0.22 - pits(u, v)) * 2.2 : 0;
    let h = rise * (0.72 + 0.22 * (1 - p1)) - 0.36 * crack - 0.2 * wr + 0.2 * (g - 0.5) - pit * 0.3;
    h = h < 0 ? 0 : h > 1 ? 1 : h;
    const o = (y * W + x) * 4;
    const b = Math.round(h * 255);
    ib.data[o] = ib.data[o + 1] = ib.data[o + 2] = b; ib.data[o + 3] = 255;
    // Colour: ridges pale and dusty, folds and cracks dark, blotches of weathering.
    const m = mott(u, v), lum = 70 + 175 * Math.pow(h, 0.8) * (0.85 + 0.3 * m);
    im.data[o] = Math.min(255, lum * (1.02 + 0.04 * m)); im.data[o + 1] = Math.min(255, lum * 0.98); im.data[o + 2] = Math.min(255, lum * (0.92 - 0.03 * m)); im.data[o + 3] = 255;
  }
  gm.putImageData(im, 0, 0); gb.putImageData(ib, 0, 0);
  const map = new THREE.CanvasTexture(cMap), bump = new THREE.CanvasTexture(cBump);
  for (const t of [map, bump]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; }
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, bump };
}
const HIDE = hideMaps();
export const skinMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: HIDE.map, bumpMap: HIDE.bump, bumpScale: 2.2, roughness: 0.97, metalness: 0 });
// Your worm's hide, with the scars of its fights drawn in: plates cracked
// through (a dark jagged split with pale chipped edges) or torn away, leaving
// a patch of the soft, smoother skin beneath with a ragged dark rim. Each scar
// keeps its size in metres as you grow, so old ones fade into a big hide.
//   uScars[i]: (u: 0 head … 1 tail, angle round the body: 0 on top,
//               size in metres, type + seed/100: 0 crack, 1 soft skin)
export const MAX_SCARS = 12;
export function makeScarMaterial() {
  const m = skinMat.clone();
  const u = {
    uScars: { value: Array.from({ length: MAX_SCARS }, () => new THREE.Vector4(0, 0, 0, 0)) },
    uLen: { value: 1 }, uSeg: { value: 1 }, uRad: { value: 1 },
    uScarAge: { value: new Array(MAX_SCARS).fill(0) },   // 0 fresh … 1 old and dark
  };
  m.customProgramCacheKey = () => 'scarred-hide';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec4 uScars[${MAX_SCARS}];
        uniform float uScarAge[${MAX_SCARS}];
        uniform float uLen, uSeg, uRad;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float scarSoft = 0.0;
        {
          float along = vMapUv.x * uSeg;                    // metres back from the head
          float ang = vMapUv.y * 1.5707963;                 // round the body, 0 on top
          for (int i = 0; i < ${MAX_SCARS}; i++) {
            vec4 sc = uScars[i];
            if (sc.z <= 0.0) continue;
            float da = mod(ang - sc.y + 3.14159265, 6.2831853) - 3.14159265;
            vec2 p = vec2(along - sc.x * uLen, da * uRad) / sc.z;
            if (dot(p, p) > 1.6) continue;
            float kind = floor(sc.w), seed = fract(sc.w) * 100.0;
            vec3 col = diffuseColor.rgb, base = col;
            float age = uScarAge[i];
            if (kind > 1.5) {
              // Slashes: raking gouges (three side by side) or one long gash,
              // fresh red-brown with pale torn edges, darkening as they age.
              float a = 0.5 + seed * 0.02, ca = cos(a), sa = sin(a);
              vec2 q = vec2(ca * p.x - sa * p.y, sa * p.x + ca * p.y);
              float n = kind < 2.5 ? 3.0 : 1.0;
              float gash = 0.0, edge = 0.0;
              for (int k = 0; k < 3; k++) {
                if (float(k) >= n) break;
                float off = n > 1.5 ? (float(k) - 1.0) * 0.3 : 0.0;
                float x = q.x + off * 0.4 - 0.1 * sin(seed + float(k) * 2.1);
                float lenM = 1.0 - smoothstep(0.7, 1.05, abs(x));
                float wd = (n > 1.5 ? 0.07 : 0.13) * (1.0 - x * x * 0.8);
                float dy = abs(q.y - off - 0.06 * sin(x * 6.0 + seed + float(k)) - 0.02 * sin(x * 23.0 + seed));
                gash = max(gash, (1.0 - smoothstep(wd * 0.45, wd, dy)) * lenM);
                edge = max(edge, (1.0 - smoothstep(wd, wd * 2.2, dy)) * lenM);
              }
              vec3 fresh = vec3(0.42, 0.09, 0.06), old = vec3(0.12, 0.06, 0.045);
              col = mix(col, mix(col * 1.3 + vec3(0.06, 0.02, 0.01), col * 0.8, age), edge * 0.6);
              col = mix(col, mix(fresh, old, age), gash);
              scarSoft = max(scarSoft, gash * 0.7);
            } else if (kind < 0.5) {
              // A plate cracked through.
              float a = seed * 0.7, ca = cos(a), sa = sin(a);
              vec2 q = vec2(ca * p.x - sa * p.y, sa * p.x + ca * p.y);
              float jag = 0.16 * sin(q.x * 7.0 + seed) + 0.07 * sin(q.x * 19.0 + seed * 3.0) + 0.03 * sin(q.x * 41.0 + seed);
              float lenM = 1.0 - smoothstep(0.75, 1.0, abs(q.x));
              float wd = 0.055 * (1.0 - 0.6 * abs(q.x));
              float d = abs(q.y - jag);
              // a shorter branch splitting off
              vec2 b = q - vec2(0.15, jag);
              float jb = 0.12 * sin(b.y * 11.0 + seed * 2.0);
              float db = abs(b.x - 0.55 * b.y - jb) + max(0.0, -b.y) * 4.0 + max(0.0, b.y - 0.5) * 4.0;
              float crack = max((1.0 - smoothstep(wd * 0.5, wd, d)) * lenM, 1.0 - smoothstep(0.02, 0.04, db));
              float chip = (1.0 - smoothstep(wd, wd * 4.0, d)) * lenM;
              col = mix(col, mix(col * 1.25 + 0.02, col * 0.85, age), chip * 0.55);
              col = mix(col, vec3(0.03, 0.02, 0.015), crack);
            } else {
              // Plates torn away: soft skin underneath, ragged rim.
              float th = atan(p.y, p.x);
              float r = length(p * vec2(0.85, 1.15)) + 0.1 * sin(th * 5.0 + seed) + 0.05 * sin(th * 13.0 + seed * 2.0);
              float inside = 1.0 - smoothstep(0.72, 0.8, r);
              float rim = smoothstep(0.62, 0.78, r) * (1.0 - smoothstep(0.8, 0.98, r));
              vec3 soft = mix(vec3(0.78, 0.36, 0.27), vec3(0.4, 0.2, 0.15), age) * (0.88 + 0.12 * sin(p.x * 23.0 + seed) * sin(p.y * 17.0));   // pale, pinkish soft skin, darkening with age
              col = mix(col, soft, inside);
              col = mix(col, col * 0.3, rim);
              scarSoft = max(scarSoft, inside);
            }
            diffuseColor.rgb = col;
          }
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.42, scarSoft * 0.85);`);
  };
  return { material: m, uniforms: u };
}

// The crusted rim round the mouth: the same hide, without per-vertex colours.
const crustMat = new THREE.MeshStandardMaterial({ color: '#8a7764', map: HIDE.map, bumpMap: HIDE.bump, bumpScale: 2.2, roughness: 1 });
const throatMat = new THREE.MeshStandardMaterial({ color: '#2a140d', roughness: 0.8, side: THREE.DoubleSide });
const ghostMat = new THREE.MeshBasicMaterial({ color: '#d8f2ff', transparent: true, opacity: 0.2, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });

// A little bumpiness for the body's outline, so it reads as rough hide, not a
// smooth tube: a fixed value per point of the mesh (a, b: ring, step round).
export function hideRough(a, b, segPhase, top = 0) {
  const h = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  const n = h - Math.floor(h);
  // a dip at the fold between plates, small random knobs elsewhere; the
  // belly is worn smoother than the back
  const belly = top < 0 ? -top : 0;
  return 1 + 0.045 * (n - 0.5) * (1 - 0.65 * belly) - 0.035 * Math.pow(1 - Math.min(1, segPhase / 0.12), 2);
}

// A low ridge along the spine: how far it lifts the hide at angle `ang` round
// the body (0 = top). Each plate's ridge rises toward its rear edge, so the
// ridge reads as a row of worn knuckles. `fade` takes it away at head and tail.
export function hideRidge(ang, segPhase, fade) {
  const t = Math.max(0, Math.cos(ang));
  return fade * 0.075 * Math.pow(t, 16) * (0.55 + 0.45 * segPhase);
}
// How much the ridge tilts the surface's facing (for lighting), at the same point.
export function hideRidgeTilt(ang, segPhase, fade) {
  return -(hideRidge(ang + 0.04, segPhase, fade) - hideRidge(ang - 0.04, segPhase, fade)) / 0.08;
}
export const ridgeFade = (u) => THREE.MathUtils.smoothstep(u, 0.03, 0.1) * (1 - THREE.MathUtils.smoothstep(u, 0.7, 0.95));

export const skinA = new THREE.Color('#a28d78'), skinB = new THREE.Color('#857463'), skinGroove = new THREE.Color('#4a3d33'), skinHead = new THREE.Color('#77685a');
const cSandDark = new THREE.Color('#c46a35'), cSand = new THREE.Color('#e38a4c'), cSandLight = new THREE.Color('#f2a868'), cChurn = new THREE.Color('#a4572c');
const dustA = new THREE.Color('#b8814f'), dustB = new THREE.Color('#8f6040'), dustPale = new THREE.Color('#e2b585');

// ---------------------------------------------------------------- mouth
// The maw: its rim is a thick, crusted ring of hide, rounded into a soft
// triangle. Three lips (flaps of hide, hidden folded back under the collar)
// can fold in over the mouth and meet in a Y: a worm closing over a meal it
// came up under (gulp.js). Otherwise it never closes.
// Just inside, a ring of curved, milky crystal teeth. Then the whole mouth is filled with baleen: hundreds of long,
// thin, wispy bristles growing from the throat wall and curling in toward a
// dark centre, a sieve that strains plankton out of the sand. Built once at
// unit radius, facing +z; every worm gets a copy that shares the geometry.
const toothMat = new THREE.MeshStandardMaterial({ color: '#dfe3dc', roughness: 0.25, metalness: 0.05, emissive: '#2e3633', emissiveIntensity: 0.4 });
const bristleTipMat = new THREE.MeshStandardMaterial({ color: '#b89f7c', roughness: 0.75 });
const bristleMat = new THREE.MeshStandardMaterial({ color: '#8a7158', roughness: 0.8 });
const bristleDeepMat = new THREE.MeshStandardMaterial({ color: '#4e3b2d', roughness: 0.85 });
const flapMat = new THREE.MeshStandardMaterial({ color: '#86735f', map: HIDE.map, bumpMap: HIDE.bump, bumpScale: 2.2, roughness: 1, side: THREE.DoubleSide });
const tri = (a) => 1 + 0.07 * Math.cos(3 * a);   // the rim's soft triangle: corners at 0, 120 and 240 degrees
// One lip: from one corner of the rim to the next. Its shape folded back under
// the collar (hidden), with a morph target for folded shut over the mouth.
function flapGeo(i) {
  const NS = 26, NT = 12, a0 = (i / 3) * Math.PI * 2, span = Math.PI * 2 / 3;
  const pos = [], up = [], shut = [], uv = [], idx = [];
  for (let t = 0; t <= NT; t++) {
    for (let s = 0; s <= NS; s++) {
      // (each lip a little short of the corners: thin dark slits between them, in a Y)
      const u = s / NS, v = t / NT, a = a0 + (0.012 + u * 0.976) * span, c = Math.cos(a), sn = Math.sin(a), k = tri(a);
      // open: lying back along the inside of the collar
      const ro = (0.99 + 0.08 * v) * k;
      pos.push(c * ro, sn * ro, 0.03 - v * 0.5);
      // half way: standing up off the rim, leaning in a little (so they swing up and over, not through the mouth)
      const ru = 0.97 * k * (1 - v * 0.22);
      up.push(c * ru, sn * ru, 0.05 + v * 0.62);
      // shut: from the rim in to the middle, domed, the seams pinched in a little
      const edge = Math.sqrt(Math.sin(u * Math.PI));   // 0 at the seams, 1 mid-lip
      const rs = 0.97 * k * (1 - v * 0.96), z = (0.08 + 0.34 * Math.sin(v * Math.PI / 2)) * (0.62 + 0.38 * edge) + 0.09 * Math.sin(v * Math.PI) * edge;
      shut.push(c * rs, sn * rs, z);
      uv.push(u * 2.4, v * 1.6);
    }
  }
  for (let t = 0; t < NT; t++) for (let s = 0; s < NS; s++) {
    const a = t * (NS + 1) + s, b = a + 1, c2 = a + NS + 1, d = c2 + 1;
    idx.push(a, b, d, a, d, c2);
  }
  const g = new THREE.BufferGeometry();
  g.setIndex(idx);
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  const gs = new THREE.BufferGeometry();
  gs.setIndex(idx); gs.setAttribute('position', new THREE.Float32BufferAttribute(shut, 3)); gs.computeVertexNormals();
  const gu = new THREE.BufferGeometry();
  gu.setIndex(idx); gu.setAttribute('position', new THREE.Float32BufferAttribute(up, 3)); gu.computeVertexNormals();
  g.morphAttributes.position = [gu.attributes.position, gs.attributes.position];
  g.morphAttributes.normal = [gu.attributes.normal, gs.attributes.normal];
  return g;
}
let mouthTemplate = null;
export function makeMouth() {
  if (!mouthTemplate) mouthTemplate = buildMouth();
  const g = mouthTemplate.clone();          // shares geometry and materials
  g.userData.shared = true;
  return g;
}
function buildMouth() {
  const g = new THREE.Group();
  const b = new Builder();
  let seed = 777;
  const r01 = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  // The crusted rim: a fat, lumpy ring, and a ragged collar behind it where
  // the hide folds back. Kept as their own meshes so they carry the hide's
  // cracked texture (the merged parts below have no texture coordinates).
  // Irregular lumps round the ring: many waves at random phases, weaker the
  // finer they are, so no regular pattern shows.
  const waves = [3, 4, 6, 7, 9, 11, 14, 17, 21, 26, 31, 37].map((f) => [f, r01() * 6.283, 0.32 / Math.pow(f, 0.8)]);
  const lump = (a) => { let v = 0; for (const [f, ph, am] of waves) v += am * Math.sin(a * f + ph); return v; };
  const rim = new THREE.TorusGeometry(1.0, 0.13, 12, 160), rp = rim.attributes.position;
  for (let i = 0; i < rp.count; i++) {
    const x = rp.getX(i), y = rp.getY(i), z = rp.getZ(i), a = Math.atan2(y, x), rr = Math.hypot(x, y);
    const k = 1 + lump(a);                                         // how fat the rim is here
    const nr = (1 + (rr - 1) * k) * tri(a), nz = z * k * 0.8 + 0.02;
    rp.setXYZ(i, Math.cos(a) * nr, Math.sin(a) * nr, nz);
  }
  const ruv = rim.attributes.uv;
  for (let i = 0; i < ruv.count; i++) ruv.setXY(i, ruv.getY(i) * 1.5, ruv.getX(i) * 24);
  rim.computeVertexNormals();
  const collar = new THREE.CylinderGeometry(1.12, 1.0, 0.55, 96, 4, true), cp = collar.attributes.position;
  collar.rotateX(-Math.PI / 2);
  for (let i = 0; i < cp.count; i++) {
    const x = cp.getX(i), y = cp.getY(i), z = cp.getZ(i), a = Math.atan2(y, x), k = (1 + 0.25 * lump(a + 1.3) * (0.5 - z) * 0.3) * tri(a);
    cp.setXYZ(i, x * k, y * k, z - 0.25);
  }
  const cuv = collar.attributes.uv;
  for (let i = 0; i < cuv.count; i++) cuv.setXY(i, cuv.getY(i) * 1.2, cuv.getX(i) * 20);
  collar.computeVertexNormals();

  // Throat: a dark funnel narrowing back into the body, closed at the far end.
  const th = new THREE.CylinderGeometry(0.1, 0.97, 2.6, 36, 1, true);
  th.translate(0, 1.3, 0); th.rotateX(-Math.PI / 2);
  b.add(th, throatMat, 0, 0, 0, 0, 0, 0, 1, 1, 1, { smooth: true });
  b.add(new THREE.CircleGeometry(0.14, 16), throatMat, 0, 0, -2.55);

  const q = new THREE.Quaternion(), e = new THREE.Euler(), d = new THREE.Vector3();
  // Place a cone (which points +y) with its base at (x, y, z) pointing along d.
  const spike = (geo, mat, x, y, z, len) => {
    q.setFromUnitVectors(UP, d); e.setFromQuaternion(q);
    b.add(geo, mat, x + d.x * len / 2, y + d.y * len / 2, z + d.z * len / 2, e.x, e.y, e.z, 1, len, 1);
  };

  // Crystal teeth inside the rim: each juts forward, then hooks in toward the
  // middle like a curved blade. Faceted so they glint.
  const NT = 44, tBase = new THREE.ConeGeometry(0.034, 1, 4, 1, true), tTip = new THREE.ConeGeometry(0.022, 1, 4);
  for (let i = 0; i < NT; i++) {
    const a = (i / NT) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
    const sz = 0.8 + 0.3 * ((i * 7) % 5) / 4;
    const x = c * 0.86 * tri(a), y = sn * 0.86 * tri(a), z = 0.02;
    d.set(-c * 0.35, -sn * 0.35, 0.94).normalize();
    spike(tBase, toothMat, x, y, z, 0.13 * sz);
    const bx = x + d.x * 0.11 * sz, by = y + d.y * 0.11 * sz, bz = z + d.z * 0.11 * sz;
    d.set(-c * 0.95, -sn * 0.95, 0.25).normalize();
    spike(tTip, toothMat, bx, by, bz, 0.1 * sz);
  }

  // Baleen: rings of bristles from the throat wall, each in two pieces: a
  // darker root leaning in and back, then a pale, thin tip curling in toward
  // the centre. Lengths, angles and spacing vary, so the fringe looks wispy
  // and tangled rather than combed.
  const root = new THREE.ConeGeometry(1, 1, 3, 1, true), tip = new THREE.ConeGeometry(1, 1, 3);
  const RINGS_B = 8;
  for (let k = 0; k < RINGS_B; k++) {
    const t = k / (RINGS_B - 1);
    const n = Math.round(190 - 100 * t), wallR = 0.9 - 0.42 * t, z0 = -0.06 - 0.8 * t;
    const mat = t < 0.45 ? bristleMat : bristleDeepMat;
    for (let i = 0; i < n; i++) {
      const a = ((i + r01()) / n) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
      const x = c * wallR, y = sn * wallR;
      const reach = wallR * (0.6 + 0.3 * r01());              // how far in toward the centre it gets
      const L1 = reach * 0.55, L2 = reach * 0.6;
      const swirl = (r01() - 0.5) * 0.5, th0 = 0.008 + 0.006 * r01();
      // root: in and back (toward the throat), a little twisted
      d.set(-Math.cos(a + swirl) * 0.8, -Math.sin(a + swirl) * 0.8, -0.35 - 0.3 * r01()).normalize();
      const sx = x + d.x * L1, sy = y + d.y * L1, sz = z0 + d.z * L1;
      q.setFromUnitVectors(UP, d); e.setFromQuaternion(q);
      b.add(root, mat, x + d.x * L1 / 2, y + d.y * L1 / 2, z0 + d.z * L1 / 2, e.x, e.y, e.z, th0, L1, th0);
      // tip: curls in toward the middle, some forward, some back
      d.set(-Math.cos(a + swirl * 1.6) * 0.95, -Math.sin(a + swirl * 1.6) * 0.95, (r01() - 0.6) * 0.5).normalize();
      q.setFromUnitVectors(UP, d); e.setFromQuaternion(q);
      b.add(tip, t < 0.6 ? bristleTipMat : bristleMat, sx + d.x * L2 / 2, sy + d.y * L2 / 2, sz + d.z * L2 / 2, e.x, e.y, e.z, th0 * 0.8, L2, th0 * 0.8);
    }
  }
  b.build(g);
  g.add(new THREE.Mesh(rim, crustMat), new THREE.Mesh(collar, crustMat));
  for (let i = 0; i < 3; i++) {
    const f = new THREE.Mesh(flapGeo(i), flapMat);
    f.userData.flap = true; f.visible = false;   // folded away until a worm closes its mouth
    g.add(f);
  }
  return g;
}

// ---------------------------------------------------------------- sand heave
// A patch of sand, draped on the terrain, that bulges up over a worm swimming
// just under the surface. Uses the terrain's own material so it blends in.
const NA = 58, NW = 19;
class Heave {
  constructor(scene, material) {
    const n = NA * NW;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(n * 3); this.col = new Float32Array(n * 3);
    this.uv = new Float32Array(n * 2); this.depth = new Float32Array(n); this.rock = new Float32Array(n);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2));
    g.setAttribute('sandDepth', new THREE.BufferAttribute(this.depth, 1));
    g.setAttribute('rockness', new THREE.BufferAttribute(this.rock, 1));
    const idx = [];
    for (let a = 0; a < NA - 1; a++) for (let w = 0; w < NW - 1; w++) {
      const i = a * NW + w;
      idx.push(i, i + 1, i + NW, i + 1, i + NW + 1, i + NW);
    }
    g.setIndex(idx);
    this.geo = g;
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  update(worm, amount) {
    const D = worm.D, L = worm.L, H = D * 0.2 * amount;
    const s0 = -0.9 * D, s1 = Math.min(0.6 * L, 520);
    const fx = Math.sin(worm.yaw), fz = Math.cos(worm.yaw);
    const c = new THREE.Color();
    for (let a = 0; a < NA; a++) {
      const s = s0 + (a / (NA - 1)) * (s1 - s0);
      let px, pz, tx, tz;
      if (s < 0) { px = worm.head.x - fx * s; pz = worm.head.z - fz * s; tx = fx; tz = fz; }
      else {
        worm.samplePath(s, v1); worm.samplePath(Math.max(0, s - 4), v2);
        px = v1.x; pz = v1.z; tx = v2.x - v1.x; tz = v2.z - v1.z;
        const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
      }
      // With the head up out of the sand, the mound sits behind it, round the neck.
      const sr = worm.surfaceRide(), back = (sr.ride + 0.5 * (sr.sink - sr.ride)) * (worm.emerge || 0);
      const env = (s - back) < 0 ? Math.exp(-(((s - back) / (0.45 * D)) ** 2)) : Math.exp(-(s - back) / (0.22 * L)) + 0.5 * Math.exp(-(((s - back - 0.1 * D) / (0.35 * D)) ** 2));
      for (let w = 0; w < NW; w++) {
        const wv = ((w / (NW - 1)) * 2 - 1) * 1.5 * D;
        const x = px + tz * wv, z = pz - tx * wv;
        const info = surfaceInfo(x, z);
        const across = Math.exp(-((wv / (0.72 * D)) ** 2));
        const k = a * NW + w;
        // Smooth mound whose margins dip 3 m under the real terrain, so it has no visible edge.
        const endFade = THREE.MathUtils.smoothstep(a, 0, 4) * THREE.MathUtils.smoothstep(NA - 1 - a, 0, 10);
        // Over rock or thin sand the mound stays under the real ground, so rock is never covered.
        const sandFac = THREE.MathUtils.smoothstep(info.depth, 3, 30);
        const h = (H * env + 3) * across * endFade * sandFac - 3;
        this.pos[k * 3] = x; this.pos[k * 3 + 1] = info.surface + h; this.pos[k * 3 + 2] = z;
        const tone = toneAt(x, z);
        if (tone < 0.5) c.copy(cSandDark).lerp(cSand, tone * 2); else c.copy(cSand).lerp(cSandLight, (tone - 0.5) * 2);
        c.lerp(cChurn, clamp(env * across * amount * endFade, 0, 1) * 0.6);
        this.col[k * 3] = c.r; this.col[k * 3 + 1] = c.g; this.col[k * 3 + 2] = c.b;
        this.uv[k * 2] = (x * cw + z * sw) / 7; this.uv[k * 2 + 1] = (-x * sw + z * cw) / 7;
        this.depth[k] = seisDepth(x, z, info.depth); this.rock[k] = 0;
      }
    }
    this.geo.computeVertexNormals();
    // Match the terrain's slope shading.
    const nor = this.geo.attributes.normal.array;
    for (let k = 0; k < NA * NW; k++) {
      const f = clamp((1 - nor[k * 3 + 1]) * 0.5, 0, 1);
      this.col[k * 3] += (cSandDark.r - this.col[k * 3]) * f;
      this.col[k * 3 + 1] += (cSandDark.g - this.col[k * 3 + 1]) * f;
      this.col[k * 3 + 2] += (cSandDark.b - this.col[k * 3 + 2]) * f;
    }
    for (const n of ['position', 'color', 'uv', 'sandDepth']) this.geo.attributes[n].needsUpdate = true;
  }
}

// ---------------------------------------------------------------- side berms
// Sand banked up against the flanks of a worm swimming at the surface (yours
// and the wild ones your size): a low ridge each side that climbs part way up
// the body and slopes off into the dunes, so the worm looks like it's
// ploughing through the sand rather than lying on it. Uses the terrain's own
// material so it blends in; its outer edge dips just under the real ground,
// and over rock or thin sand it stays under, so rock is never covered.
let bermMaterial = null;
export function setBermMaterial(m) { bermMaterial = m; }
const BERM_OFF = [0.5, 0.8, 1.1, 1.45, 1.9, 2.5];      // across: distance from the body's centre line, in radii
const BERM_UP = [1, 0.97, 0.72, 0.36, 0.1, 0];          // how high the sand is there, as a share of the peak
const BW = BERM_OFF.length;

export class SideBerm {
  constructor(scene, rings) {
    this.scene = scene;
    this.rows = Math.ceil(rings / 2);
    const n = 2 * this.rows * BW;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(n * 3); this.col = new Float32Array(n * 3);
    this.uv = new Float32Array(n * 2); this.depth = new Float32Array(n); this.rock = new Float32Array(n);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2));
    g.setAttribute('sandDepth', new THREE.BufferAttribute(this.depth, 1));
    g.setAttribute('rockness', new THREE.BufferAttribute(this.rock, 1));
    const idx = [];
    for (let side = 0; side < 2; side++) {
      const o = side * this.rows * BW;
      for (let a = 0; a < this.rows - 1; a++) for (let w = 0; w < BW - 1; w++) {
        const i = o + a * BW + w;
        // wind both sides so the faces point up
        if (side === 1) idx.push(i, i + BW, i + 1, i + 1, i + BW, i + BW + 1);
        else idx.push(i, i + 1, i + BW, i + 1, i + BW + 1, i + BW);
      }
    }
    g.setIndex(idx);
    this.geo = g;
    this.mesh = new THREE.Mesh(g, bermMaterial);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.amount = 0;
    if (bermMaterial) scene.add(this.mesh);
  }

  dispose() { this.scene.remove(this.mesh); this.geo.dispose(); }

  // worm: { spine, rad, R }; on: at the surface (not deep, not flying).
  update(worm, on, dt) {
    this.amount += clamp((on ? 1 : 0) - this.amount, -2.5 * dt, 1.2 * dt);
    const show = this.amount > 0.01 && !!bermMaterial;
    this.mesh.visible = show;
    if (!show) return;
    const sp = worm.spine, rad = worm.rad, N = sp.length, c = new THREE.Color();
    for (let a = 0; a < this.rows; a++) {
      const i = Math.min(N - 1, a * 2), p = sp[i];
      const q = sp[Math.min(N - 1, i + 1)], o = sp[Math.max(0, i - 1)];
      let tx = o.x - q.x, tz = o.z - q.z; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
      const u = i / (N - 1), r = Math.max(rad[i], worm.R * 0.25);
      const gc = surfaceInfo(p.x, p.z).surface;
      // Along the body: builds up behind the mouth, thins toward the tail, and
      // goes where that part of the body is up in the air or down under the sand.
      const along = THREE.MathUtils.smoothstep(u, 0.02, 0.09) * (1 - THREE.MathUtils.smoothstep(u, 0.8, 1));
      const ride = p.y - gc;   // where the body's centre is, relative to the sand
      const touch = (1 - THREE.MathUtils.smoothstep(ride, r * 0.1, r * 1.1)) * THREE.MathUtils.smoothstep(ride, -r * 1.6, -r * 0.8);
      const peak = r * 0.5 * this.amount * along * touch;
      for (let side = 0; side < 2; side++) {
        const sx = side ? -tz : tz, sz = side ? tx : -tx;
        for (let w = 0; w < BW; w++) {
          const off = BERM_OFF[w] * r, x = p.x + sx * off, z = p.z + sz * off;
          const info = surfaceInfo(x, z);
          const sandFac = THREE.MathUtils.smoothstep(info.depth, 2, 12);
          const e = Math.max(0.15, r * 0.12);
          const base = w < 2 ? Math.max(info.surface, gc) : info.surface;   // the inner edge sits on the sand under the body
          const h = (peak * BERM_UP[w] + e) * sandFac - e;
          const k = (side * this.rows + a) * BW + w;
          this.pos[k * 3] = x; this.pos[k * 3 + 1] = base + h; this.pos[k * 3 + 2] = z;
          const tone = toneAt(x, z);
          if (tone < 0.5) c.copy(cSandDark).lerp(cSand, tone * 2); else c.copy(cSand).lerp(cSandLight, (tone - 0.5) * 2);
          c.lerp(cChurn, clamp(BERM_UP[w] * this.amount * along, 0, 1) * 0.35);
          this.col[k * 3] = c.r; this.col[k * 3 + 1] = c.g; this.col[k * 3 + 2] = c.b;
          this.uv[k * 2] = (x * cw + z * sw) / 7; this.uv[k * 2 + 1] = (-x * sw + z * cw) / 7;
          this.depth[k] = seisDepth(x, z, info.depth); this.rock[k] = 0;
        }
      }
    }
    this.geo.computeVertexNormals();
    const nor = this.geo.attributes.normal.array, n = 2 * this.rows * BW;
    for (let k = 0; k < n; k++) {
      const f = clamp((1 - nor[k * 3 + 1]) * 0.5, 0, 1);
      this.col[k * 3] += (cSandDark.r - this.col[k * 3]) * f;
      this.col[k * 3 + 1] += (cSandDark.g - this.col[k * 3 + 1]) * f;
      this.col[k * 3 + 2] += (cSandDark.b - this.col[k * 3 + 2]) * f;
    }
    for (const nm of ['position', 'color', 'uv', 'sandDepth']) this.geo.attributes[nm].needsUpdate = true;
  }
}

// ---------------------------------------------------------------- worm
let wormId = 0;
export class Worm {
  constructor(mgr, D) {
    this.mgr = mgr; this.world = mgr.world;
    this.id = wormId++;
    this.sex = Math.random() < 0.5 ? 'M' : 'F';
    this.D = D; this.R = D / 2; this.L = D * 13;
    this.ds = this.L / (HIST - 10);
    this.maxHp = this.hp = D * 12;
    this.radius = this.R * 1.25;

    this.head = new THREE.Vector3();
    this.pos = new THREE.Vector3();      // aim point for gunners: head, kept at the surface
    this.vel = new THREE.Vector3();
    this.hist = Array.from({ length: HIST }, () => new THREE.Vector3());
    this.yaw = 0; this.pitch = 0; this.speed = 20; this.wander = 0;
    this.state = 'deep'; this.timer = rnd(5, 25);
    this.phase = null; this.heave = 0; this.sinceBreach = 999;
    this.hunt = null; this.goal = null; this.huntTime = 0; this.retreat = 0; this.cooldown = rnd(10, 40);
    this.above = new Uint8Array(RINGS); this.ringGround = new Float32Array(RINGS);
    this.emitAcc = 0;

    // Body tube.
    const n = RINGS * (RAD + 1);
    const g = new THREE.BufferGeometry();
    this.bpos = new Float32Array(n * 3); this.bnor = new Float32Array(n * 3);
    const col = new Float32Array(n * 3), uv = new Float32Array(n * 2);
    this.rad = new Float32Array(RINGS);
    const segLen = D * 0.42, c = new THREE.Color();
    const segTint = Array.from({ length: 64 }, () => Math.random());
    this.rough = new Float32Array(n); this.tilt = new Float32Array(n);
    for (let i = 0; i < RINGS; i++) {
      const u = i / (RINGS - 1), s = u * this.L, fade = ridgeFade(u);
      const seg = Math.floor(s / segLen), ph = (s / segLen) % 1;
      // Each plate widens toward its rear edge and overlaps the next, like armour.
      const groove = Math.pow(1 - ph, 6);
      const taper = i === RINGS - 1 ? 0 : 1 - 0.82 * THREE.MathUtils.smoothstep(u, 0.5, 1);
      this.rad[i] = this.R * taper * (0.95 + 0.08 * ph * ph) * (u < 0.015 ? 1.06 : 1);
      for (let j = 0; j <= RAD; j++) {
        const k = i * (RAD + 1) + j;
        const top = Math.cos((j / RAD) * Math.PI * 2);           // +1 along the back
        c.copy(skinA).lerp(skinB, segTint[seg % 64] * 0.8 + 0.2 * Math.random());
        c.lerp(skinGroove, groove * 0.75);
        if (top > 0.3) c.lerp(dustPale, (top - 0.3) * 0.35 * (0.5 + 0.5 * Math.random()));   // sand dusting on the back
        c.lerp(dustPale, Math.pow(Math.max(0, top), 16) * fade * 0.3);     // the ridge's crest, scoured pale
        if (top < -0.2) c.multiplyScalar(0.84 + 0.16 * (top + 1) / 0.8);   // the belly, in shadow
        else c.multiplyScalar(0.94 + 0.1 * Math.sin(i * 0.23 + j * 1.3) * Math.sin(i * 0.07 - j * 0.7));   // weathering blotches on back and flanks
        if (u < 0.05) c.lerp(skinHead, 1 - u / 0.05);
        col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
        uv[k * 2] = s / segLen; uv[k * 2 + 1] = (j / RAD) * 4;
        const ang = (j / RAD) * Math.PI * 2;
        this.rough[k] = (u < 0.01 ? 1 : hideRough(i, j % RAD, ph, top)) + hideRidge(ang, ph, fade);
        this.tilt[k] = hideRidgeTilt(ang, ph, fade);
      }
    }
    const idx = [];
    for (let i = 0; i < RINGS - 1; i++) for (let j = 0; j < RAD; j++) {
      const a = i * (RAD + 1) + j, b2 = a + RAD + 1;
      idx.push(a, b2, a + 1, a + 1, b2, b2 + 1);
    }
    g.setIndex(idx);
    g.setAttribute('position', new THREE.BufferAttribute(this.bpos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(this.bnor, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    this.geo = g;
    this.body = new THREE.Mesh(g, skinMat);
    this.ghost = new THREE.Mesh(g, ghostMat);
    this.ghost.renderOrder = 20;
    this.mouth = makeMouth();
    this.mouth.scale.setScalar(this.R * 1.02);
    for (const m of [this.body, this.ghost]) { m.frustumCulled = false; m.visible = false; }
    this.mouth.visible = false;
    this.world.scene.add(this.body, this.ghost, this.mouth);
    this.heaveMesh = new Heave(this.world.scene, mgr.terrainMaterial);
    this.berm = new SideBerm(this.world.scene, RINGS);   // sand banked against the front of its back at the surface
    this.spine = Array.from({ length: RINGS }, () => new THREE.Vector3());
  }

  // ---- threat interface (gunships shoot at worms that are near the surface)
  get alive() { return !this.dormant && (this.state === 'surface' || this.state === 'breach') && this.retreat <= 0; }

  // While you're a grown worm, each giant lives as a rival worm like you
  // (rivals.js), and this body sleeps, hidden. It wakes, out of sight, only to
  // go for a working harvester, then hands back.
  // Gone for good (multiplayer: a friend's giants, once they leave).
  remove() {
    this.sleep();
    for (const m of [this.body, this.ghost, this.mouth, this.heaveMesh.mesh, this.berm.mesh]) if (m.parent) m.parent.remove(m);
  }
  sleep() {
    this.dormant = true; this.hunt = null; this.goal = null;
    for (const m of [this.body, this.ghost, this.mouth, this.heaveMesh.mesh, this.berm.mesh]) m.visible = false;
  }
  wake(x, z, yaw) {
    const hunt = this.hunt, aim = this.aimOff;
    this.dormant = false;
    this.place(x, z, yaw);
    this.hunt = hunt; this.aimOff = aim; this.huntTime = 0;
  }
  damage(n) {
    this.hp -= n;
    if (this.hp <= 0 && this.retreat <= 0) {
      // Driven off: dive deep and leave.
      this.hp = this.maxHp; this.retreat = 45; this.retreatFrom = this.hunt ? this.hunt.hvPos.clone() : this.head.clone();
      this.hunt = null; this.goal = null;
      if (this.state !== 'breach') this.setState('deep', 45);
    }
  }
  focus() { return v2.set(this.head.x, Math.max(this.head.y, ground(this.head.x, this.head.z)), this.head.z); }

  setState(s, time) { this.state = s; this.timer = time; }

  // Put the worm somewhere new, deep down, heading `yaw`.
  place(x, z, yaw) {
    const info = surfaceInfo(x, z);
    this.yaw = yaw; this.pitch = 0; this.wander = yaw;
    this.head.set(x, this.deepY(info), z);
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    for (let k = 0; k < HIST; k++) {
      const d = (k + 1) * this.ds;
      this.hist[k].set(x - fx * d, this.head.y, z - fz * d);
    }
    this.setState('deep', rnd(4, 20));
    this.phase = null; this.sinceBreach = 999; this.heave = 0;
    this.hunt = null; this.goal = null;
  }

  deepY(info) { return Math.max(info.bed + this.R + 6, info.surface - this.D * 1.3 - 18); }

  // Point on the body `s` metres behind the head.
  samplePath(s, out) {
    const d0 = this.d0;
    if (s <= d0) return out.lerpVectors(this.head, this.hist[0], d0 > 1e-6 ? s / d0 : 0);
    const k = (s - d0) / this.ds, j = Math.floor(k);
    if (j + 1 >= HIST) return out.copy(this.hist[HIST - 1]);
    return out.lerpVectors(this.hist[j], this.hist[j + 1], k - j);
  }

  // Enough sand here for this worm to swim at the given state?
  sandOk(x, z, need) {
    if (Math.abs(x) > HALF - 900 || Math.abs(z) > HALF - 900) return false;
    if (Math.hypot(x - BASE.x, z - BASE.z) < BASE.r + 700) return false;
    const info = surfaceInfo(x, z);
    return !info.rock && info.depth >= need;
  }

  // How far the worm can go straight along `yaw` before its body (centre and
  // both flanks) would hit rock or too-shallow sand. Returns `dist` if clear.
  clearAlong(yaw, dist, need, from = 0) {
    const fx = Math.sin(yaw), fz = Math.cos(yaw), w = this.R * 0.85, step = Math.max(10, this.R * 0.6);
    for (let d = Math.max(from, this.R * 0.6); d <= dist; d += step) {
      const x = this.head.x + fx * d, z = this.head.z + fz * d;
      if (!this.sandOk(x, z, need) || !this.sandOk(x + fz * w, z - fx * w, need * 0.6) || !this.sandOk(x - fz * w, z + fx * w, need * 0.6)) return d;
    }
    return dist;
  }

  // Pick the shape of a breach: attacks lunge high and near-vertical; ordinary
  // breaches are usually a low roll with just the back showing.
  breachShape(attack) {
    const L = this.L, R = this.R;
    if (attack) return { apex: clamp(0.22 * L, 70, 230), P1: 1.38, P2: rnd(1.0, 1.2) };
    const r = Math.random();
    if (r < 0.55) return { apex: clamp(rnd(0.015, 0.05) * L, R * 0.4, 45), P1: rnd(0.3, 0.5), P2: rnd(0.3, 0.5) };
    if (r < 0.88) return { apex: clamp(rnd(0.06, 0.13) * L, R, 110), P1: rnd(0.55, 0.85), P2: rnd(0.55, 0.9) };
    return { apex: clamp(rnd(0.15, 0.22) * L, R * 1.5, 190), P1: rnd(0.9, 1.15), P2: rnd(0.9, 1.15) };
  }

  // Climb length T1 for a shape, and how far ahead the head breaks the surface.
  planClimb(shape) {
    // Height is measured from the ground under the top of the arch, not where it starts.
    const g0 = ground(this.head.x, this.head.z);
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    let T1 = Math.max(20, g0 + shape.apex - this.head.y) / lift(shape.P1);
    for (let k = 0; k < 2; k++) {
      const ahead = T1 * 0.5 * (0.5 + 0.5 * Math.cos(shape.P1 * 0.7));
      const gA = ground(this.head.x + fx * ahead, this.head.z + fz * ahead);
      T1 = Math.max(20, Math.max(gA + shape.apex, g0 + this.R * 0.3) - this.head.y) / lift(shape.P1);
    }
    let x = 0, y = 0;
    const depth = g0 - this.head.y, n = 120;
    for (let i = 0; i < n && y < depth; i++) {
      const a = shape.P1 * Math.sin(Math.PI * (i + 0.5) / n);
      x += Math.cos(a) * T1 / 2 / n; y += Math.sin(a) * T1 / 2 / n;
    }
    return { T1, lead: x };
  }

  startBreach(target = null, shape = null) {
    const info = surfaceInfo(this.head.x, this.head.z);
    const ahead = this.L * 0.25;
    if (info.depth < this.D + 15 || !this.sandOk(this.head.x + Math.sin(this.yaw) * ahead, this.head.z + Math.cos(this.yaw) * ahead, this.D + 10)) {
      this.setState('deep', rnd(8, 20));
      return false;
    }
    // The whole arch, out and back in, has to fit over open sand.
    const span = (sh) => { const T1 = this.planClimb(sh).T1; return T1 * 1.05 + this.R * 2; };
    let sh = shape || this.breachShape(!!target);
    if (this.clearAlong(this.yaw, span(sh), this.D + 10) < span(sh)) {
      sh = { apex: this.R * 0.5, P1: 0.35, P2: 0.35 };
      if (target || this.clearAlong(this.yaw, span(sh), this.D + 10) < span(sh)) { this.setState('deep', rnd(8, 20)); return false; }
    }
    this.shape = sh;
    this.T1 = this.planClimb(this.shape).T1;
    this.state = 'breach'; this.phase = 'up'; this.bd = 0;
    this.engulf = target;
    this.breachSpeed = target ? 34 + this.D * 0.3 : 26 + this.D * 0.2;
    return true;
  }

  pickNext() {
    const r = Math.random();
    if (this.state === 'deep') {
      if (r < 0.5) this.setState('surface', rnd(15, 40));
      else if (r < 0.72) { this.setState('surface', rnd(3, 6)); this.breachNext = true; }
      else this.setState('deep', rnd(15, 35));
    } else if (this.state === 'surface') {
      if (this.breachNext || r < 0.4) { this.breachNext = false; if (!this.startBreach()) this.setState('deep', rnd(10, 25)); }
      else this.setState('deep', rnd(20, 45));
    }
  }

  update(dt, view, seismic) {
    const R = this.R, D = this.D;
    this.timer -= dt; this.retreat -= dt; this.cooldown -= dt; this.sinceBreach += dt;
    const hInfo = surfaceInfo(this.head.x, this.head.z);
    const g = hInfo.surface;

    // ---- decide where to go
    let wantYaw = this.yaw, wantSpeed = 22 + D * 0.08;
    const target = this.hunt ? this.hunt.hvPos : this.goal;
    if (this.hunt) {
      const c = this.hunt;
      this.huntTime += dt;
      const valid = !c.removed && !c.lost && !c.attached && (c.harvesterMode === 'harvest' || c.harvesterMode === 'ground');
      const dist = Math.hypot(c.hvPos.x - this.head.x, c.hvPos.z - this.head.z);
      if (!valid || this.huntTime > 80) {
        if (valid === false && dist < 450 && this.state !== 'breach') this.startBreach();   // lunges at the empty spot
        this.hunt = null; this.cooldown = rnd(40, 90);
      }
    }
    if ((this.hunt || this.goal) && this.state !== 'breach') {
      const off = this.hunt ? this.aimOff : null;
      const tx = this.hunt ? this.hunt.hvPos.x + off.x : this.goal.x, tz = this.hunt ? this.hunt.hvPos.z + off.z : this.goal.z;
      const dist = Math.hypot(tx - this.head.x, tz - this.head.z);
      wantYaw = Math.atan2(tx - this.head.x, tz - this.head.z);
      wantSpeed = 26 + D * 0.22;
      if (this.state === 'deep') this.setState('surface', 999);
      if (dist < 900) {
        // Time the lunge so the mouth breaks the surface right at the target.
        this.attackShape = this.attackShape || this.breachShape(!!this.hunt || Math.random() < 0.5);
        const { lead } = this.planClimb(this.attackShape);
        if (dist <= lead + this.speed * 0.1 && Math.abs(angleTo(this.yaw, wantYaw)) < 0.35) {
          if (this.startBreach(this.hunt, this.attackShape)) this.goal = null;
          else if (this.goal) this.goal = null;
          this.attackShape = null;
        } else if (dist < lead * 0.6) {
          // Overshot or too close to line up: swing round for another pass.
          this.attackShape = null;
        }
      }
    } else if (this.retreat > 0 && this.retreatFrom) {
      wantYaw = Math.atan2(this.head.x - this.retreatFrom.x, this.head.z - this.retreatFrom.z);
      wantSpeed = 30;
    } else if (this.state !== 'breach') {
      if (this.timer <= 0) this.pickNext();
      this.wander += (Math.random() - 0.5) * dt * 0.6;
      // Grazers: every so often turn toward the richest plankton within a couple of km.
      this.forageT = (this.forageT || rnd(0, 12)) - dt;
      if (this.forageT <= 0) {
        this.forageT = rnd(6, 12);
        const here = food(this.head.x, this.head.z);
        let best = null, bf = here > 0.45 ? here + 0.15 : here;
        for (let k = 0; k < 10; k++) {
          const a = this.yaw + (k / 10) * Math.PI * 2, d = rnd(500, 1800);
          const x = this.head.x + Math.sin(a) * d, z = this.head.z + Math.cos(a) * d;
          if (!this.sandOk(x, z, D + 10)) continue;
          const f = food(x, z);
          if (f > bf) { bf = f; best = a; }
        }
        if (best !== null) this.wander = best;
      }
      wantYaw = this.wander;
      // Territory: worms keep near the spice field they guard.
      if (this.home && Math.hypot(this.home.x - this.head.x, this.home.z - this.head.z) > 2600) {
        wantYaw = Math.atan2(this.home.x - this.head.x, this.home.z - this.head.z);
        this.wander = wantYaw;
      }
      if (this.state === 'surface') wantSpeed = 16 + D * 0.12;
      // In rich plankton they slow and meander, feeding.
      this.richT = (this.richT || 0) - dt;
      if (this.richT <= 0) { this.richT = 1; this.rich = food(this.head.x, this.head.z) > 0.45; }
      if (this.rich) { this.wander += (Math.random() - 0.5) * dt * 2; wantSpeed *= 0.65; }
    }

    // ---- steer around shallow sand, rock and the stronghold
    if (this.state !== 'breach') {
      const need = this.state === 'deep' ? D + 20 : D + 8;
      let maxTurn = clamp(14 / D, 0.1, 0.7) * (this.hunt || this.goal ? 1.6 : 1);
      const turnR = Math.max(this.speed, 10) / maxTurn;
      const look = Math.max(2.5 * R + 90, turnR * 2.2);
      this.avoidT -= dt;
      if (!(this.avoidT > 0)) {
        this.avoidT = 0.25;
        this.avoidYaw = null;
        if (this.clearAlong(wantYaw, look, need) < look) {
          let best = null, bestD = -1;
          for (const off of [0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.4, -1.4, 1.9, -1.9, 2.5, -2.5, Math.PI]) {
            const d = this.clearAlong(wantYaw + off, look, need);
            if (d >= look) { best = wantYaw + off; bestD = d; break; }
            if (d > bestD) { bestD = d; best = wantYaw + off; }
          }
          this.avoidYaw = best;
        }
        this.ahead = this.clearAlong(this.yaw, turnR * 1.3, need);
      }
      // Somehow ended up in rock or thin sand: head for the nearest open sand.
      const stuck = !this.sandOk(this.head.x, this.head.z, need * 0.5);
      if (stuck && !(this.escapeT > 0)) {
        this.escapeT = 0.5;
        let best = this.yaw, bestD = 1e9;
        for (let k = 0; k < 16; k++) {
          const a = (k / 16) * Math.PI * 2, fx = Math.sin(a), fz = Math.cos(a);
          for (let r = 10; r < Math.min(bestD, 600); r += 10) {
            if (this.sandOk(this.head.x + fx * r, this.head.z + fz * r, need)) { bestD = r; best = a; break; }
          }
        }
        this.avoidYaw = best;
      }
      this.escapeT -= dt;
      if (this.avoidYaw != null) { wantYaw = this.avoidYaw; this.wander = wantYaw; }
      // Something close ahead: slow right down and turn hard instead of ploughing into it.
      if (this.ahead < turnR * 1.3) {
        const k = clamp(this.ahead / (turnR * 1.3), 0, 1);
        wantSpeed = Math.min(wantSpeed, 6 + (wantSpeed - 6) * k);
        maxTurn *= 1 + 2.5 * (1 - k);
      }
      if (stuck) { maxTurn *= 3; wantSpeed = Math.min(wantSpeed, 14); }
      this.yaw += clamp(angleTo(this.yaw, wantYaw), -maxTurn * dt, maxTurn * dt);
      // Hard stop at the edge of rock: never push the head into it, turn on the spot instead.
      if (!stuck) {
        const nx = this.head.x + Math.sin(this.yaw) * (R * 0.5 + this.speed * dt + 4), nz = this.head.z + Math.cos(this.yaw) * (R * 0.5 + this.speed * dt + 4);
        if (!this.sandOk(nx, nz, need * 0.5)) { this.speed = Math.min(this.speed, 1.5); this.yaw += clamp(angleTo(this.yaw, wantYaw), -maxTurn * 2 * dt, maxTurn * 2 * dt); }
      }
    }

    // ---- vertical motion
    if (this.state === 'breach') {
      wantSpeed = this.breachSpeed;
      this.bd += this.speed * dt;
      const sh = this.shape;
      if (this.phase === 'up') {
        this.pitch = sh.P1 * Math.sin(Math.PI * Math.min(1, this.bd / (this.T1 / 2)));
        if (this.engulf && !this.engulf.lost && this.head.y > g - R * 0.6) {
          const c = this.engulf;
          if (!c.attached && Math.hypot(c.hvPos.x - this.head.x, c.hvPos.z - this.head.z) < R + 40) c.lose(this);
        }
        if (this.bd >= this.T1 / 2) {
          // At the top: plan the dive so the head ends up well under the sand.
          let T2 = 200;
          for (let k = 0; k < 3; k++) {
            const ahead = T2 * 0.45;
            const gl = ground(this.head.x + Math.sin(this.yaw) * ahead, this.head.z + Math.cos(this.yaw) * ahead);
            T2 = Math.max(60, this.head.y - (gl - R - 30)) / lift(sh.P2);
          }
          this.T2 = T2; this.phase = 'down'; this.bd = 0;
        }
      } else if (this.phase === 'down') {
        this.pitch = -sh.P2 * Math.sin(Math.PI * Math.min(1, this.bd / (this.T2 / 2)));
        if (this.bd >= this.T2 / 2) this.phase = 'sink';
      } else {
        // Ease back to level once safely under; keep diving if the dunes fooled the plan.
        this.pitch += clamp((this.head.y > g - R - 15 ? -0.35 : 0) - this.pitch, -0.5 * dt, 0.5 * dt);
        if (this.head.y < g - (R + 15)) {
          this.state = 'deep'; this.timer = rnd(15, 40); this.phase = null; this.engulf = null; this.sinceBreach = 0;
          this.cooldown = Math.max(this.cooldown, 30);
        }
      }
    } else {
      let targetY;
      if (this.state === 'deep') targetY = this.deepY(hInfo);
      else {
        // Just under the sand: look ahead so the body dips before dune troughs instead of poking out.
        const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
        let gMin = g;
        for (const k of [0.7, 1.5, 2.5]) gMin = Math.min(gMin, ground(this.head.x + fx * R * k, this.head.z + fz * R * k));
        targetY = Math.min(g - R - 4, gMin - R - 1);
      }
      const vy = clamp((targetY - this.head.y) * 1.1, -0.6 * this.speed, 0.6 * this.speed);
      const want = Math.asin(clamp(vy / Math.max(this.speed, 1), -0.7, 0.7));
      this.pitch += clamp(want - this.pitch, -1.2 * dt, 1.2 * dt);
    }
    this.speed += clamp(wantSpeed - this.speed, -12 * dt, 6 * dt);

    // ---- move and record the path
    const cp = Math.cos(this.pitch);
    this.vel.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp).multiplyScalar(this.speed);
    const wasAbove = this.head.y > g;
    this.head.addScaledVector(this.vel, dt);
    while (this.head.distanceTo(this.hist[0]) >= this.ds) {
      const p = this.hist.pop();
      p.subVectors(this.head, this.hist[0]).setLength(this.ds).add(this.hist[0]);
      this.hist.unshift(p);
    }
    this.d0 = this.head.distanceTo(this.hist[0]);
    const g2 = ground(this.head.x, this.head.z);
    this.pos.set(this.head.x, Math.max(this.head.y, g2 - 2), this.head.z);
    const isAbove = this.head.y > g2;
    if (isAbove !== wasAbove) this.burst(this.head.x, g2, this.head.z, isAbove ? 1 : 0.7);

    // Filter-feeding near the surface strips the plankton from the sand it passes through.
    if (this.state === 'surface' && this.speed > 5) {
      this.grazeT = (this.grazeT || 0) - dt;
      if (this.grazeT <= 0) { this.grazeT = 0.5; graze(this.head.x, this.head.z, R * 1.2, 0.5); }
    }

    // ---- visuals
    const camDist = Math.hypot(this.head.x - view.x, this.head.z - view.z);
    const near = camDist < 7000 + this.L;
    const bodyOut = this.state === 'breach' || this.sinceBreach < this.L / Math.max(this.speed, 10) + 4;
    this.heave += clamp((this.state === 'surface' ? 1 : 0) - this.heave, (this.state === 'breach' ? -3 : -0.9) * dt, 0.6 * dt);
    // Swimming at the surface, the front of the head ploughs up out of the sand
    // so its maw shows. Looks only: the worm's real position stays under.
    this.emerge = (this.emerge || 0) + clamp((this.state === 'surface' ? 1 : 0) - (this.emerge || 0), -1.5 * dt, 0.35 * dt);

    const showBody = near && (bodyOut || this.state === 'surface');
    this.body.visible = showBody;
    this.ghost.visible = near && seismic;
    this.mouth.visible = showBody;
    if (showBody || this.ghost.visible) this.updateBody(showBody && camDist < 5000);
    if (this.mouth.visible) {
      const sp = this.spine;
      this.mouth.position.copy(sp[0]);
      v1.subVectors(sp[0], sp[2]);
      if (v1.lengthSq() < 1e-6) v1.copy(this.vel);
      this.mouth.quaternion.setFromUnitVectors(ZAXIS, v1.normalize());
    }

    const heaveOn = near && this.heave > 0.01 && camDist < 5000;
    this.heaveMesh.mesh.visible = heaveOn;
    if (heaveOn) this.heaveMesh.update(this, this.heave);
    if (showBody && camDist < 2500) this.berm.update(this, this.state === 'surface' && this.emerge > 0.3, dt);
    else this.berm.mesh.visible = false;
    if (near && camDist < 6000) this.emit(dt);
    // Swimming at the surface under its mound of sand, a giant churns up a dust
    // storm along the front of its body, as you do (every giant is over 100 m).
    if (this.state === 'surface' && this.heave > 0.3 && camDist < 3500) {
      wormStorm(this.world, this, { dt, yaw: this.yaw, speed: this.speed, base: 22 + D * 0.08, len: this.L, buried: true, span: 0.6, scale: 0.6 * this.heave, share: 0.55, over: 0.6 });
    }
  }

  // At the surface: how much of the front rides along the sand, and where the
  // body has sloped back down under its mound (metres from the mouth).
  surfaceRide() {
    const ride = Math.max(0.1 * this.L, 2 * this.D);
    return { ride, sink: Math.max(0.35 * this.L, ride + 4 * this.D) };
  }

  updateBody(trackGround) {
    const sp = this.spine;
    for (let i = 0; i < RINGS; i++) this.samplePath((i / (RINGS - 1)) * this.L, sp[i]);
    if (this.emerge > 0.001) {
      // At the surface a giant swims as yours does: the head and the front of
      // the back ride along the sand, hugging the dunes with the back showing,
      // and the body behind slopes gently down under its mound of sand (no
      // bent neck). Looks only: the worm's real position stays under.
      const R = this.R, e = this.emerge, { ride, sink } = this.surfaceRide();
      let last = 1;
      for (let i = 0; i < RINGS; i++) {
        const s = (i / (RINGS - 1)) * this.L;
        if (s > sink) break;
        last = i;
        const w = e * (1 - THREE.MathUtils.smoothstep(s, ride, sink));
        const yt = ground(sp[i].x, sp[i].z) - R * 0.3 + 0.3 * (R - this.rad[i]);
        if (yt > sp[i].y) sp[i].y += (yt - sp[i].y) * w;
      }
      // Like yours, the thick body bridges sharp dune creases instead of folding into them.
      last = Math.min(RINGS - 2, last + 2);
      for (let pass = 0; pass < 2; pass++) {
        let prev = sp[0].y;
        for (let i = 1; i <= last; i++) { const cur = sp[i].y; sp[i].y = (prev + 2 * cur + sp[i + 1].y) * 0.25; prev = cur; }
      }
    }
    N.copy(UP);
    for (let i = 0; i < RINGS; i++) {
      const T = v1.subVectors(sp[Math.max(i - 1, 0)], sp[Math.min(i + 1, RINGS - 1)]);
      if (T.lengthSq() < 1e-8) T.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); else T.normalize();
      N.addScaledVector(T, -N.dot(T));
      if (N.lengthSq() < 1e-6) N.set(1, 0, 0).addScaledVector(T, -T.x);
      N.normalize();
      B.crossVectors(T, N);
      const r = this.rad[i], p = sp[i];
      for (let j = 0; j <= RAD; j++) {
        const a = (j / RAD) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        const nx = c * N.x + s * B.x, ny = c * N.y + s * B.y, nz = c * N.z + s * B.z;
        const kk = i * (RAD + 1) + j, k = kk * 3, rr = r * this.rough[kk];
        this.bpos[k] = p.x + nx * rr; this.bpos[k + 1] = p.y + ny * rr; this.bpos[k + 2] = p.z + nz * rr;
        // the ridge's flanks face a little sideways, so light picks it out
        const tl = this.tilt[kk], mx = nx + tl * (c * B.x - s * N.x), my = ny + tl * (c * B.y - s * N.y), mz = nz + tl * (c * B.z - s * N.z);
        const ml = 1 / Math.hypot(mx, my, mz);
        this.bnor[k] = mx * ml; this.bnor[k + 1] = my * ml; this.bnor[k + 2] = mz * ml;
      }
      if (trackGround) {
        const gy = ground(p.x, p.z);
        this.ringGround[i] = gy;
        this.above[i] = p.y + r * 0.6 > gy ? 1 : 0;
      } else this.above[i] = 0;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.normal.needsUpdate = true;
  }

  // Big burst of sand where the head breaks the surface or dives back in.
  burst(x, y, z, k) {
    const P = this.mgr.sand, R = this.R, n = Math.round(90 * k * Math.min(2, this.D / 40));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, sp = rnd(10, 40);
      P.emit(x + Math.cos(a) * R * 1.1, y + rnd(0, R * 0.4), z + Math.sin(a) * R * 1.1,
        Math.cos(a) * sp, rnd(15, 45), Math.sin(a) * sp, rnd(3, 5.5), R * 0.35, R * 1.6, 0.5, Math.random() < 0.5 ? dustA : dustB, 0.5, -9);
    }
  }

  emit(dt) {
    const P = this.mgr.sand, R = this.R, scale = Math.min(2.2, this.D / 40);
    const count = (rate) => { const f = rate * dt + Math.random(); return Math.floor(f); };

    // Tremor: a rolling cloud of sand over the head and the front of the body.
    if (this.heave > 0.05 && this.state === 'surface') {
      const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
      for (let n = count(100 * scale * this.heave); n > 0; n--) {
        const back = rnd(-1.6, 0.3), x = this.head.x + fx * R * back + rnd(-R, R) * 1.2, z = this.head.z + fz * R * back + rnd(-R, R) * 1.2;
        P.emit(x, ground(x, z) + 2, z, rnd(-8, 8) + fx * 6, rnd(6, 18), rnd(-8, 8) + fz * 6, rnd(3.5, 7), R * 0.6, R * 2.8, 0.5, Math.random() < 0.5 ? dustA : dustB, 0.8, 0.8);
      }
      // Bow wave: sand thrown sideways off the head.
      for (let n = count(70 * scale * this.heave); n > 0; n--) {
        const side = Math.random() < 0.5 ? -1 : 1, sp = rnd(18, 34);
        const x = this.head.x + fz * side * R * 0.8 + fx * R * 0.3, z = this.head.z - fx * side * R * 0.8 + fz * R * 0.3;
        P.emit(x, ground(x, z) + 1, z, fz * side * sp + fx * 8, rnd(8, 20), -fx * side * sp + fz * 8, rnd(1.8, 3), R * 0.2, R * 0.9, 0.55, dustPale, 0.6, -9);
      }
      for (let n = count(30 * scale * this.heave); n > 0; n--) {
        this.samplePath(Math.random() * this.L * 0.4, v1);
        const x = v1.x + rnd(-R, R), z = v1.z + rnd(-R, R);
        P.emit(x, ground(x, z) + 1, z, rnd(-5, 5), rnd(3, 9), rnd(-5, 5), rnd(2, 3.5), R * 0.25, R * 1.1, 0.26, dustPale, 1);
      }
    }

    // Breach: sand pouring off the exposed body and spraying where it cuts the surface.
    if (this.body.visible) {
      const cross = [], calm = this.state === 'surface' ? 0.2 : 1;   // ploughing along, not bursting out
      for (let i = 0; i < RINGS - 1; i++) {
        if (this.above[i] !== this.above[i + 1] && cross.length < 3) {
          cross.push(i);
          const p = this.spine[i], gy = this.ringGround[i];
          for (let n = count(200 * scale * calm); n > 0; n--) {
            const a = Math.random() * Math.PI * 2, sp = rnd(12, 36);
            P.emit(p.x + Math.cos(a) * R, gy + 2, p.z + Math.sin(a) * R, Math.cos(a) * sp, rnd(14, 42), Math.sin(a) * sp, rnd(2.5, 4.5), R * 0.4, R * 1.8, 0.55, Math.random() < 0.5 ? dustA : dustB, 0.4, -9);
          }
          for (let n = count(30 * scale * calm); n > 0; n--) {
            const a = Math.random() * Math.PI * 2;
            P.emit(p.x + Math.cos(a) * R * 1.3, gy + R * 0.3, p.z + Math.sin(a) * R * 1.3, Math.cos(a) * 6, rnd(3, 8), Math.sin(a) * 6, rnd(5, 8), R * 1.2, R * 3.2, 0.3, dustA, 0.5, 0.5);
          }
        }
      }
      // Sand streams off the body only close to where it leaves the sand, not under the airborne arch.
      const reach = Math.max(2, Math.round((2.2 * R / this.L) * (RINGS - 1)));
      for (let n = cross.length ? count(170 * scale) : 0; n > 0; n--) {
        const c0 = cross[Math.floor(Math.random() * cross.length)];
        const i = c0 + Math.round(rnd(-reach, reach));
        if (i < 0 || i >= RINGS || !this.above[i]) continue;
        const p = this.spine[i], r = this.rad[i];
        P.emit(p.x + rnd(-r, r) * 0.6, p.y + r * 0.85, p.z + rnd(-r, r) * 0.6, rnd(-3, 3), rnd(-2, 1), rnd(-3, 3), rnd(2, 3.2), r * 0.18, r * 0.6, 0.5, dustPale, 0.3, -9.8);
      }
    }
  }
}

// ---------------------------------------------------------------- manager
export const GIANT_SIZES = [80, 66, 54, 40, 28, 18, 13];   // the giants' widths (m): one of each round every player
export class WormManager {
  constructor(world, terrainMaterial, sizes = GIANT_SIZES) {
    this.world = world;
    this.terrainMaterial = terrainMaterial;
    setBermMaterial(terrainMaterial);
    this.sand = world.sand;
    this.list = sizes.map((D) => new Worm(this, D));
    this.checkTimer = 0;
    this.placed = false;
  }

  // Find deep sand for worm `w` between rMin and rMax from (cx, cz).
  spotNear(w, cx, cz, rMin, rMax) {
    for (let i = 0; i < 60; i++) {
      const a = Math.random() * Math.PI * 2, r = rnd(rMin, rMax);
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      if (w.sandOk(x, z, w.D * 1.2 + 20)) return { x, z };
    }
    return null;
  }

  relocate(w, cx, cz, rMin, rMax) {
    const p = this.spotNear(w, cx, cz, rMin, rMax);
    if (!p) return false;
    w.place(p.x, p.z, Math.random() * Math.PI * 2);
    w.home = this.world.fields.nearestFree(p.x, p.z, 0) || null;
    return true;
  }

  // T key: call a worm to breach at this spot.
  summon(x, z) {
    const sorted = [...this.list].sort((a, b) => b.D - a.D);
    for (const w of sorted) {
      if (w.dormant || w.state === 'breach' || w.hunt) continue;
      if (!w.sandOk(x, z, w.D + 15)) continue;
      for (let i = 0; i < 40; i++) {
        const a = Math.random() * Math.PI * 2, r = rnd(500, 800);
        const sx = x + Math.cos(a) * r, sz = z + Math.sin(a) * r;
        if (!w.sandOk(sx, sz, w.D + 20)) continue;
        w.place(sx, sz, Math.atan2(x - sx, z - sz));
        w.head.y = ground(sx, sz) - w.R - 2.5;
        for (const h of w.hist) h.y = w.head.y;
        w.setState('surface', 999);
        w.goal = { x, z };
        return w;
      }
    }
    return null;
  }

  update(dt, view, seismic) {
    if (!this.placed) {
      this.placed = true;
      for (const w of this.list) this.relocate(w, view.x, view.z, 2500, 7000);
    }
    this.checkTimer -= dt;
    if (this.checkTimer <= 0) {
      this.checkTimer = 2.5;
      // Keep worms around the player: far-off deep worms move closer.
      for (const w of this.list) {
        const d = Math.hypot(w.head.x - view.x, w.head.z - view.z);
        if (!w.dormant && d > 9000 && w.state === 'deep' && !w.hunt && !w.goal) this.relocate(w, view.x, view.z, 2500, 6500);
      }
      // Big worms are drawn to the thumping of working harvesters.
      for (const c of this.world.convoys.list) {
        if (c.lost || c.attached || c.harvesterMode !== 'harvest') continue;
        if (this.list.some((w) => w.hunt === c)) continue;
        for (const w of this.list) {
          if (w.D < 54 || w.hunt || w.goal || w.retreat > 0 || w.cooldown > 0 || w.state === 'breach') continue;
          const d = Math.hypot(c.hvPos.x - w.head.x, c.hvPos.z - w.head.z);
          if (d < 4500 && Math.random() < 0.3) {
            const a = Math.random() * Math.PI * 2, r = Math.random() < 0.6 ? 0 : rnd(0.6, 1.2) * w.R;
            w.hunt = c; w.huntTime = 0; w.aimOff = { x: Math.cos(a) * r, z: Math.sin(a) * r }; w.attackShape = null;
            break;
          }
        }
      }
    }
    for (const w of this.list) if (!w.dormant) w.update(dt, view, seismic);
  }
}
