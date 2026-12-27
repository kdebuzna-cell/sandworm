// Your progress, kept in this browser (on this device only): stage, size,
// growth, health, scars, where you were, male or female, and the passive
// switch. Saved every 10 s and when the page is closed or hidden.
import { bodyLength } from './player.js';

const KEY = 'sandworm-save-v1';
// Five save slots: slot 1 keeps the old key (so an older save shows up there).
const keyOf = (slot) => (!slot || slot === 1 ? KEY : `${KEY}-s${slot}`);
// Test pages (address ending ?nosave) never write a save, so testing can't overwrite yours.
const NOSAVE = /[?&]nosave\b/.test(location.search);

export function readSave(slot = 1) {
  try { const s = JSON.parse(localStorage.getItem(keyOf(slot)) || 'null'); return s && s.v === 1 ? s : null; } catch { return null; }
}
export function clearSave(slot = 1) { if (NOSAVE) return; try { localStorage.removeItem(keyOf(slot)); } catch {} }
export function canSave() { try { localStorage.setItem(KEY + '-test', '1'); localStorage.removeItem(KEY + '-test'); return true; } catch { return false; } }

export function writeSave(P) {
  if (!P.placed || NOSAVE) return;
  // Mid-change stages are saved as the one before (you finish the change again).
  const stage = P.stage === 'cyst' ? 'maker' : P.stage === 'morph' ? 'plankton' : P.stage;
  const s = {
    v: 1, t: Date.now(), sex: P.sex || 'M', passive: !!P.passive, noDig: !!P.noDig, stage,
    x: Math.round(P.x), z: Math.round(P.z), yaw: P.yaw || 0, deaths: P.deaths || 0,
    growth: P.growth, size0: P.size0, fed: P.fed, water: P.water,
    genes: P.genes || null, young: !!P.young, parentMut: P.parentMut || null,
    hints: P.hints || [], stats: P.stats || {}, line: P.line || [], lands: P.lands || null,
    level: P.level, xp: P.xp, hp: P.hp, gravid: !!P.gravid, eggFather: P.eggFather || 0,
    brood: P.world.brood ? P.world.brood.toJSON() : null,
    mates: P.world.rivals && P.world.rivals.matesJSON ? P.world.rivals.matesJSON() : [],   // pairs are for life: they come back with you
    dead: P.dead ? P.deadCause || 'You died.' : undefined,   // killed: opening it shows the death screen again
    scars: (P.scars || []).concat(P.scarsPending || []).map((c) => ({ u: c.u, ang: c.ang, size: c.size, type: c.type, seed: c.seed, age: c.age || 0 })),
  };
  try { localStorage.setItem(keyOf(P.slot || 1), JSON.stringify(s)); } catch {}
}

// A line for the home screen.
export function describe(s) {
  if (!s) return '';
  const who = s.sex === 'F' ? 'female' : 'male';
  if (s.dead) return `Your level ${s.level} ${who} sandworm died`;
  if (s.stage === 'worm') return `Level ${s.level} ${who} sandworm`;
  if (s.stage === 'maker') return `A ${who} sandling`;
  return `A ${who} worm larva`;
}

// Put the player back as they were.
export function applySave(P, s) {
  P.sex = s.sex === 'F' ? 'F' : 'M';
  P.passive = !!s.passive;
  P.noDig = !!s.noDig;
  P.deaths = s.deaths || 0;
  P.stats = s.stats && typeof s.stats === 'object' ? s.stats : {}; P.line = Array.isArray(s.line) ? s.line : [];
  P.lands = s.lands && Array.isArray(s.lands.own) && Array.isArray(s.lands.giants) ? s.lands : null;   // (lands.js)
  P.gravid = !!s.gravid; P.eggFather = s.eggFather || 0;
  if (s.genes && s.genes.tone) P.genes = s.genes;   // older saves keep the shade a new player starts with
  P.young = !!s.young; P.parentMut = s.parentMut || null;
  if (P.world.brood) P.world.brood.load(s.brood);
  P.mates = []; P.savedMates = Array.isArray(s.mates) ? s.mates : null;   // (rivals.js brings them back once you're out in the desert)
  if (!P.placed) P.place();
  if (Number.isFinite(s.x) && Number.isFinite(s.z)) {
    const p = P.safeSpotNear(s.x, s.z, 0, 300, s.stage === 'worm' ? 6 : 1, s.stage === 'maker');
    P.x = p.x; P.z = p.z;
  }
  P.yaw = s.yaw || 0;
  if (s.stage === 'worm') {
    P.debugStage('worm', Math.max(1, s.level || 1));
    if (Number.isFinite(s.xp)) P.xp = s.xp;
    if (Number.isFinite(s.hp)) P.hp = Math.min(P.maxHp, Math.max(1, s.hp));
    // Until 2026-12-27 a young you carried on as from before it was a worm kept
    // its parent's scars: those are older than its own life as a worm. Drop them.
    const life = (P.stats.time || 0) + 10;
    P.scars = (s.scars || []).filter((c) => !P.line.length || (c.age || 0) <= life);
    P.applyScars();
  } else {
    P.debugStage(s.stage === 'maker' ? 'maker' : 'plankton');
    if (s.stage === 'maker') { if (Number.isFinite(s.fed)) P.fed = s.fed; if (Number.isFinite(s.water)) P.water = s.water; }
    else { if (Number.isFinite(s.size0)) P.size0 = s.size0; if (Number.isFinite(s.growth)) P.growth = s.growth; }
  }
  P.say(`Welcome back! ${P.stage === 'worm' ? `You're ${bodyLength(P.worm.L)} m long.` : ''} Your progress is saved in this browser.`, 5);
}
