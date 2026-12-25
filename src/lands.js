// Ruling the desert (user, 2026-12-25; hexagons and players' lands 2026-12-26).
// The desert is split into hexagonal lands, each about 2.3 km across. A wild
// worm holds each one (a gold crown on the map): beat or eat it and the land is
// yours, and you grow 10% faster there. Now and then a challenger comes for one
// of your lands: drive it off in time or the land is lost. Hold enough lands
// and beat the three biggest giants, and you rule the desert.
// With friends online, each player's lands show on everyone's map. A land a
// player holds can only be won from that player: beat them (pvp.js) and you
// take one land, the one you're in if it's theirs, or else their nearest.
import { surfaceInfo, HALF } from './terrain.js';
import { bodyLength, cruiseSpeed } from './player.js';

const S = 1350, W = Math.sqrt(3) * S;   // centre to corner, and flat side to flat side (m)
const COLS = 21, ROWS = 24;            // odd rows sit half a hexagon to the right
const GOAL = 12;                       // lands to hold
const GREAT = [80, 66, 54];            // the three biggest giants (their widths in worms.js)
const FIRST = ['Red', 'Silent', 'Burning', 'Hollow', 'Golden', 'Broken', 'Endless', 'Windy', 'Amber', 'Lost', 'Pale', 'Shifting',
  'Copper', 'Whispering', 'Sunken', 'Bitter', 'Glass', 'Thirsty', 'Black', 'Distant', 'Restless', 'Buried', 'Scorched', 'Singing'];
const SECOND = ['Basin', 'Dunes', 'Flats', 'Reach', 'Hills', 'Expanse', 'Drift', 'Waste', 'Terrace', 'Ridge', 'Sands', 'Sweep', 'Plain', 'Crest',
  'Bowl', 'March', 'Furrow', 'Slope', 'Stretch', 'Shelf', 'Verge'];
const PLAYER_TINTS = ['90, 150, 255', '255, 110, 200', '255, 170, 60', '180, 110, 255', '80, 220, 220'];
const esc = (t) => String(t || '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const centre = (k) => { const r = Math.floor(k / COLS), c = k % COLS; return { x: -HALF + (c + (r & 1) / 2) * W, z: -HALF + r * 1.5 * S }; };
const valid = (k) => Number.isInteger(k) && k >= 0 && k < COLS * ROWS;
const rnd = (a, b) => a + Math.random() * (b - a);
const compass = (dx, dz) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360 / 45) % 8];
const far = (d) => (d >= 1000 ? (d / 1000).toFixed(1) + ' km' : Math.round(d) + ' m');

export class Lands {
  constructor(world, player) {
    this.world = world; this.player = player;
    this.holder = null; this.stake = null; this.inv = null;   // stake: the land that beating the holder wins you
    this.t = 0; this.invT = rnd(420, 600);
    this.others = new Map();   // online: player id -> the lands they hold
    this.tellT = 0; this.told = '';
  }
  // Which land a spot is in: the nearest hexagon's centre.
  at(x, z) {
    const r0 = Math.round((z + HALF) / (1.5 * S));
    let best = 0, bd = Infinity;
    for (let r = Math.max(0, r0 - 1); r <= Math.min(ROWS - 1, r0 + 1); r++) {
      const c = Math.max(0, Math.min(COLS - 1, Math.round((x + HALF) / W - (r & 1) / 2))), k = r * COLS + c, m = centre(k), d = Math.hypot(m.x - x, m.z - z);
      if (d < bd) { bd = d; best = k; }
    }
    return best;
  }
  name(k) { const n = (k * 185) % (COLS * ROWS), F = FIRST.length; return `the ${FIRST[n % F]} ${SECOND[Math.floor(n / F)]}`; }
  // What you hold, kept on the player so it goes in the save.
  get data() {
    const P = this.player, d = P.lands;
    if (d && Array.isArray(d.own) && Array.isArray(d.giants)) {
      if (d.v !== 2) {
        // Saved when the lands were 64 big squares: each becomes the hexagon in its middle.
        const q = (HALF * 2) / 8;
        d.own = [...new Set(d.own.map((k) => this.at((k % 8 + 0.5) * q - HALF, (Math.floor(k / 8) + 0.5) * q - HALF)))];
        d.v = 2;
      }
      return d;
    }
    return (P.lands = { v: 2, own: [], giants: [], ruler: false });
  }
  get online() { return !!(this.world.net && this.world.net.online); }
  get guest() { return this.online && this.world.net.mode === 'guest'; }
  get on() { const P = this.player; return P.stage === 'worm' && !!P.worm && !P.dead; }
  mine(k) { return this.data.own.includes(k); }
  boost() { return this.on && this.data.own.length && this.mine(this.at(this.player.x, this.player.z)) ? 1.1 : 1; }

  // ---- online: whose land is whose
  // Another player holding this land: { id, name }, or null.
  theirs(k) {
    if (!this.online) return null;
    for (const [id, own] of this.others) { const a = this.world.net.avatars.get(id); if (a && own.has(k)) return { id, name: a.name }; }
    return null;
  }
  fromPlayer(id, m) { if (Array.isArray(m.own)) this.others.set(id, new Set(m.own.slice(0, COLS * ROWS).filter(valid))); }
  // Tell the others what you hold: whenever it changes or someone joins, and now and then anyway.
  tell(dt) {
    const net = this.world.net;
    if (!this.online) { if (this.others.size) this.others.clear(); this.told = ''; return; }
    for (const id of this.others.keys()) if (!net.avatars.has(id)) this.others.delete(id);
    const own = this.data.own, now = own.join() + '|' + [...net.avatars.keys()].join();
    if ((this.tellT -= dt) > 0 && now === this.told) return;
    this.tellT = 10; this.told = now;
    for (const id of net.avatars.keys()) net.sendTo(id, { k: 'lands', own });
  }
  // Another player beat you: they take the land they're in if it's yours, or else
  // your nearest one to them (not one they hold too). Returns it, or null.
  loseTo(id, x, z) {
    const has = this.others.get(id), can = this.data.own.filter((k) => !has || !has.has(k)), here = this.at(x, z);
    let best = null, bd = Infinity;
    for (const k of can) { const c = centre(k), d = k === here ? -1 : Math.hypot(c.x - x, c.z - z); if (d < bd) { bd = d; best = k; } }
    if (best !== null) { this.drop(best); if (this.inv && this.inv.k === best) this.endInvasion(); }
    return best;
  }
  // You beat another player, and this land of theirs is yours: in words.
  takeFrom(k) {
    if (!valid(k) || this.mine(k)) return '';
    return this.claim(k) + this.crowned();
  }
  claim(k) {
    const D = this.data, P = this.player, st = P.stats || (P.stats = {});
    D.own.push(k); st.lands = Math.max(st.lands || 0, D.own.length);
    return ` ${this.cap(k)} is yours now: you grow 10% faster there (${D.own.length} land${D.own.length > 1 ? 's' : ''}).`;
  }

  free(k) { return !this.mine(k) && !this.theirs(k); }
  // The land a fight with this worm is over: the one it's in, or else the one you're in.
  over(r) {
    const h = this.player.worm.head, a = this.at(r.head.x, r.head.z), b = this.at(h.x, h.z);
    return this.free(a) ? a : this.free(b) ? b : null;
  }

  update(dt) {
    this.tell(dt);
    if (!this.on) { this.holder = null; this.inv = null; return; }
    if (!this.guest) this.invasion(dt); else this.inv = null;
    if ((this.t -= dt) > 0) return;
    this.t = 1;
    const P = this.player, R = this.world.rivals, h = P.worm.head, k = this.at(h.x, h.z), e = R.engaged;
    const ok = (r) => r && !r.removed && !r.remote && !r.child && !r.myMate && !['beaten', 'eaten'].includes(r.state);
    // In a fight, the land it's over is settled at the start, wherever the fight drifts to.
    if (ok(e)) { if (this.holder !== e) { this.holder = e; this.stake = this.over(e); } return; }
    if (!this.free(k)) { this.holder = null; return; }
    if (ok(this.holder) && this.stake === k && !this.holder.flee && Math.hypot(this.holder.head.x - h.x, this.holder.head.z - h.z) < 5000) return;
    // Held by a worm near your size: the nearest in this land, or if there's none, the nearest about.
    this.holder = null; this.stake = k;
    let bd = Infinity;
    for (const r of R.list) {
      if (!ok(r) || r.giant || r.flee || r.L < P.worm.L * 0.72 || r.L > P.worm.L * 1.6) continue;
      const q = Math.hypot(r.head.x - h.x, r.head.z - h.z), d = q + (this.at(r.head.x, r.head.z) === k ? 0 : 10000);
      if (q < 4500 && d < bd) { bd = d; this.holder = r; }
    }
  }

  invasion(dt) {
    const P = this.player, R = this.world.rivals, h = P.worm.head, D = this.data, I = this.inv;
    if (!I) {
      if (!D.own.length || P.passive) return;
      if ((this.invT -= dt) > 0) return;
      this.invT = 30;
      if (R.engaged || P.ridden || P.gulped || P.hp < P.maxHp * 0.5) return;
      const near = D.own.map((k) => ({ k, ...centre(k) })).filter((l) => Math.hypot(l.x - h.x, l.z - h.z) < 9000);
      if (!near.length) return;
      const l = near[Math.floor(Math.random() * near.length)], need = P.worm.R * 3 + 4;
      for (let t = 0; t < 60; t++) {
        const a = rnd(0, Math.PI * 2), q = rnd(0, 1.5 * S), x = l.x + Math.sin(a) * q, z = l.z + Math.cos(a) * q;   // in the land, or just outside
        if (Math.max(Math.abs(x), Math.abs(z)) > HALF - 300) continue;
        const s = surfaceInfo(x, z), d = Math.hypot(x - h.x, z - h.z);
        if (s.rock || s.depth < need || d < 1400) continue;
        this.inv = { k: l.k, x, z, r: null, left: 120 + (d / cruiseSpeed(P.worm.L)) * 1.6 };
        P.say(`A challenger has come for ${this.name(l.k)}, your land: ${far(d)} ${compass(x - h.x, z - h.z)} (red on the map). Get there and drive the challenger off, or the land is lost.`, 9);
        if (this.world.sfx) this.world.sfx.play('roar', 0.6);
        return;
      }
      return;
    }
    if (P.passive) { this.inv = null; this.invT = rnd(420, 600); return; }
    if (I.r && I.r.removed) I.r = null;
    if (I.r) { I.x = I.r.head.x; I.z = I.r.head.z; }
    // Outgrown while it waited: it thinks better of it.
    if (I.r && I.r.myMate) { this.endInvasion(); return; }
    if (I.r && I.r.flee) { P.say(`The challenger sees your size and slinks away. ${this.cap(I.k)} is still yours.`, 5); this.endInvasion(); return; }
    const d = Math.hypot(I.x - h.x, I.z - h.z);
    if (I.r && R.engaged === I.r) return;   // it's on you: the fight decides
    I.left -= dt;
    if (I.left <= 0) { const k = I.k; this.drop(k); this.endInvasion(); P.say(`You didn't come: the challenger took ${this.name(k)}. Beat the worm that holds it to win it back.`, 7); return; }
    I.callT = (I.callT || 0) - dt;
    if (d < 1500 && !R.engaged && !P.ridden && !P.gulped && I.callT <= 0) {
      I.callT = 15;
      if (!I.r && R.spawnInvader) I.r = R.spawnInvader(I.x, I.z);
      if (I.r && ['roam', 'victor'].includes(I.r.state)) { I.r.notice(); if (R.engaged === I.r) P.say(`The challenger for ${this.name(I.k)} is coming at you: ${bodyLength(I.r.L)} m long. Win this fight to keep your land!`, 6); }
    }
  }
  endInvasion() { this.inv = null; this.invT = rnd(420, 660); }
  cap(k) { const n = this.name(k); return n[0].toUpperCase() + n.slice(1); }
  drop(k) { const D = this.data; D.own = D.own.filter((o) => o !== k); }

  // You beat (or ate) a worm: what it wins you, in words ('' if nothing).
  onWin(r) {
    if (!this.on || !r) return '';
    const P = this.player, D = this.data, I = this.inv;
    let s = '';
    if (r.giant && GREAT.includes(r.giant.D) && !D.giants.includes(r.giant.D)) { D.giants.push(r.giant.D); s += ` That was one of the three great giants (${D.giants.length} of 3 beaten)!`; }
    if (I && I.r === r) { s += ` ${this.cap(I.k)} stays yours.`; this.endInvasion(); }
    else {
      const k = this.holder === r ? this.stake : this.over(r);
      if (k !== null && this.free(k) && r.L >= P.worm.L * 0.7) s += this.claim(k);   // (beating a little one wins you nothing)
      this.holder = null;
    }
    return s + this.crowned();
  }
  crowned() {
    const D = this.data;
    if (D.ruler || D.own.length < GOAL || !GREAT.every((g) => D.giants.includes(g))) return '';
    D.ruler = true; (this.player.stats || (this.player.stats = {})).ruler = 1;
    if (this.world.sfx) this.world.sfx.play('roar', 1);
    return ' YOU RULE THE DESERT! No worm alive is your equal.';
  }
  // You lost a fight: to the challenger, and the land goes with it.
  onLose(r) {
    const I = this.inv;
    if (!I || !r || I.r !== r) return '';
    const k = I.k; this.drop(k); this.endInvasion();
    return ` You lost ${this.name(k)}.`;
  }

  // One line for the HUD.
  status() {
    if (!this.on) return '';
    const P = this.player, D = this.data, I = this.inv, h = P.worm.head, k = this.at(h.x, h.z);
    let s = `Land: <b style="color:${this.mine(k) ? '#9be07a' : '#f3c76a'}">${this.name(k).slice(4)}</b>`;
    const r = this.holder, o = this.theirs(k), e = this.world.rivals.engaged;
    if (r && r === e && this.stake !== null && !(I && I.r === r)) s = `Fighting for <b style="color:#f3c76a">${this.name(this.stake).slice(4)}</b>`;
    else s += this.mine(k) ? ' (yours)' : o ? `, held by <b>${esc(o.name)}</b>` : r && !r.removed ? `, held by a ${bodyLength(r.L)} m worm ${far(Math.hypot(r.head.x - h.x, r.head.z - h.z))} ${compass(r.head.x - h.x, r.head.z - h.z)}` : '';
    s += ` <span class="dim">· ${D.ruler ? 'ruler of the desert' : `${D.own.length}/${GOAL} lands, ${D.giants.length}/3 giants`}</span><br>`;
    if (I) s += `<b style="color:#ff6a50">Challenger for your land</b>: ${far(Math.hypot(I.x - h.x, I.z - h.z))} ${compass(I.x - h.x, I.z - h.z)}${this.world.rivals.engaged === I.r && I.r ? '' : `, ${Math.floor(I.left / 60)}:${String(Math.floor(I.left % 60)).padStart(2, '0')} left`}<br>`;
    return s;
  }

  // ---- the maps
  crown(g, x, y) {
    g.fillStyle = '#ffd84a'; g.strokeStyle = '#3a2400'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(x - 5, y + 3); g.lineTo(x - 5, y - 3); g.lineTo(x - 2, y); g.lineTo(x, y - 5); g.lineTo(x + 2, y); g.lineTo(x + 5, y - 3); g.lineTo(x + 5, y + 3); g.closePath(); g.fill(); g.stroke();
  }
  hex(g, k, toMap, fill, line) {
    const c = centre(k);
    g.fillStyle = fill; g.strokeStyle = line; g.lineWidth = 1;
    g.beginPath();
    for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3; g.lineTo(toMap(c.x + Math.sin(a) * S), toMap(c.z + Math.cos(a) * S)); }
    g.closePath(); g.fill(); g.stroke();
  }
  drawMap(g, toMap) {
    if (!this.on) return;
    if (this.online) {
      let i = 0;
      for (const id of this.world.net.avatars.keys()) { const t = PLAYER_TINTS[i++ % PLAYER_TINTS.length]; for (const k of this.others.get(id) || []) this.hex(g, k, toMap, `rgba(${t}, 0.4)`, `rgba(${t}, 0.95)`); }
    }
    for (const k of this.data.own) {
      const hit = this.inv && this.inv.k === k && Math.sin(performance.now() / 200) > 0;
      this.hex(g, k, toMap, hit ? 'rgba(255,60,40,0.45)' : 'rgba(90,220,120,0.4)', hit ? '#ff3b2f' : 'rgba(40,120,60,0.95)');
    }
    if (this.holder && !this.holder.removed && this.stake !== null) this.crown(g, toMap(this.holder.head.x), toMap(this.holder.head.z) - 6);
    if (this.inv) { g.fillStyle = '#ff3b2f'; g.strokeStyle = '#ffffff'; g.lineWidth = 1.5; g.beginPath(); g.arc(toMap(this.inv.x), toMap(this.inv.z), 4.5, 0, Math.PI * 2); g.fill(); g.stroke(); }
  }
  // at(x, z): where a spot is on the round map (held to the rim if it's further off).
  drawSense(g, at) {
    if (!this.on) return;
    if (this.holder && !this.holder.removed && this.stake !== null) { const p = at(this.holder.head.x, this.holder.head.z); this.crown(g, p.x, p.y); }
    if (this.inv) { const p = at(this.inv.x, this.inv.z); g.fillStyle = '#ff3b2f'; g.strokeStyle = '#ffffff'; g.lineWidth = 2; g.beginPath(); g.arc(p.x, p.y, 6, 0, Math.PI * 2); g.fill(); g.stroke(); }
  }
}
