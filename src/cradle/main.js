// Cradle of Dust: old, green Arakkis, 8 km of jungle. You are a sandling: wall
// off its waters one by one, and the jungle round them dries into desert.
// (Its own page: the deep desert doesn't load any of this.)
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { critterTime } from '../critters.js';
import { rnd, clamp, angleTo } from '../util.js';
import { U, SIZE, MID, START, waters, trails, soil, rimDist, rimWater, nearestWater, groundAt, dryAt, moveWindow, touchDry, inside, ss } from './land.js';
import { ray, dot, broad } from './textures.js';
import { groundMaterial } from './materials.js';
import { Jungle } from './plants.js';
import { Waters, Friends, Herd, waterLift } from './pond.js';
import { Ground } from './ground.js';

const $ = (id) => document.getElementById(id);
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(55, 1, 0.06, 600);

// ---------- light and air: soft green shade now, hard orange desert later ----------
const AIR = { green: new THREE.Color('#a9c49a'), dust: new THREE.Color('#e0a27c'), sunG: new THREE.Color('#fff1cf'), sunD: new THREE.Color('#ffe2bd'), topG: new THREE.Color('#4d93d6'), topD: new THREE.Color('#c98d63'), skyG: new THREE.Color('#f3f4d8'), skyD: new THREE.Color('#ffc9a0'), gndG: new THREE.Color('#7f8f3c'), gndD: new THREE.Color('#9a4e24') };
scene.fog = new THREE.FogExp2(AIR.green.clone(), 0.0095);
const sun = new THREE.DirectionalLight(AIR.sunG.clone(), 6), sunDir = new THREE.Vector3(0.5, 0.78, 0.3).normalize(), hemi = new THREE.HemisphereLight(AIR.skyG.clone(), AIR.gndG.clone(), 1.9);
sun.castShadow = true; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.035; sun.shadow.radius = 2;
Object.assign(sun.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 1, far: 190 });
scene.add(sun, sun.target, hemi);
const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { a: { value: scene.fog.color }, b: { value: AIR.topG.clone() }, t: U.uTime, s: { value: sunDir } },
  vertexShader: 'varying vec3 d; void main() { d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `varying vec3 d; uniform vec3 a, b, s; uniform float t;
    float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); } float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
    void main() { vec3 v = normalize(d); vec3 c = mix(a, b, smoothstep(0.02, 0.5, v.y)); vec2 p = v.xz / max(v.y + 0.15, 0.1) * 1.6 + t * 0.008; float k = n(p) * 0.5 + n(p * 2.3) * 0.28 + n(p * 5.1) * 0.15;
      c = mix(c, vec3(1.0), smoothstep(0.48, 0.75, k) * 0.75 * smoothstep(0.05, 0.3, v.y)); float q = max(dot(v, s), 0.0); c += vec3(1.0, 0.85, 0.6) * (pow(q, 900.0) * 12.0 + pow(q, 24.0) * 0.25); gl_FragColor = vec4(c, 1.0); }` }));
sky.frustumCulled = false; scene.add(sky);

// ---------- ground, plants and water ----------
const cube = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), eye = new THREE.CubeCamera(0.3, 500, cube);
const groundM = groundMaterial(), ground = new Ground(scene, groundM), jungle = new Jungle(scene), pond = new Waters(scene, cube.texture);

// ---------- sunbeams, drifting pollen, falling leaves and dust ----------
const beams = new THREE.Group();
{
  const mat = new THREE.MeshBasicMaterial({ map: ray, color: '#fff0c0', transparent: true, opacity: 0.075, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }), g = new THREE.PlaneGeometry(1, 1); g.translate(0, 0.5, 0);
  for (let i = 0; i < 40; i++) { const b = new THREE.Mesh(g, mat); b.position.y = -999; b.scale.set(rnd(0.7, 2.6), rnd(15, 22), 1); b.renderOrder = 5; beams.add(b); }
  scene.add(beams); beams.userData.m = mat;
}
const NM = 900, motes = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ size: 0.045, map: dot, transparent: true, opacity: 0.55, color: '#fff3c4', depthWrite: false, sizeAttenuation: true })), mp = new Float32Array(NM * 3);
for (let i = 0; i < NM; i++) { mp[i * 3] = rnd(-16, 16); mp[i * 3 + 1] = rnd(0, 7); mp[i * 3 + 2] = rnd(-16, 16); }
motes.geometry.setAttribute('position', new THREE.BufferAttribute(mp, 3)); motes.frustumCulled = false; scene.add(motes);
const NL = 260, leafM = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.13, 0.2), new THREE.MeshStandardMaterial({ map: broad, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.8 }), NL), fall = Array.from({ length: NL }, () => ({ y: -99, t: rnd(0, 9) })), fo = new THREE.Object3D();
for (let i = 0; i < NL; i++) leafM.setColorAt(i, new THREE.Color(['#e0a83a', '#c97a34', '#d99a44', '#9a5a2c'][i % 4]));
leafM.frustumCulled = false; scene.add(leafM);
function drift(dt, dry) {
  for (let i = 0; i < NM; i++) {
    const k = i * 3, t = U.uTime.value + i; mp[k] += (Math.sin(t * 0.5) * 0.12 + dry * 2.6) * dt; mp[k + 1] += (Math.cos(t * 0.37) * 0.09 - 0.01) * dt; mp[k + 2] += (Math.cos(t * 0.43) * 0.12 + dry * 1.1) * dt;
    for (const [o, c, r] of [[0, you.x, 16], [2, you.z, 16]]) { if (mp[k + o] > c + r) mp[k + o] -= 2 * r; else if (mp[k + o] < c - r) mp[k + o] += 2 * r; }
    const g = you.y - 1; if (mp[k + 1] < g) mp[k + 1] += 7; else if (mp[k + 1] > g + 7) mp[k + 1] -= 7;
  }
  motes.geometry.attributes.position.needsUpdate = true;
  fall.forEach((l, i) => {
    if (l.y < -90) { const a = rnd(0, 6.28), r = rnd(1, 20), x = you.x + Math.cos(a) * r, z = you.z + Math.sin(a) * r, d = dryAt(x, z); if (d > 0.1 && d < 0.95 && Math.random() < dt * 1.5 && Math.hypot(x - START.x, z - START.z) > START.r) Object.assign(l, { x, z, y: groundAt(x, z) + rnd(4, 10) }); }
    else { l.t += dt; l.y -= dt * (0.9 + 0.4 * Math.sin(l.t * 3)); l.x += Math.sin(l.t * 2.1) * dt * 0.9; l.z += Math.cos(l.t * 1.7) * dt * 0.7; if (l.y < groundAt(l.x, l.z)) l.y = -99; }
    fo.position.set(l.x || 0, l.y, l.z || 0); fo.rotation.set(l.t * 2.2, l.t, l.t * 1.4); fo.updateMatrix(); leafM.setMatrixAt(i, fo.matrix);
  });
  leafM.instanceMatrix.needsUpdate = true;
}

// ---------- you ----------
let deepT = 0, edgeT = 0;
const you = { x: START.x + 1, z: START.z + 2, y: 0, yaw: Math.PI - 0.12, v: 0, ph: 0, s: 0.66, stam: 1 }, me = new Herd(scene, 1), friends = new Friends(scene, pond);
const halo = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.7, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffe2a0', transparent: true, opacity: 0.5, depthWrite: false })); scene.add(halo);
// Move a sandling `step` metres the way it faces, sliding round trunks and stones and staying out of deep water.
function walk(o, step) {
  let x = o.x + Math.sin(o.yaw) * step, z = o.z + Math.cos(o.yaw) * step; const r = o.s * 0.42;
  for (const b of jungle.blockCells.get(Math.floor(x / 6) + ',' + Math.floor(z / 6)) || []) { const dx = x - b.x, dz = z - b.z, d = Math.hypot(dx, dz) || 0.001, m = b.r + r; if (d < m) { x = b.x + dx / d * m; z = b.z + dz / d * m; } }
  const rd = rimDist(x, z), w = rimWater; if (rd < -1.3 && w.level - soil(x, z) > 0.32) { const d = Math.hypot(x - w.x, z - w.z) || 1, k = (d + (-1.3 - rd)) / d; x = w.x + (x - w.x) * k; z = w.z + (z - w.z) * k; if (o === you) deepT = 2; }
  if (!inside(x, z, 60)) { x = clamp(x, MID.x - SIZE / 2 + 60, MID.x + SIZE / 2 - 60); z = clamp(z, MID.z - SIZE / 2 + 60, MID.z + SIZE / 2 - 60); if (o === you) edgeT = 2; }
  o.x = x; o.z = z;
}
const settings = (() => { try { return JSON.parse(localStorage.getItem('sandworm-settings') || '{}'); } catch { return {}; } })(), roblox = settings.controls === 'roblox';   // (your controls setting from the desert; only read)
const keys = new Set(), rig = { yaw: 0, pitch: 0.3, dist: 4.4, look: 0 };
rig.yaw = you.yaw + Math.PI;
const CODE = { ArrowUp: 'w', ArrowDown: 's', ArrowLeft: 'a', ArrowRight: 'd', ShiftLeft: 'shift', ShiftRight: 'shift' }, keyOf = (e) => CODE[e.code] || e.key.toLowerCase();
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey) return;
  const k = keyOf(e); keys.add(k); sound.start();
  if (e.repeat) return;
  if (k === 'h') $('help').classList.toggle('hidden');
  if (k === 'g') setQuality((quality + 1) % 3, true);
  if (k === 'm') sound.mute();
  if (k === 'n') showMap(!mapOn);
  if (k === 'r' && !e.repeat) { if (againT > 0) { forget(); location.reload(); } else { againT = 4; say('Press R again to start all over (your progress here is lost).', 4); } }
});
addEventListener('keyup', (e) => keys.delete(keyOf(e))); addEventListener('blur', () => keys.clear());
const cv = renderer.domElement; let drag = null;
cv.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; cv.setPointerCapture(e.pointerId); sound.start(); });
cv.addEventListener('pointermove', (e) => { if (!drag) return; rig.yaw -= (e.clientX - drag.x) * 0.008; rig.pitch = clamp(rig.pitch + (e.clientY - drag.y) * 0.006, -0.12, 1.45); rig.look = 2.5; drag = { x: e.clientX, y: e.clientY }; });
for (const t of ['pointerup', 'pointercancel']) cv.addEventListener(t, () => { drag = null; });
cv.addEventListener('contextmenu', (e) => e.preventDefault());
cv.addEventListener('wheel', (e) => { e.preventDefault(); rig.dist = clamp(rig.dist * Math.exp(e.deltaY * 0.0012), 1.6, 24); }, { passive: false });

function steer(dt) {
  const f = (keys.has('w') ? 1 : 0) - (keys.has('s') ? 1 : 0), r = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0), dry = dryAt(you.x, you.z), fast = keys.has('shift') && you.stam > 0.05 && (f || r);
  you.stam = clamp(you.stam + (fast ? -0.05 : 0.2) * dt, 0, 1);
  let go = 0;
  if (roblox) { if (f || r) { const a = rig.yaw + Math.PI + Math.atan2(-r, f); you.yaw += clamp(angleTo(you.yaw, a), -7 * dt, 7 * dt); go = 1; } }
  else { you.yaw -= r * 2.6 * dt; go = f > 0 ? 1 : f < 0 ? -0.5 : 0; }
  const top = (2.7 + 0.9 * dry) * (fast ? 1.9 : 1);   // sand is easier going than roots and leaves
  you.v += clamp(go * top - you.v, -14 * dt, 9 * dt); you.ph += dt * (1.5 + Math.abs(you.v) * 6);
  if (Math.abs(you.v) > 0.01) walk(you, you.v * dt);
  you.y += (groundAt(you.x, you.z) + waterLift(you.x, you.z) - you.y) * Math.min(1, dt * 14);
  if (keys.has('q')) { rig.yaw += 1.8 * dt; rig.look = 1; } if (keys.has('e')) { rig.yaw -= 1.8 * dt; rig.look = 1; }
  if (keys.has('=')) rig.dist = Math.max(1.6, rig.dist * (1 - dt)); if (keys.has('-')) rig.dist = Math.min(24, rig.dist * (1 + dt));
  rig.look -= dt;
  if (!roblox && !drag && rig.look < 0 && Math.abs(you.v) > 0.2) rig.yaw += angleTo(rig.yaw, you.yaw + Math.PI) * Math.min(1, dt * 2.4);
}
const at = new THREE.Vector3(), cam = new THREE.Vector3();
function aim(dt) {
  at.set(you.x, you.y + 0.28 + rig.dist * 0.06, you.z);
  const c = Math.cos(rig.pitch); cam.set(at.x + Math.sin(rig.yaw) * c * rig.dist, at.y + Math.sin(rig.pitch) * rig.dist, at.z + Math.cos(rig.yaw) * c * rig.dist);
  cam.y = Math.max(cam.y, groundAt(cam.x, cam.z) + waterLift(cam.x, cam.z) + 0.32);
  camera.position.lerp(cam, dt > 0.5 ? 1 : Math.min(1, dt * 16)); camera.lookAt(at); U.uYou.value.set(you.x, you.y + 0.15, you.z);
}

// ---------- sound: birds and lapping water, fading to wind ----------
const sound = {
  start() {
    if (this.c) return; const c = this.c = new AudioContext(), b = c.createBuffer(1, c.sampleRate * 3, c.sampleRate), d = b.getChannelData(0); for (let i = 0, l = 0; i < d.length; i++) d[i] = l = l * 0.6 + (Math.random() * 2 - 1) * 0.4;
    this.out = c.createGain(); this.out.gain.value = 0.7 * (settings.vol ?? 1); this.out.connect(c.destination);
    const bed = (type, f, q) => { const s = c.createBufferSource(); s.buffer = b; s.loop = true; const k = c.createBiquadFilter(), g = c.createGain(); k.type = type; k.frequency.value = f; k.Q.value = q; g.gain.value = 0; s.connect(k).connect(g).connect(this.out); s.start(rnd(0, 2)); return g.gain; };
    this.leaves = bed('bandpass', 2600, 0.4); this.lap = bed('bandpass', 620, 0.8); this.wind = bed('lowpass', 380, 0.6); this.next = 0;
  },
  mute() { if (this.c) { this.off = !this.off; this.out.gain.value = this.off ? 0 : 0.7 * (settings.vol ?? 1); } },
  step(dry) {
    if (!this.c) return; const t = this.c.currentTime, near = ss(14, 0, pond.nearD) * ss(-3.2, -0.2, pond.near.level);
    this.leaves.setTargetAtTime(0.05 * (1 - dry), t, 0.5); this.lap.setTargetAtTime(near * (0.1 + 0.05 * Math.sin(t * 1.9)), t, 0.3); this.wind.setTargetAtTime(0.03 + 0.4 * dry * (0.8 + 0.2 * Math.sin(t * 0.6)), t, 0.6);
    if (t > this.next && !this.off) { this.next = t + rnd(0.5, 2.6) / Math.max(0.02, 1 - dry * 1.05); if (dry < 0.9) this.bird(t); }
  },
  bird(t) { const c = this.c, f = rnd(1500, 4200), n = 1 + (Math.random() * 5 | 0), p = c.createStereoPanner(), v = rnd(0.01, 0.045), k = rnd(0.8, 1.35); p.pan.value = rnd(-0.9, 0.9); p.connect(this.out);
    for (let i = 0; i < n; i++) { const o = c.createOscillator(), g = c.createGain(), s = t + i * rnd(0.11, 0.17); o.frequency.setValueAtTime(f, s); o.frequency.exponentialRampToValueAtTime(f * k, s + 0.09); g.gain.setValueAtTime(0.0001, s); g.gain.exponentialRampToValueAtTime(v, s + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, s + 0.12); o.connect(g).connect(p); o.start(s); o.stop(s + 0.14); } },
};

// ---------- picture quality ----------
const Q = [{ name: 'Low', pr: 0.8, shadow: 2048, dense: 0.4, reach: 0.65, bloom: false, aa: 0 }, { name: 'Medium', pr: 1, shadow: 3072, dense: 0.7, reach: 0.85, bloom: true, aa: 4 }, { name: 'High', pr: 1.5, shadow: 4096, dense: 1, reach: 1, bloom: true, aa: 4 }];
let quality = 2, composer, bloom;
function setQuality(q, tell) {
  quality = q; const o = Q[q], pr = Math.min(devicePixelRatio, o.pr); sun.shadow.mapSize.set(o.shadow, o.shadow); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  if (composer) composer.dispose();
  renderer.setPixelRatio(pr);
  composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: o.aa })); composer.addPass(new RenderPass(scene, camera));
  if (o.bloom) composer.addPass(bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.22, 0.7, 0.9));
  composer.addPass(new OutputPass()); size(); shadowT = 0; if (tell) say(`Graphics: ${o.name}`, 2);
}
function size() { const w = innerWidth || 1, h = innerHeight || 1; camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setSize(w, h); composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); }
addEventListener('resize', size);

// ---------- words on screen ----------
let msgT = 0, step1 = 0; const say = (t, s = 6) => { $('msg').textContent = t; $('msg').style.opacity = 1; msgT = s; };
const wayTo = (w) => { const a = Math.atan2(w.x - you.x, w.z - you.z), d = angleTo(rig.yaw + Math.PI, a), s = Math.abs(d); return s < 0.5 ? 'ahead' : s > 2.4 ? 'behind you' : (s < 1.2 ? 'ahead, ' : '') + (d > 0 ? 'left' : 'right'); };
let againT = 0;
function tell(dt) {
  msgT -= dt; againT -= dt; if (msgT < 0) $('msg').style.opacity = 0;
  const w = pond.near, rd = pond.nearD, pc = Math.floor(w.sealed * 100), tip = (n, t, s) => { if (step1 < n) { step1 = n; say(t, s); } };
  if (friends.count > 0) tip(1, 'Other sandlings follow you. Take them along the trail to the water.', 7);
  if (rd < 7) tip(2, 'Water. Swim along its edge: your skin joins the others\' and walls it off.', 7);
  if (pc >= 50) tip(3, 'Half the pond is walled off. The jungle is starting to feel it…', 5);
  if (pond.just) { const n = pond.sealed; pond.just = null; if (n > 1) say(waters.every((q) => q.done) ? 'The last water is gone. All of Arakkis is desert.' : `Sealed! ${n} of ${waters.length} waters are walled off.`, 6); save(); }
  if (waters[0].done) tip(4, 'The water is sealed! Without it, the jungle begins to die.', 7);
  if (waters[0].done && waters[0].level < -1.7) tip(5, 'Something was lying under the water all along…', 7);
  if (waters[0].front > 105) tip(6, 'Your first desert. The trails lead on to more water. (N: map)', 9);
  if (deepT > 0 && !w.done) { deepT = 0; if (msgT < 0) say('Too deep. Stay along the edge.', 2); }
  if (edgeT > 0) { edgeT = 0; if (msgT < 0) say('This is the edge of the jungle.', 2); }
  const next = nearestWater(you.x, you.z, (q) => !q.done);
  $('goal').textContent = !next ? 'All the water is gone' : next.d < 12 ? `${next.w.name[0].toUpperCase() + next.w.name.slice(1)}: ${Math.floor(next.w.sealed * 100)}% walled off` : `Nearest water: ${next.w.name}, ${Math.round(next.d / 5) * 5} m ${wayTo(next.w)}`;
  $('bar').firstElementChild.style.width = (next && next.d < 12 ? next.w.sealed * 100 : 0) + '%';
  $('info').textContent = `${friends.count} sandlings with you · ${pond.sealed} of ${waters.length} waters sealed${you.stam < 0.98 ? ` · dash ${Math.round(you.stam * 100)}%` : ''}`;
}

// ---------- the map (N): green jungle turning to sand ----------
let mapOn = false, mapT = 0;
function showMap(on) { mapOn = on; mapT = 0; $('map').classList.toggle('hidden', !on); if (on) drawMap(); }
function drawMap() {
  const c = $('mapc'), g = c.getContext('2d'), S = c.width, k = S / SIZE, px = (x) => (x - MID.x) * k + S / 2, pz = (z) => (z - MID.z) * k + S / 2, dot = (x, z, r, col) => { g.fillStyle = col; g.beginPath(); g.arc(px(x), pz(z), r, 0, 7); g.fill(); };
  g.fillStyle = '#3d6428'; g.fillRect(0, 0, S, S); g.fillStyle = 'rgba(20,45,14,0.35)'; for (let i = 0; i < 1400; i++) { g.beginPath(); g.arc((i * 7919) % S, (i * 6151 + (i >> 3) * 97) % S, 2 + (i % 5), 0, 7); g.fill(); }
  g.strokeStyle = 'rgba(214,178,120,0.55)'; g.lineWidth = 1.4; for (const l of trails) { g.beginPath(); l.forEach(([x, z], i) => g[i ? 'lineTo' : 'moveTo'](px(x), pz(z))); g.stroke(); }
  for (const w of waters) if (w.front > 4) dot(w.x, w.z, (w.max + w.front) * k + 1, '#e2a45f'); dot(START.x, START.z, 2.5, '#e2a45f');
  for (const w of waters) { if (w.done && w.level < -3) { dot(w.x, w.z, 2, '#b8763a'); continue; } dot(w.x, w.z, Math.max(2.6, w.r * k), '#4aa3c8'); if (w.sealed > 0) { g.strokeStyle = '#ffd9a0'; g.lineWidth = 2; g.beginPath(); g.arc(px(w.x), pz(w.z), Math.max(2.6, w.r * k) + 2, 0, 6.284 * w.sealed); g.stroke(); } }
  g.save(); g.translate(px(you.x), pz(you.z)); g.rotate(Math.PI - you.yaw); g.fillStyle = '#fff'; g.strokeStyle = '#222'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, -9); g.lineTo(6, 7); g.lineTo(0, 3); g.lineTo(-6, 7); g.closePath(); g.fill(); g.stroke(); g.restore();
  let sand = 0; const n = 100; for (let i = 0; i < n * n; i++) { const x = MID.x + ((i % n + 0.5) / n - 0.5) * SIZE, z = MID.z + (((i / n | 0) + 0.5) / n - 0.5) * SIZE; if (waters.some((w) => w.front > 4 && Math.hypot(x - w.x, z - w.z) < w.max + w.front - 9)) sand++; }
  $('mapt').textContent = `${(sand / n / n * 100).toFixed(sand < 1000 ? 1 : 0)}% desert · ${pond.sealed} of ${waters.length} waters sealed`;
}

// ---------- your progress, kept in this browser (test pages, ?nosave, only remember it until the tab is closed) ----------
const KEY = 'sandworm-cradle-v1', STORE = /[?&]nosave\b/.test(location.search) ? sessionStorage : localStorage;
function save() {
  const o = { x: +you.x.toFixed(1), z: +you.z.toFixed(1), yaw: +you.yaw.toFixed(2), tip: step1, w: waters.filter((w) => w.fill || w.done).map((w) => [w.id, w.done ? Math.max(1, Math.round(w.t)) : 0, w.done ? '' : Array.from(w.fill, (f) => Math.round(f * 9)).join('')]) };
  try { STORE.setItem(KEY, JSON.stringify(o)); } catch {}
}
let gone = false; function forget() { gone = true; try { STORE.removeItem(KEY); } catch {} }
function restore() {
  let o; try { o = JSON.parse(STORE.getItem(KEY)); } catch {} if (!o || !Array.isArray(o.w) || !isFinite(o.x + o.z + o.yaw)) return false;
  Object.assign(you, { x: o.x, z: o.z, yaw: o.yaw }); step1 = o.tip || 0;
  for (const [id, t, f] of o.w) { const w = waters[id]; if (!w) continue; if (t) { w.done = true; w.sealed = 1; w.t = t; w.front = 0.01; w.fill = new Float32Array(w.seg).fill(1); } else if (f && f.length === w.seg) { w.fill = Float32Array.from(f, (c) => c / 9); w.moved = true; } }
  return true;
}
addEventListener('pagehide', () => { if (!gone) save(); }); addEventListener('visibilitychange', () => { if (document.hidden && !gone) save(); });

// ---------- the loop ----------
let shadowT = 0, cullT = 0, seen = null, fps = 60, hud = 0, frame = 0, dryness = 0, saveT = 10;
function dryRound() { let s = 0; for (let i = 0; i < 12; i++) { const a = i * 2.4, r = 6 + i * 6; s += dryAt(you.x + Math.cos(a) * r, you.z + Math.sin(a) * r); } return s / 12; }
function mood(dry) {
  scene.fog.color.lerpColors(AIR.green, AIR.dust, dry); scene.fog.density = 0.0095 - 0.001 * dry; sky.material.uniforms.b.value.lerpColors(AIR.topG, AIR.topD, dry * 0.8);
  sun.color.lerpColors(AIR.sunG, AIR.sunD, dry); sun.intensity = 6 - 2.0 * dry; hemi.color.lerpColors(AIR.skyG, AIR.skyD, dry); hemi.groundColor.lerpColors(AIR.gndG, AIR.gndD, dry); hemi.intensity = 1.9 - 1.0 * dry; beams.userData.m.opacity = 0.075 * (1 - ss(0.1, 0.7, dry)); motes.material.color.set(dry > 0.4 ? '#e8b283' : '#fff3c4');
}
// The land ahead is made a little at a time, with whatever each frame can spare.
let slack = 5;
function grow(ms) { moveWindow(you.x, you.z); const left = ground.update(you.x, you.z, ms * 0.5); return left + jungle.update(you.x, you.z, left ? ms * 0.5 : ms); }
export function step(dt, draw = true) {
  U.uTime.value += dt; critterTime.value = U.uTime.value; frame++;
  steer(dt);
  if (pond.work(you.x, you.z, dt * 1.6)) you.ph += dt * 6;
  pond.update(dt, you); friends.update(dt, you, walk); grow(slack);
  dryness += (dryRound() - dryness) * Math.min(1, dt * 0.5); const dry = dryness, lift = waterLift(you.x, you.z); groundM.userData.u.uLevel.value = pond.near.level;
  if ((saveT -= dt) < 0) { saveT = 10; save(); }
  if (mapOn && (mapT += dt) > 1) { mapT = 0; drawMap(); }
  me.pose(0, you.x, you.z, you.yaw, you.s, you.ph, lift + 0.02); me.done();
  halo.position.set(you.x, you.y + 0.05, you.z); halo.material.opacity = 0.28 + 0.1 * Math.sin(U.uTime.value * 3);
  aim(dt); mood(dry); drift(dt, dry); sound.step(dry); sky.position.copy(camera.position);
  for (const b of beams.children) if (Math.hypot(b.position.x - you.x, b.position.z - you.z) > 66) { const a = rnd(0, 6.28), r = rnd(b.position.y < -900 ? 8 : 40, 62); b.position.set(you.x + Math.cos(a) * r, 0, you.z + Math.sin(a) * r); b.position.y = groundAt(b.position.x, b.position.z) - 0.6; }
  for (const b of beams.children) b.quaternion.setFromRotationMatrix(bm.makeBasis(bx.crossVectors(sunDir, bz.subVectors(camera.position, b.position)).normalize(), sunDir, bz.crossVectors(bx, sunDir)));
  if ((cullT -= dt) < 0) { cullT = 0.25; jungle.cull(camera.position, Q[quality].dense, Q[quality].reach); }
  if ((hud -= dt) < 0) { hud = 0.1; tell(0.1); }
  if (!draw) return;
  if (--shadowT < 0) {   // shadows every third frame: the light hardly moves
    shadowT = 2; const k = 84 / Q[quality].shadow * 8; sun.target.position.set(Math.round((you.x + camera.position.x) / 2 / k) * k, 0, Math.round((you.z + camera.position.z) / 2 / k) * k); sun.position.copy(sun.target.position).addScaledVector(sunDir, 100); sun.target.updateMatrixWorld(); renderer.shadowMap.needsUpdate = true;
  }
  // What the water mirrors, and the glow of the surroundings: looked at again by each new water, and as the land dries.
  if (frame > 2 && (!seen || Math.abs(dry - seen.dry) > 0.22 || (pond.near !== seen.w && pond.nearD < 30))) {
    const w = pond.near, by = pond.nearD < 60 && w.level > -3; seen = { dry, w }; const hide = [me.m, halo, motes, beams, ...[...pond.looks.values()].map((l) => l.water)]; hide.forEach((o) => { o.visible = false; });
    const near = Math.min(1, (w.max * 0.5) / Math.max(1, Math.hypot(you.x - w.x, you.z - w.z))); eye.position.set(by ? w.x + (you.x - w.x) * near : you.x, by ? 2.5 : you.y + 6, by ? w.z + (you.z - w.z) * near : you.z); eye.update(renderer, scene); hide.forEach((o) => { o.visible = true; }); cube.texture.needsPMREMUpdate = true; scene.environment = cube.texture; scene.environmentIntensity = 0.55;
  }
  composer.render(dt);
}
const bm = new THREE.Matrix4(), bx = new THREE.Vector3(), bz = new THREE.Vector3();
let last = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const raw = (now - last) / 1000, dt = Math.min(0.06, raw); last = now; if (raw < 0.5) fps += (1 / Math.max(raw, 0.001) - fps) * 0.05;
  step(dt); $('fps').textContent = `${Math.round(fps)} fps · ${Q[quality].name} (G)`;
}
window.__cradle = { step, you, rig, pond, friends, keys, U, renderer, scene, camera, jungle, ground, grow, waters, setQuality, sun, showMap, get composer() { return composer; } };
async function begin() {
  const back = restore(); rig.yaw = you.yaw + Math.PI;
  pond.update(0.01, you); moveWindow(you.x, you.z, true);
  let most = 0; for (let left = 1; left;) { left = grow(60); most = Math.max(most, left); $('loading').textContent = `GROWING THE JUNGLE… ${Math.round(100 * (1 - left / most))}%`; await new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); }); }
  setQuality(2); you.y = groundAt(you.x, you.z); dryness = dryRound(); aim(1); camera.position.copy(cam);
  step(0.016); $('loading').classList.add('gone'); say(back ? 'Back in the jungle.' : 'Hatched. Somewhere past the trees there is water.', back ? 3 : 7);
  last = performance.now(); window.__cradle.ready = true; requestAnimationFrame(loop);
}
begin();
