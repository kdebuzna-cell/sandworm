// Rare happenings out in the desert (user, 2026-12-25), one at a time, every 8
// to 14 minutes while you're a worm and playing alone:
//  - a spice bloom: the sand bursts open and leaves a huge rich field for a few
//    minutes. You grow 50% faster on it; worms and a harvester make for it.
//  - a falling star: it lands in the open and glows. Swallow it for 2 levels,
//    before another worm does.
import * as THREE from 'three';
import { surfaceInfo, HALF, BASE } from './terrain.js';
import { xpForLevels } from './player.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const compass = (dx, dz) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360 / 45) % 8];
const far = (d) => (d >= 1000 ? (d / 1000).toFixed(1) + ' km' : Math.round(d) + ' m');
const cSpice = new THREE.Color('#c24a18'), cDust = new THREE.Color('#d89a66'), cStar = new THREE.Color('#ffd27a'), cSmoke = new THREE.Color('#6a5040');
const BLOOM_LIFE = 360, STAR_LIFE = 300, STAR_LEVELS = 2;

export class DesertEvents {
  constructor(world, player) {
    this.world = world; this.player = player;
    this.ev = null; this.timer = rnd(240, 420); this.last = null;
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
      this.start(this.last === 'bloom' ? 'star' : this.last === 'star' ? 'bloom' : Math.random() < 0.5 ? 'bloom' : 'star');
      return;
    }
    const E = this.ev;
    E.t += dt;
    if (E.kind === 'bloom') this.bloom(E, dt); else this.star(E, dt);
  }

  start(kind) {
    const P = this.player, bloom = kind === 'bloom';
    const s = this.spot(bloom ? 1200 : 700, bloom ? 2600 : 1600, bloom ? 400 : 40);
    if (!s) return false;
    const E = this.ev = { kind, x: s.x, z: s.z, y: surfaceInfo(s.x, s.z).surface, t: 0, pullT: 0 };
    this.last = kind;
    const d = Math.hypot(s.x - P.x, s.z - P.z), where = `${far(d)} ${compass(s.x - P.x, s.z - P.z)}`;
    if (bloom) {
      E.field = { id: 'bloom', x: s.x, z: s.z, r: 420, amount: 0.05, claimed: null, harvesting: false };
      this.world.fields.list.push(E.field);
      P.say(`SPICE BLOOM! The desert has burst open ${where} (the orange ring on the map). You grow 50% faster there for the next 6 minutes, but worms and harvesters are coming too.`, 9);
      if (d < 3000) P.shake = Math.max(P.shake || 0, 0.7);
      if (this.world.sfx) this.world.sfx.play('hit', 0.8);
      if (this.world.convoys.spawn) this.world.convoys.spawn(E.field);
    } else {
      E.fall = 7;
      E.dir = Math.random() * Math.PI * 2;
      const mat = new THREE.MeshBasicMaterial({ color: '#ffe2a0', fog: false });
      E.mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), mat);
      E.size = Math.max(2.5, P.worm.R * 0.45);
      this.world.scene.add(E.mesh);
      P.say(`A FALLING STAR! It's coming down ${where} (the gold star on the map). Swallow it for ${STAR_LEVELS} levels, before another worm gets there.`, 9);
    }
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

  star(E, dt) {
    const P = this.player, w = P.worm, m = E.mesh;
    if (E.t < E.fall) {
      // Down out of the sky at a slant, trailing fire.
      const k = 1 - E.t / E.fall, h = 2600 * k, s = 1800 * k;
      m.position.set(E.x + Math.sin(E.dir) * s, E.y + h, E.z + Math.cos(E.dir) * s);
      m.scale.setScalar(E.size * (2 + 4 * k));
      for (let i = 0; i < 3; i++) this.world.sparks.emit(m.position.x + rnd(-4, 4), m.position.y + rnd(-4, 4), m.position.z + rnd(-4, 4), rnd(-6, 6), rnd(0, 12), rnd(-6, 6), rnd(1, 2), 14, 4, 0.9, cStar, 0.2);
      if (Math.random() < 0.7) this.world.dust.emit(m.position.x, m.position.y, m.position.z, rnd(-3, 3), rnd(0, 5), rnd(-3, 3), rnd(3, 5), 10, 45, 0.4, cSmoke, 0.3, 0);
      return;
    }
    if (!E.down) {
      E.down = true;
      m.position.set(E.x, E.y + E.size * 0.5, E.z); m.scale.setScalar(E.size);
      const d = Math.hypot(E.x - P.x, E.z - P.z);
      if (this.world.patrols && this.world.patrols.blast) this.world.patrols.blast(E.x, E.y, E.z, 4);
      P.shake = Math.max(P.shake || 0, Math.max(0.35, 1.2 * (1 - d / 2500)));
      if (this.world.sfx) this.world.sfx.play('hit', Math.max(0.3, 1 - d / 3000));
    }
    m.scale.setScalar(E.size * (1 + 0.08 * Math.sin(E.t * 4)));
    if (Math.random() < dt * 14) this.world.sparks.emit(E.x + rnd(-1, 1) * E.size, E.y + E.size, E.z + rnd(-1, 1) * E.size, 0, rnd(4, 14), 0, rnd(1.5, 3), E.size * 0.8, 1, 0.8, cStar, 0.2);
    if (!P.deep && !P.gulped && !P.swallowing && Math.hypot(w.head.x - E.x, w.head.z - E.z) < w.R * 1.3 + E.size) {
      P.xp += xpForLevels(w.L, STAR_LEVELS);
      const s = P.stats || (P.stats = {}); s.stars = (s.stars || 0) + 1;
      P.rewardNote = `You swallowed the falling star! +${STAR_LEVELS} levels.`; P.say(P.rewardNote, 6);
      if (this.world.sfx) this.world.sfx.play('gulp', 1);
      this.end(); return;
    }
    if (E.t > E.fall + 25) {   // you get a head start
      this.pull(E, dt, E.size);
      for (const r of this.world.rivals.list) {
        if (r.removed || r.remote || r.isDeep || r.state !== 'roam' || Math.hypot(r.head.x - E.x, r.head.z - E.z) > r.R * 1.3 + E.size) continue;
        P.say(`Another worm got to the falling star first. ${r.sex === 'F' ? 'She' : 'He'} swallowed it.`, 5); this.end(); return;
      }
    }
    if (E.t > STAR_LIFE) { P.say('The falling star has burned out.', 4); this.end(); }
  }

  end() {
    const E = this.ev;
    this.ev = null; this.timer = rnd(480, 840);
    if (!E) return;
    if (E.mesh) { this.world.scene.remove(E.mesh); E.mesh.geometry.dispose(); E.mesh.material.dispose(); }
    // (A harvester still working it keeps its claim on the empty field and goes home.)
    if (E.field) { E.field.amount = 0; const l = this.world.fields.list, i = l.indexOf(E.field); if (i >= 0) l.splice(i, 1); }
  }

  boost(x, z) { const E = this.ev; return E && E.field && Math.hypot(x - E.x, z - E.z) < E.field.r ? 1.5 : 1; }

  status() {
    const E = this.ev, P = this.player;
    if (!E || !this.on) return '';
    const d = Math.hypot(E.x - P.x, E.z - P.z), left = Math.max(0, (E.field ? BLOOM_LIFE : STAR_LIFE) - E.t);
    const at = E.field && d < E.field.r ? 'you\'re on it, growing 50% faster' : `${far(d)} ${compass(E.x - P.x, E.z - P.z)}`;
    return `<b style="color:#ffb04a">${E.field ? 'Spice bloom' : 'Falling star'}</b>: ${at} <span class="dim">· ${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')} left</span><br>`;
  }
  mark(g, x, y, R) {
    if (this.ev.field) { g.strokeStyle = '#ff8a2a'; g.lineWidth = 2.5; g.beginPath(); g.arc(x, y, R + 1.5 * Math.sin(performance.now() / 250), 0, Math.PI * 2); g.stroke(); return; }
    g.fillStyle = '#ffe14d'; g.strokeStyle = '#3a2400'; g.lineWidth = 1; g.beginPath();
    for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, q = i % 2 ? 3 : 7; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
    g.closePath(); g.fill(); g.stroke();
  }
  drawMap(g, toMap) { if (this.ev && this.on) this.mark(g, toMap(this.ev.x), toMap(this.ev.z), 6); }
  drawSense(g, at) { if (this.ev && this.on) { const p = at(this.ev.x, this.ev.z); this.mark(g, p.x, p.y, 8); } }
}
