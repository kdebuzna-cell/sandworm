// Small helpers shared by many files.
import * as THREE from 'three';

export const rnd = (a, b) => a + Math.random() * (b - a);
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const angleTo = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));   // the shortest turn from a to b
export const r2 = (v) => Math.round(v * 100) / 100;
export const compass = (dx, dz) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360 / 45) % 8];   // as on the map (north = −z)
export const far = (d) => (d >= 1000 ? (d / 1000).toFixed(1) + ' km' : Math.round(d) + ' m');
export const esc = (t) => String(t || '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const tally = (P, k, n = 1) => { const s = P.stats || (P.stats = {}); s[k] = (s[k] || 0) + n; };   // life record (main.js cards)

// A worm's body (worms.js, player.js): a tube of `rings` rings of `rad` + 1 points…
export function tubeGeo(rings, rad, pos, nor, col, uv) {
  const g = new THREE.BufferGeometry(), idx = [];
  for (let i = 0; i < rings - 1; i++) for (let j = 0; j < rad; j++) {
    const a = i * (rad + 1) + j, b = a + rad + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  g.setIndex(idx);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}
// …wrapped round its spine every frame. bulge: { u, amt }, a swallowed worm:
// a lump travelling down the body, swelling it and pushing that part up out of the sand.
const circles = {}, T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3();
export function wrapTube(w, rad, yaw, eps, bulge) {
  const sp = w.spine, n = sp.length, { bpos, bnor, rough, tilt } = w;
  const ring = circles[rad] || (circles[rad] = Array.from({ length: rad + 1 }, (_, j) => { const a = (j / rad) * Math.PI * 2; return [Math.cos(a), Math.sin(a)]; }));
  N.set(0, 1, 0);
  for (let i = 0, kk = 0, k = 0; i < n; i++) {
    T.subVectors(sp[Math.max(i - 1, 0)], sp[Math.min(i + 1, n - 1)]);
    if (T.lengthSq() < eps) T.set(Math.sin(yaw), 0, Math.cos(yaw)); else T.normalize();
    N.addScaledVector(T, -N.dot(T));
    if (N.lengthSq() < 1e-6) N.set(1, 0, 0).addScaledVector(T, -T.x);
    N.normalize();
    B.crossVectors(T, N);
    const { x: Nx, y: Ny, z: Nz } = N, { x: Bx, y: By, z: Bz } = B, p = sp[i];
    let r = w.rad[i], y = p.y;
    if (bulge && bulge.amt > 0) {
      const b = bulge.amt * Math.exp(-((((i / (n - 1)) - bulge.u) / 0.07) ** 2));
      y += r * b * 0.9; r *= 1 + b;
    }
    for (let j = 0; j <= rad; j++, kk++, k += 3) {
      const c = ring[j][0], s = ring[j][1], rr = r * rough[kk], tl = tilt[kk];
      const nx = c * Nx + s * Bx, ny = c * Ny + s * By, nz = c * Nz + s * Bz;
      bpos[k] = p.x + nx * rr; bpos[k + 1] = y + ny * rr; bpos[k + 2] = p.z + nz * rr;
      // the ridge's flanks face a little sideways, so light picks it out
      const mx = nx + tl * (c * Bx - s * Nx), my = ny + tl * (c * By - s * Ny), mz = nz + tl * (c * Bz - s * Nz);
      const ml = 1 / Math.sqrt(mx * mx + my * my + mz * mz);
      bnor[k] = mx * ml; bnor[k + 1] = my * ml; bnor[k + 2] = mz * ml;
    }
  }
  w.geo.attributes.position.needsUpdate = true;
  w.geo.attributes.normal.needsUpdate = true;
}

// People and vehicles: geometry pieces painted one colour each, merged into one mesh, all in one material.
export const folkMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.05, flatShading: true, side: THREE.DoubleSide });   // double-sided: the hood and robe are open
const tm = new THREE.Matrix4(), tq = new THREE.Quaternion(), te = new THREE.Euler(), tp = new THREE.Vector3(), ts = new THREE.Vector3();
export function paint(list, geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const n of Object.keys(g.attributes)) if (n !== 'position' && n !== 'normal') g.deleteAttribute(n);
  g.applyMatrix4(tm.compose(tp.set(x, y, z), tq.setFromEuler(te.set(rx, ry, rz)), ts.set(sx, sy, sz)));
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  list.push(g);
}
// A person's legs and arms, bending at knee and elbow: hung on `root` and `upper` (index 0: the left, -x).
export function limbs(root, upper, leg, arm, [hipX, hipY, knee], [armX, armY, elbow]) {
  const hang = (on, x, y, a, b, drop) => {
    const top = new THREE.Group(), low = new THREE.Group();
    top.position.set(x, y, 0); low.position.y = -drop;
    top.add(new THREE.Mesh(a, folkMat), low); low.add(new THREE.Mesh(b, folkMat)); on.add(top);
    return [top, low];
  };
  return {
    legs: [-1, 1].map((s) => { const [hip, k] = hang(root, s * hipX, hipY, leg.thigh, leg.shin, knee); return { hip, knee: k }; }),
    arms: [-1, 1].map((s) => { const [sh, el] = hang(upper, s * armX, armY - hipY, arm.upper, arm.fore, elbow); return { sh, el }; }),
  };
}
