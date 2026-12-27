// A rare happening out in the desert (user, 2026-12-25), every 16 to 28 minutes
// while you're a worm and playing alone:
//  - a spice bloom: the sand bursts open and leaves a huge rich field for a few
//    minutes. You grow 50% faster on it; worms and a harvester make for it.
// (There was a falling star too; the user had it removed, 2026-12-27.)
import * as THREE from 'three';
import { surfaceInfo, HALF, BASE } from './terrain.js';
import { rnd, compass, far } from './util.js';

const cSpice = new THREE.Color('#c24a18'), cDust = new THREE.Color('#d89a66');
const BLOOM_LIFE = 360;

export class DesertEvents {
  constructor(world, player) {
    this.world = world; this.player = player;
    this.ev = null; this.timer = rnd(240, 420);
  }
  get on() { const P = this.player; return P.stage === 'worm' && !!P.worm && !P.dead && !(this.world.net && this.world.net.online); }

  // Open, deep sand between a and b metres from you.
  spot(a, b, r) {
    const P = this.player;
    for (let t = 0; t < 200; t++) {
      const an = Math.random() * Math.PI * 2, d = rnd(a, b), x = P.x + Math.sin(an) * d, z = P.z + Math.cos(an) * d;
      if (Math.max(Math.abs(x), Math.abs(z)) > HALF - r - 700 || Math.hypot(x - BASE.x, z - BASE.z) < BASE.r + r + 1200) continue;
      let ok = true;
      for (let k = 0; k <= 8 && ok; k++) { const q = k === 8 ? 0 : r * 0.7, s = surfaceInfo(x + Math.cos(k * Math.PI / 4) * q, z + Math.sin(k * Math.PI / 4) * q); ok = !s.rock && s.depth > 15; }
      if (ok) return { x, z };
    }
    return null;
  }

  update(dt) {
    if (!this.on) { if (this.ev) this.end(); return; }
    if (!this.ev) {
      if ((this.timer -= dt) > 0) return;
      this.timer = 30;
      if (this.player.inFight || this.player.gulped || this.player.ridden) return;
      this.start();
      return;
    }
    const E = this.ev;
    E.t += dt;
    this.bloom(E, dt);
  }

  start() {
    const P = this.player;
    const s = this.spot(1200, 2600, 400);
    if (!s) return false;
    const E = this.ev = { kind: 'bloom', x: s.x, z: s.z, y: surfaceInfo(s.x, s.z).surface, t: 0, pullT: 0 };
    const d = Math.hypot(s.x - P.x, s.z - P.z), where = `${far(d)} ${compass(s.x - P.x, s.z - P.z)}`;
    E.field = { id: 'bloom', x: s.x, z: s.z, r: 420, amount: 0.05, claimed: null, harvesting: false };
    this.world.fields.list.push(E.field);
    P.say(`SPICE BLOOM! The desert has burst open ${where} (the orange ring on the map). You grow 50% faster there for the next 6 minutes, but worms and harvesters are coming too.`, 9);
    if (d < 3000) P.shake = Math.max(P.shake || 0, 0.7);
    if (this.world.sfx) this.world.sfx.play('hit', 0.8);
    if (this.world.convoys.spawn) this.world.convoys.spawn(E.field);
    return true;
  }

  // Wild worms with nothing better to do make for it.
  pull(E, dt, reach) {
    if ((E.pullT -= dt) > 0) return;
    E.pullT = 5;
    const R = this.world.rivals;
    for (const r of R.list) {
      if (r.removed || r.remote || r.child || r.myMate || r.flee || r.trapped || r.state !== 'roam' || R.engaged === r) continue;
      const d = Math.hypot(r.head.x - E.x, r.head.z - E.z);
      if (d > 5000 || d < reach) continue;
      r.goal = { x: E.x + rnd(-0.5, 0.5) * reach, z: E.z + rnd(-0.5, 0.5) * reach, f: 1 }; r.forageT = 8;
    }
  }

  bloom(E, dt) {
    const f = E.field;
    // The burst: a column of spice and sand for the first 15 seconds.
    if (E.t < 15) {
      f.amount = Math.max(f.amount, Math.min(1, E.t / 10));
      const n = 3 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, q = Math.sqrt(Math.random()) * 60;
        this.world.dust.emit(E.x + Math.cos(a) * q, E.y + 3, E.z + Math.sin(a) * q, Math.cos(a) * rnd(5, 25), rnd(50, 110), Math.sin(a) * rnd(5, 25), rnd(6, 10), rnd(20, 40), rnd(90, 160), 0.6, Math.random() < 0.65 ? cSpice : cDust, 0.6, -10);
      }
    }
    this.pull(E, dt, f.r * 0.8);
    if (E.t > BLOOM_LIFE - 40) f.amount = Math.min(f.amount, Math.max(0, (BLOOM_LIFE - E.t) / 40));
    if (E.t >= BLOOM_LIFE) { this.player.say('The spice bloom has blown away.', 4); this.end(); }
  }

  end() {
    const E = this.ev;
    this.ev = null; this.timer = rnd(960, 1680);
    if (!E) return;
    // (A harvester still working it keeps its claim on the empty field and goes home.)
    if (E.field) { E.field.amount = 0; const l = this.world.fields.list, i = l.indexOf(E.field); if (i >= 0) l.splice(i, 1); }
  }

  boost(x, z) { const E = this.ev; return E && E.field && Math.hypot(x - E.x, z - E.z) < E.field.r ? 1.5 : 1; }

  status() {
    const E = this.ev, P = this.player;
    if (!E || !this.on) return '';
    const d = Math.hypot(E.x - P.x, E.z - P.z), left = Math.max(0, BLOOM_LIFE - E.t);
    const at = d < E.field.r ? 'you\'re on it, growing 50% faster' : `${far(d)} ${compass(E.x - P.x, E.z - P.z)}`;
    return `<b style="color:#ffb04a">Spice bloom</b>: ${at} <span class="dim">· ${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')} left</span><br>`;
  }
  mark(g, x, y, R) { g.strokeStyle = '#ff8a2a'; g.lineWidth = 2.5; g.beginPath(); g.arc(x, y, R + 1.5 * Math.sin(performance.now() / 250), 0, Math.PI * 2); g.stroke(); }
  drawMap(g, toMap) { if (this.ev && this.on) this.mark(g, toMap(this.ev.x), toMap(this.ev.z), 6); }
  drawSense(g, at) { if (this.ev && this.on) { const p = at(this.ev.x, this.ev.z); this.mark(g, p.x, p.y, 8); } }
}
