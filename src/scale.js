// Size comparison panel, under the minimap: you beside a human, an ornithopter
// and a harvester, side on; as a worm, also your open mouth (seen head-on)
// beside a human. Each row is drawn to its own scale (whatever fits
// that pair), so you can always see both; sizes match the game's models.
// Click it to see it big, filling most of the screen; the X (or Esc) puts it back.
import { bodyLength, mouthWidth } from './player.js';

const SMALL_W = 140, SMALL_ROW = 27, BIG_ROW = 54, SMALL_TOP = 13, BIG_TOP = 20;
const heightFor = (rows, ROW, TOP) => TOP + ROW * rows + 3 + (rows > 3 ? Math.round(ROW * 0.32) : 0);   // the mouth row has labels under it

// The things to compare with (metres, from the models in models.js).
const OTHERS = [
  { name: 'Human', len: 0.6, h: 1.8, size: 1.8, label: '1.8 m', draw: drawHuman },
  { name: 'Ornithopter', len: 30.5, h: 16.3, size: 30.5, label: '30 m', draw: drawThopter },
  { name: 'Harvester', len: 131, h: 61.5, size: 131, label: '131 m', draw: drawHarvester },
];

export class ScalePanel {
  constructor() {
    const c = (this.canvas = document.createElement('canvas'));
    c.id = 'scale';
    c.className = 'play-only';
    c.title = 'Click to enlarge';
    this.g = c.getContext('2d');
    this.rows = 0; this.big = false; this.W = SMALL_W; this.ROW = SMALL_ROW; this.TOP = SMALL_TOP;
    // Big view: a dark backdrop behind it and an X to close it.
    this.back = document.createElement('div'); this.back.id = 'scale-back';
    this.close = document.createElement('button'); this.close.id = 'scale-close'; this.close.textContent = '✕'; this.close.title = 'Back to normal size (Esc)';
    document.body.append(this.back, c, this.close);
    c.addEventListener('click', () => { if (!this.big) this.setBig(true); });
    this.close.addEventListener('click', () => this.setBig(false));
    this.back.addEventListener('click', () => this.setBig(false));
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && this.big) this.setBig(false); });
    window.addEventListener('resize', () => { if (this.big) { this.rows = 0; this.key = ''; this.update(this.last); } });
    this.resize(3);
    this.key = '';
  }

  setBig(on) {
    this.big = on;
    document.body.classList.toggle('scale-big', on);
    this.rows = 0; this.key = '';
    this.update(this.last);
  }

  // The panel grows a row while you're a worm (the mouth comparison). Big, it
  // fills most of the screen: taller rows, and as wide as the screen allows.
  resize(rows) {
    if (rows === this.rows) return;
    this.rows = rows;
    const c = this.canvas, dpr = Math.min(2, window.devicePixelRatio || 1);
    let z = 1;
    if (this.big) {
      this.ROW = BIG_ROW; this.TOP = BIG_TOP;
      z = (window.innerHeight * 0.84) / heightFor(rows, BIG_ROW, BIG_TOP);
      this.W = Math.min((window.innerWidth * 0.9) / z, BIG_ROW * 9);
      z = Math.min(z, (window.innerWidth * 0.9) / this.W);
    } else { this.ROW = SMALL_ROW; this.W = SMALL_W; this.TOP = SMALL_TOP; }
    const H = heightFor(rows, this.ROW, this.TOP);
    c.width = Math.round(this.W * z * dpr); c.height = Math.round(H * z * dpr);
    c.style.width = this.W * z + 'px'; c.style.height = H * z + 'px';
    this.g.setTransform(dpr * z, 0, 0, dpr * z, 0, 0);
    if (this.big) {
      // Centre it, and put the X on its top-right corner.
      const left = (window.innerWidth - this.W * z) / 2, top = (window.innerHeight - H * z) / 2;
      c.style.left = left + 'px'; c.style.top = top + 'px';
      this.close.style.left = left + this.W * z - 40 + 'px'; this.close.style.top = top + 8 + 'px';
    } else { c.style.left = ''; c.style.top = ''; }
  }

  // What you look like now: length and height in metres, and how to draw it.
  you(p) {
    if (p.stage === 'worm' && p.worm) {
      const w = p.worm;
      return { len: w.len, h: w.D, text: `${bodyLength(w.L)} m long`, draw: (g, x, s) => drawWorm(g, x, s, w.len, w.D) };
    }
    const size = p.size || 0.24;
    if (p.stage === 'plankton' || p.stage === 'morph') {
      return { len: size, h: size * 0.28, text: `${Math.round(size * 100)} cm`, draw: (g, x, s) => drawLarva(g, x, s, size) };
    }
    return { len: size, h: size * 0.32, text: `${Math.round(size * 100)} cm`, draw: (g, x, s) => drawMaker(g, x, s, size) };
  }

  update(p) {
    this.last = p;
    if (!p || !p.placed) return;
    const me = this.you(p);
    const key = p.stage + ':' + me.len.toFixed(3);
    if (key === this.key) return;
    this.key = key;

    const mouth = p.stage === 'worm' && p.worm ? mouthWidth(p.worm.L) : 0;
    this.resize(mouth ? 4 : 3);
    const W = this.W, ROW = this.ROW, TOP = this.TOP;
    const g = this.g, H = heightFor(this.rows, ROW, TOP);
    g.clearRect(0, 0, W, H);
    g.fillStyle = 'rgba(48, 26, 12, 0.58)';
    roundRect(g, 0, 0, W, H, 6); g.fill();
    g.fillStyle = '#fff7ec'; g.font = '600 9px system-ui, -apple-system, sans-serif'; g.textBaseline = 'middle';
    g.fillText(`You: ${me.text}`, 6, this.big ? 10 : 8);

    OTHERS.forEach((o, i) => {
      const y0 = TOP + i * ROW, ground = y0 + ROW - 4;
      // Scale to fit this pair: both lengths across, the taller one up.
      const gapM = 0.12 * Math.max(me.len, o.len);
      const s = Math.min((W - 14) / (me.len + gapM + o.len), (ROW - 13) / Math.max(me.h, o.h));
      const total = (me.len + gapM + o.len) * s, x0 = (W - total) / 2;
      // sand
      g.fillStyle = 'rgba(224, 162, 124, 0.35)';
      g.fillRect(4, ground, W - 8, 1);
      g.save(); g.translate(0, ground);
      me.draw(g, x0, s);
      o.draw(g, x0 + (me.len + gapM) * s, s);
      g.restore();
      // a pointer to anything too small to see
      if (me.len * s < 5) marker(g, x0 + me.len * s * 0.5, ground - Math.max(me.h * s, 1) - 2);
      if (o.h * s < 6) marker(g, x0 + (me.len + gapM + o.len * 0.5) * s, ground - Math.max(o.h * s, 1) - 2);
      g.fillStyle = 'rgba(255, 247, 236, 0.85)'; g.font = '8.5px system-ui, -apple-system, sans-serif';
      g.fillText(`${o.name} ${o.label}`, 6, y0 + 4);
      // How many of you it is (its length, or a human's height, against your length).
      const k = me.len / o.size;
      g.textAlign = 'right'; g.fillStyle = k >= 1 ? '#9be07a' : 'rgba(255, 247, 236, 0.6)';
      g.fillText(k >= 1 ? `you: ${fmt(k)}×` : `${fmt(1 / k)}× you`, W - 6, y0 + 4);
      g.textAlign = 'left';
    });

    if (mouth) {
      // Your open mouth, head-on, with a blue whale and a jumbo jet (side on)
      // to its left and a standing human to its right.
      const y0 = TOP + 3 * ROW, ground = y0 + ROW - 4;
      const items = [
        { w: 30, h: 4.2, draw: drawWhale, label: this.big ? 'Blue whale 30 m' : 'Whale' },
        { w: 70.7, h: 19.4, draw: drawJet, label: this.big ? '747 jet 71 m' : '747' },
        { w: mouth, h: mouth, draw: (g, x, s) => drawMouth(g, x, s, mouth), label: '' },
        { w: 0.6, h: 1.8, draw: drawHuman, label: '' },
      ];
      const gapM = 0.12 * Math.max(...items.map((o) => o.w));
      const sumW = items.reduce((a, o) => a + o.w, 0) + gapM * (items.length - 1);
      const s = Math.min((W - 14) / sumW, (ROW - 13) / Math.max(...items.map((o) => o.h)));
      let x = (W - sumW * s) / 2;
      g.fillStyle = 'rgba(224, 162, 124, 0.35)';
      g.fillRect(4, ground, W - 8, 1);
      g.font = '6.5px system-ui, -apple-system, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'top';
      let lastR = -Infinity, line = 0;
      for (const o of items) {
        g.save(); g.translate(0, ground); o.draw(g, x, s); g.restore();
        if (o.w * s < 5 && o.h * s < 5) marker(g, x + o.w * s * 0.5, ground - Math.max(o.h * s, 1) - 2);
        if (o.label) {
          // Under its picture; on a second line if it would run into the one before.
          const tw = g.measureText(o.label).width, cx = Math.max(tw / 2 + 4, Math.min(W - tw / 2 - 4, x + o.w * s * 0.5));
          line = cx - tw / 2 < lastR + 3 && line === 0 ? 1 : 0;
          g.fillStyle = 'rgba(255, 247, 236, 0.7)'; g.fillText(o.label, cx, ground + 2 + line * 7.5);
          lastR = cx + tw / 2;
        }
        x += (o.w + gapM) * s;
      }
      g.textAlign = 'left'; g.textBaseline = 'alphabetic';
      g.fillStyle = 'rgba(255, 247, 236, 0.85)'; g.font = '8.5px system-ui, -apple-system, sans-serif';
      g.fillText(`Mouth ${mouth < 1 ? Math.round(mouth * 100) + ' cm' : fmt(mouth) + ' m'}`, 6, y0 + 4);
      // How it measures up against a human's height.
      const k = mouth / 1.8;
      g.textAlign = 'right'; g.fillStyle = k >= 1 ? '#9be07a' : 'rgba(255, 247, 236, 0.6)';
      g.fillText(k >= 1 ? `${fmt(k)}× taller` : `${fmt(1 / k)}× smaller`, W - 6, y0 + 4);
      g.textAlign = 'left';
    }
  }
}

function drawMouth(g, x, s, d) {
  // The round maw seen head-on: a thick rim of hide, a ring of pale teeth,
  // and the dark throat; sitting on the sand.
  const r = Math.max(d * s * 0.5, 0.8), cx = x + d * s * 0.5, cy = -r;
  g.fillStyle = '#8a7360';
  g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#2a1d16';
  g.beginPath(); g.arc(cx, cy, r * 0.8, 0, Math.PI * 2); g.fill();
  if (r >= 4) {
    g.fillStyle = 'rgba(232, 222, 200, 0.85)';
    const n = Math.min(24, Math.max(8, Math.round(r * 1.5)));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), t = r * 0.16;
      g.beginPath();
      g.moveTo(cx + ca * r * 0.8 - sa * t * 0.5, cy + sa * r * 0.8 + ca * t * 0.5);
      g.lineTo(cx + ca * r * 0.8 + sa * t * 0.5, cy + sa * r * 0.8 - ca * t * 0.5);
      g.lineTo(cx + ca * (r * 0.8 - t * 1.6), cy + sa * (r * 0.8 - t * 1.6));
      g.closePath(); g.fill();
    }
  }
}

const fmt = (k) => (k >= 10 ? Math.round(k).toString() : k.toFixed(1));

function marker(g, x, y) {
  g.fillStyle = '#7dffb0';
  g.beginPath(); g.moveTo(x, y); g.lineTo(x - 2.5, y - 4); g.lineTo(x + 2.5, y - 4); g.closePath(); g.fill();
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

// All drawing below: x along the ground in px, y up from the ground (negative
// canvas y), s = px per metre. Things face right.

function drawWorm(g, x, s, len, D) {
  // A long tube lying on the sand, tapering to the tail, head on the right.
  const L = len * s, h = Math.max(D * s, 1);
  g.fillStyle = '#8a7360';
  g.beginPath();
  g.moveTo(x, -h * 0.12);
  g.bezierCurveTo(x + L * 0.25, -h * 0.25, x + L * 0.4, -h, x + L * 0.55, -h);
  g.lineTo(x + L - h * 0.3, -h);
  g.quadraticCurveTo(x + L, -h, x + L, -h * 0.5);
  g.quadraticCurveTo(x + L, 0, x + L - h * 0.3, 0);
  g.lineTo(x, 0); g.closePath(); g.fill();
  // ring grooves, if there's room to see them
  const step = D * 0.5 * s;
  if (step >= 3) {
    g.strokeStyle = 'rgba(60, 47, 38, 0.6)'; g.lineWidth = 0.7;
    for (let u = x + L * 0.55; u < x + L - h * 0.4; u += step) { g.beginPath(); g.moveTo(u, -h); g.lineTo(u, 0); g.stroke(); }
  }
  g.fillStyle = '#4a3b30';
  g.fillRect(x + L - Math.max(1, h * 0.18), -h, Math.max(1, h * 0.18), h);   // the mouth end
}

function drawLarva(g, x, s, size) {
  const L = Math.max(size * s, 1.5), h = Math.max(size * 0.28 * s, 1);
  g.fillStyle = '#c98a3a';
  g.beginPath(); g.ellipse(x + L / 2, -h / 2, L / 2, h / 2, 0, 0, Math.PI * 2); g.fill();
}

function drawMaker(g, x, s, size) {
  const L = Math.max(size * s, 1.5), h = Math.max(size * 0.32 * s, 1);
  g.fillStyle = '#7a6150';
  g.beginPath(); g.ellipse(x + L / 2, -h / 2, L / 2, h / 2, 0, 0, Math.PI * 2); g.fill();
}

function drawJet(g, x, s) {
  // A jumbo jet, side on, nose to the right: long body with the raised upper
  // deck behind the nose, tall tail fin, the near wing and engines, on its wheels.
  const m = (v) => v * s, X = (v) => x + m(v), Y = (v) => -m(v);
  g.fillStyle = '#c9ccd0';
  g.beginPath();
  g.moveTo(X(0), Y(9)); g.lineTo(X(6), Y(8.2)); g.lineTo(X(14), Y(9.6));                      // tail cone
  g.lineTo(X(44), Y(9.6)); g.quadraticCurveTo(X(52), Y(9.8), X(56), Y(11.4));                  // up to the hump
  g.quadraticCurveTo(X(63), Y(12), X(67.5), Y(8.4)); g.quadraticCurveTo(X(70.7), Y(6.2), X(69.5), Y(4.8));   // nose
  g.lineTo(X(60), Y(3.4)); g.lineTo(X(14), Y(3.4)); g.lineTo(X(4), Y(6.6)); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(X(2), Y(8.6)); g.lineTo(X(1.5), Y(19.4)); g.lineTo(X(5.5), Y(19.4)); g.lineTo(X(14), Y(9.4)); g.closePath(); g.fill();   // fin
  g.fillStyle = '#9ea3a9';
  g.beginPath(); g.moveTo(X(26), Y(4.2)); g.lineTo(X(44), Y(4.6)); g.lineTo(X(40), Y(3.2)); g.lineTo(X(24), Y(3.4)); g.closePath(); g.fill();   // wing
  for (const ex of [30, 39]) g.fillRect(X(ex), Y(3.4), m(5.5), m(2.2));                     // engines
  g.fillRect(X(-1), Y(9.6), m(9), m(0.8));                                                     // tailplane
  g.fillStyle = '#3a3f45';
  g.fillRect(X(62), Y(10.6), m(3.4), m(0.9));                                                  // cockpit windows
  for (const gx of [36, 64]) { g.fillRect(X(gx), Y(3.4), m(0.6), m(2.2)); g.beginPath(); g.arc(X(gx + 0.3), Y(0.6), Math.max(m(0.6), 0.5), 0, Math.PI * 2); g.fill(); }
}

function drawWhale(g, x, s) {
  // A blue whale lying on the sand, head to the right: long slate-blue body
  // tapering to the tail flukes, a small fin, the pale throat.
  const m = (v) => v * s, X = (v) => x + m(v), Y = (v) => -m(v);
  g.fillStyle = '#5f7f9c';
  g.beginPath();
  g.moveTo(X(2.2), Y(1.4)); g.lineTo(X(0), Y(3.2)); g.lineTo(X(1.4), Y(2)); g.lineTo(X(0.2), Y(0.3)); g.lineTo(X(2.6), Y(1));   // flukes
  g.quadraticCurveTo(X(10), Y(1.6), X(17), Y(3.6)); g.quadraticCurveTo(X(26), Y(4.4), X(30), Y(2.2));
  g.quadraticCurveTo(X(29.5), Y(0.2), X(24), Y(0)); g.lineTo(X(8), Y(0.4)); g.quadraticCurveTo(X(4), Y(0.6), X(2.6), Y(1)); g.closePath(); g.fill();
  g.fillStyle = '#a9bccb';
  g.beginPath(); g.moveTo(X(20), Y(0.1)); g.quadraticCurveTo(X(27), Y(0.2), X(29.6), Y(1.2)); g.quadraticCurveTo(X(26), Y(0.9), X(20), Y(0.1)); g.fill();   // throat
  g.fillStyle = '#4e6a84';
  g.beginPath(); g.moveTo(X(7.5), Y(1.9)); g.lineTo(X(8.6), Y(2.9)); g.lineTo(X(9.4), Y(2.2)); g.closePath(); g.fill();   // dorsal fin
}

function drawHuman(g, x, s) {
  // A standing figure in a dark desert suit, 1.8 m.
  const m = (v) => v * s, cx = x + m(0.3);
  g.fillStyle = '#2f2a26';
  g.beginPath(); g.arc(cx, -m(1.66), Math.max(m(0.12), 0.6), 0, Math.PI * 2); g.fill();
  g.fillRect(cx - m(0.2), -m(1.52), m(0.4), m(0.68));          // torso
  g.fillRect(cx - m(0.17), -m(0.86), m(0.14), m(0.86));        // legs
  g.fillRect(cx + m(0.03), -m(0.86), m(0.14), m(0.86));
  g.fillRect(cx - m(0.29), -m(1.5), m(0.08), m(0.62));         // arms
  g.fillRect(cx + m(0.21), -m(1.5), m(0.08), m(0.62));
  if (m(1.8) < 6) { g.fillRect(cx - 0.5, -Math.max(m(1.8), 1), 1, Math.max(m(1.8), 1)); }
}

function drawThopter(g, x, s) {
  // Side on, landed: faceted body, glass nose on the right, tail boom, two
  // pairs of wings raised, three legs.
  const m = (v) => v * s, X = (v) => x + m(v), Y = (v) => -m(v);
  g.strokeStyle = '#4b4f52'; g.lineWidth = Math.max(1, m(0.6));
  for (const [a, b] of [[8, 5], [19, 13], [26, 17]]) { g.beginPath(); g.moveTo(X(a), Y(0)); g.lineTo(X(b + 1), Y(4.6)); g.stroke(); }
  // Two pairs of long dragonfly wings, raised and swept back, seen edge-on-ish.
  for (const [root, tipX, col] of [[12, -1, 'rgba(190, 200, 206, 0.55)'], [17, 5, 'rgba(214, 222, 228, 0.8)']]) {
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(X(root), Y(10)); g.lineTo(X(tipX), Y(15.2));
    g.quadraticCurveTo(X(tipX + 1.5), Y(16.5), X(tipX + 4.5), Y(15.8));
    g.lineTo(X(root + 4), Y(10)); g.closePath(); g.fill();
  }
  g.fillStyle = '#8d8f8f';
  g.beginPath();
  g.moveTo(X(0), Y(7.6)); g.lineTo(X(9), Y(8.2)); g.lineTo(X(12), Y(10)); g.lineTo(X(24), Y(10.2));
  g.lineTo(X(28.5), Y(8.8)); g.lineTo(X(30.5), Y(7.2)); g.lineTo(X(28), Y(5.4)); g.lineTo(X(12), Y(4.6));
  g.lineTo(X(9), Y(6.6)); g.lineTo(X(0), Y(6.8)); g.closePath(); g.fill();
  g.fillStyle = '#2b363c';                                       // cockpit glass
  g.beginPath(); g.moveTo(X(24.5), Y(10)); g.lineTo(X(28.4), Y(8.8)); g.lineTo(X(30.2), Y(7.3)); g.lineTo(X(26), Y(7.6)); g.closePath(); g.fill();
}

function drawHarvester(g, x, s) {
  // Side on, intake scoop on the right: five track pods, two hull tiers,
  // hopper, cab, stacks and the radar mast.
  const m = (v) => v * s, X = (v) => x + m(v), Y = (v) => -m(v);
  const rect = (a, y, w, h, c) => { g.fillStyle = c; g.fillRect(X(a), Y(y + h), m(w), m(h)); };
  for (let i = 0; i < 5; i++) {
    const cz = 21.5 + i * 22;                                    // track pods
    rect(cz - 10.5, 0, 21, 14, '#3a332c');
    rect(cz - 8.5, 14, 17, 3.4, '#6e5f4d');
  }
  rect(6, 17, 112, 9, '#6e5f4d');                                // lower hull, sand-stained
  rect(14, 24, 96, 10, '#9c907f');                               // upper hull
  rect(108, 8, 22, 14, '#9c907f');                               // intake scoop
  g.fillStyle = '#5f574c';
  g.beginPath(); g.moveTo(X(118), Y(22)); g.lineTo(X(131), Y(4)); g.lineTo(X(131), Y(0.5)); g.lineTo(X(120), Y(8)); g.closePath(); g.fill();
  rect(21, 34, 24, 12, '#9c907f');                               // hopper
  rect(90, 32, 16, 10, '#9c907f');                               // cab
  rect(98, 38, 8, 3, '#2b363c');                                 // cab glass
  rect(30, 46, 3, 10, '#5f574c'); rect(37, 46, 3, 10, '#5f574c');  // stacks
  rect(97, 42, 1.4, 17, '#5f574c');                              // radar mast
  rect(93, 59, 10, 2.5, '#5f574c');                              // radar
}
