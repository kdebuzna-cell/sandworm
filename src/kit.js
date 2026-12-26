// Shared materials and geometry helpers for hard-surface models.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const std = (color, roughness = 0.75, metalness = 0.25, extra = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });

export const M = {
  hull: std('#9c907f', 0.8, 0.2),            // sand-worn harvester / carrier plating
  hullDark: std('#5f574c', 0.8, 0.25),
  steel: std('#3e3b37', 0.6, 0.5),
  carrier: std('#857e72', 0.7, 0.3),
  thopter: std('#857c6c', 0.7, 0.3),
  thopterDark: std('#3d3934', 0.65, 0.4),
  wing: std('#5c574e', 0.5, 0.45, { side: THREE.DoubleSide }),
  glass: std('#2b363c', 0.08, 0.6, { emissive: new THREE.Color('#9fb6c4'), emissiveIntensity: 0.04 }),
  concrete: std('#a69a88', 0.95, 0.05),
  concreteDark: std('#6d655a', 0.95, 0.05),
  padDark: std('#4a4640', 0.9, 0.1),
  glow: new THREE.MeshBasicMaterial({ color: '#ffd08f' }),
  engine: new THREE.MeshBasicMaterial({ color: '#ffe2b8' }),
  cable: std('#1f1e1c', 0.6, 0.5),
  wingBlur: new THREE.MeshBasicMaterial({ color: '#d8cfc2', transparent: true, opacity: 0.11, side: THREE.DoubleSide, depthWrite: false }),
  hullLight: std('#b3a691', 0.85, 0.15),
  grime: std('#6e5f4d', 0.95, 0.1),         // sand-stained lower plating
  hazard: std('#b08a3a', 0.7, 0.2),
  rubber: std('#26231f', 0.95, 0.05),
  wingFrame: std('#25272a', 0.5, 0.6),
  bone: std('#d8ccb4', 0.6, 0.05),
  red: new THREE.MeshBasicMaterial({ color: '#ff5a3c' }),
  green: new THREE.MeshBasicMaterial({ color: '#7dff9a' }),
  beacon: new THREE.MeshBasicMaterial({ color: '#ffb340' }),     // blinks (see animateKit)
  blinkRed: new THREE.MeshBasicMaterial({ color: '#ff3a24' }),   // blinks (see animateKit)
};

// Shared blinking lights: warning beacons and aviation obstruction lights.
const beaconOn = new THREE.Color('#ffb340'), beaconOff = new THREE.Color('#3a2a16');
const redOn = new THREE.Color('#ff3a24'), redOff = new THREE.Color('#3a1410');
export function animateKit(t) {
  M.beacon.color.copy(Math.sin(t * 7) > 0.2 ? beaconOn : beaconOff);
  M.blinkRed.color.copy((t % 1.6) < 0.35 ? redOn : redOff);
}

// Lamps shine through the haze: seen from further off than anything else.
for (const m of [M.glow, M.engine, M.red, M.green, M.beacon, M.blinkRed]) m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <fog_fragment>', THREE.ShaderChunk.fog_fragment.replace('gl_FragColor.rgb = mix', 'fogFactor *= mix(0.45, 1.0, smoothstep(0.1, 0.4, fogColor.r)); gl_FragColor.rgb = mix')); };

// Thin rod between two points (railings, struts, legs).
const up = new THREE.Vector3(0, 1, 0), qa = new THREE.Quaternion(), ea = new THREE.Euler();
export function strut(b, mat, x0, y0, z0, x1, y1, z1, r = 0.3, seg = 5) {
  const d = new THREE.Vector3(x1 - x0, y1 - y0, z1 - z0);
  const len = d.length();
  qa.setFromUnitVectors(up, d.normalize());
  ea.setFromQuaternion(qa);
  b.add(cyl(r, r, len, seg), mat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, ea.x, ea.y, ea.z);
}

export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
export const cyl = (rt, rb, h, seg = 12) => new THREE.CylinderGeometry(rt, rb, h, seg);

// Rectangular block with chamfered vertical corners, base at y=0.
export function chamferBox(w, h, d, c) {
  const s = new THREE.Shape();
  const hw = w / 2, hd = d / 2;
  s.moveTo(-hw + c, -hd); s.lineTo(hw - c, -hd); s.lineTo(hw, -hd + c); s.lineTo(hw, hd - c);
  s.lineTo(hw - c, hd); s.lineTo(-hw + c, hd); s.lineTo(-hw, hd - c); s.lineTo(-hw, -hd + c);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false });
  g.rotateX(-Math.PI / 2);
  return g;
}

// Block with sloped (battered) walls, like brutalist bunkers. Base at y=0.
export function frustum(w, d, h, topScale = 0.7) {
  const g = new THREE.CylinderGeometry(topScale, 1, 1, 4, 1);
  g.rotateY(Math.PI / 4);
  g.translate(0, 0.5, 0);
  g.scale(w / Math.SQRT2, h, d / Math.SQRT2);
  return g;
}

const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpE = new THREE.Euler();
const tmpP = new THREE.Vector3(), tmpS = new THREE.Vector3();

// Collects static parts and merges them into one mesh per material.
export class Builder {
  constructor() { this.parts = new Map(); }

  add(geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, { smooth = false } = {}) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    if (!smooth) g.computeVertexNormals(); // non-indexed → flat faces
    tmpM.compose(tmpP.set(x, y, z), tmpQ.setFromEuler(tmpE.set(rx, ry, rz)), tmpS.set(sx, sy, sz));
    g.applyMatrix4(tmpM);
    if (!this.parts.has(mat)) this.parts.set(mat, []);
    this.parts.get(mat).push(g);
    return this;
  }

  build(parent) {
    for (const [mat, list] of this.parts) {
      const mesh = new THREE.Mesh(mergeGeometries(list), mat);
      parent.add(mesh);
    }
    this.parts.clear();
    return parent;
  }
}
