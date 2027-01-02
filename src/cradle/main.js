// Cradle of Dust: old, green Arakkis, 8 km of jungle. You are a sandling: wall
// off its waters one by one, and the jungle round them dries into desert. On that
// sand your sandlings bind into a worm, who feeds, grows, and splits up again.
// (Its own page: the deep desert doesn't load any of this.)
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { critterTime } from '../critters.js';
import { rnd, clamp, angleTo } from '../util.js';
import { U, SIZE, MID, START, waters, rivers, trails, soil, rimDist, rimWater, nearestWater, groundAt, dryAt, moveWindow, touchDry, joined, isDesert, deadly, inside, ss } from './land.js';
import { ray, dot, broad } from './textures.js';
import { groundMaterial } from './materials.js';
import { Jungle } from './plants.js';
import { Waters, Friends, Herd, waterLift, needed } from './pond.js';
import { NightMusic } from './music.js';
import { Ground } from './ground.js';
import { sky as air, turnSky, touch, fade, DOME } from './sky.js';
import { jungleKey } from '../worlds.js';
import { Worm, Puffs, Larder, CELL, girth, cruise } from './worm.js';
import { Mudtusks, fly } from './beast.js';
import { Cats } from './cat.js';

const $ = (id) => document.getElementById(id);
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
const depthOf = (o) => o.userData.d ?? 500; renderer.setOpaqueSort((a, b) => a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || depthOf(a.object) - depthOf(b.object) || a.material.id - b.material.id || a.id - b.id);   // nearest plants first, then the ground: what they hide needn't be painted
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(55, 1, 0.06, 600);

// ---------- light and air: soft green shade now, hard orange desert later ----------
const AIR = { green: new THREE.Color('#a9c49a'), dust: new THREE.Color('#e0a27c'), sunG: new THREE.Color('#fff1cf'), sunD: new THREE.Color('#ffe2bd'), topG: new THREE.Color('#4d93d6'), topD: new THREE.Color('#c98d63'), skyG: new THREE.Color('#f3f4d8'), skyD: new THREE.Color('#ffc9a0'), gndG: new THREE.Color('#7f8f3c'), gndD: new THREE.Color('#9a4e24'), sandLit: new THREE.Color('#d99a62'),
  low: new THREE.Color('#ff9a52'), dusk: new THREE.Color('#e08a5a'), nightG: new THREE.Color('#17434c'), nightD: new THREE.Color('#262a44'), nightTop: new THREE.Color('#050a1c'), moon: new THREE.Color('#7f9fff'), skyN: new THREE.Color('#7fa6e0'), gndN: new THREE.Color('#2f6a68') };
scene.fog = new THREE.FogExp2(AIR.green.clone(), 0.0095);
const sun = new THREE.DirectionalLight(AIR.sunG.clone(), 6), sunDir = air.light, hemi = new THREE.HemisphereLight(AIR.skyG.clone(), AIR.gndG.clone(), 1.9);
sun.castShadow = true; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.035; sun.shadow.radius = 2;
Object.assign(sun.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 1, far: 190 });
scene.add(sun, sun.target, hemi);
const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { a: { value: scene.fog.color }, b: { value: AIR.topG.clone() }, t: U.uTime, s: { value: air.sun }, m1: { value: air.moonA }, m2: { value: air.moonB }, glow: { value: new THREE.Color('#ff8a48') }, day: { value: 1 }, dusk: { value: 0 }, night: U.uNight },
  vertexShader: 'varying vec3 d; void main() { d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: DOME }));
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
const you = { x: START.x + 1, z: START.z + 2, y: 0, yaw: Math.PI - 0.12, v: 0, ph: 0, s: 0.66, stam: 1, kind: 'sand', len: 0, mass: 10, hp: 1, o: 0, vo: 0, hy: 0, deep: false, air: false, next: 60 }, me = new Herd(scene, 1), friends = new Friends(scene, pond);
const halo = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.7, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffe2a0', transparent: true, opacity: 0.5, depthWrite: false })); scene.add(halo);
const worm = new Worm(scene, groundM), puffs = new Puffs(scene), larder = new Larder(), buried = new Larder();
// Move a sandling `step` metres the way it faces, sliding round trunks and stones and staying out of deep water.
function walk(o, step) {
  if (swim(o)) step *= 0.6;   // rivers can be swum, slowly
  let x = o.x + Math.sin(o.yaw) * step, z = o.z + Math.cos(o.yaw) * step; const r = o.s * 0.42;
  for (const b of jungle.blockCells.get(Math.floor(x / 6) + ',' + Math.floor(z / 6)) || []) { const dx = x - b.x, dz = z - b.z, d = Math.hypot(dx, dz) || 0.001, m = b.r + r; if (d < m) { x = b.x + dx / d * m; z = b.z + dz / d * m; } }
  const rd = rimDist(x, z), w = rimWater; if (rd < -1.3 && !w.river && w.level - soil(x, z) > 0.32) { const d = Math.hypot(x - w.x, z - w.z) || 1, k = (d + Math.max(0, Math.min(-1.3, rimDist(o.x, o.z)) - rd)) / d; x = w.x + (x - w.x) * k; z = w.z + (z - w.z) * k; if (o === you) deepT = 2; }
  if (!inside(x, z, 60)) { x = clamp(x, MID.x - SIZE / 2 + 60, MID.x + SIZE / 2 - 60); z = clamp(z, MID.z - SIZE / 2 + 60, MID.z + SIZE / 2 - 60); if (o === you) edgeT = 2; }
  o.x = x; o.z = z;
}
const swim = (o) => rimDist(o.x, o.z) < -1 && rimWater.river && rimWater.level - soil(o.x, o.z) > 0.32;
const settings = (() => { try { return JSON.parse(localStorage.getItem('sandworm-settings') || '{}'); } catch { return {}; } })(), roblox = settings.controls === 'roblox';   // (your controls setting from the desert; only read)
const keys = new Set(), rig = { yaw: 0, pitch: 0.3, dist: 4.4, look: 0 };
rig.yaw = you.yaw + Math.PI;
const CODE = { ArrowUp: 'w', ArrowDown: 's', ArrowLeft: 'a', ArrowRight: 'd', ShiftLeft: 'shift', ShiftRight: 'shift' }, keyOf = (e) => CODE[e.code] || e.key.toLowerCase();
addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.shiftKey && !e.metaKey && keyOf(e) === 'x') { e.preventDefault(); if (!e.repeat) oneMore(); return; }   // (the desert's grow keys)
  if (e.metaKey || e.ctrlKey) return;
  const k = keyOf(e); keys.add(k); sound.start();
  if (e.repeat) return;
  if (k === 'h') $('help').classList.toggle('hidden');
  if (k === 't') change();
  if (k === 'z' && you.kind === 'worm' && !you.air && !held()) { you.deep = !you.deep; if (you.deep && !sandAhead()) { you.deep = false; say(dryAt(you.x, you.z) < 0.7 ? 'The ground is too wet here to dive.' : 'Too close to the edge of the sand to dive.', 2); } }
  if (k === ' ') { e.preventDefault(); launch(); }
  if (k === 'g') setQuality((quality + 1) % 3, true);
  if (k === 'm') sound.mute();
  if (k === 'n') showMap(!mapOn);
});
addEventListener('keyup', (e) => keys.delete(keyOf(e))); addEventListener('blur', () => keys.clear());
const cv = renderer.domElement; let drag = null;
cv.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, turn: e.button === 2 || e.ctrlKey }; cv.setPointerCapture(e.pointerId); sound.start(); });
cv.addEventListener('pointermove', (e) => { if (!drag) return; const as = drag.turn && you.kind === 'worm'; rig.yaw -= (e.clientX - drag.x) * (as ? 0.013 : 0.008); rig.pitch = clamp(rig.pitch + (e.clientY - drag.y) * (as ? 0.008 : 0.006), -0.12, 1.45); rig.look = as ? 0 : 2.5; drag.x = e.clientX; drag.y = e.clientY; });
for (const t of ['pointerup', 'pointercancel']) cv.addEventListener(t, () => { drag = null; });
cv.addEventListener('contextmenu', (e) => e.preventDefault());
cv.addEventListener('wheel', (e) => { e.preventDefault(); zoom(Math.exp(e.deltaY * 0.0012)); }, { passive: false });

const zoom = (k) => { const big = you.kind === 'worm'; rig.dist = clamp(rig.dist * k, big ? 3 + you.len * 0.15 : 1.6, big ? 14 + you.len * 1.5 : 24); };
function steer(dt) {
  const f = (keys.has('w') ? 1 : 0) - (keys.has('s') ? 1 : 0), r = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0), dry = dryAt(you.x, you.z), fast = keys.has('shift') && you.stam > 0.05 && (f || r);
  you.stam = clamp(you.stam + (fast ? -0.05 : 0.2) * dt, 0, 1);
  if (you.kind === 'worm') { slither(dt, f, r, fast); look(dt, f, r); return; }
  if (you.binding) { you.fl = null; toPlace(dt); you.y += (groundAt(you.x, you.z) - you.y) * Math.min(1, dt * 14); look(dt); return; }
  if (you.fl && fly(you, dt, walk)) { you.v = 0; you.y += (groundAt(you.x, you.z) + waterLift(you.x, you.z) + you.fl.h - you.y) * Math.min(1, dt * 14); look(dt); return; }
  let go = 0;
  if (roblox) { if (f || r) { const a = rig.yaw + Math.PI + Math.atan2(-r, f); you.yaw += clamp(angleTo(you.yaw, a), -7 * dt, 7 * dt); go = 1; } }
  else { you.yaw -= r * 2.6 * dt; go = f > 0 ? 1 : f < 0 ? -0.5 : 0; }
  const top = (2.7 + 0.9 * dry) * (fast ? 1.9 : 1);   // sand is easier going than roots and leaves
  you.v += clamp(go * top - you.v, -14 * dt, 9 * dt); you.ph += dt * (1.5 + Math.abs(you.v) * 6);
  if (Math.abs(you.v) > 0.01) walk(you, you.v * dt);
  you.y += (groundAt(you.x, you.z) + waterLift(you.x, you.z) - you.y) * Math.min(1, dt * 14);
  look(dt);
}
const turning = () => !!(drag && drag.turn) || keys.has('q') || keys.has('e');
function look(dt, f, r) {
  if (keys.has('r')) rig.pitch = Math.min(1.45, rig.pitch + 0.8 * dt); if (keys.has('f')) rig.pitch = Math.max(-0.12, rig.pitch - 0.8 * dt);
  const big = you.kind === 'worm', q = big ? 1.2 : 1.8; if (keys.has('q')) { rig.yaw += q * dt; rig.look = big ? 0 : 1; } if (keys.has('e')) { rig.yaw -= q * dt; rig.look = big ? 0 : 1; }
  if (keys.has('=')) zoom(1 - dt); if (keys.has('-')) zoom(1 + dt);
  rig.look -= dt;
  if (big) { if (!roblox && !drag && !turning() && rig.look < 0 && (f > 0 || (r && !f))) rig.yaw += angleTo(rig.yaw, you.yaw + Math.PI) * Math.min(1, dt * 2.2); }   // (the desert's)
  else if (!roblox && !drag && rig.look < 0 && Math.abs(you.v) > 0.2) rig.yaw += angleTo(rig.yaw, you.yaw + Math.PI) * Math.min(1, dt * 2.4);
}

// ---------- the worm ----------
// She swims in the sand you made. Wet, living ground wears her down, and open water is deadly.
let hurtT = 0;
function slither(dt, f, r, fast) {
  const L = you.len, R = girth(L), dry = dryAt(you.x, you.z), wet = you.air ? 0 : 1 - ss(0.25, 0.7, dry), turn = clamp(2.6 / Math.sqrt(L * 0.2), 0.5, 2.6) * (you.air ? 0.25 : 1);
  // Steered just as in the deep desert (player.js steer): W swims on, A/D bring her round in a curve, S turns her to swim toward the camera, and while you turn the camera (two-finger drag, Q/E) she faces where it looks.
  let to = you.yaw, go = 0;
  if (roblox) { if (f || r) { to = rig.yaw + Math.PI + Math.atan2(-r, f); go = 1; } }
  else if (f < 0) { to = rig.yaw - r * 0.6; go = 1; }
  else { to = turning() ? rig.yaw + Math.PI - r * 0.6 : you.yaw - r * 1.2; go = f ? 1 : r ? 0.35 : 0; }
  if (!held()) you.yaw += clamp(angleTo(you.yaw, to), -turn * dt, turn * dt);
  if (held()) go = 0;
  const top = cruise(L) * (fast ? 1.8 : 1) * (you.deep ? 1.2 : 1) * (1 - 0.6 * wet);
  // Up and down, just as in the deep desert (player.js updateWorm): in the sand the head eases to where it wants to be, always moving forward so it makes a slope the body can follow; a leap is one hard push, then a heavy arc.
  if (you.deep && !you.air && !sandAhead()) { you.deep = false; say('The sand ends ahead. You come up.', 2.5); }
  const sx = Math.sin(you.yaw), sz = Math.cos(you.yaw), base = cruise(L);
  if (you.air) {
    if (you.push > 0) {
      const k = Math.min(dt, you.push) / PUSH; you.v = Math.min(you.v + (you.leapV - you.v0) * k, Math.max(you.v, you.leapV));
      const pitch = Math.atan2(you.vo, Math.max(you.v, 0.01)) + you.v / (R * 4 + 0.5) * dt; you.vo = Math.min(you.vo + you.up * k, you.up, you.v * Math.tan(clamp(pitch, -1.45, 1.45)));   // (a body can't bend tighter than a few of its own widths)
      you.push -= dt; if (you.push <= 0 && you.vo < you.up * 0.99 && you.more < 1.2) { you.push = dt; you.more += dt; }
    } else you.vo -= (you.vo > 0 ? you.gUp : you.gDown) * dt;
  } else {
    const err = groundAt(you.x, you.z) + (you.deep ? -3 * R - 0.5 : 0.35 * R) - you.hy, thr = R * 0.6 + 0.15, tb = ss(thr * 0.5, thr * 1.5, Math.abs(err)), still = held(), low = still ? 0 : base * 0.45 * ss(0.03, thr, Math.abs(err)), was = you.v;
    you.v = Math.max(you.v, Math.min(you.v + base * 2 * dt, low));
    const lk = Math.max(R, 0.5), ff = (groundAt(you.x + sx * lk, you.z + sz * lk) - groundAt(you.x - sx * lk, you.z - sz * lk)) / (2 * lk) * you.v, flat = you.v * 1.2 + 0.05, vm = flat + (Math.max(you.v, base * 0.45) * 0.8 - flat) * tb, acc = (9 - 6.8 * tb) * Math.max(vm, 1);
    if (Math.abs(you.vo) > vm * 1.2) you.vo *= Math.exp(-5 * dt);   // plunging back in, the sand brakes her hard
    you.vo += clamp(ff + clamp(err * (6 - 4 * tb), -vm, vm) - you.vo, -acc * dt, acc * dt);
    if (!(tb > 0.5 && go * top < you.v)) you.v += clamp(go * top - you.v, -2 * top * dt, 1.2 * top * dt);
    you.v = Math.max(you.v, Math.min(was, low));   // don't stop mid-dive
  }
  you.ph += dt * (0.6 + Math.abs(you.v) / L * 7);
  let x = you.x + sx * you.v * dt, z = you.z + sz * you.v * dt;
  // Dead trees and loose rocks give way to a big enough worm; what still has roots doesn't.
  const deepUnder = you.o <= -2 * R;
  if (you.o < Math.max(3 * R, 12)) {   // (12: over the highest crag's shoulders)
    const c = Math.ceil((R + 3) / 6), ci = Math.floor(x / 6), cj = Math.floor(z / 6), hit = new Set(); for (let i = ci - c; i <= ci + c; i++) for (let j = cj - c; j <= cj + c; j++) for (const b of jungle.blockCells.get(i + ',' + j) || []) hit.add(b);
    for (const b of hit) { const dx = x - b.x, dz = z - b.z, d = Math.hypot(dx, dz) || 0.001, m = b.r + R * 1.05; if (d > m || you.o >= Math.max(3 * R, b.kind === 'crag' ? b.tall * 0.7 : 0)) continue;
      if (deepUnder) { if (b.parts && b.r < R * 2.2 + 0.12 && dryAt(b.x, b.z) > 0.6) { jungle.fell(b, -dx, -dz, true); puffs.burst(b.x, b.z, clamp(b.r * 2, 0.4, 2.5), b.kind === 'cane' ? 2 : 10); } continue; }   // (she passes under the rest)
      if (b.parts && b.r < R * 2.2 + 0.12 && dryAt(b.x, b.z) > 0.6) { jungle.fell(b, -dx, -dz); you.v *= 1 - clamp(b.r / R, 0.05, 0.9) * 0.4; } else { const k = Math.min(m - d, b.kind === 'crag' ? (Math.abs(you.v) * 1.3 + 4) * dt : 99); x += dx / d * k; z += dz / d * k; } }   // (come up under a crag, she slides out from it)
  }
  const rd = rimDist(x, z), w = rimWater, water = deadly(x, z, R * 0.6 + 0.4);
  if (water && !you.air) { if (rd < rimDist(you.x, you.z)) { const e = 0.5, gx = rimDist(you.x + e, you.z) - rimDist(you.x - e, you.z), gz = rimDist(you.x, you.z + e) - rimDist(you.x, you.z - e), k = (2 + R * 1.5) * dt / (Math.hypot(gx, gz) || 1); x = you.x + gx * k; z = you.z + gz * k; you.v = Math.min(you.v, 0.5); }   // (she shrinks back from it while she turns)
    else you.v = Math.min(you.v, 4); hurt(0.3 * dt, w.done ? 'There is still water here, and it burns you! Wait until it has drained away.' : 'Water! It burns you. Get back to the sand!'); if (Math.random() < dt * 40) puffs.add(you.x + rnd(-R, R), you.y + R, you.z + rnd(-R, R), rnd(-1, 1), rnd(1, 3), rnd(-1, 1), R * 1.6 + 0.4, 1.6, { steam: 1 }); }
  else if (wet > 0.3) hurt(0.05 * wet * dt, 'This ground is still wet and alive. You can\'t stay here long.');
  else { hurtT -= dt; if (hurtT < 0) you.hp = Math.min(1, you.hp + 0.035 * dt); }
  if (!inside(x, z, 60)) { x = you.x; z = you.z; edgeT = 2; }
  you.x = x; you.z = z;
  const g = groundAt(x, z), under = you.o < 0; you.hy += you.vo * dt; you.o = you.hy - g;
  if (you.air) {
    if (under && you.o >= 0) splash(R, 0.8);   // bursting out
    const soft = dry > 0.6, low = soft ? -0.3 * R : 0.35 * R;
    if (you.push <= 0 && you.vo < 0 && you.o <= low) { you.air = false; you.deep = soft && sandAhead(); if (!soft) { you.o = low; you.hy = g + low; you.vo = 0; } splash(R, 1); }   // back into the sand, and under again if there's enough of it ahead
  }
  you.y += (groundAt(you.x, you.z) + Math.max(0, you.o) * (you.air ? 0.5 : 1) - you.y) * Math.min(1, dt * 10);
  if (you.split == null) { clearPlants(x, z, you.o, R, sx, sz); const i = plantI = (plantI + 7) % 100, p = worm.spine[i], q = worm.spine[i + 1]; clearPlants(p.x, p.z, p.y - groundAt(p.x, p.z), worm.rad[i], p.x - q.x, p.z - q.z); }   // her head, and one place along her body each frame
  // Feeding, and the dust she raises.
  if (!you.air && !you.deep && you.split == null && Math.abs(you.v) > 0.5) { const n = larder.graze(you.x, you.z, 5 + 2 * R); if (n) { you.len = Math.min(LONGEST, you.len + n * 0.48 / (1 + you.len / 12)); you.hp = Math.min(1, you.hp + 0.004 * n); } }
  if (dry > 0.5 && !you.air) for (let k = Math.abs(you.v) * dt * (fast ? 5 : 2.4) * (you.deep ? 0.4 : 1); k > Math.random(); k--) { const s = Math.random() < 0.5 ? -1 : 1, q = Math.random() ** 2, p = worm.spine[(q * 60) | 0], c = Math.cos(you.yaw) * s, e = -Math.sin(you.yaw) * s; puffs.add(p.x + c * R, groundAt(p.x, p.z) + 0.3 * R, p.z + e * R, c * R * 1.2, rnd(0.2, 1) * R, e * R * 1.2, R * rnd(0.7, 1.7), rnd(0.8, 2)); }
}
// The plants she swims over are covered in sand, the ones she swims under sink into it.
let plantI = 0; const onSand = (x, z) => dryAt(x, z) > 0.55;
function clearPlants(x, z, o, R, dx, dz) {
  if (o > 1.6 * R + 0.3) return;   // (leaping over them)
  const l = jungle.bury(x, z, R * 1.15 + 0.1, dx, dz, o < -0.8 * R, onSand);
  for (let i = 0; i < l.length; i += Math.ceil(l.length / 10)) { const p = l[i], a = rnd(0, 6.28); puffs.add(p.x, groundAt(p.x, p.z) + 0.1, p.z, Math.cos(a) * 1.2, rnd(0.3, 1), Math.sin(a) * 1.2, clamp(p.s, 0.3, 1.4), rnd(0.9, 1.8)); }
}
function hurt(h, why) { if (held()) return; you.hp = Math.max(0, you.hp - h); hurtT = 2.5; if (msgT < 0) say(why, 2.5); if (you.hp <= 0) { you.air = you.deep = false; startSplit(true); } }
function boom(R) { puffs.burst(you.x, you.z, R * 2.4, 50); shake = Math.min(1, 0.25 + R * 0.25); sound.thud(R); }
function splash(R, k) { boom(R * (0.6 + 0.4 * k)); const n = Math.min(60, 24 + R * 10), v = 6 * Math.sqrt(R * 2 + 0.5) * k; for (let i = 0; i < n; i++) { const a = i / n * 6.283 + rnd(-0.1, 0.1), c = Math.cos(a), s = Math.sin(a); puffs.add(you.x + c * R * 1.3, groundAt(you.x, you.z) + R * 0.2, you.z + s * R * 1.3, c * v, rnd(0.3, 1), s * v, R * rnd(1, 2), rnd(1.4, 2.4)); } }   // a wave of sand rolling out
// Is there still sand far enough ahead to stay under? (Room to come up, with a bit of her length to spare.)
function sandAhead() { const R = girth(you.len), d = 5 * R + 1 + Math.abs(you.v) * 0.7 + you.len * 0.15, s = Math.sin(you.yaw), c = Math.cos(you.yaw); for (const f of [0, 0.35, 0.7, 1]) { const x = you.x + s * d * f, z = you.z + c * d * f; if (dryAt(x, z) < 0.7 || deadly(x, z)) return false; } return true; }
// The deep desert's leap (player.js launch): a low, rolling arch that keeps part of her in the sand.
const PUSH = 0.3;
function launch() {
  if (you.kind !== 'worm' || you.air || held()) return;
  const R = girth(you.len), g = groundAt(you.x, you.z), depth = g - you.hy; if (!you.deep) return say('To launch, dive first (Z), then press Space.', 2.5);
  if (depth < 1.1 * R) return say('Dive deeper first to build up a launch.', 2); if (you.stam < 0.1) return say('Too tired to launch: rest for a moment.', 2);
  const apex = clamp(you.len * 0.12, 0.5, 32), v = Math.max(you.v, cruise(you.len) * 1.3), heavy = ss(8, 55, you.len * 0.6), ratio = (1 + 2.5 * heavy) / (1 + 0.8 * heavy), S = you.len * 0.75, run = (S + Math.sqrt(Math.max(0, S * S - 32 / 3 * apex * apex))) / 2;
  const gUp = clamp(2 * apex * ((1 + 1 / Math.sqrt(ratio)) * v / run) ** 2, 9.8 * (1 + 0.8 * heavy), 39.2), gDown = gUp * ratio, b = PUSH / 2, up = gUp * (-b + Math.sqrt(b * b + 2 * (apex + depth) / gUp)), peak = b * up + up * up / (2 * gUp), T = PUSH + up / gUp + Math.sqrt(2 * Math.max(0, peak - depth + R * 0.3) / gDown);
  for (const f of [0.85, 1, 1.15]) { const x = you.x + Math.sin(you.yaw) * v * T * f, z = you.z + Math.cos(you.yaw) * v * T * f; if (deadly(x, z, R + 0.5)) return say('No room to launch that way: you would land in the water.', 2.5); }
  Object.assign(you, { air: true, deep: false, push: PUSH, more: 0, up, gUp, gDown, v0: you.v, leapV: v, stam: you.stam - 0.1 }); sound.thud(R * 0.7);
}
// T: your sandlings bind into a worm, or the worm comes apart into sandlings.
const LONGEST = 115, NEED = 12, partsOf = (len) => Math.round(clamp(20 + len * 2.2, 26, 214));
const held = () => you.split != null || you.wake != null;   // (she's coming apart, or not awake yet: she can't move)
// Ctrl+Shift+X: one more sandling. As a worm, she grows by one sandling's worth.
function oneMore() {
  if (you.binding || held()) return;
  if (you.kind === 'worm') {
    const n = partsOf(you.len) + 1, len = (n - 20) / 2.2;
    if (partsOf(len) < n) return say(`She already splits into ${n - 1} sandlings, the most there can be.`, 3);
    you.len = Math.max(you.len, len); return say(`One more sandling in her: ${n} if you split.`, 2);
  }
  const l = friends.list, a = rnd(0, 6.28), r = rnd(1, 2), spot = [you.x + Math.cos(a) * r, you.z + Math.sin(a) * r];
  let f = friends.add(...spot, true);
  if (!f) { const i = l.findIndex((o) => !o.with); if (i >= 0) { l.splice(i, 1); f = friends.add(...spot, true); } }   // no room left: a wild one makes way
  const n = l.filter((o) => o.with).length; say(f ? `One more sandling: ${n} with you now.` : `You have ${n} sandlings, the most there can be.`, 2);
}
let quake = 0;   // how hard the sand trembles
function change() {
  if (you.binding || held()) return;
  if (you.kind === 'worm') { if (you.air || you.deep) say('Come up and lie on the sand first.', 2.5); else startSplit(false); return; }
  if (deadly(you.x, you.z, 3)) return say('Too close to open water to bind into a worm. Get further from it, or seal it and wait until it has drained away.', 5);
  if (dryAt(you.x, you.z) < 0.85) return say('You can only bind into a worm on dry sand. Seal a water and wait for the land to dry.', 5);
  if (friends.count < NEED) return say(`It takes at least ${NEED} sandlings to make a worm. You have ${friends.count} with you.`, 4);
  const n = friends.count, len = clamp(you.mass * clamp(n / partsOf(you.mass), 0.45, 1), 6, LONGEST), R = girth(len), line = bed(len), side = (s, k) => { const p = line(s), q = line(s + 0.5), l = Math.hypot(p.x - q.x, p.z - q.z) || 1; return { x: p.x + (p.z - q.z) / l * k * R, z: p.z - (p.x - q.x) / l * k * R }; }, h = line(0), h2 = line(0.5);
  const tGather = clamp(2 + len * 0.05, 2.6, 4.6), tJoin = 3.4 + Math.min(len, 100) * 0.018;
  you.binding = { t: 0, n, len, tGather, tJoin, from: 1.05, ring: 103, press: Math.sqrt(2 * R * len / n), head: { x: h.x, z: h.z, yaw: Math.atan2(h.x - h2.x, h.z - h2.z) }, line, dist: rig.dist }; friends.job = null; friends.lineUp((u, k) => side(u * len, k), n); you.v = 0; say('Skin to skin, you bind together…', 4); sound.thud(0.6);
}
// Where the new worm will lie: a gentle curve through where you are, over dry sand and clear of big trees as far as there's room.
function bed(len) {
  const R = girth(len), make = (a, k) => { const s = Math.sin(a), c = Math.cos(a), hx = you.x + s * len * k, hz = you.z + c * len * k; return (d) => { const w = len * 0.05 * Math.sin(d / len * 6.283) * ss(0, 0.3, d / len); return { x: hx - s * d + c * w, z: hz - c * d - s * w }; }; };
  let best = null, top = -1e9;
  for (let i = 0; i < 16; i++) for (const k of [0.5, 0.75, 0.25]) {
    const a = you.yaw + i * 0.3927, at = make(a, k); let v = -0.6 * Math.abs(angleTo(you.yaw, a)) - Math.abs(k - 0.5) * 2;
    for (let j = -1; j <= 14; j++) { const p = at(len * j / 14), wet = deadly(p.x, p.z, R + 1); v -= wet ? 12 : (1 - ss(0.4, 0.85, dryAt(p.x, p.z))) * 5; for (const b of jungle.blockCells.get(Math.floor(p.x / 6) + ',' + Math.floor(p.z / 6)) || []) if (b.r > R * 2.2 + 0.12 && Math.hypot(p.x - b.x, p.z - b.z) < b.r + R) v -= 2; }
    if (v > top) { top = v; best = at; }
  }
  return best;
}
// You are the head: you crawl to your place at the front.
function toPlace(dt) {
  const b = you.binding, h = b.head, d = Math.hypot(h.x - you.x, h.z - you.z), x = you.x, z = you.z;
  if (d > 1.2 && b.t < b.tGather) { you.yaw += clamp(angleTo(you.yaw, Math.atan2(h.x - you.x, h.z - you.z)), -7 * dt, 7 * dt); you.v += clamp(clamp(d / Math.max(0.4, b.tGather * 0.85 - b.t), 1.5, 14) - you.v, -20 * dt, 14 * dt); walk(you, you.v * dt); }
  else { const k = Math.min(1, dt * 2.5); you.x += (h.x - you.x) * k; you.z += (h.z - you.z) * k; you.v = 0; you.yaw += clamp(angleTo(you.yaw, h.yaw), -3 * dt, 3 * dt); }
  you.ph += dt * (1.5 + Math.hypot(you.x - x, you.z - z) / dt * 6);
}
// 1 they gather in her shape, 2 her body closes over them from tail to head, 3 (wake) she comes to.
function bind(dt) {
  const b = you.binding, R = girth(b.len); b.t += dt; const all = b.tGather + b.tJoin, k = clamp((b.t - b.tGather) / b.tJoin, 0, 1);
  rig.dist = b.dist + (3 + b.len * 1.1 - b.dist) * ss(0.1, 0.95, b.t / all); quake = 0.12 + 0.6 * k; shake = Math.max(shake, 0.05 + 0.3 * k * Math.min(1, 0.4 + R * 0.4));
  if (k <= 0) { if (Math.random() < dt * 12) { const p = b.line(Math.random() * b.len); puffs.burst(p.x, p.z, 0.4, 1); } return; }
  if (!b.body) { const o = 0.35 * R; b.body = { x: b.head.x, z: b.head.z, yaw: b.head.yaw, len: b.len, o, hy: groundAt(b.head.x, b.head.z) + o }; worm.layAlong(b.line, o); worm.open = 0; worm.show(true); sound.thud(R * 0.5); }
  b.from = 1.05 - 1.17 * k; worm.from = b.from; worm.ripple = 0.8 * (1 - ss(0.8, 1, k));
  for (; b.ring > 0 && b.ring / 103 > b.from; b.ring--) {   // the ring that closes now: dust, and whatever grew or stood there goes
    const p = b.line(b.ring / 103 * b.len), g = Math.max(0.2, R * worm.thick[b.ring]); clearPlants(p.x, p.z, 0, g, 1, 0); if (b.ring % 3 === 0) puffs.burst(p.x, p.z, g * 1.1, 3); if (b.ring % 17 === 0) sound.thud(R * 0.35);
    for (const q of jungle.blockCells.get(Math.floor(p.x / 6) + ',' + Math.floor(p.z / 6)) || []) if (q.parts && q.r < R * 2.2 + 0.12 && Math.hypot(q.x - p.x, q.z - p.z) < q.r + g * 1.05 && dryAt(q.x, q.z) > 0.6) jungle.fell(q, q.x - p.x || 1, q.z - p.z);
  }
  if (k < 1) return;
  Object.assign(you, { binding: null, kind: 'worm', len: b.len, hp: 1, stam: 1, o: b.body.o, hy: b.body.hy, x: b.head.x, z: b.head.z, yaw: b.head.yaw, vo: 0, v: 0, deep: false, air: false, wake: 0 });
  friends.bound(); worm.from = -1; worm.ripple = 0; quake = 0; save();
}
function wake(dt) {
  const R = girth(you.len), T = 2.2, was = you.wake; you.wake += dt; const t = you.wake; you.v = 0;
  worm.open = ss(0.5, 1.3, t); worm.shiver = ss(0.8, 1.2, t) * ss(T, 1.6, t); if (was < 0.8 && t >= 0.8) { boom(R); say(`You are a worm, ${size1(you.len)} long.`, 4); }
  if (worm.shiver > 0.2) for (let i = 0; i < 3; i++) if (Math.random() < dt * 45) { const p = worm.spine[Math.random() * 90 | 0], a = rnd(0, 6.28); puffs.add(p.x, p.y + R, p.z, Math.cos(a) * R * 2, rnd(0.5, 2) * R, Math.sin(a) * R * 2, R * rnd(0.5, 1.2), rnd(0.8, 1.6)); }
  if (t >= T) { you.wake = null; worm.open = 1; worm.shiver = 0; }
}
// She comes apart: 1 she settles into the sand, 2 her skin ripples, 3 ring by ring from the tail she is sandlings again. Broken (no health left), it's over in three seconds.
function startSplit(broken) { you.split = 0; you.wake = null; worm.open = 1; worm.shiver = 0; you.apart = { t: 0, rest: broken ? 0.9 : 2.8, T: broken ? 2.1 : 3.4 + Math.min(you.len, 100) * 0.036, dist: rig.dist }; you.broken = broken; you.parts = Math.max(NEED + 4, Math.round(partsOf(you.len) * (broken ? 0.6 : 1))); you.born = 0; you.mass = you.len * (broken ? 0.4 : 1); if (broken) say('You break apart. But your sandlings live on…', 5); sound.thud(1); }
function comeApart(dt) {
  const a = you.apart, R = girth(you.len), last = worm.spine.length - 1; a.t += dt; you.v = 0; you.split = clamp((a.t - a.rest) / a.T, 0, 1); const s = you.split, u = 1 - s;
  worm.sunk = 0.6 * ss(0, a.rest * 0.55, a.t); worm.ripple = ss(a.rest * 0.35, a.rest, a.t); worm.cut = s > 0 ? u : 1; worm.open = Math.max(0.02, ss(0, 0.14, u)); quake = 0.5 * worm.ripple; shake = Math.max(shake, 0.12 * worm.ripple);
  rig.dist = a.dist + (5.5 - a.dist) * ss(0.25, 1, s);
  if (Math.random() < dt * 14) { const p = worm.spine[Math.random() * u * last | 0]; puffs.burst(p.x, p.z, R * 1.1 + 0.2, 1); }
  while (you.born < Math.floor(you.parts * s)) {
    const i = Math.min(last, Math.round((1 - you.born / you.parts) * last)), q = worm.spine[i], q2 = worm.spine[Math.max(0, i - 2)], l = Math.hypot(q2.x - q.x, q2.z - q.z) || 1, k = you.born % 2 ? 1 : -1, nx = (q2.z - q.z) / l * k, nz = -(q2.x - q.x) / l * k, w = R * worm.thick[i], f = friends.add(q.x + nx * w * rnd(0.2, 0.8), q.z + nz * w * rnd(0.2, 0.8), true);
    if (f) { const d = w + rnd(0.8, 3); f.loose = true; f.hx = q.x + nx * d + rnd(-1, 1); f.hz = q.z + nz * d + rnd(-1, 1); f.yaw = Math.atan2(nx, nz) + rnd(-0.6, 0.6); } you.born++; if (you.born % 3 === 0) puffs.burst(q.x, q.z, R * 0.8 + 0.3, 2);
  }
  if (s < 1) return;
  you.split = you.apart = null; you.kind = 'sand'; for (const f of friends.list) f.loose = false; quake = 0; worm.plain(); you.next = you.next <= you.len ? Math.min(100, Math.ceil((you.len + 15) / 10) * 10) : you.next; you.o = 0; worm.show(false); rig.dist = 5.5; puffs.burst(you.x, you.z, 0.8, 6); if (!you.broken) say(`You come apart into ${you.parts} sandlings. They'll seal water with you.`, 5); save();
}
const size1 = (m) => (m < 10 ? m.toFixed(1) : Math.round(m)) + ' m'; let shake = 0;
const at = new THREE.Vector3(), cam = new THREE.Vector3();
function aim(dt) {
  const big = you.kind === 'worm'; shake *= Math.exp(-3 * dt);
  at.set(you.x, you.y + (big ? girth(you.len) * 0.8 * (you.split ? 1 - you.split : 1) : you.binding && you.binding.body ? 0.28 + girth(you.binding.len) * 0.8 * clamp(1 - you.binding.from, 0, 1) : 0.28) + rig.dist * 0.06, you.z); 
  const c = Math.cos(rig.pitch); cam.set(at.x + Math.sin(rig.yaw) * c * rig.dist, at.y + Math.sin(rig.pitch) * rig.dist, at.z + Math.cos(rig.yaw) * c * rig.dist);
  cam.y = Math.max(cam.y, groundAt(cam.x, cam.z) + waterLift(cam.x, cam.z) + 0.32);
  camera.position.lerp(cam, dt > 0.5 ? 1 : Math.min(1, dt * 16)); camera.lookAt(at); if (shake > 0.01) { camera.rotation.x += rnd(-1, 1) * shake * 0.02; camera.rotation.z += rnd(-1, 1) * shake * 0.02; } U.uYou.value.set(you.x, you.y + 0.15, you.z); U.uSolid.value += ((big && you.split == null) || you.binding ? -1 : 1) * Math.min(1, dt * 1.5); U.uSolid.value = clamp(U.uSolid.value, 0, 1);
}

// ---------- sound: birds and lapping water, fading to wind ----------
const sound = {
  start() {
    if (this.c) return; const c = this.c = new AudioContext(), b = c.createBuffer(1, c.sampleRate * 3, c.sampleRate), d = b.getChannelData(0); for (let i = 0, l = 0; i < d.length; i++) d[i] = l = l * 0.6 + (Math.random() * 2 - 1) * 0.4;
    this.out = c.createGain(); this.out.gain.value = 0.7 * (settings.vol ?? 1); this.out.connect(c.destination);
    const bed = (type, f, q) => { const s = c.createBufferSource(); s.buffer = b; s.loop = true; const k = c.createBiquadFilter(), g = c.createGain(); k.type = type; k.frequency.value = f; k.Q.value = q; g.gain.value = 0; s.connect(k).connect(g).connect(this.out); s.start(rnd(0, 2)); return g.gain; };
    this.leaves = bed('bandpass', 2600, 0.4); this.lap = bed('bandpass', 620, 0.8); this.wind = bed('lowpass', 380, 0.6); this.rumble = bed('lowpass', 95, 1.2); this.next = 0; this.music = new NightMusic(c, this.out);
  },
  // A deep thump: landing, a tree coming down, binding.
  thud(R) { if (!this.c || this.off) return; const c = this.c, t = c.currentTime, o = c.createOscillator(), g = c.createGain(), v = clamp(0.18 + R * 0.16, 0, 0.6); o.frequency.setValueAtTime(95 - Math.min(40, R * 12), t); o.frequency.exponentialRampToValueAtTime(28, t + 0.5); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.7); o.connect(g).connect(this.out); o.start(t); o.stop(t + 0.75); },
  // A Mudtusk's snort: he's about to charge.
  snort() { if (!this.c || this.off) return; const c = this.c, t = c.currentTime; for (const [s, l] of [[0, 0.16], [0.24, 0.34]]) { const o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(92, t + s); o.frequency.exponentialRampToValueAtTime(48, t + s + l); f.type = 'lowpass'; f.frequency.value = 420; g.gain.setValueAtTime(0.0001, t + s); g.gain.exponentialRampToValueAtTime(0.22, t + s + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + s + l); o.connect(f).connect(g).connect(this.out); o.start(t + s); o.stop(t + s + l + 0.02); } },
  // The Lantern cat: a growl before it leaps, a hiss when it's angry.
  growl(pan = 0, k = 1) { if (!this.c || this.off) return; const c = this.c, t = c.currentTime, p = new StereoPannerNode(c, { pan }), o = c.createOscillator(), w = c.createOscillator(), wg = c.createGain(), f = c.createBiquadFilter(), g = c.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(62, t); o.frequency.linearRampToValueAtTime(84, t + 0.85); w.frequency.value = 27; wg.gain.value = 0.09; w.connect(wg).connect(g.gain); f.type = 'lowpass'; f.frequency.value = 520; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.2 * k, t + 0.25); g.gain.linearRampToValueAtTime(0.0001, t + 0.95); o.connect(f).connect(g).connect(p).connect(this.out); o.start(t); w.start(t); o.stop(t + 0.97); w.stop(t + 0.97); },
  hiss(pan = 0, k = 1) { if (!this.c || this.off) return; const c = this.c, t = c.currentTime, p = new StereoPannerNode(c, { pan }), n = c.sampleRate * 0.5 | 0, b = c.createBuffer(1, n, c.sampleRate), a = b.getChannelData(0); for (let i = 0; i < n; i++) a[i] = Math.random() * 2 - 1; const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = b; f.type = 'bandpass'; f.frequency.value = 3800; f.Q.value = 0.8; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.16 * k, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.48); s.connect(f).connect(g).connect(p).connect(this.out); s.start(t); },
  mute() { if (this.c) { this.off = !this.off; this.out.gain.value = this.off ? 0 : 0.7 * (settings.vol ?? 1); } },
  step(dry) {
    if (!this.c) return; const t = this.c.currentTime, near = ss(14, 0, pond.nearD) * ss(-3.2, -0.2, pond.near.level);
    this.leaves.setTargetAtTime(0.05 * (1 - dry), t, 0.5); this.lap.setTargetAtTime(near * (0.1 + 0.05 * Math.sin(t * 1.9)), t, 0.3); this.wind.setTargetAtTime(0.03 + 0.4 * dry * (0.8 + 0.2 * Math.sin(t * 0.6)), t, 0.6);
    this.rumble.setTargetAtTime(quake > 0 ? quake : you.kind === 'worm' ? Math.min(1.1, Math.abs(you.v) * 0.05 * (0.5 + girth(you.len) * 0.5)) : 0, t, 0.2);
    this.music.update(air.night);
    if (t > this.next && !this.off) { this.next = t + rnd(0.5, 2.6) / Math.max(0.02, 1 - dry * 1.05); if (dry < 0.9) air.night > 0.5 ? cats.hush || this.cricket(t) : this.bird(t); }
  },
  cricket(t) { const c = this.c, f = rnd(3600, 4800), p = c.createStereoPanner(), o = c.createOscillator(), g = c.createGain(), n = 3 + (Math.random() * 4 | 0), v = rnd(0.004, 0.012); p.pan.value = rnd(-0.9, 0.9); o.frequency.value = f; g.gain.setValueAtTime(0, t);
    for (let i = 0; i < n; i++) { g.gain.linearRampToValueAtTime(v, t + i * 0.07 + 0.015); g.gain.linearRampToValueAtTime(0, t + i * 0.07 + 0.05); } o.connect(g).connect(p).connect(this.out); o.start(t); o.stop(t + n * 0.07 + 0.1); },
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
// The great lake is the goal: you needn't seal every water yourself. Once it has dried out, others see to the rest, six waters at a time, the nearest to the lake first, but never one in your sight.
const great = waters.find((w) => w.r > 300); let ended = 0, crews = [];   // (ended: 1 = won, 2 = and End game or Continue playing chosen)
function others(dt) {
  if (!ended) { if (!great.done || great.level > great.gone || msgT > 0) return; ended = 1; save(); }
  if (ended === 1) $('win').classList.add('on');
  if (pond.sealed === waters.length) return;
  while (crews.length < 6) {
    let w = null, best = 1e9; for (const q of waters) if (!q.done && !crews.some((c) => c.w === q) && Math.hypot(q.x - you.x, q.z - you.z) - q.max > 300) { const d = Math.hypot(q.x - great.x, q.z - great.z); if (d < best) { best = d; w = q; } }
    if (!w) break; w.fill ||= new Float32Array(w.seg); crews.push({ w, t: 0, T: 15 + w.r * 0.35 });
  }
  crews = crews.filter((c) => {
    const { w } = c; if (w.done) return false; c.t += dt; const k = Math.min(1, c.t / c.T); if (k === 1) w.others = true; else if (c.t - (c.last || 0) < 1) return true; c.last = c.t;   // (a step a second will do)
    for (let i = 0; i < w.seg; i++) if (w.fill[i] < k) w.fill[i] = k; w.moved = w.dirty = true;
    if (k === 1 && waters.every((q) => q.done || q === w)) say('The last water is gone. All of Arakkis is desert.', 10); return k < 1;
  });
}
let msgT = 0, step1 = 0; const say = (t, s = 6) => { $('msg').textContent = t; $('msg').style.opacity = 1; msgT = s; };
const wayTo = (w) => { const a = Math.atan2(w.x - you.x, w.z - you.z), d = angleTo(rig.yaw + Math.PI, a), s = Math.abs(d); return s < 0.5 ? 'ahead' : s > 2.4 ? 'behind you' : (s < 1.2 ? 'ahead, ' : '') + (d > 0 ? 'left' : 'right'); };
let againT = 0, swimT = 0, shortOf = null;
// The green bar. A worm: how far she has eaten her way to the next 10 m. Sandlings: how much of the worm they could bind into is here.
function eatBar() {
  let k, s;
  if (you.kind === 'worm') { const a = Math.floor(you.len / 10) * 10, b = Math.min(LONGEST, a + 10); k = (you.len - a) / (b - a); s = you.len >= LONGEST ? 'fully grown' : `eating: ${Math.floor(k * 100)}% of the way to ${b} m`; s += ` · ${partsOf(you.len)} sandlings if you split`; }
  else { const n = you.binding ? you.binding.n : friends.count, all = partsOf(you.mass); k = Math.min(1, n / all); s = n < NEED ? `${n} of the ${NEED} sandlings it takes to make a worm` : `together: a ${size1(clamp(you.mass * clamp(n / all, 0.45, 1), 6, LONGEST))} worm${n < all ? ` (${all} sandlings: ${size1(clamp(you.mass, 6, LONGEST))})` : ''}`; if (n < NEED) k = n / NEED; }
  $('eat').firstElementChild.style.width = clamp(k, 0, 1) * 100 + '%'; $('grown').textContent = s;
}
function tell(dt) {
  eatBar();
  msgT -= dt; againT -= dt; if (msgT < 0) $('msg').style.opacity = 0;
  const w = pond.near, rd = pond.nearD, pc = Math.floor(w.sealed * 100), tip = (n, t, s) => { if (step1 < n) { step1 = n; say(t, s); } };
  if (you.kind === 'sand') {
    if (friends.count > 0) tip(1, 'Other sandlings follow you. Take them along the trail to the water.', 7);
    if (rd < 7) tip(2, 'Water. Swim along its edge: your skin joins the others\' and walls it off.', 7);
    if (rd > 30) shortOf = null; else if (rd < 5 && !w.done && shortOf !== w && friends.count < needed(w)) { shortOf = w; say(`The wall won't hold: ${w.name.replace(/^a /, 'this ')} needs ${needed(w)} sandlings, and you have ${friends.count}. Find wild ones, or split a longer worm.`, 8); }
    if (pc >= 50) tip(3, 'Half the pond is walled off. The jungle is starting to feel it…', 5);
  }
  if (pond.just) { const s = pond.just, n = pond.sealed; pond.just = null; you.mass += 1.5 + s.r * 0.035; if (n > 1) say(waters.every((q) => q.done) ? 'The last water is gone. All of Arakkis is desert.' : pond.cut ? 'Sealed! The river that ran out of it is drying up: its bed will be a road of sand.' : `Sealed! ${n} waters are walled off.${n === 2 ? ' Between sealed waters the land dries out too: your deserts will grow together.' : ''}`, 7); pond.cut = null; save(); }
  others(dt);
  if (waters[0].done && !ended) tip(4, 'The water is sealed! Without it, the jungle begins to die.', 7);
  if (waters[0].done && !ended && waters[0].level < -1.7) tip(5, 'Something was lying under the water all along…', 7);
  if (you.kind === 'sand' && step1 < 7 && waters[0].front > 62 && friends.count >= NEED && dryAt(you.x, you.z) > 0.9 && !you.binding) { step1 = 7; say('The sand is deep enough now. Press T: you and your sandlings bind together into a worm.', 10); }
  if (you.kind === 'worm') {
    if (you.hp > 0.99 && msgT < 0) tip(8, 'Swim over fresh sand to feed and grow. Wet ground hurts you, and water is deadly.', 8);
    if (you.len > 9 && msgT < 0) tip(9, 'Z dives under the sand. Down there, Space launches you out of it.', 6);
    if (you.len > 12 && msgT < 0) tip(10, 'To reach more water, press T: you come apart into sandlings again. The bigger you are, the more there are. (N: map)', 10);
    if (you.len >= you.next && msgT < 0) { say(`You are ${size1(you.len)} long! You could split into ${partsOf(you.len)} sandlings (T) and take on a big lake. Or stay a worm: it's up to you.`, 10); you.next = you.next >= 100 ? 1e9 : you.next + 20; }
  }
  if (deepT > 0 && !w.done) { deepT = 0; if (msgT < 0) say('Too deep. Stay along the edge.', 2); }
  if (you.kind === 'sand' && swim(you) && msgT < 0 && !swimT) { swimT = 1; say('You can swim across rivers. A worm can\'t.', 4); }
  if (edgeT > 0) { edgeT = 0; if (msgT < 0) say('This is the edge of the jungle.', 2); }
  if (you.kind === 'worm') {
    const e = larder.fresh(you.x, you.z, dt);
    $('goal').textContent = `Worm, ${size1(you.len)} long`; $('bar').firstElementChild.style.width = you.hp * 100 + '%';
    $('info').textContent = `health ${Math.ceil(you.hp * 100)}% · ${!e ? 'no fresh sand near: split up (T) to seal more water' : e.d < 22 ? 'feeding on fresh sand' : `fresh sand ${Math.round(e.d / 5) * 5} m ${wayTo(e)}`}${you.stam < 0.98 ? ` · surge ${Math.round(you.stam * 100)}%` : ''}`; return;
  }
  const next = nearestWater(you.x, you.z, (q) => !q.done);
  const need = next ? needed(next.w) : 0, few = friends.count < need;
  $('goal').textContent = !next ? 'All the water is gone' : next.d < 12 && few ? `${next.w.name.replace(/^a /, 'This ').replace(/^t/, 'T')} needs ${need} sandlings. You have ${friends.count}.` : next.d < 12 ? `${next.w.name[0].toUpperCase() + next.w.name.slice(1)}: ${Math.floor(next.w.sealed * 100)}% walled off` : `Nearest water: ${next.w.name}, ${Math.round(next.d / 5) * 5} m ${wayTo(next.w)}${few ? ` (needs ${need} sandlings)` : ''}`;
  $('bar').firstElementChild.style.width = (next && next.d < 12 ? next.w.sealed * 100 : 0) + '%';
  $('info').textContent = `${friends.count} sandlings with you · ${pond.sealed} water${pond.sealed === 1 ? '' : 's'} sealed${you.stam < 0.98 ? ` · dash ${Math.round(you.stam * 100)}%` : ''}`;
}

// ---------- the map (N): green jungle turning to sand ----------
let mapOn = false, mapT = 0;
// Very small in the corner; N makes it big and small again.
function showMap(big) { mapOn = big; mapT = 0; $('map').className = big ? '' : 'small'; $('mapc').width = $('mapc').height = big ? 720 : 300; drawMap(); drawYou(); }
const mapBase = document.createElement('canvas'), joins = document.createElement('canvas'), JM = 160; let joinV = null, joinRow = 0, joinIm = null;
// Where the land between sealed waters has dried, as a small picture: worked out a few rows at a time (n), over and over.
function drawJoins(n) {
  if (!joinV) { joins.width = joins.height = JM; joinV = new Float32Array(JM * JM); joinIm = joins.getContext('2d').createImageData(JM, JM); }
  if (pond.sealed < 2) return;
  for (; n > 0; n--) {
    for (let i = 0, j = joinRow; i < JM; i++) { const k = j * JM + i, v = joinV[k] = joined(MID.x + ((i + 0.5) / JM - 0.5) * SIZE, MID.z + ((j + 0.5) / JM - 0.5) * SIZE); joinIm.data.set([226, 164, 95, 255 * ss(-10, 28, v)], k * 4); }
    if (++joinRow === JM) { joinRow = 0; joins.getContext('2d').putImageData(joinIm, 0, 0); }
  }
}
let mapGreen = null;   // the leafy background, painted once
function drawMap() {
  const c = mapBase, g = c.getContext('2d'); c.width = c.height = 720; const S = c.width, k = S / SIZE, px = (x) => (x - MID.x) * k + S / 2, pz = (z) => (z - MID.z) * k + S / 2, dot = (x, z, r, col) => { g.fillStyle = col; g.beginPath(); g.arc(px(x), pz(z), r, 0, 7); g.fill(); };
  if (!mapGreen) {
    g.fillStyle = '#3d6428'; g.fillRect(0, 0, S, S); g.fillStyle = 'rgba(20,45,14,0.35)'; for (let i = 0; i < 1400; i++) { g.beginPath(); g.arc((i * 7919) % S, (i * 6151 + (i >> 3) * 97) % S, 2 + (i % 5), 0, 7); g.fill(); }
    g.strokeStyle = 'rgba(214,178,120,0.55)'; g.lineWidth = 1.4; for (const l of trails) { g.beginPath(); l.forEach(([x, z], i) => g[i ? 'lineTo' : 'moveTo'](px(x), pz(z))); g.stroke(); }
    mapGreen = document.createElement('canvas'); mapGreen.width = mapGreen.height = S; mapGreen.getContext('2d').drawImage(c, 0, 0);
  } else g.drawImage(mapGreen, 0, 0);
  if (!joinV) drawJoins(JM); g.imageSmoothingQuality = 'high'; g.drawImage(joins, 0, 0, S, S);
  g.fillStyle = '#e2a45f'; for (const w of waters) if (w.front > 4) { g.beginPath(); const n = w.front > 90 ? 120 : 40; for (let i = 0; i < n; i++) { const a = i / n * 6.2832, r = isDesert.reach(w, a); g.lineTo(px(w.x + Math.cos(a) * r), pz(w.z + Math.sin(a) * r)); } g.fill(); }
  dot(START.x, START.z, 2.5, '#e2a45f');
  // Water that isn't sealed keeps its banks green, also inside the desert.
  g.strokeStyle = g.fillStyle = g.createPattern(mapGreen, 'no-repeat'); g.lineJoin = g.lineCap = 'round'; g.lineWidth = 8;
  for (const r of rivers) if (!r.done) { g.beginPath(); r.line.forEach(([x, z], i) => g[i ? 'lineTo' : 'moveTo'](px(x), pz(z))); g.stroke(); }
  for (const w of waters) if (!w.done) { g.beginPath(); g.arc(px(w.x), pz(w.z), Math.max(2.6, w.r * k) + 3.2, 0, 7); g.fill(); }
  g.lineCap = 'round'; for (const r of rivers) { const wet = r.level > -1.5; if (!wet && r.front < 4) continue; g.strokeStyle = wet ? '#4aa3c8' : '#e2a45f'; g.lineWidth = wet ? 2 : 3; g.beginPath(); r.line.forEach(([x, z], i) => g[i ? 'lineTo' : 'moveTo'](px(x), pz(z))); g.stroke(); }
  g.fillStyle = 'rgba(120,66,28,0.6)'; for (const id of larder.eaten) g.fillRect(px((Math.floor(id / 2048) - 1024) * CELL), pz((id % 2048 - 1024) * CELL), CELL * k + 0.3, CELL * k + 0.3);
  for (const w of waters) { if (w.done && w.level < -3) { dot(w.x, w.z, 2, '#b8763a'); continue; } dot(w.x, w.z, Math.max(2.6, w.r * k), '#4aa3c8'); if (w.sealed > 0) { g.strokeStyle = '#ffd9a0'; g.lineWidth = 2; g.beginPath(); g.arc(px(w.x), pz(w.z), Math.max(2.6, w.r * k) + 2, 0, 6.284 * w.sealed); g.stroke(); } }
  if (!mapOn) return;   // (the words are only on the big map)
  let sand = 0; const n = 100; for (let i = 0; i < n * n; i++) { const x = MID.x + ((i % n + 0.5) / n - 0.5) * SIZE, z = MID.z + (((i / n | 0) + 0.5) / n - 0.5) * SIZE; if (joinV[(((z - MID.z) / SIZE + 0.5) * JM * 0.99999 | 0) * JM + (((x - MID.x) / SIZE + 0.5) * JM | 0)] > 9 || waters.some((w) => w.front > 4 && Math.hypot(x - w.x, z - w.z) < w.max + w.front - 9)) sand++; }
  $('mapt').textContent = `${(sand / n / n * 100).toFixed(sand < 1000 ? 1 : 0)}% desert · ${pond.sealed} water${pond.sealed === 1 ? '' : 's'} sealed · ${!ended ? 'goal: dry out the great lake in the north' : pond.sealed < waters.length ? 'others are sealing the rest' : 'no water left'}${larder.eaten.size ? ' · dark patches: already fed on' : ''}`;
}

// You on it: every frame, so the arrow turns with you.
function drawYou() {
  const c = $('mapc'), g = c.getContext('2d'), S = c.width, k = S / SIZE; g.imageSmoothingQuality = 'high'; g.drawImage(mapBase, 0, 0, S, S);
  g.save(); g.translate((you.x - MID.x) * k + S / 2, (you.z - MID.z) * k + S / 2); g.rotate(Math.PI - you.yaw); if (!mapOn) g.scale(1.5, 1.5); g.fillStyle = '#fff'; g.strokeStyle = '#222'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, -9); g.lineTo(6, 7); g.lineTo(0, 3); g.lineTo(-6, 7); g.closePath(); g.fill(); g.stroke(); g.restore();
}

// ---------- your progress, kept in this browser (test pages, ?nosave, only remember it until the tab is closed) ----------
const KEY = jungleKey(), STORE = /[?&]nosave\b/.test(location.search) ? sessionStorage : localStorage;
function save() {
  const o = { t: Date.now(), sex: you.sex, sky: Math.round(air.t), x: +you.x.toFixed(1), z: +you.z.toFixed(1), yaw: +you.yaw.toFixed(2), tip: step1, end: ended, kind: you.kind === 'worm' && you.split == null ? 'worm' : 'sand', len: +you.len.toFixed(2), mass: +you.mass.toFixed(2), hp: +you.hp.toFixed(2), next: Math.min(you.next, 999), n: (you.binding ? you.binding.n : friends.count + friends.list.filter((f) => f.held).length) + (you.split != null ? you.parts - you.born : 0), ate: larder.pack(), bur: buried.pack(), down: [...jungle.felled].slice(-1500).join(' '), w: waters.filter((w) => w.fill || w.done).map((w) => [w.id, w.done ? Math.max(1, Math.round(w.t)) : 0, w.done ? '' : Array.from(w.fill, (f) => Math.round(f * 9)).join('')]) };
  try { STORE.setItem(KEY, JSON.stringify(o)); } catch {}
}
let gone = false; function forget() { gone = true; try { STORE.setItem(KEY, JSON.stringify({ t: Date.now(), sex: you.sex })); } catch {} }   // (still the same worm: only the jungle starts over)
function restore() {
  let o; try { o = JSON.parse(STORE.getItem(KEY)); } catch {} if (o && (o.sex === 'F' || o.sex === 'M')) you.sex = o.sex; if (!o || !Array.isArray(o.w) || !isFinite(o.x + o.z + o.yaw)) return false;
  Object.assign(you, { x: o.x, z: o.z, yaw: o.yaw }); step1 = o.tip || 0; if (o.sky >= 0 && o.sky < 900) air.t = o.sky; larder.unpack(o.ate); buried.unpack(o.bur); for (const t of String(o.down || '').split(' ')) if (t) jungle.felled.add(t);
  const num = (v, d, a, b) => (isFinite(v) && v != null ? clamp(+v, a, b) : d); ended = num(o.end, 0, 0, 2); you.mass = num(o.mass, 10, 6, 120); you.next = num(o.next, 60, 60, 999); you.saved = { worm: o.kind === 'worm', n: num(o.n, 0, 0, 240) };
  if (you.saved.worm) { you.kind = 'worm'; you.len = num(o.len, 6, 6, LONGEST); you.hp = num(o.hp, 1, 0.1, 1); }
  for (const [id, t, f] of o.w) { const w = waters[id]; if (!w) continue; if (t) { w.done = true; w.sealed = 1; w.t = t; w.front = 0.01; w.fill = new Float32Array(w.seg).fill(1); } else if (f && f.length === w.seg) { w.fill = Float32Array.from(f, (c) => c / 9); w.moved = true; } }
  return true;
}
addEventListener('pagehide', () => { if (!gone && window.__cradle.ready) save(); }); addEventListener('visibilitychange', () => { if (document.hidden && !gone && window.__cradle.ready) save(); });
$('again').onclick = () => { $('again').blur(); if (againT > 0) { forget(); location.reload(); } else { againT = 4; say('Click again to start all over (your progress here is lost).', 4); } };   // (not a key: R tilts the camera, as in the desert)
const goHome = () => { save(); location.href = 'index.html' + (STORE === sessionStorage ? '?nosave' : ''); }; $('home').onclick = goHome;
$('goon').onclick = () => { $('goon').blur(); ended = 2; $('win').classList.remove('on'); save(); }; $('end').onclick = () => { ended = 2; goHome(); };

// ---------- the loop ----------
const speck = new THREE.WebGLRenderTarget(1, 1), blind = new THREE.PerspectiveCamera(1, 1, 0.01, 0.02); blind.position.y = -5000;
let shadowT = 0, cullT = 0, seen = null, fps = 60, hud = 0, frame = 0, dryness = 0, saveT = 10;
function dryRound() { let s = 0; for (let i = 0; i < 12; i++) { const a = i * 2.4, r = 6 + i * 6; s += dryAt(you.x + Math.cos(a) * r, you.z + Math.sin(a) * r); } return s / 12; }
function mood(dry) {
  scene.fog.color.lerpColors(AIR.green, AIR.dust, dry); scene.fog.density = 0.0095 - 0.001 * dry; sky.material.uniforms.b.value.lerpColors(AIR.topG, AIR.topD, dry * 0.8);
  sun.color.lerpColors(AIR.sunG, AIR.sunD, dry); sun.intensity = 6 - 2.0 * dry; hemi.color.lerpColors(AIR.skyG, AIR.skyD, dry); hemi.groundColor.lerpColors(AIR.gndG, AIR.gndD, dry); hemi.intensity = 1.9 - 1.0 * dry; beams.userData.m.opacity = 0.075 * (1 - ss(0.1, 0.7, dry)); motes.material.color.set(dry > 0.4 ? '#e8b283' : '#fff3c4');
  // Then the hour: a low golden sun, blue moonlight, and what glows.
  const { day, dusk, moon, night } = air, sk = sky.material.uniforms, lit = 0.06 + 0.94 * day, wild = night * (1 - ss(0.1, 0.6, dry)); sk.day.value = day; sk.dusk.value = dusk;
  sun.color.lerp(AIR.low, dusk * 0.7); if (air.up < 0) { sun.color.copy(AIR.moon); sun.intensity = (3.4 - 0.9 * dry) * moon; } else sun.intensity *= day * (1 - 0.35 * dusk);
  mc.lerpColors(AIR.nightG, AIR.nightD, dry); scene.fog.color.lerp(AIR.dusk, dusk * 0.35).lerp(mc, 1 - day); sk.b.value.lerp(AIR.nightTop, 1 - day); hemi.color.lerp(AIR.skyN, 1 - day); hemi.groundColor.lerp(AIR.gndN, 1 - day); hemi.intensity = hemi.intensity * day + (4.2 - 2.7 * dry) * (1 - day);
  beams.userData.m.color.set('#fff0c0').lerp(AIR.low, dusk * 0.5).lerp(AIR.moon, 1 - day); beams.userData.m.opacity *= Math.max(day, moon * 0.3); motes.material.color.multiplyScalar(lit).lerp(mc.setRGB(0.25, 2.2, 1.9), wild); motes.material.size = 0.045 + 0.03 * wild; motes.material.opacity = 0.55 + 0.35 * wild;
  puffs.u.uSun.value.multiplyScalar(lit + 0.12 * (1 - day)); if (bloom) { bloom.strength = 0.22 + 0.33 * night; bloom.threshold = 0.9 - 0.35 * night; } if (scene.environment) scene.environmentIntensity = 0.55 * clamp((0.3 + 0.7 * day) / (seen.lit || 1), 0.1, 2);
}
const mc = new THREE.Color();
// The land ahead is made a little at a time, with whatever each frame can spare.
let slack = 5;
function grow(ms) { moveWindow(you.x, you.z); const left = ground.update(you.x, you.z, ms * 0.5); return left + jungle.update(you.x, you.z, left ? ms * 0.5 : ms); }
jungle.buried = buried.eaten;
// The Lantern cat: it hunts sandlings at night. A dash makes it let go; a worm can eat it.
const from = (b) => { const dx = b.x - camera.position.x, dz = b.z - camera.position.z, e = camera.matrixWorld.elements, l = Math.hypot(dx, dz) || 1; return [clamp((dx * e[0] + dz * e[2]) / l, -1, 1) * 0.85, clamp(1.25 - Math.hypot(b.x - you.x, b.z - you.z) / 30, 0.2, 1)]; };   // which ear, and how loud
const close = (b, r = 30) => Math.hypot(b.x - you.x, b.z - you.z) < r, cats = new Cats(scene, pond, {
  block: (x, z) => jungle.blockCells.get(Math.floor(x / 6) + ',' + Math.floor(z / 6)) || [], others: () => friends.list,
  step: (x, z, v) => { if (v > 3 && Math.hypot(x - you.x, z - you.z) < 25) puffs.add(x, groundAt(x, z) + 0.05, z, rnd(-0.3, 0.3), 0.3, rnd(-0.3, 0.3), 0.2, 0.6); },
  growl: (b) => { if (close(b)) sound.growl(...from(b)); }, hiss: (b) => { if (close(b)) sound.hiss(...from(b)); },
  land: (b) => { puffs.burst(b.x, b.z, 0.6, 8); if (close(b, 20)) { shake = Math.max(shake, 0.25); sound.thud(0.4); } }, grab: (b) => { if (close(b, 25)) shake = Math.max(shake, 0.3); },
  hit: (b) => { puffs.burst(b.x, b.z, 0.7, 9); shake = Math.max(shake, 0.4); sound.thud(0.6); },
  eat: (f) => { const i = friends.list.indexOf(f); if (i >= 0) friends.list.splice(i, 1); },
  eaten: (b) => { you.len = Math.min(LONGEST, you.len + 1 / (1 + you.len / 12)); you.hp = Math.min(1, you.hp + 0.1); puffs.burst(b.x, b.z, 1.1, 18); shake = Math.max(shake, 0.25); sound.thud(0.5); },
});
// The Mudtusks: they dig up walls and charge at sandlings. A dash sends one off once he's stunned or out of breath; a worm can eat him.
const NOTHING = [], beasts = new Mudtusks(scene, pond, {
  block: (x, z) => jungle.blockCells.get(Math.floor(x / 6) + ',' + Math.floor(z / 6)) || NOTHING, others: () => friends.list,
  step: (x, z, v) => { if (v > 2 && Math.hypot(x - you.x, z - you.z) < 30) puffs.add(x, groundAt(x, z) + 0.05, z, rnd(-0.4, 0.4), 0.4, rnd(-0.4, 0.4), 0.35, 0.8); },
  scoop: (x, z, b) => { const s = Math.sin(b.yaw), c = Math.cos(b.yaw), y = groundAt(x, z) + waterLift(x, z); for (let i = 0; i < 14; i++) puffs.add(x + rnd(-0.4, 0.4), y + 0.1, z + rnd(-0.4, 0.4), c * b.side * rnd(0.3, 2.4) - s * rnd(-0.5, 1), rnd(1.6, 3.4), -s * b.side * rnd(0.3, 2.4) - c * rnd(-0.5, 1), rnd(0.2, 0.5), rnd(0.6, 1.1), { g: 7 }); if (Math.hypot(x - you.x, z - you.z) < 40) sound.thud(0.25); },
  snort: (b) => { if (Math.hypot(b.x - you.x, b.z - you.z) < 30) sound.snort(); },
  hit: (b) => { puffs.burst(you.x, you.z, 0.7, 10); shake = Math.max(shake, 0.6); sound.thud(1); },
  crash: (b, k) => { puffs.burst(k.x, k.z, 1.1, 16); for (let i = 0; i < 10; i++) puffs.add(k.x + rnd(-0.6, 0.6), groundAt(k.x, k.z) + rnd(0.6, 2.4), k.z + rnd(-0.6, 0.6), rnd(-1, 1), rnd(0, 1.2), rnd(-1, 1), rnd(0.2, 0.5), rnd(0.8, 1.4)); if (Math.hypot(k.x - you.x, k.z - you.z) < 30) { shake = Math.max(shake, 0.4); sound.thud(1.6); } },
  bump: (b) => { puffs.burst(b.x, b.z, 0.8, 8); shake = Math.max(shake, 0.2); sound.thud(0.3); },
  eaten: (b) => { you.len = Math.min(LONGEST, you.len + 1.5 / (1 + you.len / 12)); you.hp = Math.min(1, you.hp + 0.15); puffs.burst(b.x, b.z, 1.4, 24); shake = Math.max(shake, 0.3); sound.thud(0.5); },
});
export function step(dt, draw = true) {
  turnSky(dt); U.uTime.value += dt; critterTime.value = U.uTime.value; frame++;
  steer(dt); if (you.binding) bind(dt); else if (you.wake != null) wake(dt); if (you.split != null) comeApart(dt);
  if (you.kind === 'sand' && !you.fl && pond.work(you.x, you.z, dt * 1.6)) you.ph += dt * 6;
  pond.update(dt, you); you.family = partsOf(you.mass); friends.update(dt, you, walk); beasts.update(dt, you, camera); cats.update(dt, you, camera, air.night); grow(slack); jungle.reclaim(dt, you.x, you.z, (b) => puffs.burst(b.x, b.z, clamp(b.r * 2, 0.4, 2.5), b.kind === 'cane' ? 1 : 6)); jungle.fall(dt, (b, dx, dz) => { if (b.kind !== 'rock') for (let i = 0; i < (b.kind === 'cane' ? 2 : 8); i++) { const k = Math.random() * b.tall; puffs.add(b.x + dx * k, groundAt(b.x + dx * k, b.z + dz * k) + 0.3, b.z + dz * k, rnd(-1.5, 1.5), rnd(0.4, 1.6), rnd(-1.5, 1.5), rnd(0.8, 2), rnd(1, 2)); } if (b.kind === 'tree') sound.thud(0.4); }); jungle.weather(you.x, you.z); jungle.sink(dt); jungle.raise(dt, (x, z, r) => { const a = rnd(0, 6.28), u = x + Math.cos(a) * r, v = z + Math.sin(a) * r; puffs.add(u, groundAt(u, v) + rnd(0.2, r * 0.8), v, rnd(1.5, 3), rnd(0.2, 0.9), rnd(0.5, 1.5), clamp(r * 0.35, 0.5, 2.6), rnd(1.5, 3)); }); puffs.step(dt, renderer.domElement.height);
  dryness += (dryRound() - dryness) * Math.min(1, dt * 0.5); const dry = dryness, lift = waterLift(you.x, you.z); groundM.userData.u.uLevel.value = pond.near.level;
  if ((saveT -= dt) < 0) { saveT = 10; save(); }
  drawJoins(1); if ((mapT += dt) > (mapOn ? 1 : 5)) { mapT = 0; drawMap(); } if (mapOn || frame % 3 === 0) drawYou();
  const big = you.kind === 'worm'; me.m.visible = halo.visible = !big; const form = you.binding && you.binding.body; if (form) worm.update(dt, form); if (big) worm.update(dt, you); else { if (you.binding) halo.visible = false; me.pose(0, you.x, you.z, you.yaw, you.s * (form ? ss(-0.1, 0.02, you.binding.from) * (1 + ss(0.4, 0.05, you.binding.from) * (clamp(you.binding.press / you.s, 1, 2.4) - 1)) : 1), you.ph, lift + 0.02 + (you.fl ? you.fl.h : 0)); me.done(); }
  if (air.night > 0.02) { if (big) for (const p of worm.spine) touch(p.x, p.z, girth(you.len) * 1.3 + 0.9, 0.8); else touch(you.x, you.z, 1.3); for (const f of friends.list) if (Math.abs(f.x - you.x) < 34 && Math.abs(f.z - you.z) < 34) touch(f.x, f.z, 0.95, 0.7); } fade(dt);
  puffs.u.uSun.value.copy(AIR.sandLit);
  halo.position.set(you.x, you.y + 0.05, you.z); halo.material.opacity = 0.28 + 0.1 * Math.sin(U.uTime.value * 3);
  aim(dt); mood(dry); drift(dt, dry); sound.step(dry); sky.position.copy(camera.position);
  for (const b of beams.children) if (Math.hypot(b.position.x - you.x, b.position.z - you.z) > 66) { const a = rnd(0, 6.28), r = rnd(b.position.y < -900 ? 8 : 40, 62); b.position.set(you.x + Math.cos(a) * r, 0, you.z + Math.sin(a) * r); b.position.y = groundAt(b.position.x, b.position.z) - 0.6; }
  for (const b of beams.children) b.quaternion.setFromRotationMatrix(bm.makeBasis(bx.crossVectors(sunDir, bz.subVectors(camera.position, b.position)).normalize(), sunDir, bz.crossVectors(bx, sunDir)));
  if ((cullT -= dt) < 0) { cullT = 0.25; jungle.cull(camera.position, Q[quality].dense, Q[quality].reach); }
  if ((hud -= dt) < 0) { hud = 0.1; tell(0.1); }
  if (!draw) return;
  if (--shadowT < 0) {   // shadows every third frame: the light hardly moves
    shadowT = 2; const half = clamp(rig.dist * 1.7, 42, 95), sc = sun.shadow.camera; if (Math.abs(half - sc.right) > 6) { sc.left = sc.bottom = -half; sc.right = sc.top = half; sc.updateProjectionMatrix(); }
    const k = 2 * sc.right / Q[quality].shadow * 8; sun.target.position.set(Math.round((you.x + camera.position.x) / 2 / k) * k, 0, Math.round((you.z + camera.position.z) / 2 / k) * k); sun.position.copy(sun.target.position).addScaledVector(sunDir, 100); sun.target.updateMatrixWorld(); renderer.shadowMap.needsUpdate = true;
    jungle.shadows(() => { renderer.setRenderTarget(speck); renderer.render(scene, blind); renderer.setRenderTarget(null); });   // (a camera that sees nothing: only the shadows are drawn)
  }
  // What the water mirrors, and the glow of the surroundings: looked at again by each new water, and as the land dries.
  if (frame > 2 && (!seen || Math.abs(dry - seen.dry) > 0.22 || Math.abs(air.up - seen.up) > (Math.abs(air.up) < 0.35 ? 0.09 : 0.3) || (pond.near !== seen.w && pond.nearD < 30))) {
    const w = pond.near, by = pond.nearD < 60 && w.level > -3; seen = { dry, w, up: air.up, lit: 0.3 + 0.7 * air.day }; const hide = [...beasts.hides(), ...cats.hides(), me.m, halo, puffs.m, worm.body, worm.mouth, worm.heap, motes, beams, ...[...pond.looks.values()].map((l) => l.water)]; const was = hide.map((o) => o.visible); hide.forEach((o) => { o.visible = false; });
    const near = Math.min(1, (w.max * 0.5) / Math.max(1, Math.hypot(you.x - w.x, you.z - w.z))); eye.position.set(by ? w.x + (you.x - w.x) * near : you.x, by ? 2.5 : you.y + 6, by ? w.z + (you.z - w.z) * near : you.z); eye.update(renderer, scene); hide.forEach((o, i) => { o.visible = was[i]; }); cube.texture.needsPMREMUpdate = true; scene.environment = cube.texture; scene.environmentIntensity = 0.55;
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
window.__cradle = { air, sound, change, launch, worm, larder, beasts, cats, puffs, rivers, save, step, you, rig, pond, friends, keys, U, renderer, scene, camera, jungle, ground, grow, waters, setQuality, sun, showMap, get composer() { return composer; } };
async function begin() {
  const back = restore(); rig.yaw = you.yaw + Math.PI;
  if (you.saved) for (let i = 0; !you.saved.worm && i < you.saved.n; i++) { const a = rnd(0, 6.28), r = rnd(1, 2 + Math.sqrt(you.saved.n) * 0.4); friends.add(you.x + Math.cos(a) * r, you.z + Math.sin(a) * r, true); }
  pond.update(0.01, you); moveWindow(you.x, you.z, true);
  let most = 0; for (let left = 1; left;) { left = grow(60); most = Math.max(most, left); $('loading').textContent = `GROWING THE JUNGLE… ${Math.round(100 * (1 - left / most))}%`; await new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); }); }
  if (you.kind === 'worm') { you.o = 0.35 * girth(you.len); you.hy = groundAt(you.x, you.z) + you.o; worm.lay(you.x, you.z, you.yaw, you.o); worm.show(true); rig.dist = 3 + you.len * 1.1; }
  setQuality(2); you.y = groundAt(you.x, you.z); dryness = dryRound(); aim(1); camera.position.copy(cam);
  beasts.warm(camera, () => cats.warm(camera, () => step(0.016))); $('loading').classList.add('gone'); showMap(false); say(back ? 'Back in the jungle.' : 'Hatched. Somewhere past the trees there is water.', back ? 3 : 7);
  last = performance.now(); window.__cradle.ready = true; requestAnimationFrame(loop);
}
begin();
