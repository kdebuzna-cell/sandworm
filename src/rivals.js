// Rival worms: wild worms of all sizes living out on the map.
//
// A handful are always out there (see the orange dots on the map), from ones
// half your size to ones a bit bigger. They roam toward rich plankton and
// graze it, as you do. New ones only ever appear far beyond what you can see,
// and wander in; as you outgrow the little ones, far-off ones are replaced by
// worms nearer your new size. Feed long on rich sand and the nearest one about
// your size feels it and swims over from wherever it is to fight you for the
// patch: it rears up and
// sways round you. Stay and it fights: it circles, rears back (the warning),
// then lunges. Ram its side with a surge (Shift) to hurt it; dodge (A/D) or
// dive (Z) to avoid the lunge. Swim away and it chases you to the edge of its
// territory, biting at your tail, then lets you go.
//
// Win: it flees, you gain 3 levels and the patch is left alone for a
// while. Lose: you're not killed, but driven off, and lose some growth.
//
// Worms half your size or smaller are prey: they flee when they notice you
// (not while you're diving), and if your mouth reaches one you eat it for a
// level: a strike (head up, jaws wide, snap down), then it's slurped in head
// first along the sand, then a lump goes down your body to the tail.
import * as THREE from 'three';
import { surfaceInfo } from './terrain.js';
import { food, grazeWake, groundAt, pocketAt } from './ecology.js';
import { BODY, SmallWorm, xpNeeded, xpForLevels, xpForLevelsF, levelOf, levelSize, RIVAL_LEVELS, bodyLength, cruiseSpeed, foodK, rollScars, oneScar, paintScars, WORM_SENSE_SPAN } from './player.js';
// New wild worms turn up beyond the edge of your sense map (and seismic view), never in it:
// you wander into places they live rather than watch them pop up.
const OUT_OF_SENSE = WORM_SENSE_SPAN * 0.5 + 300;
const COURTING = ['court', 'suitor', 'nest', 'laying', 'guard', 'home', 'duel', 'await', 'escort', 'defend', 'feast'];   // busy with courtship and eggs (mating.js, brood.js)
const CHILD_TINT = new THREE.Color(0.96, 0.84, 0.72);   // your young: paler, like you
// Words for a worm in messages: she/her or he/his, never "it" (user, 2026-12-22).
const pro = (r) => (r.sex === 'F' ? { he: 'she', He: 'She', him: 'her', his: 'her', His: 'Her' } : { he: 'he', He: 'He', him: 'him', his: 'his', His: 'His' });
const FIGHTING = ['fight', 'challenge', 'chase', 'beaten', 'duel', 'brawl', 'defend'];   // its scars come once a fight's over
const BRAWL_RATIO = 1.3;   // wild worms this close in size (or closer) may fight each other
import { wormStorm } from './storm.js';
import { risePath, sinkPath, followPath, addQuick, dropQuick, surfSand, warnNear, eatHumans, SURF_TOP } from './gulp.js';
import { Worm, GIANT_SIZES } from './worms.js';
import { geneTint, rollGenes } from './genes.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const angleTo = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const bearing = (ax, az, bx, bz) => Math.atan2(bx - ax, bz - az);
const v1 = new THREE.Vector3();
const cDust = new THREE.Color('#c99a6c'), cDustDark = new THREE.Color('#a8774c');
const TINT = new THREE.Color(0.86, 0.68, 0.6);   // rivals are a darker, redder brown than you

const POP = 7;            // how many wild worms live out on the map around you
const SENSE_R = 420;      // how far a rival feels you feeding
const TERRITORY = 170;    // how far it chases from its patch
const PREY = 0.5;         // worms this size or smaller (as a share of yours) you can eat
const MEAL_LEVELS = 1;    // levels for eating one
const RIVAL_TINTS = [new THREE.Color(0.86, 0.68, 0.6), new THREE.Color(0.78, 0.72, 0.62)];

const compass = (dx, dz) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360 / 45) % 8];
const normalMax = cruiseSpeed;   // same cruising speed as yours
const turnRate = (L) => clamp(2.6 / Math.sqrt(L / 3), 0.5, 2.6);

let NID = 0;
const ATTACKED_CD = 300;   // seconds after your last blow before a worm will court you again   // a number for each wild worm, so other players' games can tell them apart

// Who dares challenge you (user, 2026-12-20): with 11 scars only worms with
// 2+ scars, with 12 only worms with 4+.
function dares(P, r) {
  const n = (P.scars || []).length;
  return n < 11 || (r.scars || []).length >= (n >= 12 ? 4 : 2);
}

const tally = (P, k, n = 1) => { const s = P.stats || (P.stats = {}); s[k] = (s[k] || 0) + n; };   // life record (main.js cards)
class Rival {
  constructor(mgr, L, x, z, yaw, tint = null) {
    this.mgr = mgr; this.world = mgr.world; this.nid = ++NID; this.uid = `${mgr.uidBase}:${this.nid}`;   // (uid: the same in every player's game, whoever runs it)
    this.sex = Math.random() < 0.5 ? 'M' : 'F';
    this.L = L;
    const g = groundAt(x, z);
    this.tint = tint || RIVAL_TINTS[mgr.made++ % 2] || TINT;
    this.worm = new SmallWorm(this.world.scene, L, x, g - L / 18 * 0.3, z, yaw, null, this.tint);
    this.R = this.worm.R;
    // Old scars from fights before you met it: males fight more, so carry more.
    this.scars = [];
    if (tint !== CHILD_TINT && !(tint && tint.child)) {
      const n = (this.sex === 'M' ? [0, 0, 1, 1, 2, 2, 3, 4, 5, 6] : [0, 0, 0, 1, 1, 2, 3])[Math.floor(Math.random() * (this.sex === 'M' ? 10 : 7))];
      for (let k = 0; k < n; k++) this.scars.push(oneScar(rnd(0.05, 0.7), rnd(-1.3, 1.3), this.R * rnd(0.8, 1.5), Math.random() < 0.35, rnd(400, 1500)));
      if (n) paintScars(this);
    }
    this.yaw = yaw; this.speed = 0;
    this.maxHp = 100; this.hp = 100;
    this.state = 'roam'; this.t = 0; this.phase = 'circle'; this.pt = 0;
    this.goal = null; this.forageT = 0; this.cooldown = rnd(10, 25);
    this.home = { x, z };
    this.kickX = 0; this.kickZ = 0; this.hitCD = 0;
    this.rear = 0; this.open = 0; this.deep = false;
    this.circleDir = Math.random() < 0.5 ? 1 : -1;
    this.removed = false;
  }

  get head() { return this.worm.head; }

  // One level bigger (your mate grows, see mating.js): the body is rebuilt
  // along the same curve, just longer and thicker.
  grow(L) {
    const old = this.worm;
    this.L = L;
    this.worm = new SmallWorm(this.world.scene, L, old.head.x, old.head.y, old.head.z, this.yaw, (d) => old.samplePath(d, new THREE.Vector3()), this.tint);
    old.dispose();
    this.R = this.worm.R; this.reskin();
  }

  // Safety net: a worm that means to be swimming but hasn't got anywhere for
  // a while (pinned against rock, say), or whose head is standing far up out
  // of the sand with no reason to be, first turns round and heads off
  // elsewhere; if that doesn't free it, it slips under and comes up nearby.
  checkStuck(dt) {
    const w = this.worm, R = this.R;
    this.stuckClock = (this.stuckClock || 0) + dt;
    if (this.stuckClock < 4) return;
    this.stuckClock = 0;
    const moved = this.stuckX === undefined ? Infinity : Math.hypot(w.head.x - this.stuckX, w.head.z - this.stuckZ);
    this.stuckX = w.head.x; this.stuckZ = w.head.z;
    const toward = ['suitor', 'await', 'escort'].includes(this.state);   // heading for you: if stuck, it comes up partway to you
    const free = (toward || ['roam', 'nest', 'guard', 'home', 'victor', 'beaten'].includes(this.state)) && !this.ridden && !this.trapped && this.mgr.engaged !== this;
    const tall = !w.pose && w.spine[0].y > groundAt(w.head.x, w.head.z) + R * 4;
    // Heading for you from far off: sliding along a rock face (moving, but
    // getting no nearer) counts as stuck too.
    const P0 = this.mgr.player, dYou = Math.hypot(P0.x - w.head.x, P0.z - w.head.z), dWas = this.stuckDYou;
    this.stuckDYou = dYou;
    const noCloser = toward && dWas !== undefined && dYou > R * 20 + 80 && dWas - dYou < R * 2 && this.wantSpeedLast > normalMax(this.L) * 0.5;
    if (free && ((moved < R && this.wantSpeedLast > normalMax(this.L) * 0.2) || tall || noCloser)) this.stuckN = (this.stuckN || 0) + 1;
    else { this.stuckN = 0; return; }
    if (this.stuckN <= 2 && !tall && !this.escape) {
      // First, work out a way round the rock (A*, as an attacker does) and swim it.
      const tx = toward ? P0.x : w.head.x + Math.sin(this.yaw) * (R * 30 + 150), tz = toward ? P0.z : w.head.z + Math.cos(this.yaw) * (R * 30 + 150);
      const reach = Math.min(600, Math.hypot(tx - w.head.x, tz - w.head.z)), a = bearing(w.head.x, w.head.z, tx, tz);
      const path = this.plan(w.head.x + Math.sin(a) * reach, w.head.z + Math.cos(a) * reach);
      if (path) { this.escape = { ...path, i: 0, t: 40 }; this.detourT = 0; return; }
    }
    if (toward && this.stuckN >= 3) {
      // Heading for you but pinned (against rock, say): it slips under the sand
      // and comes up on open sand nearby, no nearer to you than it was.
      this.stuckN = 0;
      const P = this.mgr.player, d0 = Math.hypot(P.x - w.head.x, P.z - w.head.z);
      let s = null;
      for (let t = 0; t < 12 && !s; t++) {
        const q = P.safeSpotNear(w.head.x, w.head.z, R * 4 + 15, R * 12 + 60, R * 2 + 2);
        if (Math.hypot(P.x - q.x, P.z - q.z) >= d0 * 0.95 || t === 11) s = q;
      }
      const yaw = bearing(s.x, s.z, P.x, P.z);
      w.dispose();
      this.worm = new SmallWorm(this.world.scene, this.L, s.x, groundAt(s.x, s.z) - this.L / 18 * 0.3, s.z, yaw, null, this.tint);
      this.R = this.worm.R; this.yaw = yaw; this.speed = 0; this.rear = 0; this.open = 0; this.stuckX = undefined; this.reskin();
      this.arriveDeep = true; this.deep = true;
      return;
    }
    if (toward) return;
    if (this.stuckN === 2) {
      // Turn round and make for open sand behind it.
      this.goal = { x: w.head.x - Math.sin(this.yaw) * (R * 20 + 80), z: w.head.z - Math.cos(this.yaw) * (R * 20 + 80), f: 1 };
      this.forageT = 15; this.circleDir *= -1; this.detourT = 0; this.rear = 0; this.open = 0;
    } else if (this.stuckN >= 4) {
      this.stuckN = 0;
      const P = this.mgr.player, s = P.safeSpotNear(w.head.x, w.head.z, R * 6 + 20, R * 20 + 80, R * 2 + 2);
      const yaw = Math.random() * Math.PI * 2;
      w.dispose();
      this.worm = new SmallWorm(this.world.scene, this.L, s.x, groundAt(s.x, s.z) - this.L / 18 * 0.3, s.z, yaw, null, this.tint);
      this.R = this.worm.R; this.yaw = yaw; this.speed = 0; this.goal = null; this.forageT = 0; this.rear = 0; this.open = 0; this.lurkPit = null;
      this.stuckX = undefined; this.reskin();
    }
  }

  // It has felt you feeding on its sand: come and challenge you, or, if it's
  // too small to take you on, slink away.
  notice() {
    const mgr = this.mgr, P = mgr.player, pw = P.worm;
    if (this.myMate) return;   // your mates never come for you
    if (this.L < pw.L * 0.8) { this.flee = true; this.cooldown = 40; return; }
    mgr.engage(this);
    this.bestD = Infinity; this.stuckT = 0; this.blockedT = 0; this.planT = 0; this.path = null;
    this.setState('approach');
    const dx = pw.head.x - this.head.x, dz = pw.head.z - this.head.z, d = Math.hypot(dx, dz);
    this.giveUpT = d / (normalMax(this.L) * 2.5) * 2 + 90;   // a long way off takes a while to cross
    const far = d > 1000 ? `${(d / 1000).toFixed(1)} km` : `${Math.round(d)} m`;
    if (!this.invader) P.say(`A rival worm feels you feeding and is coming for your patch from ${far} ${compass(-dx, -dz)} (the orange dot on the map): ${bodyLength(this.L)} m long, ${mgr.sizeWord(this)}. Fight, or swim away.`, 8);
  }
  // You attacked it while it was minding its own business: it turns on you.
  provoke() {
    const mgr = this.mgr, P = mgr.player;
    if (mgr.engaged === this) return;
    mgr.engage(this);
    this.lurkPit = null; this.flee = false; this.cooldown = 0; this.path = null;
    this.giveUpT = 120;
    P.say(`You attack the ${bodyLength(this.L)} m rival! ${pro(this).He} turns to fight you.`, 3);
    if (this.world.sfx) this.world.sfx.play('roar', 0.8);
  }
  // Not busy with you, but you can start a fight with it: out on the sand,
  // not fleeing or already beaten, and no other rival on you right now.
  provokable() {
    const mgr = this.mgr;
    return !mgr.engaged && !mgr.player.passive && !this.child && !this.myMate && !this.ridden && !this.isDeep && !this.trapped && !this.flee && ['roam', 'dig', 'lurk', 'victor'].includes(this.state);
  }
  dispose() { this.worm.dispose(); this.removed = true; if (this.scarMat) this.scarMat.material.dispose(); }
  // A new body (grown, or moved when stuck): its scars go on it too.
  reskin() { if (this.scars && this.scars.length) paintScars(this); }
  // A blow it took (from you or another worm), remembered for its scars.
  took(n, fx, fz, biterR) {
    // Your blow: it won't court you (nor accept your dance) until 5 minutes after the last one.
    const pw = this.mgr.player.worm, yours = pw && fx === pw.head.x && fz === pw.head.z;
    if (yours) n *= this.mgr.player.tk('strong');   // the Strong trait (genes.js)
    this.hp -= n;
    if (yours) this.attackedByYou();
    const L = this.fightLog || (this.fightLog = { taken: 0, hits: [], rivalR: biterR });
    L.taken += n; L.rivalR = Math.max(L.rivalR, biterR);
    const b = this.bodyDist(fx, fz, 0), sp = this.worm.spine, i = Math.max(0, b.i);
    const a = sp[Math.max(0, i - 1)], c = sp[Math.min(sp.length - 1, i + 1)];
    const side = Math.sign((a.x - c.x) * (fz - sp[i].z) - (a.z - c.z) * (fx - sp[i].x)) || 1;
    L.hits.push({ u: i / (sp.length - 1), ang: side * rnd(0.2, 1.3), n });
  }

  // Attacked by you or your mate: 5 minutes from the last blow before it will court you.
  attackedByYou() {
    const was = this.courtWhy === 'attacked' && this.courtCD > 0;
    this.courtCD = was ? ATTACKED_CD : Math.max(this.courtCD || 0, ATTACKED_CD);
    if (!was) { this.courtWhy = 'attacked'; this.courtTold = false; }
  }

  // Her eggs have hatched (or are gone): your mate (a female) stays by the
  // nest from now on; any other mother goes her own way.
  goHome(c) {
    const at = c || this.clutch || this.lastNest;
    this.clutch = null;
    if (this.myMate && at) { this.homeAt = { x: at.x, z: at.z }; this.homeGoal = null; this.setState('home'); }
    else { this.setState('roam'); this.cooldown = 60; }
  }
  // After digging or lurking: your mate (a female) goes back to her nest; anyone else roams.
  // Your mate, now and then, digs a funnel of its own near you (or by her
  // nest) on rich sand, when the family has no good funnel close by: it's
  // family, so it never traps or fills in for you or your young, and your
  // young (and you) feed in it as in yours.
  mateDigs(dt, near) {
    const pits = this.world.pits, P = this.mgr.player;
    if (!this.myMate || !pits || this.flee || !near || P.stage !== 'worm') return false;
    if ((this.mateDigT = (this.mateDigT ?? rnd(40, 90)) - dt) > 0) return false;
    this.mateDigT = rnd(25, 45);   // (look again in a while)
    const h = this.worm.head;
    if (food(h.x, h.z) < 0.3 || pits.list.length >= 8) return false;
    if (pits.list.some((p) => !p.collapsing && p.food > 0.4 && !p.byParent && (p.owner === P || p.owner === this || pits.family(p, P)) && Math.hypot(p.x - h.x, p.z - h.z) < 500)) return false;
    this.mateDigT = rnd(150, 240);
    this.mateDig = this.state; this.setState('dig'); this.circleDir = Math.random() < 0.5 ? 1 : -1;
    return true;
  }
  backHome() {
    if (this.myMate && this.homeAt) { this.setState('home'); this.cooldown = 40; }
    else this.setState('roam');
  }
  setState(s) {
    if (this.fightLog && FIGHTING.includes(this.state) && !FIGHTING.includes(s)) {
      const n = this.wonFight ? rollScars(this.scars, this.fightLog, this.maxHp) : 0;   // scars only for a win
      this.wonFight = false;
      this.fightLog = null; this.newScars = n;
      if (n) { if (this.scars.length) paintScars(this); }
    }
    if (s === 'chase' && this.state !== 'chase') {
      // The chase is measured by how far it runs after you, from where it
      // set off (it was already some way from you when you broke away).
      this.chaseFrom = { x: this.head.x, z: this.head.z }; this.chaseT = 0;
    }
    this.state = s; this.t = 0; this.phase = 'circle'; this.pt = rnd(1.6, 2.8);
  }

  // Is the way ahead swimmable (no rock showing, no water)?
  clear(yaw, dist) {
    const R = this.R;
    // From just ahead of the mouth, every few metres, so thin spikes of rock aren't missed;
    // and a body's width or so to either side, so it gives rock a wide berth
    // (its body follows its head: hug a rock and the body drags round it).
    const step = Math.max(3, dist / 12), m = R * 1.5 + 4, sx = Math.cos(yaw) * m, sz = -Math.sin(yaw) * m;
    for (let r = Math.min(2, dist); r <= dist + 0.01; r = r + step > dist && r < dist ? dist : r + step) {
      const x = this.head.x + Math.sin(yaw) * r, z = this.head.z + Math.cos(yaw) * r;
      const info = surfaceInfo(x, z);
      if (info.rock || pocketAt(x, z)) return false;
      if (r > R * 2 && (surfaceInfo(x + sx, z + sz).rock || surfaceInfo(x - sx, z - sz).rock)) return false;
    }
    return true;
  }
  // The whole run ahead clear of rock and water (checked every few metres)?
  clearFar(yaw, dist) {
    const n = Math.ceil(dist / 5);
    for (let k = 1; k <= n; k++) {
      const x = this.head.x + Math.sin(yaw) * dist * k / n, z = this.head.z + Math.cos(yaw) * dist * k / n;
      if (surfaceInfo(x, z).rock || pocketAt(x, z)) return false;
    }
    return true;
  }

  // Find a way round rock and water to (tx, tz) on a coarse grid (A*), as a
  // list of points to swim through. Cells are only checked when the search
  // reaches them, and the search is capped, so it stays cheap. null: no way found.
  plan(tx, tz) {
    const cell = clamp(this.R * 3, 12, 40), ox = this.head.x, oz = this.head.z;
    const gi = Math.round((tx - ox) / cell), gj = Math.round((tz - oz) / cell);
    const key = (i, j) => (i + 4096) * 8192 + (j + 4096);
    const blockedC = new Map();
    const blocked = (i, j) => {
      const k = key(i, j);
      let b = blockedC.get(k);
      if (b === undefined) {
        // Blocked if rock or water is at its middle or over most of it; a cell
        // only clipped by rock stays open, so narrow ways through still count.
        const cx = ox + i * cell, cz = oz + j * cell, q = cell * 0.35;
        const hit = (x, z) => surfaceInfo(x, z).rock || pocketAt(x, z);
        b = hit(cx, cz);
        if (!b) { let n = 0; for (const [a, c] of [[q, q], [-q, q], [q, -q], [-q, -q]]) n += hit(cx + a, cz + c) ? 1 : 0; b = n >= 3; }
        blockedC.set(k, b);
      }
      return b;
    };
    const h = (i, j) => { const dx = Math.abs(i - gi), dz = Math.abs(j - gj); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };
    const g = new Map([[key(0, 0), 0]]), from = new Map();
    const heap = [[h(0, 0), 0, 0]];
    const push = (n) => { heap.push(n); let c = heap.length - 1; while (c > 0) { const p = (c - 1) >> 1; if (heap[p][0] <= heap[c][0]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let c = 0; for (;;) { const l = 2 * c + 1, r = l + 1; let m = c; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === c) break; [heap[m], heap[c]] = [heap[c], heap[m]]; c = m; } } return top; };
    const done = new Set();
    const route = (k, end) => {
      const pts = end ? [end] : [];
      for (let c = k; c !== key(0, 0); c = from.get(c)) { const ci = Math.floor(c / 8192) - 4096, cj = (c % 8192) - 4096; pts.push({ x: ox + ci * cell, z: oz + cj * cell }); }
      return pts.length > 1 ? { pts: pts.reverse(), cell } : null;
    };
    // If the spot itself is in rock (or too far round to reach in one go),
    // head for the nearest place to it the search got to.
    let best = key(0, 0), bh = h(0, 0);
    for (let n = 0; heap.length && n < 6000; n++) {
      const [, i, j] = pop(), k = key(i, j);
      if (done.has(k)) continue;
      done.add(k);
      if (Math.abs(i - gi) <= 1 && Math.abs(j - gj) <= 1) return route(k, { x: tx, z: tz });
      if (h(i, j) < bh) { bh = h(i, j); best = k; }
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        if (!a && !b) continue;
        const ni = i + a, nj = j + b, nk = key(ni, nj);
        if (done.has(nk) || blocked(ni, nj)) continue;
        if (a && b && (blocked(i + a, j) || blocked(i, j + b))) continue;   // don't cut corners of rock
        const ng = g.get(k) + (a && b ? 1.414 : 1);
        if (ng < (g.get(nk) ?? Infinity)) { g.set(nk, ng); from.set(nk, k); push([ng + h(ni, nj), ni, nj]); }
      }
    }
    return bh < h(0, 0) - 2 ? route(best) : null;
  }

  move(dt, wantYaw, wantSpeed, lookMax = Infinity) {
    const w = this.worm, R = this.R;
    // Getting itself unstuck: swimming a planned way round rock (checkStuck).
    const E = this.escape;
    if (E) {
      const pts = E.pts, near = (p) => Math.hypot(p.x - w.head.x, p.z - w.head.z) < E.cell * 1.5;
      while (E.i < pts.length - 1 && near(pts[E.i])) E.i++;
      if ((E.t -= dt) <= 0 || (E.i >= pts.length - 1 && near(pts[pts.length - 1])) || this.mgr.engaged === this) this.escape = null;
      else {
        const aim = pts[Math.min(E.i + 1, pts.length - 1)];
        wantYaw = bearing(w.head.x, w.head.z, aim.x, aim.z); wantSpeed = Math.max(wantSpeed, normalMax(this.L) * 0.9);
        lookMax = Math.min(lookMax, Math.max(R * 2, Math.hypot(aim.x - w.head.x, aim.z - w.head.z)));
      }
    }
    // Slow down for sharp turns, so a big fast worm can actually follow a way round.
    const off = Math.abs(angleTo(this.yaw, wantYaw));
    if (off > 0.4) wantSpeed = Math.min(wantSpeed, normalMax(this.L) * (off > 1.2 ? 0.6 : 1.2));
    // Steer round rock and water.
    // Once it picks a side to go round something, it keeps to that side
    // (following the edge) until the way it wants to go is open again.
    const look = Math.min(R * 4 + Math.max(this.speed, 1) * 1.2, Math.max(R * 6, 60), lookMax);
    this.detourT = (this.detourT || 0) - dt;
    // While going round something, keep following its edge until the way
    // ahead is open for a good stretch, not just a few metres (a long ridge
    // would otherwise turn it straight back into the rock again and again).
    const blocked = !this.clear(wantYaw, look) || (this.detourT > 0 && !this.clearFar(wantYaw, Math.min(look + 30 + R * 6, lookMax)));
    if (blocked) {
      if (!(this.detourT > 0)) this.detourSide = this.forceSide || (Math.random() < 0.5 ? 1 : -1);
      let found = null;
      for (const k of [0.4, 0.8, 1.2, 1.6, 2.0, 2.5, 3.0]) {
        if (this.clear(wantYaw + this.detourSide * k, look)) { found = wantYaw + this.detourSide * k; break; }
      }
      if (found === null) for (const k of [0.8, 1.6, 2.5]) if (this.clear(wantYaw - this.detourSide * k, look)) { found = wantYaw - this.detourSide * k; this.detourSide *= -1; break; }
      if (found === null) wantSpeed = Math.min(wantSpeed, 0.3);
      else { wantYaw = found; this.detourT = 1.5; }
    }
    // In a fight it's quick and twisting (but a lunge, once launched, is hard to steer).
    const fighting = this.mgr.engaged === this && ['approach', 'challenge', 'fight', 'chase'].includes(this.state);
    const turn = turnRate(this.L) * (this.phase === 'lunge' ? 0.35 : 1) * (fighting ? 1.7 : 1) * (this.faceBoost ? 1.6 : 1);
    this.faceBoost = false;
    this.yaw += clamp(angleTo(this.yaw, wantYaw), -turn * dt, turn * dt);
    const top = normalMax(this.L) * 3.2;
    this.speed += clamp(Math.min(wantSpeed, top) - this.speed, -normalMax(this.L) * 3 * dt, normalMax(this.L) * (this.phase === 'lunge' ? 6 : 1.5) * dt);
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    let nx = w.head.x + (fx * this.speed + this.kickX) * dt, nz = w.head.z + (fz * this.speed + this.kickZ) * dt;
    const info = surfaceInfo(nx, nz);
    if (info.rock || pocketAt(nx, nz)) { this.bumped = true; nx = w.head.x; nz = w.head.z; this.speed *= 0.5; this.kickX = this.kickZ = 0; }
    const decay = Math.exp(-4 * dt); this.kickX *= decay; this.kickZ *= decay;
    const here = surfaceInfo(nx, nz);
    const deep = this.deep && here.depth > R * 2 + 1.5 + w.D;
    const g = groundAt(nx, nz);
    const ty = deep ? g - R - 0.5 - w.D : g - R * 0.3;
    const vy = clamp((ty - w.head.y) * 2, -Math.max(this.speed, 1), Math.max(this.speed, 1));
    const ny = w.head.y + vy * dt;
    if (!Number.isFinite(nx) || !Number.isFinite(ny) || !Number.isFinite(nz) || !Number.isFinite(this.yaw)) { this.recover(); return; }
    w.head.set(nx, ny, nz);
    w.advance();
    this.isDeep = deep;
    this.good = { x: nx, z: nz, yaw: this.yaw };
  }

  // Safety net: something sent it somewhere impossible (a bad number), which
  // would leave it invisible and unreachable. It comes back where it last was.
  recover() {
    console.warn('sandworm: a wild worm got a bad position; putting it back', { state: this.state, phase: this.phase, speed: this.speed, yaw: this.yaw, kickX: this.kickX, kickZ: this.kickZ, hp: this.hp, deep: this.deep });
    const P = this.mgr.player, g = this.good;
    const s = g ? { x: g.x, z: g.z } : P.safeSpotNear(P.x, P.z, OUT_OF_SENSE, OUT_OF_SENSE + 400, this.R * 2 + 2);
    const yaw = g && Number.isFinite(g.yaw) ? g.yaw : 0;
    this.worm.dispose();
    this.worm = new SmallWorm(this.world.scene, this.L, s.x, groundAt(s.x, s.z) - this.L / 18 * 0.3, s.z, yaw, null, this.tint);
    this.R = this.worm.R; this.yaw = yaw; this.speed = 0; this.kickX = 0; this.kickZ = 0; this.rear = 0; this.open = 0;
    if (!Number.isFinite(this.hp)) this.hp = this.maxHp;
    this.reskin();
  }

  // Head for the richest sand nearby, then meander through it, feeding.
  forage(dt) {
    const w = this.worm, R = this.R, max = normalMax(this.L);
    this.forageT -= dt;
    if (this.forageT <= 0 || !this.goal) {
      this.forageT = rnd(6, 12);
      const hereF = food(w.head.x, w.head.z);
      let best = hereF > 0.35 ? { x: w.head.x + Math.sin(this.yaw) * 20, z: w.head.z + Math.cos(this.yaw) * 20, f: hereF + 0.1 } : null;
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2 + Math.random() * 0.5, r = rnd(60, 400);
        const x = w.head.x + Math.sin(a) * r, z = w.head.z + Math.cos(a) * r;
        const info = surfaceInfo(x, z);
        if (info.rock || pocketAt(x, z)) continue;
        const f = food(x, z, info) - r / 4000;
        if (!best || f > best.f) best = { x, z, f };
      }
      this.goal = best;
    }
    const gd = this.goal ? Math.hypot(this.goal.x - w.head.x, this.goal.z - w.head.z) : 0;
    const yaw = this.goal && gd > 8 ? bearing(w.head.x, w.head.z, this.goal.x, this.goal.z) : this.yaw + Math.sin(this.t * 0.7) * 0.8;
    const f = food(w.head.x, w.head.z);
    let open = 0;
    if (f > 0.25) {
      open = 1;
      grazeWake(w.head.x, w.head.z, Math.sin(this.yaw), Math.cos(this.yaw), Math.max(2, R * 4), this.speed, dt);
      this.home.x = w.head.x; this.home.z = w.head.z;
    }
    return { yaw, speed: max * (f > 0.3 ? 0.45 : 0.7), open, f };
  }

  // Hosting while you aren't a worm (a larva again, say): the wild worms
  // round your friends just go on feeding, with no you to react to.
  wander(dt) {
    if (this.state === 'eaten') return;
    this.t += dt; this.cooldown -= dt; this.hitCD -= dt;
    if (this.state !== 'roam') { this.setState('roam'); this.flee = false; this.lurkPit = null; this.trapped = null; }
    const fg = this.forage(dt);
    this.deep = false;
    this.move(dt, fg.yaw, fg.speed);
    this.rear += clamp(0 - this.rear, -2.5 * dt, 3 * dt);
    this.open += clamp(fg.open - this.open, -3 * dt, 3 * dt);
    this.checkStuck(dt);
    const P = this.mgr.player;
    this.draw(dt, P.x, P.z);
  }

  // Multiplayer: a wild worm that another player's game runs. Here it just
  // follows where the host says it is (net.js), a moment behind.
  puppet(dt) {
    const n = this.net, w = this.worm, P = this.mgr.player;
    if (!n) return;
    const ahead = Math.min(0.4, performance.now() / 1000 - n.t);
    const tx = n.x + n.vx * ahead, ty = n.y + n.vy * ahead, tz = n.z + n.vz * ahead;
    if (Math.hypot(tx - w.head.x, tz - w.head.z) > Math.max(60, w.len)) {
      // A jump (it slipped free of rock, say): a fresh body there.
      w.dispose();
      this.worm = new SmallWorm(this.world.scene, this.L, tx, ty, tz, n.yaw, null, this.tint);
      this.R = this.worm.R; this.yaw = n.yaw; this.reskin();
    } else {
      const k = 1 - Math.exp(-10 * dt);
      w.head.set(w.head.x + (tx - w.head.x) * k, w.head.y + (ty - w.head.y) * k, w.head.z + (tz - w.head.z) * k);
      this.yaw += angleTo(this.yaw, n.yaw) * Math.min(1, dt * 10);
    }
    this.worm.advance();
    this.speed = n.sp; this.isDeep = !!n.dp; this.state = n.st || 'roam'; this.hp = n.hp * this.maxHp;
    this.trapped = n.tr ? { x: this.worm.head.x, z: this.worm.head.z } : null;
    this.open += clamp(n.o - this.open, -3 * dt, 3 * dt); this.rear += clamp(n.rr - this.rear, -2.5 * dt, 3 * dt);
    const ph = P.worm ? P.worm.head : P;
    this.draw(dt, ph.x, ph.z);
  }

  // Closest distance from point (x, z) to this worm's body, from ring i0 on.
  bodyDist(x, z, i0 = 0) {
    let best = Infinity, bi = -1;
    const sp = this.worm.spine;
    for (let i = i0; i < sp.length; i += 2) {
      const d = Math.hypot(sp[i].x - x, sp[i].z - z) - this.worm.rad[i];
      if (d < best) { best = d; bi = i; }
    }
    return { d: best, i: bi };
  }

  update(dt) {
    if (this.state === 'eaten') return;   // being swallowed: the manager moves it
    if (!Number.isFinite(this.worm.head.x) || !Number.isFinite(this.worm.head.z) || !Number.isFinite(this.worm.head.y)) this.recover();
    const mgr = this.mgr, P = mgr.player, pw = P.worm;
    const w = this.worm, L = this.L, R = this.R, max = normalMax(L);
    this.t += dt; this.hitCD -= dt; this.cooldown -= dt; this.surfCD = (this.surfCD ?? rnd(20, 60)) - dt;
    const px = pw.head.x, pz = pw.head.z;
    // Out of its reach: deep under the sand, or still buried on the way up in a launch.
    const hidden = (P.covered ?? P.deep) || (P.air && pw.head.y < groundAt(px, pz) - pw.R);
    const d = Math.hypot(px - w.head.x, pz - w.head.z);
    const toP = bearing(w.head.x, w.head.z, px, pz);
    // Lurking: it keeps to the rim of your pit.
    const standoff = P.lurk ? Math.max(3 + (L + pw.L) * 0.45, P.lurk.r * 1.1) : 3 + (L + pw.L) * 0.45;
    let wantYaw = this.yaw, wantSpeed = 0, rear = 0, open = 0;
    this.deep = false;
    // Coming up under someone on the sand (gulp.js): that runs it until it's done.
    if (this.surf && this.surfUpdate(dt)) { this.checkStuck(dt); this.draw(dt, px, pz); return; }

    switch (this.ridden ? 'ridden' : this.state) {   // ridden by sand folk: they decide (below)
      case 'roam': {
        // Head for the richest sand nearby, then meander through it, feeding.
        const fg = this.forage(dt);
        wantYaw = fg.yaw; wantSpeed = fg.speed; open = fg.open;
        const f = fg.f;
        // Small enough to be eaten: it bolts when it notices you coming (it can't
        // feel you while you're diving deep).
        if (L <= pw.L * PREY && !P.deep && !this.child && d < 20 + pw.R * 14) { this.flee = true; this.fleeFast = true; }
        if (this.flee) {
          wantYaw = toP + Math.PI; wantSpeed = max * (this.fleeFast ? 1.5 : 1);
          if (d > Math.max(this.fleeFar || 0, this.fleeFast ? 60 + pw.R * 25 : 300)) { this.flee = false; this.fleeFast = false; this.fleeFar = 0; }
        }
        // A thumper calling, and it's big enough to ride: it charges in.
        const th = w.len >= 30 && !this.flee && !(this.restT > 0) && this.world.folk ? this.world.folk.nearestThumper(w.head.x, w.head.z) : null;
        if (th && th.d < 1500) { wantYaw = bearing(w.head.x, w.head.z, th.x, th.z); wantSpeed = max * (th.d < 250 ? 1.6 : 1.1); }
        if (mgr.canSense(this, d)) this.notice();
        // Now and then, on good sand not far from you, it digs a pit and lurks in it.
        const pits = this.world.pits;
        // One of the young off to dig its own funnel (the family one ran poor): as soon as it's on rich sand.
        if (this.wantOwnPit && (this.wantOwnT = (this.wantOwnT ?? 120) - dt) <= 0) { this.wantOwnPit = false; this.wantOwnT = undefined; }   // (no rich sand found: back to family funnels)
        if (this.wantOwnPit && pits && !this.flee && f > 0.25 && pits.list.length < 8) {
          this.wantOwnT = undefined;
          this.wantOwnPit = false; this.ownPit = true; this.setState('dig'); this.circleDir = Math.random() < 0.5 ? 1 : -1; break;
        }
        if (pits && !this.flee && this.cooldown <= 0 && mgr.engaged !== this && f > 0.3 && d < 1500 && pits.list.length < 5 && Math.random() < dt / 150) {
          this.setState('dig'); this.circleDir = Math.random() < 0.5 ? 1 : -1;
        }
        break;
      }
      case 'dig': {
        // Circling tight just under the sand, churning it into a pit.
        this.deep = true;
        wantYaw = this.yaw + this.circleDir * 1.5; wantSpeed = max * 0.6;
        const s = this.world.pits.digTick(this, dt, w.head, this.yaw, this.speed, this.isDeep, L, w.D, turnRate(L));
        if (this.mateDig) {
          // Your mate digging a funnel for the family: done (or no good), he's
          // back by you; the funnel stays, for all of you to feed in.
          if (s.pit && s.pit.dig >= 1) {
            const P0 = mgr.player;
            if (Math.hypot(w.head.x - P0.x, w.head.z - P0.z) < 1500) P0.say(`Your mate has dug a funnel of ${this.sex === 'F' ? 'her' : 'his'} own close by. It won't trap you or your young: you can all feed in it, and your young grow faster there, as in yours.`, 6);
          }
          if ((s.pit && s.pit.dig >= 1) || this.t > 40) { const b = this.mateDig; this.mateDig = null; this.setState(b); this.cooldown = 0; }
          break;
        }
        if (s.pit && s.pit.dig >= 1) { this.lurkPit = s.pit; this.setState('lurk'); this.lurkT = rnd(60, 150); }
        else if (this.t > 40) this.backHome();   // couldn't (thin sand, rock): give up
        break;
      }
      case 'lurk': {
        // Mouth up at the bottom of its pit, waiting for things to slide in.
        const p = this.lurkPit;
        if (!p || p.removed || p.collapsing || this.t > this.lurkT) { this.lurkPit = null; this.backHome(); break; }
        p.lurker = this;
        wantSpeed = 0; open = 1.3; rear = 0.3;
        break;
      }
      case 'court': {
        // Dancing with you (mating.js poses it): it comes up close, face to face.
        const gap = this.courtGap || (R + pw.R) * 2.4;
        wantYaw = toP; wantSpeed = d > gap * 3 ? max * 1.6 : d > gap ? max * 0.5 : 0; open = 0.6;
        break;
      }
      case 'inspect': {
        // A female you're dancing for swims a circle round you, looking you over (mating.js decides).
        const keep = (R + pw.R) * 3 + 10;
        if (d > keep * 1.8) { wantYaw = toP; wantSpeed = max * 1.2; }
        else { wantYaw = toP + this.circleDir * (Math.PI / 2 - clamp((d - keep) / keep * 1.4, -0.9, 0.9)); wantSpeed = max * 0.7; }
        open = 0.3;
        if (!P.dancing) { this.stopT = (this.stopT || 0) + dt; if (this.stopT > 2) { this.stopT = 0; this.setState('roam'); this.cooldown = 30; } } else this.stopT = 0;
        break;
      }
      case 'suitor': {
        // A male come to court you: he swims over, then dances a little way off.
        const gap = (R + pw.R) * 2.6;
        wantYaw = toP; wantSpeed = d > 400 ? max * 2 : d > gap * 4 ? max * 1.4 : d > gap * 1.4 ? max * 0.6 : 0; open = 0.4;
        if (this.holdFace && d < gap * 4) { wantYaw = this.yaw; wantSpeed = 0; }   // you're circling him: he holds still
        // Brought in out of sight: he swims under the sand, and surfaces as he nears you.
        if (this.arriveDeep) { if (d > gap * 6) this.deep = true; else this.arriveDeep = false; }
        break;
      }
      case 'escort': {
        // Your mate (a male), after mating: he keeps close to you, on guard (mating.js sends him at intruders).
        const keep = (R + pw.R) * 4 + 15;
        if (d > keep * 1.6) { wantYaw = toP; wantSpeed = max * (d > keep * 5 ? 1.9 : 1.15); }
        else { wantYaw = toP + this.circleDir * (Math.PI / 2 - clamp((d - keep) / keep * 1.4, -0.9, 0.9)); wantSpeed = max * 0.4; }
        this.mateDigs(dt, d < keep * 2.5);
        break;
      }
      case 'feast': {
        // Your mate or one of your young at a funnel you stirred up: it swims
        // slow circles down in it, mouth open, eating the plankton you brought
        // up (familyToPits sends it). Off again once the funnel's eaten out.
        const p = this.feastPit, pits = this.world.pits;
        // One of the young, and the family funnel is running poor: a funnel of
        // its own would hold more (a new one starts at about 1.15 x its
        // nutrients, pits.js), so it goes off and digs one.
        if (this.child && p && !p.collapsing && pits.list.includes(p) && (this.ownT = (this.ownT || 0) - dt) <= 0) {
          this.ownT = 3;
          const own = 1.15 * (0.55 + 0.45 * clamp((L - 0.6) / 11.4, 0, 1));
          if (p.food < own * 0.5) {
            // (The sand round a funnel is eaten out: it forages off to rich sand first, then digs.)
            this.feastPit = null; this.backTo = null; this.setState('roam'); this.wantOwnPit = true; this.cooldown = 0;
            const P0 = mgr.player, sib = this.child.sib, he = this.sex === 'F' ? 'she' : 'he';
            if (Math.hypot(w.head.x - P0.x, w.head.z - P0.z) < 1500 && !(mgr.ownSaidT > 0)) { mgr.ownSaidT = 60; P0.say(`${p.byParent ? `Your ${p.byParent}'s` : 'Your'} funnel is running poor: your ${sib ? (this.sex === 'F' ? 'sister' : 'brother') : (this.sex === 'F' ? 'daughter' : 'son')} goes off to dig ${he === 'she' ? 'her' : 'his'} own.`, 5); }
            break;
          }
        }
        if (!p || p.collapsing || !pits.list.includes(p) || p.food < 0.06 || this.t > 300) {
          this.feastPit = null; this.setState(this.backTo || 'roam'); this.cooldown = Math.max(this.cooldown, 20); break;
        }
        // Sweeps: from just past one side of the rim, mouth first down through
        // the bottom, out past the far side, then round and back through.
        const pd = Math.hypot(p.x - w.head.x, p.z - w.head.z), toPit = bearing(w.head.x, w.head.z, p.x, p.z);
        const reach = p.r * 1.3 + R * 8;   // room to turn round outside
        if (pd > reach * 1.6) { this.feastA = null; wantYaw = toPit; wantSpeed = max * (pd > p.r * 4 ? 1.3 : 0.8); }
        else {
          // In: straight at the middle. Then on out past the far rim the way
          // it was going, and round for the next pass.
          if (this.feastA == null) this.feastOut = false;
          this.feastA = 0;
          let gx = p.x, gz = p.z;
          const past = Math.cos(this.yaw - toPit) < 0;   // the middle is behind it now
          if (!this.feastOut && (pd < Math.max(R * 1.5, p.r * 0.2) || (past && pd < p.r * 0.6))) { this.feastOut = true; this.feastDir = this.yaw; }
          if (this.feastOut) {
            gx = p.x + Math.sin(this.feastDir) * reach; gz = p.z + Math.cos(this.feastDir) * reach;
            if (Math.hypot(gx - w.head.x, gz - w.head.z) < R * 3 + 2 || pd > reach * 1.1) this.feastOut = false;
          }
          wantYaw = bearing(w.head.x, w.head.z, gx, gz); wantSpeed = max * 0.4;
        }
        if (pd < p.r) {
          open = 1;
          grazeWake(w.head.x, w.head.z, Math.sin(this.yaw), Math.cos(this.yaw), Math.max(2, R * 3), this.speed, dt, 0.05);   // it shares: takes much less than you would
        }
        break;
      }
      case 'duel':
      case 'brawl':
      case 'defend': {
        // duel: two males fighting over you (a female). defend: your mate going
        // for a worm that came too close (to you, or to her eggs). Circle, rear,
        // lunge (mating.js referees).
        const def = this.state === 'defend';
        const o = def ? this.defFoe : this.duelFoe;
        if (!o || o.removed || (!def && o.state !== this.state)) { this.setState(def ? this.backTo || 'roam' : 'roam'); break; }
        const od = Math.hypot(o.head.x - w.head.x, o.head.z - w.head.z), toO = bearing(w.head.x, w.head.z, o.head.x, o.head.z);
        const st = (R + o.R) * 1.8 + 3;
        this.pt -= dt;
        if (this.phase === 'circle') {
          const e = (od - st) / st;
          wantYaw = toO + this.circleDir * (Math.PI / 2 - clamp(e * 1.4, -0.9, 0.9)); wantSpeed = max * (od > st * 2 ? (def ? 2.3 : 1.4) : 0.6); rear = 0.4;
          if (def && od > st * 2) wantYaw = toO;   // he runs it down
          if (this.pt <= 0 && od < st * 2.5) { this.phase = 'windup'; this.pt = rnd(0.5, 0.9); }
        } else if (this.phase === 'windup') {
          wantYaw = toO; wantSpeed = 0; rear = 1; open = 1; this.faceBoost = true;
          if (this.pt <= 0) { this.phase = 'lunge'; this.pt = 1; this.hitDone = false; }
        } else if (this.phase === 'lunge') {
          wantYaw = toO; wantSpeed = max * 2.8; rear = 0.35; open = 1; this.faceBoost = true;   // it homes in on the other
          if (!this.hitDone && o.bodyDist(w.head.x, w.head.z, 0).d < R * 1.6 + 1) {
            this.hitDone = true; this.pt = Math.min(this.pt, 0.2);
            o.took(rnd(9, 16) * clamp(L / o.L, 0.6, 1.6), w.head.x, w.head.z, R);
            o.kickX += Math.sin(this.yaw) * (3 + 0.5 * L); o.kickZ += Math.cos(this.yaw) * (3 + 0.5 * L);
            mgr.burst(o.head.x, o.head.z, o.R * 1.5, 25);
            if (this.state === 'brawl') mgr.brawlHit(this, o);
            else if (this.world.mating) this.world.mating[def ? 'defendHit' : 'duelHit'](this, o);
          }
          if (this.pt <= 0) { this.phase = 'recover'; this.pt = rnd(1, 2); }
        } else {
          wantYaw = this.yaw + this.circleDir * 0.6; wantSpeed = max * 0.3;
          if (this.pt <= 0) { this.phase = 'circle'; this.pt = def ? rnd(0.3, 0.9) : rnd(1.2, 2.6); if (Math.random() < 0.4) this.circleDir *= -1; }
        }
        break;
      }
      case 'await': {
        // A female waiting near you while you fight a rival male for her.
        const hold = Math.min(250, pw.len * 1.2 + 40);
        wantYaw = toP; wantSpeed = d > hold ? max * 0.8 : 0; open = 0.3;
        if (this.t > (this.contestWon ? 90 : 300)) { this.contestWon = false; this.setState('roam'); this.courtCD = 120; }
        break;
      }
      case 'nest': {
        // Off to lay her eggs, a little way away.
        const n = this.nest;
        if (!n) { this.setState('roam'); break; }
        const nd = Math.hypot(n.x - w.head.x, n.z - w.head.z);
        wantYaw = bearing(w.head.x, w.head.z, n.x, n.z); wantSpeed = max * (nd > R * 6 ? 1 : 0.4);
        if (nd < R * 4 + 3 || this.t > 40) { this.nest = null; this.speed = 0; const c = this.world.brood.layFrom(w, this); c.father = this.father || 0; c.pmut = this.fatherMut || null; this.setState('laying'); }
        break;
      }
      case 'raid': {
        // A hungry worm after your eggs (or your mate's): it swims over, dives
        // under the clutch and eats egg after egg, until a guard comes.
        const c = this.raidC;
        if (!c || c.done || (c.lost || 0) >= 1) { if (c && c.raider === this) c.raider = null; this.raidC = null; this.setState('roam'); this.cooldown = 60; break; }
        const cd = Math.hypot(c.x - w.head.x, c.z - w.head.z), ring = R * 2 + 3;
        const mother = c.guard && c.guard !== 'player' && !c.guard.removed ? c.guard : null;
        const you = P.stage === 'worm' && d < 40 + pw.R * 14;
        const her = mother && Math.hypot(mother.head.x - w.head.x, mother.head.z - w.head.z) < 40 + mother.R * 12;
        if (you || her) { mgr.raidOver(this, c, you); break; }
        this.deep = cd < 150;
        if (cd > ring) { wantYaw = bearing(w.head.x, w.head.z, c.x, c.z); wantSpeed = max * (cd > 300 ? 1.6 : 0.8); }
        else {
          wantYaw = bearing(w.head.x, w.head.z, c.x, c.z) + this.circleDir * Math.PI / 2; wantSpeed = max * 0.2; open = 1;
          this.biteT = (this.biteT ?? 1) - dt;
          if (this.biteT <= 0) { this.biteT = 4; mgr.eggBite(this, c); }
        }
        break;
      }
      case 'laying':
        // Lying still while the eggs pour out of her (brood.js), then she guards them.
        wantSpeed = 0;
        if (this.t > 7.5) this.setState('guard');
        break;
      case 'guard': {
        // Circling over her eggs until they hatch (brood.js then sends her on her way).
        const c = this.clutch;
        if (c) this.lastNest = { x: c.x, z: c.z };
        if (!c || c.done) { this.goHome(c); break; }
        const cd = Math.hypot(c.x - w.head.x, c.z - w.head.z), ring = R * 5 + 8;
        wantYaw = bearing(w.head.x, w.head.z, c.x, c.z) + this.circleDir * (Math.PI / 2 - clamp((cd - ring) / ring * 1.4, -0.9, 0.9));
        wantSpeed = max * 0.35;
        break;
      }
      case 'home': {
        // Your mate (a female) after her eggs have hatched: she stays by the
        // nest, grazing slowly round it, and drives off intruders (mating.js).
        const h = this.homeAt;
        if (!h) { this.setState('roam'); break; }
        this.pt -= dt;
        const rad = Math.max(120, w.len * 2.5);
        if (!this.homeGoal || this.pt <= 0 || Math.hypot(this.homeGoal.x - w.head.x, this.homeGoal.z - w.head.z) < R * 4) {
          const a = Math.random() * Math.PI * 2, rr = rad * Math.sqrt(Math.random());
          this.homeGoal = { x: h.x + Math.cos(a) * rr, z: h.z + Math.sin(a) * rr }; this.pt = rnd(15, 30);
        }
        const hd = Math.hypot(h.x - w.head.x, h.z - w.head.z);
        const g = hd > rad * 1.3 ? h : this.homeGoal;
        wantYaw = bearing(w.head.x, w.head.z, g.x, g.z); wantSpeed = max * (hd > rad * 1.3 ? 0.9 : 0.35); open = 0.5;
        // Now and then she digs a pit near the nest and lurks in it for a while.
        const pits = this.world.pits;
        if (pits && hd < rad && this.cooldown <= 0 && pits.list.length < 7 && Math.random() < dt / 120) { this.setState('dig'); this.circleDir = Math.random() < 0.5 ? 1 : -1; }
        break;
      }
      case 'approach':
        // It swims all the way over from wherever it was, faster than you'd swim.
        wantYaw = toP; wantSpeed = max * (d > 600 ? 3 : d > 60 ? 2.5 : 1);
        // Rock in the way? Work out a route round it (and again now and then,
        // as you move), then swim it point by point.
        // Ran into rock on the planned way (a gap too narrow): drop the plan,
        // feel round the rock for a bit, then plan again from there.
        if (this.bumped && this.path) { this.path = null; this.planT = 3; }
        this.planT = (this.planT ?? 0) - dt;
        if (this.planT <= 0) {
          this.planT = 12;
          const reach = Math.min(d, 600);   // a long way off: plan the next stretch only
          this.path = d > 40 && !this.clearFar(toP, Math.min(d, 400)) ? this.plan(w.head.x + Math.sin(toP) * reach, w.head.z + Math.cos(toP) * reach) : null;
          this.pi = 0;
        }
        if (this.path) {
          const pts = this.path.pts;
          while (this.pi < pts.length - 1 && Math.hypot(pts[this.pi].x - w.head.x, pts[this.pi].z - w.head.z) < this.path.cell * 2) this.pi++;
          const aim = pts[Math.min(this.pi + 1, pts.length - 1)];
          if (this.pi >= pts.length - 2) this.path = null;
          else { wantYaw = bearing(w.head.x, w.head.z, aim.x, aim.z); this.lookMax = Math.max(R * 2, Math.hypot(aim.x - w.head.x, aim.z - w.head.z)); }
        }
        // Hung up on rock? Try going round it the other way, for longer.
        if (d < (this.bestD ?? Infinity) - 15) { this.bestD = d; this.stuckT = 0; this.blockedT = 0; this.forceSide = 0; }
        else if ((this.stuckT = (this.stuckT || 0) + dt) > 25) {
          this.stuckT = 0; this.bestD = d; this.blockedT += 25;
          this.forceSide = -(this.detourSide || 1); this.detourT = 0; this.planT = 0;
        }
        if (this.blockedT > 70) { P.say('The rival couldn\'t find a way through the rocks to you and gives up.', 4); mgr.release(this); this.forceSide = 0; this.setState('roam'); this.cooldown = 60; break; }
        if (L < pw.L * 0.8) {
          P.say(`The rival sees how big you've grown and turns away.`, 4);
          mgr.release(this); this.setState('roam'); this.flee = true; this.cooldown = 60; break;
        }
        // Close, but rock keeps it from getting right up to you: it rears and
        // challenges you from where it is.
        const closeEnough = d < Math.max(standoff * 2, 40) && this.stuckT > 6;
        if (d < standoff * 1.15 || closeEnough) {
          // A male about your size, up close, sees you're female: he may think
          // better of it and court you instead (10%, more for your scars and a
          // mutation: mating.js changeMindChance).
          const M = this.world.mating;
          if (P.sex === 'F' && this.sex === 'M' && !this.invader && M && M.wouldCourt(this) && Math.random() < M.changeMindChance()) { M.suitor(this, true); break; }
          this.setState('challenge');
          if (this.world.sfx) this.world.sfx.play('roar');
          P.say(`${pro(this).He} rears up to challenge you! FIGHT: ram ${pro(this).his} side with a surge (Shift), or dive (Z) and launch up into ${pro(this).him} (Space); dodge ${pro(this).his} lunge with A/D or by diving. FLEE: swim away.`, 9);
        }
        if (this.t > this.giveUpT) { P.say('The rival lost interest in you.', 3); mgr.release(this); this.setState('roam'); this.cooldown = 30; }
        break;
      case 'challenge': {
        // Threat display: reared up, swaying, circling you.
        rear = 0.75 + 0.25 * Math.sin(this.t * 4);
        const e = (d - standoff) / standoff;
        wantYaw = toP + this.circleDir * (Math.PI / 2 - clamp(e * 1.4, -0.8, 0.8));
        wantSpeed = max * 0.35;
        if (d > standoff * 3 && P.speed > normalMax(pw.L) * 0.5 && Math.abs(angleTo(P.yaw, toP)) < 1.2) { this.setState('chase'); P.say('You flee. The rival gives chase!', 3); }
        else if (this.t > 4.5) { this.setState('fight'); this.pt = rnd(0.8, 1.6); }
        break;
      }
      case 'fight': {
        this.pt -= dt;
        const lp = P.lurk;
        this.pitStrike = false;
        if (lp && !hidden) {
          // You're lurking in your pit with your head out: it circles the rim,
          // rears, and strikes down into the pit at you.
          const dc = Math.hypot(w.head.x - lp.x, w.head.z - lp.z), toC = bearing(w.head.x, w.head.z, lp.x, lp.z);
          const ratio = clamp(L / pw.L, 0.6, 1.6);
          if (this.phase === 'circle') {
            const e = (dc - standoff) / standoff;
            wantYaw = toC + this.circleDir * (Math.PI / 2 - clamp(e * 1.4, -0.9, 0.9)); wantSpeed = max * 0.6; rear = 0.3;
            if (this.pt <= 0) { this.phase = 'windup'; this.pt = 0.9; }
          } else if (this.phase === 'windup') {
            wantYaw = toC; wantSpeed = 0; rear = 1; open = 1; this.pitStrike = true;
            if (this.pt <= 0) { this.phase = 'lunge'; this.pt = 1.1; this.hitDone = false; P.say(`${pro(this).He} strikes down into your pit!`, 1.5); }
          } else if (this.phase === 'lunge') {
            wantYaw = toC; wantSpeed = max * 2.6; rear = 0.2; open = 1; this.pitStrike = true;
            if (!this.hitDone && this.hitCD <= 0 && dc < pw.R * 1.6 + R + 1) {
              this.hitDone = true; this.hitCD = 0.8;
              mgr.hurtPlayer(14 * ratio, this.yaw, 1 + 0.2 * L, `${pro(this).He} bites your head where it sticks out of the pit! You snap back at ${pro(this).him}`);
              this.took(9 * clamp(pw.L / L, 0.6, 1.6), pw.head.x, pw.head.z, pw.R);   // your jaws are right there too
              mgr.burst(w.head.x, w.head.z, R, 20);
              this.phase = 'recover'; this.pt = 1.4;
            }
            if (this.pt <= 0) { this.phase = 'recover'; this.pt = 1.4; }
          } else {
            // Climbs back out to the rim (open to a counter while it does).
            wantYaw = toC + Math.PI; wantSpeed = max * 0.9; this.pitStrike = dc < lp.r;
            if (this.pt <= 0 && dc > lp.r * 0.9) { this.phase = 'circle'; this.pt = rnd(1.5, 3); }
          }
          break;
        }
        const leaving = P.speed > normalMax(pw.L) * 0.5 && Math.abs(angleTo(P.yaw, toP)) < 1.2;   // swimming away from it
        if (d > standoff * 3.4 && leaving && this.phase !== 'lunge') { this.setState('chase'); P.say('You break away. The rival gives chase!', 3); break; }
        if (this.phase === 'circle') {
          const e = (d - standoff * 0.9) / standoff;
          wantYaw = toP + this.circleDir * (Math.PI / 2 - clamp(e * 1.4, -0.9, 0.9));
          wantSpeed = max * (d > standoff * 2 ? 1 : 0.55);
          if (d > standoff * 2) wantYaw = toP;
          rear = 0.25;
          if (Math.random() < dt * 0.15) this.circleDir *= -1;
          if (this.pt <= 0) {
            if (hidden) { this.pt = 0.8; if (!this.waitSaid) { P.say(`You are under ${pro(this).him}, out of reach. ${pro(this).He} circles above, waiting.`, 3); this.waitSaid = true; } }
            else { this.phase = 'windup'; this.pt = 0.8; this.waitSaid = false; }
          }
        } else if (this.phase === 'windup') {
          // The warning: it stops, rears high and turns to face you.
          wantYaw = toP; wantSpeed = 0; rear = 1; open = 1;
          if (this.pt <= 0) { this.phase = 'lunge'; this.pt = 0.85; this.lungeYaw = toP; this.hitDone = false; }
        } else if (this.phase === 'lunge') {
          this.lungeYaw += clamp(angleTo(this.lungeYaw, toP), -0.7 * dt, 0.7 * dt);
          wantYaw = this.lungeYaw; wantSpeed = max * 2.7; rear = 0.35; open = 1;
          if (!this.hitDone && !hidden && this.hitCD <= 0) {
            const hit = mgr.playerBodyDist(w.head.x, w.head.z);
            if (hit.d < R * 1.1 + 0.2) {
              this.hitDone = true; this.hitCD = 0.6;
              const ratio = clamp(L / pw.L, 0.6, 1.6);
              mgr.hurtPlayer(22 * ratio, this.yaw, 4 + 0.5 * L, `${pro(this).His} lunge slams into you!`);
              this.phase = 'recover'; this.pt = 1.2;
            }
          }
          if (this.pt <= 0) { this.phase = 'recover'; this.pt = 1.2; }
        } else if (this.phase === 'recover') {
          // Spent after the lunge: slow and open to a counter-attack.
          wantYaw = this.yaw + this.circleDir * 0.6; wantSpeed = max * 0.25; rear = 0;
          if (this.pt <= 0) { this.phase = 'circle'; this.pt = rnd(1.6, 3); }
        }
        break;
      }
      case 'chase': {
        this.chaseT += dt;
        wantYaw = toP;
        // It surges after you for the first stretch: you can't just outswim it.
        wantSpeed = P.deep ? normalMax(L) * 0.85 : this.chaseT < 9 ? Math.min(normalMax(L) * 2.6, Math.max(normalMax(L) * 1.15, P.speed * 1.08)) : normalMax(L) * 1.15;
        if (this.hitCD <= 0 && !hidden) {
          const hit = mgr.playerBodyDist(w.head.x, w.head.z, 20);
          if (hit.d < R * 1.4 + 0.5) {
            this.hitCD = 1.1;
            mgr.hurtPlayer(10 * clamp(L / pw.L, 0.6, 1.6), this.yaw, 2 + 0.3 * L, `${pro(this).He} bites your tail!`);
          }
        }
        const run = Math.hypot(w.head.x - this.chaseFrom.x, w.head.z - this.chaseFrom.z);
        if (run > Math.max(TERRITORY, standoff * 6) || this.chaseT > 18) {   // big worms range further (about its 9 s surge)
          P.say(`The rival gives up the chase and goes back to ${pro(this).his} patch.`, 4);
          mgr.release(this); this.setState('roam'); this.goal = { x: this.home.x, z: this.home.z, f: 1 }; this.forageT = 20; this.cooldown = 30;
        } else if (d < standoff * 1.2 && this.t > 2 && (P.speed < normalMax(pw.L) * 0.4 || Math.abs(angleTo(P.yaw, toP + Math.PI)) < 1.2)) {
          // You stopped running, or turned to face it: back to the fight.
          this.setState('fight'); this.pt = rnd(0.6, 1.2);
        }
        break;
      }
      case 'beaten':
        // Dives and flees, tremor streaking away.
        this.deep = true;
        wantYaw = toP + Math.PI; wantSpeed = max * 1.7;
        if (this.t > 9) this.dispose();
        break;
      case 'victor':
        wantYaw = this.yaw + Math.sin(this.t * 0.6) * 0.7; wantSpeed = max * 0.4; open = 1; rear = this.t < 3 ? 0.8 : 0;
        if (this.t > 8) { this.setState('roam'); this.cooldown = 60; }
        break;
    }

    // You come at it fast: after a moment it reacts, turning its head to meet
    // you (heads clash) or twisting aside. Only a worm off balance after its
    // lunge can't.
    {
      const mid = w.spine[Math.floor(w.spine.length / 3)];
      const charging = mgr.engaged === this && !hidden && !P.lurk && P.speed > normalMax(pw.L) * 0.7 && d < standoff * 2.6 &&
        Math.min(Math.abs(angleTo(P.yaw, bearing(px, pz, w.head.x, w.head.z))), Math.abs(angleTo(P.yaw, bearing(px, pz, mid.x, mid.z)))) < 0.8;
      if (charging && (this.state === 'challenge' || this.state === 'chase' || (this.state === 'fight' && this.phase === 'circle'))) {
        this.chargeT = (this.chargeT || 0) + dt;
        if (this.chargeT > 0.2) {
          if (!this.counter) {
            this.counter = Math.random() < 0.65 ? 'face' : 'dodge';
            if (this.counter === 'dodge') {
              const s = angleTo(P.yaw, bearing(px, pz, w.head.x, w.head.z)) > 0 ? 1 : -1;
              this.kickX += Math.cos(P.yaw) * s * (5 + 0.5 * L); this.kickZ -= Math.sin(P.yaw) * s * (5 + 0.5 * L);
              P.say(`${pro(this).He} twists aside!`, 1.2);
            }
          }
          if (this.counter === 'face') { wantYaw = toP; wantSpeed = max * 0.8; rear = Math.max(rear, 0.5); this.faceBoost = true; }
        }
      } else { this.chargeT = 0; this.counter = null; }
    }

    // Your attacks: ram its body with a fast head (a surge), or clash heads.
    const startable = this.provokable();
    if (((mgr.engaged === this && ['approach', 'challenge', 'fight', 'chase'].includes(this.state)) || startable) && !P.deep && !P.air && this.hitCD <= 0) {   // a ram is a swimming attack; launches hit below
      const pMax = normalMax(pw.L);
      const headGap = Math.hypot(px - w.head.x, pz - w.head.z) - R - pw.R;
      const body = this.bodyDist(px, pz, 10);
      // Facing you as you come in, it meets the blow with its head: a clash, not a ram.
      const blocks = this.counter === 'face' && Math.abs(angleTo(this.yaw, toP)) < 0.9 && body.d < pw.R + 0.25 && P.speed > pMax * 0.6;
      if (blocks || (headGap < 0.25 && P.speed > pMax * 0.6 && Math.abs(angleTo(P.yaw, bearing(px, pz, w.head.x, w.head.z))) < 0.8)) {
        // Heads meet: both bounce off; the smaller one comes off worse.
        this.hitCD = 0.8;
        const a = bearing(px, pz, w.head.x, w.head.z);
        this.kickX += Math.sin(a) * (3 + 0.4 * pw.L); this.kickZ += Math.cos(a) * (3 + 0.4 * pw.L);
        this.took(6 * clamp(pw.L / L, 0.6, 1.6), pw.head.x, pw.head.z, pw.R);
        mgr.hurtPlayer(6 * clamp(L / pw.L, 0.6, 1.6), a + Math.PI, 3 + 0.4 * L, 'Heads clash!');
        mgr.burst(w.head.x, w.head.z, R, 20);
        if (mgr.engaged !== this) this.provoke();
        if (this.state !== 'fight') { this.setState('fight'); this.pt = 1; }
      } else if (body.d < pw.R + 0.25 && P.speed > pMax * 0.75) {
        this.hitCD = 1.0;
        const power = clamp(P.speed / pMax, 0.75, 1.8);
        const dmg = 10 * clamp(pw.L / L, 0.6, 1.6) * power * (this.phase === 'recover' ? 1.5 : 1);
        this.took(dmg, pw.head.x, pw.head.z, pw.R);
        this.kickX += Math.sin(P.yaw) * (3 + 0.5 * pw.L) * power; this.kickZ += Math.cos(P.yaw) * (3 + 0.5 * pw.L) * power;
        mgr.burst(w.spine[body.i].x, w.spine[body.i].z, R * 1.5, 30);
        P.say(power > 1.3 ? `You ram ${pro(this).him} hard!` : `You ram ${pro(this).him}. (Surge with Shift for harder hits.)`, 1.5);
        if (this.world.sfx) this.world.sfx.play('ram', Math.min(1, power / 1.3));
        P.shake = Math.max(P.shake || 0, Math.min(1.3, 0.6 * power + 0.15));
        P.speed *= 0.4;
        if (mgr.engaged !== this) this.provoke();
        if (this.state !== 'fight') { this.setState('fight'); this.pt = 1.2; }
        if (this.phase === 'windup') { this.phase = 'recover'; this.pt = 0.8; }   // knocked out of its lunge
      } else if (body.d < pw.R + 0.25 && P.speed > pMax * 0.15) {
        // Bumping it too slowly to hurt it: say how to ram (now and then).
        const now = performance.now();
        if (!(now - (mgr.ramHintAt || 0) < 8000)) { mgr.ramHintAt = now; P.say(`Too slow to ram: surge (Shift) into ${pro(this).him} for a hit.`, 2.5); }
      }
    }
    // Launching up out of the sand into it, or crashing down onto it: a big hit.
    if (((mgr.engaged === this && ['challenge', 'fight', 'chase'].includes(this.state)) || this.provokable()) && P.air && this.lastBreach !== P.breachId) {
      const body = this.bodyDist(px, pz, 0);
      const gy = groundAt(px, pz);
      if (body.d < pw.R * 1.5 + 0.3 && pw.head.y > gy - pw.R * 1.2 && pw.head.y < gy + this.R * 3 + pw.R) {   // head breaking out, not still buried
        this.lastBreach = P.breachId;
        this.took(24 * clamp(pw.L / L, 0.6, 1.6), pw.head.x, pw.head.z, pw.R * 1.3);
        this.kickX += Math.sin(P.yaw) * (4 + 0.5 * pw.L); this.kickZ += Math.cos(P.yaw) * (4 + 0.5 * pw.L);
        mgr.burst(px, pz, R * 2, 40);
        if (mgr.engaged !== this) this.provoke();
        P.shake = Math.max(P.shake || 0, 1.3);
        P.say(`You burst up into ${pro(this).him} from below!`, 2);
        if (this.phase === 'windup' || this.phase === 'lunge') { this.phase = 'recover'; this.pt = 1.2; }
        if (this.state !== 'fight') { this.setState('fight'); this.pt = 1.2; }
      }
    }
    // Ridden: the riders steer it and drive it on, and it can't dive. Afterwards
    // it's worn out and only crawls for a while.
    if (this.ridden) { const rd = this.ridden; wantYaw = rd.yaw; wantSpeed = rd.phase === 'ride' ? max * 1.6 : 0; rear = 0; open = 1; this.deep = false; }
    else if (this.restT > 0) { this.restT -= dt; wantSpeed = Math.min(wantSpeed, max * 0.25); }
    // Its pit was filled in on top of it: it stays buried for a while.
    if (this.buriedT > 0) { this.buriedT -= dt; this.deep = true; }
    // Stuck in a pit: it thrashes, trying to climb out (pits.js holds it).
    if (this.trapped) {
      const p = this.trapped;
      wantYaw = bearing(p.x, p.z, w.head.x, w.head.z); wantSpeed = max * 1.5; rear = 0.4; open = 1; this.deep = false;
    }
    if (this.hp <= 0 && this.state !== 'beaten' && this.state !== 'duel') mgr.won(this);

    // Keep the two bodies from passing through each other.
    if (!hidden && !this.isDeep && this.state !== 'court') {
      const gap = Math.hypot(px - w.head.x, pz - w.head.z) - R - pw.R;
      if (gap < 0) {
        const a = bearing(px, pz, w.head.x, w.head.z);
        w.head.x += Math.sin(a) * -gap * 0.7; w.head.z += Math.cos(a) * -gap * 0.7;
      }
    }

    // Heading for you: only rock between it and you matters, not rock beyond you.
    const toYou = ['approach', 'challenge', 'fight', 'chase'].includes(this.state) ? Math.max(R * 2, d - R * 2) : Infinity;
    this.bumped = false;
    this.wantSpeedLast = wantSpeed;
    this.move(dt, wantYaw, wantSpeed, Math.min(toYou, this.state === 'approach' && this.path ? this.lookMax : Infinity));
    if (this.state === 'lurk' && this.lurkPit) {
      const p = this.lurkPit, k = Math.min(1, dt * 1.5);
      w.head.x += (p.x - w.head.x) * k; w.head.z += (p.z - w.head.z) * k;
    }
    this.rear += clamp(rear - this.rear, -2.5 * dt, 3 * dt);
    this.open += clamp(open - this.open, -3 * dt, 3 * dt);
    this.checkStuck(dt);

    this.draw(dt, px, pz);
  }

  // Surface gulp (gulp.js): it's felt someone on the sand above. It follows
  // them from deep below, curls round under them and comes straight up, mouth
  // first; swallows them; its lips fold shut; then it sinks and swims on.
  // A worm small enough for it to eat (you, too) can go the same way.
  surfUpdate(dt) {
    const S = this.surf, w = this.worm, h = w.head, R = this.R, mgr = this.mgr, P = mgr.player, max = normalMax(this.L);
    S.t += dt;
    const stop = () => { dropQuick(this.world, S.q); this.surf = null; w.foldTo = 0; this.surfCD = rnd(40, 90); return false; };
    if (this.state !== 'roam' || mgr.engaged === this || this.ridden || this.flee || this.removed) return stop();
    const T = S.tgt, ease = (o) => { this.open += clamp(o - this.open, -3 * dt, 3 * dt); };
    const g = groundAt(S.x, S.z);
    const top = () => { const k = Math.min(1, dt * 3); h.x += (S.x - h.x) * k; h.z += (S.z - h.z) * k; h.y += (g + R * SURF_TOP - h.y) * k; w.advance(); };
    switch (S.phase) {
      case 'stalk': {
        // You're the one it's after: you can get away by diving, or by growing too big for it.
        const pw = P.worm, you = T === P;
        if (you && (P.stage !== 'worm' || !pw || P.deep || P.air || P.gulped || pw.L > this.L * PREY)) return stop();
        if (!you && (T.gone || T.dead || T.riding || T.state === 'inside')) return stop();
        if (S.t > 30) return stop();
        const tx = you ? pw.head.x : T.x, tz = you ? pw.head.z : T.z, d = Math.hypot(tx - h.x, tz - h.z);
        const info = surfaceInfo(tx, tz);
        this.deep = true;
        if (d < R * (S.t > 8 ? 7 : 3) + 6 && this.isDeep && !info.rock && info.depth > R * 4 + 2) {   // (the curl up takes it the rest of the way)
          S.phase = 'rise'; S.t = 0; S.x = tx; S.z = tz; S.path = risePath(w, tx, tz, this.yaw); this.speed = 0;
        } else this.move(dt, bearing(h.x, h.z, tx, tz), Math.min(max * 1.4, d * 0.8 + 1));
        ease(0);
        return true;
      }
      case 'rise': {
        const done = followPath(h, S.path, Math.max(max * 1.4, 3) * dt);
        w.advance();
        this.isDeep = h.y < g - R;
        if (!S.q && h.y > g - R * 5 - 3) { S.q = addQuick(this.world, S.x, S.z, R * 1.5 + 1); warnNear(this.world, S.x, S.z, R * 6 + 60, w.len); }
        if (S.q) surfSand(this.world, S.x, S.z, R, dt, false);
        ease(1.3);
        if (done) {
          S.phase = 'eat'; S.t = 0; this.isDeep = false;
          surfSand(this.world, S.x, S.z, R, dt, true);
          const n = eatHumans(this.world, S.x, S.z, R * 1.5, w.len), pw = P.worm;
          const dYou = pw ? Math.hypot(pw.head.x - S.x, pw.head.z - S.z) : Infinity;
          if (n && dYou < 700) P.say(n === 1 ? 'A wild worm burst up out of the sand and swallowed someone whole!' : `A wild worm burst up out of the sand and swallowed ${n} people whole!`, 4);
          // You, caught over its mouth: inside, you have a few seconds to tear free (player.js).
          if (T === P && pw && P.stage === 'worm' && !P.deep && !P.air && !P.gulped && pw.L <= this.L * PREY && (P.gulpCD || 0) <= 0 && dYou < R * 1.5 + pw.R) {
            P.startGulp({ D: R * 2, twin: this, word: 'wild worm' });
          }
        }
        return true;
      }
      case 'eat': {
        top(); ease(1.3); surfSand(this.world, S.x, S.z, R, dt, false);
        if (S.t > 0.6) { S.phase = 'close'; S.t = 0; w.foldTo = 1; dropQuick(this.world, S.q); S.q = null; }
        return true;
      }
      case 'close': {
        top(); ease(0);
        if (S.t > rnd(2, 3.5)) { S.phase = 'open'; S.t = 0; w.foldTo = 0; }
        return true;
      }
      case 'open': {
        top(); ease(0);
        if (w.fold < 0.1) { S.phase = 'sink'; S.t = 0; S.path = sinkPath(w, S.x, S.z, this.yaw); }
        return true;
      }
      case 'sink': {
        const done = followPath(h, S.path, Math.max(max * 1.2, 3) * dt);
        w.advance();
        this.isDeep = h.y < g - R;
        ease(0);
        if (done) { this.surf = null; this.surfCD = rnd(40, 90); return false; }
        return true;
      }
    }
    return stop();
  }
  // Sand thrown up as it swims at the surface.
  // Drawn anywhere you could see it through the haze; sand spray only close by.
  draw(dt, px, pz) {
    const mgr = this.mgr, w = this.worm, R = this.R, max = normalMax(this.L);
    const dist = Math.hypot(w.head.x - px, w.head.z - pz), near = dist < Math.max(600, mgr.viewR * 0.97);
    if (dist < 600 && !this.isDeep && this.speed > 0.5) {
      const S = this.world.sand, fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), g = groundAt(w.head.x, w.head.z);
      for (let n = Math.floor(this.speed * 3 * dt + Math.random()); n > 0; n--) {
        const side = Math.random() < 0.5 ? -1 : 1;
        S.emit(w.head.x + fz * side * R, g + 0.05, w.head.z - fx * side * R, fz * side * this.speed * 0.4, rnd(0.3, 1), -fx * side * this.speed * 0.4, rnd(0.6, 1.1), R * 0.3, R * 1.4, 0.4, cDust, 1.5, -3);
      }
    }
    w.body.visible = near; w.mouth.visible = near;
    if (near) w.updateMesh(this.yaw, this.isDeep, this.open, dt, this.rear);
    if (near && dist < 2500 && !w.pose) w.berm.update(w, !this.isDeep, dt); else w.berm.mesh.visible = false;
    // Wild worms 100 m and longer churn up a dust storm at the surface, as you do.
    if (dist < 2500 && !this.isDeep && w.len >= 100) wormStorm(this.world, w, { dt, yaw: this.yaw, speed: this.speed, base: max, len: w.len, scale: 0.6, share: 0.45, over: 0.6 });
    else w.ghost.visible = false;
  }
}

export class Rivals {
  constructor(world, player) {
    this.world = world; this.player = player;
    this.list = [];
    this.engaged = null;
    this.spawnT = 0;
    this.viewR = 1700;      // how far you can see (set by the game each frame)
    this.peaceT = 0;        // after you win, rivals leave you alone for a while
    this.made = 0;
    this.lastDeaths = player.deaths;
    // Multiplayer (net.js): see 'playing together' below. (others, seededFor and
    // remoteMode belong to the first version, where the host ran every wild
    // worm; they're never set now.)
    this.others = null;          // host: () => [{ id, x, z, L }]
    this.seededFor = new Set();
    this.remoteMode = false;     // guest
    this.remote = new Map();     // worms run by another player's game: uid -> Rival (a puppet here)
    this.uidBase = Math.random().toString(36).slice(2, 10);
    this.wantT = new Map(); this.stepT = 0; this.sendT = 0; this.sentTo = new Map();
    this.knows = new Set();      // players whose game has met yours (they've sent you a list): only they can be handed a worm
  }

  // Everyone whose worm wild worms should live round: you, and (hosting) your guests.
  wormsOut() {
    const pw = this.player.stage === 'worm' && !this.player.dead && this.player.worm, out = pw ? [{ id: 'me', x: pw.head.x, z: pw.head.z, L: pw.L }] : [];
    if (this.others) for (const o of this.others()) out.push(o);
    return out;
  }
  nearestWorm(x, z) {
    let best = null, bd = Infinity;
    for (const o of this.wormsOut()) { const d = Math.hypot(o.x - x, o.z - z); if (d < bd) { bd = d; best = o; } }
    return { o: best, d: bd };
  }

  // Hosting: each friend gets their own set of giants out round them, as you have.
  giantsFor(o) {
    const G = this.world.worms, P = this.player;
    if (!G) return;
    for (const D of GIANT_SIZES) {
      const w = new Worm(G, D);
      w.guestOf = o.id; w.sleep(); G.list.push(w);
      const s = P.safeSpotNear(o.x, o.z, 2500, 6000, D / 9 + 2);
      this.spawnGiant(w, s.x, s.z, Math.random() * Math.PI * 2);
    }
  }
  // A friend left: their giants go too.
  dropGiantsOf(id) {
    const G = this.world.worms;
    if (!G) return;
    for (const w of G.list) if (w.guestOf === id) { if (w.twin) { w.twin.dispose(); w.twin = null; } w.remove(); w.gone = true; }
    G.list = G.list.filter((w) => !w.gone);
    this.list = this.list.filter((r) => !r.removed);
  }
  // Where a giant that went missing turns up again: round the player it belongs to.
  giantHome(w) {
    const all = this.wormsOut();
    return all.find((o) => o.id === (w.guestOf || 'me')) || all[Math.floor(Math.random() * all.length)];
  }

  // ---- guest side: the host's wild worms ----
  enterRemote() {
    if (this.remoteMode) return;
    this.remoteMode = true;
    // Your own wild worms go: from now on you see the host's. (Your family stays.)
    for (const r of this.list) if (!r.child && !r.myMate) r.dispose();
    this.list = this.list.filter((r) => !r.removed);
    if (this.engaged && this.engaged.removed) { this.engaged = null; this.player.inFight = false; }
    if (this.meal && this.meal.r && this.meal.r.removed) { this.meal = null; this.player.swallowing = false; }
  }
  exitRemote() {
    if (!this.remoteMode) return;
    this.remoteMode = false;
    for (const r of this.remote.values()) r.dispose();
    this.remote.clear();
    this.list = this.list.filter((r) => !r.removed);
    this.seeded = false;   // the desert fills up again round you
  }
  // ---- playing together (2026-12-26): every player's game runs the wild
  // worms nearest that player, just as when playing alone, so everyone can
  // fight, eat, court and be challenged alike. The others see those worms as
  // puppets. A worm is handed over ('give') when it's nearer another player,
  // or when another player goes for it ('want') and it isn't busy.
  // Another player's list of the worms they run near you.
  remoteSee(list, from) {
    if (this.player.stage !== 'worm' || !this.player.worm) return;
    this.knows.add(from);
    const now = performance.now() / 1000, seen = new Set();
    for (const e of list) {
      if (!e || typeof e.i !== 'string' || !Number.isFinite(e.x) || !Number.isFinite(e.y) || !Number.isFinite(e.z) || !(e.L > 0 && e.L < 2000)) continue;
      seen.add(e.i);
      if (this.list.some((q) => q.uid === e.i && !q.remote && !q.removed)) continue;   // yours by now
      let r = this.remote.get(e.i);
      if (r && r.removed) { this.remote.delete(e.i); r = null; }
      if (r && r.owner !== from && now - (r.gaveT || 0) < 2) continue;   // (old news: it has just been handed on)
      if (!r) {
        let tint = Array.isArray(e.tn) && e.tn.every(Number.isFinite) ? new THREE.Color(e.tn[0], e.tn[1], e.tn[2]) : TINT;
        if (Number.isInteger(e.tt) && e.tt >= 0 && e.tt <= 0xffffff && Number.isFinite(e.tk)) tint = { mul: tint, to: new THREE.Color(e.tt), k: Math.max(0, Math.min(1, e.tk)) };   // a mutation's colour
        r = new Rival(this, e.L, e.x, e.z, e.yw || 0, tint);
        r.remote = true; r.uid = e.i; r.worm.head.y = e.y;
        this.remote.set(e.i, r); this.list.push(r);
      }
      r.owner = from; r.missed = 0; r.fam = !!e.fm;   // (fam: that player's mate or young)
      if (Math.abs(r.L - e.L) > 1e-3) r.grow(e.L);
      r.sex = e.sx === 'F' ? 'F' : 'M'; r.giant = !!e.g;
      if (Array.isArray(e.sc)) { r.scars = e.sc.map((a) => ({ u: a[0], ang: a[1], size: a[2], type: a[3], age: a[4], seed: a[5] })); r.reskin(); }
      const n = r.net, dtn = n ? Math.max(0.05, now - n.t) : 1;
      const v = n ? { vx: (e.x - n.x) / dtn, vy: (e.y - n.y) / dtn, vz: (e.z - n.z) / dtn } : { vx: 0, vy: 0, vz: 0 };
      if (Math.hypot(v.vx, v.vz) > 300) v.vx = v.vy = v.vz = 0;
      r.net = { t: now, x: e.x, y: e.y, z: e.z, ...v, yaw: e.yw || 0, sp: e.sp || 0, dp: e.dp, o: e.o || 0, rr: e.rr || 0, st: e.st, hp: Number.isFinite(e.hp) ? e.hp : 1, tr: e.tr };
    }
    for (const [id, r] of this.remote) if (r.owner === from && !seen.has(id) && now - (r.gaveT || 0) > 2 && (r.missed = (r.missed || 0) + 1) >= 3) { r.dispose(); this.remote.delete(id); }
    this.list = this.list.filter((r) => !r.removed);
  }
  // One of your worms, as another player's game needs it to draw it. (Its
  // colour and scars only when they're new to this player: `sent`.)
  netEntry(r, sent) {
    const h = r.worm.head;
    const e = { i: r.uid, L: r.L, sx: r.sex, g: r.giant ? r.giant.D || 1 : 0, x: +h.x.toFixed(2), y: +h.y.toFixed(2), z: +h.z.toFixed(2), yw: +r.yaw.toFixed(3),
      sp: +(r.speed || 0).toFixed(2), dp: r.isDeep ? 1 : 0, o: +(r.open || 0).toFixed(2), rr: +(r.rear || 0).toFixed(2), st: r.state, hp: +(Math.max(0, r.hp) / r.maxHp).toFixed(2), tr: r.trapped ? 1 : 0 };
    if (r.child || r.myMate) e.fm = 1;
    const key = (r.scars || []).length + ':' + r.L;
    if (sent.get(r.uid) !== key) {
      sent.set(r.uid, key);
      const c = r.tint && r.tint.mul ? r.tint.mul : r.tint;   // (gene tints, genes.js: { mul, to, k })
      if (c && Number.isFinite(c.r)) e.tn = [+c.r.toFixed(3), +c.g.toFixed(3), +c.b.toFixed(3)];
      if (r.tint && r.tint.to) { e.tt = r.tint.to.getHex(); e.tk = +(r.tint.k || 0).toFixed(3); }
      e.sc = (r.scars || []).map((c) => [+c.u.toFixed(3), +c.ang.toFixed(3), +c.size.toFixed(3), c.type, Math.round(Math.min(600, c.age || 0)), +(c.seed || 0).toFixed(3)]);
    }
    return e;
  }
  // Your worms near a player, for them to draw.
  wildNear(x, z, range, sent) {
    const out = [];
    for (const r of this.list) {
      if (r.removed || r.remote) continue;
      const h = r.worm.head;
      if (Math.hypot(h.x - x, h.z - z) > (r.giant ? Math.max(range, 7000) : range)) continue;   // giants: as far as you can feel them
      out.push(this.netEntry(r, sent));
    }
    return out;
  }
  // Free to be handed over: one of your wild worms that's busy with nothing.
  // (asked: another player goes for it; then one digging or lurking will do too, as when you go for it yourself.)
  givable(r, asked) {
    const M = this.world.mating, Ln = this.world.lands;
    return !r.removed && !r.remote && !r.child && !r.myMate && (asked ? ['roam', 'dig', 'lurk', 'victor'] : ['roam']).includes(r.state) && r !== this.engaged && !(this.meal && this.meal.r === r) &&
      !r.ridden && !r.trapped && !r.surf && !r.worm.pose && !r.invader && !r.raidC && !r.duelFoe && !r.contestWon && !(r.giant && r.giant.hunt) &&
      !(M && ((M.pair && M.pair.r === r) || M.target === r || M.suitorR === r || M.second === r)) && !(Ln && Ln.inv && Ln.inv.r === r);
  }
  // Hand one of your worms to player `id`: from now on their game runs it. won: they've won her in a fight (mating.js).
  give(net, r, id, won) {
    const e = this.netEntry(r, new Map()), now = performance.now() / 1000;
    net.sendTo(id, { k: 'give', e, cd: Math.round(r.courtCD || 0), co: Math.round(Math.max(0, Math.min(600, r.cooldown || 0))), fl: r.flee ? 1 : 0, mu: (r.genes && r.genes.mut) || null, won: won ? 1 : 0 });
    if (r.giant) {
      const G = this.world.worms, w = r.giant;
      w.twin = null; w.remove(); w.gone = true;
      if (G) G.list = G.list.filter((q) => q !== w);
      r.giant = true;
    }
    r.remote = true; r.owner = id; r.gaveT = now; r.missed = 0; r.fam = false; r.flee = false; r.goal = null; r.escape = null; r.lurkPit = null;
    const h = r.worm.head;
    r.net = { t: now, x: h.x, y: h.y, z: h.z, vx: 0, vy: 0, vz: 0, yaw: r.yaw, sp: r.speed || 0, dp: r.isDeep ? 1 : 0, o: 0, rr: 0, st: 'roam', hp: r.hp / r.maxHp, tr: 0 };
    this.remote.set(r.uid, r);
  }
  // Another player hands you a worm: it's as wild here as any of your own.
  receive(from, m) {
    const e = m.e, P = this.player;
    if (!e || P.stage !== 'worm' || !P.worm || P.dead) return;
    const old = this.remote.get(e.i); if (old) old.gaveT = 0;
    this.remoteSee([e], from);
    const r = this.remote.get(e.i);
    if (!r || r.removed) return;
    this.remote.delete(e.i);
    r.remote = false; r.owner = null; r.fam = false; r.net = null; r.trapped = null; r.giant = null;
    r.setState('roam'); r.goal = null; r.forageT = 0; r.stuckX = undefined; r.home = { x: r.head.x, z: r.head.z };
    r.hp = clamp(Number.isFinite(e.hp) ? e.hp : 1, 0.05, 1) * r.maxHp;
    r.courtCD = clamp(+m.cd || 0, 0, 600); r.cooldown = clamp(+m.co || 0, 0, 600); r.flee = !!m.fl; r.keepT = performance.now() / 1000 + 1.5;
    if (['black', 'rust', 'albino', 'camo'].includes(m.mu)) r.genes = { tone: [1, 1, 1], mut: m.mu, traits: [] };
    const G = this.world.worms;
    if (e.g && G) {
      const w = new Worm(G, GIANT_SIZES.includes(e.g) ? e.g : GIANT_SIZES[GIANT_SIZES.length - 1]);
      w.sex = r.sex; w.sleep(); w.twin = r; w.head.set(r.head.x, r.head.y, r.head.z); r.giant = w; G.list.push(w);
    }
    if (m.won && this.world.mating && this.world.mating.wonHer) this.world.mating.wonHer(r);
  }
  // Another player goes for one of your worms: theirs, if it's free.
  wanted(net, from, uid) {
    const r = this.list.find((q) => q.uid === uid && !q.remote);
    if (r && this.givable(r, true) && !(r.keepT > performance.now() / 1000) && net.wormPlayers().some((o) => o.id === from)) this.give(net, r, from);
  }
  // Called by net.js all the time you're online (paused too).
  netStep(dt, net) {
    const P = this.player, now = performance.now() / 1000, pw = P.stage === 'worm' && P.worm, h = pw && pw.head;
    const out = net.wormPlayers().filter((o) => o.s.h && Number.isFinite(o.s.h[0]) && Number.isFinite(o.s.h[2])).map((o) => ({ id: o.id, x: o.s.h[0], z: o.s.h[2], away: !!o.s.pz }));
    if ((this.stepT -= dt) <= 0) {
      this.stepT = 0.25;
      for (const id of this.knows) if (!net.avatars.has(id)) { this.knows.delete(id); this.topUpGiants(); }
      // Puppets whose player has left or gone quiet.
      for (const [id, r] of this.remote) if (r.removed || !net.avatars.has(r.owner) || now - r.net.t > 5) { if (!r.removed) r.dispose(); this.remote.delete(id); }
      this.list = this.list.filter((r) => !r.removed);
      const here = h && !P.dead && !P.paused;   // (away: your worms near the others go to them, so they don't stand still)
      let n = 0;
      if (h) for (const r of this.list) {
        if (n >= 8 || r.remote || r.keepT > now) continue;
        const range = r.giant ? 7000 : 3200, dMe = here ? Math.hypot(r.head.x - h.x, r.head.z - h.z) : Infinity;
        let best = null, bd = range;
        for (const o of out) if (!o.away && this.knows.has(o.id)) { const d = Math.hypot(r.head.x - o.x, r.head.z - o.z); if (d < bd) { bd = d; best = o; } }
        if (best && bd < dMe * 0.8 - 20 && this.givable(r)) { this.give(net, r, best.id); n++; }
      }
      // Going for a worm another game runs (your jaws or your body right by it, or dancing where it can see you): ask for it.
      const M = this.world.mating;
      if (here) for (const r of this.remote.values()) {
        if (r.fam || !['roam', 'dig', 'lurk', 'victor'].includes(r.state) || this.wantT.get(r.uid) > now) continue;
        const d = Math.hypot(r.head.x - h.x, r.head.z - h.z);
        const court = P.dancing && M && M.wouldWatch && M.wouldWatch(r, d);
        if (!court && (d > r.worm.len + 60 + pw.R * 6 + (P.speed || 0) || r.bodyDist(h.x, h.z).d > 15 + pw.R * 4 + (P.speed || 0) * 0.6)) continue;
        this.wantT.set(r.uid, now + 0.6);
        net.sendTo(r.owner, { k: 'want', u: r.uid });
      }
      if (this.wantT.size > 200) this.wantT.clear();
    }
    if ((this.sendT -= dt) <= 0) {
      this.sendT = 0.2;
      for (const id of this.sentTo.keys()) if (!net.avatars.has(id)) this.sentTo.delete(id);
      for (const o of out) {
        const S = this.sentTo.get(o.id) || { sent: new Map(), n: 4 }; this.sentTo.set(o.id, S);
        const list = h && !P.dead ? this.wildNear(o.x, o.z, 3200, S.sent) : [];
        // (Forget what they no longer see, so its colour and scars go again when it's back.)
        const ids = new Set(list.map((e) => e.i));
        for (const k of S.sent.keys()) if (!ids.has(k)) S.sent.delete(k);
        S.n = list.length ? 4 : S.n - 1;   // (an empty list a few times, then nothing)
        if (S.n >= 0) net.sendTo(o.id, { k: 'wild', list });
      }
    }
  }
  // You've left the room: only your own worms stay, and one giant of each size.
  netLeft() {
    for (const r of this.remote.values()) if (!r.removed) r.dispose();
    this.remote.clear(); this.sentTo.clear(); this.wantT.clear(); this.knows.clear();
    this.list = this.list.filter((r) => !r.removed);
    const G = this.world.worms;
    if (!G) return;
    const got = new Set();
    for (const w of G.list) {
      if (!got.has(w.D)) { got.add(w.D); continue; }
      const r = w.twin;
      if (r && !r.removed && (r === this.engaged || r.state !== 'roam')) continue;
      if (r && !r.removed) r.dispose();
      w.twin = null; w.remove(); w.gone = true;
    }
    G.list = G.list.filter((w) => !w.gone); this.list = this.list.filter((r) => !r.removed);
    this.topUpGiants();
  }
  // Someone left, maybe running giants that were yours: any size you're missing comes back in a while.
  topUpGiants() {
    const G = this.world.worms;
    if (G) for (const D of GIANT_SIZES) if (!G.list.some((w) => w.D === D)) { const w = new Worm(G, D); w.sleep(); w.twin = null; G.list.push(w); }
  }

  sizeWord(r) {
    const k = r.L / this.player.worm.L;
    return k <= PREY ? 'small enough to eat' : k < 0.85 ? 'smaller than you' : k < 1.15 ? 'about your size' : k < 1.3 ? 'a bit bigger than you' : 'bigger than you';
  }

  canSense(r, d) {
    const P = this.player;
    if (r.child) return false;   // your own young never pick fights with you
    if (!dares(P, r)) return false;   // a worm with 11+ scars scares off the less scarred
    if (this.engaged || this.peaceT > 0 || r.cooldown > 0 || r.ridden || r.restT > 0 || P.ridden || P.deep || (P.wormTime || 0) < 40) return false;
    const vis = this.world.weather ? this.world.weather.vis(P.x, P.z) : 1;   // a sandstorm hides you
    if (d > SENSE_R * vis) return false;
    return d < 60 * vis || ((P.richTime || 0) > 15 && P.feeding && (P.foodHere || 0) > 0.35);
  }

  engage(r) { this.engaged = r; this.fightLog = { taken: 0, hits: [], rivalR: r.R }; }
  release(r) { if (this.engaged === r) this.engaged = null; this.player.inFight = false; this.player.richTime = 0; }

  playerBodyDist(x, z, i0 = 0) {
    const pw = this.player.worm, sp = pw.spine;
    let best = Infinity;
    const deep = this.player.deep;   // diving: only the part still above the sand can be hit
    for (let i = i0; i < sp.length; i += 2) {
      if (deep && sp[i].y + pw.rad[i] <= groundAt(sp[i].x, sp[i].z) + 0.05) continue;
      best = Math.min(best, Math.hypot(sp[i].x - x, sp[i].z - z) - pw.rad[i]);
    }
    return { d: best };
  }

  // A rival slides into a pit dug by a worm at least its size: the loose sand
  // holds it (its own swimming barely moves it) and drags it to the middle.
  pitHold(r, pits, bx, bz, dt) {
    const h = r.worm.head;
    if (r.pitStrike) { if (r.trapped) { r.trapped = null; r.worm.thrash = null; } return; }   // striking down at you: it doesn't slide in
    const pit = r.state === 'eaten' || r.isDeep ? null : pits.trapFor(r, r.L, h.x, h.z);
    if (!pit) { if (r.trapped) { r.trapped = null; r.worm.thrash = null; } return; }
    if (!r.trapped) {
      r.trapped = pit;
      if (pit.owner === this.player) this.player.say(`A ${bodyLength(r.L)} m rival slid into your pit! ${pro(r).He}'s stuck: eat ${pro(r).him} before ${pro(r).he} climbs out.`, 5);
    }
    h.x = bx + (h.x - bx) * 0.2; h.z = bz + (h.z - bz) * 0.2;
    const dx = pit.x - h.x, dz = pit.z - h.z, d = Math.hypot(dx, dz);
    if (d > r.R * 0.3) { const v = Math.min(d, (0.4 + 0.6 * pit.danger) * normalMax(r.L) * 0.6 * dt); h.x += (dx / d) * v; h.z += (dz / d) * v; }
    r.speed *= 0.5;
    r.worm.thrash = { from: 0, t: r.t, amp: 1.3 };
    // Dragged sideways down the funnel's slope, its height used to lag behind
    // (it can only sink so fast), so the head and the path its body follows
    // hung in the air over the slope. It lies on the sand instead.
    const W = r.worm, top = r.R * 0.3, g = groundAt(h.x, h.z);
    if (h.y > g - top) h.y = g - top;
    for (let i = 0; i < W.hist.length; i++) {
      const p = W.hist[i], gp = groundAt(p.x, p.z);
      if (p.y > gp - top) { p.y = gp - top; W.histO[i] = -top; }
    }
  }

  hurtPlayer(n, yaw, kick, text) {
    const P = this.player;
    if (this.current && this.current.trapped) return;   // stuck in a pit: it can't strike
    n *= P.maxHp / 100 * (P.scarArmor ? P.scarArmor() : 1);   // rival fights stay as hard as before: hits scale with your health
    P.hp -= n;
    const from = this.current || this.engaged;
    this.logHit(from, n);
    P.shake = Math.max(P.shake || 0, Math.min(1.5, 0.9 + (n / P.maxHp) * 3));
    if (from) P.hitFrom = { x: from.head.x, z: from.head.z, t: 1.3 };   // the red arrow (fightui.js)
    P.kickX = (P.kickX || 0) + Math.sin(yaw) * kick; P.kickZ = (P.kickZ || 0) + Math.cos(yaw) * kick;
    P.say(`${text} (−${Math.round(n)} health)`, 2);
    if (this.world.sfx) this.world.sfx.play('hit');
    this.burst(P.worm.head.x, P.worm.head.z, P.worm.R * 1.5, 30);
    if (P.hp <= 0) this.lost();
  }

  // Where a blow landed on you (for scars): the nearest part of your body to
  // the rival's head, and which side.
  logHit(r, n) {
    const L = this.fightLog, P = this.player, pw = P.worm;
    if (!L || !r || !pw) return;
    L.taken += n;
    const sp = pw.spine; let bi = 0, bd = Infinity;
    for (let i = 0; i < sp.length; i++) { const d = Math.hypot(sp[i].x - r.head.x, sp[i].z - r.head.z); if (d < bd) { bd = d; bi = i; } }
    const a = sp[Math.max(0, bi - 1)], b = sp[Math.min(sp.length - 1, bi + 1)];
    const tx = a.x - b.x, tz = a.z - b.z, side = Math.sign(tx * (r.head.z - sp[bi].z) - tz * (r.head.x - sp[bi].x)) || 1;
    L.hits.push({ u: bi / (sp.length - 1), ang: side * rnd(0.2, 1.3), n });
  }

  burst(x, z, r, n) {
    const S = this.world.sand, g = groundAt(x, z);
    for (let k = 0; k < n; k++) {
      const a = Math.random() * 6.28, s = rnd(1, 4);
      S.emit(x + Math.cos(a) * r * 0.5, g + 0.1, z + Math.sin(a) * r * 0.5, Math.cos(a) * s, rnd(1.5, 4), Math.sin(a) * s, rnd(0.8, 1.6), r * 0.3, r * 1.2, 0.6, Math.random() < 0.5 ? cDust : cDustDark, 1.2, -6);
    }
  }

  won(r) {
    const P = this.player;
    P.xp += xpForLevels(P.worm.L, RIVAL_LEVELS); tally(P, 'wins');
    r.hp = 0; r.setState('beaten');
    this.release(r);
    this.peaceT = 180;
    const sc = P.addScars(this.fightLog); this.fightLog = null;
    const forHer = this.world.mating && this.world.mating.contest && this.world.mating.contest.m === r;
    const land = !forHer && this.world.lands ? this.world.lands.onWin(r) : '';   // (lands.js)
    P.rewardNote = `You ${forHer ? 'beat the rival male' : 'drove the rival off'}! +${RIVAL_LEVELS} levels.${forHer ? ' She saw it all: dance for her now (K), 95% chance she says yes.' : land}${sc ? ` Once you've healed, the fight will leave you ${sc === 1 ? 'a scar' : sc + ' scars'}.` : ''}`;
    P.say(P.rewardNote, land ? 8 : 6);
  }

  lost() {
    const P = this.player, r = this.engaged;
    const need = xpNeeded(P.worm.L);
    const loss = Math.min(P.xp, Math.round(need * 0.25));
    P.xp -= loss;
    P.hp = P.maxHp * 0.3;
    if (r) {
      const a = bearing(r.head.x, r.head.z, P.worm.head.x, P.worm.head.z);
      P.kickX = Math.sin(a) * (6 + P.worm.L); P.kickZ = Math.cos(a) * (6 + P.worm.L);
      r.hp = Math.max(r.hp, r.maxHp * 0.4); r.wonFight = true; r.setState('victor');   // it keeps its wounds (they mend slowly, like any rival's)
      this.release(r);
    }
    const MC = this.world.mating && this.world.mating.contest;
    if (MC && MC.m === r) MC.lost = true;
    const sc = 0; this.fightLog = null;   // a lost fight leaves no scars (they're for winning)
    if (MC && MC.m === r) { P.say(`The rival male beat you (−${Math.round(loss)} growth), and she leaves with him. Swim away and recover.${sc ? ` Once you've healed, the fight will leave you ${sc === 1 ? 'a scar' : sc + ' scars'}.` : ''}`, 6); return; }
    P.say(`The rival beat you and drove you off ${r ? pro(r).his : "its"} patch (−${Math.round(loss)} growth).${this.world.lands ? this.world.lands.onLose(r) : ''} Swim away and recover.${sc ? ` Once you've healed, the fight will leave you ${sc === 1 ? 'a scar' : sc + ' scars'}.` : ''}`, 6);
  }

  // A new wild worm, out where you can't see it, in whichever size range is
  // short: smaller than you, about your size (most), or a bit bigger.
  spawn(dMin, dMax, forceL = null, round = null) {
    dMin = Math.max(dMin, OUT_OF_SENSE); dMax = Math.max(dMax, dMin + 400);
    const P = this.player, pw = round ? { L: round.L, head: { x: round.x, z: round.z } } : P.worm;
    const live = this.list.filter((r) => !r.removed && !r.fam && !r.child && !r.giant && r.state !== 'beaten' && (!round || Math.hypot(r.head.x - pw.head.x, r.head.z - pw.head.z) < 3000));
    const count = (a, b) => live.filter((r) => r.L >= pw.L * a && r.L < pw.L * b).length;
    const kinds = [[0.25, 0.5, 2], [0.5, 0.8, 1], [0.9, 1.3, 3], [1.3, 1.6, 2]];   // [smallest, largest (share of your size), how many]
    let pick = kinds[1], gap = -Infinity;
    for (const k of kinds) { const g = k[2] - count(k[0], k[1]) + Math.random() * 0.1; if (g > gap) { gap = g; pick = k; } }
    const want = pw.L * rnd(pick[0], pick[1]);   // small worms get small rivals too (1 m at the least)
    const L = forceL || Math.max(0.6, want < 3 ? Math.round(want * 10) / 10 : Math.round(want));
    for (let t = 0; t < 40; t++) {
      const a = Math.random() * Math.PI * 2, d = rnd(dMin, dMax);
      const x = pw.head.x + Math.sin(a) * d, z = pw.head.z + Math.cos(a) * d;
      const info = surfaceInfo(x, z);
      if (info.rock || pocketAt(x, z) || (t < 30 && food(x, z, info) < 0.2)) continue;
      // Same odds of a mutation as your young (genes.js); it shows in its colour.
      const mut = rollGenes(null).mut, genes = mut ? { tone: [1, 1, 1], mut, traits: [] } : null;
      const r = new Rival(this, L, x, z, Math.random() * 6.28, genes ? geneTint(genes, RIVAL_TINTS[this.made++ % 2]) : null);
      r.genes = genes;
      r.cooldown = rnd(5, 30);
      this.list.push(r);
      return r;
    }
    return null;
  }

  // A challenger for one of your lands (lands.js), about your size.
  spawnInvader(x, z) {
    const L = Math.max(0.6, this.player.worm.L * rnd(0.95, 1.15));
    const s = this.player.safeSpotNear(x, z, 0, 300, L / 9 + 2);
    const r = new Rival(this, L, s.x, s.z, Math.random() * 6.28, RIVAL_TINTS[this.made++ % 2]);
    r.invader = true;
    this.list.push(r);
    return r;
  }

  // An egg thief: a hungry worm comes for a clutch nobody is watching (brood.js).
  sendRaider(c) {
    const P = this.player, pw = P.worm;
    if (!pw || c.raider) return null;
    // It comes from a few hundred metres off, from the side away from you.
    const L = Math.max(0.6, Math.round(pw.L * rnd(0.4, 0.8))), away = Math.atan2(c.x - pw.head.x, c.z - pw.head.z);
    let r = null;
    for (let t = 0; t < 30 && !r; t++) {
      const a = away + rnd(-1.4, 1.4), dd = rnd(250, 450), x = c.x + Math.sin(a) * dd, z = c.z + Math.cos(a) * dd;
      if (surfaceInfo(x, z).rock || pocketAt(x, z)) continue;
      r = new Rival(this, L, x, z, a + Math.PI); r.cooldown = 30; this.list.push(r);
    }
    if (!r) return null;
    r.raidC = c; c.raider = r; r.biteT = 1; r.circleDir = Math.random() < 0.5 ? 1 : -1; r.setState('raid');
    const whose = c.guard === 'player' ? 'your' : "your mate's", dx = c.x - pw.head.x, dz = c.z - pw.head.z, d = Math.hypot(dx, dz);
    P.say(`A hungry ${bodyLength(r.L)} m worm has found ${whose} eggs (${d > 1000 ? (d / 1000).toFixed(1) + ' km' : Math.round(d) + ' m'} ${compass(dx, dz)}) and is going for them! Get there (or get your mate there) to drive ${pro(r).him} off.`, 8);
    if (this.world.sfx) this.world.sfx.play('roar', 0.4);
    return r;
  }
  eggBite(r, c) {
    const P = this.player;
    c.lost = Math.min(1, (c.lost || 0) + 0.04);   // the whole clutch in about 100 s
    this.world.brood.showEggs?.(c);
    this.burst(c.x, c.z, r.R * 1.5, 10);
    const whose = c.guard === 'player' ? 'your' : "your mate's";
    if (c.lost >= 1) { P.say(`The egg thief ate all of ${whose} eggs.`, 6); return; }
    if (!(c.biteSaid > 0) || c.t - c.biteSaid > 20) {
      c.biteSaid = c.t || 1;
      const dx = c.x - P.worm.head.x, dz = c.z - P.worm.head.z, d = Math.hypot(dx, dz);
      P.say(`A worm is eating ${whose} eggs, ${d > 1000 ? (d / 1000).toFixed(1) + ' km' : Math.round(d) + ' m'} ${compass(dx, dz)}! ${Math.round(c.lost * 100)}% gone.`, 5);
    }
  }
  // A guard came (you, or the mother): the thief flees, or, bigger than you, turns on you.
  raidOver(r, c, byYou) {
    const P = this.player, pw = P.worm;
    if (c.raider === r) c.raider = null;
    r.raidC = null;
    const ate = c.lost > 0 ? ` (${pro(r).he} got ${Math.round(c.lost * 100)}% of them)` : '';
    if (byYou && r.L > pw.L * 1.1 && !P.passive) { r.setState('roam'); r.notice(); P.say(`The egg thief is bigger than you and turns to fight for the eggs${ate}!`, 5); return; }
    r.setState('beaten');
    P.say(byYou ? `You drive the egg thief off your eggs${ate}!` : `Your mate drives the egg thief off ${c.guard === 'player' ? 'your' : 'her'} eggs${ate}!`, 5);
  }

  // One of your young, grown into a worm, comes into view (brood.js keeps it the rest of the time).
  // Your funnels feed your family: your mate and your grown young nearby come
  // over to eat the plankton you stir up (a guarding mother only if it's
  // close to her eggs). The little ones drift in too (brood.js).
  familyToPits(dt) {
    this.famT = (this.famT || 0) - dt;
    if (this.famT > 0) return;
    this.famT = 1;
    const P = this.player, pits = this.world.pits;
    if (!pits || P.stage !== 'worm') return;
    // (Your mate's funnels too: your young feed in their father's or mother's.)
    const mine = pits.list.filter((p) => (p.owner === P || (p.owner && p.owner.myMate && !p.owner.removed)) && !p.collapsing && p.food > 0.25);
    if (!mine.length) return;
    for (const r of this.list) {
      if (r.removed || r.giant || r === this.engaged || r.trapped || r.flee) continue;
      const mate = r.myMate;
      if (!(mate ? ['escort', 'guard', 'home'].includes(r.state) : r.child && !r.child.grown && r.state === 'roam' && !r.wantOwnPit)) continue;   // grown young (40 m) have left home
      let best = null, bd = mate ? 900 : 1000;
      for (const p of mine) {
        // Your brothers and sisters feed in your parent's funnels, not in yours; your own young and mate the other way round.
        if (r.child ? !!r.child.sib !== !!p.byParent : !!p.byParent) continue;
        if (p.owner !== P && (r.child && r.child.sib || p.owner === r)) continue;   // your mate's: not for your brothers and sisters; and it doesn't count its own
        const d = Math.hypot(p.x - r.head.x, p.z - r.head.z);
        if (r.state === 'guard' && r.clutch && Math.hypot(p.x - r.clutch.x, p.z - r.clutch.z) > 400) continue;
        if (r.state === 'home' && r.homeAt && Math.hypot(p.x - r.homeAt.x, p.z - r.homeAt.z) > 400) continue;   // she won't leave the nest for it
        if (d < bd) { bd = d; best = p; }
      }
      if (!best) continue;
      r.feastPit = best; r.backTo = r.state; r.setState('feast');
      if (!best.famSaid) {
        best.famSaid = true;
        const whose = best.owner !== P ? "your mate's" : 'your';
        P.say(mate ? 'Your mate comes over to feed in your funnel.' : r.child && r.child.sib ? `Your brothers and sisters come over to feed in ${best.byParent ? `your ${best.byParent}'s` : 'your'} funnel.` : `Your young come over to feed in ${whose} funnel.`, 4);
      }
    }
  }

  // ---- wild worms fighting each other: two of about the same size, near
  // each other, may fight over the feeding ground. Circle, rear, lunge, as
  // with you; the loser flees, and the winner of a hard fight comes away with a scar.
  updateBrawls(dt) {
    const P = this.player, pw = P.worm, list = this.brawls || (this.brawls = []);
    for (const B of list.slice()) {
      B.t += dt;
      const { a, b } = B, aIn = !a.removed && a.state === 'brawl', bIn = !b.removed && b.state === 'brawl';
      let lose = null;
      if (!aIn || !bIn) lose = !aIn ? a : b;
      else if (a.hp < 35 || b.hp < 35 || B.t > 50) lose = a.hp < b.hp ? a : b;
      if (!lose) continue;
      list.splice(list.indexOf(B), 1);
      const win = lose === a ? b : a;
      if (!lose.removed && lose.state === 'brawl') { lose.duelFoe = null; lose.setState('roam'); lose.flee = true; lose.fleeFast = true; lose.fleeFar = 500; lose.cooldown = 150; lose.hp = Math.max(lose.hp, 15); }
      if (!win.removed && win.state === 'brawl') { win.duelFoe = null; win.wonFight = true; win.setState('roam'); win.cooldown = 60; }
      if (!win.removed && !lose.removed && pw && Math.hypot(win.head.x - pw.head.x, win.head.z - pw.head.z) < 1500) {
        const ns = win.newScars || 0;
        P.say(`The ${bodyLength(win.L)} m ${win.sex === 'M' ? 'male' : 'female'} won the fight; the other flees.${ns ? ` The winner earned ${ns === 1 ? 'a new scar' : ns + ' new scars'}.` : ''}`, 4);
      }
    }
    for (const r of this.list) if (!r.removed && !FIGHTING.includes(r.state) && r !== this.engaged && r.hp < r.maxHp) r.hp = Math.min(r.maxHp, r.hp + dt * 0.5);   // wounds mend slowly
    this.brawlT = (this.brawlT || 0) - dt;
    if (this.brawlT > 0 || !pw || P.stage !== 'worm' || list.length >= 2) return;
    this.brawlT = 2;
    const M = this.world.mating;
    const free = this.list.filter((r) => !r.removed && !r.remote && r.state === 'roam' && !r.child && !r.giant && !r.myMate && r !== this.engaged &&
      !r.flee && !r.trapped && r.cooldown <= 0 && r.hp > 70 && !r.isDeep && !(M && M.pair && M.pair.r === r) &&
      Math.hypot(r.head.x - pw.head.x, r.head.z - pw.head.z) < (this.viewR || 1700) * 1.1);
    for (let i = 0; i < free.length; i++) for (let j = i + 1; j < free.length; j++) {
      const a = free[i], b = free[j];
      if (Math.max(a.L, b.L) / Math.min(a.L, b.L) > BRAWL_RATIO) continue;
      const d = Math.hypot(a.head.x - b.head.x, a.head.z - b.head.z);
      if (d > (a.R + b.R) * 10 + 250) continue;
      const mm = a.sex === 'M' && b.sex === 'M';
      if (Math.random() > (mm ? 0.3 : 0.05)) continue;   // two males most often (they win their scars this way: user, 2026-12-18)
      this.startBrawl(a, b);
      if (mm) this.brawlT = rnd(20, 45);
      return;
    }
  }
  startBrawl(a, b) {
    const P = this.player, pw = P.worm;
    for (const [x, o] of [[a, b], [b, a]]) { x.duelFoe = o; x.setState('brawl'); x.hp = Math.max(x.hp, 80); x.goal = null; }
    this.brawls.push({ a, b, t: 0 });
    this.brawlT = rnd(40, 90);   // not one fight after another
    const d = Math.hypot(a.head.x - pw.head.x, a.head.z - pw.head.z);
    if (d < 1500) {
      if (this.world.sfx) this.world.sfx.play('roar', Math.max(0.15, Math.min(0.7, 1 - d / 1500)));
      P.say(`Two wild worms (${bodyLength(a.L)} m and ${bodyLength(b.L)} m) are fighting over feeding ground, ${d > 1000 ? (d / 1000).toFixed(1) + ' km' : Math.round(d) + ' m'} ${compass(a.head.x - pw.head.x, a.head.z - pw.head.z)}.`, 5);
    }
  }
  brawlHit(by, o) {
    const S = this.world.sfx, pw = this.player.worm;
    if (S && pw) S.play('ram', Math.max(0, Math.min(0.7, 1 - Math.hypot(o.head.x - pw.head.x, o.head.z - pw.head.z) / 1500)));
  }

  spawnChild(rec) {
    const tint = rec.genes ? { ...geneTint(rec.genes, CHILD_TINT), child: true } : CHILD_TINT;   // its own shade and mutation (genes.js)
    const r = new Rival(this, levelSize(rec.level), rec.x, rec.z, rec.yaw, tint);
    r.child = rec; r.sex = rec.sex; r.cooldown = 1e9;
    this.list.push(r);
    return r;
  }

  // ---- the giant wild worms (worms.js), living as worms like you while you're one
  spawnGiant(w, x, z, yaw) {
    const L = w.L / BODY, R = L / 18;
    // (Right where it is if it can be: a giant handed over from worms.js mustn't jump.)
    const here = surfaceInfo(x, z), ok = !here.rock && here.depth > R * 2 + 2 && !pocketAt(x, z);
    const s = ok ? { x, z } : this.player.safeSpotNear(x, z, 0, R * 10 + 200, R * 2 + 2);
    const r = new Rival(this, L, s.x, s.z, yaw);
    r.giant = w; r.sex = w.sex; r.cooldown = rnd(5, 30);
    w.twin = r; w.head.set(r.head.x, r.head.y, r.head.z);
    this.list.push(r);
    return r;
  }
  syncGiants(dt) {
    const G = this.world.worms, P = this.player;
    if (!G || !this.wormsOut().length) return;
    for (const w of G.list) {
      const r = w.twin && !w.twin.removed ? w.twin : null;
      if (!w.dormant) {
        // Awake (you've just become a worm, or it went for a harvester): once
        // it's deep and idle, it carries on as a worm like you.
        const wd = this.nearestWorm(w.head.x, w.head.z).d;   // (you, or hosting, the nearest of you)
        if (!w.hunt && !w.goal && w.state !== 'breach' && (w.state === 'deep' || wd > this.viewR)) { w.sleep(); this.spawnGiant(w, w.head.x, w.head.z, w.yaw); }
        continue;
      }
      w.cooldown -= dt; w.retreat -= dt;
      if (!r) {
        // Eaten or driven off: a while later it turns up again, far out.
        w.twin = null; w.hunt = null;
        w.backT = (w.backT === undefined ? rnd(90, 180) : w.backT) - dt;
        if (w.backT <= 0) {
          w.backT = undefined;
          const o = this.giantHome(w);
          if (!o) continue;
          const s = P.safeSpotNear(o.x, o.z, 2500, 6000, w.L / BODY / 9 + 2);
          this.spawnGiant(w, s.x, s.z, Math.random() * Math.PI * 2);
        }
        continue;
      }
      w.head.set(r.head.x, r.head.y, r.head.z); w.yaw = r.yaw;
      const d = this.nearestWorm(r.head.x, r.head.z).d;
      const M = this.world.mating;
      const busy = r === this.engaged || r.myMate || COURTING.includes(r.state) || ['eaten', 'beaten'].includes(r.state) ||
        r.ridden || r.trapped || (M && M.pair && M.pair.r === r);
      if (w.hunt) {
        // A working harvester drew it in: the giant goes for it, out of your sight.
        if (!busy && (r.isDeep || d > this.viewR)) { const x = r.head.x, z = r.head.z, yaw = r.yaw; r.dispose(); w.twin = null; w.wake(x, z, yaw); }
        else w.hunt = null;
        continue;
      }
      if (d > 9000 && !busy) {
        // Wandered far off: it comes back round, out of sight (round any of the players).
        r.dispose(); w.twin = null;
        const o = this.giantHome(w);
        const s = P.safeSpotNear(o.x, o.z, 2500, 6500, r.R * 2 + 2);
        this.spawnGiant(w, s.x, s.z, Math.random() * Math.PI * 2);
      }
    }
  }
  wakeGiants() {
    const G = this.world.worms;
    if (!G) return;
    for (const w of G.list) if (w.dormant) { w.twin = null; w.backT = undefined; w.wake(w.head.x, w.head.z, w.yaw || 0); }
  }

  // Your mates, for the save (pairs are for life): who they are, not where.
  matesJSON() {
    const P = this.player;
    return (P.mates || []).filter((m) => !m.removed && m.myMate && !m.remote).map((m) => {
      const c = m.tint && m.tint.mul ? m.tint.mul : m.tint;
      return {
        L: +m.L.toFixed(3), sex: m.sex, mu: (m.genes && m.genes.mut) || null, cw: m.clutchesWith || 0, cd: Math.round(Math.max(0, m.courtCD || 0)),
        tn: c && Number.isFinite(c.r) ? [+c.r.toFixed(3), +c.g.toFixed(3), +c.b.toFixed(3)] : null,
        tt: m.tint && m.tint.to ? m.tint.to.getHex() : null, tk: m.tint && m.tint.to ? +(m.tint.k || 0).toFixed(3) : 0,
        sc: (m.scars || []).map((q) => [+q.u.toFixed(3), +q.ang.toFixed(3), +q.size.toFixed(3), q.type, Math.round(Math.min(600, q.age || 0)), +(q.seed || 0).toFixed(3)]),
        // Her nest: where she lives, or the eggs she's guarding (or off to lay).
        home: ((h) => h ? { x: Math.round(h.x), z: Math.round(h.z) } : null)(m.homeAt || (m.clutch && !m.clutch.done ? m.clutch : null) || m.nest || m.lastNest),
        dx: Math.round(m.head.x - P.x), dz: Math.round(m.head.z - P.z),
      };
    });
  }
  // Back from a save: each mate where it was (a female by her nest), or near you.
  restoreMates(list) {
    const P = this.player;
    P.mates = (P.mates || []).filter((m) => !m.removed);
    for (const e of list.slice(0, 6)) {
      if (!e || !(e.L > 0) || !Number.isFinite(e.L)) continue;
      let tint = Array.isArray(e.tn) && e.tn.every(Number.isFinite) ? new THREE.Color(e.tn[0], e.tn[1], e.tn[2]) : null;
      if (tint && Number.isInteger(e.tt) && Number.isFinite(e.tk)) tint = { mul: tint, to: new THREE.Color(e.tt), k: clamp(e.tk, 0, 1) };
      const mu = ['black', 'rust', 'albino', 'camo'].includes(e.mu) ? e.mu : null;   // a wild mate's mutation (genes.js)
      if (mu === 'camo' && tint && tint.mul) tint.camo = true;
      const R = e.L / 18, home = e.home && Number.isFinite(e.home.x) && Number.isFinite(e.home.z) ? e.home : null;
      // (One keeping you company comes back by you: where it was, at most 300 m off.)
      const od = Number.isFinite(e.dx) && Number.isFinite(e.dz) ? Math.hypot(e.dx, e.dz) : 0, k = od > 300 ? 300 / od : 1;
      const near = home || (od > 1 ? { x: P.x + e.dx * k, z: P.z + e.dz * k } : { x: P.x + 80, z: P.z });
      const s = P.safeSpotNear(near.x, near.z, 0, 300 + R * 10, R * 2 + 2);
      const r = new Rival(this, e.L, s.x, s.z, Math.random() * 6.28, tint);
      if (mu) r.genes = { tone: [1, 1, 1], mut: mu, traits: [] };
      r.sex = e.sex === 'F' ? 'F' : 'M';
      r.scars = Array.isArray(e.sc) ? e.sc.map((a) => ({ u: a[0], ang: a[1], size: a[2], type: a[3], age: a[4], seed: a[5] })) : [];
      r.reskin();
      r.myMate = true; r.clutchesWith = e.cw || 0; r.courtCD = Math.min(600, e.cd || 0); r.circleDir = Math.random() < 0.5 ? 1 : -1; r.cooldown = 0;
      this.list.push(r); P.mates.push(r);
      if (r.sex === 'F') {
        // A female goes back to her nest (where she was, if it wasn't saved), and
        // to her eggs if they haven't hatched yet: she guards them again.
        const at = home || { x: s.x, z: s.z };
        const c = this.world.brood && this.world.brood.clutches.filter((k) => !k.done && !k.sib && (k.guard === null || k.guard === undefined) && Math.hypot(k.x - at.x, k.z - at.z) < 600)
          .sort((a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z))[0];
        r.homeAt = { x: at.x, z: at.z };
        if (c) { c.guard = r; r.clutch = c; r.lastNest = { x: c.x, z: c.z }; r.setState('guard'); }
        else r.setState('home');
      } else r.setState('escort');
    }
    if (P.mates.length) P.say(P.mates.length > 1 ? `Your ${P.mates.length} mates are with you again.` : `Your mate is with you again${P.mates[0].clutchesWith ? ` (${P.mates[0].clutchesWith} clutch${P.mates[0].clutchesWith > 1 ? 'es' : ''} together)` : ''}.`, 5);
  }

  clear() {
    // (Hosting: your friends' worms and giants go too, and come back round them fresh.)
    for (const id of this.seededFor) this.dropGiantsOf(id);
    this.seededFor.clear();
    for (const r of this.list) r.dispose();
    this.list = []; this.engaged = null; this.player.inFight = false; this.seeded = false;
    // A meal in progress ends with them (you died, or changed stage).
    this.meal = null; this.player.biteOpen = 0; this.player.biteRear = 0; this.player.swallowing = false;
    if (this.player.worm) this.player.worm.bulge = null;
  }

  // Wild worms grow too, slowly (user, 2026-12-20): about a level every 10
  // minutes (a tenth of your mate's pace), only while calmly roaming, and
  // never to giant size.
  wildGrow(dt) {
    for (const r of this.list) {
      if (r.removed || r.remote || r.child || r.myMate || r.giant || r.state !== 'roam' || r.surf || r.ridden || r.trapped || r.worm.pose || (this.meal && this.meal.r === r)) continue;
      r.wildT = (r.wildT || 0) + dt;
      if (r.wildT < 600) continue;
      r.wildT = 0;
      const L2 = r.L < 3 ? r.L * 1.31 : r.L + 1;   // as nextL in player.js
      if (bodyLength(L2) < 160) r.grow(L2);
    }
  }

  update(dt) {
    const P = this.player;
    if (P.dead) {
      // Dead (the death screen): hosting, your friends' wild worms carry on; alone, all waits.
      if (this.others && !this.remoteMode && this.others().length) this.hostAway(dt);
      return;
    }
    if (P.stage !== 'worm' || !P.worm) {
      // Hosting, with friends out there as worms: their wild worms carry on without you.
      if (this.others && !this.remoteMode && this.others().length) { this.hostAway(dt); return; }
      if (this.list.length) this.clear(); this.wakeGiants(); return;
    }
    if (P.savedMates) { const m = P.savedMates; P.savedMates = null; this.restoreMates(m); }
    if (P.deaths !== this.lastDeaths) {
      // You died to something else (a giant, water): the quarrel is over.
      this.lastDeaths = P.deaths;
      if (this.engaged) { this.engaged.setState('roam'); this.engaged.cooldown = 40; this.release(this.engaged); }
    }
    this.peaceT -= dt; this.ownSaidT = (this.ownSaidT || 0) - dt;
    const pw = P.worm, far = this.viewR * 1.05 + 150;
    const away = (r) => Math.hypot(r.head.x - pw.head.x, r.head.z - pw.head.z);
    const guest = this.remoteMode;
    // Deep in a sandstorm, a rival coming for you (or chasing you) loses track of you.
    const e = this.engaged;
    const MC = this.world.mating && this.world.mating.contest;   // a male come to fight you for a female keeps coming, storm or not
    if (e && ['approach', 'chase'].includes(e.state) && this.world.weather && !(MC && MC.m === e)) {
      if (this.world.weather.vis(pw.head.x, pw.head.z) < 0.6 && away(e) > 120) {
        e.lostT = (e.lostT || 0) + dt;
        if (e.lostT > 5) { P.say('In the sandstorm the rival loses track of you.', 4); e.lostT = 0; e.setState('roam'); e.cooldown = 60; this.release(e); }
      } else e.lostT = 0;
    }
    // The worms already living out here when you hatch, scattered all round.
    if (!this.seeded && !guest) {
      this.seeded = true;
      // (Only up to the usual number: hosting, some may still be out here from before.)
      const have = this.list.filter((r) => !r.fam && !r.child && !r.giant && away(r) < far * 1.4).length;
      for (let k = have; k < POP; k++) this.spawn(450, far * 1.3);
    }
    // Hosting: a friend who's just become a worm finds the desert round them lived in too.
    if (this.others && !guest) for (const o of this.others()) {
      if (this.seededFor.has(o.id)) continue;
      this.seededFor.add(o.id);
      for (let k = 0; k < POP; k++) this.spawn(450, far * 1.3, null, o);
      this.giantsFor(o);
    }
    if (guest) { const G = this.world.worms; if (G) for (const w of G.list) if (!w.dormant) w.sleep(); }   // the giants are the host's
    else this.syncGiants(dt);
    this.familyToPits(dt);
    this.updateBrawls(dt);
    // Keep the map lived in: let worms you've left far behind (or long
    // outgrown) go, out of sight, and have new ones wander in from beyond the haze.
    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this.spawnT = rnd(4, 8);
      for (const r of this.list) {
        if (r === this.engaged || r.removed || r.remote || r.state === 'eaten' || r.child || r.giant || r.myMate || COURTING.includes(r.state)) continue;
        // (Hosting: far from every player, not just you.)
        const nw = this.others ? this.nearestWorm(r.head.x, r.head.z) : { d: away(r), o: { L: pw.L } };
        const d = nw.d;
        if (d > far * 1.6 + 800 || (r.L < nw.o.L * 0.6 && d > far)) { r.dispose(); break; }
      }
      this.list = this.list.filter((r) => !r.removed);
      if (!guest) {
        for (const o of this.wormsOut()) {
          const n = this.list.filter((r) => !r.fam && !r.child && !r.giant && Math.hypot(r.head.x - o.x, r.head.z - o.z) < far * 1.4).length;
          if (n < POP) this.spawn(far, far * 1.35, null, o.id === 'me' ? null : o);
        }
      }
    }
    // Feed long enough on rich sand and a rival comes for you: the nearest
    // one about your size, from wherever it is on the map.
    this.callT = (this.callT || 8) - dt;
    if (this.callT <= 0) {
      this.callT = 6;
      if (!this.engaged && this.peaceT <= 0 && !P.deep && P.feeding && (P.richTime || 0) > 25 && (P.foodHere || 0) > 0.2 && (P.wormTime || 0) > 40 && Math.random() < 0.5) {
        let best = null, bd = Infinity;
        for (const r of this.list) {
          if (r.removed || r.remote || r.child || r.myMate || r.state !== 'roam' || r.cooldown > 0 || r.flee || r.L < P.worm.L * 0.9 || r.L > P.worm.L * 1.4 || !dares(P, r)) continue;
          const d = Math.hypot(r.head.x - P.worm.head.x, r.head.z - P.worm.head.z);
          if (d < bd) { bd = d; best = r; }
        }
        if (best) best.notice();
      }
    }
    this.findMeal();
    this.surfT = (this.surfT || 0) - dt;
    if (this.surfT <= 0 && !guest) { this.surfT = 2; this.surfHunt(); this.wildGrow(2); }
    const pits = this.world.pits;
    for (const r of this.list) {
      if (r.removed) continue;
      if (r.remote) { r.puppet(dt); continue; }   // the host's worm: it only follows the host
      const bx = r.worm.head.x, bz = r.worm.head.z;
      this.current = r;
      r.update(dt);
      this.current = null;
      if (pits && !r.removed) this.pitHold(r, pits, bx, bz, dt);
    }
    this.updateMeal(dt);
    this.list = this.list.filter((r) => !r.removed);
    if (this.engaged && this.engaged.removed) this.engaged = null;
    P.inFight = !!this.engaged && ['challenge', 'fight', 'chase'].includes(this.engaged.state);
  }

  // Hosting and paused (P): your own worms (your family, and any near you) wait
  // for you, frozen like you; but the wild worms round your friends live on,
  // and come and go round them as they travel.
  whilePaused(dt) {
    const others = this.others && !this.remoteMode ? this.others() : [];
    if (!others.length) return;
    const far = this.viewR * 1.05 + 150, P = this.player, me = P.worm ? P.worm.head : { x: P.x, z: P.z };
    for (const r of this.list) {
      if (r.removed || r.child || r.myMate || r === this.engaged || (this.meal && this.meal.r === r)) continue;
      const nearFriend = others.some((o) => Math.hypot(r.head.x - o.x, r.head.z - o.z) < (r.giant ? 7000 : far * 1.4));   // (giants: as far as they can feel them)
      if (nearFriend && Math.hypot(r.head.x - me.x, r.head.z - me.z) > far * 0.5) r.wander(dt);
    }
    this.syncGiants(dt);
    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this.spawnT = rnd(4, 8);
      for (const o of others) {
        const n = this.list.filter((r) => !r.removed && !r.child && !r.giant && Math.hypot(r.head.x - o.x, r.head.z - o.z) < far * 1.4).length;
        if (n < POP) this.spawn(far, far * 1.35, null, o);
      }
    }
  }

  // Hosting while you aren't a worm: your own family and any fight or meal
  // end (as they always do), but the wild worms and giants round your
  // friends live on, and new ones still come and go round them.
  hostAway(dt) {
    const P = this.player;
    if (this.engaged || this.meal) { this.engaged = null; this.meal = null; P.inFight = false; P.swallowing = false; }
    for (const r of this.list) if (r.child || r.myMate) r.dispose();
    this.list = this.list.filter((r) => !r.removed);
    this.seeded = false;   // when you're a worm again, the desert round you fills up afresh
    const far = this.viewR * 1.05 + 150;
    for (const o of this.others()) {
      if (this.seededFor.has(o.id)) continue;
      this.seededFor.add(o.id);
      for (let k = 0; k < POP; k++) this.spawn(450, far * 1.3, null, o);
      this.giantsFor(o);
    }
    this.syncGiants(dt);
    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this.spawnT = rnd(4, 8);
      for (const r of this.list) {
        if (r.removed || r.state === 'eaten' || r.giant) continue;
        const nw = this.nearestWorm(r.head.x, r.head.z);
        if (nw.d > far * 1.6 + 800 || (r.L < nw.o.L * 0.6 && nw.d > far)) { r.dispose(); break; }
      }
      this.list = this.list.filter((r) => !r.removed);
      for (const o of this.others()) {
        const n = this.list.filter((r) => !r.child && !r.giant && Math.hypot(r.head.x - o.x, r.head.z - o.z) < far * 1.4).length;
        if (n < POP) this.spawn(far, far * 1.35, null, o);
      }
    }
    for (const r of this.list) if (!r.removed) r.wander(dt);
    this.list = this.list.filter((r) => !r.removed);
  }

  // Wild worms near you pick someone on the sand to come up under (surfUpdate).
  surfHunt() {
    const P = this.player, pw = P.worm, F = this.world.folk, PM = this.world.patrols;
    if (!pw) return;
    for (const r of this.list) {
      if (r.removed || r.remote || r.child || r.giant || r.myMate || r.ridden || r.flee || r.surf || r.state !== 'roam' || this.engaged === r || (r.surfCD ?? 1) > 0) continue;
      const h = r.head, len = r.worm.len, range = r.R * 8 + 80;
      if (len < 8 || Math.hypot(h.x - pw.head.x, h.z - pw.head.z) > 1500) continue;
      const near = (x, z) => Math.hypot(x - h.x, z - h.z) < range;
      const opts = [];
      if (F && F.people) for (const p of F.people) if (!p.dead && p.state === 'out' && !p.riding && !p.onRock && near(p.x, p.z)) opts.push(p);
      if (PM && PM.list) for (const p of PM.list) for (const u of p.units) if (!u.gone && (typeof u.drive !== 'function' || len >= 20) && near(u.x, u.z)) opts.push(u);
      // You, if you're small enough for it to eat (never your own young or your mate).
      const youOk = P.stage === 'worm' && !P.deep && !P.air && !P.gulped && !P.lurk && !P.surf && pw.L <= r.L * PREY && near(pw.head.x, pw.head.z);
      let tgt = null;
      if (youOk && Math.random() < 0.3) tgt = P;
      else if (opts.length && Math.random() < 0.6) tgt = opts[Math.floor(Math.random() * opts.length)];
      r.surfCD = rnd(4, 8);   // looked: wait a bit before looking again
      if (tgt) r.surf = { phase: 'stalk', t: 0, tgt, x: h.x, z: h.z, q: null };
    }
  }

  // Your mouth reaches a worm half your size or smaller: start eating it.
  findMeal() {
    const P = this.player, pw = P.worm;
    if (this.meal || P.deep || !pw || (P.surf && !P.gulpAt)) return;
    const g = groundAt(pw.head.x, pw.head.z);
    if (pw.head.y < g - pw.R * 1.3) return;   // still buried on the way up
    const fx = Math.sin(P.yaw), fz = Math.cos(P.yaw);
    // (Lurking, your mouth is right at the bottom of the pit, facing up.)
    const fwd = P.lurk || P.gulpAt ? 0 : pw.R * 0.8;   // (and come up under it: gulp.js)
    const mx = pw.head.x + fx * fwd, mz = pw.head.z + fz * fwd;
    for (const r of this.list) {
      // Stuck in a pit, a worm as big as you is as easy to eat as a small one.
      if (r.removed || r.remote || r.L > pw.L * (r.trapped ? 1.0001 : PREY) || r.isDeep || ['eaten', 'beaten'].includes(r.state)) continue;
      // Passive: you leave alone worms that aren't attacking you; but one caught
      // in your own (or your family's) pit is a catch you set the trap for.
      if (P.passive && r !== this.engaged && !this.caughtByYou(r) && r.state !== 'raid') continue;
      if (r.child || COURTING.includes(r.state)) continue;   // never your own young, nor a worm you're courting
      if (Math.hypot(r.head.x - mx, r.head.z - mz) > pw.R * 2 + r.worm.len + 5) continue;
      if (pw.head.y > groundAt(r.head.x, r.head.z) + pw.R * 2 + r.R * 2) continue;   // flying over it
      const hit = r.bodyDist(mx, mz, 0);
      // Lunging out of the sand, a near miss still counts: you come down on it.
      if (hit.d < pw.R * (P.lurk || P.gulpAt ? 1.6 : P.air ? 1.4 : 0.7)) { this.startMeal(r); return; }
    }
  }

  caughtByYou(r) {
    const p = r.trapped, pits = this.world.pits;
    return !!(p && p.owner && pits && (p.owner === this.player || pits.family(p, this.player)));
  }

  startMeal(r) {
    const P = this.player;
    if (this.engaged === r) this.release(r);
    r.state = 'eaten'; r.flee = false;
    // Caught in a pit it's worth a quarter of its own level; otherwise one level.
    const levels = r.trapped ? Math.max(0.25, Math.round(levelOf(r.L) / 4 * 10) / 10) : MEAL_LEVELS;
    this.meal = { r, t: 0, s: 0, phase: 'strike', from: r.head.clone(), len: r.worm.len, bu: 0, levels };
    tally(P, 'worms');
    P.say('You strike!', 2);
  }

  // The meal plays out: strike, swallow, gulp. Your worm can keep swimming.
  updateMeal(dt) {
    const m = this.meal, P = this.player, pw = P.worm;
    P.swallowing = !!m && m.phase !== 'gulp';
    if (!m) { P.biteOpen = 0; P.biteRear = 0; return; }
    if (!pw || P.stage !== 'worm') { if (!m.r.removed) m.r.dispose(); this.meal = null; return; }
    m.t += dt;
    const r = m.r, w = r.worm;
    const STRIKE = 0.35;
    const swallowT = clamp(0.6 + m.len / (pw.len + 1) * 1.6, 0.8, 1.6);   // seconds to slurp it all in
    // Caught in your jaws, it comes along with you as you swim: the part still
    // outside hangs from your mouth (as it lay when you struck), reeled in.
    if (!m.last) m.last = pw.head.clone();
    const ddx = pw.head.x - m.last.x, ddz = pw.head.z - m.last.z;
    m.last.copy(pw.head);
    if (ddx || ddz) {
      for (const q of w.hist) { q.x += ddx; q.z += ddz; }
      m.from.x += ddx; m.from.z += ddz;
      if (m.phase === 'strike') { w.head.x += ddx; w.head.z += ddz; }
    }
    if (m.phase === 'strike') {
      // Head up, jaws wide, then down onto it.
      const k = m.t / STRIKE;
      P.biteRear = 0.18 * Math.sin(Math.PI * Math.min(1, k));
      P.biteOpen = 3;
      // Caught: it starts thrashing at once.
      w.thrash = { from: 0, t: m.t, amp: 2.2 * Math.min(1, k * 2) };
      w.advance();
      w.updateMesh(r.yaw, false, 1, dt, 0);
      if (m.t >= STRIKE) {
        m.phase = 'swallow'; m.t = 0;
        this.burst(w.head.x, w.head.z, pw.R * 1.2, 40);
        m.from.copy(w.head);
      }
    }
    if (m.phase === 'swallow') {
      P.biteRear = 0;
      P.biteOpen = 2 + Math.sin(m.t * 14);   // the jaws work as it goes down
      // Its head is pulled into your mouth, then on down your throat; the rest
      // of its body follows the path its head took, slithering in after it.
      // First its head is yanked to the front of your mouth, then down your throat.
      const PULL = 0.3, fx = Math.sin(P.yaw), fz = Math.cos(P.yaw);
      if (m.t < PULL) {
        const k = m.t / PULL, e = k * k * (3 - 2 * k);
        v1.set(pw.head.x + fx * pw.R * 0.5, pw.head.y, pw.head.z + fz * pw.R * 0.5);
        v1.lerpVectors(m.from, v1, e);
      } else {
        m.s = ((m.t - PULL) / (swallowT - PULL)) * (m.len + pw.R * 2);
        pw.samplePath(Math.max(0, m.s * 0.5), v1);
      }
      w.head.copy(v1);
      w.advance();
      const yaw = Math.atan2(w.hist[0].x - w.hist[3].x, w.hist[0].z - w.hist[3].z) || 0;
      // The part still outside your mouth thrashes, hardest at first.
      const inside = m.t < PULL ? 0 : pw.R * 0.8 + m.s * 0.5;
      w.thrash = { from: inside, t: STRIKE + m.t, amp: 2.2 * (1 - 0.35 * Math.min(1, m.t / swallowT)) };
      w.updateMesh(yaw, false, 1, dt, 0);
      w.body.visible = true; w.mouth.visible = m.t < 0.35;
      w.berm.mesh.visible = false;
      // The lump forms behind your head as it goes in.
      m.bu = Math.min(0.2, (m.s * 0.5) / pw.len);
      pw.bulge = { u: m.bu, amt: 0.45 * Math.min(1, m.t / 0.4) * Math.min(1, r.L / pw.L / PREY) };
      if (m.t >= swallowT) {
        r.dispose();
        m.phase = 'gulp'; m.t = 0;
      }
    }
    if (m.phase === 'gulp') {
      P.biteOpen = Math.max(0, 1 - m.t * 2);
      // The lump travels down your body to the tail.
      const GULP = 1.1;
      const k = Math.min(1, m.t / GULP);
      m.bu += (1.02 - m.bu) * Math.min(1, dt * 3.4);
      pw.bulge = { u: m.bu, amt: 0.45 * Math.min(1, r.L / pw.L / PREY) * (1 - THREE.MathUtils.smoothstep(k, 0.7, 1)) };
      if (k >= 1) {
        pw.bulge = null;
        this.meal = null; P.biteOpen = 0;
        const lv = +(m.levels * foodK(pw)).toFixed(2);
        P.xp += xpForLevelsF(pw.L, lv);
        const Ln = this.world.lands, land = Ln && (Ln.holder === r || (Ln.inv && Ln.inv.r === r) || r.giant) ? Ln.onWin(r) : '';
        P.rewardNote = `You ate a ${bodyLength(r.L)} m worm! +${+lv.toFixed(1)} level${lv === 1 ? '' : 's'}.${land}`;
        P.say(P.rewardNote, 5);
        if (this.world.sfx) this.world.sfx.play('gulp', 1);
      }
    }
  }

  // For the HUD: the rival you're dealing with, or the nearest one in sight.
  status() {
    const P = this.player;
    if (!P.worm) return null;
    // The one fighting you, or else the nearest (however far).
    let r = this.engaged;
    if (!r) {
      let bd = Infinity;
      for (const q of this.list) {
        if (q.removed || q.state === 'eaten') continue;
        const d = Math.hypot(q.head.x - P.worm.head.x, q.head.z - P.worm.head.z);
        if (d < bd) { bd = d; r = q; }
      }
    }
    if (!r) return null;
    const d = Math.hypot(r.head.x - P.worm.head.x, r.head.z - P.worm.head.z);
    return { r, d, size: this.sizeWord(r), doing: this.doing(r), hp: r.hp / r.maxHp, fighting: !r.remote && ['challenge', 'fight', 'chase'].includes(r.state) };
  }
  // What a wild worm is up to, in words.
  doing(r) {
    // Busy with another player.
    if (r.remote && ['approach', 'challenge', 'fight', 'chase'].includes(r.state)) return 'fighting another player';
    if (r.remote && ['suitor', 'court', 'inspect', 'await'].includes(r.state)) return 'courting another player';
    const doing = { roam: 'feeding', approach: 'coming for you', challenge: 'challenging you', fight: r.phase === 'windup' ? 'REARING TO LUNGE!' : r.phase === 'recover' ? `off balance: ram ${pro(r).him} now!` : 'fighting you', chase: 'chasing you', beaten: 'fleeing', victor: `holding ${pro(r).his} patch`, eaten: 'being eaten', dig: 'digging a pit', lurk: `lurking in ${pro(r).his} pit`, court: 'dancing with you', suitor: 'courting you', inspect: 'circling you, looking you over', nest: 'off to lay her eggs', laying: 'laying her eggs', feast: r.feastPit && r.feastPit.byParent ? `feeding in your ${r.feastPit.byParent}'s funnel` : 'feeding in your funnel', brawl: 'fighting another worm!', guard: 'guarding her eggs', raid: r.raidC && Math.hypot(r.raidC.x - r.head.x, r.raidC.z - r.head.z) < r.R * 2 + 6 ? 'EATING YOUR EGGS!' : 'going for your eggs!', home: 'feeding by her nest, on guard', duel: 'fighting another male', await: 'waiting to see who wins', escort: 'staying near you, on guard', defend: 'driving off a rival!' }[r.state] || (r.flee ? 'fleeing' : 'feeding');
    if (r.myMate && !r.trapped) {
      // Your mate (pairs are for life): asking for another clutch, or digging one for the family.
      if (r.state === 'suitor') return `dancing for you`;   // (the courting line below says the rest: mating.js status)
      if (r.state === 'court') return `dancing with you for another clutch`;
      if (r.state === 'dig' && r.mateDig) return `digging a funnel for the family`;
    }
    if (r.trapped && !r.child && !r.myMate && this.player.passive && !this.caughtByYou(r)) return `stuck in a pit (you're passive: O to turn that off and eat ${pro(r).him})`;
    return r.trapped ? (r.child || r.myMate ? 'stuck in a pit, climbing out' : `STUCK in a pit: eat ${pro(r).him}!`) : doing;
  }
}
