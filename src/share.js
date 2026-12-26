// Sharing the people of the desert in multiplayer (user, 2026-12-25): every
// player sees the same harvesters, patrols, sand folk and pits, and can
// attack them.
//
// The host's game runs all the harvesters (convoy.js), patrols (patrols.js)
// and sand folk (folk.js), round every player. Five times a second it sends
// each friend the ones near them, and their game draws those: real objects of
// the same classes with `.net` set, which follow what the host says instead of
// thinking for themselves. (The caves are worked out from the map, so everyone
// makes their own.)
//
// What you do to them happens in your own game at once, and the host is told:
// people swallowed ('ate'), a harvester rammed ('hvHit') or taken ('take'), a
// thumper smashed. What they do to you happens in your own game too: a gunman
// the host says is shooting at you fires real bullets in your game.
//
// Pits belong to the game whose worm dug them; everyone else has a copy.
// Riders on a worm are run by the game that runs that worm, and handed back
// to the host when they get off.
//
// Messages go through net.sendTo as { k: 'sh', a: <what>, ... }.
import * as THREE from 'three';
import { warnNear } from './gulp.js';
import { r2 } from './util.js';

const EVERY = 0.2;
const PEOPLE = 1300, PATROLS = 2000, THUMPERS = 3500, CONVOYS = 4500, PITS = 6000, FLIGHTS = 4500;
const num = (...a) => a.every(Number.isFinite);
const plain = (s) => String(s || '').replace(/[<>&]/g, '').slice(0, 300);

export class Share {
  constructor(world, player, net) {
    this.world = world; this.player = player; this.net = net;
    this.guest = false;            // the host's desert is drawn here
    this.sendT = 0; this.tick = 0; this.n = 0;
    this.base = Math.random().toString(36).slice(2, 8);
    this.gone = new Map();         // uid -> when you took it (old lists may still have it)
    this.foes = new Map();         // other players as threats: id -> object
    this.had = {};                 // what was sent last time (so an empty list is sent once or twice, then no more)
    this.quicks = new Map(); this.wild = new Map();   // from each friend: quicksand over their worms' mouths; worms people can feel
  }
  get hosting() { return this.net.mode === 'host'; }
  get online() { return !!this.net.mode; }
  get me() { return this.hosting ? 'host' : this.net.myId || (this.net.peer && this.net.peer.id) || 'me'; }
  uid(o) { return o.uid || (o.uid = this.base + ':' + ++this.n); }

  // ---- the other players
  // Where each of them is, whatever stage they're at.
  points() {
    const out = [];
    if (this.online) for (const [id, a] of this.net.avatars) if (a.s) out.push({ id, a, s: a.s, x: a.s.h ? a.s.h[0] : a.s.x, z: a.s.h ? a.s.h[2] : a.s.z });
    return out;
  }
  // Those who are worms and there to be seen (not paused).
  worms() { return this.online ? this.net.wormPlayers().filter((o) => !o.s.pz) : []; }
  // Another player the way convoy.js and folk.js look at a worm (its pos, vel, radius; stage, worm, deep).
  // Their own game takes the damage.
  foe(id) {
    let f = this.foes.get(id);
    if (!f) {
      const net = this.net, av = () => net.avatars.get(id), wm = () => { const a = av(); return a && a.s && a.s.st === 'worm' && !a.s.pz ? a.worm : null; };
      const zero = new THREE.Vector3();
      f = {
        netId: id, damage() {},
        get stage() { return wm() ? 'worm' : 'none'; }, get worm() { return wm(); },
        get deep() { const a = av(); return !!(a && a.s && a.s.dp); }, get air() { const a = av(); return !!(a && a.s && a.s.ar); },
        get pos() { const w = wm(); return w ? w.head : zero; }, get vel() { const a = av(); return a ? a.vel : zero; },
        get head() { return this.pos; }, get R() { const w = wm(); return w ? w.R : 1; },
        get radius() { const w = wm(); return w ? w.R * 2 + 1 : 0; },
        get alive() { const w = wm(), a = av(); return !!(w && w.L >= 15 && !(a.s.cv ?? a.s.dp)); },
      };
      this.foes.set(id, f);
    }
    return f;
  }
  // The player a message means: you, or another.
  target(id) { return id === this.me ? this.player : typeof id === 'string' && this.net.avatars.has(id) ? this.foe(id) : null; }

  // ---- sending
  send(id, m) { m.k = 'sh'; this.net.sendTo(id, m); }
  all(m) { if (this.online) for (const id of this.net.avatars.keys()) this.send(id, m); }
  toHost(m) { if (this.guest) this.send('host', m); }
  tell(id, text, t = 4) { this.send(id, { a: 'say', text, t }); }

  // Something of the host's that a worm of yours has swallowed (or smashed).
  ate(o) {
    if (!o || !o.net) return;
    this.gone.set(o.uid, performance.now());
    this.toHost({ a: 'ate', u: o.uid });
  }
  warn(x, z, r, len) { if (this.guest) this.toHost({ a: 'warn', x, z, r, len }); }
  // A harvester lost here (convoy.js lose): the others are told.
  convoyLost(c, w, opts) {
    if (!this.online || this.quiet) return;
    const h = (w && w.head) || c.hvPos, m = { id: c.id, x: h.x, y: h.y, z: h.z, R: (w && w.R) || 5, o: opts ? { blast: opts.blast || 0, reach: opts.reach } : null };
    if (c.net) this.toHost({ a: 'take', ...m });
    else if (this.hosting) this.all({ a: 'lost', by: this.by || '', ...m });
  }

  step(dt) {
    const W = this.world, now = performance.now();
    // Other players count as threats, like you.
    for (const [id, f] of this.foes) if (!this.net.avatars.has(id)) { this.foes.delete(id); W.threats.splice(W.threats.indexOf(f), 1); this.quicks.delete(id); this.wild.delete(id); W.pits.netDrop(id); W.convoys.netFlights(id, []); W.folk.netSeePeople([], id); }   // (their riders go with them)
    for (const id of this.net.avatars.keys()) if (!this.foes.has(id)) W.threats.push(this.foe(id));
    if ((this.sendT -= dt) > 0) return;
    this.sendT = EVERY; this.tick++;
    for (const [u, t] of this.gone) if (now - t > 5000) this.gone.delete(u);
    const pts = this.points(), slow = this.tick % 5 === 0;
    if (this.hosting) for (const p of pts) {
      this.send(p.id, {
        a: 'w', p: W.patrols.netList(p.x, p.z, PATROLS), f: W.folk.netPeople(p.x, p.z, PEOPLE, p.id), t: W.folk.netThumpers(p.x, p.z, THUMPERS),
        c: W.convoys.netList(p.x, p.z, slow ? Infinity : CONVOYS), ci: W.convoys.list.map((c) => c.id),
      });
    }
    const mine = this.guest ? W.folk.netPeople(0, 0, Infinity) : [];   // riders on your worms
    const quick = (W.quick || []).map((q) => [r2(q.x), r2(q.z), r2(q.r)]), wild = [];
    if (this.guest && this.tick % 3 === 0 && W.rivals) for (const r of W.rivals.list) if (!r.removed && !r.remote && r.state !== 'eaten' && wild.length < 24) wild.push([r2(r.head.x), r2(r.head.z), r2(r.worm.len), r.isDeep ? 1 : 0]);
    for (const p of pts) {
      this.some(p.id, 'pp', mine);
      this.some(p.id, 'fl', W.convoys.netFlightList(p.x, p.z, FLIGHTS));
      if (this.tick % 2 === 0) this.some(p.id, 'pits', W.pits.netList(p.x, p.z, PITS));
    }
    if (this.guest) {
      this.some('host', 'quick', quick);
      if (this.tick % 3 === 0) this.some('host', 'wild', wild);
    }
    W.pits.netGrazed((id, m) => this.send(id, m));
    if (this.guest) W.folk.netGiveBack((m) => this.toHost(m));
  }
  // A list, while there's something in it (and empty a few times after, so it's cleared at the other end).
  some(id, a, l) {
    const k = id + a;
    if (l.length) this.had[k] = 4; else if (!(this.had[k] > 0)) return; else this.had[k]--;
    this.send(id, { a, l });
  }

  // ---- receiving
  from(id, m) {
    const W = this.world, P = this.player, host = id === 'host' && !this.hosting;
    switch (m.a) {
      case 'w':
        if (!host) return;
        if (!this.guest) this.enter();
        if (Array.isArray(m.p)) W.patrols.netSee(m.p);
        if (Array.isArray(m.f)) W.folk.netSeePeople(m.f, id);
        if (Array.isArray(m.t)) W.folk.netSeeThumpers(m.t);
        if (Array.isArray(m.c) && Array.isArray(m.ci)) W.convoys.netSee(m.c, m.ci);
        break;
      case 'pp': if (Array.isArray(m.l) && !host) W.folk.netSeePeople(m.l, id); break;
      case 'fl': if (Array.isArray(m.l)) W.convoys.netFlights(id, m.l); break;
      case 'pits': if (Array.isArray(m.l)) W.pits.netSee(id, m.l); break;
      case 'graze': W.pits.netGraze(m.u, m.s, m.t); break;
      case 'fill': W.pits.netFill(m.u); break;
      case 'pitWin':
        if (P.worm) { P.wreckedHarvester(); P.rewardNote = 'Your sinkhole swallowed the harvester! Its spice spills down to you: +8 levels.'; P.say(P.rewardNote, 7); }
        break;
      case 'say': P.say(plain(m.text), Math.min(8, +m.t || 4)); break;
      // From the host: what's coming at you.
      case 'rumble': if (host) W.patrols.rumble(null, +m.d || 300); break;
      case 'backup': if (host && m.n > 0) W.convoys.callBackup(Math.min(4, Math.floor(m.n))); break;
      case 'spear': if (host) W.folk.spearHit(null); break;
      case 'rocket':
        if (host && [m.p, m.d, m.b].every((v) => Array.isArray(v) && num(...v) && v.length === 3) && num(m.g))
          W.patrols.launchRocket(new THREE.Vector3(...m.p), new THREE.Vector3(...m.d), m.g, new THREE.Vector3(...m.b), m.to === this.me ? null : m.to);
        break;
      case 'charge': if (host && num(m.x, m.z)) W.patrols.plantCharge(m.x, m.z, m.u); break;
      case 'boom': W.patrols.netBoom(m.u); break;
      case 'lost': {
        if (!host || !num(m.x, m.y, m.z, m.R)) return;
        const c = W.convoys.list.find((q) => q.net && q.id === m.id);
        if (!c || c.lost) return;
        this.lose(c, m);
        if (m.by === this.me) P.wreckedHarvester();
        break;
      }
      // To the host: what a friend did.
      case 'ate': if (this.hosting && !W.folk.netAte(m.u, this.foe(id))) W.patrols.netAte(m.u); break;
      case 'warn': if (this.hosting && num(m.x, m.z, m.r, m.len)) warnNear(W, m.x, m.z, Math.min(m.r, 1500), m.len); break;
      case 'quick': if (Array.isArray(m.l)) { this.quicks.set(id, m.l.filter((q) => Array.isArray(q) && num(...q)).slice(0, 12).map(([x, z, r]) => ({ x, z, r }))); W.quickNet = [...this.quicks.values()].flat(); } break;
      case 'wild': if (Array.isArray(m.l)) this.wild.set(id, m.l.filter((q) => Array.isArray(q) && num(...q)).slice(0, 24)); break;
      case 'mount': if (this.hosting) W.folk.netMounted(m.t, m.h, m.g); break;
      case 'scatter': if (this.hosting) W.folk.netScatter(m.t, this.foe(id)); break;
      case 'back': if (this.hosting && Array.isArray(m.p)) W.folk.netBack(m.p, m.fl, this.foe(id)); break;
      case 'hvHit': {
        const c = this.hosting && num(m.d) && W.convoys.list.find((q) => q.id === m.id);
        if (!c || c.lost || c.attached) return;
        c.hvHp -= Math.max(0, m.d); c.jolt = Math.min(3, c.jolt + 1 + m.d / 25);
        if (c.hvHp <= 0) { this.by = id; c.lose(this.foe(id), { blast: m.l ? 1.6 : 1.1, reach: m.l ? this.foe(id).R * 1.6 + 3 : 0 }); this.by = ''; c.explode(); }
        break;
      }
      case 'take': {
        const c = this.hosting && num(m.x, m.y, m.z, m.R) && W.convoys.list.find((q) => q.id === m.id);
        if (!c || c.lost || c.attached) return;
        this.lose(c, m);
        for (const o of this.net.avatars.keys()) if (o !== id) this.send(o, { a: 'lost', by: '', id: m.id, x: m.x, y: m.y, z: m.z, R: m.R, o: m.o });
        break;
      }
    }
  }
  lose(c, m) {
    this.quiet = true;
    c.lose({ head: new THREE.Vector3(m.x, m.y, m.z), R: m.R, vel: new THREE.Vector3() }, m.o ? { blast: +m.o.blast || 0, reach: num(m.o.reach) ? m.o.reach : undefined } : undefined);
    if (m.o && m.o.blast >= 1) c.explode();
    this.quiet = false;
  }

  // The host's desert takes over from yours…
  enter() {
    const W = this.world;
    this.guest = true;
    W.convoys.netReset(); W.patrols.netReset(); W.folk.netReset();
  }
  // …and yours comes back when you leave.
  left() {
    const W = this.world, was = this.guest;
    this.guest = false;
    for (const [id, f] of this.foes) { const i = W.threats.indexOf(f); if (i >= 0) W.threats.splice(i, 1); W.pits.netDrop(id); W.convoys.netFlights(id, []); }
    this.foes.clear(); this.quicks.clear(); this.wild.clear(); this.gone.clear(); this.had = {}; W.quickNet = null;
    if (was) { W.convoys.netReset(); W.patrols.netReset(); W.folk.netReset(); }
    else W.folk.netDropPuppets();
  }
}

// Follow a position heard five times a second: carried on at its speed, eased in.
// o: what moves (x, y, z); n: { x, y, z, vx, vy, vz, t }.
export function glide(o, n, dt, k = 8) {
  const age = Math.min(0.4, performance.now() / 1000 - n.t), e = 1 - Math.exp(-k * dt);
  const tx = n.x + n.vx * age, ty = n.y + n.vy * age, tz = n.z + n.vz * age;
  if (Math.abs(tx - o.x) + Math.abs(tz - o.z) > 150) { o.x = tx; o.y = ty; o.z = tz; return; }   // a jump
  o.x += (tx - o.x) * e; o.y += (ty - o.y) * e; o.z += (tz - o.z) * e;
}
// The next position heard: keeps the speed between it and the last one.
export function heard(old, x, y, z) {
  const t = performance.now() / 1000, n = { x, y, z, vx: 0, vy: 0, vz: 0, t };
  if (old) {
    const d = Math.max(0.08, t - old.t);
    if (d < 1.5) { n.vx = (x - old.x) / d; n.vy = (y - old.y) / d; n.vz = (z - old.z) / d; }
    if (Math.hypot(n.vx, n.vz) > 250) n.vx = n.vy = n.vz = 0;
  }
  return n;
}
