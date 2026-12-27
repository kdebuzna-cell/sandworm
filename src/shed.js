// Shedding your skin (user, 2026-12-27). You outgrow it every 50 m. (The old
// skin is spiky and flaky on purpose: the user likes it better than smooth.) Lie still at the surface of a spice field for 20 seconds (T) and
// it peels off from head to tail: one trait you were hatched with becomes a
// level stronger (upgrades.js). It never gives a new trait: those only come
// from a nest. Moving, diving or getting hurt interrupts it; you can try again.
import * as THREE from 'three';
import { bodyLength, cruiseSpeed } from './player.js';
import { TRAITS } from './genes.js';
import { shedsUsed, shedsEarned, levelOfTrait, textAt, ROMAN, TOP } from './upgrades.js';
import { rnd, compass, far } from './util.js';

const TIME = 20, SETTLE = 4, HUSK_LIFE = 90, AROUND = 23, N = 60;   // (AROUND: the body's points round each ring, player.js RAD + 1)
const cHusk = new THREE.Color('#e6cda6');
const smooth = (a, b, x) => THREE.MathUtils.smoothstep(x, a, b);

export class Shedding {
  constructor(world, player) {
    this.world = world; this.player = player; this.now = null; this.husks = []; this.told = -1;
    const el = this.el = document.createElement('div');
    el.style.cssText = 'display:none;position:fixed;left:50%;bottom:22%;transform:translateX(-50%);z-index:15;background:rgba(42,23,11,.9);color:#fff4e6;border-radius:12px;padding:14px 18px;text-align:center;font:600 16px system-ui,-apple-system,sans-serif';
    el.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; b.blur(); if (b.dataset.k) this.start(b.dataset.k); else this.close(); });
    document.body.append(el);
  }
  // Your traits that can still get stronger, and whether you've a shed to spend.
  get options() { const g = this.player.genes; return ((g && g.traits) || []).filter((k) => TRAITS[k] && levelOfTrait(g, k) < TOP); }
  get ready() { const P = this.player; return P.stage === 'worm' && !!P.worm && !P.dead && this.options.length > 0 && shedsEarned(bodyLength(P.worm.L)) > shedsUsed(P.genes); }
  // The spice field you're on, or else the nearest: { f, d } (d: metres to its edge, below 0 inside).
  field() {
    const h = this.player.worm.head; let best = null;
    for (const f of this.world.fields.list) { if (f.amount < 0.25) continue; const d = Math.hypot(f.x - h.x, f.z - h.z) - f.r; if (!best || d < best.d) best = { f, d }; }
    return best;
  }
  blocked() {
    const P = this.player;
    if (P.inFight) return 'You can\'t shed in the middle of a fight.';
    if (P.ridden || P.gulped || P.surf || P.dancing || P.mating || P.layingT > 0 || P.trappedIn || P.swallowing) return 'You can\'t shed right now.';
    if (P.air || P.deep) return 'Come up to the surface first (Z), then lie still to shed.';
    if (P.lurk) return 'Leave your pit first: you shed on a spice field.';
    return null;
  }
  key() {   // T
    const P = this.player;
    if (P.stage !== 'worm' || !P.worm || P.dead) return;
    if (this.now) { this.stop('You stop shedding. Your old skin holds for now.'); return; }
    if (this.el.style.display !== 'none') { this.close(); return; }
    const has = (P.genes && P.genes.traits || []).length;
    if (!has) return P.say('Shedding makes a trait stronger, but you have none. Traits only come from hatching in a nest.', 6);
    if (!this.options.length) return P.say('Your traits are as strong as they can get.', 4);
    if (!this.ready) return P.say(`Your skin still fits. You can shed again at ${(shedsUsed(P.genes) + 1) * 50} m.`, 5);
    const no = this.blocked(); if (no) return P.say(no, 4);
    const n = this.field(); if (!n || n.d > 0) return P.say(`You can only shed on a spice field.${n ? ` The nearest is ${far(n.d)} ${compass(n.f.x - P.worm.head.x, n.f.z - P.worm.head.z)}.` : ''}`, 5);
    if (this.options.length === 1) return this.start(this.options[0]);
    this.el.innerHTML = `Which trait should your new skin make stronger?<div style="display:flex;gap:10px;justify-content:center;margin-top:12px">${this.options.map((k, i) => {
      const t = TRAITS[k], l = levelOfTrait(P.genes, k);
      return `<button data-k="${k}" style="cursor:pointer;border:2px solid ${t.color};border-radius:10px;background:rgba(255,244,230,.08);color:inherit;font:inherit;padding:8px 14px">${i + 1}. ${t.name} ${ROMAN[l]} → ${ROMAN[l + 1]}<br><span style="font-weight:400;font-size:13px;opacity:.8">${textAt(t.text, k, l)} → ${textAt(t.text, k, l + 1)}</span></button>`;
    }).join('')}</div><button style="cursor:pointer;border:none;background:none;color:inherit;opacity:.7;font:inherit;font-weight:400;font-size:13px;margin-top:10px">Not now (T)</button>`;
    this.el.style.display = 'block';
  }
  // 1 or 2 picks while the choice is up.
  pick(i) { const b = this.el.style.display !== 'none' && this.el.querySelectorAll('[data-k]')[i]; if (b) this.start(b.dataset.k); return !!b; }
  close() { this.el.style.display = 'none'; }

  start(k) {
    this.close();
    const P = this.player, no = this.blocked(), n = this.field();
    if (!this.ready || !this.options.includes(k)) return;
    if (no) return P.say(no, 4);
    if (!n || n.d > 0) return P.say('You can only shed on a spice field.', 4);
    this.now = { k, t: 0, wait: 0, hp: P.hp, w: P.worm, husk: null };
    P.say('Lie still: your old skin is coming loose. Moving, diving or getting hurt interrupts it.', 6);
  }
  stop(why) {
    const S = this.now; this.now = null;
    if (S && S.husk) this.drop(S.husk);
    if (why) this.player.say(why, 5);
  }

  update(dt) {
    for (const h of [...this.husks]) {   // a husk lies there a while, then the sand takes it
      h.age += dt; const k = h.age / HUSK_LIFE;
      h.mesh.position.y = -smooth(0.3, 1, k) * h.R * 1.6; h.mesh.material.opacity = h.op * (1 - smooth(0.75, 1, k));
      if (k >= 1) { this.drop(h); this.husks.splice(this.husks.indexOf(h), 1); }
    }
    const P = this.player, S = this.now;
    if (!S) {
      if (this.el.style.display !== 'none' && (!this.ready || this.blocked())) this.close();
      const n = this.ready ? shedsUsed(P.genes) : -1;
      if (n >= 0 && n !== this.told) P.say('Your skin is getting tight: you\'re ready to shed it. Lie still on a spice field and press T to make a trait stronger.', 8);
      this.told = n; return;
    }
    if (P.stage !== 'worm' || !P.worm || P.dead) return this.stop();
    if (P.hp < S.hp - 0.01) return this.stop('You got hurt, and your old skin holds. Try again when it\'s safe.');
    S.hp = P.hp;
    if (P.worm !== S.w) {   // (you grew a level: a new body)
      S.w = P.worm; if (S.husk) { this.drop(S.husk); S.husk = null; }
    }
    if (this.blocked()) return this.stop('Interrupted: your old skin holds. Try again.');
    const slow = P.speed < Math.max(0.15, cruiseSpeed(P.worm.L) * 0.04);
    if (!S.t && !slow) { if ((S.wait += dt) > SETTLE) this.stop('You have to lie still to shed. Try again.'); return; }   // still coming to rest
    if (!slow) return this.stop('You moved, and your old skin holds. Try again.');
    const f = this.field(); if (!f || f.d > 0) return this.stop('You slid off the spice field. Try again on it.');
    S.t += dt; if (!S.husk) S.husk = this.skin(P.worm);
    const k = Math.min(1, S.t / TIME); this.peel(S.husk, k);
    if (Math.random() < dt * 14) {   // flakes where it's coming off
      const h = S.husk, i = Math.round(h.front * (P.worm.spine.length - 1)), q = P.worm.spine[i], R = P.worm.R;
      this.world.sand.emit(q.x + rnd(-R, R), q.y + R, q.z + rnd(-R, R), rnd(-0.5, 0.5) * R, rnd(0.4, 1) * R, rnd(-0.5, 0.5) * R, rnd(1, 2), R * 0.12, R * 0.3, 0.7, cHusk, 0.8, -R);
    }
    if (k < 1) return;
    const g = P.genes, l = levelOfTrait(g, S.k) + 1, t = TRAITS[S.k], was = P.hp / P.maxHp;
    g.lv = { ...(g.lv || {}), [S.k]: l }; P.hp = was * P.maxHp;
    S.husk.age = 0; this.husks.push(S.husk); this.now = null; this.told = -1;
    P.shake = Math.max(P.shake || 0, 0.3); if (this.world.sfx) this.world.sfx.play('gulp', 0.7);
    P.say(`You slide out of your old skin! ${t.name} ${ROMAN[l]}: ${textAt(t.text, S.k, l)}.${this.ready ? ' You\'re big enough to shed again.' : ''}`, 9);
  }

  // The old skin: a copy of your body as it lies, papery and a little wider.
  skin(w) {
    const n = N * AROUND, pos = new Float32Array(n * 3), idx = [];
    for (let i = 0; i < N - 1; i++) for (let j = 0; j < AROUND - 1; j++) { const a = i * AROUND + j, b = a + AROUND; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    const g = new THREE.BufferGeometry(); g.setIndex(idx); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: cHusk, roughness: 0.75, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
    mesh.frustumCulled = false; this.world.scene.add(mesh);
    return { mesh, pos, P0: w.bpos.slice(), N0: w.bnor.slice(), rings: w.bpos.length / 3 / AROUND, R: w.R, front: 0, op: 0, age: 0 };
  }
  // k 0 … 1: it turns pale, splits at the head, then slides back and bunches up toward the tail.
  peel(h, k) {
    const f = h.front = 0.68 * smooth(0.25, 1, k), { pos, P0, N0, rings } = h, crush = f / 0.68;
    h.op = h.mesh.material.opacity = 0.75 * smooth(0, 0.3, k);
    for (let i = 0; i < N; i++) {
      const u = (f + (0.97 - f) * i / (N - 1)) * (rings - 1), a = Math.min(rings - 2, Math.floor(u)), t = u - a;
      const fold = 0.05 + crush * (0.13 + 0.09 * Math.sin(i * 2.3)), lip = crush * 0.25 * Math.max(0, 1 - i / 4);
      for (let j = 0; j < AROUND; j++) {
        const p = (a * AROUND + j) * 3, q = p + AROUND * 3, o = (i * AROUND + j) * 3, out = h.R * (fold + lip + crush * 0.05 * Math.sin((j % (AROUND - 1)) * 1.7 + i));
        for (let c = 0; c < 3; c++) pos[o + c] = P0[p + c] * (1 - t) + P0[q + c] * t + (N0[p + c] * (1 - t) + N0[q + c] * t) * out;
      }
    }
    const g = h.mesh.geometry; g.attributes.position.needsUpdate = true; g.computeVertexNormals();
  }
  drop(h) { this.world.scene.remove(h.mesh); h.mesh.geometry.dispose(); h.mesh.material.dispose(); }

  status() {   // the line on your panel
    const P = this.player;
    if (this.now) return `<b style="color:#ffe0a8">Shedding</b> <span class="bar"><span style="width:${Math.min(100, this.now.t / TIME * 100).toFixed(0)}%;background:#ffe0a8"></span></span> <span class="dim">lie still · T: stop</span><br>`;
    if (!this.ready) return '';
    const n = this.field(); if (!n) return '';
    return `<b style="color:#ffe0a8">Ready to shed</b>${n.d <= 0 ? ',' : ':'} ${n.d <= 0 ? 'press <b>T</b> to shed here' : `nearest spice field ${far(n.d)} ${compass(n.f.x - P.worm.head.x, n.f.z - P.worm.head.z)}`}<br>`;
  }
}
