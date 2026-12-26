// Dust/spice particles, gun tracers and soft ground shadows.
import * as THREE from 'three';
import { surfaceInfo } from './terrain.js';

function radialTexture(inner, outer) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, inner); grd.addColorStop(0.45, outer); grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

// ---------------------------------------------------------------- particles
const VERT = `
  uniform float uScale;
  attribute float aSize; attribute float aAlpha; attribute vec3 aColor;
  varying float vAlpha; varying vec3 vColor; varying float vDepth;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = aSize * uScale / max(1.0, -mv.z);
    vAlpha = aAlpha; vColor = aColor; vDepth = -mv.z;
  }`;
const FRAG = `
  uniform sampler2D uTex; uniform vec3 uFogColor; uniform vec3 uTint; uniform float uFogNear; uniform float uFogFar;
  varying float vAlpha; varying vec3 vColor; varying float vDepth;
  void main() {
    float a = texture2D(uTex, gl_PointCoord).a * vAlpha;
    if (a < 0.004) discard;
    vec3 c = vColor * mix(uTint, vec3(1.0), smoothstep(0.85, 0.98, vColor.r));   // the light of the hour (fire keeps its own)
    gl_FragColor = vec4(mix(c, uFogColor, smoothstep(uFogNear, uFogFar, vDepth)), a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export class Particles {
  constructor(scene, max = 9000, additive = false) {
    this.max = max; this.count = 0;
    this.pos = new Float32Array(max * 3); this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.life = new Float32Array(max); this.maxLife = new Float32Array(max);
    this.s0 = new Float32Array(max); this.s1 = new Float32Array(max);
    this.a0 = new Float32Array(max); this.drag = new Float32Array(max); this.lift = new Float32Array(max);
    this.size = new Float32Array(max); this.alpha = new Float32Array(max);

    const g = new THREE.BufferGeometry();
    const dyn = (arr, n) => new THREE.BufferAttribute(arr, n).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.posAttr = dyn(this.pos, 3));
    g.setAttribute('aColor', this.colAttr = dyn(this.col, 3));
    g.setAttribute('aSize', this.sizeAttr = dyn(this.size, 1));
    g.setAttribute('aAlpha', this.alphaAttr = dyn(this.alpha, 1));
    g.setDrawRange(0, 0);
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTex: { value: radialTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0.5)') },
        uScale: { value: 500 },
        uTint: { value: new THREE.Color(1, 1, 1) },   // (daynight.js)
        uFogColor: { value: new THREE.Color() }, uFogNear: { value: 1000 }, uFogFar: { value: 4000 },
      },
      vertexShader: VERT, fragmentShader: FRAG,
      transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(g, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);
  }

  // size0→size1 metres over the lifetime; `lift` is upward acceleration.
  emit(x, y, z, vx, vy, vz, life, size0, size1, alpha, color, drag = 0.6, lift = 0) {
    if (this.count >= this.max) return;
    const i = this.count++;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.col[i * 3] = color.r; this.col[i * 3 + 1] = color.g; this.col[i * 3 + 2] = color.b;
    this.life[i] = 0; this.maxLife[i] = life; this.s0[i] = size0; this.s1[i] = size1;
    this.a0[i] = alpha; this.drag[i] = drag; this.lift[i] = lift;
    this.size[i] = size0; this.alpha[i] = 0;
  }

  copy(from, to) {
    for (let k = 0; k < 3; k++) {
      this.pos[to * 3 + k] = this.pos[from * 3 + k];
      this.vel[to * 3 + k] = this.vel[from * 3 + k];
      this.col[to * 3 + k] = this.col[from * 3 + k];
    }
    this.life[to] = this.life[from]; this.maxLife[to] = this.maxLife[from];
    this.s0[to] = this.s0[from]; this.s1[to] = this.s1[from]; this.a0[to] = this.a0[from];
    this.drag[to] = this.drag[from]; this.lift[to] = this.lift[from];
    this.size[to] = this.size[from]; this.alpha[to] = this.alpha[from];
  }

  update(dt, camera, fog) {
    let i = 0;
    while (i < this.count) {
      this.life[i] += dt;
      if (this.life[i] >= this.maxLife[i]) { this.copy(--this.count, i); continue; }
      const damp = Math.exp(-this.drag[i] * dt);
      const o = i * 3;
      this.vel[o] *= damp; this.vel[o + 1] = this.vel[o + 1] * damp + this.lift[i] * dt; this.vel[o + 2] *= damp;
      this.pos[o] += this.vel[o] * dt; this.pos[o + 1] += this.vel[o + 1] * dt; this.pos[o + 2] += this.vel[o + 2] * dt;
      const t = this.life[i] / this.maxLife[i];
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * Math.sqrt(t);
      this.alpha[i] = this.a0[i] * Math.min(1, t * 8) * (1 - t) * (1 - t);
      i++;
    }
    for (const a of [this.posAttr, this.colAttr, this.sizeAttr, this.alphaAttr]) {
      a.clearUpdateRanges(); a.addUpdateRange(0, this.count * a.itemSize); a.needsUpdate = true;
    }
    this.points.geometry.setDrawRange(0, this.count);
    const u = this.material.uniforms;
    u.uScale.value = window.innerHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    u.uFogColor.value.copy(fog.color); u.uFogNear.value = fog.near; u.uFogFar.value = fog.far;
  }
}

// ---------------------------------------------------------------- tracers
const Z = new THREE.Vector3(0, 0, 1);
export class Tracers {
  constructor(scene, dust, sparks) {
    this.scene = scene; this.dust = dust; this.sparks = sparks;
    this.geo = new THREE.BoxGeometry(0.6, 0.6, 16);
    this.mat = new THREE.MeshBasicMaterial({ color: '#ffd88f', transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.pool = []; this.active = [];
    this.prev = new THREE.Vector3(); this.seg = new THREE.Vector3(); this.rel = new THREE.Vector3();
    this.impactColor = new THREE.Color('#c98a55');
    this.hitColor = new THREE.Color('#ffb060');
  }

  fire(origin, dir, speed = 850) {
    const m = this.pool.pop() || new THREE.Mesh(this.geo, this.mat);
    m.position.copy(origin);
    m.quaternion.setFromUnitVectors(Z, dir);
    m.userData.vel = (m.userData.vel || new THREE.Vector3()).copy(dir).multiplyScalar(speed);
    m.userData.life = 1.6;
    this.scene.add(m);
    this.active.push(m);
  }

  update(dt, threats) {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const m = this.active[i], v = m.userData.vel;
      this.prev.copy(m.position);
      m.position.addScaledVector(v, dt);
      m.userData.life -= dt;
      let dead = m.userData.life <= 0;

      // Hit test: closest point on this frame's path to each threat.
      if (!dead) {
        this.seg.subVectors(m.position, this.prev);
        const len2 = this.seg.lengthSq();
        for (const t of threats) {
          if (!t.alive) continue;
          this.rel.subVectors(t.pos, this.prev);
          const k = len2 > 0 ? THREE.MathUtils.clamp(this.rel.dot(this.seg) / len2, 0, 1) : 0;
          this.rel.copy(this.prev).addScaledVector(this.seg, k);
          if (this.rel.distanceTo(t.pos) < t.radius) {
            t.damage(2.2);
            for (let p = 0; p < 4; p++) this.sparks.emit(this.rel.x, this.rel.y + 2, this.rel.z, (Math.random() - 0.5) * 30, 10 + Math.random() * 20, (Math.random() - 0.5) * 30, 0.35, 3, 1, 0.9, this.hitColor, 2);
            this.dust.emit(this.rel.x, this.rel.y + 3, this.rel.z, 0, 6, 0, 2.5, 8, 26, 0.45, this.impactColor, 1.2);
            dead = true;
            break;
          }
        }
      }
      if (!dead) {
        const ground = surfaceInfo(m.position.x, m.position.z).surface;
        if (m.position.y <= ground) {
          this.dust.emit(m.position.x, ground + 2, m.position.z, (Math.random() - 0.5) * 6, 8, (Math.random() - 0.5) * 6, 2.2, 5, 20, 0.5, this.impactColor, 1.5);
          dead = true;
        }
      }
      if (dead) {
        this.scene.remove(m);
        this.pool.push(m);
        this.active.splice(i, 1);
      }
    }
  }
}

// ---------------------------------------------------------------- shadows
// Soft dark discs under aircraft; fade and spread with height.
export class Shadows {
  constructor(scene) {
    this.scene = scene;
    this.tex = radialTexture('rgba(0,0,0,1)', 'rgba(0,0,0,0.6)');
    this.geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.list = [];
  }
  add(object, radius, strength = 0.55) {
    const mat = new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
    const mesh = new THREE.Mesh(this.geo, mat);
    mesh.renderOrder = 2;
    this.scene.add(mesh);
    const s = { object, radius, strength, mesh };
    this.list.push(s);
    return s;
  }
  remove(s) {
    this.scene.remove(s.mesh);
    s.mesh.material.dispose();
    this.list.splice(this.list.indexOf(s), 1);
  }
  update() {
    for (const s of this.list) {
      if (!(s.mesh.visible = s.object.visible)) continue;
      const p = s.object.position;
      const ground = surfaceInfo(p.x, p.z).surface;
      const h = Math.max(0, p.y - ground);
      s.mesh.position.set(p.x, ground + 0.8, p.z);
      const r = s.radius * 2 * (1 + h / 900);
      s.mesh.scale.set(r, 1, r * 1.1);
      s.mesh.rotation.y = s.object.rotation.y;
      s.mesh.material.opacity = s.strength * THREE.MathUtils.clamp(1 - h / 900, 0.12, 1);
    }
  }
}
