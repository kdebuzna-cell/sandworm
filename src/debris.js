// Wreckage: when a worm takes a harvester, the machine breaks apart. The split
// is different every time. Pieces near the mouth are sucked into the throat;
// pieces outside the lip are flung clear, tumble, land and sink into the sand
// over about a minute.
import * as THREE from 'three';
import { M, Builder, box, cyl, chamferBox } from './kit.js';
import { surfaceInfo } from './terrain.js';
import { xpNeeded, foodK } from './player.js';

const G = 9.8, SINK_TIME = 60;
const rnd = (a, b) => a + Math.random() * (b - a);
const ground = (x, z) => surfaceInfo(x, z).surface;
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), q1 = new THREE.Quaternion(), e1 = new THREE.Euler();
const dustCol = new THREE.Color('#b8814f'), spiceCol = new THREE.Color('#c4561e'), sparkCol = new THREE.Color('#ffc070');

// Twisted metal along a torn face.
function torn(b, w, h, z) {
  for (let i = 0; i < 7; i++) {
    b.add(box(rnd(1, 5), rnd(0.6, 3), rnd(0.6, 3)), Math.random() < 0.6 ? M.steel : M.hullDark,
      rnd(-w / 2, w / 2), rnd(-h / 2, h / 2), z + rnd(-1, 1), rnd(-1, 1), rnd(-1, 1), rnd(-1, 1));
  }
}

// A chunk of the hull inside the box x0..x1, y0..y1, z0..z1 (harvester
// coordinates; the hull spans x ±31, y 16..42, z ±56). Every face that was cut
// gets torn plating, and the outline is nibbled so it doesn't read as a box.
function hullChunk(x0, x1, y0, y1, z0, z1) {
  const b = new Builder();
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2;
  const layers = [
    [-31, 31, 16, 22, -50, 50, M.grime], [-31, 31, 22, 29, -50, 50, M.hull],
    [-27, 27, 29, 38, -48, 48, M.hull], [-20, 20, 38, 41, -35, 35, M.hullDark],
  ];
  for (const [ax0, ax1, ay0, ay1, az0, az1, mat] of layers) {
    const bx0 = Math.max(x0, ax0), bx1 = Math.min(x1, ax1), by0 = Math.max(y0, ay0), by1 = Math.min(y1, ay1), bz0 = Math.max(z0, az0), bz1 = Math.min(z1, az1);
    if (bx1 - bx0 < 1 || by1 - by0 < 0.5 || bz1 - bz0 < 1) continue;
    // Split each layer into a few uneven blocks with bites taken out of the cut edges.
    const nz = Math.max(1, Math.round((bz1 - bz0) / 7));
    for (let i = 0; i < nz; i++) {
      const za = bz0 + ((bz1 - bz0) * i) / nz, zb = bz0 + ((bz1 - bz0) * (i + 1)) / nz;
      const bite = () => (Math.random() < 0.45 ? rnd(0.5, 3.5) : 0);
      const xa = bx0 + (bx0 > ax0 ? bite() : 0), xb = bx1 - (bx1 < ax1 ? bite() : 0);
      const ya = by0, yb = by1 - (by1 < ay1 ? bite() * 0.6 : 0);
      if (xb - xa < 1 || yb - ya < 0.5) continue;
      b.add(box(xb - xa, yb - ya, zb - za + 0.05), mat, (xa + xb) / 2 - cx, (ya + yb) / 2 - cy, (za + zb) / 2 - cz, rnd(-0.03, 0.03), 0, rnd(-0.03, 0.03));
    }
  }
  // Fuel tank and armour skirt where they fall inside the chunk.
  for (const sx of [-25.5, 25.5]) if (sx > x0 && sx < x1 && 33.5 > y0 && 33.5 < y1 && z1 > -43 && z0 < 23) {
    const tz0 = Math.max(z0, -43), tz1 = Math.min(z1, 23);
    b.add(cyl(3.6, 3.6, tz1 - tz0, 10), M.hullLight, sx - cx, 33.5 - cy, (tz0 + tz1) / 2 - cz, Math.PI / 2, 0, 0);
  }
  for (const ex of [-31.2, 31.2]) if (ex > x0 - 1 && ex < x1 + 1 && 25 > y0 && 25 < y1) for (let z = -46; z < 46; z += 15) if (z > z0 && z < z1) b.add(box(0.8, 4.5, 8), M.steel, ex - cx, 25 - cy, z - cz);
  // Torn plating on cut faces.
  const w = x1 - x0, h = y1 - y0, l = z1 - z0;
  const rag = (px, py, pz, sx, sy, sz) => {
    for (let i = 0; i < 4; i++) b.add(box(rnd(0.4, 2.5) * sx + 0.3, rnd(0.4, 2.5) * sy + 0.3, rnd(0.4, 2.5) * sz + 0.3), Math.random() < 0.6 ? M.steel : M.hullDark,
      px + rnd(-0.5, 0.5) * w * (1 - sx), py + rnd(-0.5, 0.5) * h * (1 - sy), pz + rnd(-0.5, 0.5) * l * (1 - sz), rnd(-1, 1), rnd(-1, 1), rnd(-1, 1));
  };
  if (z1 < 50) rag(0, 0, l / 2, 0, 0, 1);
  if (z0 > -50) rag(0, 0, -l / 2, 0, 0, 1);
  if (x1 < 31) rag(w / 2, 0, 0, 1, 0, 0);
  if (x0 > -31) rag(-w / 2, 0, 0, 1, 0, 0);
  if (y1 < 41) rag(0, h / 2, 0, 0, 1, 0);
  return { b, center: new THREE.Vector3(cx, cy, cz), half: Math.max(2, Math.min(w, h * 1.5, l) / 2) };
}

// Small scrap: a bent plate, a beam or a pipe.
function scrap() {
  const b = new Builder(), r = Math.random();
  if (r < 0.45) { b.add(box(rnd(3, 8), 0.5, rnd(3, 7)), Math.random() < 0.5 ? M.hull : M.grime, 0, 0, 0); b.add(box(rnd(2, 5), 0.5, rnd(2, 4)), M.hull, rnd(1, 3), 0.8, 0, 0, 0, rnd(0.4, 1)); }
  else if (r < 0.75) b.add(box(0.9, 0.9, rnd(6, 14)), M.steel, 0, 0, 0, 0, rnd(-0.3, 0.3), 0);
  else b.add(cyl(0.8, 0.8, rnd(5, 11), 6), M.hullLight, 0, 0, 0, Math.PI / 2, 0, rnd(-0.4, 0.4));
  return { b, center: new THREE.Vector3(rnd(-28, 28), rnd(20, 40), rnd(-50, 50)), half: 1.5 };
}

// Loose parts that can tear free, in harvester coordinates.
const PARTS = {
  pod(x, z) {
    const b = new Builder();
    b.add(chamferBox(17, 6, 21, 2.5), M.grime, 0, 0, 0);
    b.add(box(15, 10, 19), M.rubber, 0, -5, 0);
    for (const wz of [-6, 0, 6]) b.add(cyl(3.2, 3.2, 1.2, 10), M.steel, Math.sign(x) * 8.2, -3, wz, 0, 0, Math.PI / 2);
    return { b, center: new THREE.Vector3(x, 10, z), half: 7 };
  },
  stack(x) {
    const b = new Builder();
    b.add(cyl(4.6, 5.2, 16, 8), M.steel, 0, 0, 0);
    b.add(cyl(5.6, 4.6, 1.6, 8), M.rubber, 0, 8.5, 0);
    torn(b, 8, 2, 0);
    return { b, center: new THREE.Vector3(x, 46, -44), half: 8 };
  },
  cab(x) {
    const b = new Builder();
    b.add(chamferBox(16, 9, 16, 3), M.hull, 0, -4.5, 0);
    b.add(box(14, 2.4, 0.4), M.glow, 0, 0.8, 8.1);
    b.add(box(17, 1.2, 18), M.hullDark, 0, 5, 0);
    torn(b, 2, 8, 0);
    return { b, center: new THREE.Vector3(x, 41.5, 34), half: 5 };
  },
  drum(x) {
    const b = new Builder();
    b.add(cyl(4.6, 4.6, 26, 14), M.steel, 0, 0, 0, 0, 0, Math.PI / 2);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      b.add(box(26, 1.3, 2.6), i % 2 ? M.hullDark : M.hazard, 0, Math.cos(a) * 5.2, Math.sin(a) * 5.2, a, 0.08, 0);
    }
    return { b, center: new THREE.Vector3(x, 6.5, 63), half: 4.5 };
  },
  cowling(x) {
    const b = new Builder();
    b.add(box(19, 13, 16), M.hull, 0, 0, 0, -0.6, 0, 0);
    b.add(box(20, 3, 6), M.steel, 0, -5, 4);
    torn(b, 16, 6, -6);
    return { b, center: new THREE.Vector3(x, 16, 57), half: 6 };
  },
  hopper() {
    const b = new Builder();
    b.add(chamferBox(26, 10, 24, 5), M.hull, 0, -5, 0);
    for (let i = 0; i < 7; i++) b.add(box(22, 0.4, 2), M.steel, 0, 5.4, -10 + i * 3.2, -0.5, 0, 0);
    return { b, center: new THREE.Vector3(0, 45.5, -32), half: 5 };
  },
};

export class Debris {
  constructor(world) {
    this.world = world;
    this.list = [];
  }

  // Break the harvester `hv` (its model group) as worm `worm` takes it.
  // opts.reach: how far from the mouth pieces get swallowed; opts.blast: when
  // it's smashed rather than swallowed, how hard the pieces are thrown.
  breakHarvester(hv, worm, opts = {}) {
    const blast = opts.blast || 0;
    const g = hv.group;
    g.updateMatrixWorld(true);
    const pieces = [];

    // Hull: torn along random, uneven cuts front to back, side to side and
    // (sometimes) top from bottom: roughly 30–45 chunks, never the same twice.
    const cutsOf = (a, b, n, jit) => {
      const c = [a];
      for (let i = 1; i < n; i++) c.push(a + ((b - a) * i) / n + rnd(-jit, jit));
      c.push(b); return c;
    };
    // Torn small: about 100–150 hull chunks, a few metres each.
    const zs = cutsOf(-56, 56, 11 + Math.floor(Math.random() * 3), 2.5);
    for (let i = 0; i < zs.length - 1; i++) {
      const xs = cutsOf(-31, 31, 5 + (Math.random() < 0.4 ? 1 : 0), 2.5);
      for (let j = 0; j < xs.length - 1; j++) {
        const ys = Math.random() < 0.5 ? [16, rnd(23, 27), rnd(32, 36), 42] : [16, rnd(26, 32), 42];
        for (let k = 0; k < ys.length - 1; k++) pieces.push(hullChunk(xs[j], xs[j + 1], ys[k], ys[k + 1], zs[i], zs[i + 1]));
      }
    }
    for (let i = 18 + Math.floor(Math.random() * 12); i > 0; i--) pieces.push(scrap());
    // Loose parts tear free at random.
    for (const s of [-1, 1]) for (const z of [-44, -22, 0, 22, 44]) if (Math.random() < 0.3) pieces.push(PARTS.pod(s * 23, z));
    for (const s of [-1, 1]) if (Math.random() < 0.7) pieces.push(PARTS.stack(s * 15));
    for (const x of [-8.5, 8.5]) if (Math.random() < 0.6) pieces.push(PARTS.cab(x));
    for (const x of [-13.5, 13.5]) if (Math.random() < 0.6) pieces.push(PARTS.drum(x));
    for (const x of [-20, 0, 20]) if (Math.random() < 0.5) pieces.push(PARTS.cowling(x));
    if (Math.random() < 0.5) pieces.push(PARTS.hopper());

    const fwd = v2.copy(worm.vel).normalize();
    const reach = opts.reach ?? worm.R * 1.2 + 28;   // a centred bite takes nearly everything
    for (const p of pieces) {
      const group = new THREE.Group();
      p.b.build(group);
      group.position.copy(p.center).applyMatrix4(g.matrixWorld);
      group.quaternion.copy(g.quaternion);
      this.world.scene.add(group);

      const dx = group.position.x - worm.head.x, dz = group.position.z - worm.head.z;
      const off = Math.hypot(dx, dz);
      const swallowed = off < reach * rnd(0.85, 1.15);
      const d = {
        group, half: p.half, swallowed, age: 0,
        vel: new THREE.Vector3(), spin: new THREE.Vector3(rnd(-1.5, 1.5), rnd(-1, 1), rnd(-1.5, 1.5)),
        bounced: 0, resting: false, sink: 0,
      };
      if (swallowed) {
        // Somewhere down the throat, slightly off-centre.
        d.depth = worm.R * rnd(0.3, 1.6);
        d.side = new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(worm.R * 0.3);
        d.worm = worm;
      } else {
        // Knocked away from the mouth and up by the rising body.
        // Shoved aside by the rising body: they slide and topple off, they don't fly.
        const k = 1 / Math.max(off, 1), heavy = 1 / Math.sqrt(Math.max(1, p.half / 2.5));
        const fh = Math.hypot(fwd.x, fwd.z) || 1;
        d.vel.set(dx * k, 0, dz * k).multiplyScalar(rnd(5, 12) * heavy);
        d.vel.x += (fwd.x / fh) * rnd(1, 5) * heavy; d.vel.z += (fwd.z / fh) * rnd(1, 5) * heavy;
        d.vel.y = rnd(1.5, 6) * heavy;
        d.spin.multiplyScalar(0.5 * heavy);
        if (blast) {
          // Smashed apart: thrown out and up from the middle of the machine.
          const cx = group.position.x - g.position.x, cz = group.position.z - g.position.z, cd = Math.hypot(cx, cz) || 1;
          const hb = Math.sqrt(heavy);   // big chunks still fly, just less far
          d.vel.x += (cx / cd) * rnd(10, 30) * blast * hb; d.vel.z += (cz / cd) * rnd(10, 30) * blast * hb;
          d.vel.y += rnd(10, 26) * blast * hb;
          d.spin.multiplyScalar(1 + blast);
        }
      }
      this.list.push(d);
    }

    // Burst of sand, spice and sparks as it goes.
    const P = this.world.sand, S = this.world.sparks, c = g.position;
    for (let i = 0; i < 160; i++) {
      const a = Math.random() * Math.PI * 2, sp = rnd(8, 40);
      P.emit(c.x + Math.cos(a) * 30, c.y + rnd(0, 30), c.z + Math.sin(a) * 30, Math.cos(a) * sp, rnd(10, 40), Math.sin(a) * sp,
        rnd(3, 6), 15, 60, 0.5, Math.random() < 0.4 ? spiceCol : dustCol, 0.5, -6);
    }
    for (let i = 0; i < 80; i++) S.emit(c.x + rnd(-30, 30), c.y + rnd(5, 40), c.z + rnd(-40, 40), rnd(-40, 40), rnd(10, 50), rnd(-40, 40), rnd(0.3, 0.8), 3, 1, 1, sparkCol, 1, -9.8);
  }

  update(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const d = this.list[i], o = d.group;
      d.age += dt;
      e1.set(d.spin.x * dt, d.spin.y * dt, d.spin.z * dt);
      if (!d.resting) o.quaternion.multiply(q1.setFromEuler(e1));
      let remove = false;

      // Wreckage lying on the sand: you can eat it, if it fits in your mouth.
      if (!d.swallowed && d.age > 0.6 && this.tryEat(d)) continue;

      if (d.swallowed) {
        // Pulled into the mouth, then carried down the throat with the worm.
        const w = d.worm;
        v1.copy(w.vel).normalize();
        const tgt = v2.copy(w.head).addScaledVector(v1, -d.depth).add(d.side);
        o.position.addScaledVector(w.vel, dt);
        o.position.lerp(tgt, 1 - Math.exp(-6 * dt));
        const t = Math.min(1, d.age / 0.9);
        o.scale.setScalar(Math.max(0.001, 1 - t * t * (3 - 2 * t)));
        if (d.age > 1) remove = true;
      } else if (!d.resting) {
        d.vel.y -= G * dt;
        o.position.addScaledVector(d.vel, dt);
        const gy = ground(o.position.x, o.position.z);
        if (o.position.y - d.half * 0.5 < gy) {
          if (d.vel.y < -5 && d.bounced < 1) {
            d.bounced++;
            d.vel.y = -d.vel.y * 0.28; d.vel.x *= 0.45; d.vel.z *= 0.45; d.spin.multiplyScalar(0.4);
            o.position.y = gy + d.half * 0.5;
            this.thud(o.position, gy, d.half);
          } else {
            d.resting = true; d.restY = gy + d.half * 0.35;
            o.position.y = d.restY;
            this.thud(o.position, gy, d.half);
          }
        }
      } else {
        // Settling: sinks out of sight over about a minute.
        d.sink += dt;
        const t = d.sink / SINK_TIME;
        o.position.y = d.restY - (d.half * 2.6 + 4) * t * t * (3 - 2 * t);
        if (Math.random() < dt * 3) {
          const s = d.half * 1.5;
          this.world.sand.emit(o.position.x + rnd(-s, s), d.restY - d.half * 0.3, o.position.z + rnd(-s, s), 0, 1.5, 0, 2.5, 4, 14, 0.25, dustCol, 1, 0);
        }
        if (d.sink > SINK_TIME) remove = true;
      }

      if (remove) {
        this.world.scene.remove(o);
        o.traverse((m) => m.geometry && m.geometry.dispose());
        this.list.splice(i, 1);
      }
    }
  }

  // Your worm's mouth over a piece of wreckage that fits in it (sunk no more than
  // half its depth): down it goes, for a little growth.
  tryEat(d) {
    const P = this.world.player, w = P && P.worm;
    if (!w || P.stage !== 'worm' || P.deep || d.sink > SINK_TIME * 0.5) return false;
    const o = d.group, R = w.R, fx = Math.sin(P.yaw), fz = Math.cos(P.yaw);
    const mx = w.head.x + fx * R, mz = w.head.z + fz * R;
    if (Math.hypot(o.position.x - mx, o.position.z - mz) > R * 1.4 + d.half * 0.6 + 1) return false;
    if (Math.abs(o.position.y - w.head.y) > R * 2.5 + d.half + 2) return false;
    if (d.half > R * 3 + 2) { if (!(P.bigScrapT > 0)) { P.say('That piece of wreckage is too big for your mouth. Grow, or find smaller bits.', 3); P.bigScrapT = 6; } return false; }
    d.swallowed = true; d.worm = { head: w.head, R, get vel() { return P.vel; } }; d.age = 0; d.resting = false;
    d.depth = R * rnd(0.3, 1.2); d.side = new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(R * 0.2);
    const xp = Math.max(1, Math.round(xpNeeded(w.L) / 20 * Math.min(1.5, d.half / 2) * foodK(w)));   // (was / 80: 4x more)
    P.xp += xp; this.eatenScrap = (this.eatenScrap || 0) + 1;
    P.snack = { t: 0, u: 0.04, amt: 0.12 };
    for (let i = 0; i < 10; i++) this.world.sparks.emit(o.position.x + rnd(-1, 1), o.position.y + rnd(0, 1), o.position.z + rnd(-1, 1), rnd(-6, 6), rnd(3, 10), rnd(-6, 6), rnd(0.2, 0.5), 1.5, 1, 1, sparkCol, 1, -9.8);
    P.say(`You crunched up some wreckage: +${xp} growth.`, 2);
    if (this.world.sfx) this.world.sfx.play('crunch', 0.8);
    return true;
  }

  thud(p, gy, half) {
    for (let i = 0; i < 24; i++) {
      const a = Math.random() * Math.PI * 2, sp = rnd(5, 18);
      this.world.sand.emit(p.x + Math.cos(a) * half, gy + 1, p.z + Math.sin(a) * half, Math.cos(a) * sp, rnd(4, 14), Math.sin(a) * sp, rnd(2, 4), half * 0.6, half * 2.4, 0.45, dustCol, 0.8, -4);
    }
  }
}
