// Builds and streams terrain chunks around the camera.
import * as THREE from 'three';
import { sandHeight, bedrockHeight, toneAt, smoothstep, CHUNK, HALF, WIND } from './terrain.js';
import { seisDepth } from './seisdepth.js';

export const LOD_NEAR = 64;   // 4 m between vertices
export const LOD_FAR = 16;    // 16 m between vertices

const cSandLight = new THREE.Color('#f2a868');
const cSand = new THREE.Color('#e38a4c');
const cSandDark = new THREE.Color('#c46a35');
const cShallow = new THREE.Color('#b0785a');
const cRockA = new THREE.Color('#6f4d39');
const cRockB = new THREE.Color('#a07e60');
const cRockDark = new THREE.Color('#45301f');
const sandCol = new THREE.Color();
const rockCol = new THREE.Color();

const RIPPLE_TILE = 7;  // metres covered by one tile of the sand-grain texture
const cw = Math.cos(WIND), sw = Math.sin(WIND);
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

function buildGeometry(ix, iz, res) {
  const step = CHUNK / res;
  const N = res + 1;          // vertices per side
  const G = res + 3;          // samples per side incl. a 1-sample border for normals
  const x0 = ix * CHUNK, z0 = iz * CHUNK;

  const surf = new Float32Array(G * G);
  const sand = new Float32Array(G * G);
  const bed = new Float32Array(G * G);
  for (let j = 0; j < G; j++) {
    for (let i = 0; i < G; i++) {
      const x = x0 + (i - 1) * step, z = z0 + (j - 1) * step;
      const k = j * G + i;
      // (sand against mountains turns to rock, as in terrain.js surfaceInfo)
      const b0 = bedrockHeight(x, z), s = sandHeight(x, z), b = bedrockHeight.rockUnder ? bedrockHeight.rockUnder(s, b0) : b0;
      sand[k] = s; bed[k] = b; surf[k] = s > b ? s : b;
    }
  }

  const perimeter = [];
  for (let i = 0; i < res; i++) perimeter.push(i);                 // top edge
  for (let j = 0; j < res; j++) perimeter.push(j * N + res);       // right edge
  for (let i = res; i > 0; i--) perimeter.push(res * N + i);       // bottom edge
  for (let j = res; j > 0; j--) perimeter.push(j * N);             // left edge
  const P = perimeter.length;

  const vCount = N * N + P;
  const pos = new Float32Array(vCount * 3);
  const nor = new Float32Array(vCount * 3);
  const col = new Float32Array(vCount * 3);
  const uv = new Float32Array(vCount * 2);
  const depth = new Float32Array(vCount);
  const rock = new Float32Array(vCount);

  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const k = (j + 1) * G + (i + 1);
      const v = j * N + i;
      const X = x0 + i * step, Z = z0 + j * step;

      pos[v * 3] = i * step; pos[v * 3 + 1] = surf[k]; pos[v * 3 + 2] = j * step;

      let nx = surf[k - 1] - surf[k + 1], ny = 2 * step, nz = surf[k - G] - surf[k + G];
      const len = Math.hypot(nx, ny, nz);
      nx /= len; ny /= len; nz /= len;
      nor[v * 3] = nx; nor[v * 3 + 1] = ny; nor[v * 3 + 2] = nz;

      const d = Math.max(0, sand[k] - bed[k]);
      const r = smoothstep(-1.2, 0.8, bed[k] - sand[k]);
      depth[v] = seisDepth(X, Z, d); rock[v] = r;   // (the seismic view's blurred depth)

      const slope = 1 - ny;
      const tone = toneAt(X, Z);
      if (tone < 0.5) sandCol.copy(cSandDark).lerp(cSand, tone * 2);
      else sandCol.copy(cSand).lerp(cSandLight, (tone - 0.5) * 2);
      sandCol.lerp(cSandDark, clamp01(slope * 0.5));
      if (d < 16) sandCol.lerp(cShallow, (1 - d / 16) * 0.35);   // thin sand over rock reads greyer

      const band = 0.5 + 0.5 * Math.sin(bed[k] * 0.45 + tone * 6);
      rockCol.copy(cRockA).lerp(cRockB, band).lerp(cRockDark, clamp01(slope * 1.1));

      sandCol.lerp(rockCol, r);
      col[v * 3] = sandCol.r; col[v * 3 + 1] = sandCol.g; col[v * 3 + 2] = sandCol.b;

      uv[v * 2] = (X * cw + Z * sw) / RIPPLE_TILE;
      uv[v * 2 + 1] = (-X * sw + Z * cw) / RIPPLE_TILE;
    }
  }

  // Skirt: a curtain hanging below the chunk edge hides cracks between LODs.
  const skirt = step * 2 + 8;
  for (let p = 0; p < P; p++) {
    const src = perimeter[p], dst = N * N + p;
    for (let c = 0; c < 3; c++) { pos[dst * 3 + c] = pos[src * 3 + c]; nor[dst * 3 + c] = nor[src * 3 + c]; col[dst * 3 + c] = col[src * 3 + c]; }
    pos[dst * 3 + 1] -= skirt;
    uv[dst * 2] = uv[src * 2]; uv[dst * 2 + 1] = uv[src * 2 + 1];
    depth[dst] = depth[src]; rock[dst] = rock[src];
  }

  const idx = new Uint16Array(res * res * 6 + P * 12);
  let o = 0;
  for (let j = 0; j < res; j++) {
    for (let i = 0; i < res; i++) {
      const a = j * N + i, b = a + 1, c = a + N, d = c + 1;
      idx[o++] = a; idx[o++] = c; idx[o++] = b;
      idx[o++] = b; idx[o++] = c; idx[o++] = d;
    }
  }
  for (let p = 0; p < P; p++) {
    const a = perimeter[p], b = perimeter[(p + 1) % P];
    const sa = N * N + p, sb = N * N + ((p + 1) % P);
    idx[o++] = a; idx[o++] = sa; idx[o++] = b;  idx[o++] = b; idx[o++] = sa; idx[o++] = sb;
    idx[o++] = a; idx[o++] = b; idx[o++] = sa;  idx[o++] = b; idx[o++] = sb; idx[o++] = sa;
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('sandDepth', new THREE.BufferAttribute(depth, 1));
  g.setAttribute('rockness', new THREE.BufferAttribute(rock, 1));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  return g;
}

const MIN_IX = -HALF / CHUNK, MAX_IX = HALF / CHUNK - 1;

export class ChunkManager {
  constructor(scene, material) {
    this.scene = scene;
    this.material = material;
    this.chunks = new Map();  // key -> { mesh, lod }
    this.pending = [];
  }

  // Decide which chunks should exist, and at what detail, for a view centred on (tx, tz).
  update(tx, tz, nearR, farR) {
    const reach = Math.ceil(farR / CHUNK) + 1;
    const cx = Math.floor(tx / CHUNK), cz = Math.floor(tz / CHUNK);
    const wanted = new Set();
    this.pending.length = 0;

    for (let dz = -reach; dz <= reach; dz++) {
      for (let dx = -reach; dx <= reach; dx++) {
        const ix = cx + dx, iz = cz + dz;
        if (ix < MIN_IX || ix > MAX_IX || iz < MIN_IX || iz > MAX_IX) continue;
        const ccx = (ix + 0.5) * CHUNK, ccz = (iz + 0.5) * CHUNK;
        const dist = Math.max(0, Math.hypot(ccx - tx, ccz - tz) - CHUNK * 0.71);
        const key = ix + ',' + iz;
        const have = this.chunks.get(key);
        if (dist > farR * (have ? 1.15 : 1)) continue;
        wanted.add(key);
        // Hysteresis so chunks don't flicker between detail levels at the boundary.
        let lod = dist < nearR ? LOD_NEAR : LOD_FAR;
        if (have && have.lod === LOD_NEAR && dist < nearR * 1.25) lod = LOD_NEAR;
        if (!have || have.lod !== lod) this.pending.push({ key, ix, iz, lod, dist });
      }
    }

    for (const [key, c] of this.chunks) {
      if (!wanted.has(key)) {
        this.scene.remove(c.mesh);
        c.mesh.geometry.dispose();
        this.chunks.delete(key);
      }
    }
    // Missing chunks first, then nearest first.
    this.pending.sort((a, b) => (this.chunks.has(a.key) - this.chunks.has(b.key)) || a.dist - b.dist);
  }

  // Build chunks until the time budget for this frame is spent.
  process(budgetMs) {
    const start = performance.now();
    let built = 0;
    while (this.pending.length && performance.now() - start < budgetMs) {
      const job = this.pending.shift();
      const geometry = buildGeometry(job.ix, job.iz, job.lod);
      const old = this.chunks.get(job.key);
      if (old) { this.scene.remove(old.mesh); old.mesh.geometry.dispose(); }
      const mesh = new THREE.Mesh(geometry, this.material);
      mesh.position.set(job.ix * CHUNK, 0, job.iz * CHUNK);
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      this.scene.add(mesh);
      this.chunks.set(job.key, { mesh, lod: job.lod });
      built++;
    }
    return built;
  }

  // How many chunks within `radius` of the view centre haven't been built yet.
  missingWithin(radius) {
    return this.pending.filter((p) => p.dist < radius && !this.chunks.has(p.key)).length;
  }
}
