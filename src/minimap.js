// Map of the whole desert: terrain, stronghold, spice fields, convoys, threats
// and the camera. Click it to jump the camera there.
import { surfaceInfo, HALF, BASE } from './terrain.js';
import { senseLocal, pocketsNear } from './ecology.js';

const SIZE = 210;

export class Minimap {
  constructor(world, onJump) {
    this.world = world;
    this.canvas = document.createElement('canvas');
    this.canvas.id = 'minimap';
    const dpr = Math.min(window.devicePixelRatio, 2);
    this.canvas.width = this.canvas.height = SIZE * dpr;
    this.canvas.style.width = this.canvas.style.height = SIZE + 'px';
    document.body.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');
    this.ctx.scale(dpr, dpr);
    this.bg = this.renderBackground();
    this.canvas.addEventListener('pointerdown', (e) => {
      const r = this.canvas.getBoundingClientRect();
      onJump(this.toWorld(e.clientX - r.left), this.toWorld(e.clientY - r.top));
    });
  }

  toMap(v) { return ((v + HALF) / (2 * HALF)) * SIZE; }
  toWorld(p) { return (p / SIZE) * 2 * HALF - HALF; }

  renderBackground() {
    const N = 140;
    const c = document.createElement('canvas');
    c.width = c.height = N;
    const g = c.getContext('2d');
    const img = g.createImageData(N, N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = -HALF + ((i + 0.5) / N) * 2 * HALF, z = -HALF + ((j + 0.5) / N) * 2 * HALF;
      const info = surfaceInfo(x, z);
      const o = (j * N + i) * 4;
      if (info.rock) { img.data[o] = 92; img.data[o + 1] = 70; img.data[o + 2] = 56; }
      else {
        const k = Math.max(0, Math.min(1, (info.surface + 30) / 130));
        img.data[o] = 170 + k * 60; img.data[o + 1] = 110 + k * 45; img.data[o + 2] = 70 + k * 30;
      }
      img.data[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  // Sense view: a close-up of the hidden food map around you, with water pockets.
  // It turns with you: the way you're facing is always up (N on the rim shows north).
  drawSense(cx, cz, yaw = Math.PI) {
    const g = this.ctx, span = this.senseSpan || 1600;
    const now = performance.now();
    const pad = 1.25;   // a bit wider than the view, so turning never shows an edge
    if (!this.local || now - this.localT > 2500 || Math.hypot(cx - this.localX, cz - this.localZ) > span * 0.08) {
      // Worked out a few rows a frame (all at once the first time), then swapped in.
      const j = this.job || (this.job = { x: cx, z: cz, span: span * pad }), pic = senseLocal(j.x, j.z, j.span, 72, j, this.local ? 12 : 72);
      if (pic) { this.local = pic; this.localT = now; this.localX = j.x; this.localZ = j.z; this.job = null; }
    }
    const k = SIZE / span, ox = (this.localX - cx) * k, oz = (this.localZ - cz) * k;
    const turn = yaw - Math.PI;   // facing north (−z) needs no turn
    g.imageSmoothingEnabled = true;
    g.clearRect(0, 0, SIZE, SIZE);
    g.save();
    g.beginPath(); g.arc(SIZE / 2, SIZE / 2, SIZE / 2, 0, Math.PI * 2); g.clip();
    g.fillStyle = '#1d1510'; g.fillRect(0, 0, SIZE, SIZE);
    g.translate(SIZE / 2, SIZE / 2); g.rotate(turn); g.translate(-SIZE / 2, -SIZE / 2);
    g.drawImage(this.local, ox - SIZE * (pad - 1) / 2, oz - SIZE * (pad - 1) / 2, SIZE * pad, SIZE * pad);
    for (const p of pocketsNear(cx, cz, span * 0.75)) {
      const px = SIZE / 2 + (p.x - cx) * k, pz = SIZE / 2 + (p.z - cz) * k;
      g.fillStyle = `rgba(120, 200, 255, ${0.35 + 0.65 * p.water})`;
      g.beginPath(); g.arc(px, pz, Math.max(3.5, p.r * k), 0, Math.PI * 2); g.fill(); g.strokeStyle = 'rgba(10,30,50,0.8)'; g.stroke();
    }
    for (const wm of this.world.worms.list) {
      if (wm.state === 'deep') continue;
      const px = SIZE / 2 + (wm.head.x - cx) * k, pz = SIZE / 2 + (wm.head.z - cz) * k;
      if (px < -10 || pz < -10 || px > SIZE + 10 || pz > SIZE + 10) continue;
      g.fillStyle = '#ff3b2f'; g.beginPath(); g.arc(px, pz, 4, 0, Math.PI * 2); g.fill();
    }
    for (const r of this.rivals || []) {
      if (r.removed || r.isDeep || r.child || r.myMate) continue;
      const px = SIZE / 2 + (r.head.x - cx) * k, pz = SIZE / 2 + (r.head.z - cz) * k;
      const coming = r.mgr && r.mgr.engaged === r;   // the one coming for you / fighting you
      g.fillStyle = coming ? '#ff7a2f' : '#ffb347'; g.strokeStyle = '#3a1d00'; g.lineWidth = coming ? 2 : 1;
      g.beginPath(); g.arc(px, pz, coming ? 5.5 : 4, 0, Math.PI * 2); g.fill(); g.stroke();
    }
    for (const mate of (this.player && this.player.mates) || []) {
      if (mate.removed) continue;
      g.fillStyle = '#b46cff'; g.strokeStyle = '#ffffff'; g.lineWidth = 2;
      g.beginPath(); g.arc(SIZE / 2 + (mate.head.x - cx) * k, SIZE / 2 + (mate.head.z - cz) * k, 5.5, 0, Math.PI * 2); g.fill(); g.stroke();
    }
    // Patrols: a pale green-grey square with a dark edge.
    for (const p of this.patrols || []) {
      const px = SIZE / 2 + (p.x - cx) * k, pz = SIZE / 2 + (p.z - cz) * k;
      g.fillStyle = '#c8d0a8'; g.strokeStyle = '#1e2414'; g.lineWidth = 1.5;
      g.fillRect(px - 4, pz - 4, 8, 8); g.strokeRect(px - 4, pz - 4, 8, 8);
    }
    // Other players: a yellow star-ish dot with a dark ring.
    for (const o of this.players || []) {
      const px = SIZE / 2 + (o.x - cx) * k, pz = SIZE / 2 + (o.z - cz) * k;
      g.fillStyle = '#ffe14d'; g.strokeStyle = '#2a1600'; g.lineWidth = 2.5;
      g.beginPath(); g.arc(px, pz, 6.5, 0, Math.PI * 2); g.fill(); g.stroke();
      g.fillStyle = o.sex === 'F' ? '#e0569b' : '#2f6fd8'; g.beginPath(); g.arc(px, pz, 2.6, 0, Math.PI * 2); g.fill();
    }
    // Your eggs and your young.
    if (this.brood) {
      for (const c of this.brood.clutches) {
        g.fillStyle = '#f1e6cf'; g.strokeStyle = '#5a4630'; g.lineWidth = 1.5;
        g.beginPath(); g.ellipse(SIZE / 2 + (c.x - cx) * k, SIZE / 2 + (c.z - cz) * k, 5, 3.6, 0, 0, Math.PI * 2); g.fill(); g.stroke();
      }
      for (const y of this.brood.young) {
        g.fillStyle = y.sex === 'F' ? '#ff8fc8' : '#7fb4ff'; g.strokeStyle = '#ffffff'; g.lineWidth = 1;
        g.beginPath(); g.arc(SIZE / 2 + (y.x - cx) * k, SIZE / 2 + (y.z - cz) * k, y.stage === 'worm' ? 3.5 : y.stage === 'sandling' ? 2.6 : 2, 0, Math.PI * 2); g.fill(); g.stroke();
      }
    }
    // The worm's sense target: the best plankton patch in range.
    const pl = this.player;
    if (pl.stage === 'worm' && pl.sense) {
      const px = SIZE / 2 + (pl.sense.x - cx) * k, pz = SIZE / 2 + (pl.sense.z - cz) * k;
      g.strokeStyle = '#b6ff8a'; g.lineWidth = 2;
      g.beginPath(); g.arc(px, pz, 7, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.moveTo(SIZE / 2, SIZE / 2); g.lineTo(px, pz); g.globalAlpha = 0.4; g.stroke(); g.globalAlpha = 1;
    }
    g.restore();
    // Who holds this land, a challenger, a bloom or falling star: on the rim if it's further off.
    const spot = (x, z) => {
      const dx = (x - cx) * k, dz = (z - cz) * k, c = Math.cos(turn), n = Math.sin(turn);
      const X = dx * c - dz * n, Y = dx * n + dz * c, q = Math.min(1, (SIZE / 2 - 9) / Math.max(1e-6, Math.hypot(X, Y)));
      return { x: SIZE / 2 + X * q, y: SIZE / 2 + Y * q };
    };
    if (this.lands) this.lands.drawSense(g, spot);
    if (this.events) this.events.drawSense(g, spot);
    // You: an arrow pointing the way you face (always up).
    g.fillStyle = '#ffffff'; g.strokeStyle = '#000'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(SIZE / 2, SIZE / 2 - 7); g.lineTo(SIZE / 2 + 5, SIZE / 2 + 5); g.lineTo(SIZE / 2, SIZE / 2 + 2); g.lineTo(SIZE / 2 - 5, SIZE / 2 + 5); g.closePath(); g.fill(); g.stroke();
    // North on the rim.
    const nx = SIZE / 2 + Math.sin(turn) * (SIZE / 2 - 10), ny = SIZE / 2 - Math.cos(turn) * (SIZE / 2 - 10);
    g.font = 'bold 11px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = 'rgba(0,0,0,0.55)'; g.beginPath(); g.arc(nx, ny, 7.5, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#ffffff'; g.fillText('N', nx, ny + 0.5);
    g.textAlign = 'start'; g.textBaseline = 'alphabetic';
    g.font = '10px system-ui'; g.textAlign = 'center';
    g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(SIZE / 2 - 34, SIZE - 19, 68, 13);
    g.fillStyle = 'rgba(255,255,255,0.9)'; g.fillText(`sense ${(span / 1000).toFixed(1)} km`, SIZE / 2, SIZE - 9);
    g.textAlign = 'start';
  }

  draw(rig) {
    const g = this.ctx, w = this.world;
    const round = !!(this.sense && this.player && this.player.placed);
    this.canvas.style.borderRadius = round ? '50%' : '8px';
    if (round) { this.drawSense(this.player.x, this.player.z, this.player.yaw); return; }
    g.imageSmoothingEnabled = true;
    g.drawImage(this.bg, 0, 0, SIZE, SIZE);

    for (const f of w.fields.list) {
      g.fillStyle = `rgba(190, 70, 20, ${0.35 + 0.65 * f.amount})`;
      g.beginPath(); g.arc(this.toMap(f.x), this.toMap(f.z), Math.max(1.5, (f.r / (2 * HALF)) * SIZE * 1.6), 0, Math.PI * 2); g.fill();
    }

    // Sandstorms: brown blots, drifting with the wind.
    for (const s of this.storms || []) {
      g.fillStyle = `rgba(120, 72, 36, ${0.55 * s.k})`; g.strokeStyle = `rgba(70, 40, 18, ${0.8 * s.k})`; g.lineWidth = 1;
      g.beginPath(); g.arc(this.toMap(s.x), this.toMap(s.z), Math.max(3, (s.r / (2 * HALF)) * SIZE), 0, Math.PI * 2); g.fill(); g.stroke();
    }

    g.fillStyle = '#f4efe6'; g.strokeStyle = '#2b1a0e'; g.lineWidth = 1;
    const bx = this.toMap(BASE.x), bz = this.toMap(BASE.z);
    g.fillRect(bx - 4, bz - 4, 8, 8); g.strokeRect(bx - 4, bz - 4, 8, 8);

    for (const c of w.convoys.list) {
      for (const t of c.thopters) { g.fillStyle = '#e9e9e9'; g.fillRect(this.toMap(t.pos.x) - 1, this.toMap(t.pos.z) - 1, 2, 2); }
      g.fillStyle = '#ffd34d';
      g.fillRect(this.toMap(c.hvPos.x) - 2.5, this.toMap(c.hvPos.z) - 2.5, 5, 5);
      if (!c.attached) {
        g.strokeStyle = '#ffffff';
        g.beginPath(); g.arc(this.toMap(c.carPos.x), this.toMap(c.carPos.z), 3, 0, Math.PI * 2); g.stroke();
      }
    }
    // Worms: shown only when they betray themselves (or always in seismic view).
    for (const wm of w.worms.list) {
      if (wm.dormant || (wm.state === 'deep' && !this.seismic)) continue;
      const r = 2 + wm.D / 18;
      g.fillStyle = wm.state === 'breach' ? '#ff3b2f' : wm.state === 'surface' ? '#d0582a' : 'rgba(220,240,255,0.55)';
      g.beginPath(); g.arc(this.toMap(wm.head.x), this.toMap(wm.head.z), r, 0, Math.PI * 2); g.fill();
    }

    // Rival worms (only while you're a worm).
    for (const r of this.rivals || []) {
      if (r.removed || r.isDeep || r.child || r.myMate) continue;
      const coming = r.mgr && r.mgr.engaged === r;
      g.fillStyle = coming ? '#ff7a2f' : '#ffb347';
      g.beginPath(); g.arc(this.toMap(r.head.x), this.toMap(r.head.z), coming ? 4 : 2.5, 0, Math.PI * 2); g.fill();
    }
    // Your mate: purple with a white ring (shown even while deep).
    for (const mate of (this.player && this.player.mates) || []) {
      if (mate.removed) continue;
      g.fillStyle = '#b46cff'; g.strokeStyle = '#ffffff'; g.lineWidth = 1.5;
      g.beginPath(); g.arc(this.toMap(mate.head.x), this.toMap(mate.head.z), 4, 0, Math.PI * 2); g.fill(); g.stroke();
    }
    for (const p of this.patrols || []) {
      g.fillStyle = '#c8d0a8'; g.strokeStyle = '#1e2414'; g.lineWidth = 1;
      g.fillRect(this.toMap(p.x) - 2.5, this.toMap(p.z) - 2.5, 5, 5); g.strokeRect(this.toMap(p.x) - 2.5, this.toMap(p.z) - 2.5, 5, 5);
    }
    for (const o of this.players || []) {
      g.fillStyle = '#ffe14d'; g.strokeStyle = '#2a1600'; g.lineWidth = 2;
      g.beginPath(); g.arc(this.toMap(o.x), this.toMap(o.z), 5, 0, Math.PI * 2); g.fill(); g.stroke();
    }
    // Your eggs (a pale ring) and your young (blue for males, pink for females, bigger as they grow).
    const B = this.brood;
    if (B) {
      for (const c of B.clutches) {
        g.fillStyle = '#f1e6cf'; g.strokeStyle = '#5a4630'; g.lineWidth = 1.5;
        g.beginPath(); g.ellipse(this.toMap(c.x), this.toMap(c.z), 3.5, 2.6, 0, 0, Math.PI * 2); g.fill(); g.stroke();
      }
      for (const y of B.young) {
        g.fillStyle = y.sex === 'F' ? '#ff8fc8' : '#7fb4ff'; g.strokeStyle = '#ffffff'; g.lineWidth = 0.8;
        g.beginPath(); g.arc(this.toMap(y.x), this.toMap(y.z), y.stage === 'worm' ? 2.8 : y.stage === 'sandling' ? 2 : 1.4, 0, Math.PI * 2); g.fill(); g.stroke();
      }
    }
    if (this.lands) this.lands.drawMap(g, (v) => this.toMap(v), SIZE);
    if (this.events) this.events.drawMap(g, (v) => this.toMap(v));
    // You.
    if (this.player && this.player.placed) {
      const px = this.toMap(this.player.x), pz = this.toMap(this.player.z);
      g.fillStyle = '#7dffb0'; g.strokeStyle = '#0d2a1a'; g.lineWidth = 1;
      g.beginPath(); g.arc(px, pz, 3.5, 0, Math.PI * 2); g.fill(); g.stroke();
    }
    // Camera marker with view direction.
    const cx = this.toMap(rig.x), cz = this.toMap(rig.z);
    g.strokeStyle = '#ffffff'; g.lineWidth = 1.5;
    g.beginPath(); g.arc(cx, cz, 4, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.moveTo(cx, cz); g.lineTo(cx - Math.sin(rig.yaw) * 10, cz - Math.cos(rig.yaw) * 10); g.stroke();
  }
}
