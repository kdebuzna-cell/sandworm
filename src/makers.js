// Wild sandlings living in groups around the player.
//
// A group drifts toward richer sand; its members swim around the group,
// dart at plankton and eat them, dip in and out of the sand, and now and then
// the whole group settles on a water pocket to soak it up.
import * as THREE from 'three';
import { surfaceInfo } from './terrain.js';
import { food, pocketsNear, groundAt, groundNormal } from './ecology.js';
import { makerGeometry, makerMaterial } from './critters.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const angleTo = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), qy = new THREE.Quaternion(), sc = new THREE.Vector3(), p3 = new THREE.Vector3(), n3 = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const dust = new THREE.Color('#c99a6c');
const slideV = { x: 0, z: 0 };

export const MAKER_GEO = makerGeometry();
export const MAKER_MAT = makerMaterial();

// An instanced mesh of sandlings with a per-instance ripple phase.
export function makerMesh(n) {
  const mesh = new THREE.InstancedMesh(MAKER_GEO, MAKER_MAT, n);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.geometry = MAKER_GEO.clone();
  const ph = new THREE.InstancedBufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage);
  mesh.geometry.setAttribute('aPhase', ph);
  mesh.frustumCulled = false;
  mesh.count = 0;
  return mesh;
}

// Pose a maker lying on the sand, following its slope.
export function poseMaker(mesh, i, x, y, z, yaw, size, len = size, high = size) {
  groundNormal(x, z, n3);
  q.setFromUnitVectors(UP, n3);
  qy.setFromAxisAngle(UP, yaw);
  q.multiply(qy);
  m4.compose(p3.set(x, y, z), q, sc.set(size, high, len));
  mesh.setMatrixAt(i, m4);
}

const MAX = 180;
export class MakerFlocks {
  constructor(world) {
    this.world = world;
    this.mesh = makerMesh(MAX);
    world.scene.add(this.mesh);
    this.groups = [];
    this.timer = 0;
  }

  get members() { const out = []; for (const g of this.groups) out.push(...g.members); return out; }

  spawnGroup(cx, cz, rMin, rMax) {
    for (let t = 0; t < 25; t++) {
      const a = Math.random() * Math.PI * 2, r = rnd(rMin, rMax);
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      const info = surfaceInfo(x, z);
      if (info.rock || info.depth < 4 || food(x, z, info) < 0.3) continue;
      const n = 4 + Math.floor(Math.random() * 9);
      const g = { x, z, yaw: Math.random() * 6.28, speed: rnd(0.3, 0.7), members: [], pocket: null, soak: 0, timer: rnd(10, 30) };
      for (let i = 0; i < n; i++) {
        const oa = Math.random() * 6.28, or = rnd(0.5, 2.5 + n * 0.25);
        g.members.push({
          x: x + Math.cos(oa) * or, z: z + Math.sin(oa) * or, y: 0, yaw: Math.random() * 6.28, speed: 0,
          size: rnd(0.28, 0.55), ph: Math.random() * 100, offA: oa, offR: or, target: null, dip: 0, dipT: rnd(2, 12), group: g,
        });
      }
      this.groups.push(g);
      return g;
    }
    return null;
  }

  update(dt, view, swarm, keepR = 260) {
    // Keep a handful of groups around the player.
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = 1.5;
      for (let i = this.groups.length - 1; i >= 0; i--) {
        if (Math.hypot(this.groups[i].x - view.x, this.groups[i].z - view.z) > keepR * 1.6) this.groups.splice(i, 1);
      }
      let total = 0; for (const g of this.groups) total += g.members.length;
      if (this.groups.length < 8 && total < MAX - 14) this.spawnGroup(view.x, view.z, this.groups.length < 3 ? 15 : keepR * 0.5, keepR);
    }

    const P = this.world.sand;
    let n = 0;
    const phase = this.mesh.geometry.attributes.aPhase;
    for (const g of this.groups) {
      // Group: drift toward richer sand, or settle on a nearby water pocket.
      g.timer -= dt;
      if (g.timer <= 0) {
        g.timer = rnd(8, 20);
        if (!g.pocket && Math.random() < 0.35) {
          const ps = pocketsNear(g.x, g.z, 90).filter((p) => p.water > 0.45);
          if (ps.length) { g.pocket = ps[0]; g.soak = rnd(40, 90); }
        }
        if (!g.pocket) {
          let best = g.yaw, bf = -1;
          for (let k = 0; k < 5; k++) {
            const a = g.yaw + (k - 2) * 0.7, x = g.x + Math.sin(a) * 25, z = g.z + Math.cos(a) * 25;
            const info = surfaceInfo(x, z);
            const f = info.rock || info.depth < 4 ? -1 : food(x, z, info) + Math.random() * 0.15;
            if (f > bf) { bf = f; best = a; }
          }
          g.yaw = best;
        }
      }
      if (g.scare > 0) {
        // Scattered by a hungry worm: the group's gathering place runs from it too.
        g.scare -= dt;
        const ax = g.x - g.fromX, az = g.z - g.fromZ, ad = Math.hypot(ax, az) || 1;
        const nx = g.x + (ax / ad) * 3 * dt, nz = g.z + (az / ad) * 3 * dt, info = surfaceInfo(nx, nz);
        if (!info.rock && info.depth >= 3) { g.x = nx; g.z = nz; }
        g.yaw = Math.atan2(ax, az);
      } else if (g.pocket) {
        const dx = g.pocket.x - g.x, dz = g.pocket.z - g.z, d = Math.hypot(dx, dz);
        if (d > 1) { g.x += (dx / d) * Math.min(d, 0.9 * dt); g.z += (dz / d) * Math.min(d, 0.9 * dt); }
        else {
          g.soak -= dt;
          g.pocket.water = Math.max(0.4, g.pocket.water - dt * 0.0015 * g.members.length);
          g.pocket.sealedT = 1;
          if (g.soak <= 0) { g.pocket = null; g.yaw += Math.PI; }
        }
      } else {
        const nx = g.x + Math.sin(g.yaw) * g.speed * dt, nz = g.z + Math.cos(g.yaw) * g.speed * dt;
        const info = surfaceInfo(nx, nz);
        if (info.rock || info.depth < 3) g.yaw += Math.PI * 0.6; else { g.x = nx; g.z = nz; }
      }

      // At a pocket the group spreads into a ring round its rim and the makers stretch
      // out edge to edge: a living membrane that walls the water off from the sand.
      const sealing = g.pocket && Math.hypot(g.pocket.x - g.x, g.pocket.z - g.z) < 2;
      const nm = g.members.length;
      const ringR = sealing ? Math.min(g.pocket.r, (nm * 2.4) / (2 * Math.PI)) : 0;   // as wide a ring as the group can close
      const sealLen = sealing ? Math.min(2.8, (2 * Math.PI * ringR) / nm * 1.15) : 0;
      for (let mi = 0; mi < nm; mi++) {
        const m = g.members[mi];
        // Member: stay near its place in the group, dart at plankton close by.
        let wantYaw, want = 0.35;
        m.seal = clamp((m.seal || 0) + (sealing ? 0.25 : -0.5) * dt, 0, 1);
        const sa = (mi / nm) * Math.PI * 2;
        const hx = sealing ? g.pocket.x + Math.cos(sa) * ringR : g.x + Math.cos(m.offA + Math.sin(m.ph * 0.05) * 0.5) * m.offR;
        const hz = sealing ? g.pocket.z + Math.sin(sa) * ringR : g.z + Math.sin(m.offA + Math.sin(m.ph * 0.05) * 0.5) * m.offR;
        if (m.target && (sealing || !m.target.live || Math.hypot(m.target.x - m.x, m.target.z - m.z) > 3.5)) m.target = null;
        if (!m.target && !sealing && swarm && Math.random() < dt * 1.5) m.target = swarm.nearest(m.x, m.z, 2.5);
        let fast = false;
        if (m.scare > 0) {
          // Scurry away from the worm, each on its own line, as fast as it can go.
          m.scare -= dt; m.target = null; fast = true;
          wantYaw = Math.atan2(m.x - g.fromX, m.z - g.fromZ) + m.fleeA;
          want = m.fleeV;
          m.dipGoal = 0;
          if (P && Math.random() < dt * 14) P.emit(m.x, groundAt(m.x, m.z) + 0.02, m.z, -Math.sin(m.yaw) * 0.6, rnd(0.2, 0.5), -Math.cos(m.yaw) * 0.6, rnd(0.4, 0.8), m.size * 0.15, m.size * 0.6, 0.5, dust, 2, -1.5);
        } else if (sealing && Math.hypot(hx - m.x, hz - m.z) < 0.4) {
          // In place: face along the rim and hold still.
          wantYaw = Math.atan2(-Math.sin(sa), Math.cos(sa)); want = 0;
          m.dipGoal = 0;
        } else if (m.target) {
          wantYaw = Math.atan2(m.target.x - m.x, m.target.z - m.z); want = 1.2;
          if (Math.hypot(m.target.x - m.x, m.target.z - m.z) < m.size * 0.45) {
            swarm.eat(m.target.x, m.target.z, 0.05);
            m.target = null;
          }
        } else {
          const d = Math.hypot(hx - m.x, hz - m.z);
          wantYaw = Math.atan2(hx - m.x, hz - m.z);
          want = clamp(d * 0.4, 0, 0.9);
        }
        // Keep apart from neighbours (not while linked into a seal).
        if (m.seal < 0.3) for (const o of g.members) {
          if (o === m) continue;
          const dx = m.x - o.x, dz = m.z - o.z, d2 = dx * dx + dz * dz, min = (m.size + o.size) * 0.5;
          if (d2 < min * min && d2 > 1e-6) { const d = Math.sqrt(d2); m.x += (dx / d) * (min - d) * 0.5; m.z += (dz / d) * (min - d) * 0.5; }
        }
        m.yaw += clamp(angleTo(m.yaw, wantYaw), -(fast ? 7 : 2.5) * dt, (fast ? 7 : 2.5) * dt);
        m.speed += clamp(want - m.speed, -(fast ? 10 : 2) * dt, (fast ? 10 : 2) * dt);
        const nx = m.x + Math.sin(m.yaw) * m.speed * dt, nz = m.z + Math.cos(m.yaw) * m.speed * dt;
        const info = surfaceInfo(nx, nz);
        if (info.rock || info.depth < 1.5) { m.yaw += 2 * dt * 3; m.speed *= 0.5; if (fast) m.fleeA = -m.fleeA; } else { m.x = nx; m.z = nz; }
        // In a pit, the loose slope carries it down toward the bottom.
        const sl = this.world.pits && this.world.pits.slide(m.x, m.z, m.size, dt, slideV);
        if (sl) { m.x += sl.x; m.z += sl.z; }
        m.ph += dt * (1.5 + Math.min(m.speed, 1.2) * 9) + (fast ? dt * 8 : 0);

        // Now and then slip under the sand for a while.
        m.dipT -= dt;
        if (m.dipT <= 0 && !sealing && !fast) {
          m.dipT = rnd(4, 14);
          const was = m.dip > 0.5;
          m.dipGoal = was ? 0 : (Math.random() < 0.4 ? 1 : 0);
          if (m.dipGoal !== (was ? 1 : 0) && P) {
            for (let k = 0; k < 8; k++) P.emit(m.x + rnd(-0.2, 0.2) * m.size, groundAt(m.x, m.z) + 0.02, m.z + rnd(-0.2, 0.2) * m.size, rnd(-0.3, 0.3), rnd(0.2, 0.6), rnd(-0.3, 0.3), rnd(0.6, 1.2), m.size * 0.15, m.size * 0.5, 0.5, dust, 2, -1.5);
          }
        }
        m.dip += clamp((m.dipGoal || 0) - m.dip, -0.6 * dt, 0.6 * dt);
        m.y = groundAt(m.x, m.z) + 0.004 - m.dip * m.size * 0.16;

        if (n < MAX) {
          const vis = Math.hypot(m.x - view.x, m.z - view.z) < 140;
          // Linked into a seal: stretched long along the rim, a little wider, but still thin.
          const len = m.size + (Math.max(m.size, sealLen || m.size) - m.size) * m.seal;
          const wid = m.size * (1 + 2.2 * m.seal), high = m.size * (1 + 0.4 * m.seal);
          poseMaker(this.mesh, n, m.x, m.y, m.z, m.yaw, vis ? wid : 0, len, high);
          phase.array[n] = m.ph;
          n++;
        }
      }
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    phase.needsUpdate = true;
  }

  // A worm that can eat them startles every sandling within r of (x, z):
  // they scatter away from it for a few seconds, and their group moves off.
  scare(x, z, r, t = 4) {
    for (const g of this.groups) {
      let hit = false;
      for (const m of g.members) {
        if (Math.hypot(m.x - x, m.z - z) > r) continue;
        hit = true;
        if (!(m.scare > 0)) { m.fleeA = rnd(-0.7, 0.7); m.fleeV = rnd(2.8, 3.6); }
        m.scare = Math.max(m.scare || 0, t * rnd(0.8, 1.2));
      }
      if (hit) {
        g.scare = Math.max(g.scare || 0, t + 2); g.fromX = x; g.fromZ = z; g.pocket = null;
      }
    }
  }

  // The sandling (if any) whose body is within r of (x, z): taken out of its
  // group, for a worm to eat. Returns it, or null.
  takeAt(x, z, r, ok = null) {
    for (let gi = 0; gi < this.groups.length; gi++) {
      const g = this.groups[gi];
      for (let i = 0; i < g.members.length; i++) {
        const m = g.members[i];
        if (Math.hypot(m.x - x, m.z - z) > r + m.size * 0.4 || (ok && !ok(m))) continue;
        g.members.splice(i, 1);
        if (!g.members.length) this.groups.splice(gi, 1);
        return m;
      }
    }
    return null;
  }

  // Any wild maker within r of (x, z) not buried? (They hunt surface plankton.)
  hunterNear(x, z, r) {
    for (const g of this.groups) for (const m of g.members) {
      if (m.dip < 0.5 && Math.hypot(m.x - x, m.z - z) < r + m.size * 0.4) return m;
    }
    return null;
  }
}
