// Sand plankton around the player, and the mineral grains they eat.
//
// Only the plankton near the player exist as objects; they are scattered by
// the hidden plankton map (more where it's rich, none on rock) and recycled to
// the far side of the circle as the player moves. Three kinds:
//   larva  – worm larvae, like you (amber grubs)
//   sun    – sun-basking discs that stay plankton for life
//   spiny  – mineral grazers that stay plankton for life
import * as THREE from 'three';
import { surfaceInfo } from './terrain.js';
import { plankton, minerals, food, graze, groundAt } from './ecology.js';
import { larvaGeometry, sunPlanktonGeometry, sunPlanktonMaterial, mineralEaterGeometry, grainGeometry, critterMaterial } from './critters.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), p3 = new THREE.Vector3();
// Sun plankton lean their discs toward the sun (same sun as the scene light).
const SUN = new THREE.Vector3(-0.55, 0.42, 0.72).normalize();
const qLean = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(SUN.z, 0, -SUN.x).normalize(), 0.3);

const KINDS = [
  { name: 'larva', n: 420, size: [0.02, 0.25], speed: [0.04, 0.12], geo: larvaGeometry, mat: () => critterMaterial('#ff9a4a', 0.12), share: 0.35 },
  { name: 'sun', n: 520, size: [0.1, 0.17], speed: [0, 0.02], geo: sunPlanktonGeometry, mat: sunPlanktonMaterial, share: 0.4 },
  { name: 'spiny', n: 360, size: [0.06, 0.1], speed: [0.02, 0.06], geo: mineralEaterGeometry, mat: () => critterMaterial('#000000', 0), share: 0.25 },
];

const slideV = { x: 0, z: 0 };
export class PlanktonSwarm {
  constructor(scene) {
    this.scene = scene;
    this.kinds = KINDS.map((k) => {
      const geo = k.geo();
      if (k.name === 'sun') { geo.setAttribute('aFold', new THREE.InstancedBufferAttribute(new Float32Array(k.n), 1)); geo.attributes.aFold.setUsage(THREE.DynamicDrawUsage); }
      const mesh = new THREE.InstancedMesh(geo, k.mat(), k.n);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      scene.add(mesh);
      const items = Array.from({ length: k.n }, () => ({ live: false, x: 0, z: 0, y: 0, yaw: 0, speed: 0, size: 0, ph: Math.random() * 6.28, sink: 0, fold: 0 }));
      const c = new THREE.Color();
      for (let i = 0; i < k.n; i++) mesh.setColorAt(i, c.setHSL(0, 0, rnd(0.8, 1.15)));
      return { ...k, mesh, items };
    });
    this.radius = 14;
    this.cx = 0; this.cz = 0;
    this.started = false;
    this.visible = true;
    this.extra = [];      // other prey the hunters can see (the player)
    this.toucher = null;  // { x, z, size }: whatever the sun plankton shy away from
  }

  // Try to place plankton `it` somewhere in the ring rMin..rMax around the centre.
  spawn(k, it, rMin, rMax) {
    for (let t = 0; t < 3; t++) {
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(rnd(rMin * rMin, rMax * rMax));
      const x = this.cx + Math.cos(a) * r, z = this.cz + Math.sin(a) * r;
      const info = surfaceInfo(x, z);
      const dens = k.name === 'spiny' ? minerals(x, z, info) * 0.8 : food(x, z, info);
      if (Math.random() < dens * dens * 1.1) {
        it.live = true; it.x = x; it.z = z; it.yaw = Math.random() * 6.28;
        it.size = rnd(k.size[0], k.size[1]); it.speed = rnd(k.speed[0], k.speed[1]);
        it.sink = Math.random() < 0.3 ? rnd(0.3, 0.9) : 0;     // some are partly buried
        return true;
      }
    }
    it.live = false;
    return false;
  }

  setCentre(x, z, radius) {
    this.cx = x; this.cz = z; this.radius = radius;
    if (!this.started) {
      this.started = true;
      for (const k of this.kinds) for (const it of k.items) this.spawn(k, it, 0, radius);
    }
  }

  update(dt, t) {
    const R = this.radius;
    let budget = 120;
    const ex = this.toucher;
    for (const k of this.kinds) {
      const { mesh, items } = k;
      const fold = k.mesh.geometry.attributes.aFold;
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const dx = it.x - this.cx, dz = it.z - this.cz;
        if (!it.live || dx * dx + dz * dz > R * R) {
          if (budget > 0) { budget--; this.spawn(k, it, it.live ? R * 0.75 : R * 0.2, R); }
          if (!it.live) { m4.makeScale(0, 0, 0); mesh.setMatrixAt(i, m4); continue; }
        }
        // Drift and wriggle.
        it.ph += dt * (2 + it.speed * 30);
        it.yaw += Math.sin(it.ph * 0.37 + i) * dt * 0.8;
        it.x += Math.sin(it.yaw) * it.speed * dt; it.z += Math.cos(it.yaw) * it.speed * dt;
        // Down the slope of a pit, to heap up at the bottom.
        const sl = this.pits && this.pits.slide(it.x, it.z, it.size, dt, slideV);
        if (sl) { it.x += sl.x; it.z += sl.z; }
        const g = groundAt(it.x, it.z);
        it.y = g + it.size * (k.name === 'sun' ? 0.02 : 0.08) - it.sink * it.size * 0.4 * (0.6 + 0.4 * Math.sin(it.ph * 0.2));
        const wig = k.name === 'larva' ? Math.sin(it.ph * 3) * 0.35 : k.name === 'sun' ? 0 : Math.sin(it.ph) * 0.2;
        e.set(k.name === 'sun' ? Math.sin(it.ph * 0.5) * 0.08 : 0, it.yaw + wig, k.name === 'spiny' ? it.ph * 0.3 : 0);
        q.setFromEuler(e);
        if (fold) {
          // Shut when something big is close (you, or a passing worm's head), reopen slowly.
          let shut = false;
          if (ex) { const r = 0.25 + (ex.size || 0.3) * 1.5; const fx = it.x - ex.x, fz = it.z - ex.z; shut = fx * fx + fz * fz < r * r; }
          it.fold += ((shut ? 1 : 0) - it.fold) * Math.min(1, dt * (shut ? 6 : 0.8));
          fold.array[i] = it.fold;
          q.premultiply(qLean);
        }
        const s = this.visible ? it.size : 0;
        m4.compose(p3.set(it.x, it.y, it.z), q, sc.set(s, s, s));
        mesh.setMatrixAt(i, m4);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (fold) fold.needsUpdate = true;
    }
  }

  // Nearest live plankton within maxR of (x, z) (any kind).
  nearest(x, z, maxR) {
    let best = null, bd = maxR * maxR;
    for (const it of this.extra) {
      if (!it.live) continue;
      const d = (it.x - x) ** 2 + (it.z - z) ** 2;
      if (d < bd) { bd = d; best = it; }
    }
    for (const k of this.kinds) for (const it of k.items) {
      if (!it.live) continue;
      const d = (it.x - x) ** 2 + (it.z - z) ** 2;
      if (d < bd) { bd = d; best = it; }
    }
    return best;
  }

  // Eat every plankton within r of (x, z). Returns how many, and calls
  // onEat(item) for each so the eater can show it being swallowed.
  eat(x, z, r, onEat) {
    let n = 0;
    for (const k of this.kinds) for (const it of k.items) {
      if (!it.live) continue;
      if ((it.x - x) ** 2 + (it.z - z) ** 2 < r * r) {
        if (onEat) onEat(it, k.name);
        it.live = false; n++;
      }
    }
    if (n) graze(x, z, Math.max(r, 3), 0.02 * n);
    return n;
  }

  count() { let n = 0; for (const k of this.kinds) for (const it of k.items) if (it.live) n++; return n; }
}

// ---------------------------------------------------------------- mineral grains
const GRAIN_COLORS = ['#f4efe4', '#f4efe4', '#c8492c', '#e8c547', '#5fb3a6', '#9a8f86'].map((c) => new THREE.Color(c));
export class Grains {
  constructor(scene, n = 520) {
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2, metalness: 0.3, emissive: '#ffffff', emissiveIntensity: 0.08 });
    this.mesh = new THREE.InstancedMesh(grainGeometry(), this.mat, n);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.items = Array.from({ length: n }, (_, i) => {
      this.mesh.setColorAt(i, GRAIN_COLORS[i % GRAIN_COLORS.length]);
      return { live: false, x: 0, z: 0, y: 0, size: 0, rot: Math.random() * 6, value: 1, pull: 0 };
    });
    this.radius = 9; this.cx = 0; this.cz = 0; this.active = false;
  }

  spawn(it, rMin, rMax) {
    for (let t = 0; t < 3; t++) {
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(rnd(rMin * rMin, rMax * rMax));
      const x = this.cx + Math.cos(a) * r, z = this.cz + Math.sin(a) * r;
      const m = minerals(x, z);
      if (Math.random() < m * m * 1.2) {
        it.live = true; it.x = x; it.z = z; it.size = rnd(0.02, 0.05) * (0.8 + 0.5 * m); it.value = 0.6 + m; it.pull = 0;
        it.y = groundAt(x, z) + it.size * 0.2;
        return;
      }
    }
    it.live = false;
  }

  update(dt, cx, cz, active) {
    this.cx = cx; this.cz = cz;
    if (active !== this.active) {
      this.active = active; this.mesh.visible = active;
      if (active) for (const it of this.items) this.spawn(it, 0, this.radius);
    }
    if (!active) return;
    let budget = 60;
    const R = this.radius;
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      if (!it.live || (it.x - cx) ** 2 + (it.z - cz) ** 2 > R * R) {
        if (budget-- > 0) this.spawn(it, it.live ? R * 0.7 : R * 0.15, R);
        if (!it.live) { m4.makeScale(0, 0, 0); this.mesh.setMatrixAt(i, m4); continue; }
      }
      it.rot += dt * 0.6;
      e.set(0.5, it.rot, 0.3); q.setFromEuler(e);
      m4.compose(p3.set(it.x, it.y, it.z), q, sc.set(it.size, it.size, it.size));
      this.mesh.setMatrixAt(i, m4);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  // Grains within `pull` metres drift toward (x, z); those within `reach` are eaten.
  feed(x, z, reach, pullR, dt, onEat) {
    let gained = 0;
    for (const it of this.items) {
      if (!it.live) continue;
      const dx = x - it.x, dz = z - it.z, d = Math.hypot(dx, dz);
      if (d < reach) { gained += it.value; it.live = false; if (onEat) onEat(it); continue; }
      if (d < pullR) {
        const k = Math.min(1, (0.35 * dt * (pullR - d)) / d);
        it.x += dx * k; it.z += dz * k; it.y = groundAt(it.x, it.z) + it.size * 0.2;
      }
    }
    return gained;
  }
}
