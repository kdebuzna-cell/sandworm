// The two worlds: the Deep Desert (index.html) and Cradle of Dust, the jungle
// it used to be (cradle.html). They share the five save slots; this keeps the
// jungle's saves and draws the two cards a new worm chooses from.
const NOSAVE = /[?&]nosave\b/.test(location.search);
// Test pages (?nosave) only remember a jungle worm until the tab is closed.
const STORE = NOSAVE ? sessionStorage : localStorage;
export const OLD = 'sandworm-cradle-v1';   // the jungle's one save, from before it had slots
export const cradleKey = (slot) => `sandworm-cradle-s${slot}`;
const read = (key) => { try { const s = JSON.parse(STORE.getItem(key) || 'null'); return s && typeof s === 'object' ? { ...s, world: 'cradle' } : null; } catch { return null; } };
export const readCradle = (slot) => read(cradleKey(slot));
export function writeCradle(slot, s) { try { STORE.setItem(cradleKey(slot), JSON.stringify(s)); return true; } catch { return false; } }
// An old save shows up in the first empty slot; it moves there for good once you play it.
export function withCradle(desert) {
  const all = desert.map((s, i) => s || readCradle(i + 1)), old = read(OLD), at = all.findIndex((s) => !s);
  if (old && at >= 0) all[at] = { ...old, old: true };
  return all;
}
export function clearCradle(slot, old = false) { try { STORE.removeItem(old ? OLD : cradleKey(slot)); } catch {} }

// For the jungle page: the key to save under (its address says which slot).
export function jungleKey() {
  let slot = +(/[?&]slot=([1-5])\b/.exec(location.search) || [])[1];
  try {
    if (!slot) {   // opened by itself: take an empty slot
      slot = [1, 2, 3, 4, 5].find((n) => !localStorage.getItem(n === 1 ? 'sandworm-save-v1' : `sandworm-save-v1-s${n}`) && !STORE.getItem(cradleKey(n)));
      if (!slot) return OLD;
      const q = new URLSearchParams(location.search); q.set('slot', slot); history.replaceState(null, '', '?' + q.toString().replace(/=(?=&|$)/g, ''));
    }
    const old = STORE.getItem(OLD);
    if (old && !STORE.getItem(cradleKey(slot))) { STORE.setItem(cradleKey(slot), old); STORE.removeItem(OLD); }
  } catch { /* private mode */ }
  return cradleKey(slot);
}
export const jungleUrl = (slot) => `cradle.html?slot=${slot}${NOSAVE ? '&nosave' : ''}`;

export const WORLDS = {
  desert: { name: 'Deep Desert', pic: 'img/desert.jpg', text: 'Hatch among the sand plankton. Feed, grow, fight, and rule the sand.' },
  cradle: { name: 'Cradle of Dust', pic: 'img/cradle.jpg', text: 'Arakkis when it was still green. Wall off its waters and turn the jungle to sand. Single-player.' },
};
const CSS = `
.wd-row { display: flex; gap: 26px; justify-content: center; flex-wrap: wrap; }
#home .wd-card { display: flex; flex-direction: column; width: min(330px, 44vw); padding: 0; border-radius: 18px; overflow: hidden; border: 4px solid #b98a5a; background: linear-gradient(170deg, #3b2a1d, #20160f 70%); color: #fff4e6; text-align: left; box-shadow: 0 10px 40px rgba(0,0,0,0.55); transition: transform 0.2s, filter 0.2s; }
#home .wd-card.cradle { border-color: #6f8f4a; background: linear-gradient(170deg, #2a3a1d, #141d0d 70%); }
#home .wd-card:hover, #home .wd-card:focus-visible { transform: translateY(-6px) scale(1.02); filter: brightness(1.1); }
.wd-card img { display: block; width: 100%; aspect-ratio: 4 / 3; object-fit: cover; }
.wd-card b { display: block; font-size: 23px; font-weight: 800; padding: 12px 16px 2px; } .wd-card span { display: block; font-size: 14px; line-height: 1.45; opacity: 0.85; padding: 0 16px 16px; }`;
// The panel with the two cards; pick('desert' | 'cradle') when one is clicked.
export function worldPanel(pick, back) {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const el = document.createElement('div'); el.id = 'home-world'; el.className = 'hidden';
  el.innerHTML = `<p>Choose your world</p><div class="wd-row">${Object.entries(WORLDS).map(([k, w]) => `<button class="wd-card ${k}" data-w="${k}"><img src="${w.pic}" alt=""><b>${w.name}</b><span>${w.text}</span></button>`).join('')}</div><button class="link">Back</button>`;
  el.addEventListener('click', (e) => { const c = e.target.closest('.wd-card'); if (c) pick(c.dataset.w); else if (e.target.closest('.link')) back(); });
  return el;
}
