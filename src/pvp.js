// Fighting other players (multiplayer).
//
// The same blows as against a wild worm: ram another player's body with a
// fast head (Shift to surge for harder hits), clash heads, or burst up out of
// the sand into them. Each game watches its own worm's attacks: when yours
// lands, it tells the other player's game (net.sendTo), and that game takes
// the hit on its own worm. The bigger worm hits harder, as with wild worms.
//
// Drive another player's health to nothing and you win: +levels for you; they
// lose some growth and are knocked away, as when a wild rival beats you. Then
// the two of you can't hurt each other for a minute. Fights leave scars.
// Passive mode (O): you don't start fights with players, but you still hit
// back at one who has attacked you in the last 30 s.
import { cruiseSpeed, xpNeeded, xpForLevels, RIVAL_LEVELS } from './player.js';
import { groundAt } from './ecology.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rnd = (a, b) => a + Math.random() * (b - a);
const bearing = (x0, z0, x1, z1) => Math.atan2(x1 - x0, z1 - z0);
const angleTo = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const TRUCE = 60;          // seconds after a fight is won when the two can't hurt each other
const SELF_DEFENCE = 30;   // passive: you still hit back this long after being attacked
const FIGHT_OVER = 40;     // seconds without a blow before a fight is over (and scars settle)
const SLACK = 0.6;         // extra reach, metres: the other worm is drawn a moment late

export class PvP {
  constructor(world, player) {
    this.world = world; this.player = player;
    this.foes = new Map();   // id -> { hitCD, truce, attackedT, lastHit, log, name, breach }
  }
  get net() { return this.world.net; }
  foe(id, name) {
    let f = this.foes.get(id);
    if (!f) { f = { hitCD: 0, truce: 0, attackedT: -999, lastHit: -999, log: null, name, breach: -1 }; this.foes.set(id, f); }
    if (name) f.name = name;
    return f;
  }

  // In a fight with another player: a blow either way in the last 10 s.
  fighting() {
    for (const f of this.foes.values()) if (this.t - Math.max(f.lastHit, f.attackedT) < 10) return true;
    return false;
  }

  // How near your head is to another player's body: { d (gap, m), i, head (gap to their head) }.
  reach(o) {
    const h = this.player.worm.head, sp = o.a.worm.spine;
    let d = Infinity, i = 0;
    for (let k = 0; k < sp.length; k++) { const q = Math.hypot(sp[k].x - h.x, sp[k].z - h.z); if (q < d) { d = q; i = k; } }
    return { d: d - o.R, i, head: Math.hypot(o.head.x - h.x, o.head.z - h.z) - o.R - this.player.worm.R };
  }

  update(dt) {
    const P = this.player, net = this.net, pw = P.worm;
    this.t = (this.t || 0) + dt;
    for (const [id, f] of this.foes) {
      f.hitCD -= dt; f.truce -= dt;
      // A fight that's gone quiet is over: its blows leave scars.
      if (f.log && this.t - f.lastHit > FIGHT_OVER) this.settle(f);
      if (!f.log && f.truce <= 0 && this.t - f.attackedT > 120 && (!net || !net.avatars.has(id))) this.foes.delete(id);
    }
    if (!net || !net.online || P.stage !== 'worm' || !pw || P.dancing || P.mating || P.ridden || P.layingT > 0) return;
    const M = this.world.mating, pMax = cruiseSpeed(pw.L);
    for (const o of net.wormPlayers()) {
      if (o.s.mt || (M && M.ppair && M.ppair.id === o.id)) continue;   // mid-courtship: no fighting
      if (o.s.pz) continue;   // paused: they're away, and can't be hurt
      const f = this.foe(o.id, o.name);
      if (f.truce > 0 || f.hitCD > 0) continue;
      if (P.passive && this.t - f.attackedT > SELF_DEFENCE) continue;
      const r = this.reach(o), ratio = clamp(pw.L / o.L, 0.6, 1.6);
      const toThem = bearing(pw.head.x, pw.head.z, o.head.x, o.head.z);
      if (!P.deep && !P.air) {
        if (r.head < 0.25 + SLACK && P.speed > pMax * 0.6 && Math.abs(angleTo(P.yaw, toThem)) < 0.8) {
          // Heads meet: both bounce off, the smaller worse.
          f.hitCD = 0.8;
          this.send(o, f, 'clash', 6 * ratio, toThem, 3 + 0.4 * pw.L);
          this.take(o.id, 6 * clamp(o.L / pw.L, 0.6, 1.6), toThem + Math.PI, 3 + 0.4 * o.L, o.head.x, o.head.z, 'Heads clash!');
          this.burst(o.head.x, o.head.z, o.R);
        } else if (r.d < pw.R + 0.25 + SLACK && P.speed > pMax * 0.75) {
          f.hitCD = 1.0;
          const power = clamp(P.speed / pMax, 0.75, 1.8);
          this.send(o, f, 'ram', 10 * ratio * power, P.yaw, (3 + 0.5 * pw.L) * power);
          const sp = o.a.worm.spine[r.i]; this.burst(sp.x, sp.z, o.R * 1.5);
          P.say(power > 1.3 ? `You ram ${o.name} hard!` : `You ram ${o.name}. (Surge with Shift for harder hits.)`, 1.5);
          if (this.world.sfx) this.world.sfx.play('ram', Math.min(1, power / 1.3));
          P.speed *= 0.4;
        }
      } else if (P.air && f.breach !== P.breachId) {
        const gy = groundAt(pw.head.x, pw.head.z);
        if (r.d < pw.R * 1.5 + 0.3 + SLACK && pw.head.y > gy - pw.R * 1.2 && pw.head.y < gy + o.R * 3 + pw.R) {
          f.breach = P.breachId; f.hitCD = 1.0;
          this.send(o, f, 'burst', 24 * ratio, P.yaw, 4 + 0.5 * pw.L);
          this.burst(pw.head.x, pw.head.z, o.R * 2);
          P.say(`You burst up into ${o.name} from below!`, 2);
        }
      }
    }
  }

  // Your blow landed: their game takes it.
  send(o, f, kind, n, yaw, kick) {
    const h = this.player.worm.head;
    f.lastHit = this.t; if (!f.log) f.log = { taken: 0, hits: [] };
    this.net.sendTo(o.id, { k: 'hit', kind, n, yaw, kick, hx: h.x, hz: h.z });
  }

  // A blow on your worm, from player `id`.
  take(id, n, yaw, kick, hx, hz, text) {
    const P = this.player, pw = P.worm, f = this.foe(id);
    if (!pw || P.stage !== 'worm' || P.dead) return;
    n *= P.maxHp / 100 * (P.scarArmor ? P.scarArmor() : 1);   // as with wild worms: a hit costs the same share of anyone's health
    P.hp -= n;
    P.kickX = (P.kickX || 0) + Math.sin(yaw) * kick; P.kickZ = (P.kickZ || 0) + Math.cos(yaw) * kick;
    P.shake = Math.max(P.shake || 0, Math.min(1.5, 0.9 + (n / P.maxHp) * 3)); P.hitFrom = { x: hx, z: hz, t: 1.3 };
    f.lastHit = this.t;
    // Where it landed, for the scars.
    const L = f.log || (f.log = { taken: 0, hits: [] });
    L.taken += n;
    const sp = pw.spine; let bi = 0, bd = Infinity;
    for (let i = 0; i < sp.length; i++) { const d = Math.hypot(sp[i].x - hx, sp[i].z - hz); if (d < bd) { bd = d; bi = i; } }
    const a = sp[Math.max(0, bi - 1)], b = sp[Math.min(sp.length - 1, bi + 1)];
    const tx = a.x - b.x, tz = a.z - b.z, side = Math.sign(tx * (hz - sp[bi].z) - tz * (hx - sp[bi].x)) || 1;
    L.hits.push({ u: bi / (sp.length - 1), ang: side * rnd(0.2, 1.3), n });
    P.say(`${text} (−${Math.round(n)} health)`, 2);
    if (this.world.sfx) this.world.sfx.play('hit');
    this.burst(pw.head.x, pw.head.z, pw.R * 1.5);
    if (P.hp <= 0) this.beaten(id);
  }

  // Their game says one of your blows... or that you beat them.
  fromPlayer(id, m) {
    const P = this.player, f = this.foe(id), name = f.name || 'The other player';
    if (m.k === 'hit') {
      const nums = ['n', 'yaw', 'kick', 'hx', 'hz'];
      if (!nums.every((k) => Number.isFinite(m[k])) || P.stage !== 'worm' || !P.worm || P.dead || P.mating || P.paused || f.truce > 0) return;
      f.attackedT = this.t;
      if (m.kind === 'clash') f.hitCD = Math.max(f.hitCD, 0.8);   // (so you don't count the same clash twice)
      const text = m.kind === 'clash' ? `Heads clash with ${name}!` : m.kind === 'burst' ? `${name} bursts up into you from below!` : `${name} rams you!`;
      this.take(id, clamp(m.n, 0, 60), m.yaw, clamp(m.kick, 0, 400), m.hx, m.hz, text);
    } else if (m.k === 'fightSeen') {
      // Two male players fought, and this one lost to `win`: you (a female) saw it, if you were near.
      const w = this.net.avatars.get(m.win), l = this.net.avatars.get(id), M = this.world.mating;
      if (!w || !l || P.sex !== 'F' || P.stage !== 'worm' || !P.worm || P.dead || !M) return;
      const h = P.worm.head, d = Math.hypot(w.pos.x - h.x, w.pos.z - h.z);
      if (d > M.courtRange()) return;
      P.say(`${w.name} beat ${l.name} in a fight ${Math.round(d)} m from you! If you like the winner, dance (K) close to him.`, 7);
    } else if (m.k === 'beat') {
      // You won.
      f.truce = TRUCE;
      const P2 = this.player;
      if (P2.stage === 'worm' && P2.worm) P2.xp += xpForLevels(P2.worm.L, RIVAL_LEVELS);
      const sc = this.settle(f, true, true);
      const Ln = this.world.lands, land = Ln && Ln.takeFrom && m.land !== undefined ? Ln.takeFrom(m.land) : '';   // their land, now yours
      const M = this.world.mating, her = M && M.playerFight ? M.playerFight(id, true) : '';   // a female who watched
      P2.rewardNote = `You beat ${name}! +${RIVAL_LEVELS} levels.${land}${her} You can't hurt each other for a minute now.${sc ? ` Once you've healed, the fight will leave you ${sc === 1 ? 'a scar' : sc + ' scars'}.` : ''}`;
      P2.say(P2.rewardNote, 6);
    }
  }

  // Your health ran out: they win.
  beaten(id) {
    const P = this.player, f = this.foe(id), name = f.name || 'The other player';
    const loss = Math.min(P.xp, Math.round(xpNeeded(P.worm.L) * 0.25));
    P.xp -= loss; P.hp = P.maxHp * 0.3;
    const o = this.net && this.net.wormPlayers().find((q) => q.id === id);
    if (o) { const a = bearing(o.head.x, o.head.z, P.worm.head.x, P.worm.head.z); P.kickX = Math.sin(a) * (6 + P.worm.L); P.kickZ = Math.cos(a) * (6 + P.worm.L); }
    f.truce = TRUCE;
    const Ln = this.world.lands, lost = o && Ln && Ln.loseTo ? Ln.loseTo(id, o.head.x, o.head.z) : null;   // the land they're in, if it was yours
    if (this.net) this.net.sendTo(id, lost === null ? { k: 'beat' } : { k: 'beat', land: lost });
    const sc = this.settle(f, true);
    const M = this.world.mating, her = M && M.playerFight ? M.playerFight(id, false) : '';   // a female who watched
    // Two males: any female player near enough hears who won.
    if (o && P.sex === 'M' && o.sex === 'M') for (const q of this.net.wormPlayers()) if (q.sex === 'F') this.net.sendTo(q.id, { k: 'fightSeen', win: id });
    P.say(`${name} beat you (−${Math.round(loss)} growth)${lost === null ? '' : ` and took ${Ln.name(lost)} from you`}.${her} Swim away and recover: you can't hurt each other for a minute.${sc ? ` Once you've healed, the fight will leave you ${sc === 1 ? 'a scar' : sc + ' scars'}.` : ''}`, 6);
  }

  // The fight's over: its blows leave scars (how many, see addScars). Returns how many.
  // Only a win leaves scars (a lost or drawn fight's blows don't count).
  settle(f, quiet, won = false) {
    const log = f.log; f.log = null;
    if (!won || !log || !log.hits.length || !this.player.worm) return 0;
    const n = this.player.addScars(log);
    if (n && !quiet) this.player.say(`Your fight with ${f.name || 'the other player'} is over. Once you've healed, it will leave you ${n === 1 ? 'a scar' : n + ' scars'}.`, 5);
    return n;
  }

  burst(x, z, r) { if (this.world.rivals) this.world.rivals.burst(x, z, r, 25); }

  // A line for the HUD while a fight's on.
  status() {
    const net = this.net;
    if (!net || !net.online) return '';
    for (const [id, f] of this.foes) {
      if (f.truce > 0) return `<span class="dim">Truce with ${esc(f.name)}: ${Math.ceil(f.truce)} s</span><br>`;
      if (this.t - f.lastHit < 10 || this.t - f.attackedT < 10) {
        const o = net.wormPlayers().find((q) => q.id === id);
        const hp = o && Number.isFinite(o.s.hp) ? o.s.hp : null;
        return `<b style="color:#ff8a70">Fighting ${esc(f.name)}</b>${hp != null ? `: their health <b>${hp}%</b>` : ''}<br>`;
      }
    }
    return '';
  }
}
const esc = (s) => String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
