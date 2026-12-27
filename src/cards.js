// Worm cards: a carousel of cards, each with a picture of the worm (its own
// shade, mutation and scars), its mutation (a DNA helix) and traits (badges),
// and buttons. Used by the save slots on the home screen and by the death
// screen, to pick which of your young to carry on as (main.js).
import * as THREE from 'three';
import { SmallWorm, paintScars } from './player.js';
import { geneTint, MUTATIONS, TRAITS } from './genes.js';
import { levelOfTrait, nameOf, textAt, ROMAN } from './upgrades.js';

// ---------------------------------------------------------------- pictures
let R3 = null;
function setup() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(420, 300, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight('#ffe6c8', 3.4); sun.position.set(0.6, 1, 0.5);
  scene.add(sun, sun.target, new THREE.HemisphereLight('#ffd9b8', '#6a3418', 1.1));
  const cam = new THREE.PerspectiveCamera(28, 420 / 300, 0.1, 100000);
  R3 = { renderer, scene, cam, cache: new Map() };
}

// A rearing worm, S-curved, seen from the side and a little above.
// o: { L (size), genes, scars }. Returns an image URL ('' if it can't draw).
export function wormPicture(o) {
  try {
    if (!R3) setup();
    const key = JSON.stringify([o.L, o.genes && o.genes.tone, o.genes && o.genes.mut, (o.scars || []).map((s) => [s.u, s.ang, s.size, s.type, s.seed])]);
    if (R3.cache.has(key)) return R3.cache.get(key);
    const { renderer, scene, cam } = R3, L = o.L, Y = 4000, len = L * 5 / 3;
    // Coiled, so the whole worm fits the picture big enough to see its hide and scars.
    const spiral = (d) => { const t = d / len, th = t * Math.PI * 2.3, r = len * (0.2 - 0.1 * t); return [Math.cos(th) * r, Math.sin(th) * r]; };
    const p0 = spiral(0);
    const path = (d) => { const q = spiral(d); return new THREE.Vector3(q[0] - p0[0], Y - (d / len) * L * 0.08, q[1] - p0[1]); };
    const w = new SmallWorm(scene, L, 0, Y, 0, Math.PI, path, o.tint || geneTint(o.genes));
    const holder = { worm: w, scars: o.scars || [] };
    if (holder.scars.length) paintScars(holder);
    w.updateMesh(Math.PI, false, 0.4, 0, 0.9);
    const box = new THREE.Box3();
    for (const p of w.spine) box.expandByPoint(p);
    box.expandByScalar(w.R * 1.2);
    const c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3()).length();
    cam.position.copy(c).add(new THREE.Vector3(0.45, 1.0, -0.85).normalize().multiplyScalar(size * 1.2));
    cam.near = size * 0.05; cam.far = size * 10; cam.updateProjectionMatrix();
    cam.lookAt(c);
    renderer.render(scene, cam);
    const url = renderer.domElement.toDataURL('image/png');
    w.dispose();
    if (holder.scarMat) holder.scarMat.material.dispose();
    R3.cache.set(key, url);
    return url;
  } catch (e) { console.warn('worm picture', e); return ''; }
}

// ---------------------------------------------------------------- icons
const ICON = {
  fang: '<path d="M5 4h14l-3.5 8L12 21l-3.5-9z"/>',
  heart: '<path d="M12 21s-7.5-4.6-9.6-9.4A5 5 0 0 1 12 6.2a5 5 0 0 1 9.6 5.4C19.5 16.4 12 21 12 21z"/>',
  bolt: '<path d="M13.5 2 4 14h6.5L9 22l10-13h-6.5z"/>',
  grow: '<path d="M12 2.5 19 10h-4.5v11h-5V10H5z"/>',
  shield: '<path d="M12 2 20 5v6c0 5.2-3.4 9.2-8 11-4.6-1.8-8-5.8-8-11V5z"/>',
  cross: '<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/>',
  wind: '<path d="M3 8h11a3 3 0 1 0-3-3M3 12.5h15a3 3 0 1 1-3 3M3 17h7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
};
const svg = (inner, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" fill="currentColor">${inner}</svg>`;
const DNA = '<path d="M7 1.5c0 5.5 10 5 10 10.5s-10 5-10 10.5M17 1.5c0 5.5-10 5-10 10.5s10 5 10 10.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M8.6 4.5h6.8M10.2 8.6h3.6M10.2 15.4h3.6M8.6 19.5h6.8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>';

// The mutation and trait badges for a worm's genes (none: '—').
export function geneBadges(genes, pending = false) {
  if (pending) return '<span class="wc-none" title="It spins the wheel of luck when it becomes a worm">rolls as a worm</span>';
  let s = '';
  if (genes && genes.mut && MUTATIONS[genes.mut]) {
    const m = MUTATIONS[genes.mut];
    s += `<span class="wc-badge wc-dna" style="--c:${m.color};--i:${m.ink}" title="Mutation: ${m.name}, ${m.text}${genes.inherited ? ' (inherited)' : ''}. +10% to be danced back.">${svg(DNA)}</span>`;
  }
  for (const k of (genes && genes.traits) || []) {
    const t = TRAITS[k];
    if (!t) continue;
    const lv = levelOfTrait(genes, k);
    s += `<span class="wc-badge" style="--c:${t.color}${lv > 1 ? ';position:relative' : ''}" title="${nameOf(genes, k, t.name)}: ${textAt(t.text, k, lv)}">${svg(ICON[t.icon])}${lv > 1 ? `<b style="position:absolute;right:-5px;bottom:-5px;font:800 9px/12px system-ui,sans-serif;padding:0 3px;border-radius:6px;background:#2a170b;color:#ffe0a8">${ROMAN[lv]}</b>` : ''}</span>`;
  }
  return s || '<span class="wc-none">none</span>';
}
// Words for the same, under the badges.
export function geneWords(genes) {
  const out = [];
  if (genes && genes.mut && MUTATIONS[genes.mut]) out.push(MUTATIONS[genes.mut].name);
  for (const k of (genes && genes.traits) || []) if (TRAITS[k]) out.push(`${nameOf(genes, k, TRAITS[k].name)} <i>${textAt(TRAITS[k].text, k, levelOfTrait(genes, k))}</i>`);
  return out.join(' · ');
}

// ---------------------------------------------------------------- the carousel
const CSS = `
.wc-wrap { position: relative; width: min(1100px, 96vw); height: 540px; margin: 0 auto; perspective: 1400px; }
.wc-card { position: absolute; left: 50%; top: 10px; width: 290px; margin-left: -145px; border-radius: 18px; padding: 12px 14px 14px;
  background: linear-gradient(170deg, #3b2a1d, #20160f 70%); color: #fff4e6; font-family: system-ui, -apple-system, sans-serif;
  border: 4px solid #b98a5a; box-shadow: 0 10px 40px rgba(0,0,0,0.55), inset 0 0 0 2px rgba(255,255,255,0.06);
  transition: transform 0.45s cubic-bezier(.2,.8,.2,1), opacity 0.45s, filter 0.45s; cursor: pointer; text-align: left;
  -webkit-box-reflect: below 8px linear-gradient(transparent 78%, rgba(255,255,255,0.18)); }
.wc-card.center { cursor: default; }
.wc-card.side { filter: brightness(0.7) saturate(0.85); }
.wc-card.m-black { border-color: #120e0b; background: linear-gradient(170deg, #241c16, #0b0806 75%); box-shadow: 0 0 34px rgba(150,130,110,0.35), 0 10px 40px rgba(0,0,0,0.7), inset 0 0 26px rgba(0,0,0,0.9); }
.wc-card.m-rust { border-color: #9b3a1c; background: linear-gradient(170deg, #4a1d10, #23100a 75%); box-shadow: 0 0 34px rgba(220,90,40,0.45), 0 10px 40px rgba(0,0,0,0.6), inset 0 0 22px rgba(160,60,20,0.5); }
.wc-card.m-camo { border-color: #e38a4c; background: linear-gradient(170deg, #4a2a16, #24140b 75%); box-shadow: 0 0 34px rgba(227,138,76,0.45), 0 10px 40px rgba(0,0,0,0.6), inset 0 0 22px rgba(200,110,50,0.4); }
.wc-card.m-albino { border-color: #f3e9df; background: linear-gradient(170deg, #5a4a40, #2a211b 75%); box-shadow: 0 0 40px rgba(255,245,235,0.55), 0 10px 40px rgba(0,0,0,0.5), inset 0 0 20px rgba(255,240,230,0.25); }
.wc-card.cradle { border-color: #6f8f4a; background: linear-gradient(170deg, #2a3a1d, #141d0d 75%); } .wc-card.cradle .wc-pic img { object-fit: cover; }
.wc-card.empty { border-style: dashed; border-color: rgba(255,244,230,0.35); background: rgba(40,26,16,0.75); }
.wc-title { font-size: 25px; font-weight: 800; text-align: center; letter-spacing: 0.02em; margin: 0 0 8px; text-shadow: 0 2px 6px rgba(0,0,0,0.6); }
.wc-pic { height: 180px; border-radius: 12px; background: radial-gradient(ellipse at 50% 75%, #d99a5f, #9b5b2f 70%, #5d331a); display: flex; align-items: center; justify-content: center; overflow: hidden; }
.wc-pic img { width: 100%; height: 100%; object-fit: contain; }
.wc-pic .wc-ph { font-size: 15px; opacity: 0.85; text-align: center; padding: 10px; }
.wc-rows { margin: 10px 2px 4px; font-size: 15px; }
.wc-row { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin: 3px 0; }
.wc-row b { font-weight: 700; }
.wc-F { color: #ff7ac8; } .wc-M { color: #7ab8ff; }
.wc-badges { display: inline-flex; gap: 4px; flex-wrap: wrap; justify-content: flex-end; }
.wc-badge { width: 24px; height: 24px; border-radius: 7px; display: inline-flex; align-items: center; justify-content: center;
  background: var(--c); color: #fff; box-shadow: inset 0 -2px 0 rgba(0,0,0,0.25), 0 1px 3px rgba(0,0,0,0.5); }
.wc-badge svg { width: 17px; height: 17px; filter: drop-shadow(0 1px 0 rgba(0,0,0,0.35)); }
.wc-dna { background: linear-gradient(135deg, #3b82f6, #a855f7); color: #fff; outline: 2px solid var(--c); }
.wc-none { opacity: 0.55; font-size: 13px; }
.wc-words { font-size: 12.5px; opacity: 0.8; min-height: 16px; margin: 2px 2px 8px; text-align: right; }
.wc-words i { font-style: normal; opacity: 0.75; }
.wc-actions { display: flex; gap: 8px; }
.wc-actions button { flex: 1; font: inherit; font-weight: 800; font-size: 17px; border: none; border-radius: 10px; padding: 10px 8px; cursor: pointer;
  background: #5cc53e; color: #fff; box-shadow: inset 0 -3px 0 rgba(0,0,0,0.25); text-shadow: 0 1px 2px rgba(0,0,0,0.35); }
.wc-actions button:hover { filter: brightness(1.1); }
.wc-actions button.alt { background: #3a8ad6; }
.wc-actions button.del { flex: 0 0 46px; background: #b8322a; }
.wc-actions button.del.sure { flex: 0 0 120px; }
.wc-card.side .wc-actions { visibility: hidden; }
.wc-nav { position: absolute; top: 200px; width: 54px; height: 54px; border-radius: 50%; border: none; cursor: pointer; z-index: 50;
  background: rgba(255,244,230,0.16); color: #fff4e6; font-size: 30px; line-height: 54px; }
.wc-nav:hover { background: rgba(255,244,230,0.3); }
.wc-nav.l { left: calc(50% - 360px); } .wc-nav.r { left: calc(50% + 306px); }
.wc-count { text-align: center; opacity: 0.7; font-size: 14px; margin-top: 4px; }
`;
let styled = false;
function style() { if (!styled) { const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st); styled = true; } }
style();   // the badges show in the HUD too

// Show cards in host (emptied first). cards: [{ title, cls, pic: url | '', ph: placeholder text,
// rows: [[label, html]], genes, pending, actions: [{ label, cls, run }] }].
// Returns { focus(i), destroy() }.
export function showCards(host, cards, start = 0) {
  style();
  host.innerHTML = '';
  const wrap = document.createElement('div'); wrap.className = 'wc-wrap';
  host.appendChild(wrap);
  let cur = Math.max(0, Math.min(cards.length - 1, start));
  const els = cards.map((c, i) => {
    const el = document.createElement('div');
    el.className = 'wc-card ' + (c.cls || '');
    el.innerHTML = `<div class="wc-title">${c.title}</div>
      <div class="wc-pic">${c.pic ? `<img src="${c.pic}" alt="">` : `<div class="wc-ph">${c.ph || ''}</div>`}</div>
      <div class="wc-rows">${c.empty || c.plain ? '' : `<div class="wc-row"><span>Mutations/Traits</span><span class="wc-badges">${geneBadges(c.genes, c.pending)}</span></div>`}
      ${(c.rows || []).map(([a, b]) => `<div class="wc-row"><span>${a}</span><b>${b}</b></div>`).join('')}</div>
      <div class="wc-words">${c.empty || c.plain || c.pending ? '' : geneWords(c.genes)}</div>
      <div class="wc-actions"></div>`;
    const act = el.querySelector('.wc-actions');
    for (const a of c.actions || []) {
      const b = document.createElement('button');
      b.className = a.cls || ''; b.innerHTML = a.label;
      b.onclick = (e) => { e.stopPropagation(); if (i === cur) a.run(b); else focus(i); };
      act.appendChild(b);
    }
    el.onclick = () => { if (i !== cur) focus(i); };
    wrap.appendChild(el);
    return el;
  });
  const nav = (cls, d, txt) => { const b = document.createElement('button'); b.className = 'wc-nav ' + cls; b.textContent = txt; b.onclick = () => focus(cur + d); wrap.appendChild(b); return b; };
  const L = nav('l', -1, '‹'), R = nav('r', 1, '›');
  const count = document.createElement('div'); count.className = 'wc-count'; host.appendChild(count);
  function focus(i) {
    cur = Math.max(0, Math.min(cards.length - 1, i));
    els.forEach((el, k) => {
      const o = k - cur, a = Math.abs(o);
      el.classList.toggle('center', o === 0); el.classList.toggle('side', o !== 0);
      el.style.transform = `translateX(${o * 250}px) translateZ(${-a * 160}px) rotateY(${-o * 24}deg) scale(${o ? 0.82 : 1})`;
      el.style.zIndex = 20 - a; el.style.opacity = a > 2 ? 0 : 1; el.style.pointerEvents = a > 2 ? 'none' : '';
    });
    L.style.visibility = cur > 0 ? '' : 'hidden'; R.style.visibility = cur < cards.length - 1 ? '' : 'hidden';
    count.textContent = cards.length > 1 ? `${cur + 1} of ${cards.length} · ← → to look through them` : '';
  }
  const key = (e) => {
    if (!host.isConnected || host.offsetParent === null && getComputedStyle(host).position !== 'fixed') return;
    if (e.key === 'ArrowLeft') { focus(cur - 1); e.stopPropagation(); } else if (e.key === 'ArrowRight') { focus(cur + 1); e.stopPropagation(); }
  };
  window.addEventListener('keydown', key, true);
  focus(cur);
  return { focus, current: () => cur, destroy() { window.removeEventListener('keydown', key, true); host.innerHTML = ''; } };
}
