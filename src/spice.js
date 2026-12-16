// Spice fields: rust-red patches of spice on the open sand. They deplete as
// harvesters work them and slowly come back.
import * as THREE from 'three';
import { surfaceInfo, HALF, BASE, SEED, smoothstep } from './terrain.js';
import { makeNoise2D } from './noise.js';

const FIELD_COUNT = 70;
const cDark = new THREE.Color('#7a240c');
const cLight = new THREE.Color('#c24a18');
const tmp = new THREE.Color();

function usable(x, z, r, fields) {
  if (Math.abs(x) > HALF - r - 600 || Math.abs(z) > HALF - r - 600) return false;
  if (Math.hypot(x - BASE.x, z - BASE.z) < BASE.r + r + 1500) return false;
  for (const f of fields) if (Math.hypot(x - f.x, z - f.z) < f.r + r + 500) return false;
  for (let k = 0; k <= 8; k++) {
    const a = (k / 8) * Math.PI * 2, d = k === 8 ? 0 : r * 0.9;
    const info = surfaceInfo(x + Math.cos(a) * d, z + Math.sin(a) * d);
    if (info.rock || info.depth < 20) return false;
  }
  return true;
}

export class SpiceFields {
  constructor(scene) {
    const noise = makeNoise2D(SEED + 991);
    let s = SEED * 7 + 3;
    const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    this.list = [];

    const tryAdd = (x, z, r) => {
      if (!usable(x, z, r, this.list)) return false;
      this.list.push({ id: this.list.length, x, z, r, amount: 1, claimed: null, harvesting: false });
      return true;
    };
    // A handful close to the stronghold, the rest anywhere.
    for (let t = 0, near = 0; t < 1500 && near < 18; t++) {
      const a = rand() * Math.PI * 2, d = BASE.r + 2000 + rand() * 5500, r = 170 + rand() * 170;
      if (tryAdd(BASE.x + Math.cos(a) * d, BASE.z + Math.sin(a) * d, r)) near++;
    }
    for (let t = 0; t < 6000 && this.list.length < FIELD_COUNT; t++) {
      tryAdd((rand() * 2 - 1) * HALF, (rand() * 2 - 1) * HALF, 160 + rand() * 200);
    }
    this.uSpice = null;     // set by main: the terrain shader's spice uniforms
    this.glint = new THREE.Color('#ff8a3a');
    this.glintTimer = 0;
  }

  update(dt, view, sparks) {
    for (const f of this.list) {
      if (!f.harvesting) f.amount = Math.min(1, f.amount + dt * 0.002);   // the spice slowly returns
    }
    // Hand the terrain shader the fields nearest the camera.
    if (this.uSpice) {
      const near = this.list.slice().sort((a, b) => Math.hypot(a.x - view.x, a.z - view.z) - Math.hypot(b.x - view.x, b.z - view.z));
      for (let i = 0; i < 8; i++) {
        const f = near[i];
        this.uSpice.value[i].set(f.x, f.z, f.r, f.amount > 0.02 ? f.amount : 0);
      }
    }
    // Faint glittering specks over nearby fields.
    this.glintTimer += dt;
    while (this.glintTimer > 0.03) {
      this.glintTimer -= 0.03;
      const f = this.list[Math.floor(Math.random() * this.list.length)];
      if (Math.hypot(f.x - view.x, f.z - view.z) > 2500 || f.amount < 0.1) continue;
      const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * f.r * 0.8;
      const x = f.x + Math.cos(a) * d, z = f.z + Math.sin(a) * d;
      sparks.emit(x, surfaceInfo(x, z).surface + 3, z, 0, 1.5, 0, 3 + Math.random() * 2, 2.5, 4, 0.45 * f.amount, this.glint, 0.2);
    }
  }

  nearestFree(x, z, minAmount = 0.6) {
    let best = null, bd = Infinity;
    for (const f of this.list) {
      if (f.claimed || f.amount < minAmount) continue;
      const d = Math.hypot(f.x - x, f.z - z);
      if (d < bd) { bd = d; best = f; }
    }
    return best;
  }
}
