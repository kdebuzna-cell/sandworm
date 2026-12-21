// Eggs and your young.
//
// A clutch is a clump of a few hundred pale, rice-like eggs laid in the sand.
// The mother guards it for 2 minutes; then it hatches and the larvae scatter.
// Most are lost to the desert; a handful (10 if the clutch was guarded the
// whole time, fewer if not) are followed as your young: they show on the
// minimap, live their own lives, and grow just as you did, from larva to
// sandling to worm, feeding as they go (faster on rich sand).
//
// To keep the game light, a youngster is just a few numbers (where it is,
// what stage, how grown) while it's out of sight; it only gets a body when
// it's close. A grown one in view is a full wild worm (rivals.js), but paler,
// and it never fights you, and you can never eat it (nor it you).
// If you die, you can carry on as one of them (J).
//
// Leaving home: at 40 m long (GROWN_M) a youngster can fend for itself. You're
// told, it swims off 1.5–3 km away from you, and from then on it no longer
// comes to feed in your funnels nor grows faster in them: it lives like any
// wild worm (still your young: on the map, never fights you, J still works).
// (Before that, young already wander: off screen, drift() sends each one every
// 8–16 s to the richest of six spots a little way off, so a brood spreads out
// from the nest as the sand round it is grazed; in view, a grown one is a wild
// worm that forages the same way. Only your funnel, while it's rich, pulls the
// still-dependent ones back in.)
import * as THREE from 'three';
import { surfaceInfo } from './terrain.js';
import { food, groundAt, pocketAt } from './ecology.js';
import { xpNeeded, levelSize, bodyLength, cruiseSpeed, foodK } from './player.js';
import { rollGenes, genesText, traitK, randomTone, MUTATION_KEYS, TRAIT_KEYS } from './genes.js';
import { larvaGeometry, critterMaterial, makerMaterial } from './critters.js';
import { makerMesh, poseMaker } from './makers.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const HATCH = 120;         // seconds from laying to hatching
const MAX_YOUNG = 40;
const LARVA_T = 240, SANDLING_T = 360;   // about how long each small stage lasts on average sand
const GRAINS = 520;
const GROWN_M = 40;
const mateOwns = (p) => !!p.owner && !!p.owner.myMate && !p.owner.removed && !p.byParent;   // a funnel your mate dug
const kinWord = (y) => y.sib ? (y.sex === 'F' ? 'sister' : 'brother') : (y.sex === 'F' ? 'daughter' : 'son');
const LUCK_GAP = 3;         // seconds between wheel-of-luck messages        // body length (m) at which your young leave you
const grainGeo = new THREE.SphereGeometry(1, 7, 5).scale(0.42, 0.42, 1);
// The eggs lie buried in the sand: they glow through it, as you do when you're deep.
const grainMat = new THREE.MeshBasicMaterial({ color: '#ffeccc', transparent: true, opacity: 0.5, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e3 = new THREE.Euler(), p3 = new THREE.Vector3(), s3 = new THREE.Vector3();

const tally = (P, k, n = 1) => { const s = P.stats || (P.stats = {}); s[k] = (s[k] || 0) + n; };   // life record (main.js cards)
export class Brood {
  constructor(world, player) {
    this.world = world; this.player = player;
    this.clutches = []; this.young = []; this.nextId = 1;
    this.luckQ = [];   // wheel-of-luck messages waiting to be shown
    this.sharedFrom = new Map();   // multiplayer: another player's id -> { name, list, t }: young you share with them, living in their game
    this.claiming = null;          // asking their game for one of them
    this.larvae = new THREE.InstancedMesh(larvaGeometry(), critterMaterial('#ffb070', 0.25), 64);
    this.larvae.count = 0; this.larvae.frustumCulled = false;
    this.makers = makerMesh(64);
    // Your young sandlings are paler than wild ones (as your young worms are),
    // so you can tell them apart: you can eat wild ones, never your own.
    this.makers.material = makerMaterial(); this.makers.material.emissive.set('#7a5a3a'); this.makers.material.emissiveIntensity = 0.75;
    world.scene.add(this.larvae, this.makers);
  }
  get rivals() { return this.world.rivals; }

  // A new clump of eggs at (x, z), laid by a worm of radius R. guard: the
  // mother (a wild worm) or 'player'.
  // A female lays: the eggs pour out of a vent near her tail, one after
  // another, and tumble into a heap in the sand under it (see update).
  layFrom(w, guard) {
    const k = Math.round(0.9 * (w.spine.length - 1)), v = w.spine[k];
    return this.addClutch(v.x, v.z, w.R, guard, 0, null, { worm: w, k, dur: 7, t: 0, from: 0, vy: v.y });
  }

  addClutch(x, z, R, guard, t = 0, n = null, lay = null) {
    const c = { x, z, R, guard, t, n: n || Math.round(rnd(260, 480)), guarded: 0, done: false };
    // The eggs: a heap of pale grains, buried in the sand (their top well under the surface).
    const mesh = new THREE.InstancedMesh(grainGeo, grainMat, GRAINS);
    const size = Math.max(0.04, R * 0.15), rad = R * 2.3 + size * 3;   // well wider than the worm, so its head doesn't hide it
    let g = groundAt(x, z) - rad * 0.7 - R * 1.2 - size * 2 - 0.3;
    if (lay) g = Math.min(g, lay.vy - R * 0.6 - rad * 0.55);   // just under her, if she's lying deeper
    const grains = [];
    for (let i = 0; i < GRAINS; i++) {
      // Packed in a rounded heap: more of them toward the middle and higher up there.
      const a = Math.random() * Math.PI * 2, r = Math.pow(Math.random(), 0.7) * rad, top = Math.sqrt(Math.max(0, 1 - (r / rad) ** 2)) * rad * 0.7;
      const h = top * (0.35 + 0.65 * Math.random());
      grains.push({ key: r / rad + (h / (rad * 0.7)) * 0.6, p: new THREE.Vector3(x + Math.cos(a) * r, g - rad * 0.15 + h, z + Math.sin(a) * r),
        q: new THREE.Quaternion().setFromEuler(e3.set(rnd(-1, 1), Math.random() * 6.28, rnd(-1, 1))), s: size * rnd(0.85, 1.15) });
    }
    if (lay) grains.sort((a, b) => a.key - b.key);   // the heap grows from the middle out and up
    grains.forEach((gr, i) => mesh.setMatrixAt(i, m4.compose(gr.p, gr.q, s3.setScalar(gr.s))));
    if (lay) { c.lay = lay; c.grains = grains; mesh.count = 0; }
    mesh.frustumCulled = false; mesh.renderOrder = 21;
    this.world.scene.add(mesh);
    c.mesh = mesh;
    if (guard && guard !== 'player') guard.clutch = c;
    this.clutches.push(c);
    return c;
  }

  // Egg thieves: now and then a hungry worm comes for a clutch nobody is
  // watching (you more than 300 m off; your mate away from her eggs). In view
  // it's a real worm (rivals.js sendRaider); out of view it just takes some.
  // One of your mates within 300 m of your eggs guards them too (user, 2026-12-21).
  mateGuard(c) {
    if (c.guard !== 'player' || !this.rivals) return false;
    return this.rivals.list.some((r) => r.myMate && !r.removed && !r.remote && Math.hypot(r.head.x - c.x, r.head.z - c.z) < 300);
  }
  guardedNow(c, d) {
    const P = this.player;
    if (P.stage === 'worm' && d < 300) return true;
    if (this.mateGuard(c)) return true;
    const m = c.guard && c.guard !== 'player' ? c.guard : null;
    return !!(m && !m.removed && Math.hypot(m.head.x - c.x, m.head.z - c.z) < 250);
  }
  raids(c, dt, d) {
    const P = this.player, mgr = this.rivals;
    if (c.sib || !(c.guard === 'player' || (c.guard && c.guard.myMate))) return;
    if (c.raider && (c.raider.removed || c.raider.state !== 'raid' || c.raider.raidC !== c)) c.raider = null;
    if (c.raider || P.stage !== 'worm' || !mgr || !mgr.sendRaider) return;
    if (c.raidT === undefined) c.raidT = rnd(20, 60);   // (eggs hatch in 2 minutes)
    if (this.guardedNow(c, d)) return;
    c.raidT -= dt;
    if (c.raidT > 0) return;
    c.raidT = rnd(45, 90);
    const far = (mgr.viewR || 1700) * 0.9;
    if (d < far) { mgr.sendRaider(c); return; }
    const take = rnd(0.1, 0.25);
    c.lost = Math.min(1, (c.lost || 0) + take); this.showEggs(c);
    P.say(`Far off, something dug into ${c.guard === 'player' ? 'your' : "your mate's"} unguarded eggs: ${Math.round((c.lost) * 100)}% of them are gone.`, 6);
  }
  // Eaten eggs vanish from the heap.
  showEggs(c) {
    if (!c.lay) c.mesh.count = Math.round(GRAINS * (1 - Math.min(1, c.lost || 0)));
  }

  hatch(c) {
    const P = this.player;
    c.done = true;
    this.world.scene.remove(c.mesh); c.mesh.dispose();
    const share = c.guarded / HATCH;
    const mother = c.guard === 'player' ? null : c.guard;
    let n = c.guard === 'player' ? (share > 0.7 ? 10 : share > 0.3 ? 7 : 4) : (mother && !mother.removed ? 10 : 6);
    // A scarred father: tougher young, more of them make it.
    const f = Math.min(6, c.father || 0), n0 = n;
    n = Math.round(n * (1 + 0.15 * f));
    // Eggs an egg thief ate never hatch.
    const lost = Math.min(1, c.lost || 0), n1 = n;
    n = Math.round(n * (1 - lost));
    n = Math.min(n, MAX_YOUNG - this.young.length);
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2, r = rnd(1, 6 + c.R * 2);
      const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
      this.young.push({ id: this.nextId++, x, z, yaw: a, sex: Math.random() < 0.5 ? 'M' : 'F', stage: 'larva', g: 0, level: 1, xp: 0, moveT: 0, rival: null, tough: f, pmut: c.pmut || null, sib: !!c.sib, co: c.co || null });
    }
    if (mother && !mother.removed && mother.state === 'guard') mother.goHome(c);
    if (!c.sib) tally(P, 'young', n);
    const d = Math.hypot(P.x - c.x, P.z - c.z);
    const where = d > 1000 ? `${(d / 1000).toFixed(1)} km away` : `${Math.round(d)} m away`;
    P.say((c.sib ? `Your ${c.sib}'s eggs hatched (${where})! Hundreds of tiny larvae wriggle out and scatter. Most won't make it; ${n} of them are marked on your map as your siblings.` : `Your eggs hatched (${where})! Hundreds of tiny larvae wriggle out and scatter. Most won't make it; ${n} of them are marked on your map as your young.`) +
      (f ? ` Their father's ${c.father} scar${c.father > 1 ? 's' : ''} made them tough: ${Math.max(0, n - n0)} more survived, and they'll grow ${f * 8}% faster.` : ' (Their father had no scars. Young from a scarred male are tougher: more survive and they grow faster.)') +
      (c.guard === 'player' && share <= 0.7 ? ' (Guard your eggs closely next time and more survive.)' : '') +
      (lost > 0 ? ` An egg thief ate ${Math.round(lost * 100)}% of the eggs: ${n1 - Math.round(n1 * (1 - lost))} fewer young.` : '') +
      (c.co ? ` They're ${c.co}'s young too: if either of you dies, you can carry on as one of them (first to pick gets it).` : ''), 10);
  }

  // Eggs coming out: each leaves the vent and drops, turning, onto the heap,
  // while waves of squeezing run down her body to the vent.
  laying(c, dt) {
    const L = c.lay, w = L.worm, FL = 0.7;
    L.t += dt;
    const v = w.spine[L.k], n = Math.min(GRAINS, Math.floor((GRAINS * L.t) / L.dur));
    let from = L.from;
    for (let i = L.from; i < n; i++) {
      const gr = c.grains[i], born = (i / GRAINS) * L.dur, p = Math.min(1, (L.t - born) / FL);
      if (p >= 1 && i === from) from++;
      const e = 1 - (1 - p) * (1 - p);
      p3.lerpVectors(v, gr.p, e); p3.y -= Math.sin(Math.PI * p) * c.R * 0.3 * (1 - e);
      q.copy(gr.q); if (p < 1) q.multiply(new THREE.Quaternion().setFromEuler(e3.set((1 - p) * 4, 0, (1 - p) * 3)));
      c.mesh.setMatrixAt(i, m4.compose(p3, q, s3.setScalar(gr.s)));
    }
    L.from = from;
    c.mesh.count = n; c.mesh.instanceMatrix.needsUpdate = true;
    const ph = (L.t * 0.85) % 1;
    w.bulge = L.t < L.dur ? { u: 0.5 + 0.4 * ph, amt: 0.2 * Math.sin(Math.PI * ph) } : null;
    if (L.t >= L.dur + FL) { c.lay = null; c.grains = null; w.bulge = null; c.mesh.count = GRAINS; }
  }

  update(dt) {
    const P = this.player;
    // Eggs.
    for (const c of this.clutches) {
      if (c.done) continue;
      c.t += dt;
      const d = Math.hypot(P.x - c.x, P.z - c.z);
      if (c.guard === 'player' && ((P.stage === 'worm' && d < 300) || this.mateGuard(c))) c.guarded += dt;
      c.mesh.visible = d < 2500;
      if (c.lay) this.laying(c, dt);
      else this.raids(c, dt, d);
      if (c.t >= HATCH) this.hatch(c);
    }
    this.clutches = this.clutches.filter((c) => !c.done);

    // The young.
    const mgr = this.rivals, pw = P.stage === 'worm' ? P.worm : null;
    const far = (mgr.viewR || 1700) * 1.05 + 150;
    let nl = 0, nm = 0;
    const left = [], freed = [];
    for (const y of this.young) {
      if (y.rival && y.rival.removed) y.rival = null;
      // Feeding: grows faster on rich sand.
      // A scarred father's young grow faster; and in your funnel, a feast many
      // times their size, they grow far faster still.
      const boost = this.funnelBoost(y);
      y.inFunnel = boost > 1;
      const f = food(y.x, y.z) * (1 + 0.08 * (y.tough || 0)) * boost;
      if (y.stage === 'larva') {
        y.g += dt / LARVA_T * (0.4 + 1.2 * f);
        if (y.g >= 1) { y.stage = 'sandling'; y.g = 0; }
      } else if (y.stage === 'sandling') {
        y.g += dt / SANDLING_T * (0.4 + 1.2 * f);
        if (y.g >= 1) {
          y.stage = 'worm'; y.g = 0; y.level = 1; y.xp = 0;
          // The wheel of luck (genes.js): a mutation and/or traits, or nothing.
          y.genes = rollGenes(y.pmut);
          const t = genesText(y.genes), kid = kinWord(y);
          this.luckQ.push(`Your ${kid} became a worm and spun the wheel of luck: ${t ? t.charAt(0).toUpperCase() + t.slice(1) + '!' : 'nothing this time.'}`);
        }
      } else {
        const L = levelSize(y.level), len = L * 5 / 3;
        y.xp += f * 21 * Math.pow(L, 0.8) * 0.5 * foodK({ len }) * dt * traitK(y.genes, 'glutton');
        const need = xpNeeded(L);
        if (y.xp >= need) {
          y.xp -= need; y.level++;
          if (!y.grown && bodyLength(levelSize(y.level)) >= GROWN_M) { if (y.sib) freed.push(y); else { this.leave(y); left.push(y); } }
          // In view: it gets its bigger body.
          if (y.rival && ['roam', 'dig', 'lurk', 'feast'].includes(y.rival.state)) { y.rival.dispose(); y.rival = null; }
        }
      }
      // Where it is: a grown one in view is a real worm; otherwise it drifts toward food.
      const d = Math.hypot(y.x - P.x, y.z - P.z);
      if (y.stage === 'worm' && pw) {
        if (!y.rival && d < far) { y.rival = mgr.spawnChild(y); }
        else if (y.rival && d > far * 1.3) { y.rival.dispose(); y.rival = null; }
      } else if (y.rival) { y.rival.dispose(); y.rival = null; }
      if (y.rival && y.leaveGoal) {
        // Leaving: in view, it forages its way off toward where it's going.
        const r = y.rival;
        if (r.state === 'feast') r.setState('roam');
        if (r.state === 'roam') { r.goal = { x: y.leaveGoal.x, z: y.leaveGoal.z, f: 1 }; r.forageT = 5; }
        if (Math.hypot(r.head.x - y.leaveGoal.x, r.head.z - y.leaveGoal.z) < 60) y.leaveGoal = null;
      }
      if (y.rival) { const h = y.rival.head; y.x = h.x; y.z = h.z; y.yaw = y.rival.yaw; }
      else this.drift(y, dt, f);
      // A body for the little ones when they're close.
      if (d < 400) {
        const gy = groundAt(y.x, y.z);
        if (y.stage === 'larva' && nl < 64) {
          const s = 0.03 + 0.22 * y.g;
          p3.set(y.x, gy + s * 0.05, y.z); q.setFromEuler(e3.set(0, y.yaw, 0)); m4.compose(p3, q, s3.setScalar(s));
          this.larvae.setMatrixAt(nl++, m4);
        } else if (y.stage === 'sandling' && nm < 64) {
          poseMaker(this.makers, nm++, y.x, gy + 0.02, y.z, y.yaw, 0.3 + 1.0 * y.g);
        }
      }
    }
    this.share(dt);
    // Wheel-of-luck results, one at a time, 3 s apart.
    this.luckT = (this.luckT || 0) - dt;
    if (this.luckQ.length && this.luckT <= 0) { P.say(this.luckQ.shift(), this.luckQ.length ? LUCK_GAP : 8); this.luckT = LUCK_GAP; }
    // A grown brother or sister (your parent is gone): from now on a wild worm like any other.
    for (const y of freed) this.release(y, true);
    if (left.length) {
      const y = left[0];
      P.say(left.length === 1
        ? `Your ${y.sex === 'F' ? 'daughter' : 'son'} is ${bodyLength(levelSize(y.level))} m long now: grown large enough to fend for ${y.sex === 'F' ? 'herself' : 'himself'}. ${y.sex === 'F' ? 'She' : 'He'} will now leave you and grow on ${y.sex === 'F' ? 'her' : 'his'} own.`
        : `${left.length} of your young have grown large enough to fend for themselves. They will now leave you and grow on their own.`, 7);
    }
    this.larvae.count = nl; this.makers.count = nm;
    this.larvae.instanceMatrix.needsUpdate = true; this.makers.instanceMatrix.needsUpdate = true;
  }

  // A brother or sister (your parent is dead) who's grown: no longer family.
  // In view it carries on as an ordinary wild worm (it can fight you, you can
  // fight it); out of view it's gone among the wild worms.
  release(y, say) {
    this.young = this.young.filter((o) => o !== y);
    let r = y.rival && !y.rival.removed ? y.rival : null;
    // Close by but not in the world right now (you just took over): it comes back as a wild worm.
    const P = this.player, far = (this.rivals.viewR || 1700) * 1.05;
    if (!r && y.stage === 'worm' && Math.hypot(y.x - P.x, y.z - P.z) < far) r = this.rivals.spawnChild(y);
    if (r) { r.child = null; r.cooldown = rnd(20, 60); r.wasSib = true; }
    if (say) {
      const he = y.sex === 'F' ? 'She' : 'He';
      this.player.say(`Your ${kinWord(y)} is ${bodyLength(levelSize(y.level))} m long now and grown. ${he} goes ${y.sex === 'F' ? 'her' : 'his'} own way: from now on ${he.toLowerCase()}'s a wild worm like any other, and you can fight ${y.sex === 'F' ? 'her' : 'him'}.`, 7);
    }
  }

  // ---- young shared with another player (multiplayer) ----
  // Young from mating with another player live in the mother's game; every
  // 2 s it sends the father's game the list, so either parent can carry on as
  // one of them after dying. Her game decides: whoever claims one first gets
  // it, and it leaves her young (net.js passes the messages, kids/claim/kidOK/kidNo).
  share(dt) {
    const net = this.world.net;
    for (const [id, s] of this.sharedFrom) if (performance.now() / 1000 - s.t > 10) { this.sharedFrom.delete(id); this.changed(); }
    if (!net || !net.online || (this.shareT = (this.shareT || 0) - dt) > 0) return;
    this.shareT = 2;
    const names = new Set(this.young.filter((y) => y.co).map((y) => y.co));
    for (const [id, a] of net.avatars) {
      if (!names.has(a.name)) continue;
      const list = this.young.filter((y) => y.co === a.name).map((y) => ({ i: y.id, st: y.stage, sx: y.sex, lv: y.level, g: +(y.g || 0).toFixed(3), x: Math.round(y.x), z: Math.round(y.z), gr: y.grown ? 1 : 0, gn: y.genes || null, pm: y.pmut || null }));
      net.sendTo(id, { k: 'kids', list });
    }
  }
  // Their young, as the father's game knows them: fresh lists only.
  sharedYoung() {
    const out = [];
    const net = this.world.net, now = performance.now() / 1000;
    for (const [id, s] of this.sharedFrom) {
      if (!net || !net.online || !net.avatars.has(id) || now - s.t > 10) continue;   // they left (or went quiet)
      for (const r of s.list) out.push({ ...r, sharedFrom: id, with: s.name });
    }
    return out;
  }
  // Ask the mother's game for one: cb(record) if it's yours, cb(null) if not (taken, or she's gone).
  claim(rec, cb) {
    const net = this.world.net;
    if (!net || !net.online || this.claiming) { cb(null); return; }
    const c = this.claiming = { from: rec.sharedFrom, i: rec.theirId, cb };
    setTimeout(() => { if (this.claiming === c) { this.claiming = null; cb(null); } }, 6000);   // (no answer: they left)
    net.sendTo(rec.sharedFrom, { k: 'claim', i: rec.theirId });
  }
  changed() { if (this.world.onYoungChanged) this.world.onYoungChanged(); }
  fromPlayer(from, m, name) {
    const net = this.world.net, ok = (v, a, b) => Number.isFinite(v) && v >= a && v <= b;
    if (m.k === 'kids' && Array.isArray(m.list)) {
      const list = [];
      for (const e of m.list.slice(0, MAX_YOUNG)) {
        if (!e || !ok(e.i, 0, 1e9) || !['larva', 'sandling', 'worm'].includes(e.st) || !ok(e.lv, 1, 400) || !ok(e.x, -1e6, 1e6) || !ok(e.z, -1e6, 1e6)) continue;
        const g = e.gn && typeof e.gn === 'object' ? e.gn : null;
        const genes = g ? { tone: Array.isArray(g.tone) && g.tone.length === 3 && g.tone.every((v) => ok(v, 0.5, 1.6)) ? g.tone : [1, 1, 1],
          mut: MUTATION_KEYS.includes(g.mut) ? g.mut : null, traits: Array.isArray(g.traits) ? g.traits.filter((t) => TRAIT_KEYS.includes(t)).slice(0, 2) : [], rolled: true } : null;
        list.push({ theirId: e.i, stage: e.st, sex: e.sx === 'F' ? 'F' : 'M', level: Math.round(e.lv), g: ok(e.g, 0, 1) ? e.g : 0, x: e.x, z: e.z, grown: !!e.gr, genes: e.st === 'worm' ? genes : null, pmut: MUTATION_KEYS.includes(e.pm) ? e.pm : null, yaw: 0, xp: 0, tough: 0 });
      }
      const old = this.sharedFrom.get(from), key = (l) => l.map((r) => r.theirId + r.stage).join();
      this.sharedFrom.set(from, { name, list, t: performance.now() / 1000 });
      if (!old || key(old.list) !== key(list)) this.changed();
    } else if (m.k === 'claim' && ok(m.i, 0, 1e9)) {
      // The father's game asks for one: first come, first served.
      const y = this.young.find((o) => o.id === m.i && o.co === name);
      if (!y) { net.sendTo(from, { k: 'kidNo', i: m.i }); return; }
      this.young = this.young.filter((o) => o !== y);
      if (y.rival) { y.rival.dispose(); y.rival = null; }
      net.sendTo(from, { k: 'kidOK', i: m.i, y: { st: y.stage, sx: y.sex, lv: y.level, g: y.g || 0, x: y.x, z: y.z, gn: y.genes || null, pm: y.pmut || null, xp: y.xp || 0 } });
      const kid = y.sib ? (y.sex === 'F' ? 'sister' : 'brother') : (y.sex === 'F' ? 'daughter' : 'son');
      this.player.say(`${name} carries on as your ${kid}${y.stage === 'worm' ? ` (${bodyLength(levelSize(y.level))} m)` : ` (a ${y.stage})`}.`, 6);
      this.changed();
    } else if ((m.k === 'kidOK' || m.k === 'kidNo') && this.claiming && this.claiming.from === from && this.claiming.i === m.i) {
      const c = this.claiming; this.claiming = null;
      if (m.k === 'kidNo' || !m.y) { c.cb(null); return; }
      // It's ours now: one of your young here, to carry on as.
      const s = this.sharedFrom.get(from), rec = s && s.list.find((r) => r.theirId === m.i);
      if (!rec) { c.cb(null); return; }
      if (s) s.list = s.list.filter((r) => r !== rec);
      const y = { ...rec, id: this.nextId++, moveT: 0, rival: null, xp: ok(m.y.xp, 0, 1e9) ? m.y.xp : 0, co: null };
      delete y.theirId;
      this.young.push(y);
      c.cb(y);
    }
  }

  // Grown (40 m): it leaves, heading off 1.5–3 km away from you.
  leave(y) {
    y.grown = true; tally(this.player, 'grown');
    const P = this.player, base = Math.atan2(y.x - P.x, y.z - P.z);
    for (let k = 0; k < 12; k++) {
      const a = base + rnd(-0.7, 0.7), d = rnd(1500, 3000), x = P.x + Math.sin(a) * d, z = P.z + Math.cos(a) * d;
      if (surfaceInfo(x, z).rock || pocketAt(x, z)) continue;
      y.leaveGoal = { x, z }; break;
    }
  }

  // Off screen: now and then it picks the richest sand a little way off and swims there.
  drift(y, dt, f) {
    let speed = y.stage === 'larva' ? 0.04 : y.stage === 'sandling' ? 0.5 : cruiseSpeed(levelSize(y.level)) * 0.4;
    y.moveT -= dt;
    if (y.leaveGoal) {
      // Leaving home: straight off to its new ground, then it lives as before.
      y.goal = { x: y.leaveGoal.x, z: y.leaveGoal.z, f: 1 }; speed *= 1.5; y.moveT = 5;
      if (Math.hypot(y.x - y.leaveGoal.x, y.z - y.leaveGoal.z) < 60) { y.leaveGoal = null; y.goal = null; y.moveT = 0; return; }
    }
    // A funnel you've stirred up nearby: it heads in to feed (the little ones
    // feel the churning and wriggle toward it, as fast as they can go).
    const fp = y.leaveGoal ? null : this.familyPit(y);
    if (fp) {
      if (!y.goal || !y.goal.pit || y.goal.pit !== fp) {
        const a = Math.random() * 6.28, r = Math.random() * fp.r * 0.4;
        y.goal = { x: fp.x + Math.cos(a) * r, z: fp.z + Math.sin(a) * r, f: 1, pit: fp }; y.moveT = 30;
      }
      speed = y.stage === 'larva' ? 0.25 : y.stage === 'sandling' ? 1.2 : speed * 1.6;
    } else if (y.goal && y.goal.pit) y.goal = null;
    if (!fp && (y.moveT <= 0 || !y.goal)) {
      y.moveT = rnd(8, 16);
      // Poor sand: it ranges much further looking for better (a worm up to ~600 m),
      // and if it finds none it moves on anyway, rather than sitting there starving.
      const sf = food(y.x, y.z), poor = sf < 0.3;
      const reach = poor && y.stage === 'worm' ? Math.max(300, speed * 14 * 6) : speed * 14 * (poor ? 3 : 1);
      let best = { x: y.x, z: y.z, f: sf + 0.05 };
      for (let k = 0; k < (poor ? 14 : 6); k++) {
        const a = Math.random() * Math.PI * 2, r = rnd(0.3, 1) * reach;
        const x = y.x + Math.sin(a) * r, z = y.z + Math.cos(a) * r, info = surfaceInfo(x, z);
        if (info.rock || pocketAt(x, z)) continue;
        const fx = food(x, z, info);
        if (fx > best.f) best = { x, z, f: fx };
      }
      if (poor && best.x === y.x && best.z === y.z) {
        for (let k = 0; k < 6; k++) {
          const a = Math.random() * Math.PI * 2, x = y.x + Math.sin(a) * reach, z = y.z + Math.cos(a) * reach;
          if (!surfaceInfo(x, z).rock && !pocketAt(x, z)) { best = { x, z, f: 0 }; break; }
        }
      }
      y.goal = best;
    }
    const dx = y.goal.x - y.x, dz = y.goal.z - y.z, dl = Math.hypot(dx, dz);
    if (dl > 0.05) {
      const step = Math.min(dl, speed * dt), nx = y.x + dx / dl * step, nz = y.z + dz / dl * step;
      if (!surfaceInfo(nx, nz).rock) { y.x = nx; y.z = nz; y.yaw = Math.atan2(dx, dz); }
      else if (!(y.goal && y.goal.pit)) y.moveT = 0;   // rock in the way: pick somewhere else
    }
  }

  // How much faster it grows right now: 1 normally; in your funnel, more the
  // smaller it is next to the funnel (a larva in it is swimming in food).
  // Brothers and sisters (your parent is dead) have no one to dig for them:
  // they dig and feed in funnels of their own, which counts as 2x however far
  // off they are (their own funnels aren't kept track of out of view).
  funnelBoost(y) {
    const P = this.player, pits = this.world.pits;
    const base = y.sib && y.stage === 'worm' && !y.grown ? 2 : 1;
    if (!pits || !pits.list.length || y.grown) return base;   // grown and gone: no special feeding
    const x = y.rival ? y.rival.head.x : y.x, z = y.rival ? y.rival.head.z : y.z;
    for (const p of pits.list) {
      const ours = (p.owner === P && !!y.sib === !!p.byParent) || (!y.sib && mateOwns(p)), own = y.rival && p.owner === y.rival;   // (or your mate's, or one it dug itself)
      if (!(ours || own) || p.collapsing || p.food < 0.15 || Math.hypot(x - p.x, z - p.z) > p.r) continue;
      if (y.stage !== 'worm') return 4;
      const R = levelSize(y.level) / 18;
      return Math.max(2, Math.min(5, p.r / (R * 8)));
    }
    return base;
  }

  familyPit(y) {
    const P = this.player, pits = this.world.pits;
    if (!pits || !pits.list.length || y.grown) return null;
    const reach = y.stage === 'larva' ? 60 : y.stage === 'sandling' ? 250 : 1000;
    let best = null, bd = reach;
    for (const p of pits.list) {
      if (!(p.owner === P && !!y.sib === !!p.byParent) && !(!y.sib && mateOwns(p))) continue;   // siblings: only your parent's funnels; your young: yours or your mate's
      if (p.collapsing || p.food < 0.15) continue;
      const d = Math.hypot(p.x - y.x, p.z - y.z);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  // For the HUD: how many of your young are eating at your funnel, or on their way.
  funnelText(list = this.young) {
    const P = this.player, pits = this.world.pits;
    const sib = !!(list[0] && list[0].sib);
    const mine = pits ? pits.list.filter((p) => ((p.owner === P && sib === !!p.byParent) || (!sib && mateOwns(p))) && !p.collapsing && p.food >= 0.15) : [];
    if (!mine.length) return '';
    const whose = mine.every((p) => p.byParent === mine[0].byParent) && mine[0].byParent ? `your ${mine[0].byParent}'s` : mine.every(mateOwns) ? "your mate's" : mine.some(mateOwns) ? "the family's" : 'your';
    let eat = 0, coming = 0;
    for (const y of list) {
      if (y.rival && !y.rival.removed) {
        const r = y.rival, p = r.feastPit;
        if (r.state === 'feast' && p) { if (Math.hypot(r.head.x - p.x, r.head.z - p.z) < p.r * 1.3) eat++; else coming++; }
        continue;
      }
      const p = this.familyPit(y);
      if (!p) continue;
      if (Math.hypot(y.x - p.x, y.z - p.z) < p.r) eat++; else coming++;
    }
    const G = '#bff0c8';
    if (eat || coming) return ` · <b style="color:${G}">${eat} feeding in ${whose} funnel</b>${eat ? ' (growing fast)' : ''}${coming ? `, ${coming} on the way` : ''}`;
    return ` · <span class="dim">${whose} funnel is too far for them (larvae come from 60 m, sandlings 250 m, grown young 1 km)</span>`;
  }

  // HUD line.
  status() {
    const n = this.young.length, c = this.clutches[0];
    if (!n && !c) return '';
    let s = '';
    // Your own young, and (after you carried on as one of them) your brothers and sisters.
    for (const [label, list] of [['Your siblings', this.young.filter((y) => y.sib)], ['Your young', this.young.filter((y) => !y.sib)]]) {
      if (!list.length) continue;
      const k = { larva: 0, sandling: 0, worm: 0 };
      for (const y of list) k[y.stage]++;
      const parts = [k.larva && `${k.larva} larva${k.larva > 1 ? 'e' : ''}`, k.sandling && `${k.sandling} sandling${k.sandling > 1 ? 's' : ''}`, k.worm && `${k.worm} worm${k.worm > 1 ? 's' : ''}`].filter(Boolean).join(', ');
      const own = list.filter((y) => y.grown).length;
      s += `<b style="color:#bff0c8">${label}</b>: ${list.length} (${parts}${own ? `; ${own} grown and on ${own > 1 ? 'their' : 'its'} own` : ''})${this.funnelText(list)}<br>`;
    }
    if (c) {
      const raid = this.clutches.find((k) => k.raider) ;
      if (raid) { const r = raid.raider, at = Math.hypot(r.head.x - raid.x, r.head.z - raid.z) < r.R * 2 + 6, dx = raid.x - this.player.x, dz = raid.z - this.player.z;
        s += `<b style="color:#ff6a50">${at ? 'A worm is eating ' : 'A worm is going for '}${raid.guard === 'player' ? 'your' : "your mate's"} eggs!</b> ${Math.round(Math.hypot(dx, dz))} m away${raid.lost ? ` · ${Math.round(raid.lost * 100)}% gone` : ''}<br>`; }
      const left = Math.max(0, HATCH - c.t), d = Math.hypot(this.player.x - c.x, this.player.z - c.z);
      s += `<b style="color:#f1e6cf">Eggs</b> hatch in ${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}, ${d > 1000 ? (d / 1000).toFixed(1) + ' km' : Math.round(d) + ' m'} away${c.guard === 'player' ? (d < 300 && this.player.stage === 'worm' ? ' · <i>guarding</i>' : this.mateGuard(c) ? ' · <i>your mate is guarding</i>' : ' · <b style="color:#ff8a70">unguarded!</b>') : ''}${c.lost ? ` · <b style="color:#ff8a70">${Math.round(c.lost * 100)}% eaten</b>` : ''}${c.father ? ` · <span style="color:#ffcf8a">father's ${c.father} scar${c.father > 1 ? 's' : ''}: +${Math.min(6, c.father) * 15}% young</span>` : ''}<br>`;
    }
    return s;
  }

  // Biggest first (worms by level, then sandlings, then larvae).
  ranked() {
    const rank = (y) => (y.stage === 'worm' ? 2000 + y.level : y.stage === 'sandling' ? 1000 + y.g : y.g);
    return [...this.young].sort((a, b) => rank(b) - rank(a));
  }

  // After dying: carry on as one of your young (the one picked on the death
  // screen; the biggest if none is given). You take on its genes too.
  takeOver(pick = null) {
    const P = this.player;
    if (!this.young.length) return false;
    const parent = P.sex === 'F' ? 'mother' : 'father';
    const y = pick && this.young.includes(pick) ? pick : this.ranked()[0];
    this.young = this.young.filter((o) => o !== y);
    if (y.stage === 'worm') { P.genes = y.genes || rollGenes(y.pmut || null); P.genes.rolled = true; P.young = false; }
    else { P.genes = { tone: randomTone(), mut: null, traits: [], rolled: false }; P.young = true; P.parentMut = y.pmut || null; }   // it spins the wheel when it becomes a worm
    const mgr = this.rivals;
    if (mgr.others && !mgr.remoteMode && mgr.others().length) {
      // Hosting: your friends' wild worms and giants stay; only yours (family) go.
      for (const r of mgr.list) if (r.child || r.myMate) r.dispose();
      mgr.list = mgr.list.filter((r) => !r.removed); mgr.engaged = null; mgr.meal = null; mgr.seeded = false; P.inFight = false;
    } else mgr.clear();
    for (const o of this.young) o.rival = null;
    P.sex = y.sex; P.mates = []; P.gravid = false; P.dancing = false; P.mating = false;
    P.x = y.x; P.z = y.z; P.yaw = y.yaw;
    if (y.stage === 'worm') {
      P.debugStage('worm', y.level); P.xp = y.xp; P.scars = []; P.scarsPending = []; P.applyScars();
      if (this.world.mating) this.world.mating.amt = 0;
    } else if (y.stage === 'sandling') { P.debugStage('maker'); P.fed = Math.max(1, y.g * 45); }
    else { P.debugStage('plankton'); P.growth = Math.max(1, y.g * 100); }
    const what = y.stage === 'worm' ? `${/^(8|11|18)\b|^8/.test(String(bodyLength(levelSize(y.level)))) ? 'an' : 'a'} ${bodyLength(levelSize(y.level))} m worm` : y.stage === 'sandling' ? 'a sandling' : 'a larva';
    // The rest are now your brothers and sisters, and your parent's funnels
    // are your mother's (or father's): you, a small worm, feast in them.
    for (const o of this.young) o.sib = true;
    for (const c of this.clutches) if (!c.sib) c.sib = parent;
    const pits = this.world.pits;
    if (pits) for (const p of pits.list) if (p.owner === P) p.byParent = p.byParent ? 'grand' + p.byParent.replace(/^(grand)+/, '') : parent;
    const grownSibs = this.young.filter((o) => o.grown);
    for (const o of grownSibs) this.release(o, false);
    P.say(`You carry on as one of your young: ${what}, ${y.sex === 'F' ? 'female' : 'male'}.` +
      (this.young.length ? ` Your brothers and sisters are still out there.` : '') +
      (grownSibs.length ? (grownSibs.length > 1 ? ` The ${grownSibs.length} already grown are wild worms now: you can fight them.` : ` Your grown ${kinWord(grownSibs[0])} is a wild worm now: you can fight ${grownSibs[0].sex === 'F' ? 'her' : 'him'}.`) : '') +
      (pits && pits.list.some((p) => p.owner === P && !p.collapsing) ? ` Your ${parent}'s funnel is still there: a small worm grows very fast in it.` : ''), 9);
    return true;
  }

  // For saving.
  toJSON() {
    return {
      young: this.young.map((y) => ({ x: Math.round(y.x), z: Math.round(y.z), yaw: y.yaw, sex: y.sex, stage: y.stage, g: y.g, level: y.level, xp: y.xp, tough: y.tough || 0, grown: !!y.grown, genes: y.genes || null, pmut: y.pmut || null, sib: !!y.sib, co: y.co || null })),
      clutches: this.clutches.map((c) => ({ x: c.x, z: c.z, R: c.R, t: c.t, n: c.n, mine: c.guard === 'player', guarded: c.guarded, father: c.father || 0, pmut: c.pmut || null, sib: c.sib || null, co: c.co || null, lost: c.lost || 0 })),
    };
  }
  load(s) {
    if (!s) return;
    for (const y of s.young || []) {
      // Young that became worms before there were genes: they spin the wheel now.
      const g = y.stage === 'worm' && !y.genes ? rollGenes(y.pmut || null) : y.genes || null;
      this.young.push({ ...y, genes: g, id: this.nextId++, moveT: 0, rival: null });
    }
    for (const c of s.clutches || []) {
      // A wild mother isn't saved: those eggs count as guarded.
      const k = this.addClutch(c.x, c.z, c.R, c.mine ? 'player' : null, c.t, c.n);
      k.guarded = c.mine ? c.guarded : HATCH; k.father = c.father || 0; k.pmut = c.pmut || null; k.sib = c.sib || null; k.co = c.co || null; k.lost = c.lost || 0; this.showEggs(k);
    }
  }
}
