import * as THREE from 'three';
import { HALF, surfaceInfo, SEED, BASE } from './terrain.js';
import { ChunkManager } from './chunks.js';
import { makeTerrainMaterial } from './material.js';
import { buildBase } from './base.js';
import { SpiceFields } from './spice.js';
import { Particles, Tracers, Shadows } from './effects.js';
import { ConvoyManager } from './convoy.js';
import { WormManager } from './worms.js';
import { Debris } from './debris.js';
import { animateKit } from './kit.js';
import { Minimap } from './minimap.js';
import { ScalePanel } from './scale.js';
import { setSpiceFields, tickEcology, WaterView, PlanktonCarpet } from './ecology.js';
import { PlanktonSwarm, Grains } from './plankton.js';
import { MakerFlocks } from './makers.js';
import { Pits, DIG_TIME, PIT_LIFE } from './pits.js';
import { SandFolk } from './folk.js';
import { Player, xpNeeded, bodyLength, levelSize, mouthText, WORM_SENSE_SPAN } from './player.js';
import { Rivals } from './rivals.js';
import { critterTime } from './critters.js';
import { Weather, STORM_FOG } from './weather.js';
import { DayNight } from './daynight.js';
import { Mating } from './mating.js';
import { Brood } from './brood.js';
import { Net } from './net.js';
import { Share } from './share.js';
import { PvP } from './pvp.js';
import { Lands } from './lands.js';
import { DesertEvents } from './events.js';
import { Shedding } from './shed.js';
import { FightUI } from './fightui.js';
import { Patrols } from './patrols.js';
import { Sound } from './audio.js';
import { readSave, writeSave, clearSave, applySave, canSave } from './save.js';
import { WORLDS, withCradle, writeCradle, clearCradle, jungleUrl, worldPanel } from './worlds.js';
import { showCards, wormPicture, geneBadges, geneWords } from './cards.js';
import { freshGenes, MUTATIONS, MUTATION_KEYS, TRAITS, TRAIT_KEYS } from './genes.js';
import { compass, far, esc } from './util.js';

// ---------- renderer & scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
// Sharpness: on a high-resolution screen, drawing every pixel can cost more
// than the game can afford. The pixel ratio starts at the screen's own (up
// to 2) and is eased down when frames run slow, back up when there's room.
let PR_MAX = Math.min(window.devicePixelRatio, 2), PR_MIN = Math.min(PR_MAX, 1);   // (the pause menu's graphics setting can lower these)
let pixelRatio = PR_MAX;
const fitScreen = () => { renderer.setPixelRatio(pixelRatio); renderer.setSize(window.innerWidth, window.innerHeight); };
fitScreen();
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const HAZE = new THREE.Color('#e0a27c');   // (by day; it changes with the hour: daynight.js)
scene.background = HAZE.clone();
scene.fog = new THREE.Fog(HAZE, 1500, 4000);

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.05, 14000);

// Low afternoon sun so the dunes cast strong light/shade contrast.
const sun = new THREE.DirectionalLight('#ffe6c8', 3.6);
sun.position.set(-0.55, 0.42, 0.72).multiplyScalar(1000);
scene.add(sun);
const hemi = new THREE.HemisphereLight('#ffc9a0', '#8a3a18', 0.7);   // (both follow the time of day: daynight.js)
scene.add(hemi);

const { material, uSeismic, uSpice, uPlank, uPlankRect, uPits, uCaves, uNight } = makeTerrainMaterial(renderer);
const chunks = new ChunkManager(scene, material);

// ---------- world: stronghold, spice, convoys ----------
const world = { scene, threats: [] };
world.dust = new Particles(scene, 16000);   // room for a huge worm's sandstorm
world.sparks = new Particles(scene, 3000, true);
world.tracers = new Tracers(scene, world.dust, world.sparks);
world.shadows = new Shadows(scene);
const base = buildBase(scene);
world.fields = new SpiceFields(scene);
world.fields.uSpice = uSpice;
const carpet = new PlanktonCarpet({ uPlank, uPlankRect });
world.convoys = new ConvoyManager(world);
world.sand = new Particles(scene, 9000);
world.sky = new DayNight(scene, { sun, hemi, uNight, clouds: [world.dust, world.sand], ratio: () => pixelRatio });   // day and night (daynight.js)
world.worms = new WormManager(world, material);
world.debris = new Debris(world);
world.threats = [...world.worms.list];      // gunships shoot at worms near the surface

// ---------- the small life of the sand, and you ----------
setSpiceFields(world.fields.list);
world.swarm = new PlanktonSwarm(scene);
world.grains = new Grains(scene);
world.flocks = new MakerFlocks(world);
world.water = new WaterView(scene);
const player = new Player(world, world.swarm, world.grains, world.flocks);
world.weather = new Weather(world);
world.mating = new Mating(world, player);
world.pvp = new PvP(world, player);   // fighting other players (pvp.js)
world.brood = new Brood(world, player);
const net = new Net(world, player);   // multiplayer (net.js)
world.net = net;
world.sfx = new Sound();
let atHome = true;   // the home screen is up: the desert turns slowly behind it
world.player = player;
world.patrols = new Patrols(world);   // stronghold patrols on foot and in jeeps (patrols.js)
world.rivals = new Rivals(world, player);
world.pits = new Pits(world, material, uPits);
world.folk = new SandFolk(world, uCaves);
world.swarm.pits = world.pits;
world.share = new Share(world, player, net);   // the same harvesters, people and pits for everyone (share.js)
world.lands = new Lands(world, player);           // lands to win and hold (lands.js)
world.events = new DesertEvents(world, player);   // spice blooms (events.js)
world.shed = new Shedding(world, player);         // shedding your skin makes a trait stronger (shed.js)
const fightUI = new FightUI(world, player);       // arrows toward your attacker (fightui.js)
world.threats.push(player);
let playing = true, lastStage = 'plankton', lastL = null, zoomTo = 0;
const input = { dirYaw: null, f: 0, r: 0, sprint: false, action: false, hold: false, dive: false, lurk: false, surf: false };

// ---------- camera rig ----------
// The camera orbits a target point on the ground, always looking down at it.
// Lowest camera tilt (F, or dragging): about 5° above the sand, a side-on view.
// Past that the camera stays where it is and looks up, at the sky (you usually stay in the picture).
const PITCH_MIN = 0.09, PITCH_SKY = PITCH_MIN - 0.4;
const rig = { x: BASE.x, z: BASE.z + 150, y: BASE.h, dist: 2600, yaw: 0.5, pitch: 0.75 };
let follow = null;          // convoy or worm the camera is tracking (C / N keys)
let followIndex = -1;
const MIN_DIST = 20, MAX_DIST = 2200;
const keys = new Set();
// The same name for a key whether Shift is down or not: '+' is '=', '_' is '-'.
// (Otherwise pressing '=' with Shift and letting go of Shift first left '+'
// held for ever, and the camera zoomed in or out with no end.)
const SHIFTED = { '+': '=', '_': '-' };
const keyName = (e) => { const k = e.key.toLowerCase(); return SHIFTED[k] || k; };

// Keys count wherever the focus is, except while typing in a text box: a
// button you clicked (on the home screen, a worm card…) keeps the focus after
// its screen closes, and going fullscreen can leave it on something odd, and
// the game used to ignore every key until the focus found its way back.
const typing = (t) => !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
const refocus = () => { const a = document.activeElement; if (!atHome && a && a !== document.body && !typing(a) && a.offsetParent === null && a.blur) a.blur(); };
document.addEventListener('fullscreenchange', refocus);
document.addEventListener('webkitfullscreenchange', refocus);
window.addEventListener('focus', refocus);
window.addEventListener('resize', refocus);
// The worm creator (user, 2026-12-18): Ctrl/Cmd + Shift + Y, on the home
// screen or in the game. Pick gender, up to two traits and a mutation; Save
// puts a new level 1 sandworm in an empty save slot.
// A new worm in a save slot of its own (from the worm creator, or a young you keep).
const saveNew = (slot, o) => writeSave({ placed: true, slot, world: { brood: { toJSON: () => ({ young: [], clutches: [] }) }, rivals: null }, deaths: 0, scars: [], passive: player.passive, noDig: player.noDig, ...o });
let creator = null;
function openCreator() {
  if (creator) return;
  const st = { sex: 'M', traits: [], mut: null, tone: freshGenes().tone };
  const el = creator = document.createElement('div');
  el.style.cssText = 'position:fixed;inset:0;z-index:90;display:flex;align-items:center;justify-content:center;background:rgba(20,8,2,.75);font-family:system-ui,-apple-system,sans-serif;color:#fff4e6';
  const chip = (on, label, data, title = '') => `<button data-k="${data}" title="${esc(title)}" style="font:inherit;font-size:14px;cursor:pointer;margin:3px;padding:7px 11px;border-radius:9px;border:2px solid ${on ? '#e9a77c' : 'rgba(255,244,230,.2)'};background:${on ? 'rgba(233,167,124,.25)' : 'rgba(255,244,230,.06)'};color:#fff4e6">${label}</button>`;
  const render = () => {
    const genes = { tone: st.tone, mut: st.mut, traits: st.traits.slice(), rolled: true };
    const free = freeSlots();
    el.innerHTML = `<div style="background:rgba(40,20,9,.97);border-radius:16px;padding:20px 24px;width:min(560px,92vw);max-height:90vh;overflow:auto;box-shadow:0 10px 40px rgba(0,0,0,.5)">
      <div style="font-size:22px;font-weight:800;margin-bottom:4px">Create a worm</div>
      <div style="opacity:.7;font-size:13px;margin-bottom:10px">A new level 1 sandworm, saved in an empty slot. Esc closes.</div>
      <div style="text-align:center;margin:6px 0"><img src="${wormPicture({ L: levelSize(1), genes, scars: [] })}" alt="" style="max-width:100%;height:150px;object-fit:contain"></div>
      <div style="margin-top:8px;font-weight:700">Gender</div>
      ${chip(st.sex === 'M', 'Male', 'sex:M')}${chip(st.sex === 'F', 'Female', 'sex:F')}
      <div style="margin-top:10px;font-weight:700">Traits <span style="font-weight:400;opacity:.7">(up to 2)</span></div>
      ${TRAIT_KEYS.map((k) => chip(st.traits.includes(k), `${TRAITS[k].name} <span style="opacity:.7">${TRAITS[k].text}</span>`, 'tr:' + k)).join('')}
      <div style="margin-top:10px;font-weight:700">Mutation</div>
      ${chip(!st.mut, 'None', 'mut:')}${MUTATION_KEYS.map((k) => chip(st.mut === k, `<span style="display:inline-block;width:11px;height:11px;border-radius:50%;background:${MUTATIONS[k].color};border:1px solid rgba(255,244,230,.5);vertical-align:-1px;margin-right:5px"></span>${MUTATIONS[k].name}`, 'mut:' + k, MUTATIONS[k].text)).join('')}
      <div style="margin-top:16px;display:flex;gap:10px;align-items:center">
        <button data-k="save" ${free.length ? '' : 'disabled'} style="font:inherit;font-weight:700;font-size:17px;cursor:pointer;padding:10px 22px;border:none;border-radius:11px;background:${free.length ? '#e9a77c' : '#6a5548'};color:#3a1d0c">Save</button>
        <button data-k="close" style="font:inherit;font-size:16px;cursor:pointer;padding:10px 18px;border:none;border-radius:11px;background:rgba(255,244,230,.14);color:#fff4e6">Cancel</button>
        <span style="font-size:13px;opacity:.8">${free.length ? `Goes in slot ${free[0]}.` : 'Your save slots are full: delete one on the home screen first.'}</span>
      </div></div>`;
  };
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-k]');
    if (!b) { if (e.target === el) closeCreator(); return; }
    const [k, v] = b.dataset.k.split(':');
    if (world.sfx) world.sfx.play('click');
    if (k === 'sex') st.sex = v;
    else if (k === 'tr') st.traits = st.traits.includes(v) ? st.traits.filter((t) => t !== v) : [...st.traits, v].slice(-2);
    else if (k === 'mut') st.mut = v || null;
    else if (k === 'close') return closeCreator();
    else if (k === 'save') {
      const slot = freeSlots()[0];
      if (!slot) return;
      saveNew(slot, { sex: st.sex, stage: 'worm', yaw: 0, level: 1, xp: 0, genes: { tone: st.tone, mut: st.mut, traits: st.traits.slice(), rolled: true }, young: false, parentMut: null });
      closeCreator();
      if (atHome) { showHome(); if (!document.getElementById('home-slots').classList.contains('hidden')) openSlots(slot - 1); }
      if (!atHome) player.say(`Your new worm is saved in slot ${slot}. Open it from "Your worms" on the home screen.`, 5);
      return;
    }
    render();
  });
  render();
  document.body.appendChild(el);
}
function closeCreator() { if (creator) { creator.remove(); creator = null; } }
window.addEventListener('keydown', (e) => {
  if (e.shiftKey && (e.ctrlKey || e.metaKey) && e.code === 'KeyY') { e.preventDefault(); e.stopImmediatePropagation(); creator ? closeCreator() : openCreator(); return; }
  if (!creator) return;
  if (e.key === 'Escape') closeCreator();
  e.stopImmediatePropagation();   // no game keys while it's open
}, true);
window.addEventListener('keydown', (e) => {
  if (typing(e.target) || atHome) return;
  if (e.target !== document.body && e.target.offsetParent === null && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); refocus(); }   // a hidden button keeps the focus: don't press it again
  const k = keyName(e);
  // Cmd shortcuts (like Cmd + or Cmd - to zoom the page) aren't game keys: on
  // a Mac the browser never says when you let go of the key held with Cmd.
  if (e.metaKey && k !== 'meta') return;
  // Ctrl+Shift+X: fill your bar and move on to the next stage (or level).
  if (k === 'x' && e.ctrlKey && e.shiftKey) {
    e.preventDefault();
    if (e.repeat) return;
    if (playing) { player.skipAhead(); flash('Bar filled: on to the next stage'); }
    else flash('Press P to take control of your creature first');
    return;
  }
  if (k === ' ') e.preventDefault();
  if (!e.repeat) {
    if (k === ' ') input.action = true;
    if (k === 'z') input.dive = true;
    if (k === 'l') input.lurk = true;
  }
  keys.add(k);
  if (k === 'p' && !player.dead && !noPause()) setPlaying(!playing);
  if (k === 'm') flash(world.sfx.toggleMute() ? 'Sound off (M)' : 'Sound on (M)');
  if (playing && !e.repeat) {
    if (k === 'k') world.mating.toggleDance();
    if (k === 'g') world.mating.layEggs();
    if (k === 't') world.shed.key();   // shed your skin (shed.js)
    if ((k === '1' || k === '2') && world.shed.pick(k - 1)) return;
  }
  if (k === 'o' && playing && !e.repeat) { player.passive = !player.passive; flash(player.passive ? 'Passive ON: you won\'t hurt worms that aren\'t attacking you (O)' : 'Passive OFF (O)'); }
  if (k === 'u' && playing && !e.repeat) { player.noDig = !player.noDig; if (player.noDig) player.digS = null; flash(player.noDig ? 'Funnel digging OFF: circling under the sand won\'t dig a pit (U)' : 'Funnel digging ON (U)'); }
  if (k === 'v') { minimap.sense = !minimap.sense; minimapTimer = 0; }
  if (playing && k === 'c') { if (!e.repeat) input.surf = true; return; }   // surface gulp (player.js, gulp.js)
  if (playing && k === 't') return;
  if (playing && 'cbtn'.includes(k)) { flash('Press P to leave your creature and watch the wider desert'); return; }
  if (k === 'x') toggleSeismic();
  if (k === 'h') document.getElementById('help').classList.toggle('hidden');
  if (k === 'c') cycleFollow();
  if (k === 'b') { follow = null; rig.x = BASE.x; rig.z = BASE.z + 150; rig.dist = Math.max(rig.dist, 2200); }
  if (k === 't') {
    const w = world.worms.summon(rig.x, rig.z);
    flash(w ? 'A worm is coming…' : 'Sand too shallow here for a worm');
  }
  if (k === 'n') followNearestWorm();
});

// Online, you can't pause your way out of a fight (others could still be on you).
function noPause() {
  const fighting = net.mode && playing && (player.inFight || world.pvp.fighting());
  if (fighting) flash('You can\'t pause in the middle of a fight with friends online');
  return fighting;
}
function setPlaying(on) {
  playing = on;
  player.paused = !on;   // (online, the others see you as paused and can't hurt you)
  document.body.classList.toggle('playing', on);
  if (on) {
    if (!player.placed) player.place();
    follow = player; const r = player.camRange(); rig.dist = r.def; rig.pitch = 0.95;
    const f = player.focus(); rig.x = f.x; rig.z = f.z; rig.y = f.y;
  }
  else { follow = null; rig.dist = Math.max(rig.dist, 300); }
}

function followNearestWorm() {
  let best = null, bd = Infinity;
  for (const w of world.worms.list) {
    if (w.dormant) continue;
    const d = Math.hypot(w.head.x - rig.x, w.head.z - rig.z) * (w.state === 'deep' ? 3 : 1);
    if (d < bd) { bd = d; best = w; }
  }
  follow = best;
  rig.dist = Math.min(Math.max(rig.dist, 700), 1400);
}

let flashText = '', flashTime = 0;
function flash(text) { flashText = text; flashTime = 3; }

function cycleFollow() {
  const list = world.convoys.list;
  if (!list.length) return;
  followIndex = (followIndex + 1) % list.length;
  follow = list[followIndex];
  rig.dist = Math.min(Math.max(rig.dist, 500), 900);
}
window.addEventListener('keyup', (e) => {
  const k = keyName(e);
  keys.delete(k);
  if (k === 'meta') keys.clear();   // anything pressed with Cmd won't report its release
});
window.addEventListener('blur', () => keys.clear());
document.addEventListener('visibilitychange', () => keys.clear());

renderer.domElement.addEventListener('wheel', (e) => {
  e.preventDefault();
  zoomTo = 0;
  const lim = playing ? player.camRange() : { min: MIN_DIST, max: MAX_DIST };
  rig.dist = THREE.MathUtils.clamp(rig.dist * Math.exp(e.deltaY * 0.0012), lim.min, lim.max);
}, { passive: false });

let drag = null;
// Two-finger press-and-drag on a trackpad (right button; Control-click works
// too) turns the camera. While playing, that also sets which way is forward:
// your creature turns to face where the camera looks, and W swims that way.
renderer.domElement.addEventListener('pointerdown', (e) => {
  const look = e.button === 2 || (e.button === 0 && e.ctrlKey);
  drag = { x: e.clientX, y: e.clientY, button: look ? 2 : e.button };
  if (look && playing) document.body.classList.add('looking');
  renderer.domElement.setPointerCapture(e.pointerId);
});
renderer.domElement.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  drag.x = e.clientX; drag.y = e.clientY;
  if (drag.button === 2 || e.shiftKey) {           // right-drag: rotate / tilt
    rig.yaw -= dx * 0.013;
    rig.pitch = THREE.MathUtils.clamp(rig.pitch + dy * 0.008, PITCH_SKY, 1.55);
  } else if (!playing) {                            // left-drag: pan
    follow = null;
    const mPerPx = (2 * rig.dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / window.innerHeight;
    const fx = -Math.sin(rig.yaw), fz = -Math.cos(rig.yaw);
    const rx = Math.cos(rig.yaw), rz = -Math.sin(rig.yaw);
    const fwd = dy * mPerPx / Math.max(0.35, Math.sin(rig.pitch));
    rig.x += -rx * dx * mPerPx + fx * fwd;
    rig.z += -rz * dx * mPerPx + fz * fwd;
  }
});
const endDrag = () => { drag = null; document.body.classList.remove('looking'); };
renderer.domElement.addEventListener('pointerup', endDrag);
renderer.domElement.addEventListener('pointercancel', endDrag);
window.addEventListener('blur', endDrag);
renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());

function updateRig(dt) {
  const speed = rig.dist * 0.9 * (keys.has('shift') ? 3 : 1);
  const fx = -Math.sin(rig.yaw), fz = -Math.cos(rig.yaw);
  const rx = Math.cos(rig.yaw), rz = -Math.sin(rig.yaw);
  let mf = 0, mr = 0;
  if (keys.has('w') || keys.has('arrowup')) mf += 1;
  if (keys.has('s') || keys.has('arrowdown')) mf -= 1;
  if (keys.has('d') || keys.has('arrowright')) mr += 1;
  if (keys.has('a') || keys.has('arrowleft')) mr -= 1;
  if (playing) {
    input.f = mf; input.r = mr; input.sprint = keys.has('shift'); input.hold = keys.has(' ');
    const qe = keys.has('q') || keys.has('e');
    input.look = !!(drag && drag.button === 2) || qe;
    // Roblox-style (pause menu setting): W/A/S/D are up/left/down/right on the
    // screen; the worm swims round to that way and the camera stays put.
    const roblox = settings.controls === 'roblox';
    input.dirYaw = roblox && (mf || mr) ? Math.atan2(fx * mf + rx * mr, fz * mf + rz * mr) : null;
    // Chase camera: when you steer with the keys, the camera swings round
    // behind you, so forward on screen stays forward for W.
    // (Not while S is held: you're swimming toward the camera, so it stays put.)
    if (!roblox && !input.look && (mf > 0 || (mr && mf === 0)) && player.placed) {
      const behind = player.yaw - Math.PI;
      let d = behind - rig.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
      rig.yaw += d * Math.min(1, dt * 2.2);
    }
    mf = 0; mr = 0;
    follow = player;
  }
  if (mf || mr) follow = null;
  if (follow) {
    if (follow.removed) follow = null;
    else {
      const p = follow.focus();
      const k = playing ? Math.min(1, dt * 10) : Math.min(1, dt * 3);
      rig.x += (p.x - rig.x) * k;
      rig.z += (p.z - rig.z) * k;
    }
  }
  rig.x += (fx * mf + rx * mr) * speed * dt;
  rig.z += (fz * mf + rz * mr) * speed * dt;
  if (keys.has('q')) rig.yaw += 1.2 * dt;
  if (keys.has('e')) rig.yaw -= 1.2 * dt;
  if (keys.has('r')) rig.pitch = Math.min(1.55, rig.pitch + 0.8 * dt);
  if (keys.has('f')) rig.pitch = Math.max(PITCH_SKY, rig.pitch - 0.8 * dt);
  const zl = playing ? player.camRange() : { min: MIN_DIST, max: MAX_DIST };
  if (keys.has('=')) { rig.dist = rig.dist * (1 - 1.5 * dt); zoomTo = 0; }
  if (keys.has('-')) { rig.dist = rig.dist * (1 + 1.5 * dt); zoomTo = 0; }
  rig.dist = THREE.MathUtils.clamp(rig.dist, zl.min, zl.max);

  const lim = HALF - 300;
  rig.x = THREE.MathUtils.clamp(rig.x, -lim, lim);
  rig.z = THREE.MathUtils.clamp(rig.z, -lim, lim);

  const ground = surfaceInfo(rig.x, rig.z).surface;
  // When following a convoy, aim at the aircraft rather than the sand below it.
  const focusY = follow ? follow.focus().y : ground;
  rig.y += (focusY - rig.y) * Math.min(1, dt * (playing ? 10 : 4));
  const near = THREE.MathUtils.clamp(rig.dist * 0.02, 0.03, 1);
  if (Math.abs(camera.near - near) > near * 0.2) { camera.near = near; camera.updateProjectionMatrix(); }

  const tilt = Math.max(rig.pitch, PITCH_MIN), cp = Math.cos(tilt), sp = Math.sin(tilt);
  camera.position.set(
    rig.x + Math.sin(rig.yaw) * cp * rig.dist,
    rig.y + sp * rig.dist,
    rig.z + Math.cos(rig.yaw) * cp * rig.dist,
  );
  const below = surfaceInfo(camera.position.x, camera.position.z).surface + Math.min(6, rig.dist * 0.15);
  // Keep a line of sight: if a dune or rock stands between the camera and
  // what it's looking at (likely when tilted low), lift the camera over it.
  // (Seen from the sand above it when it's under; the ground right round it is skipped.)
  let need = below;
  const margin = Math.min(8, rig.dist * 0.04);
  const fy = Math.max(rig.y, surfaceInfo(rig.x, rig.z).surface + margin);
  for (let i = 2; i < 12; i++) {
    const t = i / 12, x = rig.x + (camera.position.x - rig.x) * t, z = rig.z + (camera.position.z - rig.z) * t;
    const h = surfaceInfo(x, z).surface + margin;
    need = Math.max(need, fy + (h - fy) / t);
  }
  need = Math.min(need, fy + rig.dist * 0.7);
  rig.lift = (rig.lift || 0) + (Math.max(0, need - camera.position.y) - (rig.lift || 0)) * Math.min(1, dt * 5);
  camera.position.y += rig.lift;
  if (camera.position.y < below) camera.position.y = below;
  // A short jolt when your worm bursts out of the sand or slams back in.
  const sh = playing && (!follow || follow === player) && player.stage === 'worm' ? Math.min(1.5, player.shake || 0) : 0;
  if (sh > 0.01) {
    const t = performance.now() / 1000, amp = sh * sh * rig.dist * 0.012;
    camera.position.x += Math.sin(t * 37) * amp; camera.position.y += Math.sin(t * 43 + 1) * amp; camera.position.z += Math.sin(t * 31 + 2) * amp;
  }
  camera.lookAt(rig.x, rig.y, rig.z);
  if (rig.pitch < PITCH_MIN) {   // looking up: all the way takes you to 17° above level, also when a dune has lifted the camera
    const down = Math.atan2(camera.position.y - rig.y, Math.hypot(camera.position.x - rig.x, camera.position.z - rig.z));
    camera.rotateX((PITCH_MIN - rig.pitch) / (PITCH_MIN - PITCH_SKY) * (down + 0.3));
  }
}

// ---------- HUD ----------
const hud = document.getElementById('hud');
const legend = document.getElementById('legend');
function toggleSeismic() {
  uSeismic.value = uSeismic.value > 0.5 ? 0 : 1;
  legend.classList.toggle('hidden', uSeismic.value < 0.5);
}

function describe(info) {
  if (info.rock) return 'Rock outcrop';
  if (info.depth < 15) return 'Thin sand over rock';
  if (info.depth < 50) return 'Sand over buried rock';
  return 'Deep sand';
}

let hudTimer = 0, frames = 0, fps = 0, fpsTimer = 0;
function updateHud(dt) {
  frames++; fpsTimer += dt;
  if (fpsTimer >= 0.5) { fps = Math.round(frames / fpsTimer); frames = 0; fpsTimer = 0; }
  hudTimer -= dt;
  if (hudTimer > 0) return;
  hudTimer = 0.1;
  if (playing) { const mp = net.hudLine(compass); hud.innerHTML = playerHud() + (mp ? "<br>" + mp : ""); return; }
  const info = surfaceInfo(rig.x, rig.z);
  hud.innerHTML =
    `<b>${describe(info)}</b><br>` +
    `Sand depth: <b>${info.rock ? '—' : info.depth.toFixed(0) + ' m'}</b><br>` +
    `Surface elevation: ${info.surface.toFixed(0)} m<br>` +
    `Bedrock at: ${info.bed.toFixed(0)} m<br>` +
    `Position: ${(rig.x / 1000).toFixed(2)}, ${(rig.z / 1000).toFixed(2)} km<br>` +
    `Camera height: ${rig.dist.toFixed(0)} m<br>` +
    convoyLine() +
    `<span class="dim">${fps} fps · ${chunks.chunks.size} chunks · seed ${SEED}</span>`;
}

const STATE_LABEL = {
  spawn: 'Loading at the stronghold', ascend: 'Climbing', transit: 'In flight', descend: 'Descending',
  lower: 'Lowering harvester', release: 'Releasing harvester', climbAway: 'Pulling away', standby: 'Standing by',
  fetch: 'Coming to collect', cablesDown: 'Dropping cables', grab: 'Clamping on', hoist: 'Lifting harvester', home: 'Delivered',
};
const WORM_STATE = { deep: 'deep under the sand', surface: 'swimming near the surface', breach: 'BREACHING' };
function convoyLine() {
  const n = world.convoys.list.length;
  let s = `Convoys out: ${n}`;
  // Nearest tremor.
  let near = null, nd = Infinity;
  for (const w of world.worms.list) {
    if (w.state === 'deep') continue;
    const d = Math.hypot(w.head.x - rig.x, w.head.z - rig.z);
    if (d < nd) { nd = d; near = w; }
  }
  if (near && nd < 5000) {
    s += `<br><b style="color:#ffb27a">${near.state === 'breach' ? 'Worm breaching' : 'Tremor'}</b>: ${(nd / 1000).toFixed(1)} km ${compass(near.head.x - rig.x, near.head.z - rig.z)}`;
  }
  if (flashTime > 0) s += `<br><b>${flashText}</b>`;
  if (follow && follow.D) {
    const w = follow;
    s += `<br><b>Following a worm</b>: ${WORM_STATE[w.state]}` +
      `<br>${w.D.toFixed(0)} m wide · ${w.L.toFixed(0)} m long` +
      (w.hunt ? '<br><b style="color:#ff8a70">Hunting a harvester</b>' : w.retreat > 0 ? '<br>Driven off by gunfire' : '');
  } else if (follow && follow.thopters) {
    const f = follow;
    const hv = f.lost ? '<b style="color:#ff8a70">swallowed by a worm</b>' : f.attached ? 'carried' : f.harvesterMode === 'harvest' ? 'harvesting' : f.harvesterMode;
    s += `<br><b>Following convoy ${f.id + 1}</b>: ${STATE_LABEL[f.carrierState] || f.carrierState}` +
      `<br>Harvester: ${hv} · escorts: ${f.thopters.length}` +
      (f.field ? `<br>Field spice left: ${(f.field.amount * 100).toFixed(0)}%` : '') +
      (f.threat ? '<br><b style="color:#ff8a70">Escorts engaging!</b>' : '');
  }
  return s + '<br>';
}

const bar = (v, color = '#ffd59e') => `<span class="bar"><span style="width:${Math.round(Math.max(0, Math.min(1, v)) * 100)}%;background:${color}"></span></span>`;
const level = (v) => (v > 0.66 ? 'rich' : v > 0.33 ? 'fair' : v > 0.08 ? 'poor' : 'none');
// The pit line on the HUD: digging one, lurking in it, stuck in someone else's, or yours nearby.
const pitClock = (pit) => { const t = Math.max(0, PIT_LIFE - pit.age); return `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`; };
function pitLine(p) {
  if (p.ridden) {
    const r = p.ridden, d = r.dest;
    return `<b style="color:#ffb86b">Ridden by sand folk!</b> They let go once you're worn out (stamina)<br>` +
    (r.t < r.grace ? `<span class="dim">Fresh: your stamina holds for ${Math.ceil(r.grace - r.t)} s more</span><br>` : '') +
    (d && d.home ? `Heading for their settlement ${(Math.hypot(d.x - p.x, d.z - p.z) / 1000).toFixed(1)} km ${compass(d.x - p.x, d.z - p.z)}<br>` : '') +
    `<span class="dim">A/D: pull against them (tires you faster) · Z: can't dive, it hurts</span><br>`;
  }
  if (p.exhaustT > 0) return `<b style="color:#c9b08a">Worn out</b>: you can only crawl for a few seconds<br>`;
  if (p.lurk) {
    const pit = p.lurk, kin = world.brood.young.filter((y) => y.stage !== 'larva' && !y.rival && Math.hypot(y.x - pit.x, y.z - pit.z) < pit.r * 0.6).length;
    return `<b style="color:#e8c9a0">Lurking</b> at the bottom of ${pit.byParent ? `your ${pit.byParent}'s` : 'your'} pit · food there ${bar(Math.min(1, pit.food / 1.5), '#9be07a')}${p.famK > 1.5 ? ` · <b style="color:#bff0c8">growing ${Math.round(p.famK)}x faster</b>` : ''}<br>` +
      (kin ? `<span style="color:#bff0c8">${kin} of your ${world.brood.young.some((y) => y.sib) && !world.brood.young.some((y) => !y.sib) ? 'siblings' : 'young'} (the pale sandlings) feeding down here with you: you won't eat your own</span><br>` : '') +
      `<span class="dim">Fills in ${pitClock(pit)} · L or W: climb out</span><br>`;
  }
  if (p.trappedIn) return `<b style="color:#ff7a5a">Stuck in a rival's pit!</b> Dive (Z) to slip out under the sand<br>`;
  const s = p.digS;
  if (p.noDig && p.deep) return `<span class="dim">Funnel digging off · U: turn it back on</span><br>`;
  if (s && s.prog > 0.4 && p.deep && (s.turnT || 0) < 0.6) { const k = s.pit && !s.pit.removed ? Math.max(s.pit.dig, Math.min(1, s.prog / DIG_TIME)) : Math.min(1, s.prog / DIG_TIME); return `Digging a pit ${bar(k, '#e8c9a0')} ${Math.round(k * 100)}%<br>`; }
  const own = world.pits.list.find((q) => q.owner === p && !q.collapsing && Math.hypot(q.x - p.x, q.z - p.z) < q.r * 3);
  if (own) return `${own.byParent ? `Your ${own.byParent}'s` : 'Your'} pit${p.famK > 1.5 && Math.hypot(own.x - p.x, own.z - p.z) < own.r ? ` (<b style="color:#bff0c8">growing ${Math.round(p.famK)}x faster</b>)` : ''}: ${own.digging ? 'digging…' : 'fills in ' + pitClock(own)}${Math.hypot(own.x - p.x, own.z - p.z) < own.r && !own.digging ? ' · <b>L</b>: lurk at the bottom' : ''}<br>`;
  return '';
}

const STAGE = { plankton: 'Worm larva (sand plankton)', morph: 'Changing…', maker: 'Sandling', cyst: 'In the cyst', worm: 'Sandworm' };
// A wild worm's scars, for the HUD: each one a fight it survived.
const scarText = (r) => { const n = (r.scars || []).length; return n ? `, <span style="color:#ffcf8a">${n} scar${n > 1 ? 's' : ''}</span>` : ', no scars'; };
const sexBadge = (x) => x === 'F' ? '<b style="color:#ff7fbf">F</b>' : '<b style="color:#6fa8ff">M</b>';
// The nearest of the giant wild worms (the ones you can feel as tremors).
function nearestGiant(p) {
  let best = null;
  for (const w of world.worms.list) {
    if (!w.head || w.dormant) continue;
    const d = Math.hypot(w.head.x - p.x, w.head.z - p.z);
    if (!best || d < best.d) best = { w, d };
  }
  return best;
}
function playerHud() {
  const p = player;
  const rv = p.stage === 'worm' ? world.rivals.status() : null;   // the nearest worm (or the one fighting you)
  let s = `<b>${STAGE[p.stage]}</b> <b style="color:${p.sex === 'F' ? '#ff7fbf' : '#6fa8ff'}">${p.sex === 'F' ? 'F' : 'M'}</b>${p.stage === 'worm' ? (n => ` <span style="color:#ffcf8a">(${n} scar${n === 1 ? '' : 's'})</span>`)((p.scars || []).length) : ''}${p.passive ? ' <span class="dim">· passive</span>' : ''}<br>`;
  if (p.genes && (p.genes.mut || (p.genes.traits && p.genes.traits.length))) s += `<span style="display:inline-flex;gap:3px;vertical-align:middle">${geneBadges(p.genes)}</span> <span class="dim">${geneWords(p.genes)}</span><br>`;
  if (p.stage === 'plankton' || p.stage === 'morph') {
    s += `Growth ${bar(p.growth / 100)} ${(p.size * 100).toFixed(p.size < 0.1 ? 1 : 0)} cm of 25<br>` +
      `Sunlight ${bar(p.sun || 0, '#ffe680')} ${p.buried ? '<i>buried</i>' : ''}<br>` +
      `Minerals here: ${level(p.minerals || 0)}<br>` +
      `<span class="dim">Eats: sunlight + mineral grains · Space: ${p.buried ? 'surface' : 'burrow (hide)'}</span><br>`;
  } else if (p.stage === 'maker' || p.stage === 'cyst') {
    s += `Size ${bar(Math.min(1, p.fed / 45))} ${(p.size * 100).toFixed(0)} cm<br>` +
      `Water held ${bar(p.water / 100, '#9fd4ee')} ${Math.floor(p.water)}%<br>` +
      (p.inWater ? 'Sense: <b>water here</b> — stay and soak it up<br>' : p.sense ? `Sense: ${p.sense.label} (${Math.round(p.sense.d)} m)<br>` : 'Sense: no moisture nearby<br>') +
      `<span class="dim">Eats plankton at the surface · Space: ${p.buried ? 'surface (to eat)' : 'burrow (swim faster)'}</span><br>`;
  } else {
    const L = p.worm.L, need = xpNeeded(L);
    s += `Level <b>${p.level}</b> · ${bodyLength(L)} m long · ${mouthText(L)}<br>` +
      `Growth ${bar(p.xp / need)} ${Math.floor(p.xp)} / ${need}<br>` +
      `Health ${bar(p.hp / p.maxHp, p.hp < p.maxHp * 0.4 ? '#ff7a5a' : '#9be07a')} <b>${Math.max(0, Math.round(p.hp))}</b>/${p.maxHp}<br>` +
      `Plankton here: ${level(p.foodHere || 0)} ${p.deep ? '· <i>deep</i>' : ''}<br>` +
      (p.thump ? (p.thump.what === 'charge' ? `<b style="color:#ff8a70">Vibration: an explosive charge ticking</b> ${Math.round(p.thump.d)} m ${compass(p.thump.x - p.x, p.thump.z - p.z)}<br>` : `Vibration: ${p.thump.what === 'thumper' ? 'a thumper beating the sand' : 'a machine thumping'} ${(p.thump.d / 1000).toFixed(1)} km ${compass(p.thump.x - p.x, p.thump.z - p.z)}<br>`) : '') +
      `Feeding: ${p.feeding ? ((p.foodHere || 0) > 0.05 ? '<b style="color:#9be07a">yes</b>' : 'yes, but nothing here') : p.air ? 'no (in the air)' : 'no (too deep)'}<br>` +
      (p.sense ? `Sense: best plankton ${p.sense.here ? '<b>here</b>' : Math.round(p.sense.d) + ' m ' + compass(p.sense.x - p.x, p.sense.z - p.z)}<br>` : '') +
      pitLine(p) +
      (p.ridden ? '' : `<span class="dim">Z: ${p.deep ? 'rise to feed' : 'dive (faster, hidden)'} · ${p.deep ? 'Space: launch out of the sand · ' : ''}Shift: surge</span><br>`);
    // The nearest worm (or the one fighting you): male or female, size, how far and which way.
        const gi = nearestGiant(p);
    if (gi && (!rv || (!world.rivals.engaged && gi.d < rv.d))) {
      s += `<b style="color:#e8c9a0">Nearest worm</b> ${sexBadge(gi.w.sex)}: a giant, ${Math.round(gi.w.L)} m long, ${far(gi.d)} ${compass(gi.w.head.x - p.x, gi.w.head.z - p.z)}, ${gi.w.state === 'deep' ? 'deep below' : gi.w.state === 'breach' ? '<b style="color:#ff6a50">breaching!</b>' : 'at the surface'}<br>`;
    } else if (rv) {
      const engaged = world.rivals.engaged === rv.r;
      s += `<b style="color:${rv.r.child ? '#bff0c8' : rv.r.myMate ? '#c89bff' : rv.fighting ? '#ffb347' : '#e8c9a0'}">${engaged ? 'Rival' : rv.r.child ? (rv.r.child.sib ? `Nearest worm (your ${rv.r.sex === 'F' ? 'sister' : 'brother'})` : 'Nearest worm (your young)') : rv.r.myMate ? 'Nearest worm (your mate)' : 'Nearest worm'}</b> ${sexBadge(rv.r.sex)}: ${bodyLength(rv.r.L)} m (${rv.size})${rv.r.child ? '' : p.sex === 'F' && rv.r.sex === 'M' && !rv.r.evaluated && !rv.r.myMate ? ', <span class="dim">scars: ? (circle him to look him over)</span>' : scarText(rv.r)}, ${rv.fighting && rv.d < 150 ? '' : far(rv.d) + ' ' + compass(rv.r.head.x - p.x, rv.r.head.z - p.z) + ', '}${rv.r.phase === 'windup' && rv.r.state === 'fight' ? '<b style="color:#ff6a50">' + rv.doing + '</b>' : rv.doing}<br>`;
      if (rv.fighting) s += `Rival health ${bar(Math.max(0, rv.hp), '#ffb347')}<br><span class="dim">Ram with Shift · dive (Z) + launch (Space) into ${rv.r.sex === 'F' ? 'her' : 'him'} · dodge with A/D or Z · swim away to flee</span><br>`;
    }
  }
  // Current speed, counting the climb or fall during a launch.
  const kmh = Math.round(Math.hypot(p.speed || 0, p.stage === 'worm' ? p.vy || 0 : 0) * 3.6);
  // Your mate, wherever it is (purple on the map).
  for (const mate of p.stage === 'worm' ? (p.mates || []).filter((m) => !m.removed && m !== (rv && rv.r)) : []) {
    s += `<b style="color:#c89bff">Your mate</b> ${sexBadge(mate.sex)} (${bodyLength(mate.L)} m): ${far(Math.hypot(mate.head.x - p.x, mate.head.z - p.z))} ${compass(mate.head.x - p.x, mate.head.z - p.z)}, ${world.rivals.doing(mate)}<br>`;
  }
  s += world.shed.status() + world.lands.status() + world.events.status() + world.patrols.status() + world.pvp.status() + world.mating.status() + world.brood.status();
  s += `Stamina ${bar(p.stamina, '#c9b8ff')} <b>${kmh}</b> km/h<br>`;
  const ws = p.tremorNear(1500);
  if (ws) s += `<b style="color:#ffb27a">Tremor</b>: a giant ${Math.round(ws.d)} m away<br>`;
  if (p.hunted) s += '<b style="color:#ff8a70">A sandling is coming for you! Space to burrow</b><br>';
  if (p.inWater && p.stage === 'worm') s += '<b style="color:#ff8a70">WATER! It burns — get out!</b><br>';
  // Newest on top; older ones below, fading, and each fades out in its last second.
  (p.msgs || []).forEach((m, i) => { s += `<div class="msg${i ? ' old' : ''}" style="opacity:${((i ? (i === 1 ? 0.6 : 0.4) : 1) * Math.min(1, m.t)).toFixed(2)}">${m.text}</div>`; });
  if (flashTime > 0) s += `<b>${flashText}</b><br>`;
  return s + `<span class="dim">${fps} fps · P: watch the desert · V: sense map</span>`;
}

const senseEl = document.getElementById('sense');
const veil = document.getElementById('veil');
function updateSenseArrow() {
  const sz = playing && !player.inWater && player.sense;
  senseEl.style.display = sz ? 'block' : 'none';
  if (sz) {
    const b = Math.atan2(sz.x - player.x, sz.z - player.z);
    const rot = rig.yaw + Math.PI - b;
    senseEl.style.transform = `rotate(${rot}rad) translateY(-70px)`;
    senseEl.style.opacity = (player.stage === 'worm' ? sz.here : sz.d < 3) ? 0.2 : 0.85;
    senseEl.classList.toggle('food', player.stage === 'worm');
  }
  veil.style.opacity = playing ? (player.veil || 0) : 0;
  veil.textContent = playing ? (player.veilText || '') : '';
}

const scalePanel = new ScalePanel();
const minimap = new Minimap(world, (x, z) => { follow = null; rig.x = x; rig.z = z; });

// ---------- loop ----------
function viewRadii() {
  const nearR = 600 + rig.dist * 0.45;
  const farR = THREE.MathUtils.clamp(1700 + rig.dist * 1.3, 1700, 4300);
  return { nearR, farR };
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const loading = document.getElementById('loading');
let loaded = false;
let last = performance.now();
let minimapTimer = 0;

// Each change is a trial: if the next 1.5 s don't show it was worth it, it's undone.
const sharp = { t: 0, n: 0, holdUp: 0, holdDown: 0, trial: null };
function tuneSharpness(raw) {
  if (!loaded || document.hidden || raw > 250 || PR_MAX <= PR_MIN) { sharp.t = 0; sharp.n = 0; return; }
  sharp.t += raw; sharp.n++;
  if (sharp.t < 1500) return;
  const fps = (sharp.n * 1000) / sharp.t, span = sharp.t; sharp.t = 0; sharp.n = 0;
  sharp.holdUp -= span; sharp.holdDown -= span;
  let next = pixelRatio;
  const tr = sharp.trial;
  if (tr) {
    sharp.trial = null;
    if (tr.down && fps < tr.fps * 1.1) { next = tr.from; sharp.holdDown = 30000; sharp.holdUp = 0; }   // blurrier but no faster: the drawing wasn't what was slow
    else if (!tr.down && fps < Math.min(tr.fps * 0.92, 50)) { next = tr.from; sharp.holdUp = 30000; }   // sharper cost too much
  } else if (fps < 48 && pixelRatio > PR_MIN && sharp.holdDown <= 0) {
    next = Math.max(PR_MIN, pixelRatio - 0.25); sharp.trial = { down: true, from: pixelRatio, fps };
  } else if (pixelRatio < PR_MAX && sharp.holdUp <= 0) {
    // Smooth enough: try a little sharper (now and then, even when it isn't).
    next = Math.min(PR_MAX, pixelRatio + 0.25); sharp.trial = { down: false, from: pixelRatio, fps };
    sharp.holdUp = fps > 57 ? 3000 : 20000;
  }
  if (next !== pixelRatio) { pixelRatio = next; fitScreen(); }
}

// ---------- Hints (user, 2026-12-20) ----------
// Once per save, the first time something becomes possible, a message says how.
const HINTS = [
  { id: 'deep', when: (P) => P.stage === 'worm' && P.deep, text: 'You\'re deep under the sand. Here you can circle tightly to dig a funnel pit (U turns that off), press Space to launch up out of the sand, or C to come up under whatever is above you and gulp it.' },
  { id: 'len8', when: (P, m) => m >= 8, text: 'You\'re 8 m long: big enough to swallow sand folk and soldiers on foot when they\'re out on the sand.' },
  { id: 'lands', when: (P, m) => m >= 10 && world.lands.on && !!world.lands.holder, text: 'This land has a holder: the worm with the gold crown on the map. Beat that worm and the land is yours, and you grow 10% faster in it.' },
  { id: 'len20', when: (P, m) => m >= 20, text: 'You\'re 20 m long: you can now swallow a whole jeep, crew and all.' },
  { id: 'len30', when: (P, m) => m >= 30, text: 'You\'re 30 m long: sand folk can ride you now. A thumper beating the sand calls worms: charge it and they may climb on.' },
  { id: 'len40', when: (P, m) => m >= 40, text: (P) => `You're 40 m long: you can court now. Near a worm of the other gender about your size, press K to dance.${P.sex === 'F' ? ' After mating, dive (Z) and press G to lay your eggs.' : ''}` },
  { id: 'len50', when: (P, m) => m >= 50, text: 'You\'re 50 m long: you can now swallow a rocket truck.' },
  { id: 'scar11', when: (P) => (P.scars || []).length >= 11, text: '11 battle scars: you take 5% less damage, and only worms with at least 2 scars dare to challenge you.' },
  { id: 'scar12', when: (P) => (P.scars || []).length >= 12, text: '12 battle scars: you take 10% less damage, heal 10% faster, and only worms with at least 4 scars dare to challenge you.' },
];
let hintT = 3;
function hintsDue(P) {
  if (P.stage !== 'worm' || !P.worm || P.dead) return [];
  const m = bodyLength(P.worm.L), seen = P.hints || (P.hints = []);
  return HINTS.filter((h) => !seen.includes(h.id) && h.when(P, m));
}
function showHint() {
  const h = hintsDue(player)[0];
  if (!h) return;
  player.hints.push(h.id);
  player.say(typeof h.text === 'function' ? h.text(player) : h.text, 9);
  hintT = 10;   // one at a time
}
// An older save (from before hints): what you can already do isn't news.
function hintsForOldSave(s) { if (!Array.isArray(s.hints)) { player.hints = []; for (const h of hintsDue(player)) player.hints.push(h.id); } else player.hints = s.hints.slice(); }

// ---------- Esc: pause menu (user, 2026-12-20) ----------
// Resume, graphics quality, volume, save now, controls, home screen. Alone,
// the game stands still while it's open; online it can't (the others carry
// on), so you go to watching, as with P.
const SETTINGS_KEY = 'sandworm-settings';
const settings = { gfx: 'high', vol: 1, controls: 'classic' };
try { Object.assign(settings, JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}')); } catch {}
if (settings.controls !== 'roblox') settings.controls = 'classic';
const CTL_NOTE = {
  classic: 'A/D steer left and right; the camera swings round behind you.',
  roblox: 'W/A/S/D swim up, left, down and right on the screen; drag (or Q/E) to turn the camera.',
};
function applySettings() {
  const cap = settings.gfx === 'low' ? 0.7 : settings.gfx === 'medium' ? 1 : 2;
  PR_MAX = Math.min(window.devicePixelRatio, 2, cap); PR_MIN = Math.min(PR_MAX, 1);
  pixelRatio = PR_MAX; sharp.trial = null; sharp.t = 0; sharp.n = 0;
  fitScreen();
  if (world.sfx.setVol) world.sfx.setVol(settings.vol);
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch {}
}
applySettings();
let menu = null, menuFrozen = false, menuWasPlaying = false;
function openMenu() {
  if (menu || player.dead || noPause()) return;
  keys.clear();
  menuWasPlaying = playing;
  menuFrozen = !net.online;
  if (!menuFrozen && playing) setPlaying(false);
  menu = document.createElement('div');
  menu.id = 'pause-menu';
  menu.style.cssText = 'position:fixed;inset:0;z-index:60;display:flex;align-items:center;justify-content:center;background:rgba(20,12,6,0.55);font-family:inherit;color:#f3e6cf';
  const btn = 'display:block;width:100%;margin:6px 0;padding:10px;font:inherit;font-weight:800;font-size:17px;border:none;border-radius:10px;cursor:pointer;color:#fff;box-shadow:inset 0 -3px 0 rgba(0,0,0,0.25)';
  // A row of choices for one setting ('gfx' or 'controls'), the chosen one lit up.
  const lit = (on) => `border-color:${on ? '#f3c76a' : 'transparent'};background:${on ? '#6b4a22' : '#3b2a18'}`;
  const pickCss = (on) => `flex:1;padding:8px 4px;font:inherit;font-weight:700;border-radius:8px;cursor:pointer;border:2px solid;color:#f3e6cf;${lit(on)}`;
  const row = (set, all) => `<div style="display:flex;gap:6px">${all.map(([v, t]) => `<button data-set="${set}" data-v="${v}" style="${pickCss(settings[set] === v)}">${t}</button>`).join('')}</div>`;
  menu.innerHTML = `<div style="background:#2a1d11;border:2px solid #6b4a22;border-radius:16px;padding:22px 26px;width:300px;box-shadow:0 10px 40px rgba(0,0,0,0.5)">
    <h2 style="margin:0 0 14px;text-align:center;letter-spacing:3px">PAUSED</h2>
    <button data-a="resume" style="${btn};background:#5cc53e">Resume <small style="opacity:.7">(Esc)</small></button>
    <p style="margin:14px 0 4px">Graphics</p>
    ${row('gfx', [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']])}
    <p style="margin:6px 0 0;font-size:13px;opacity:.7">Lower it if the game runs slowly.</p>
    <p style="margin:14px 0 4px">Controls</p>
    ${row('controls', [['classic', 'Classic'], ['roblox', 'Roblox-style']])}
    <p data-ctlnote style="margin:6px 0 0;font-size:13px;opacity:.7">${CTL_NOTE[settings.controls]}</p>
    <p style="margin:14px 0 4px">Volume <span data-volt>${Math.round(settings.vol * 100)}%</span></p>
    <input data-vol type="range" min="0" max="100" value="${Math.round(settings.vol * 100)}" style="width:100%">
    <button data-a="save" style="${btn};background:#3a8ad6;margin-top:14px">Save now</button>
    <button data-a="help" style="${btn};background:#7a5a32">Controls (H)</button>
    <button data-a="home" style="${btn};background:#b8322a">Save and go to the home screen</button>
    <p data-note style="margin:8px 0 0;font-size:13px;opacity:.8;text-align:center;min-height:1em"></p>
  </div>`;
  const note = menu.querySelector('[data-note]');
  menu.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) { if (e.target === menu) closeMenu(); return; }
    world.sfx.play('click');
    const set = b.dataset.set;
    if (set) {
      settings[set] = b.dataset.v; applySettings();
      for (const o of menu.querySelectorAll(`[data-set=${set}]`)) o.style.cssText = pickCss(o.dataset.v === settings[set]);
      menu.querySelector('[data-ctlnote]').textContent = CTL_NOTE[settings.controls];
      return;
    }
    const a = b.dataset.a;
    if (a === 'resume') closeMenu();
    if (a === 'save') { writeSave(player); note.textContent = NOSAVE ? 'Test page: saving is off.' : 'Saved.'; }
    if (a === 'help') document.getElementById('help').classList.toggle('hidden');
    if (a === 'home') { writeSave(player); location.reload(); }
  };
  const vol = menu.querySelector('[data-vol]');
  vol.oninput = () => { settings.vol = vol.value / 100; menu.querySelector('[data-volt]').textContent = vol.value + '%'; applySettings(); };
  document.body.appendChild(menu);
}
function closeMenu() {
  if (!menu) return;
  menu.remove(); menu = null;
  if (!menuFrozen && menuWasPlaying && !player.dead) setPlaying(true);
  menuFrozen = false; last = performance.now();
  refocus();
}
window.addEventListener('keydown', (e) => {
  if (creator || atHome) return;
  if (e.key === 'Escape') {
    if (scalePanel.big) return;   // Esc closes the size panel first
    e.preventDefault(); e.stopImmediatePropagation();
    if (menu) closeMenu(); else openMenu();
    return;
  }
  if (!menu) return;
  if (keyName(e) === 'h') document.getElementById('help').classList.toggle('hidden');
  e.stopImmediatePropagation();   // no game keys while it's open
}, true);

let lastDrawn = performance.now();
function frame(now) {
  if (menu && menuFrozen) { last = now; lastDrawn = performance.now(); renderer.render(scene, camera); requestAnimationFrame(frame); return; }   // paused: the picture holds
  tuneSharpness(now - last);
  lastDrawn = performance.now();
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  step(dt, now, true);
  requestAnimationFrame(frame);
}

// One step of the game. `live` is false for a step taken while the tab isn't
// being drawn (see below): the world moves on, nothing is drawn.
function step(dt, now, live) {
  updateRig(dt);

  const { nearR, farR } = viewRadii();
  scene.fog.near = farR * 0.45;
  scene.fog.far = farR * 0.97;
  if (live) { chunks.update(rig.x, rig.z, nearR, farR); chunks.process(loaded ? 9 : 40, uSeismic.value > 0.5); }
  if (live && !loaded && chunks.missingWithin(nearR) === 0) {
    loaded = true;
    loading.classList.add('gone');
  }

  // Sandstorms: they close the fog in round you and tint the sky.
  world.weather.update(dt, rig.x, rig.z, camera.position.y, player);
  const st = world.weather.here;
  if (st > 0.001) {
    const nearS = Math.max(20, rig.dist * 0.35), farS = rig.dist * 1.3 + 160;
    scene.fog.near += (nearS - scene.fog.near) * st; scene.fog.far += (farS - scene.fog.far) * st;
  }
  // Day and night: the light, the haze and the sky. (The time is kept with your worm.)
  world.sky.update(dt, st, STORM_FOG, uSeismic.value > 0.5);
  scene.fog.color.copy(world.sky.fog); scene.background.copy(scene.fog.color);
  if (playing && !atHome) (player.stats || (player.stats = {})).sky = Math.round(world.sky.t);
  if (atHome) rig.yaw += dt * 0.04;
  // Autosave.
  if (playing && !atHome && (saveT -= dt) <= 0) { saveT = 10; writeSave(player); }
  if (playing && !atHome && (hintT -= dt) <= 0) { hintT = 1; showHint(); }
  if (playing && !atHome && player.stage === 'worm' && player.worm && !player.dead) { const s = player.stats || (player.stats = {}); s.time = (s.time || 0) + dt; s.best = Math.max(s.best || 0, +bodyLength(player.worm.L) || 0); }

  const t = now / 1000;
  flashTime -= dt;
  critterTime.value = t;
  tickEcology(dt);
  if (playing) {
    player.update(dt, input, rig.yaw);
    world.rivals.viewR = farR;
    world.rivals.update(dt);
    world.mating.update(dt);
    world.pvp.update(dt);
    world.patrols.update(dt, rig);
    world.brood.update(dt);
    world.lands.update(dt);
    world.events.update(dt);
    world.shed.update(dt);
    // New body, new view: ease the camera to suit the size.
    if (player.stage !== lastStage || (player.worm && player.worm.L !== lastL)) {
      lastStage = player.stage; lastL = player.worm && player.worm.L;
      zoomTo = player.camRange().def;
    }
    if (zoomTo) { rig.dist += (zoomTo - rig.dist) * Math.min(1, dt * 1.5); if (Math.abs(zoomTo - rig.dist) < 0.05 * zoomTo) zoomTo = 0; }
  }
  if (!playing && net.online) world.patrols.update(dt, rig);   // paused or dead in a shared game: the patrols carry on
  input.action = false; input.dive = false; input.lurk = false; input.surf = false;
  const cx = playing ? player.x : rig.x, cz = playing ? player.z : rig.z;
  world.swarm.setCentre(cx, cz, playing ? player.swarmRadius() : 30);
  world.swarm.visible = rig.dist < 120;
  world.swarm.update(dt, t);
  world.grains.update(dt, cx, cz, playing && player.stage === 'plankton');
  world.pits.update(dt, player, cx, cz);
  world.folk.update(dt, player, rig);
  world.flocks.update(dt, { x: cx, z: cz }, world.swarm);
  world.water.update({ x: cx, z: cz });
  carpet.update(dt, cx, cz, playing && player.stage === 'worm' ? 1 : 0);
  updateSenseArrow();
  fightUI.update(dt, rig, playing && (!follow || follow === player));
  animateKit(t);
  base.update(t);
  world.worms.update(dt, rig, uSeismic.value > 0.5);
  world.convoys.update(dt, t);
  world.debris.update(dt);
  world.tracers.update(dt, world.tracers.active.length ? [...world.threats, ...world.rivals.list] : world.threats);   // (wild worms get hit too)
  world.fields.update(dt, rig, world.sparks);
  world.shadows.update();
  world.dust.update(dt, camera, scene.fog);
  world.sand.update(dt, camera, scene.fog);
  world.sparks.update(dt, camera, scene.fog);

  net.update(dt);
  if (!live) return;
  updateHud(dt);
  soundLevels(dt);
  // The sense map turns with you, so it's redrawn every frame while open.
  if ((minimapTimer -= dt) <= 0 || minimap.sense) {
    const slow = minimapTimer <= 0;
    if (slow) minimapTimer = 0.25;
    minimap.seismic = uSeismic.value > 0.5; minimap.storms = world.weather.list; minimap.brood = world.brood; minimap.lands = world.lands; minimap.events = world.events; minimap.player = player; minimap.rivals = world.rivals.list; minimap.players = net.mapDots(); minimap.patrols = world.patrols.mapDots(); minimap.senseSpan = player.stage === 'worm' ? WORM_SENSE_SPAN : player.stage === 'maker' ? 1200 : 400; minimap.draw(rig);
    if (slow && playing) scalePanel.update(player);
  }
  world.sky.light(world, camera, st, farR);
  renderer.render(scene, camera);
  if (player.worm && player.worm.camoSample && player.stage === 'worm') player.worm.camoSample(renderer, camera, dt);
}
requestAnimationFrame(frame);

// In a shared game, the host's tab runs every wild worm and giant. When its
// window is covered or minimised, the browser stops drawing it, which would
// freeze them for everyone. A worker's clock (which the browser doesn't
// pause) keeps the world moving while no frames come; a lone player's game
// still pauses as before.
{
  const wk = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 100);'], { type: 'text/javascript' })));
  wk.onmessage = () => {
    const nowT = performance.now();
    if (!net.online || nowT - lastDrawn < 300) return;
    let left = Math.min(1, (nowT - last) / 1000);
    last = nowT;
    while (left > 1e-3) { const dt = Math.min(0.05, left); left -= dt; step(dt, nowT, false); }
  };
}

// Handy for debugging from the console.
window.__desert = { step: (dt, now, live = false) => step(dt, now ?? performance.now(), live), net, renderer, sharpness: () => pixelRatio, scene, minimap, updateHud: () => updateHud, rig, camera, chunks, surfaceInfo, world, player, input, keys, setFollow: (c) => { follow = c; }, setPlaying, startGame: (s) => startGame(s) };

// The steady sounds follow what's going on round you.
function soundLevels() {
  const S = world.sfx;
  if (!S.ctx) return;
  const p = player, w = p.worm;
  let hiss = 0, rumble = 0, drone = 0;
  if (playing && p.stage === 'worm' && w) {
    const big = Math.min(1, w.len / 300);
    if (p.deep) rumble = Math.min(1, 0.25 + 0.5 * big) * Math.min(1, p.speed / 8);
    else { hiss = Math.min(1, p.speed / 12) * (0.6 + 0.4 * big); rumble = 0.35 * big * Math.min(1, p.speed / 8); }
  }
  const cx = playing ? p.x : rig.x, cz = playing ? p.z : rig.z;
  for (const c of world.convoys.list) {
    if (c.lost || c.harvesterMode !== 'harvest') continue;
    const d = Math.hypot(c.hvPos.x - cx, c.hvPos.z - cz);
    drone = Math.max(drone, Math.pow(Math.max(0, 1 - d / 2500), 2));
  }
  S.levels({ storm: world.weather.here, hiss, rumble, drone });
}

// Home screen: Your worms opens the five save slots, shown as cards
// (cards.js); a new worm then picks male or female.
let saveT = 10;
const NOSAVE = /[?&]nosave\b/.test(location.search);   // a test page
const home = document.getElementById('home');
const NSLOTS = 5;
const slotSaves = () => withCradle(Array.from({ length: NSLOTS }, (_, i) => readSave(i + 1)));
const sexWord = (s) => `<span class="wc-${s === 'F' ? 'F' : 'M'}">${s === 'F' ? 'Female' : 'Male'}</span>`;
const mutCls = (g) => (g && g.mut ? 'm-' + g.mut : '');
// Save files (user, 2026-12-20): download a worm to a file, load one into an
// empty slot, so worms can move to another browser or the offline game.
const DOWNLOAD = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M11 3h2v9l3.5-3.5 1.4 1.4L12 15.8 6.1 9.9l1.4-1.4L11 12zM4 18h16v3H4z"/></svg>';
const SAVE_KEY = 'sandworm-save-v1', slotKey = (n) => (n === 1 ? SAVE_KEY : `${SAVE_KEY}-s${n}`);   // as in save.js
// Life record and family tree (user, 2026-12-20): only on the card (the book
// button) and the death screen, never while you play.
const BOOK = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M4 4h6a3 3 0 0 1 2 1 3 3 0 0 1 2-1h6v15h-6a2 2 0 0 0-2 1 2 2 0 0 0-2-1H4zm2 2v11h4a4 4 0 0 1 1 .2V7a1 1 0 0 0-1-1zm12 0h-4a1 1 0 0 0-1 1v10.2a4 4 0 0 1 1-.2h4z"/></svg>';
function playTime(sec) { const m = Math.round((sec || 0) / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; }
function lifeRows(st) {
  st = st || {};
  const n = (k) => st[k] || 0, eaten = [];
  if (n('worms')) eaten.push(`${n('worms')} worm${n('worms') > 1 ? 's' : ''}`);
  if (n('people')) eaten.push(`${n('people')} ${n('people') > 1 ? 'people' : 'person'}`);
  if (n('vehicles')) eaten.push(`${n('vehicles')} vehicle${n('vehicles') > 1 ? 's' : ''}`);
  return [['Biggest', st.best ? `${st.best} m` : '—'], ['Time as a worm', playTime(st.time)], ['Eaten', eaten.join(', ') || 'nothing big yet'],
    ['Harvesters wrecked', n('harvesters')], ['Fights won', n('wins')], ['Most lands held', n('lands') + (n('ruler') ? ' (ruled the desert)' : '')], ['Young hatched', n('young')], ['Young grown up', n('grown')]];
}
// One worm of the family line, for the tree.
function lifeSummary(P, cause) {
  const st = P.stats || {};
  return { sex: P.sex, mut: P.genes && P.genes.mut || null, best: st.best || (P.worm ? bodyLength(P.worm.L) : 0), scars: (P.scars || []).length, young: st.young || 0, time: st.time || 0, cause: cause || null };
}
function treeHtml(line, me) {
  const all = [...(line || []), me];
  const gen = (i) => (i === all.length - 1 ? 'You' : all.length - 1 - i === 1 ? (all[i].sex === 'F' ? 'Mother' : 'Father') : `${'Great-'.repeat(Math.max(0, all.length - 3 - i))}Grand${all[i].sex === 'F' ? 'mother' : 'father'}`);
  return all.map((a, i) => `<div style="margin:2px 0 2px ${Math.min(i, 6) * 8}px">${i ? '↳ ' : ''}<b class="wc-${a.sex === 'F' ? 'F' : 'M'}">${gen(i)}</b> · ${a.best ? a.best + ' m' : 'small'}${a.mut && MUTATIONS[a.mut] ? ` · ${MUTATIONS[a.mut].name || a.mut}` : ''}${a.scars ? ` · ${a.scars} scar${a.scars > 1 ? 's' : ''}` : ''}${i < all.length - 1 && a.young ? ` · ${a.young} young` : ''}</div>`).join('');
}
function lifeHtml(s) {
  const me = { sex: s.sex, mut: s.genes && s.genes.mut, best: (s.stats || {}).best || 0, scars: (s.scars || []).length };
  return `<div style="width:100%;height:100%;overflow:auto;padding:8px 10px;font-size:13px;text-align:left;background:rgba(30,18,10,0.82);box-sizing:border-box">
    <div style="font-weight:800;margin-bottom:4px">Life record</div>
    ${lifeRows(s.stats).map(([a, b]) => `<div style="display:flex;justify-content:space-between;gap:6px"><span style="opacity:.8">${a}</span><b>${b}</b></div>`).join('')}
    <div style="font-weight:800;margin:8px 0 2px">Family tree</div>
    ${(s.line || []).length ? treeHtml(s.line, me) : '<div style="opacity:.7">The first of its line.</div>'}</div>`;
}
function flipLife(b, s) {
  world.sfx.play('click');
  const pic = b.closest('.wc-card').querySelector('.wc-pic');
  if (pic.dataset.life) { pic.innerHTML = pic.dataset.was; delete pic.dataset.life; return; }
  pic.dataset.was = pic.innerHTML; pic.dataset.life = '1';
  pic.innerHTML = lifeHtml(s);
}
function downloadSave(s, slot) {
  world.sfx.play('click');
  const who = s.sex === 'F' ? 'female' : 'male', what = s.world === 'cradle' ? 'cradle' : s.stage === 'worm' ? `level${s.level || 1}` : s.stage === 'maker' ? 'sandling' : 'larva';
  const blob = new Blob([JSON.stringify({ game: 'sandworm', v: 1, save: s })], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `sandworm-slot${slot}-${what}-${who}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  document.getElementById('save-note').textContent = `Downloaded slot ${slot} as ${a.download}. Keep it as a backup, or load it in another browser.`;
}
function uploadSave(slot) {
  world.sfx.play('click');
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = '.json,application/json';
  inp.onchange = () => {
    const f = inp.files && inp.files[0], note = document.getElementById('save-note');
    if (!f) return;
    f.text().then((t) => {
      let d = null; try { d = JSON.parse(t); } catch {}
      const s = d && d.game === 'sandworm' ? d.save : d;
      if (s && s.world === 'cradle') { delete s.old; note.textContent = writeCradle(slot, s) ? '' : `Couldn't save in this browser.`; openSlots(slot - 1); return; }
      if (!s || s.v !== 1 || !['worm', 'maker', 'plankton'].includes(s.stage)) { note.textContent = `That file isn't a Sandworm save.`; return; }
      if (NOSAVE) { note.textContent = 'Test page: saves are switched off.'; return; }
      try { localStorage.setItem(slotKey(slot), JSON.stringify(s)); } catch { note.textContent = `Couldn't save in this browser.`; return; }
      openSlots(slot - 1); showHome();
      note.textContent = `Loaded ${f.name} into slot ${slot}.`;
    });
  };
  inp.click();
}
const TRASH = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M9 3h6l1 2h4v2H4V5h4zM6 9h12l-1 12H7z"/></svg>';
function showHome() {
  const n = slotSaves().filter(Boolean).length;
  document.getElementById('save-desc').textContent = n ? `${n} saved worm${n > 1 ? 's' : ''}` : 'start your first worm';
  document.getElementById('save-note').textContent = !canSave() ? 'Saving isn\'t available in this browser: your progress won\'t be kept.'
    : `Up to ${NSLOTS} worms are saved in this browser, on this device.`;
}
const homePanel = (id) => { for (const p of ['home-main', 'home-slots', 'home-world', 'home-sex', 'home-mp']) document.getElementById(p).classList.toggle('hidden', p !== id); };
let slotCards = null, newSlot = 1, newWorld = 'desert';
document.getElementById('home-slots').after(worldPanel((w) => { world.sfx.play('click'); newWorld = w; homePanel('home-sex'); }, () => openSlots(newSlot - 1)));
// The jungle is a page of its own (single-player).
function goJungle(slot) {
  if (net.online) { document.getElementById('save-note').textContent = 'Cradle of Dust is single-player: leave the room first.'; return; }
  world.sfx.play('click'); location.href = jungleUrl(slot);
}
const played = (s) => { const ago = s.t ? Math.round((Date.now() - s.t) / 60000) : null; return ago === null ? '' : ago < 60 ? `${ago} min ago` : ago < 1440 ? `${Math.round(ago / 60)} h ago` : `${Math.round(ago / 1440)} days ago`; };
function jungleCard(s, slot) {
  const sealed = (s.w || []).filter((w) => w[1]).length, when = played(s);
  return {
    title: `Slot ${slot}`, cls: 'cradle', plain: true, pic: WORLDS.cradle.pic,
    rows: [['World', WORLDS.cradle.name], ['Gender', s.sex ? sexWord(s.sex) : '—'], ['Size', s.kind === 'worm' ? `${Math.round(+s.len) || 6} m` : +s.n ? `Sandling, with ${Math.round(+s.n)} others` : 'Sandling'],
      ['Waters sealed', `${sealed} of 91`], ['', when ? `<span style="font-weight:400;opacity:.7">played ${when}</span>` : '']],
    actions: [{ label: 'Play', run: () => goJungle(slot) }, { label: DOWNLOAD, cls: 'dl', run: () => downloadSave(s, slot) },
      { label: TRASH, cls: 'del', run: (b) => {
        if (!b.classList.contains('sure')) { b.classList.add('sure'); b.textContent = 'Delete?'; return; }
        clearCradle(slot, s.old); openSlots(slot - 1); showHome();
      } }],
  };
}
function saveCard(s, slot) {
  if (!s) return { title: `Slot ${slot}`, cls: 'empty', empty: true, ph: 'Empty', rows: [], actions: [{ label: 'New worm', run: () => { newSlot = slot; homePanel('home-world'); } },
    { label: 'Load file', cls: 'alt', run: () => uploadSave(slot) }] };
  if (s.world === 'cradle') return jungleCard(s, slot);
  const worm = s.stage === 'worm', L = worm ? levelSize(Math.max(1, s.level || 1)) : 0;
  const when = played(s);
  const young = s.brood && s.brood.young ? s.brood.young.filter((y) => !y.sib).length : 0;   // (not your brothers and sisters)
  return {
    title: `Slot ${slot}`, cls: mutCls(s.genes), genes: s.genes,
    pic: worm ? wormPicture({ L, genes: s.genes, scars: s.scars }) : '',
    ph: s.stage === 'maker' ? 'A sandling, growing under the sand' : 'A worm larva, among the sand plankton',
    rows: [['World', WORLDS.desert.name], ['Gender', sexWord(s.sex)], ['Size', worm ? `${bodyLength(L)} m · level ${s.level}` : s.stage === 'maker' ? 'Sandling' : 'Larva'],
      ...(worm ? [['Scars', (s.scars || []).length]] : []), ['Young', young], ['', s.dead ? '<span style="color:#ff8a70">Dead</span>' : `<span style="font-weight:400;opacity:.7">played ${when}</span>`]],
    actions: [{ label: s.dead ? 'Open' : 'Play', run: () => startGame(s, slot) },
      { label: BOOK, cls: 'dl', run: (b) => flipLife(b, s) },
      { label: DOWNLOAD, cls: 'dl', run: () => downloadSave(s, slot) },
      { label: TRASH, cls: 'del', run: (b) => {
        if (!b.classList.contains('sure')) { b.classList.add('sure'); b.textContent = 'Delete?'; return; }
        clearSave(slot); openSlots(slot - 1); showHome();
      } }],
  };
}
function openSlots(focus = null) {
  world.sfx.start(); world.sfx.play('click');
  const all = slotSaves();
  if (focus === null) focus = Math.max(0, all.findIndex(Boolean));
  if (slotCards) slotCards.destroy();
  homePanel('home-slots');
  slotCards = showCards(document.getElementById('slot-cards'), all.map((s, i) => saveCard(s, i + 1)), focus);
}
function startGame(save, slot = 1) {
  world.sfx.start(); world.sfx.play('click');
  if (slotCards) { slotCards.destroy(); slotCards = null; }
  player.slot = slot;
  atHome = false; home.classList.add('gone'); document.body.classList.remove('at-home');
  if (save) { applySave(player, save); hintsForOldSave(save); } else player.hints = [];
  if (!net.online || net.mode === 'host') world.sky.set(save && save.stats && Number.isFinite(save.stats.sky) ? save.stats.sky : 150);   // (a guest has the host's time)
  setPlaying(true);
  if (save && save.dead) { player.dead = true; player.deadCause = save.dead; player.hp = 0; showDeath(save.dead, true); return; }
  writeSave(player);
}

// Death screen (player.perish): pick one of your young to carry on as (cards),
// or go back to the home screen.
const death = document.getElementById('death');
let deathCards = null;
// Your own young, or a brother or sister (your parent's other young: brood.js).
const kinOf = (y) => (y.sib ? (y.sex === 'F' ? 'sister' : 'brother') : y.sex === 'F' ? 'daughter' : 'son');
// The family line of the one who carries on: you're its parent, unless it's a brother or sister (then you share yours).
const lineFor = (y) => (y && y.sib ? [...(player.line || [])] : [...(player.line || []), lifeSummary(player, player.deadCause)].slice(-8));
function pickText(young) {
  const sibs = young.filter((y) => y.sib).length, kids = young.length - sibs;
  if (!young.length) return 'You have no young to carry on as.';
  if (!sibs) return `Carry on as one of your ${kids} young:`;
  const s = sibs === 1 ? `your ${kinOf(young.find((y) => y.sib))}` : `one of your ${sibs} brothers and sisters`;
  return kids ? `Carry on as one of your ${kids} young, or as ${s}:` : `You have no young of your own, but you can carry on as ${s}:`;
}
function youngCard(y) {
  const worm = y.stage === 'worm', L = worm ? levelSize(y.level) : 0, d = Math.hypot(y.x - player.x, y.z - player.z);
  return {
    title: kinOf(y)[0].toUpperCase() + kinOf(y).slice(1) + (y.with ? ` <span style="font-weight:400;opacity:.7">with ${esc(y.with)}</span>` : ''), cls: mutCls(y.genes), genes: y.genes, pending: !worm,
    pic: worm ? wormPicture({ L, genes: y.genes, scars: [] }) : '',
    ph: y.stage === 'sandling' ? 'A sandling, growing under the sand.<br>It spins the wheel of luck when it becomes a worm.' : 'A larva, among the sand plankton.<br>It spins the wheel of luck when it becomes a worm.',
    rows: [['Gender', sexWord(y.sex)], ['Size', worm ? `${bodyLength(L)} m · level ${y.level}` : y.stage === 'sandling' ? 'Sandling' : 'Larva'],
      ['Where', `${far(d)} away`], ...(y.grown ? [['', '<span style="font-weight:400;opacity:.7">grown, on its own</span>']] : [])],
    actions: [{ label: 'Become', run: () => (y.sharedFrom ? claimShared(y) : becomeYoung(y)) },
      // Keep this one too, as a worm of its own in an empty save slot.
      ...(!y.sharedFrom && freeSlots().length ? [{ label: 'Save', cls: 'alt', run: () => saveYoung(y) }] : [])],
  };
}
// Save: a young goes into one of your empty save slots, as a worm of its
// own, and leaves this world (and the wheel) at once.
const freeSlots = () => slotSaves().map((s, i) => (s ? 0 : i + 1)).filter((n) => n && n !== player.slot);
let keepMsg = '';
function keepNote() {
  const free = freeSlots().length, el = document.getElementById('death-keep');
  if (!el) return;
  el.textContent = (keepMsg ? keepMsg + ' ' : '') + (!world.brood.young.length ? '' : free
    ? `Save puts one in an empty save slot of its own (${free} free).`
    : 'Your save slots are full: free one on the home screen to save more.');
}
function saveYoung(y) {
  const slot = freeSlots()[0];
  if (!player.dead || !slot || !world.brood.young.includes(y)) return;
  world.sfx.play('click');
  saveYoungTo(y, slot);
  world.brood.young = world.brood.young.filter((o) => o !== y);
  if (y.rival) { y.rival.dispose(); y.rival = null; }
  keepMsg = `Saved your ${kinOf(y)} in slot ${slot}.`;
  writeSave(player);
  showDeath(player.deadCause, true, true);
}
// Write a save of its own for a young you keep: it starts there next time.
function saveYoungTo(y, slot) {
  const worm = y.stage === 'worm', maker = y.stage === 'sandling';
  saveNew(slot, {
    sex: y.sex, stage: worm ? 'worm' : maker ? 'maker' : 'plankton', x: y.x, z: y.z, yaw: y.yaw || 0,
    level: worm ? y.level : 1, xp: worm ? y.xp : 0, growth: maker || worm ? undefined : Math.max(1, y.g * 100), fed: maker ? Math.max(1, y.g * 45) : undefined,
    genes: worm ? { ...(y.genes || freshGenes()), rolled: true } : { ...freshGenes(), rolled: false }, young: !worm, parentMut: worm ? null : y.pmut || null,
    stats: {}, line: lineFor(y),
  });
}
// Young you share with another player live in their game: ask it first (first come, first served).
function claimShared(rec) {
  if (!player.dead) return;
  world.sfx.play('click');
  document.getElementById('death-pick').textContent = 'Asking…';
  world.brood.claim(rec, (y) => {
    if (!player.dead) return;
    if (y) becomeYoung(y);
    else { showDeath(player.deadCause, true, true); document.getElementById('death-pick').textContent = `Too late: ${rec.with} carries on as that one (or left). ${deathCards ? 'Pick another:' : 'You have no young left to carry on as.'}`; }
  });
}
// Shared young change while you're on the death screen: refresh the cards.
world.onYoungChanged = () => { if (player.dead && !death.classList.contains('gone') && !world.brood.claiming) showDeath(player.deadCause, true, true); };
function showDeath(cause, now = false, refresh = false) {
  const P = player, young = [...world.brood.ranked(), ...world.brood.sharedYoung()];
  if (!refresh) keepMsg = '';
  document.getElementById('death-cause').textContent = cause;
  document.getElementById('death-who').textContent = P.worm
    ? `You were a level ${P.level} ${P.sex === 'F' ? 'female' : 'male'} sandworm, ${bodyLength(P.worm.L)} m long, with ${(P.scars || []).length === 1 ? '1 scar' : `${(P.scars || []).length} scars`}.` : '';
  {
    let el = document.getElementById('death-life');
    if (!el) { el = document.createElement('div'); el.id = 'death-life'; el.style.cssText = 'font-size:14px;opacity:.85;margin:2px 0 10px'; document.getElementById('death-who').after(el); }
    el.innerHTML = lifeRows(P.stats).filter(([, v]) => v && v !== '—' && v !== 'nothing big yet').map(([a, v]) => `${a}: <b>${v}</b>`).join(' · ');
  }
  document.getElementById('death-pick').textContent = pickText(young);
  if (!document.getElementById('death-keep')) { const k = document.createElement('div'); k.id = 'death-keep'; k.style.cssText = 'opacity:.75;font-size:14px;margin:4px 0 6px'; document.getElementById('death-pick').after(k); }
  keepNote();
  const was = refresh && deathCards && deathCards.current ? deathCards.current() : 0;
  if (deathCards) deathCards.destroy();
  deathCards = young.length ? showCards(document.getElementById('death-cards'), young.map(youngCard), Math.min(was, young.length - 1)) : null;
  if (!young.length) document.getElementById('death-cards').innerHTML = '';
  if (refresh) return;
  writeSave(P);
  setPlaying(false);
  document.body.classList.add('is-dead');
  // A moment to see what killed you, then the screen fades in.
  setTimeout(() => { if (player.dead) death.classList.remove('gone'); }, now ? 0 : 1800);
}
function becomeYoung(y = null) {
  if (!player.dead || !world.brood.young.length) return;
  world.sfx.play('click');
  if (!y) y = world.brood.ranked()[0];
  player.line = lineFor(y); player.stats = {};
  player.dead = false; player.deadCause = null;
  death.classList.add('gone'); document.body.classList.remove('is-dead');
  if (deathCards) { deathCards.destroy(); deathCards = null; }
  keepMsg = '';
  world.brood.takeOver(y);
  player.hp = player.maxHp || player.hp;
  setPlaying(true);
  writeSave(player);
}
world.onDeath = (cause) => showDeath(cause);
document.getElementById('death-home').onclick = () => { world.sfx.play('click'); writeSave(player); location.reload(); };
// Your worms: the save slots, on your saved worms (or the first empty slot if you have none).
document.getElementById('btn-continue').onclick = () => openSlots();
document.getElementById('btn-new').onclick = () => { openSlots(Math.max(0, slotSaves().findIndex((s) => !s))); };
document.getElementById('slots-back').onclick = () => { if (slotCards) { slotCards.destroy(); slotCards = null; } homePanel('home-main'); };
document.getElementById('btn-back').onclick = () => homePanel('home-world');
for (const [id, sex] of [['btn-male', 'M'], ['btn-female', 'F']]) document.getElementById(id).onclick = () => {
  if (newWorld === 'cradle') { if (!net.online && !writeCradle(newSlot, { t: Date.now(), sex })) { document.getElementById('save-note').textContent = `Couldn't save in this browser.`; return; } goJungle(newSlot); return; }
  clearSave(newSlot); player.sex = sex; player.lands = null; player.passive = false; player.genes = freshGenes(); player.young = false; startGame(null, newSlot);
  player.say(`You are a ${sex === 'F' ? 'female' : 'male'} worm larva among the sand plankton. Bask in the sun and eat mineral grains to grow.`, 8);
};
// Play with friends (net.js): host a room or join one with its code.
const mp = { panel: document.getElementById('home-mp'), status: document.getElementById('mp-status'), name: document.getElementById('mp-name'),
  code: document.getElementById('mp-code'), chip: document.getElementById('mp-chip') };
mp.name.value = net.name === 'Worm' && !localStorage.getItem('sandworm-name') ? '' : net.name;
function mpRefresh() {
  mp.status.textContent = net.status;
  mp.chip.textContent = net.online ? `${net.mode === 'host' ? 'Hosting' : 'In'} room ${net.code} · ${net.count} player${net.count > 1 ? 's' : ''}` : '';
  mp.chip.parentElement.style.display = net.online ? '' : 'none';
  document.getElementById('mp-leave').style.display = net.online ? '' : 'none';
  document.getElementById('mp-host').disabled = document.getElementById('mp-join').disabled = false;
}
net.onChange = mpRefresh;
const showMp = (on) => { homePanel(on ? 'home-mp' : 'home-main'); mpRefresh(); };
document.getElementById('btn-mp').onclick = () => { world.sfx.start(); world.sfx.play('click'); showMp(true); };
document.getElementById('mp-back').onclick = () => showMp(false);
document.getElementById('mp-host').onclick = async (e) => {
  e.target.disabled = true;
  try { if (await net.host(mp.name.value)) showMp(false); } catch (err) { net.changed(err.message); }
};
document.getElementById('mp-join').onclick = async (e) => {
  e.target.disabled = true;
  try { if (await net.join(mp.code.value, mp.name.value)) { showMp(false); player.say(`You joined room ${net.code}. Other players show with name tags, and as yellow dots on the map. You all share one desert: the same harvesters, patrols, sand folk and pits.`, 9); } } catch (err) { net.changed(err.message); }
};
document.getElementById('mp-leave').onclick = () => { net.leave(); mpRefresh(); };
for (const el of [mp.name, mp.code]) el.addEventListener('keydown', (e) => e.stopPropagation());
mpRefresh();

window.addEventListener('pagehide', () => { if (!atHome) writeSave(player); });
window.addEventListener('pageshow', (e) => { if (e.persisted && atHome) location.reload(); });   // (Back from the jungle: show the cards as they are now)
document.addEventListener('visibilitychange', () => { if (document.hidden && !atHome) writeSave(player); });
setPlaying(false);
rig.dist = 2200; rig.pitch = 0.6;
showHome();
