// Sandstorms. Every few minutes one blows in from beyond the haze, upwind of
// you, and drifts across the desert with the wind for a few minutes before it
// blows itself out. Inside one you can see only a little way, and nothing else
// can sense far either: rivals lose track of you, sand folk and harvester crews
// notice a worm only when it's nearly on them, and sandlings scatter late.
//
//   weather.vis(x, z): 1 in clear air, down to about 0.15 in the heart of a storm.
//   weather.here: how deep in a storm the camera is (0 … 1), for the fog.
import * as THREE from 'three';
import { WIND } from './terrain.js';
import { groundAt } from './ecology.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const smooth = THREE.MathUtils.smoothstep;
const cDust = new THREE.Color('#c48d5c'), cDustDark = new THREE.Color('#9c6a42');
export const STORM_FOG = new THREE.Color('#b8875e');

export class Weather {
  constructor(world) {
    this.world = world;
    this.list = [];
    this.timer = rnd(100, 200);   // the first one comes along a couple of minutes in
    this.here = 0;
  }

  vis(x, z) {
    let v = 1;
    for (const s of this.list) {
      const d = Math.hypot(x - s.x, z - s.z);
      if (d > s.r) continue;
      v = Math.min(v, 1 - 0.85 * s.k * (1 - smooth(d, s.r * 0.5, s.r)));
    }
    return v;
  }

  // A storm that will pass near (cx, cz): it starts well upwind and blows across.
  spawn(cx, cz) {
    const a = WIND + rnd(-0.5, 0.5), dx = Math.cos(a), dz = Math.sin(a);
    const r = rnd(1400, 3200), speed = rnd(9, 18), back = rnd(4500, 7000), side = rnd(-1, 1) * r * 0.9;
    const s = { x: cx - dx * back - dz * side, z: cz - dz * back + dx * side, r, vx: dx * speed, vz: dz * speed, age: 0, life: (back * 2 + r) / speed, k: 0, said: false };
    this.list.push(s);
    return s;
  }

  update(dt, cx, cz, camY, player) {
    this.timer -= dt;
    if (this.timer <= 0) { this.timer = rnd(240, 420); if (this.list.length < 2) this.spawn(cx, cz); }
    for (let i = this.list.length - 1; i >= 0; i--) {
      const s = this.list[i];
      s.age += dt; s.x += s.vx * dt; s.z += s.vz * dt;
      s.k = Math.max(0, Math.min(1, s.age / 25, (s.life - s.age) / 40));   // gathers, then blows itself out
      if (s.age > s.life) { this.list.splice(i, 1); continue; }
      const d = Math.hypot(cx - s.x, cz - s.z);
      if (!s.said && player && player.placed && d < s.r + 2500 && s.k > 0.5) {
        s.said = true;
        const dx = s.x - cx, dz = s.z - cz;
        const dir = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360 / 45) % 8];
        player.say(`A sandstorm is blowing in from the ${dir} (the brown circle on the map). Inside it nothing can see far: good for hiding or slipping away.`, 7);
      }
      this.dust(s, d, cx, cz, camY, dt);
    }
    this.here = Math.min(1, (1 - this.vis(cx, cz)) / 0.85);
  }

  // Dust: a wall of it round the storm's edge where you can see it, and
  // streaming past the camera when you're inside.
  dust(s, d, cx, cz, camY, dt) {
    const D = this.world.dust;
    const wx = s.vx * 2.2, wz = s.vz * 2.2;
    if (d < s.r + 6000) {
      // The wall: big billows on the near side of the edge.
      const n = Math.min(6, 60 * dt * s.k);
      for (let i = 0; i < n; i++) {
        const toC = Math.atan2(s.z - cz, s.x - cx), a = toC + Math.PI + rnd(-1.2, 1.2);
        const rr = s.r * rnd(0.85, 1.02), x = s.x + Math.cos(a) * rr, z = s.z + Math.sin(a) * rr;
        if (Math.hypot(x - cx, z - cz) < 250) continue;
        D.emit(x, groundAt(x, z) + rnd(10, 160), z, wx, rnd(2, 8), wz, rnd(14, 24), rnd(120, 220), rnd(280, 420), 0.5 * s.k, Math.random() < 0.5 ? cDust : cDustDark, 0.05, 1);
      }
    }
    const inside = 1 - smooth(d, s.r * 0.6, s.r);
    if (inside > 0.02) {
      // Streaming past you: close, fast, low.
      const n = Math.min(10, 120 * dt * inside * s.k);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, rr = rnd(20, 260), x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr;
        const g = groundAt(x, z), y = Math.max(g + rnd(1, 40), Math.min(camY - 10, g + rnd(1, 120)));
        D.emit(x - wx * 2, y, z - wz * 2, wx * 1.4, rnd(-1, 3), wz * 1.4, rnd(3, 6), rnd(15, 30), rnd(40, 80), 0.35 * inside * s.k, Math.random() < 0.5 ? cDust : cDustDark, 0.05, 0.5);
      }
    }
  }
}
