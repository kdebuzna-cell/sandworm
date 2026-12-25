// Ruling the desert (user, 2026-12-25). The desert is split into 64 lands.
// Each is held by a wild worm (a gold crown on the map): beat or eat it and the
// land is yours, and you grow 10% faster there. Now and then a challenger comes
// for one of your lands: drive it off in time or the land is lost. Hold enough
// lands and beat the three biggest giants, and you rule the desert.
// Only when you play alone; with friends online the lands wait.
import { surfaceInfo, HALF } from './terrain.js';
import { bodyLength, cruiseSpeed } from './player.js';

const N = 8, SIZE = (HALF * 2) / N;
const GOAL = 12;                        // lands to hold
const GREAT = [80, 66, 54];             // the three biggest giants (their widths in worms.js)
const FIRST = ['Red', 'Silent', 'Burning', 'Hollow', 'Golden', 'Broken', 'Endless', 'Windy'];
const SECOND = ['Basin', 'Dunes', 'Flats', 'Reach', 'Hills', 'Expanse', 'Drift', 'Waste'];
const rnd = (a, b) => a + Math.random() * (b - a);
const compass = (dx, dz) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360 / 45) % 8];
const far = (d) => (d >= 1000 ? (d / 1000).toFixed(1) + ' km' : Math.round(d) + ' m');
const cell = (v) => Math.max(0, Math.min(N - 1, Math.floor((v + HALF) / SIZE)));

export class Lands {
  constructor(world, player) {
    this.world = world; this.player = player;
    this.holder = null; this.inv = null;
    this.t = 0; this.invT = rnd(420, 600);
  }
  at(x, z) { return cell(z) * N + cell(x); }
  name(k) { const i = k % N, j = Math.floor(k / N); return `the ${FIRST[(i + j) % N]} ${SECOND[j]}`; }
  // What you hold, kept on the player so it goes in the save.
  get data() {
    const P = this.player, d = P.lands;
    if (d && Array.isArray(d.own) && Array.isArray(d.giants)) return d;
    return (P.lands = { own: [], giants: [], ruler: false });
  }
  get on() { const P = this.player; return P.stage === 'worm' && !!P.worm && !P.dead && !(this.world.net && this.world.net.online); }
  mine(k) { return this.data.own.includes(k); }
  boost() { return this.on && this.data.own.length && this.mine(this.at(this.player.x, this.player.z)) ? 1.1 : 1; }

  update(dt) {
    if (!this.on) { this.holder = null; this.inv = null; return; }
    this.invasion(dt);
    if ((this.t -= dt) > 0) return;
    this.t = 1;
    const P = this.player, R = this.world.rivals, h = P.worm.head, k = this.at(h.x, h.z);
    if (this.mine(k)) { this.holder = null; return; }
    const ok = (r) => r && !r.removed && !r.remote && !r.child && !r.myMate && !['beaten', 'eaten'].includes(r.state) && this.at(r.head.x, r.head.z) === k;
    // Whoever is fighting you for it holds it; otherwise a worm near your size, till it leaves.
    if (ok(R.engaged)) { this.holder = R.engaged; return; }
    if (ok(this.holder) && Math.hypot(this.holder.head.x - h.x, this.holder.head.z - h.z) < 5000) return;
    this.holder = null;
    let bd = Infinity;
    for (const r of R.list) {
      if (!ok(r) || r.giant || r.flee || r.L < P.worm.L * 0.72 || r.L > P.worm.L * 1.6) continue;
      const d = Math.hypot(r.head.x - h.x, r.head.z - h.z);
      if (d < bd) { bd = d; this.holder = r; }
    }
  }

  invasion(dt) {
    const P = this.player, R = this.world.rivals, h = P.worm.head, D = this.data, I = this.inv;
    if (!I) {
      if (!D.own.length || P.passive) return;
      if ((this.invT -= dt) > 0) return;
      this.invT = 30;
      if (R.engaged || P.ridden || P.gulped || P.hp < P.maxHp * 0.5) return;
      const near = D.own.map((k) => ({ k, x: (k % N + 0.5) * SIZE - HALF, z: (Math.floor(k / N) + 0.5) * SIZE - HALF }))
        .filter((l) => Math.hypot(l.x - h.x, l.z - h.z) < 9000);
      if (!near.length) return;
      const l = near[Math.floor(Math.random() * near.length)], need = P.worm.R * 3 + 4;
      for (let t = 0; t < 60; t++) {
        const x = l.x + rnd(-0.42, 0.42) * SIZE, z = l.z + rnd(-0.42, 0.42) * SIZE, s = surfaceInfo(x, z), d = Math.hypot(x - h.x, z - h.z);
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
      const k = this.at(P.x, P.z);
      if (!this.mine(k) && r.L >= P.worm.L * 0.7) {   // (beating a little one wins you nothing)
        D.own.push(k); this.holder = null;
        const st = P.stats || (P.stats = {}); st.lands = Math.max(st.lands || 0, D.own.length);
        s += ` ${this.cap(k)} is yours now: you grow 10% faster there (${D.own.length} land${D.own.length > 1 ? 's' : ''}).`;
      }
    }
    if (!D.ruler && D.own.length >= GOAL && GREAT.every((g) => D.giants.includes(g))) {
      D.ruler = true; (P.stats || (P.stats = {})).ruler = 1;
      s += ' YOU RULE THE DESERT! No worm alive is your equal.';
      if (this.world.sfx) this.world.sfx.play('roar', 1);
    }
    return s;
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
    const r = this.holder;
    s += this.mine(k) ? ' (yours)' : r && !r.removed ? `, held by a ${bodyLength(r.L)} m worm ${far(Math.hypot(r.head.x - h.x, r.head.z - h.z))} ${compass(r.head.x - h.x, r.head.z - h.z)}` : '';
    s += ` <span class="dim">· ${D.ruler ? 'ruler of the desert' : `${D.own.length}/${GOAL} lands, ${D.giants.length}/3 giants`}</span><br>`;
    if (I) s += `<b style="color:#ff6a50">Challenger for your land</b>: ${far(Math.hypot(I.x - h.x, I.z - h.z))} ${compass(I.x - h.x, I.z - h.z)}${this.world.rivals.engaged === I.r && I.r ? '' : `, ${Math.floor(I.left / 60)}:${String(Math.floor(I.left % 60)).padStart(2, '0')} left`}<br>`;
    return s;
  }

  // ---- the maps
  crown(g, x, y) {
    g.fillStyle = '#ffd84a'; g.strokeStyle = '#3a2400'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(x - 5, y + 3); g.lineTo(x - 5, y - 3); g.lineTo(x - 2, y); g.lineTo(x, y - 5); g.lineTo(x + 2, y); g.lineTo(x + 5, y - 3); g.lineTo(x + 5, y + 3); g.closePath(); g.fill(); g.stroke();
  }
  drawMap(g, toMap, size) {
    if (!this.on) return;
    const c = size / N;
    for (const k of this.data.own) {
      const x = (k % N) * c, y = Math.floor(k / N) * c, hit = this.inv && this.inv.k === k && Math.sin(performance.now() / 200) > 0;
      g.fillStyle = hit ? 'rgba(255,60,40,0.4)' : 'rgba(90,220,120,0.28)'; g.strokeStyle = hit ? '#ff3b2f' : 'rgba(40,120,60,0.9)'; g.lineWidth = 1;
      g.fillRect(x, y, c, c); g.strokeRect(x + 0.5, y + 0.5, c - 1, c - 1);
    }
    if (this.holder && !this.holder.removed) this.crown(g, toMap(this.holder.head.x), toMap(this.holder.head.z) - 6);
    if (this.inv) { g.fillStyle = '#ff3b2f'; g.strokeStyle = '#ffffff'; g.lineWidth = 1.5; g.beginPath(); g.arc(toMap(this.inv.x), toMap(this.inv.z), 4.5, 0, Math.PI * 2); g.fill(); g.stroke(); }
  }
  // at(x, z): where a spot is on the round map (held to the rim if it's further off).
  drawSense(g, at) {
    if (!this.on) return;
    if (this.holder && !this.holder.removed) { const p = at(this.holder.head.x, this.holder.head.z); this.crown(g, p.x, p.y); }
    if (this.inv) { const p = at(this.inv.x, this.inv.z); g.fillStyle = '#ff3b2f'; g.strokeStyle = '#ffffff'; g.lineWidth = 2; g.beginPath(); g.arc(p.x, p.y, 6, 0, Math.PI * 2); g.fill(); g.stroke(); }
  }
}
