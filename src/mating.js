// Courtship and mating. (Nothing in the old stories says how these worms
// breed: all of this is our own invention.)
//
// K: you rear up like a cobra, mouth to the sky, swaying, and slither in place.
// A worm of the other sex close enough to see you watches for a few seconds.
// Only worms of about the same size court: a much bigger or smaller one just
// ignores you. One looking for a fight (coming for your patch, fighting you)
// is far less likely to say yes (15% instead of 30%); every scar you carry
// adds 5% (proof you survive fights).
//  - Yes: it dances back, face to face; you rear up together, sway, then wind
//    round one another in a rising spiral and sink back down.
//  - No: it turns away and leaves, or (a female) attacks you. Stay deep (Z)
//    for 15 s and she forgets about you.
// Afterwards the female lays a clump of eggs in the sand (as a female, you do
// that: dive and press G) and guards it until it hatches (brood.js).
//
// Playing a female, now and then a male about your size comes to dance for
// you, and a territorial one sometimes courts you instead of fighting. Dance
// back (K) to accept; swim away or attack him to refuse: he won't fight back.
import { groundAt } from './ecology.js';
import { surfaceInfo } from './terrain.js';
import { bodyLength, cruiseSpeed, nextL, xpNeeded, foodK, BODY } from './player.js';
import { food } from './ecology.js';
import { MUTATIONS } from './genes.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const SIMILAR = 1.33;          // the bigger may be at most a third longer
const WATCH = 3;               // seconds a worm watches you dance before it decides
export const similar = (a, b) => Math.max(a, b) / Math.min(a, b) <= SIMILAR;
// Old enough to mate: at least 40 m long (you, and your partner).
export const MATE_MIN_M = 40;
export const adult = (L) => L * BODY >= MATE_MIN_M - 0.5;
const ADULT_L = MATE_MIN_M / BODY;
const busy = ['raid', 'eaten', 'beaten', 'court', 'suitor', 'nest', 'laying', 'guard', 'home', 'duel', 'defend', 'brawl', 'feast'];
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const compass = (dx, dz) => COMPASS[Math.round((Math.atan2(dx, -dz) / (Math.PI * 2)) * 8 + 8) % 8];   // as on the map (north = −z)

// What a father's scars do for your young (brood.js): each scar, up to 6,
// is +15% more young surviving the hatch, and +8% faster growing.
export const fatherText = (n) => n ? `Young from him: +${Math.min(6, n) * 15}% survive, grow ${Math.min(6, n) * 8}% faster.` : 'An untested male: no bonus for your young. Scarred males make tougher young.';
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const courting = (q) => q.state === 'suitor' || q.state === 'duel';
export class Mating {
  constructor(world, player) {
    this.world = world; this.player = player;
    this.pair = null;       // a courtship that said yes: { r, phase, t, … }
    this.suitorT = rnd(30, 60);
    this.secondT = rnd(20, 45);
    this.spawnCD = 0;       // when a male may next be brought in (see newMale)
    this.rivalComing = false;   // this time, a second male will turn up (30% of courtships)
    this.second = null;     // a second male courting you (a female): if the two meet, they fight
    this.duel = null;       // two males fighting over you: { a, b, t }
    this.contest = null;    // a rival male fighting you for a female: { f, m, t }
    this.amt = 0; this.t = 0;
  }
  get rivals() { return this.world.rivals; }
  sees(r) { const pw = this.player.worm; return 80 + pw.len * 2; }
  dist(r) { const h = this.player.worm.head; return Math.hypot(r.head.x - h.x, r.head.z - h.z); }
  word(r, cap) { const s = r.sex === 'F' ? 'she' : 'he'; return cap ? s[0].toUpperCase() + s.slice(1) : s; }

  // How far off a male may be when he sets out to court you: about 6 of your
  // body lengths plus 100 m (a 10 m worm: 180 m; a 30 m worm: 280 m; 600 m at the most).
  courtRange() { return Math.min(600, Math.max(180, 100 + this.player.worm.len * 6)); }
  // Would this male court you (a female)? About your size, close enough, free, not one of your young.
  wouldCourt(r) {
    const P = this.player;
    return !this.pair && !this.duel && !this.contest && !(this.suitorR && this.second) && P.worm && !r.child && !r.remote && adult(P.worm.L) && adult(r.L) && similar(r.L, P.worm.L) && !(r.courtCD > 0) && this.dist(r) <= this.courtRange();
  }

  // Chance a worm about your size says yes: 30% (15% if it's looking for a
  // fight), +5% for every scar you carry (proof you survive fights), at most 80%.
  // You won her in a fight with a rival male: 95%. Males are keener on a
  // female dancing for them: +20%.
  // A female hardly ever dances first, so a male she dances for always says yes.
  // A worm of the other sex fighting you for your patch, though, rarely
  // gives in: 5% for a female you (a male) dance for, 15% for a male you (a
  // female) dance for, +5% for every scar you carry, at most 80%.
  territorial(r) { return !!r && (this.rivals.engaged === r || ['approach', 'challenge', 'fight', 'chase', 'victor'].includes(r.state)); }
  // A mutation (genes.js: melanistic, rust, albino) catches the eye: +10% on
  // top of all of that (so up to 90%; 100% after winning her in a fight).
  chance(r) {
    if (r && r.myMate) return 1;   // pair for life
    const scars = (this.player.scars || []).length, mut = this.mutBonus();
    if (this.territorial(r)) return Math.min(0.8, (this.player.sex === 'F' ? 0.15 : 0.05) + 0.05 * scars) + mut;
    if (this.player.sex === 'F') return 1;
    if (r && r.contestWon) return Math.min(1, 0.95 + mut);
    return Math.min(0.8, 0.3 + 0.05 * scars) + mut;   // 30% (user, 2026-12-17)
  }
  // A wild male with a mutation (genes.js): just a line, no odds change.
  mutNote(r) {
    const m = r.sex === 'M' && r.genes && r.genes.mut && MUTATIONS[r.genes.mut];
    return m ? ` He has a ${m.name.toLowerCase()} mutation (${m.text}). He seems more interesting than the others.` : '';
  }
  mutBonus() { const g = this.player.genes; return g && g.mut ? 0.1 : 0; }
  // Mates pair for life: once the last eggs have hatched (and the 5 minutes
  // after mating are up), your mate is ready to mate with you again.
  // Only that mate's own eggs hold a mate back (user, 2026-12-17): eggs she
  // laid (a wild female guards them), or yours that he fathered. Your other
  // mates are free to mate with you meanwhile.
  eggsWaiting(m) { const B = this.world.brood; return !!(B && m && B.clutches.some((c) => !c.done && (c.guard === m || c.sire === m))); }
  mateReady(m) { return !!m && !m.removed && m.myMate && !(m.courtCD > 0) && !this.eggsWaiting(m) && adult(m.L) && adult(this.player.worm.L); }
  // A mate's courtship that came to nothing: back to keeping you (or her nest) company.
  backToMate(r) { if (r.sex === 'M') { r.setState('escort'); r.flee = false; } else r.backHome(); r.cooldown = 0; }
  // A male coming to fight you (a female) or your mate, who may think better
  // of it and court you instead: 10%, +5% a scar you carry, +10% for a
  // mutation, at most 60%.
  changeMindChance() { return Math.min(0.6, 0.1 + 0.05 * (this.player.scars || []).length) + this.mutBonus(); }

  // A male free to come and court you: about your size, close enough, not busy, not one of your young.
  eligibleMale(q) {
    return !q.removed && !q.remote && q.sex === 'M' && q.state === 'roam' && !q.flee && !(q.cooldown > 0) && !q.child && !(q.courtCD > 0) &&
      adult(q.L) && adult(this.player.worm.L) && similar(q.L, this.player.worm.L) && this.dist(q) <= this.courtRange() && q !== this.suitorR && q !== this.second;
  }
  // No male free nearby: one about your size comes up out of the sand a little way off.
  // Only now and then (5–8 minutes apart at the least), and never where you
  // can see: he starts behind you, under the sand, and surfaces as he nears.
  // (A second male coming while one already courts you doesn't wait for that.)
  newMale(second = false) {
    if ((this.spawnCD > 0 && !second) || !adult(this.player.worm.L)) return null;
    const pw = this.player.worm, k = this.courtRange(), sp = pw.spine;
    const bx = sp[8].x - sp[0].x, bz = sp[8].z - sp[0].z, bl = Math.hypot(bx, bz) || 1;   // the way behind you
    for (let tries = 0; tries < 10; tries++) {
      const r = this.rivals.spawn(k * 0.75, k, Math.max(ADULT_L, Math.round(pw.L * rnd(0.9, 1.15) * 10) / 10));
      if (!r) return null;
      const dx = r.head.x - pw.head.x, dz = r.head.z - pw.head.z;
      if ((dx * bx + dz * bz) / (Math.hypot(dx, dz) * bl) < 0.5 && tries < 9) { r.dispose(); continue; }
      r.sex = 'M'; r.cooldown = 0; r.courtCD = 0; r.arriveDeep = true; r.deep = true;
      this.spawnCD = rnd(300, 480);
      return r;
    }
    return null;
  }

  // K pressed.
  toggleDance() {
    const P = this.player;
    if (P.stage !== 'worm' || !P.worm) { P.say('Only grown worms dance to court.', 3); return; }
    if (this.pair && this.pair.phase !== 'answer') return;
    if (this.ppair && this.ppair.phase !== 'answer') return;
    if (P.dancing) { P.dancing = false; P.say('You stop dancing.', 2); return; }
    if (P.deep || P.air) { P.say('Come up to the surface (Z) to dance.', 2.5); return; }
    if (P.ridden || P.lurk || P.trappedIn) { P.say('You can\'t dance right now.', 2); return; }
    if (!adult(P.worm.L)) { P.say(`You're too young to mate: grow to ${MATE_MIN_M} m long first (you're ${bodyLength(P.worm.L)} m).`, 4); return; }
    P.dancing = true; this.hintT = 6;
    for (const r of this.rivals.list) r.watchT = 0;
    const other = P.sex === 'F' ? 'male (blue M)' : 'female (pink F)';
    // Dancing back for your mate (pairs are for life), or for your mate who's ready.
    const sr = this.suitorR, ph = P.worm.head, dTo = (o) => Math.hypot(o.head.x - ph.x, o.head.z - ph.z);
    // The nearest wild worm of the other sex, grown and close enough to see you: if it's nearer than your mate, it's the one likely to answer.
    let wild = Infinity;
    for (const r of this.rivals.list) if (!r.removed && !r.fam && !r.child && !r.giant && !r.myMate && r.sex !== P.sex && adult(r.L) && similar(r.L, P.worm.L) && dTo(r) < this.courtRange()) wild = Math.min(wild, dTo(r));
    const ready = (P.mates || []).filter((m) => this.mateReady(m) && dTo(m) < this.courtRange() * 1.5).sort((a, b) => dTo(a) - dTo(b))[0];
    const mate = sr && sr.myMate && sr.state === 'suitor' ? sr : ready && dTo(ready) <= wild ? ready : null;
    if (mate) { const he = mate.sex === 'F' ? 'she' : 'he'; P.say(`You rear up and dance for your mate: ${mate === sr ? `${he} wants another clutch too! Keep dancing while ${he} comes close.` : `if ${he} sees you, ${he}'ll dance back for another clutch.`} K again to stop.`, 6); return; }
    // You have a mate, but they can't answer this dance: say why.
    const m0 = (P.mates || []).filter((m) => m && !m.removed && m.myMate).sort((a, b) => Math.hypot(a.head.x - P.worm.head.x, a.head.z - P.worm.head.z) - Math.hypot(b.head.x - P.worm.head.x, b.head.z - P.worm.head.z))[0];
    if (m0 && !(wild < dTo(m0))) {
      const he = m0.sex === 'F' ? 'she' : 'he', d = Math.hypot(m0.head.x - P.worm.head.x, m0.head.z - P.worm.head.z), left = Math.ceil(m0.courtCD || 0);
      const why = this.eggsWaiting(m0) ? `your nearest mate won't mate again until ${m0.sex === 'F' ? 'her' : 'his'} eggs with you have hatched`
        : left > 0 ? `your mate isn't ready for another clutch yet (about ${left > 90 ? Math.ceil(left / 60) + ' min' : left + ' s'})`
        : !adult(m0.L) ? `your mate is still too young`
        : `your mate is too far away to see you (${d >= 1000 ? (d / 1000).toFixed(1) + ' km' : Math.round(d) + ' m'}): get closer`;
      P.say(`You rear up and dance, but ${why}. Another ${other} about your size, close enough to see you, may answer instead. K again to stop.`, 6);
      return;
    }
    P.say(`You rear up and dance! A ${other} about your size, close enough to see you, may answer. K again to stop.`, 5);
  }

  // A male sets out to court you.
  suitor(r, wasAngry) {
    const P = this.player, mgr = this.rivals;
    if (r.myMate) {
      // Your mate (pairs are for life), ready for another clutch.
      if (mgr.engaged === r) mgr.release(r);
      r.setState('suitor'); r.flee = false; r.lurkPit = null; r.path = null; r.courtT = 0; r.danceT = 0; r.seenNear = false;
      this.suitorR = r; this.rivalComing = false;
      P.say(`Your mate rears up and dances for you: ${r.sex === 'F' ? 'she' : 'he'} wants another clutch with you! Dance back (K) to mate again, or swim off to say not now.`, 10);
      return;
    }
    if (mgr.engaged === r) mgr.release(r);
    r.setState('suitor'); r.flee = false; r.lurkPit = null; r.path = null; r.courtT = 0; r.danceT = 0; r.seenNear = false;
    const d = this.dist(r);
    if (this.suitorR && this.suitorR !== r) {
      this.second = r;
      P.say(`Another male (M, ${bodyLength(r.L)} m) is coming to court you too! If the two of them meet, they'll fight over you.${this.mutNote(r)}`, 7);
      return;
    }
    this.suitorR = r;
    this.rivalComing = P.sex === 'F' && Math.random() < 0.35; this.secondT = rnd(20, 45);   // about a third of the time a second male follows, and they fight over you
    const sc = (P.sex === 'F' ? ' Swim a full circle round him to look him over first: a scarred father gives tougher young.' : '') + this.mutNote(r);
    P.say((wasAngry ? `The male coming for you (M, ${bodyLength(r.L)} m) changes his mind: he's come to court you instead!`
      : `A male worm (M, ${bodyLength(r.L)} m) is coming to court you, ${d > 1000 ? (d / 1000).toFixed(1) + ' km' : Math.round(d) + ' m'} away. Dance back (K) to accept; swim away or attack him to refuse.`) + sc, 9);
  }

  update(dt) {
    const P = this.player, mgr = this.rivals;
    if (P.stage !== 'worm' || !P.worm) { P.dancing = false; P.mating = false; this.pair = null; this.ppair = null; this.suitorR = null; return; }
    this.t += dt;
    for (const r of mgr.list) { if (r.courtCD > 0) r.courtCD -= dt; }
    if (P.dancing && (P.deep || P.air || P.ridden)) P.dancing = false;

    // Your own dance pose eases in and out.
    if ((!this.pair || this.pair.phase === 'answer') && !(this.ppair && this.ppair.phase !== 'answer')) {
      this.amt += Math.max(-dt * 1.2, Math.min(dt * 0.8, (P.dancing ? 1 : 0) - this.amt));
      const tgt = this.pair ? this.pair.r : this.ppair ? this.ppair.o : this.target;
      // You turn to face her, except while she circles you to look you over:
      // then you hold still and let her see you from every side.
      let f = {};
      if (tgt && !tgt.removed) {
        const t = this.face(P.worm.head, tgt.head), a = Math.atan2(t.x, t.z);
        if (this.faceA == null || this.faceTgt !== tgt) { this.faceA = a; this.faceTgt = tgt; }
        if (tgt.state !== 'inspect') { const e = Math.atan2(Math.sin(a - this.faceA), Math.cos(a - this.faceA)); this.faceA += Math.max(-dt * 1.5, Math.min(dt * 1.5, e)); }
        f = { x: Math.sin(this.faceA), z: Math.cos(this.faceA) };
      } else this.faceTgt = null;
      const cur = P.worm.pose;
      if (this.amt > 0.001) P.worm.pose = { kind: 'dance', amt: this.amt, t: this.t, fx: f.x, fz: f.z };
      else if (cur && cur.kind === 'dance' && !cur.fade) P.worm.pose = null;
    }

    // Any pose left on a worm that's no longer dancing with you fades away.
    for (const r of mgr.list) {
      const pz = r.worm.pose;
      if (pz && !pz.fade && !(this.pair && this.pair.r === r) && r !== this.suitorR) { pz.amt -= dt; if (pz.amt <= 0) r.worm.pose = null; }
      if (r.worm.pose2 && !(this.pair && this.pair.r === r)) r.worm.pose2 = null;
    }
    this.scorned(dt);
    if (this.pair) this.updatePair(dt);
    else if (this.ppair) this.updatePlayerPair(dt);
    else if (P.dancing && !(this.suitorR && !this.suitorR.removed)) {   // (a male already courting you: your dance is for him)
      if (!this.findPlayer(dt)) this.watch(dt);
    } else this.target = null;
    this.spawnCD -= dt;
    this.updateSuitor(dt);
    if (P.sex === 'F' && P.stage === 'worm' && P.worm) { this.inspectMales(dt); this.inspectPlayers(); }
    this.updateDuel(dt);
    this.updateMate(dt);
    this.updateContest(dt);
    this.updateWatching();
  }

  face(a, b) { const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1; return { x: dx / l, z: dz / l }; }

  // Another player's game runs this worm, but your dance could win it: rivals.js asks for it.
  wouldWatch(r, d) {
    const P = this.player;
    return r.sex !== P.sex && !r.isDeep && !r.trapped && !this.pair && !this.ppair && d < this.sees(r) && !(this.target && this.dist(this.target) < d);
  }
  // Dancing: the nearest worm of the other sex that can see you watches, then decides.
  watch(dt) {
    const P = this.player, mgr = this.rivals;
    let best = null, bd = Infinity;
    for (const r of mgr.list) {
      // Your mate by her nest (grazing, or in a funnel she dug there), ready for another clutch.
      const mateOK = r.myMate && ['home', 'dig', 'lurk', 'feast'].includes(r.state) && r.sex !== P.sex && this.mateReady(r);
      if (r.removed || r.remote || r.child || (r.myMate && !mateOK) || r.sex === P.sex || (busy.includes(r.state) && !mateOK) || (r.state === 'await' && !r.contestWon) || r.ridden || (r.isDeep && !mateOK) || r.trapped) continue;
      const d = this.dist(r);
      if (d < this.sees(r) && d < bd) { bd = d; best = r; }
    }
    if (best !== this.target) { if (this.target) this.target.watchT = 0; this.target = best; }
    if (!best) {
      this.hintT -= dt;
      // Your mate close by, but not ready yet: say why.
      const mate = (P.mates || []).find((m) => !m.removed && m.sex !== P.sex && this.dist(m) < this.sees(m));
      if (mate && this.hintT <= 0) {
        this.hintT = 15;
        const left = Math.ceil(mate.courtCD || 0);
        P.say(this.eggsWaiting(mate) ? `This mate won't mate again until ${mate.sex === 'F' ? 'her' : 'his'} eggs with you have hatched. Your other mates can.`
          : left > 0 ? `Your mate isn't ready to mate again yet: ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} left.` : 'Your mate is busy right now.', 5);
        return;
      }
      if (this.hintT <= 0) { this.hintT = 15; P.say(this.playerHint || `No ${P.sex === 'F' ? 'male' : 'female'} is close enough to see your dance. The Nearest worm line shows M or F and how far.`, this.playerHint ? 5 : 4); }
      return;
    }
    const r = best;
    r.watchT = (r.watchT || 0) + dt;
    if (r.watchT < WATCH) return;
    const He = this.word(r, true), he = this.word(r);
    const pl = P.worm.L;
    if (r.state !== 'inspect') {
      r.watchT = -1e9;   // decided (until you stop and dance again)
      if (!similar(r.L, pl) && !r.myMate) {
        r.courtCD = 30;
        P.say(`${He} ignores you: worms only court partners about their own size, and you're ${r.L > pl ? 'much smaller' : 'much bigger'} (${bodyLength(pl)} m; ${he}'s ${bodyLength(r.L)} m).`, 6);
        return;
      }
      if (r.courtCD > 0) {
        const him = r.sex === 'F' ? 'her' : 'him', left = Math.ceil(r.courtCD);
        if (r.courtWhy === 'attacked' && !r.courtTold) { r.courtTold = true; P.say(`${He} was attacked by you or your mate recently: wait 5 minutes before trying to court ${him}.`, 6); }
        else if (r.courtWhy === 'attacked') P.say(`${He} isn't interested in mating right now. Try again later (${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} left).`, 5);
        else if (r.courtWhy === 'secret') P.say(`${He} isn't interested in mating right now. Try again in ${left} s.`, 4);
        else P.say(`${He} isn't interested right now${r.courtWhy ? ` (${r.courtWhy})` : ''}. Try again in about ${r.courtCD > 90 ? Math.ceil(r.courtCD / 60) + ' minutes' : Math.ceil(r.courtCD) + ' s'}.`, 5);
        return;
      }
      // Fighting you for your patch: it decides there and then, and seldom gives in.
      if (this.territorial(r)) {
        if (Math.random() < this.chance(r)) { r.contestWon = false; r.scorned = false; P.say(`${He} stops fighting and dances back!`, 4); this.startPair(r, false); return; }
        r.courtCD = 30; r.courtWhy = 'secret';   // a short wait (shown since 2026-12-17)
        P.say(`${He} didn't take any interest in you. Try again in 30 s, swim away, or stand your ground and fight.`, 6);
        return;
      }
      // A female looks you over first: she swims a full circle round you.
      if (r.sex === 'F' && !r.contestWon && !r.myMate) {
        if (mgr.engaged === r) mgr.release(r);
        r.setState('inspect'); r.insA = null; r.insSwept = 0; r.watchT = WATCH;
        P.say(`She swims over and circles you, looking you over (your scars count: ${(P.scars || []).length}). Keep dancing.`, 5);
        return;
      }
    } else {
      // Circling you: she decides once she's been all the way round.
      const a = Math.atan2(r.head.x - P.worm.head.x, r.head.z - P.worm.head.z);
      if (r.insA != null) { let da = a - r.insA; da = Math.atan2(Math.sin(da), Math.cos(da)); r.insSwept += da; }
      r.insA = a; r.watchT = WATCH;
      if (Math.abs(r.insSwept) < Math.PI * 2 * 0.9 && r.t < 45) return;
      r.watchT = -1e9; r.setState('roam');
    }
    if (P.sex === 'M' && r.sex === 'F' && !r.contestWon && !r.myMate && !mgr.engaged && Math.random() < 0.3 && this.startContest(r)) return;
    if (Math.random() < this.chance(r)) { r.contestWon = false; this.startPair(r, false); return; }
    r.courtCD = 90; r.courtWhy = `${he} just turned you down`;
    if (r.contestWon) {
      r.contestWon = false; r.setState('roam'); r.cooldown = 60;
      P.say('You won the fight, but she swims off anyway. (It happens 1 time in 20.)', 4);
      return;
    }
    if (r.myMate) { r.courtCD = 120; this.backToMate(r); P.say('Your mate isn\'t ready yet.', 3); return; }
    if (r.sex === 'F' && Math.random() < 0.5) {
      // She doesn't care for it: she attacks.
      r.scorned = true; r.deepT = 0;
      if (mgr.engaged !== r) { if (mgr.engaged) mgr.release(mgr.engaged); mgr.engage(r); }
      r.lurkPit = null; r.flee = false; r.cooldown = 0; r.giveUpT = 120;
      r.setState('fight'); r.pt = 1;
      P.dancing = false;
      if (this.world.sfx) this.world.sfx.play('roar', 0.8);
      P.say('She doesn\'t like your dance one bit, and attacks! Fight, swim off, or dive deep (Z) and stay down 15 s until she forgets you.', 6);
    } else {
      if (mgr.engaged === r) { mgr.release(r); }
      r.setState('roam'); r.flee = true; r.cooldown = 60;
      P.say(`${He} turns away and leaves.`, 3);
    }
  }

  // A scorned female forgets you if you stay deep long enough.
  scorned(dt) {
    const P = this.player, mgr = this.rivals, r = mgr.engaged;
    if (!r || !r.scorned) return;
    // Time deep adds up; coming up for a moment (or being pushed up by thin
    // sand) only loses a little of it, not all.
    if (P.deep) {
      r.deepT = (r.deepT || 0) + dt;
      if (r.deepT > 15) {
        r.scorned = false; r.deepT = 0; r.setState('roam'); r.cooldown = 60; r.courtCD = 120; mgr.release(r);
        P.say('She has forgotten about you.', 3);
      }
    } else r.deepT = Math.max(0, (r.deepT || 0) - dt * 0.5);
  }

  // It said yes: it dances back, you come face to face, and mate.
  startPair(r, suitor) {
    const P = this.player, mgr = this.rivals, pw = P.worm;
    if (mgr.engaged === r) mgr.release(r);
    r.scorned = false; r.flee = false; r.lurkPit = null; r.path = null;
    r.setState('court');
    r.courtGap = (r.R + pw.R) * 2.4 + 1;
    this.target = null; this.suitorR = null;
    if (this.second && this.second !== r && !this.second.removed) { const s = this.second; s.setState('roam'); s.cooldown = 120; s.courtCD = 300; }
    this.second = null;
    this.pair = { r, phase: 'answer', t: 0, close: 0, ra: 0, away: 0 };
    P.dancing = true;
    P.say(suitor ? (r.myMate ? `You dance back for your mate! ${r.sex === 'F' ? 'She' : 'He'} comes close, for another clutch…` : 'You dance back for him! He comes close…') : `${this.word(r, true)} rears up and dances back! Keep dancing while ${this.word(r)} comes close.`, 5);
  }

  endPair(msg) {
    const P = this.player, p = this.pair;
    // Poses ease out rather than snap off.
    const ease = (w) => { if (!w) return; if (w.pose2) { w.pose = w.pose2; w.pose2 = null; } if (w.pose && w.pose.kind === 'mate') { w.pose.fade = 1; w.pose.hold = 0; w.pose.bury = undefined; } };
    if (p && !p.r.removed) { ease(p.r.worm); if (p.r.state === 'court') { if (p.r.myMate) this.backToMate(p.r); else { p.r.setState('roam'); p.r.cooldown = 60; } } }
    ease(P.worm);
    if (P.worm && P.worm.pose && P.worm.pose.kind === 'mate') this.amt = 0;
    P.dancing = false; P.mating = false; this.pair = null;
    if (msg) P.say(msg, 4);
  }

  updatePair(dt) {
    const p = this.pair, r = p.r, P = this.player, pw = P.worm;
    if (r.removed || r.state !== 'court') { this.endPair(); return; }
    p.t += dt;
    const d = this.dist(r), gap = r.courtGap;
    const f = this.face(r.head, pw.head);
    if (p.phase === 'answer') {
      // It dances back as it comes close; you must keep dancing.
      const want = d < gap * 2.2 ? 1 : 0.35;   // half reared while it swims over, fully once close
      p.ra += Math.max(-dt * 0.8, Math.min(dt * 0.8, want - p.ra));
      r.worm.pose = { kind: 'dance', amt: p.ra, t: this.t + 1.3, fx: f.x, fz: f.z };
      if (!P.dancing) { r.courtCD = 60; r.courtWhy = 'you stopped dancing'; this.endPair(`You stopped dancing: ${this.word(r)} loses interest.`); return; }
      if (d > gap * 6 + 150) { p.away += dt; if (p.away > 5) { r.courtCD = 60; r.courtWhy = 'you swam off'; this.endPair(`${this.word(r, true)} loses interest.`); return; } } else p.away = 0;
      if (d < gap * 1.25) p.close += dt;
      if (p.close > 4 || (p.t > 40 && d < gap * 2.5)) {
        // Face to face: now you're bound up in it (controls lock until it's over).
        P.mating = true; p.phase = 'twist'; p.t = 0;
        const a = pw.head, b = r.head;
        p.C = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
        p.C.y = groundAt(p.C.x, p.C.z);
        p.rr = (pw.R + r.R) * 0.6 + 0.05;
        p.rr0 = Math.max(p.rr, Math.hypot(a.x - b.x, a.z - b.z) / 2);   // the columns start where they stand
        // One spiral for the two of them: the length of the shorter body's
        // (the longer one's extra goes on down under the sand).
        const Lown = (w) => 0.8 * Math.round(0.6 * (w.spine.length - 1)) * w.len / (w.spine.length - 1);
        p.Lsh = Math.min(Lown(pw), Lown(r.worm));
        p.phiP = Math.atan2(a.z - p.C.z, a.x - p.C.x); p.phiR = p.phiP + Math.PI;
        P.say('Face to face, you rise and sway together, then wind round one another…', 6);
      }
      return;
    }
    // The spiral: the dance lowers as the twist rises; then you sink back down together.
    // The dance flows into the spiral; they wind round one another, turning
    // slowly together; then they screw back down into the sand as one.
    const T = p.t, TW = 11, SINK = 5;
    const twist = smooth(Math.min(1, T / 2.5));
    const dance = twist < 1 ? 1 : 0;   // the dance holds while the spiral takes shape over it
    // The spiral starts with as much body as the dance had up (60%), grows out of the sand to its full height, then sinks.
    const rise = T < TW ? 0.6 + 0.4 * smooth(Math.min(1, T / 6)) : 1 - smooth(Math.min(1, (T - TW) / SINK));
    // First the dance straightens into two columns side by side (no winding
    // yet, so nothing crosses), then they wind round one another.
    const wind = smooth(Math.min(1, Math.max(0, (T - 2.5) / 3.5)));
    const spin = Math.max(0, T - 2.5) * 0.35 + (T > TW ? (T - TW) * 0.5 : 0);   // turning faster as they go down
    // As the spiral takes shape the two columns close in and wind up together,
    // always opposite one another, so they never pass through each other.
    const mk = (phi) => ({ kind: 'mate', amt: twist, bury: 1, t: this.t, cx: p.C.x, cy: p.C.y, cz: p.C.z, rr: p.rr0 + (p.rr - p.rr0) * twist, rise, turns: 0.02 + 0.78 * wind, phi, spin, Lsh: p.Lsh });
    p.lastP = mk(p.phiP); p.lastR = mk(p.phiR);
    if (dance > 0.001) {
      const fp = this.face(pw.head, r.head);
      // (the bodies stay right down under the sand while one pose blends into the other)
      pw.pose = { kind: 'dance', amt: dance, bury: 1, t: this.t, fx: fp.x, fz: fp.z }; pw.pose2 = Object.assign(p.lastP, { bury: 1 });
      r.worm.pose = { kind: 'dance', amt: dance, bury: 1, t: this.t + 1.3, fx: f.x, fz: f.z }; r.worm.pose2 = Object.assign(p.lastR, { bury: 1 });
    } else { pw.pose = p.lastP; pw.pose2 = null; r.worm.pose = p.lastR; r.worm.pose2 = null; }
    if (T > TW + SINK) this.finish();
  }

  finish() {
    const p = this.pair, r = p.r, P = this.player;
    // Both stay down under the sand until they move off, then come up out of it as they swim.
    r.worm.pose = Object.assign(p.lastR, { amt: 1, rise: 0, bury: undefined, fade: 0.7, hold: 6 }); r.worm.pose2 = null;
    P.worm.pose = Object.assign(p.lastP, { amt: 1, rise: 0, bury: undefined, fade: 0.7, hold: 6 }); P.worm.pose2 = null;
    this.amt = 0; P.dancing = false; P.mating = false; this.pair = null;
    r.courtCD = 300; r.courtWhy = 'you just mated'; r.scorned = false;
    const again = !!r.myMate; r.clutchesWith = (r.clutchesWith || 0) + 1;
    // Your mate from now on (purple on the map). You can have several: each
    // keeps watch over you or the eggs, and they never fight each other.
    r.myMate = true; P.mates = (P.mates || []).filter((m) => !m.removed && m !== r); P.mates.push(r);
    if (this.world.sfx) this.world.sfx.play('gulp', 0.4);
    if (r.sex === 'F') {
      // She goes off to lay the eggs.
      // A spot a little way off that she can swim straight to (no rock or water between).
      let s = { x: r.head.x, z: r.head.z };
      for (let k = 0; k < 16; k++) {
        const a = Math.random() * Math.PI * 2, dd = (60 + r.worm.len * 0.8) * (1 - k / 24);
        const x = r.head.x + Math.sin(a) * dd, z = r.head.z + Math.cos(a) * dd, info = surfaceInfo(x, z);
        const ring = r.R * 5 + 8;
        let roomy = true;
        for (let j = 0; j < 8 && roomy; j++) { const b = j / 8 * Math.PI * 2; if (surfaceInfo(x + Math.sin(b) * ring, z + Math.cos(b) * ring).rock) roomy = false; }
        if (!info.rock && roomy && info.depth > 2 + r.R * 2 && r.clearFar(a, dd)) { s = { x, z }; break; }
      }
      r.nest = s; r.father = (P.scars || []).length; r.fatherMut = ((m) => m.length ? m[Math.floor(Math.random() * m.length)] : null)([P.genes && P.genes.mut, r.genes && r.genes.mut].filter(Boolean)); r.setState('nest');   // either parent's mutation may pass on
      P.say(again ? `You mated with your mate again (clutch ${r.clutchesWith} together)! She swims off to lay her eggs nearby and guards them for 2 minutes.`
        : 'You mated! She swims off to lay her eggs in the sand nearby and guards them for 2 minutes (the egg mark on your map). After they hatch she stays by the nest, feeding and keeping watch. They\'re your young too. Worms pair for life: once they hatch, dance (K) by her to mate again.', 9);
    } else {
      // He stays with you, and drives off any other worm that comes near.
      r.setState('escort'); r.escortT = 0; r.flee = false;
      P.gravid = true; P.eggFather = (r.scars || []).length; P.eggFatherMut = r.genes ? r.genes.mut || null : null; P.eggFatherName = null; P.eggSire = r;
      P.say(again ? `You mated with your mate again (clutch ${r.clutchesWith} together)! Dive (Z) and press G to lay your eggs.`
        : 'You mated! He stays close and will drive off other worms. Worms pair for life: once these eggs hatch he\'ll court you again. Now dive (Z) and press G to lay your eggs deep in the sand.', 8);
    }
  }

  // G pressed (a female carrying eggs).
  layEggs() {
    const P = this.player;
    if (P.stage !== 'worm' || !P.worm) return;
    if (!P.gravid) { P.say(P.sex === 'F' ? 'You have no eggs to lay. Mate first: dance (K) near a male about your size.' : 'Only females lay eggs.', 4); return; }
    if (!P.deep) { P.say('Dive (Z) first: eggs are laid deep in the sand.', 3); return; }
    const w = P.worm;
    P.gravid = false;
    P.layingT = 7.5; P.speed = 0;   // you lie still while they come out
    const c = this.world.brood.layFrom(w, 'player');
    c.sire = P.eggSire || null; P.eggSire = null;
    c.father = P.eggFather || 0; c.co = P.eggFatherName || null; c.pmut = ((m) => m.length ? m[Math.floor(Math.random() * m.length)] : null)([P.genes && P.genes.mut, P.eggFatherMut].filter(Boolean));   // either parent's mutation may pass to your young (genes.js)
    P.say(`You hold still as ${c.n} eggs pour out of you near your tail, into a heap deep in the sand. Then guard them: stay within 300 m for 2 minutes until they hatch.`, 8);
  }

  // A male courting you (a female).
  updateSuitor(dt) {
    const P = this.player, mgr = this.rivals, pw = P.worm;
    if (!this.suitorR && this.second && !this.duel) { this.suitorR = this.second; this.second = null; }
    let r = this.suitorR;
    if (!r) {
      // Now and then a male about your size comes to court you.
      if (P.sex !== 'F' || !adult(pw.L) || this.pair || this.duel || mgr.engaged || P.gravid || (P.wormTime || 0) < 30) return;
      const mate = (P.mates || []).find((m) => m.sex === 'M' && m.state === 'escort' && this.mateReady(m));
      if (mate) { this.suitor(mate, false); return; }
      this.suitorT -= dt;
      if (this.suitorT > 0) return;
      this.suitorT = rnd(40, 90);
      const best = this.nearestFree() || this.newMale();
      if (best) this.suitor(best, false);
      return;
    }
    // Now and then a second male turns up while one is courting you.
    if (this.rivalComing && !this.second && !this.duel && P.sex === 'F') {
      this.secondT -= dt;
      if (this.secondT <= 0) {
        this.secondT = rnd(20, 40);
        const q = this.nearestFree() || this.newMale(true);
        if (q) { this.rivalComing = false; this.suitor(q, false); }
      }
    }
    // Both close to you: they fight it out.
    const s2 = this.second;
    if (s2 && (s2.removed || s2.state !== 'suitor')) this.second = null;
    else if (s2 && r && !r.removed && r.state === 'suitor') {
      const meet = pw.R * 2 + Math.max(r.R, s2.R) * 10 + 60;
      if (this.dist(r) < meet && this.dist(s2) < meet) { this.startDuel(r, s2); return; }
    }
    if (r.removed || r.state !== 'suitor') { this.suitorR = null; return; }   // any pose left eases out (see update)
    const d = this.dist(r), gap = (r.R + pw.R) * 2.6, near = d < gap * 2;
    r.courtT += dt;
    if (near) r.seenNear = true;
    // He dances once he's close.
    r.danceA = Math.max(0, Math.min(1, (r.danceA || 0) + (near ? dt * 0.8 : -dt)));
    // He turns to face you, except while you're circling him (looking him
    // over): then he holds still and lets you, and turns back once you straighten out.
    const a = Math.atan2(pw.head.x - r.head.x, pw.head.z - r.head.z);
    const da = r.lastA == null ? 0 : Math.atan2(Math.sin(a - r.lastA), Math.cos(a - r.lastA)); r.lastA = a;
    r.circRate = (r.circRate || 0) + (Math.abs(da) / Math.max(dt, 1e-3) - (r.circRate || 0)) * Math.min(1, dt * 3);
    r.holdFace = r.circRate > 0.06 && d < this.inspectRange(r) * 1.5;
    if (r.faceA == null) r.faceA = a;
    if (!r.holdFace) { const e = Math.atan2(Math.sin(a - r.faceA), Math.cos(a - r.faceA)); r.faceA += Math.max(-dt * 1.2, Math.min(dt * 1.2, e)); }
    const f = { x: Math.sin(r.faceA), z: Math.cos(r.faceA) };
    r.worm.pose = r.danceA > 0.001 ? { kind: 'dance', amt: r.danceA, t: this.t + 0.7, fx: f.x, fz: f.z } : null;
    const giveUp = (msg) => {
      r.danceA = 0; this.suitorR = null;
      if (r.myMate) { r.courtCD = 180; this.backToMate(r); P.say('Not now: your mate settles back to keeping you company. He\'ll ask again in a few minutes.', 4); return; }
      r.setState('roam'); r.cooldown = 120; r.courtCD = 300; r.courtWhy = 'you refused him'; P.say(msg, 4);
    };
    // You attack him: he won't fight back.
    const hit = r.bodyDist(pw.head.x, pw.head.z, 0).d < pw.R + 0.5 && P.speed > cruiseSpeed(pw.L) * 1.2 && !P.deep;
    if (hit || (P.air && r.bodyDist(pw.head.x, pw.head.z, 0).d < pw.R * 1.5)) {
      r.hp -= 12; r.flee = true; r.fleeFast = true;
      if (this.world.sfx) this.world.sfx.play('ram', 0.7);
      giveUp('You drive him off. He won\'t fight a female he\'s courting.');
      r.attackedByYou();
      return;
    }
    // You swim away from him: he gives up.
    if ((r.seenNear && d > 400 + pw.len * 2) || r.courtT > 300) { giveUp('He gives up and swims off.'); return; }
    // You dance back: yes.
    if (P.dancing && near && r.danceA > 0.5) { r.danceA = 0; this.startPair(r, true); }
  }

  // Looking a male over: swim a full circle round him (close, within a few
  // of your lengths) and you see what he's worth: his scars, his health.
  inspectRange(r) { return (r.R + this.player.worm.R) * 8 + 30; }
  inspectMales(dt) {
    const P = this.player, pw = P.worm;
    for (const r of this.rivals.list) {
      if (r.removed || r.remote || r.sex !== 'M' || r.child || r.myMate || r.evaluated || r.giant) continue;
      const d = this.dist(r), R = this.inspectRange(r);
      if (d > R * 1.5) { r.insSwept = 0; r.insA = null; continue; }
      if (d > R) continue;
      const a = Math.atan2(pw.head.x - r.head.x, pw.head.z - r.head.z);
      if (r.insA != null) { let da = a - r.insA; da = Math.atan2(Math.sin(da), Math.cos(da)); r.insSwept = (r.insSwept || 0) + da; }
      r.insA = a;
      if (Math.abs(r.insSwept || 0) < Math.PI * 2 * 0.9) continue;
      r.evaluated = true;
      const n = (r.scars || []).length;
      const fighter = n >= 5 ? 'a seasoned fighter' : n >= 3 ? 'a proven fighter' : n ? 'he has fought a little' : 'never tested in a fight';
      const health = r.hp >= 80 ? 'strong and healthy' : r.hp >= 50 ? 'a bit worn' : 'badly hurt';
      P.say(`You circle him and look him over: ${bodyLength(r.L)} m, ${n} scar${n === 1 ? '' : 's'} (${fighter}), ${health}. ${fatherText(n)}`, 8);
    }
  }
  // The same for male players near you (multiplayer): circle one to see his
  // scars and health (his game sends them).
  inspectPlayers() {
    const P = this.player, pw = P.worm, net = this.world.net;
    if (!net || !net.online) return;
    const ins = this.pIns || (this.pIns = new Map());
    for (const o of net.wormPlayers()) {
      if (o.sex !== 'M') continue;
      const e = ins.get(o.id) || { swept: 0, a: null, done: false };
      ins.set(o.id, e);
      e.o = o;
      const d = Math.hypot(o.head.x - pw.head.x, o.head.z - pw.head.z), R = (o.R + pw.R) * 8 + 30;
      if (d > R * 1.5) { e.swept = 0; e.a = null; continue; }
      if (d > R || e.done) continue;
      const a = Math.atan2(pw.head.x - o.head.x, pw.head.z - o.head.z);
      if (e.a != null) { let da = a - e.a; da = Math.atan2(Math.sin(da), Math.cos(da)); e.swept += da; }
      e.a = a;
      if (Math.abs(e.swept) < Math.PI * 2 * 0.9) continue;
      e.done = true;
      const n = (o.s.sc || []).length, hp = Number.isFinite(o.s.hp) ? o.s.hp : 100;
      const fighter = n >= 5 ? 'a seasoned fighter' : n >= 3 ? 'a proven fighter' : n ? 'he has fought a little' : 'never tested in a fight';
      const health = hp >= 80 ? 'strong and healthy' : hp >= 50 ? 'a bit worn' : 'badly hurt';
      P.say(`You circle ${o.name} and look him over: ${bodyLength(o.L)} m, ${n} scar${n === 1 ? '' : 's'} (${fighter}), ${health} (${hp}% health). ${fatherText(n)}`, 8);
    }
    for (const id of ins.keys()) if (!net.avatars.has(id)) ins.delete(id);
  }
  // A male player dancing for you, close enough to court you: { o, share, done }.
  playerSuitor() {
    const P = this.player, net = this.world.net;
    if (P.sex !== 'F' || !net || !net.online || !this.pIns) return null;
    let best = null, bd = Infinity;
    for (const e of this.pIns.values()) {
      const o = e.o; if (!o || !o.s.dn || !net.avatars.has(o.id)) continue;
      const d = Math.hypot(o.head.x - P.worm.head.x, o.head.z - P.worm.head.z);
      if (d < this.sees() + o.R * 8 && d < bd) { bd = d; best = { o, d, done: e.done, share: e.done ? 1 : Math.min(1, Math.abs(e.swept) / (Math.PI * 2 * 0.9)) }; }
    }
    return best;
  }
  // Circling progress, for the HUD (0 … 1).
  inspectShare(r) { return r.evaluated ? 1 : Math.min(1, Math.abs(r.insSwept || 0) / (Math.PI * 2 * 0.9)); }

  nearestFree() {
    let best = null, bd = Infinity;
    for (const q of this.rivals.list) {
      if (!this.eligibleMale(q)) continue;
      const d = this.dist(q);
      if (d < bd) { bd = d; best = q; }
    }
    return best;
  }

  // ---- two males fighting over you (a female)
  startDuel(a, b) {
    const P = this.player;
    for (const [x, o] of [[a, b], [b, a]]) {
      x.danceA = 0; x.duelFoe = o; x.setState('duel'); x.hp = Math.max(x.hp, 70);
    }
    this.duel = { a, b, t: 0 }; this.suitorR = null; this.second = null;
    if (this.world.sfx) this.world.sfx.play('roar', 0.9);
    P.say(`Two males are fighting over you (${bodyLength(a.L)} m and ${bodyLength(b.L)} m)! The winner will court you.`, 6);
  }
  duelHit(by, o) {
    const S = this.world.sfx, d = this.dist(o);
    if (S) S.play('ram', Math.max(0, Math.min(0.8, 1 - d / 1500)));
  }
  updateDuel(dt) {
    const D = this.duel, P = this.player;
    if (!D) return;
    D.t += dt;
    const { a, b } = D, aIn = !a.removed && a.state === 'duel', bIn = !b.removed && b.state === 'duel';
    let lose = null;
    if (!aIn || !bIn) lose = !aIn ? a : b;
    else if (a.hp < 35 || b.hp < 35 || D.t > 60) lose = a.hp < b.hp ? a : b;
    if (!lose) return;
    const win = lose === a ? b : a;
    this.duel = null;
    if (!lose.removed) { lose.duelFoe = null; lose.setState('roam'); lose.flee = true; lose.fleeFast = true; lose.cooldown = 120; lose.courtCD = 300; /* 5 minutes (user, 2026-12-16) */ lose.courtWhy = 'he lost the fight over you'; lose.hp = Math.max(lose.hp, 15); }
    if (win.removed || win.state !== 'duel') return;
    win.duelFoe = null; win.wonFight = true; win.setState('suitor'); win.courtT = 0; win.danceA = 0; win.seenNear = false;
    this.suitorR = win;
    P.say(`The ${bodyLength(win.L)} m male wins and drives his rival off. He turns back to court you: dance (K) to accept him.`, 6);
  }

  // ---- your mate: never turns on you, and keeps other worms away from you
  // (a male, staying near you) or from her eggs (a female, guarding them)
  updateMate(dt) {
    const P = this.player;
    P.mates = (P.mates || []).filter((m) => !m.removed);
    for (const m of P.mates) this.updateOneMate(m, dt);
  }
  updateOneMate(m, dt) {
    const P = this.player, mgr = this.rivals, pw = P.worm;
    this.growMate(m, dt);
    // A female mate never tags along with you: she belongs at her nest.
    if (m.state === 'escort' && m.sex === 'F') { if (m.clutch && !m.clutch.done) m.setState('guard'); else if (m.homeAt || m.lastNest) m.goHome(); else { m.homeAt = { x: m.head.x, z: m.head.z }; m.setState('home'); } return; }
    if (m.state === 'escort') {
      m.escortT = (m.escortT || 0) + dt;
      // Pairs are for life: he only goes his own way if you leave him far behind.
      if (this.dist(m) > 3000) { m.setState('roam'); m.cooldown = 60; m.myMate = false; P.mates = P.mates.filter((q) => q !== m); P.say('You left your mate far behind: he lost track of you and goes his own way.', 5); return; }
    }
    if (!['escort', 'guard', 'home', 'defend', 'feast'].includes(m.state)) return;
    // (feeding in your funnel, he still keeps watch)
    let home = m.state === 'defend' || m.state === 'feast' ? m.backTo : m.state;
    if (home === 'feast') home = m.feastFrom || (m.sex === 'F' ? 'home' : 'escort');
    // A female mate stays by her nest: the eggs while they last, then the spot they were laid.
    const c = home === 'guard' ? m.clutch : home === 'home' ? m.homeAt : null;
    const cx = c ? c.x : pw.head.x, cz = c ? c.z : pw.head.z;
    const rad = c ? (m.R * 5 + 8) * 3 + 60 : Math.max(150, pw.len * 5 + m.worm.len * 1.5);
    const fromHome = (q) => Math.hypot(q.head.x - cx, q.head.z - cz);
    // A male mate keeping you company looks out for you too (a rival fighting
    // you, a bit further off). A female mate minds only her nest: a worm
    // fighting you is your business unless it comes near her eggs.
    const nest = !!c, reachYou = nest ? 1 : 2;
    if (m.state === 'defend') {
      // A rival fighting you comes first.
      const e = mgr.engaged;
      if (e && e !== m.defFoe && !e.removed && fromHome(e) < rad * reachYou) { m.defFoe = e; e.defHits = 0; return; }
      const f = m.defFoe;
      if (f && !f.removed && this.accepted(f)) {
        m.defFoe = null; m.setState(home); m.hp = Math.max(m.hp, 60);
        P.say(`You're dancing with him: your mate backs off, and he won't attack your suitor while you dance with him.`, 5);
        return;
      }
      if (!f || f.removed || ['eaten', 'beaten'].includes(f.state) || (f.flee && f !== mgr.engaged) || fromHome(f) > rad * 2.5) {
        m.defFoe = null; m.setState(home); m.hp = Math.max(m.hp, 60);
      }
      return;
    }
    m.scanT = (m.scanT || 0) - dt;
    if (m.scanT > 0) return;
    m.scanT = 0.5;
    let foe = null, bd = Infinity;
    for (const q of mgr.list) {
      if (q === m || q.removed || q.child || q.myMate || ['eaten', 'beaten', 'court'].includes(q.state) || (q.flee && q !== mgr.engaged)) continue;
      if (q.L < m.L * 0.3) continue;   // too small to bother with
      if (this.accepted(q)) continue;   // you're dancing with him: your mate lets him be
      const d = fromHome(q), lim = q === mgr.engaged ? rad * reachYou : rad;
      if (d < lim && d < bd) { bd = d; foe = q; }
    }
    if (!foe) return;
    if (m.state === 'feast') m.feastFrom = home;
    m.defFoe = foe; m.backTo = home; m.guardR = rad + Math.hypot(cx - pw.head.x, cz - pw.head.z); m.setState('defend'); m.hp = Math.max(m.hp, 80); foe.defHits = 0;
    if (this.world.sfx) this.world.sfx.play('roar', Math.max(0.2, Math.min(0.8, 1 - this.dist(m) / 1500)));
    P.say(nest ? `Your mate charges at a ${bodyLength(foe.L)} m worm that came too close to her ${home === 'guard' ? 'eggs' : 'nest'}!` : `Your mate charges at ${foe === mgr.engaged ? 'the rival fighting you' : courting(foe) ? `the ${foe.sex === 'M' ? 'male' : 'female'} courting you` : `a ${bodyLength(foe.L)} m worm that came too close`}!${courting(foe) ? ' (Dance with him (K) if you want him: your mate backs off and won\'t attack him while you dance.)' : ''}`, 6);
  }
  // Your mate grows as you do: filtering plankton as it swims (a bit faster than
  // you'd get from the same sand, as it never stops to fight or explore).
  growMate(m, dt) {
    if (m.giant || m.worm.pose || (this.pair && this.pair.r === m)) return;
    const w = m.worm, f = food(w.head.x, w.head.z);
    const swim = Math.max(0.35, Math.min(1.5, m.speed / cruiseSpeed(m.L)));
    // Fallen well behind you (20 m or more shorter): it grows faster to catch
    // up, quietly: +100% at 20 m behind, +10% more per metre beyond, at most +300%.
    const pw = this.player.worm, gap = pw ? bodyLength(pw.L) - bodyLength(m.L) : 0;
    m.catchUp = gap >= 20 ? Math.min(4, 2 + (gap - 20) / 10) : 1;
    m.xp = (m.xp || 0) + f * 21 * Math.pow(m.L, 0.8) * swim * dt * foodK(w) * 1.3 * m.catchUp;
    if (m.xp < xpNeeded(m.L)) return;
    m.xp -= xpNeeded(m.L);
    const before = bodyLength(m.L);
    m.grow(nextL(m.L));
    const after = bodyLength(m.L);
    if (Math.floor(after / 10) > Math.floor(before / 10)) this.player.say(`Your mate has grown: ${after} m long now.`, 3);
  }

  // A partner you've chosen: you're dancing with him (he's courting you, or
  // watching your dance), or already mating. Your mates leave him be.
  accepted(q) {
    const P = this.player;
    return q !== this.rivals.engaged && ((this.pair && this.pair.r === q) || (P.dancing && (q === this.suitorR || q === this.target)));
  }

  defendHit(m, o) {
    const P = this.player, mgr = this.rivals, S = this.world.sfx;
    if (S) S.play('ram', Math.max(0, Math.min(0.8, 1 - this.dist(o) / 1500)));
    o.defHits = (o.defHits || 0) + 1;
    o.attackedByYou();   // (your mate's blows count as yours: no courting you for 5 minutes)
    if (o === mgr.engaged) return;   // fighting you: every blow counts toward your win
    if (o.hp < 70 || o.defHits >= 2) {
      // Driven off.
      if (this.suitorR === o) this.suitorR = null;
      if (this.second === o) this.second = null;
      if (this.duel && (this.duel.a === o || this.duel.b === o)) this.duel = null;
      o.duelFoe = null; o.setState('roam'); o.flee = true; o.fleeFast = true; o.fleeFar = (m.guardR || 300) * 1.6; o.cooldown = 120; o.hp = Math.max(o.hp, 20);
      P.say(`Your mate drives the ${bodyLength(o.L)} m worm away!`, 4);
    }
  }

  // ---- a rival male fighting you (a male) for a female
  startContest(f) {
    const P = this.player, mgr = this.rivals, pw = P.worm;
    let m = null, bd = Infinity;
    for (const q of mgr.list) {
      if (q.removed || q.sex !== 'M' || q.child || q.state !== 'roam' || !similar(q.L, pw.L) || q.myMate) continue;
      const d = this.dist(q);
      if (d < this.courtRange() && d < bd) { bd = d; m = q; }
    }
    if (!m) { const k = Math.min(400, this.courtRange()); m = mgr.spawn(k * 0.5, k, Math.max(ADULT_L, Math.round(pw.L * rnd(0.95, 1.2) * 10) / 10)); if (m) m.sex = 'M'; }
    if (!m) return false;
    mgr.engage(m);
    m.flee = false; m.lurkPit = null; m.cooldown = 0; m.path = null; m.bestD = Infinity; m.stuckT = 0; m.blockedT = 0; m.planT = 0;
    m.giveUpT = 200; m.setState('approach');
    f.setState('await'); f.contestWon = false;
    P.dancing = false;
    this.contest = { f, m, t: 0 };
    if (this.world.sfx) this.world.sfx.play('roar', 0.9);
    P.say(`Before she can answer, a rival male (M, ${bodyLength(m.L)} m) charges in to fight you for her! Beat him and she'll almost surely (95%) dance with you.`, 7);
    return true;
  }
  // Fighting another male player with a wild female near: she stops to watch,
  // and the winner has won her, as with a wild rival (user, 2026-12-26). She's
  // in one of the two games; if the other player wins, she's handed to him.
  updateWatching() {
    const P = this.player, net = this.world.net, pv = this.world.pvp, W = this.watching;
    if (!W && (!net || !net.online || performance.now() - (this.toldT || -1e9) < 30000)) return;   // (one is watching already, in his game)
    if (W) {
      const f = W.f, foe = pv.foes.get(W.id);
      if (f.removed || f.state !== 'await') { this.watching = null; return; }
      if (P.stage === 'worm' && !P.dead && foe && pv.t - Math.max(foe.lastHit, foe.attackedT) < 20) return;
      this.watching = null;   // nobody won
      f.setState('roam'); f.cooldown = 60;
      P.say('The fight stopped with no winner, so the female watching swims off.', 4);
      return;
    }
    if (P.sex !== 'M' || P.stage !== 'worm' || !P.worm || P.dead || !adult(P.worm.L) || this.contest || this.pair || this.ppair || !pv.fighting()) return;
    const o = net.wormPlayers().find((q) => { const e = pv.foes.get(q.id); return q.sex === 'M' && e && e.truce <= 0 && pv.t - Math.max(e.lastHit, e.attackedT) < 10; });
    if (!o) return;
    let f = null, bd = this.courtRange();
    for (const r of this.rivals.list) {
      if (r.removed || r.remote || r.child || r.giant || r.myMate || r.sex !== 'F' || r.state !== 'roam' || r.flee || r.ridden || r.trapped || r.courtCD > 0 || !adult(r.L) || !similar(r.L, P.worm.L)) continue;
      const d = this.dist(r);
      if (d < bd) { bd = d; f = r; }
    }
    if (!f) return;
    f.setState('await'); f.contestWon = false;
    this.watching = { f, id: o.id };
    net.sendTo(o.id, { k: 'femWatch' });
    P.say(`A female stops to watch you fight ${o.name}. Beat him and she'll almost surely (95%) dance with you.`, 5);
  }
  // The fight with player `id` is decided. Returns a line for the message ('' if no female was watching).
  playerFight(id, won) {
    const W = this.watching;
    if (!W || W.id !== id) return '';
    this.watching = null;
    const f = W.f;
    if (f.removed || f.state !== 'await') return '';
    if (won) { f.contestWon = true; f.t = 0; return ' She saw it all: dance for her now (K), 95% chance she says yes.'; }
    f.setState('roam'); f.courtCD = 300; f.cooldown = 60;
    // The winner's now, if he's about her size.
    const net = this.world.net, o = net && net.online && net.wormPlayers().find((q) => q.id === id);
    if (o && adult(o.L) && similar(o.L, f.L)) { f.courtCD = 0; this.rivals.give(net, f, id, true); return ' The female who was watching goes to him.'; }
    return ' The female who was watching swims off.';
  }
  // In the other player's game: a female there is watching the two of you.
  toldWatching(from) {
    const P = this.player, a = this.world.net.avatars.get(from);
    if (!a || P.sex !== 'M' || P.stage !== 'worm') return;
    this.toldT = performance.now();
    P.say(`A female stops to watch you fight ${a.name}. Beat him and she'll almost surely (95%) dance with you.`, 5);
  }
  // You beat him, and she's come over to your game.
  wonHer(f) {
    f.setState('await'); f.contestWon = true; f.t = 0; this.toldT = -1e9;
    this.player.say('The female who watched the fight saw you win: dance for her now (K), 95% chance she says yes.', 6);
  }
  updateContest(dt) {
    const C = this.contest, P = this.player, mgr = this.rivals;
    if (!C) return;
    C.t += dt;
    const { f, m } = C;
    if (f.removed || f.state !== 'await') { this.contest = null; return; }
    if (m.state === 'beaten' || m.hp <= 0) {
      this.contest = null;
      f.contestWon = true; f.t = 0;
      return;
    }
    if (C.lost || m.removed || mgr.engaged !== m || C.t > 240) {
      this.contest = null;
      f.setState('roam'); f.courtCD = 300; f.cooldown = 60;
      if (!C.lost) P.say('You didn\'t fight for her, so she has lost interest.', 5);
    }
  }

  // A line for the HUD.
  // ---- courting another player (multiplayer) ----
  // You both dance (K) close together, about the same size: you come face to
  // face and mate, as with a wild worm. The female's game sets the spiral
  // going and tells the male's (net.sendTo), so both draw the same one; each
  // game moves its own worm, and sees the other's pose over the network.
  findPlayer(dt) {
    const P = this.player, pw = P.worm, net = this.world.net;
    this.playerHint = null;
    if (!net || !net.online) return false;
    let best = null, bd = Infinity, why = null;
    for (const o of net.wormPlayers()) {
      if (o.sex === P.sex) continue;
      const d = Math.hypot(o.head.x - pw.head.x, o.head.z - pw.head.z);
      if (d > this.sees() + o.R * 8) continue;
      const he = o.sex === 'M' ? 'he' : 'she', him = o.sex === 'M' ? 'him' : 'her';
      if (!similar(pw.L, o.L)) { why = why || `${o.name} is too ${o.L > pw.L ? 'big' : 'small'} to mate with you: worms only mate with one about their size (at most a third longer).`; continue; }
      if (P.sex === 'F' && P.gravid) { why = why || `You're already carrying eggs: dive (Z) and press G to lay them before you mate with ${o.name}.`; continue; }
      if (o.sex === 'F' && o.s.gv) { why = why || `${o.name} is already carrying eggs: she has to lay them (dive, G) before she can mate again.`; continue; }
      if (!o.s.dn || o.s.mt) { why = why || `${o.name} is close enough to see you: ${he} has to dance too (K) for you to court ${him}.`; continue; }
      if (d < bd) { best = o; bd = d; }
    }
    this.playerHint = why;   // (shown by watch, if no wild worm answers either)
    if (!best) return false;
    this.target = null;
    this.ppair = { id: best.id, name: best.name, o: best, phase: 'answer', t: 0, close: 0, off: 0, scars: (best.s.sc || []).length };
    P.say(`${best.name} is dancing too! Keep dancing (K) and come face to face.`, 5);
    return true;
  }
  updatePlayerPair(dt) {
    const p = this.ppair, P = this.player, pw = P.worm, net = this.world.net;
    const o = net && net.online ? net.wormPlayers().find((q) => q.id === p.id) : null;
    if (o) p.o = o;
    p.t += dt;
    if (p.phase === 'answer') {
      if (!o) { this.ppair = null; P.say(`${p.name} is gone.`, 3); return; }
      if (!P.dancing) { this.ppair = null; return; }
      if (!o.s.dn) { p.off += dt; if (p.off > 1.5) { this.ppair = null; P.say(`${p.name} stopped dancing.`, 3); } return; }
      p.off = 0;
      const gap = (pw.R + o.R) * 2.4 + 1, d = Math.hypot(o.head.x - pw.head.x, o.head.z - pw.head.z);
      if (d > this.sees() + o.R * 12) { this.ppair = null; P.say(`${p.name} is too far away now.`, 3); return; }
      p.close = d < gap * 1.25 ? p.close + dt : Math.max(0, p.close - dt);
      if (P.sex === 'F' && p.close > 3) {
        // Face to face: start the spiral, and tell him where it is.
        const a = pw.head, b = o.head, C = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
        C.y = groundAt(C.x, C.z);
        const Lown = (w) => 0.8 * Math.round(0.6 * (w.spine.length - 1)) * w.len / (w.spine.length - 1);
        const m = { k: 'mate', cx: C.x, cy: C.y, cz: C.z, rr: (pw.R + o.R) * 0.6 + 0.05, Lsh: Math.min(Lown(pw), Lown(o.a.worm)), sc: (P.scars || []).length };
        m.rr0 = Math.max(m.rr, Math.hypot(a.x - b.x, a.z - b.z) / 2);
        const phi = Math.atan2(a.z - C.z, a.x - C.x);
        net.sendTo(p.id, Object.assign({}, m, { phi: phi + Math.PI }));
        this.twistWith(p, Object.assign(m, { phi }));
      }
      return;
    }
    // The spiral, as with a wild worm (see updatePair): only your own worm is
    // moved here; theirs comes over the network.
    const T = p.t, TW = 11, SINK = 5;
    const twist = smooth(Math.min(1, T / 2.5));
    const rise = T < TW ? 0.6 + 0.4 * smooth(Math.min(1, T / 6)) : 1 - smooth(Math.min(1, (T - TW) / SINK));
    const wind = smooth(Math.min(1, Math.max(0, (T - 2.5) / 3.5)));
    const spin = Math.max(0, T - 2.5) * 0.35 + (T > TW ? (T - TW) * 0.5 : 0);
    const me = { kind: 'mate', amt: twist, bury: 1, t: this.t, cx: p.C.x, cy: p.C.y, cz: p.C.z, rr: p.rr0 + (p.rr - p.rr0) * twist, rise, turns: 0.02 + 0.78 * wind, phi: p.phi, spin, Lsh: p.Lsh };
    p.last = me;
    if (twist < 1) { const f = this.face(pw.head, p.C); pw.pose = { kind: 'dance', amt: 1, bury: 1, t: this.t, fx: f.x, fz: f.z }; pw.pose2 = me; }
    else { pw.pose = me; pw.pose2 = null; }
    if (T > TW + SINK) this.finishPlayerPair();
  }
  twistWith(p, m) {
    const P = this.player;
    p.phase = 'twist'; p.t = 0;
    p.C = { x: m.cx, y: m.cy, z: m.cz }; p.rr = m.rr; p.rr0 = m.rr0; p.Lsh = m.Lsh; p.phi = m.phi;
    if (Number.isFinite(m.sc)) p.scars = m.sc;
    P.dancing = true; P.mating = true;
    P.say(`Face to face with ${p.name}, you rise and sway together, then wind round one another…`, 6);
  }
  finishPlayerPair() {
    const p = this.ppair, P = this.player, pw = P.worm;
    pw.pose = Object.assign(p.last, { amt: 1, rise: 0, bury: undefined, fade: 0.7, hold: 6 }); pw.pose2 = null;
    this.amt = 0; P.dancing = false; P.mating = false; this.ppair = null;
    if (this.world.sfx) this.world.sfx.play('gulp', 0.4);
    if (P.sex === 'F') {
      P.gravid = true; P.eggFather = p.scars || 0; P.eggFatherName = p.name || null;   // the young are his too (brood.js shares them)
      const gm = p.o && p.o.s && p.o.s.gn ? p.o.s.gn.m : null; P.eggFatherMut = ['black', 'rust', 'albino', 'camo'].includes(gm) ? gm : null;   // a friend's mutation can pass on too
      P.say(`You mated with ${p.name}! Now dive (Z) and press G to lay your eggs deep in the sand. They're ${p.name}'s young too: guard them together.`, 8);
    } else P.say(`You mated with ${p.name}! She'll lay your eggs deep in the sand: help her guard them. The young are yours too: if you die, you can carry on as one of them.`, 8);
  }
  // A message from another player's game.
  fromPlayer(from, m) {
    const P = this.player, net = this.world.net;
    if (m.k !== 'mate' || P.stage !== 'worm' || !P.worm || P.sex !== 'M') return;
    const nums = ['cx', 'cy', 'cz', 'rr', 'rr0', 'Lsh', 'phi'];
    if (!nums.every((k) => Number.isFinite(m[k]))) return;
    if (this.ppair && this.ppair.phase !== 'answer') return;
    const o = net.wormPlayers().find((q) => q.id === from);
    if (!o || !(P.dancing || (this.ppair && this.ppair.id === from))) return;
    if (this.pair) this.endPair();
    this.ppair = { id: from, name: o.name, o, phase: 'answer', t: 0, close: 0, off: 0, scars: m.sc || 0 };
    this.twistWith(this.ppair, m);
  }

  status() {
    const P = this.player;
    if (P.stage !== 'worm') return '';
    if (this.duel) return `<b style="color:#6fa8ff">Two males are fighting over you!</b> The winner will court you<br>`;
    if (this.contest) return `<b style="color:#ffb347">Fight the rival male for her!</b> Win, and she says yes 95% of the time<br>`;
    const won = this.rivals.list.find((r) => r.contestWon && r.state === 'await' && !r.removed);
    if (won && !P.dancing) return `<b style="color:#ffb3d9">She's waiting for you</b>: dance (K) near her, 95% chance of a yes<br>`;
    const sc = this.rivals.engaged;
    if (sc && sc.scorned) {
      const left = Math.ceil(15 - (sc.deepT || 0));
      const w = P.worm, thin = !P.deep && surfaceInfo(w.head.x, w.head.z).depth <= w.R * 2 + w.D + 1;
      return `<b style="color:#ff8a70">She's furious!</b> ${P.deep ? `Hiding deep: she forgets you in <b>${left} s</b>` : thin ? `The sand here is too thin to hide in: find deeper sand, then dive (Z) and stay down ${left} s` : `Dive (Z) and stay deep: she forgets you after ${left} s down`}<br>`;
    }
    const ps = !this.ppair && !this.pair && !P.dancing ? this.playerSuitor() : null;
    if (ps) {
      const n = (ps.o.s.sc || []).length, hp = Number.isFinite(ps.o.s.hp) ? ps.o.s.hp : 100;
      return `<b style="color:#6fa8ff">${esc(ps.o.name)} is dancing for you</b>, ${Math.round(ps.d)} m ${compass(ps.o.head.x - P.worm.head.x, ps.o.head.z - P.worm.head.z)}: K dance back · swim away to refuse<br>` +
        (ps.done ? `<span class="dim">His scars: <b style="color:#ffcf8a">${n}</b>, health ${hp}%. ${fatherText(n)}</span><br>`
          : `<span class="dim">Swim a full circle round him to look him over: ${Math.round(ps.share * 100)}%</span><br>`);
    }
    if (this.ppair) return this.ppair.phase === 'answer' ? `<b style="color:#ffb3d9">Courting ${esc(this.ppair.name)}</b>: you're both dancing. Keep dancing (K) and come face to face<br>` : `<b style="color:#ffb3d9">Mating with ${esc(this.ppair.name)}…</b><br>`;
    if (this.pair) return this.pair.phase === 'answer' ? `<b style="color:#ffb3d9">Courting</b>: ${this.word(this.pair.r)} dances back, keep dancing (K)<br>` : '<b style="color:#ffb3d9">Mating…</b><br>';
    if (this.suitorR) {
      const r = this.suitorR, h = P.worm.head, ns = (r.scars || []).length;
      if (r.myMate) return `<b style="color:#c89bff">Your mate is dancing for you</b>, ${Math.round(this.dist(r))} m ${compass(r.head.x - h.x, r.head.z - h.z)}: ${r.sex === 'F' ? 'she' : 'he'} wants another clutch · K dance back · swim off: not now<br>`;
      return `<b style="color:#6fa8ff">A male is courting you</b>, ${Math.round(this.dist(r))} m ${compass(r.head.x - h.x, r.head.z - h.z)}${r.isDeep ? ' (coming under the sand)' : ''}: K dance back · swim away or attack to refuse<br>` +
        (r.evaluated ? `<span class="dim">His scars: <b style="color:#ffcf8a">${ns}</b>. ${fatherText(ns)}</span><br>`
          : `<span class="dim">Swim a full circle round him to look him over: ${Math.round(this.inspectShare(r) * 100)}%</span><br>`);
    }
    if (P.dancing) {
      const t = this.target;
      const n = (P.scars || []).length;
      return `<b style="color:#ffb3d9">Dancing</b> (K to stop)${t ? (t.state === 'inspect' ? `: she's circling you, looking you over: ${Math.round(Math.min(1, Math.abs(t.insSwept || 0) / (Math.PI * 2 * 0.9)) * 100)}%` : `: a ${t.sex === 'F' ? 'female' : 'male'} is watching${t.watchT > 0 ? '…' : ''}`) : ''}<br>` +
        (this.territorial(t) ? `<span class="dim">Chance of a yes: ${Math.round(this.chance(t) * 100)}% (${t.sex === 'F' ? 'she' : 'he'}'s fighting you: ${P.sex === 'F' ? 15 : 5}%${n ? ` + ${n * 5}% for your ${n} scar${n > 1 ? 's' : ''}` : ', +5% for each scar'}${this.mutBonus() ? ', +10% for your mutation' : ''})</span><br>`
        : P.sex === 'F' ? '<span class="dim">Chance of a yes: 100% (a male never turns down a female who dances for him)</span><br>'
          : `<span class="dim">Chance of a yes: ${Math.round(this.chance(t) * 100)}%${t && t.contestWon ? ' (you won her in a fight)' : n ? ` (${n} scar${n > 1 ? 's' : ''}: +${n * 5}%)` : ' (each scar adds 5%)'}${this.mutBonus() ? ' (+10% for your mutation)' : ''}</span><br>`);
    }
    if (P.gravid) return '<b style="color:#ffb3d9">Carrying eggs</b>: dive (Z) and press G to lay them<br>';
    return '';
  }
}
