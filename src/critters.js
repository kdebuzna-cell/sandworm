// Models for the small life of the sand. All are built at unit length (1 m),
// nose toward +z, and scaled by whoever uses them.
//
//   larva       – worm-larva plankton (what you start as): a translucent amber
//                 grub with a bulbous head, ringed body and a whip tail
//   sunPlankton – a flat, frilled disc that basks at the surface (stays plankton
//                 all its life; our addition to the lore)
//   mineralEater– a small spiny ball that grazes mineral grains (also ours)
//   grain       – a mineral crystal
//   maker       – a sandling: a flat, leathery, lobed body whose
//                 rim ripples as it swims through the sand
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const col = (g, c) => {
  const n = g.attributes.position.count, a = new Float32Array(n * 3), cc = new THREE.Color(c);
  for (let i = 0; i < n; i++) { a[i * 3] = cc.r; a[i * 3 + 1] = cc.g; a[i * 3 + 2] = cc.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
};
const strip = (g) => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k); return g; };

// Surface of revolution around z through [z, r] points, coloured by colorAt(z).
function lathe(profile, segs, colorAt) {
  const pts = [...profile].sort((p, q) => p[0] - q[0]).map(([z, r]) => new THREE.Vector2(Math.max(r, 0.0001), z));
  const g = new THREE.LatheGeometry(pts, segs);
  g.rotateX(Math.PI / 2);   // lathe axis y → +z (head end)
  const p = g.attributes.position, c = new Float32Array(p.count * 3), cc = new THREE.Color();
  for (let i = 0; i < p.count; i++) { colorAt(p.getZ(i), p.getX(i), p.getY(i), cc); c[i * 3] = cc.r; c[i * 3 + 1] = cc.g; c[i * 3 + 2] = cc.b; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.computeVertexNormals();
  return strip(g);
}

export function larvaGeometry() {
  // A plump, ringed grub: round head, swollen segments, rounded rear and a
  // short frilled tail-fin. Translucent amber with a darker gut showing through.
  const prof = [];
  const N = 40;
  for (let i = 0; i <= N; i++) {
    const t = i / N, z = 0.5 - t;
    let r;
    if (t < 0.16) r = 0.15 * Math.sqrt(Math.sin((t / 0.16) * Math.PI / 2));                    // round head
    else if (t < 0.22) r = 0.15 - 0.025 * Math.sin(((t - 0.16) / 0.06) * Math.PI);              // neck crease
    else if (t < 0.82) {
      const u = (t - 0.22) / 0.6;
      r = (0.165 - 0.06 * u * u) * (0.9 + 0.1 * Math.abs(Math.sin(u * Math.PI * 5)));          // swollen segments
    } else r = 0.105 * Math.sqrt(Math.max(0, 1 - ((t - 0.82) / 0.18) ** 2)) + 0.004;            // rounded rear
    prof.push([z, r]);
  }
  const amber = new THREE.Color('#efcf9e'), band = new THREE.Color('#b0794a'), head = new THREE.Color('#f6dcc6'), gut = new THREE.Color('#b86a3a');
  const body = lathe(prof, 14, (z, x, y, c) => {
    c.copy(amber);
    if (z > 0.34) c.lerp(head, 0.75);
    const u = (0.28 - z) / 0.6;
    if (u > 0 && u < 1) c.lerp(band, Math.pow(1 - Math.abs(Math.sin(u * Math.PI * 5)), 8) * 0.85);
    if (Math.abs(x) < 0.07 && y > 0 && z < 0.3 && z > -0.3) c.lerp(gut, 0.4);
  });
  const parts = [body];
  // Tail fin: two thin lobes.
  for (const s of [-1, 1]) {
    const fin = new THREE.SphereGeometry(0.5, 8, 4); fin.scale(0.09, 0.015, 0.16);
    fin.rotateY(s * 0.45); fin.translate(s * 0.04, 0, -0.5);
    parts.push(strip(col(fin, '#d9a873')));
  }
  // Mouth ring and eye-spots on the head.
  const mouth = new THREE.TorusGeometry(0.05, 0.012, 5, 12); mouth.translate(0, 0, 0.495);
  parts.push(strip(col(mouth, '#8a4a2c')));
  for (const s of [-1, 1]) { const e = new THREE.SphereGeometry(0.026, 6, 4); e.translate(s * 0.075, 0.1, 0.41); parts.push(strip(col(e, '#2b140a'))); }
  // Fine bristles along the sides (how they swim through sand).
  for (let k = 0; k < 7; k++) for (const s of [-1, 1]) {
    const b = new THREE.CylinderGeometry(0.004, 0.002, 0.07, 3); b.rotateZ(s * 1.2); b.translate(s * 0.17, -0.02, 0.2 - k * 0.075);
    parts.push(strip(col(b, '#f3e0c4')));
  }
  return mergeGeometries(parts);
}

export function sunPlanktonGeometry() {
  const parts = [];
  const disc = new THREE.CylinderGeometry(0.22, 0.26, 0.08, 14); parts.push(strip(col(disc, '#d9c763')));
  const dome = new THREE.SphereGeometry(0.16, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2); dome.translate(0, 0.03, 0); parts.push(strip(col(dome, '#eadb8a')));
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const petal = new THREE.SphereGeometry(0.5, 8, 4); petal.scale(0.13, 0.025, 0.5);
    petal.translate(0, 0, 0.32); petal.rotateY(a);
    parts.push(strip(col(petal, i % 2 ? '#8fae46' : '#a9bf55')));
  }
  const g = mergeGeometries(parts);
  // aHinge: how far past the petal hinge a vertex lies (0 for disc and dome).
  const pos = g.attributes.position, hinge = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) hinge[i] = Math.max(0, Math.hypot(pos.getX(i), pos.getZ(i)) - 0.2);
  g.setAttribute('aHinge', new THREE.BufferAttribute(hinge, 1));
  return g;
}

// Sun plankton fold their petals up over the dome when something comes close.
// Per-instance aFold: 0 open … 1 shut.
export function sunPlanktonMaterial() {
  const m = critterMaterial('#c8d25a', 0.08);
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aHinge;\nattribute float aFold;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        if (aHinge > 0.0) {
          float ang = aFold * 1.35;
          vec2 dir = normalize(transformed.xz);
          float r = 0.2 + aHinge * cos(ang);
          transformed.xz = dir * r;
          transformed.y += aHinge * sin(ang);
        }`);
  };
  m.customProgramCacheKey = () => 'sunfold';
  return m;
}

export function mineralEaterGeometry() {
  const parts = [strip(col(new THREE.IcosahedronGeometry(0.28, 1), '#8c859e'))];
  const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), d = new THREE.Vector3();
  const ico = new THREE.IcosahedronGeometry(1, 0).attributes.position;
  const seen = new Set();
  for (let i = 0; i < ico.count; i++) {
    d.set(ico.getX(i), ico.getY(i), ico.getZ(i)).normalize();
    const key = d.toArray().map((v) => v.toFixed(2)).join();
    if (seen.has(key)) continue; seen.add(key);
    const spine = new THREE.ConeGeometry(0.035, 0.24, 4); spine.translate(0, 0.36, 0);
    q.setFromUnitVectors(up, d); spine.applyQuaternion(q);
    parts.push(strip(col(spine, '#d6d0e4')));
  }
  return mergeGeometries(parts);
}

export function grainGeometry() {
  const g = new THREE.OctahedronGeometry(0.5, 0); g.scale(0.8, 1.2, 0.7);
  return strip(col(g, '#ffffff'));
}

// ---------------------------------------------------------------- sandling
// Polar grid over a lobed oval: domed back, flat belly, scalloped rim and a
// notched tail. `aU` (0 centre … 1 rim) drives the rim ripple in the shader.
export function makerGeometry() {
  const NR = 9, NS = 40;
  const pos = [], colr = [], uu = [], idx = [];
  const back = new THREE.Color('#5c4636'), fold = new THREE.Color('#342820'), rim = new THREE.Color('#a08066'), stripe = new THREE.Color('#8c6c52'),
    dust = new THREE.Color('#b08d68'), belly = new THREE.Color('#8e6c62'), c = new THREE.Color();
  const shape = (a) => {
    let r = 1 + 0.1 * Math.cos(2 * a) + 0.035 * Math.sin(11 * a);
    r *= 1 - 0.3 * Math.exp(-(((a - Math.PI) / 0.22) ** 2));                     // notched tail
    r *= 1 + 0.08 * Math.exp(-(((a - Math.PI * 0.78) / 0.2) ** 2)) + 0.08 * Math.exp(-(((a - Math.PI * 1.22) / 0.2) ** 2));  // tail lobes
    return r;
  };
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (const side of [1, -1]) {           // top, then belly
    const base = pos.length / 3;
    for (let i = 0; i <= NR; i++) {
      const u = i / NR;
      for (let j = 0; j < NS; j++) {
        const a = (j / NS) * Math.PI * 2, r = shape(a) * u;
        const x = Math.sin(a) * 0.36 * r, z = Math.cos(a) * 0.5 * r;
        const y = side > 0 ? 0.1 * Math.pow(1 - u * u, 0.7) * (1 - 0.25 * Math.max(0, -z) / 0.5) : -0.018 * (1 - u * u);
        pos.push(x, y, z);
        if (side > 0) {
          c.copy(back);
          const f = Math.abs(Math.sin(z * 34));                                   // transverse folds
          c.lerp(fold, (1 - f) ** 5 * 0.7 * (1 - u * 0.5));
          c.lerp(rim, THREE.MathUtils.smoothstep(u, 0.7, 1) * 0.8);
          if (Math.abs(x) < 0.035 * (1 - u)) c.lerp(stripe, 0.7);                              // pale dorsal ridge
          const spot = Math.sin(x * 60) * Math.sin(z * 47);
          if (spot > 0.75 && u > 0.25 && u < 0.75) c.lerp(stripe, 0.5);                         // paired spots
          if (rnd() < 0.35) c.lerp(dust, rnd() * 0.5);
        } else c.copy(belly).lerp(rim, u * 0.4);
        colr.push(c.r, c.g, c.b);
        uu.push(u);
      }
    }
    for (let i = 0; i < NR; i++) for (let j = 0; j < NS; j++) {
      const a = base + i * NS + j, b = base + i * NS + ((j + 1) % NS), c2 = a + NS, d = b + NS;
      if (side > 0) idx.push(a, c2, b, b, c2, d); else idx.push(a, b, c2, b, d, c2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
  g.setAttribute('aU', new THREE.Float32BufferAttribute(uu, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Little-maker material: the rim ripples in a travelling wave (faster when the
// animal swims) and the body breathes. Each instance carries its own phase.
export const critterTime = { value: 0 };
export function makerMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = critterTime;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aU;\nattribute float aPhase;\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float edge = smoothstep(0.35, 1.0, aU);
        transformed.y += sin(position.z * 13.0 - aPhase) * 0.045 * edge + sin(position.x * 9.0 + aPhase * 0.7) * 0.02 * edge;
        transformed.y += sin(position.z * 5.0 - aPhase * 0.5) * 0.015;
        transformed.x *= 1.0 + 0.04 * sin(uTime * 1.7 + aPhase * 0.13);`);
  };
  m.customProgramCacheKey = () => 'maker';
  return m;
}

export function critterMaterial(emissive = '#000000', ei = 0) {
  return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0, emissive, emissiveIntensity: ei });
}

// A soft round shadow/marker under a creature.
export function blobTexture(inner = 'rgba(0,0,0,0.9)', outer = 'rgba(0,0,0,0.4)') {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, inner); grd.addColorStop(0.5, outer); grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
