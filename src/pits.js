// Sinkholes. Circle tightly just under the sand and the churned sand slumps
// into a funnel over you. The churning throws up dust and brings plankton up
// from below; plankton (and sandlings) slide down the slope and collect at
// the bottom. Worms no bigger than whoever dug it get stuck in it, and a big
// enough pit swallows a harvester. A worm much bigger than the digger just
// fills it in by crossing it. Pits slowly fill back in over five minutes.
//
// The pit is real ground: groundAt() (ecology.js) includes every pit's funnel,
// so everything that walks, swims or lies on the sand follows it. To draw it,
// the terrain is cut away inside the pit (material.js) and the pit's own
// mesh, in the same sand material, is drawn in its place.
import * as THREE from 'three';
import { toneAt, surfaceInfo, WIND } from './terrain.js';
import { groundBase, groundAt, setPitHooks } from './ecology.js';
import { rnd, clamp, angleTo, r2 } from './util.js';

export const DIG_TIME = 15;          // seconds of circling for a full pit
const FORM_TIME = 1.2;               // the funnel starts to show after this much
export const PIT_LIFE = 300;         // seconds a finished pit takes to fill back in
const MAX_PITS = 8;                  // (the terrain shader can cut out 8)
const RIM = 1.35;                    // the mesh reaches out to 1.35 radii: the ring of dug-out sand
const RIM_UP = 0.12;                 // how high that ring stands, as a share of the pit's depth
const CUT = RIM * 0.99;              // the terrain is hidden under the whole pit mesh (else its coarse triangles poke through the rim in patches)
const AS = 56, RS = 26;              // mesh segments around and across
export const HARVESTER_PIT_R = 52;   // a pit at least this wide (radius, m) can swallow a harvester
const FILL_RATIO = 2.5;              // a worm this many times the digger's size fills a pit in by crossing it
const SINK_TIME = 16;                // seconds for a deep pit to swallow a harvester
const TRAP = 0.3;                    // a pit this far dug (and not filled back) traps things

const smooth = THREE.MathUtils.smoothstep;
const cw = Math.cos(WIND), sw = Math.sin(WIND);
const tn = new THREE.Vector3(), tm = new THREE.Vector3();
const cSandLight = new THREE.Color('#f2a868'), cSand = new THREE.Color('#e38a4c'), cSandDark = new THREE.Color('#c46a35');
const cShallow = new THREE.Color('#b0785a'), cChurn = new THREE.Color('#b06a3e'), cDust = new THREE.Color('#c99a6c'), cDustDark = new THREE.Color('#a8774c');

// The funnel's height at rho (distance from the middle, in radii), as a share
// of its depth: a cone with a soft lip, then a low ring of dug-out sand.
function funnel(rho) {
  if (rho >= RIM) return 0;
  if (rho < 1) { const c = 1 - rho; return -(0.55 * c + 0.45 * c * c * (3 - 2 * c)); }
  return RIM_UP * Math.sin((Math.PI * (rho - 1)) / (RIM - 1));
}
// How steep the funnel is at rho (0 flat .. 1 steepest): things slide fastest there.
const steep = (rho) => (rho >= 1 ? 0 : smooth(rho, 0.05, 0.3) * (1 - smooth(rho, 0.85, 1.02)));

class Pit {
  constructor(mgr, owner, x, z, r, L) {
    this.mgr = mgr; this.owner = owner; this.x = x; this.z = z; this.r = r; this.L = L;
    this.dig = 0; this.age = 0; this.digging = true; this.idle = 0;
    this.collapse = 0; this.collapsing = false; this.depth = 0;
    this.stir = 0; this.trapped = 0;                      // plankton churned up / collected at the bottom
    this.nutr = 0.55 + 0.45 * smooth(L, 0.6, 12);         // small worms bring up less from below
    this.lurker = null;
    this.built = -1; this.land = null;
    this.makeMesh();
  }
  get fill() { return this.digging ? 1 : clamp(1 - this.age / PIT_LIFE, 0, 1); }
  // How much of a trap it is now (0 none .. 1 a deep, fresh pit).
  get danger() { return this.dig * this.fill * (1 - this.collapse); }
  get maxDepth() { return this.r * 0.5; }
  get food() { return this.stir + this.trapped; }
  // For other players' games (share.js). Last: dug by the player, not by a wild worm.
  netState(uid) { return [uid(this), r2(this.x), r2(this.z), r2(this.r), r2(this.L), r2(this.dig), r2(this.age), this.digging ? 1 : 0, r2(this.stir), r2(this.trapped), this.owner === this.mgr.world.player ? 1 : 0]; }
  netHear(e) {
    if (Math.abs(e[1] - this.x) + Math.abs(e[2] - this.z) + Math.abs(e[3] - this.r) > 0.02) { this.x = e[1]; this.z = e[2]; this.r = e[3]; this.built = -1; }
    this.L = e[4]; this.dig = clamp(e[5], 0, 1); this.age = Math.max(0, e[6]); this.digging = !!e[7]; this.idle = 0;
    this.stir = clamp(e[8], 0, 3); this.trapped = clamp(e[9], 0, 3); this.own = !!e[10]; this.missed = 0;
  }

  makeMesh() {
    const n = (RS + 2) * AS;   // the last ring is a skirt hanging under the outer edge
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(n * 3); this.col = new Float32Array(n * 3); this.uv = new Float32Array(n * 2);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2));
    g.setAttribute('sandDepth', new THREE.BufferAttribute(new Float32Array(n).fill(40), 1));
    g.setAttribute('rockness', new THREE.BufferAttribute(new Float32Array(n), 1));
    g.setAttribute('pitKeep', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1));
    const idx = [];
    for (let k = 0; k <= RS; k++) for (let a = 0; a < AS; a++) {
      const a1 = (a + 1) % AS;
      const v = k * AS + a, b = k * AS + a1, c = (k + 1) * AS + a, d = (k + 1) * AS + a1;
      idx.push(v, b, c, c, b, d);   // wound to face up
    }
    g.setIndex(idx);
    this.geo = g;
    this.mesh = new THREE.Mesh(g, this.mgr.material);
    this.mesh.visible = false;
    this.mgr.world.scene.add(this.mesh);
  }

  rebuild() {
    const { pos, col, uv } = this, c = new THREE.Color();
    // The ground under it (colour, depth, slope), looked up again only when the pit has moved or grown.
    let G = this.land;
    const known = G && G.x === this.x && G.z === this.z && G.r === this.r;
    if (!known) { const n = (RS + 1) * AS; G = this.land = { x: this.x, z: this.z, r: this.r, tone: new Float64Array(n), depth: new Float64Array(n), nor: new Float64Array(n * 3) }; }
    const fresh = 0.35 + 0.65 * this.fill;                 // freshly dug sand is darker; it pales as it settles
    const e = Math.max(0.03, this.r * 0.012);              // the outer edge tucks just under the sand
    for (let k = 0; k <= RS; k++) {
      const rho = (RIM * k) / RS;
      const tuck = -e * smooth(rho, RIM * 0.88, RIM);
      for (let a = 0; a < AS; a++) {
        const ang = (a / AS) * Math.PI * 2, x = this.x + Math.cos(ang) * rho * this.r, z = this.z + Math.sin(ang) * rho * this.r;
        const v = k * AS + a;
        pos[v * 3] = x; pos[v * 3 + 1] = groundAt(x, z) + tuck; pos[v * 3 + 2] = z;
        if (!known) { G.tone[v] = toneAt(x, z); G.depth[v] = surfaceInfo(x, z).depth; }
        const tone = G.tone[v];
        if (tone < 0.5) c.copy(cSandDark).lerp(cSand, tone * 2); else c.copy(cSand).lerp(cSandLight, (tone - 0.5) * 2);
        const sd = G.depth[v];
        if (sd < 16) c.lerp(cShallow, (1 - Math.max(0, sd) / 16) * 0.35);   // thin sand over rock reads greyer, as on the terrain
        const churn = rho < 1 ? 1 : 1 - smooth(rho, 1, RIM * 0.95);
        c.lerp(cChurn, churn * 0.4 * fresh * Math.min(1, this.dig * 2));
        col[v * 3] = c.r; col[v * 3 + 1] = c.g; col[v * 3 + 2] = c.b;
        uv[v * 2] = (x * cw + z * sw) / 7; uv[v * 2 + 1] = (-x * sw + z * cw) / 7;
      }
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.computeVertexNormals();
    // Toward the outer edge, light and shade it exactly as the terrain around
    // it (the terrain's own normals, 4 m apart), so there's no seam.
    const nor = this.geo.attributes.normal.array, E = 4;
    for (let k = 0; k <= RS; k++) {
      const rho = (RIM * k) / RS, out = smooth(rho, 1.05, RIM);
      for (let a = 0; a < AS; a++) {
        const v = k * AS + a, x = pos[v * 3], z = pos[v * 3 + 2];
        let ny = nor[v * 3 + 1];
        if (out > 0) {
          if (known) tn.fromArray(G.nor, v * 3);
          else tn.set(groundBase(x - E, z) - groundBase(x + E, z), 2 * E, groundBase(x, z - E) - groundBase(x, z + E)).normalize().toArray(G.nor, v * 3);
          tm.set(nor[v * 3], nor[v * 3 + 1], nor[v * 3 + 2]).lerp(tn, out).normalize();
          nor[v * 3] = tm.x; nor[v * 3 + 1] = tm.y; nor[v * 3 + 2] = tm.z;
          ny = tm.y;
        }
        // Slopes darker, as on the dunes (the terrain's own rule at the edge).
        const f = clamp((1 - ny) * (0.6 + (0.5 - 0.6) * out), 0, 1);
        col[v * 3] += (cSandDark.r - col[v * 3]) * f; col[v * 3 + 1] += (cSandDark.g - col[v * 3 + 1]) * f; col[v * 3 + 2] += (cSandDark.b - col[v * 3 + 2]) * f;
      }
    }
    // Skirt: a short curtain down from the outer edge, so where the terrain
    // beyond (drawn coarser than the pit) sits a little lower, there's no gap.
    const skirt = 1.5 + this.r * 0.04;
    for (let a = 0; a < AS; a++) {
      const s = RS * AS + a, d = (RS + 1) * AS + a;
      for (let c = 0; c < 3; c++) { pos[d * 3 + c] = pos[s * 3 + c]; nor[d * 3 + c] = nor[s * 3 + c]; col[d * 3 + c] = col[s * 3 + c]; }
      pos[d * 3 + 1] -= skirt;
      uv[d * 2] = uv[s * 2]; uv[d * 2 + 1] = uv[s * 2 + 1];
    }
    this.geo.attributes.normal.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
    this.geo.attributes.uv.needsUpdate = true;
    this.geo.computeBoundingSphere();
    this.built = this.depth;
  }

  dispose() {
    this.removed = true;
    this.mgr.world.scene.remove(this.mesh);
    this.geo.dispose();
    if (this.lurker && this.lurker.lurk === this) this.lurker.lurk = null;
  }
}

export class Pits {
  constructor(world, material, uPits) {
    this.world = world; this.material = material; this.uPits = uPits;
    this.list = [];
    setPitHooks({ offset: (x, z) => this.offset(x, z), food: (x, z) => this.foodAt(x, z), graze: (x, z, r, a) => this.graze(x, z, r, a) });
  }

  // ---------------------------------------------------------------- queries
  // How far the ground at (x, z) is lowered (or raised, on a rim) by pits.
  offset(x, z) {
    let h = 0;
    for (const p of this.list) {
      if (p.depth <= 0) continue;
      const dx = x - p.x, dz = z - p.z, R = p.r * RIM, d2 = dx * dx + dz * dz;
      if (d2 >= R * R) continue;
      h += funnel(Math.sqrt(d2) / p.r) * p.depth;
    }
    return h;
  }
  // The pit (if any) with (x, z) inside it, within `inside` radii of its middle.
  at(x, z, inside = 1) {
    let best = null, bd = Infinity;
    for (const p of this.list) {
      const rho = Math.hypot(x - p.x, z - p.z) / p.r;
      if (rho < inside && rho < bd) { bd = rho; best = p; }
    }
    return best;
  }
  // Plankton in pits: churned up all over the funnel, and heaped at the bottom.
  foodAt(x, z) {
    let f = 0;
    for (const p of this.list) {
      if (p.dig <= 0) continue;
      const d = Math.hypot(x - p.x, z - p.z), rho = d / p.r;
      if (rho >= 1.05) continue;
      const bottom = 1 - smooth(rho, 0.15, 0.45 + Math.min(0.25, 3 / p.r));   // small pits: the heap covers more of them
      f += p.stir * (1 - smooth(rho, 0.9, 1.05)) + p.trapped * bottom;
    }
    return f;
  }
  // A worm feeding through a pit eats what's there (see ecology.graze).
  graze(x, z, r, amount) {
    for (const p of this.list) {
      const d = Math.hypot(x - p.x, z - p.z);
      if (d > p.r + r) continue;
      const share = Math.min(1, amount * (2 * r + 6) / (2 * p.r + 6));
      const heap = d < p.r * 0.5 + r ? 1 - Math.min(1, share * 1.5) : 1;
      p.stir *= 1 - share; p.trapped *= heap;
      if (p.net) { p.ateS = (p.ateS ?? 1) * (1 - share); p.ateT = (p.ateT ?? 1) * heap; }   // (its own game is told)
    }
  }
  // Drift for something small lying on the sand (a sandling, plankton): down
  // the slope toward the middle. Returns {x, z} to add, or null.
  slide(x, z, size, dt, out = { x: 0, z: 0 }) {
    for (const p of this.list) {
      if (p.danger < 0.15 || p.r < size * 3) continue;
      const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz), rho = d / p.r;
      if (rho >= 1 || d < 1e-4) continue;
      const v = (0.5 + 1.6 * p.danger) * Math.min(1, 0.5 + p.r / 8) * steep(rho) * dt;
      out.x = (dx / d) * Math.min(v, d); out.z = (dz / d) * Math.min(v, d);
      return out;
    }
    return null;
  }
  // The pit that traps a worm of size L whose head is at (x, z) (not its own,
  // dug by a worm at least its size, deep enough), or null.
  trapFor(who, L, x, z) {
    for (const p of this.list) {
      if (p.owner === who || p.danger < TRAP || L > p.L * 1.0001 || this.family(p, who)) continue;
      if (Math.hypot(x - p.x, z - p.z) < p.r * 0.98) return p;
    }
    return null;
  }

  // You, your mates and your young are one family: a pit dug by any of you
  // never traps (or gets filled in by) another of you.
  family(p, who) {
    const P = this.world.player, kin = (o) => !!o && (o === P || o.child || o.myMate);
    return kin(who) && kin(p.owner);
  }

  // ---------------------------------------------------------------- digging
  // Called every frame for a worm that might be digging: tracks how tightly
  // and how long it has been circling under the sand, and digs (or deepens)
  // the pit at the middle of its circle. Returns its dig state:
  // { prog: seconds of circling, pit }.
  digTick(o, dt, head, yaw, speed, under, L, D, turnMax) {
    const s = o.digS || (o.digS = { yaw, rate: 0, prog: 0, cx: head.x, cz: head.z, rho: 0, pit: null });
    const dy = angleTo(s.yaw, yaw); s.yaw = yaw;
    const inst = dy / Math.max(dt, 1e-3);
    s.rate += (inst - s.rate) * Math.min(1, dt / 0.8);
    const ar = Math.abs(s.rate);
    // Turning hard right now as well as for the last moment: the smoothed turn
    // rate lingers after you straighten out, and would otherwise make it look
    // as if you were swimming one huge circle somewhere else.
    s.turnT = Math.abs(inst) > turnMax * 0.3 && Math.sign(inst) === Math.sign(s.rate) ? 0 : (s.turnT || 0) + dt;
    let circling = false;
    if (under && speed > 0.15 && ar > turnMax * 0.45 && s.turnT < 0.25) {
      // The middle of the circle you're swimming: off to the side you're turning toward.
      const rho = speed / ar, sg = Math.sign(s.rate);
      const cx = head.x + Math.cos(yaw) * sg * rho, cz = head.z - Math.sin(yaw) * sg * rho;
      if (s.prog <= 0.01) { s.cx = cx; s.cz = cz; s.rho = rho; }
      const cur = s.pit && !s.pit.removed && !s.pit.collapsing ? s.pit : null;
      const stillIn = cur && Math.hypot(cx - cur.x, cz - cur.z) < cur.r * 0.9;
      if (!stillIn && Math.hypot(cx - s.cx, cz - s.cz) > s.rho * 0.9 + D * 2) {
        // Circling somewhere else now: start again there (circle a moment more before a new pit forms).
        s.prog = 0; s.cx = cx; s.cz = cz; s.rho = rho; s.pit = null;
      } else {
        const k = Math.min(1, dt / 2);
        s.cx += (cx - s.cx) * k; s.cz += (cz - s.cz) * k; s.rho += (rho - s.rho) * k;
        s.prog += dt; circling = true;
      }
    } else s.prog = Math.max(0, s.prog - dt * 0.6);

    // Only while you're actually circling does it dig (stop, and it starts to fill in).
    if (circling && s.prog >= FORM_TIME) {
      let p = s.pit && !s.pit.removed && !s.pit.collapsing ? s.pit : null;
      if (!p) {
        // Back to a pit of yours? Carry on deepening it. Otherwise a new one.
        for (const q of this.list) if (q.owner === o && !q.collapsing && Math.hypot(q.x - s.cx, q.z - s.cz) < q.r * 0.7) p = q;
        if (p) s.prog = Math.max(s.prog, FORM_TIME + p.dig * p.fill * (DIG_TIME - FORM_TIME));
        else p = this.add(o, s.cx, s.cz, Math.max(s.rho + D * 1.2, D * 2), L);
        s.pit = p;
      }
      if (p) {
        p.digging = true; p.idle = 0; p.age = 0;
        const dig = Math.min(1, (s.prog - FORM_TIME) / (DIG_TIME - FORM_TIME));
        if (p.dig < 1) {
          // Still forming: it centres on your circle and is as wide as it is.
          p.r += (Math.max(s.rho + D * 1.2, D * 2) - p.r) * Math.min(1, dt * 0.6); p.x += (s.cx - p.x) * Math.min(1, dt); p.z += (s.cz - p.z) * Math.min(1, dt);
        }
        p.dig = Math.max(p.dig, dig);
        p.L = Math.max(p.L, L);
      }
    }
    return s;
  }

  add(owner, x, z, r, L) {
    const own = this.list.filter((p) => !p.net);
    if (own.length >= MAX_PITS) {
      // Make room: the most filled-in pit that nobody's digging goes.
      // (Wild worms' pits go before yours and your family's; one being dug only if every pit is.)
      const P = this.world.player, score = (p) => (p.owner === owner ? 1e6 : 0) + (p.digging ? 1e3 : 0) + (this.family(p, P) ? 10 : 0) + p.fill;
      let worst = null;
      for (const p of own) if (p.owner !== owner || !p.digging) if (!worst || score(p) < score(worst)) worst = p;
      if (!worst) return null;
      this.remove(worst);
    }
    const p = new Pit(this, owner, x, z, r, L);
    this.list.push(p);
    return p;
  }
  remove(p) { p.dispose(); this.list = this.list.filter((q) => q !== p); }
  clear() { for (const p of this.list) p.dispose(); this.list = []; }

  // Fill a pit in (a much bigger worm crossed it): it caves in, in a burst of sand.
  fillIn(p) {
    if (p.collapsing) return;
    p.collapsing = true;
    if (p.net && this.world.share) this.world.share.send(p.from, { a: 'fill', u: p.uid });   // (another player's: their game is told)
    // Whoever was lurking in it ends up buried under the sand.
    if (p.lurker) { const l = p.lurker; if (l.lurk === p) { l.lurk = null; l.deep = true; } if (l.lurkPit === p) { l.lurkPit = null; l.buriedT = 6; } }
    const S = this.world.sand, n = Math.min(80, 20 + p.r * 4);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, rr = p.r * Math.sqrt(Math.random()), x = p.x + Math.cos(a) * rr, z = p.z + Math.sin(a) * rr;
      S.emit(x, groundBase(x, z) + 0.1, z, rnd(-1, 1) * p.r * 0.2, rnd(0.5, 1.5) * Math.sqrt(p.r), rnd(-1, 1) * p.r * 0.2, rnd(1, 2), p.r * 0.1, p.r * 0.4, 0.5, Math.random() < 0.5 ? cDust : cDustDark, 1, -4);
    }
  }

  // ---------------------------------------------------------------- multiplayer (share.js)
  // Pits dug here are sent to the others; theirs are copies here (net set), dug and kept by their game.
  netList(x, z, range) {
    const S = this.world.share;
    return this.list.filter((p) => !p.net && !p.collapsing && Math.hypot(p.x - x, p.z - z) < range + p.r).map((p) => p.netState((o) => S.uid(o)));
  }
  netSee(from, list) {
    const seen = new Set();
    for (const e of list.slice(0, MAX_PITS)) {
      if (!Array.isArray(e) || typeof e[0] !== 'string' || e.length < 11 || !e.slice(1, 11).every(Number.isFinite) || !(e[3] > 0 && e[3] < 2000)) continue;
      seen.add(e[0]);
      let p = this.list.find((q) => q.net && q.uid === e[0]);
      if (p && p.collapsing) continue;
      if (!p) { p = new Pit(this, { netId: from }, e[1], e[2], e[3], e[4]); p.net = true; p.uid = e[0]; p.from = from; this.list.push(p); }
      p.netHear(e);
    }
    for (const p of [...this.list]) if (p.net && p.from === from && !p.collapsing && !seen.has(p.uid) && (p.missed = (p.missed || 0) + 1) >= 2) this.remove(p);
  }
  netDrop(from) { for (const p of [...this.list]) if (p.net && p.from === from) this.remove(p); }
  netGrazed(send) {
    for (const p of this.list) if (p.net && ((p.ateS ?? 1) < 0.999 || (p.ateT ?? 1) < 0.999)) { send(p.from, { a: 'graze', u: p.uid, s: p.ateS, t: p.ateT }); p.ateS = p.ateT = 1; }
  }
  netGraze(uid, s, t) {
    const p = this.list.find((q) => !q.net && q.uid === uid);
    if (p && s >= 0 && s <= 1 && t >= 0 && t <= 1) { p.stir *= s; p.trapped *= t; }
  }
  netFill(uid) {
    const p = this.list.find((q) => !q.net && q.uid === uid);
    if (!p || p.collapsing) return;
    this.fillIn(p);
    if (p.owner === this.world.player) this.world.player.say('A worm far bigger than you crossed your pit and filled it in!', 4);
  }

  // ---------------------------------------------------------------- per frame
  update(dt, player, camX, camZ) {
    const W = this.world;
    // Big worms crossing a small worm's pit fill it in.
    const movers = [];
    if (player.stage === 'worm' && player.worm) movers.push({ who: player, L: player.worm.L, x: player.worm.head.x, z: player.worm.head.z });
    if (W.rivals) for (const r of W.rivals.list) if (!r.removed && !r.remote && r.state !== 'eaten') movers.push({ who: r, L: r.L, x: r.worm.head.x, z: r.worm.head.z });
    if (W.worms) for (const g of W.worms.list) if (g.head && g.state !== 'deep') movers.push({ who: g, L: (g.len || g.L || 0) * 0.6, x: g.head.x, z: g.head.z });
    for (const p of this.list) {
      if (p.collapsing) continue;
      for (const m of movers) {
        if (m.who === p.owner || m.L < p.L * FILL_RATIO || this.family(p, m.who)) continue;
        if (Math.hypot(m.x - p.x, m.z - p.z) < p.r) {
          this.fillIn(p);
          if (m.who === player && Math.hypot(camX - p.x, camZ - p.z) < 2000) player.say('You swim over a small worm\'s pit and fill it in.', 3);
          if (p.owner === player) player.say('A worm far bigger than you crossed your pit and filled it in!', 4);
          break;
        }
      }
    }

    for (const p of [...this.list]) {
      if (p.digging) { p.idle += dt; if (p.idle > 1) p.digging = false; }
      else p.age += dt;
      if (p.collapsing) p.collapse = Math.min(1, p.collapse + dt / 1.5);
      if ((!p.digging && p.age >= PIT_LIFE) || p.collapse >= 1) { this.remove(p); continue; }
      // Deepens fastest at first, so even a part-dug funnel is plain to see.
      p.depth = p.maxDepth * (1 - (1 - p.dig) ** 2) * p.fill * (1 - p.collapse);

      // Food: churning brings plankton up from below (a little richer than the
      // richest open sand); then it slides down and heaps up at the bottom,
      // and more keeps trickling in from round about.
      if (p.digging) p.stir += (1.15 * p.nutr * p.dig - p.stir) * Math.min(1, dt * 0.8);
      else { const m = p.stir * dt / 45; p.stir -= m; p.trapped += m; }
      p.trapped = Math.min(2.2 * p.nutr, p.trapped + dt * 0.012 * p.nutr * p.fill * p.dig);
      if (p.lurker && (p.lurker.removed || (p.lurker.lurk !== p && p.lurker.lurkPit !== p))) p.lurker = null;

      const cd = Math.hypot(p.x - camX, p.z - camZ), near = cd < 900 + p.r * 8;
      p.mesh.visible = p.depth > 0.002 && cd < 6000;
      if (p.mesh.visible && Math.abs(p.depth - p.built) > Math.max(0.004, p.depth * 0.004)) p.rebuild();
      if (near) this.effects(p, dt);
    }

    // The terrain shader cuts the ground out inside each pit.
    // (More than it can take, with other players' pits: the nearest are shown.)
    const u = this.uPits.value;
    let show = this.list;
    if (show.length > u.length) {
      show = [...show].sort((a, b) => Math.hypot(a.x - camX, a.z - camZ) - a.r - (Math.hypot(b.x - camX, b.z - camZ) - b.r));
      for (const p of show.slice(u.length)) p.mesh.visible = false;
    }
    for (let i = 0; i < u.length; i++) {
      const p = show[i];
      if (p && p.mesh.visible) u[i].set(p.x, p.z, p.r * CUT, 0); else u[i].set(0, 0, 0, 0);
    }

    this.sinkHarvesters(dt, player);
  }

  // Dust while it's being dug; sand trickling down the slope as it fills back in.
  effects(p, dt) {
    const W = this.world;
    if (p.digging) {
      const n = Math.floor(dt * (4 + p.r * 0.4) + Math.random());
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.28, rr = p.r * Math.sqrt(Math.random()) * 1.1, x = p.x + Math.cos(a) * rr, z = p.z + Math.sin(a) * rr;
        const sz = Math.max(0.3, p.r * 0.35);
        W.dust.emit(x, groundAt(x, z) + sz * 0.2, z, rnd(-0.3, 0.3) * sz, rnd(0.4, 1) * Math.sqrt(sz), rnd(-0.3, 0.3) * sz, rnd(3, 5.5), sz * 0.6, sz * 2.2, 0.32, Math.random() < 0.5 ? cDust : cDustDark, 0.8, 0.15);
      }
      const m = Math.floor(dt * (10 + p.r * 2) + Math.random());
      for (let i = 0; i < m; i++) {
        const a = Math.random() * 6.28, rr = p.r * rnd(0.3, 1.1), x = p.x + Math.cos(a) * rr, z = p.z + Math.sin(a) * rr, sp = Math.sqrt(p.r) * 0.8;
        W.sand.emit(x, groundAt(x, z) + 0.05, z, rnd(-1, 1) * sp, rnd(0.5, 1.5) * sp, rnd(-1, 1) * sp, rnd(0.6, 1.2), p.r * 0.03 + 0.02, p.r * 0.1 + 0.05, 0.5, cDust, 1, -5);
      }
    } else if (p.dig > 0.3 && !p.collapsing) {
      // Streams of sand running down the slope toward the middle.
      const n = Math.floor(dt * (5 + p.r * 0.8) * (0.4 + 0.6 * p.fill) + Math.random());
      const v = 0.35 + 0.12 * Math.sqrt(p.r);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.28, r0 = p.r * rnd(0.85, 1.02), x = p.x + Math.cos(a) * r0, z = p.z + Math.sin(a) * r0;
        const run = r0 - p.r * 0.2, life = Math.min(run / v, 6);
        const slope = (groundAt(x, z) - groundAt(p.x + Math.cos(a) * p.r * 0.2, p.z + Math.sin(a) * p.r * 0.2)) / run;
        const sz = clamp(p.r * 0.025, 0.03, 1.2);
        W.sand.emit(x, groundAt(x, z) + sz * 0.3, z, -Math.cos(a) * v, -slope * v, -Math.sin(a) * v, life, sz, sz * 0.6, 0.55, Math.random() < 0.6 ? cDust : cDustDark, 0, 0);
      }
    }
  }

  // A harvester inside a big enough pit sinks: its carrier races to lift it
  // out, but once it's sunk past its tracks the sand won't let go.
  sinkHarvesters(dt, player) {
    const C = this.world.convoys;
    if (!C) return;
    for (const c of C.list) {
      if (c.lost || c.removed) continue;
      if (c.net) {
        // The host's: it says how far it has sunk.
        c.sinkPit = c.sink > 0 ? this.at(c.hvPos.x, c.hvPos.z) : null;
        if (!c.sinkAlarm && c.sink > 0.04 && player.worm && Math.hypot(player.worm.head.x - c.hvPos.x, player.worm.head.z - c.hvPos.z) < 1500) { c.sinkAlarm = true; player.say('The harvester is sinking into the pit! Its carrier is coming to lift it out.', 4); }
        continue;
      }
      if (c.attached) { c.sink = Math.max(0, (c.sink || 0) - dt * 0.3); continue; }
      let pit = null;
      for (const p of this.list) if (p.r >= HARVESTER_PIT_R && p.danger > TRAP && Math.hypot(c.hvPos.x - p.x, c.hvPos.z - p.z) < p.r * 0.85) pit = p;
      if (!pit) { c.sink = Math.max(0, (c.sink || 0) - dt * 0.01); continue; }
      c.sinkPit = pit;
      c.sink = Math.min(1, (c.sink || 0) + (dt * pit.danger) / SINK_TIME);
      if (c.harvesterMode === 'harvest') { c.harvesterMode = 'ground'; c.field.harvesting = false; }
      const seen = player.worm && Math.hypot(player.worm.head.x - c.hvPos.x, player.worm.head.z - c.hvPos.z) < 1500;
      if (!c.sinkAlarm && c.sink > 0.04) {
        c.sinkAlarm = true;
        if (c.carrierState === 'standby' || c.carrierState === 'climbAway') { c.urgent = true; c.setState('fetch'); }
        if (seen) player.say('The harvester is sinking into the pit! Its carrier is coming to lift it out.', 4);
      }
      if (c.sink >= 1) {
        const g = groundAt(pit.x, pit.z);
        c.lose({ head: new THREE.Vector3(pit.x, g, pit.z), R: pit.r * 0.3, vel: new THREE.Vector3() }, { blast: 0.4, reach: pit.r * 0.4 });
        if (pit.net && pit.own) this.world.share.send(pit.from, { a: 'pitWin' });
        if (pit.owner === player) {
          player.wreckedHarvester();
          player.rewardNote = 'Your sinkhole swallowed the harvester! Its spice spills down to you: +8 levels.';
          player.say(player.rewardNote, 7);
        } else if (seen) player.say('The sand swallowed the harvester!', 4);
      }
    }
  }
}
