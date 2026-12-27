// Cradle of Dust: every texture, painted here with a canvas (nothing to download).
import * as THREE from 'three';

let seed = 77;
export const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
export const rr = (a, b) => a + rand() * (b - a);
export const reseed = (n) => { seed = n; };

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d', { willReadFrequently: true }); }
const grey = (v, a = 1) => `rgba(${v | 0},${v | 0},${v | 0},${a})`;

// Leaves are painted in greys (each plant brings its own green). See-through
// pixels get a mid grey, so no dark edge shows from far away.
function leafTex(w, h, draw) {
  const g = canvas(w, h); draw(g, w, h);
  const s = g.getImageData(0, 0, w, h).data, d = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = ((h - 1 - y) * w + x) * 4, b = (y * w + x) * 4, k = s[a + 3] / 255;
    for (let c = 0; c < 3; c++) d[b + c] = s[a + c] * k + 165 * (1 - k);
    d[b + 3] = s[a + 3];
  }
  return finish(new THREE.DataTexture(d, w, h, THREE.RGBAFormat), true);
}
function finish(t, srgb) {
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}
function blade(g, x, y, len, wid, ang, v, a = 1) {   // one pointed leaflet from (x, y)
  g.save(); g.translate(x, y); g.rotate(ang);
  const gr = g.createLinearGradient(-wid, 0, wid, 0); gr.addColorStop(0, grey(v * 0.84, a)); gr.addColorStop(0.49, grey(v, a)); gr.addColorStop(0.51, grey(v * 1.12, a)); gr.addColorStop(1, grey(v * 0.95, a));
  g.fillStyle = gr; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(wid, -len * 0.25, wid * 0.8, -len * 0.7, 0, -len); g.bezierCurveTo(-wid * 0.8, -len * 0.7, -wid, -len * 0.25, 0, 0); g.fill();
  g.restore();
}

export const fern = leafTex(256, 512, (g, w, h) => {
  for (let i = 0; i < 34; i++) {
    const t = i / 34, y = h * (0.97 - 0.95 * t), len = w * 0.48 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.16 + t * 0.86)), 0.75);
    for (const s of [-1, 1]) {
      const a = s * (1.35 - 0.55 * t), n = Math.max(3, Math.round(len / 9));
      for (let k = 0; k < n; k++) { const u = (k + 0.5) / n, l = 13 * (1 - u * 0.75) + 3; for (const q of [-1, 1]) blade(g, w / 2 + Math.sin(a) * len * u, y - Math.cos(a) * len * u, l, 4.2 * (1 - u * 0.5), a + q * 0.95, rr(150, 205)); }
      blade(g, w / 2, y, len, 3.4, a, 190);
    }
  }
  g.strokeStyle = grey(225); g.lineWidth = 4; g.beginPath(); g.moveTo(w / 2, h); g.lineTo(w / 2, 6); g.stroke();
});
export const palm = leafTex(256, 1024, (g, w, h) => {
  for (let i = 0; i < 74; i++) {
    const t = i / 74, y = h * (0.95 - 0.92 * t), len = w * 0.62 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.2 + t * 0.8)), 0.6);
    for (const s of [-1, 1]) blade(g, w / 2, y, len * rr(0.85, 1.05), 6.4, s * (1.12 - 0.55 * t) + rr(-0.05, 0.05), rr(140, 215));
  }
  g.strokeStyle = grey(232); g.lineWidth = 7; g.beginPath(); g.moveTo(w / 2, h); g.lineTo(w / 2, 30); g.stroke();
});
export const broad = leafTex(256, 256, (g, w, h) => {
  const shape = () => { g.beginPath(); g.moveTo(w / 2, h * 0.93); g.bezierCurveTo(w * 0.1, h * 1.04, -w * 0.06, h * 0.45, w / 2, h * 0.02); g.bezierCurveTo(w * 1.06, h * 0.45, w * 0.9, h * 1.04, w / 2, h * 0.93); };
  shape(); g.save(); g.clip();
  const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, grey(135)); gr.addColorStop(0.48, grey(178)); gr.addColorStop(0.52, grey(196)); gr.addColorStop(1, grey(160)); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 260; i++) { g.fillStyle = grey(rr(120, 225), 0.12); g.beginPath(); g.arc(rr(0, w), rr(0, h), rr(2, 14), 0, 7); g.fill(); }
  g.strokeStyle = grey(236, 0.9); g.lineWidth = 5; g.beginPath(); g.moveTo(w / 2, h); g.lineTo(w / 2, 0); g.stroke();
  for (let i = 0; i < 8; i++) for (const s of [-1, 1]) { const y = h * (0.88 - i * 0.1); g.lineWidth = 2.2; g.strokeStyle = grey(222, 0.75); g.beginPath(); g.moveTo(w / 2, y); g.quadraticCurveTo(w / 2 + s * w * 0.26, y - h * 0.05, w / 2 + s * w * 0.46, y - h * 0.2); g.stroke();
    g.strokeStyle = grey(110, 0.35); g.beginPath(); g.moveTo(w / 2, y + 4); g.quadraticCurveTo(w / 2 + s * w * 0.26, y - h * 0.05 + 4, w / 2 + s * w * 0.46, y - h * 0.2 + 4); g.stroke(); }
  g.restore();
});
const sprig = (n, len, wid, spread) => (g, w, h) => {   // a leafy twig
  g.strokeStyle = grey(95); g.lineWidth = 3; g.beginPath(); g.moveTo(w / 2, h); g.quadraticCurveTo(w * 0.42, h * 0.5, w / 2, h * 0.12); g.stroke();
  for (let i = 0; i < n; i++) {
    const t = rand(), a = rr(-spread, spread), r = Math.sqrt(rand()) * w * 0.33, b = rand() * 6.28;
    blade(g, w / 2 + Math.cos(b) * r, h * 0.52 + Math.sin(b) * r + 14, len * rr(0.7, 1.15), wid * rr(0.8, 1.15), a, rr(118, 222) * (0.8 + 0.2 * t));
  }
};
export const canopy = leafTex(256, 256, sprig(230, 29, 8.5, 2.6));
export const maple = leafTex(256, 256, (g, w, h) => {
  sprig(6, 20, 5, 2)(g, w, h);
  for (let i = 0; i < 60; i++) { const b = rand() * 6.28, r = Math.sqrt(rand()) * w * 0.36, x = w / 2 + Math.cos(b) * r, y = h / 2 + Math.sin(b) * r, o = rand() * 6.28, v = rr(120, 225); for (let k = -2; k <= 2; k++) blade(g, x, y, 25 - Math.abs(k) * 4, 5.5, o + k * 0.62, v); }
});
export const ivy = leafTex(256, 256, (g, w, h) => {
  for (let i = 0; i < 70; i++) { const x = rr(28, w - 28), y = rr(28, h - 28), o = rr(-0.9, 0.9) + Math.PI, v = rr(115, 220); for (let k = -1; k <= 1; k++) blade(g, x, y, 27 - Math.abs(k) * 6, 9, o + k * 0.75, v); }
});
export const bamboo = leafTex(256, 256, (g, w, h) => {
  g.strokeStyle = grey(180); g.lineWidth = 3; g.beginPath(); g.moveTo(w / 2, h); g.lineTo(w / 2, h * 0.2); g.stroke();
  for (let i = 0; i < 26; i++) blade(g, w / 2 + rr(-6, 6), h * rr(0.2, 0.9), rr(70, 118), 8, rr(-2.5, 2.5), rr(140, 225));
});
export const dot = leafTex(32, 32, (g) => { const q = g.createRadialGradient(16, 16, 0, 16, 16, 15); q.addColorStop(0, '#fff'); q.addColorStop(0.35, 'rgba(255,255,255,0.7)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 32, 32); });
export const ray = (() => {
  const g = canvas(64, 256), im = g.createImageData(64, 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 64; x++) { const u = Math.sin(Math.PI * (x + 0.5) / 64), v = Math.sin(Math.PI * (y + 0.5) / 256), k = (y * 64 + x) * 4; im.data[k] = im.data[k + 1] = im.data[k + 2] = 255 * u * u * Math.pow(v, 0.8); im.data[k + 3] = 255; }
  return finish(new THREE.DataTexture(new Uint8Array(im.data), 64, 256, THREE.RGBAFormat), false);
})();

// Tiling surfaces: colour, with the height of the surface (for relief) in alpha.
const S = 512;
function tile(base, draw, height = (r, g, b) => 0.3 * r + 0.6 * g + 0.1 * b) {
  const g = canvas(S, S); g.fillStyle = base; g.fillRect(0, 0, S, S);
  const wrap = (x, y, r, f) => { const was = seed; for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) if (x + dx > -r && x + dx < S + r && y + dy > -r && y + dy < S + r) { seed = was; g.save(); g.translate(x + dx, y + dy); f(g); g.restore(); } };   // (what crosses an edge is drawn exactly the same on the other side, or a seam shows)
  draw(g, wrap);
  const s = g.getImageData(0, 0, S, S).data, d = new Uint8Array(S * S * 4);
  for (let i = 0; i < d.length; i += 4) { d[i] = s[i]; d[i + 1] = s[i + 1]; d[i + 2] = s[i + 2]; d[i + 3] = height(s[i], s[i + 1], s[i + 2]); }
  const t = finish(new THREE.DataTexture(d, S, S, THREE.RGBAFormat), true); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
const hsl = (h, s, l, a = 1) => `hsla(${h},${s}%,${l}%,${a})`;
const blots = (wrap, n, r0, r1, col) => { for (let i = 0; i < n; i++) { const r = rr(r0, r1), c = col(); wrap(rand() * S, rand() * S, r, (g) => { const q = g.createRadialGradient(0, 0, 0, 0, 0, r); q.addColorStop(0, c); q.addColorStop(1, c.replace(/[\d.]+\)$/, '0)')); g.fillStyle = q; g.fillRect(-r, -r, 2 * r, 2 * r); }); } };

export const litter = tile('#3b2a1c', (g, wrap) => {
  blots(wrap, 160, 20, 70, () => hsl(rr(18, 40), 35, rr(10, 26), 0.4));
  for (let i = 0; i < 1500; i++) { const l = rr(9, 30), a = rand() * 6.28, h = rand() < 0.2 ? rr(60, 95) : rr(16, 44), v = rr(14, 44) * (0.5 + 0.5 * i / 1500); wrap(rand() * S, rand() * S, l, (c) => { c.rotate(a); c.fillStyle = hsl(h, rr(25, 55), v); c.beginPath(); c.moveTo(0, -l); c.quadraticCurveTo(l * 0.42, 0, 0, l); c.quadraticCurveTo(-l * 0.42, 0, 0, -l); c.fill(); c.strokeStyle = hsl(h, 30, v * 0.6, 0.7); c.lineWidth = 1; c.beginPath(); c.moveTo(0, -l); c.lineTo(0, l); c.stroke(); }); }
  for (let i = 0; i < 90; i++) { const l = rr(15, 60), a = rand() * 6.28; wrap(rand() * S, rand() * S, l, (c) => { c.rotate(a); c.strokeStyle = hsl(28, 30, rr(12, 38)); c.lineWidth = rr(1, 3.5); c.beginPath(); c.moveTo(-l, 0); c.quadraticCurveTo(0, rr(-9, 9), l, 0); c.stroke(); }); }
});
export const moss = tile('#33491a', (g, wrap) => {
  blots(wrap, 260, 12, 60, () => hsl(rr(70, 105), 50, rr(12, 34), 0.45));
  for (let i = 0; i < 9000; i++) { const l = rr(2, 6), a = rand() * 6.28, h = rr(68, 108), v = rr(15, 48) * (0.5 + 0.5 * i / 9000); wrap(rand() * S, rand() * S, l, (c) => { c.rotate(a); c.fillStyle = hsl(h, 55, v); c.fillRect(-0.9, -l, 1.8, 2 * l); }); }
});
export const dirt = tile('#8f6d48', (g, wrap) => {
  blots(wrap, 240, 10, 80, () => hsl(rr(24, 38), 35, rr(28, 56), 0.3));
  for (let i = 0; i < 9000; i++) { g.fillStyle = hsl(rr(24, 38), 30, rr(24, 66), 0.5); g.fillRect(rand() * S, rand() * S, 1.6, 1.6); }
  for (let i = 0; i < 130; i++) { const r = rr(3, 13), k = rr(0.6, 1), a = rand() * 6, v = rr(38, 66), h = rr(20, 40); wrap(rand() * S, rand() * S, r + 4, (c) => { c.rotate(a); c.fillStyle = 'rgba(30,18,8,0.45)'; c.beginPath(); c.ellipse(1.5, 2, r + 1.5, r * k + 1.5, 0, 0, 7); c.fill(); const q = c.createRadialGradient(-r * 0.3, -r * 0.3, 0, 0, 0, r); q.addColorStop(0, hsl(h, 16, v + 14)); q.addColorStop(1, hsl(h, 18, v - 12)); c.fillStyle = q; c.beginPath(); c.ellipse(0, 0, r, r * k, 0, 0, 7); c.fill(); }); }
});
// Cracked mud: the borders between scattered cells.
export const cracks = (() => {
  const P = Array.from({ length: 70 }, () => [rand() * S, rand() * S, rr(-10, 12)]), d = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let a = 1e9, b = 1e9, t = 0; const wx = x + 5 * Math.sin(y * 2 * Math.PI * 6 / S), wy = y + 5 * Math.sin(x * 2 * Math.PI * 5 / S);
    for (const p of P) { let dx = Math.abs(wx - p[0]), dy = Math.abs(wy - p[1]); dx = Math.min(dx, Math.abs(S - dx)); dy = Math.min(dy, Math.abs(S - dy)); const q = Math.hypot(dx, dy); if (q < a) { b = a; a = q; t = p[2]; } else if (q < b) b = q; }
    const e = Math.min(1, (b - a) / 9), n = rr(-7, 7), k = (y * S + x) * 4, v = 0.35 + 0.65 * Math.pow(e, 0.6);
    d[k] = (150 + t + n) * v; d[k + 1] = (112 + t + n) * v; d[k + 2] = (80 + t + n) * v; d[k + 3] = 40 + 200 * Math.pow(e, 0.5);
  }
  const t = finish(new THREE.DataTexture(d, S, S, THREE.RGBAFormat), true); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
})();
export const rock = tile('#7d7264', (g, wrap) => {
  blots(wrap, 260, 14, 90, () => hsl(rr(24, 46), rr(5, 16), rr(24, 60), 0.35));
  for (let i = 0; i < 90; i++) { const l = rr(30, 150), a = rr(-0.5, 0.5); wrap(rand() * S, rand() * S, l, (c) => { c.rotate(a); c.strokeStyle = `rgba(25,20,15,${rr(0.15, 0.6)})`; c.lineWidth = rr(0.8, 3); c.beginPath(); c.moveTo(-l, 0); c.bezierCurveTo(-l * 0.4, rr(-24, 24), l * 0.3, rr(-24, 24), l, 0); c.stroke(); }); }
  for (let i = 0; i < 9000; i++) { g.fillStyle = hsl(35, 8, rr(18, 72), 0.35); g.fillRect(rand() * S, rand() * S, 2, 2); }
});
export const bark = tile('#5a4937', (g, wrap) => {
  blots(wrap, 120, 20, 80, () => hsl(rr(20, 45), 20, rr(16, 48), 0.35));
  for (let i = 0; i < 620; i++) { const l = rr(20, 90), dark = rand() < 0.55, w = rr(1, 6); wrap(rand() * S, rand() * S, l, (c) => { c.strokeStyle = dark ? `rgba(24,16,10,${rr(0.3, 0.75)})` : `rgba(150,130,104,${rr(0.15, 0.5)})`; c.lineWidth = w; c.beginPath(); c.moveTo(0, -l); c.bezierCurveTo(rr(-12, 12), -l * 0.3, rr(-12, 12), l * 0.3, rr(-5, 5), l); c.stroke(); }); }
});
export const sand = tile('#d99a66', (g, wrap) => {
  blots(wrap, 120, 20, 90, () => hsl(rr(22, 32), 55, rr(50, 68), 0.25));
  for (let i = 0; i < 26000; i++) { g.fillStyle = hsl(rr(18, 36), rr(30, 65), rr(38, 82), 0.4); g.fillRect(rand() * S, rand() * S, 1.5, 1.5); }
});
