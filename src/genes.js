// Colour, mutations and traits (user's design, 2026-12-16).
//
// Every worm you play has its own shade: a little redder, more orange, paler
// and sandier, or a touch darker or lighter (tone).
//
// Your young spin a "wheel of luck" the moment they turn from a sandling into
// a worm (brood.js):
//  - Mutation: if you (the parent) carry one, 30% get it from you; the rest,
//    and every youngster of an unmutated parent, have a 10% chance of a random
//    one. Mutations change only the colour, plus +10% to the chance a worm
//    dances back when you court it (mating.js, rivals.js).
//  - Traits: 30% chance of one; only if that hits, another 30% roll for a
//    second (70% none, 21% one, 9% two). Traits change stats (TRAITS below).
// When you carry on as one of your young, you take on its genes.
import * as THREE from 'three';
import { rnd } from './util.js';
import { multOf, textAt, nameOf, levelOfTrait } from './upgrades.js';

export const MUTATIONS = {
  black:  { name: 'Melanistic', text: 'almost black, with dark sandy tones', color: '#2a231d', ink: '#c9b49a', to: '#15110d', k: 0.74 },
  rust:   { name: 'Rust',       text: 'deep rust red, like old iron',        color: '#a8452a', ink: '#ffd2b8', mul: [1.18, 0.78, 0.62], to: '#7a2a12', k: 0.55 },
  albino: { name: 'Albino',     text: 'pale, almost white',                  color: '#efe1d4', ink: '#7a5a4a', to: '#f1e4d8', k: 0.72 },
  // Camouflage: takes on the colour of the sand under it as it goes
  // (player.js SmallWorm), and people spot it much later (patrols.js). Half as
  // likely as each of the others when a young rolls a random mutation.
  camo:   { name: 'Camouflage', text: 'the colour of the sand it is on; people spot it much later', color: '#e38a4c', ink: '#5a2e12', to: '#e38a4c', k: 0.85, camo: true, odds: 0.5 },
};
export const MUTATION_KEYS = Object.keys(MUTATIONS);

// k: the multiplier it gives at level I (upgrades.js has all five). icon: drawn by cards.js.
export const TRAITS = {
  strong:   { name: 'Strong',      text: '+10% damage',                    k: 1.10, color: '#e0503a', icon: 'fang' },
  hardy:    { name: 'Hardy',       text: '+10% health',                    k: 1.10, color: '#58c05a', icon: 'heart' },
  swift:    { name: 'Swift',       text: '+10% speed',                     k: 1.10, color: '#43a8e8', icon: 'bolt' },
  glutton:  { name: 'Glutton',     text: '+15% growth rate',               k: 1.15, color: '#e8b43a', icon: 'grow' },
  hide:     { name: 'Thick hide',  text: '−15% damage from people and worms', k: 0.85, color: '#9a7a5a', icon: 'shield' },
  healer:   { name: 'Quick healer', text: '+50% healing',                  k: 1.50, color: '#e872b0', icon: 'cross' },
  tireless: { name: 'Tireless',    text: '+20% stamina',                   k: 1.20, color: '#9a7af0', icon: 'wind' },
};
export const TRAIT_KEYS = Object.keys(TRAITS);

const pick = (a) => a[Math.floor(Math.random() * a.length)];

// A worm's own shade: [r, g, b] multipliers round 1.
export function randomTone() {
  const v = rnd(0.9, 1.1);                     // darker … lighter
  const kind = Math.random();
  let r = 1, g = 1, b = 1;
  if (kind < 0.25) { r = rnd(1.04, 1.12); g = rnd(0.9, 0.97); b = rnd(0.85, 0.94); }        // redder
  else if (kind < 0.5) { r = rnd(1.04, 1.1); g = rnd(0.98, 1.03); b = rnd(0.82, 0.9); }     // more orange
  else if (kind < 0.75) { r = rnd(1.02, 1.08); g = rnd(1.02, 1.08); b = rnd(0.98, 1.06); }  // paler, sandier
  else { r = rnd(0.97, 1.03); g = rnd(0.97, 1.03); b = rnd(0.97, 1.03); }                    // plain
  return [+(r * v).toFixed(3), +(g * v).toFixed(3), +(b * v).toFixed(3)];
}

export function freshGenes() { return { tone: randomTone(), mut: null, traits: [] }; }

// The wheel of luck. parentMut: the mutation the parent carries, if any.
export function rollGenes(parentMut = null) {
  const g = freshGenes();
  if (parentMut && MUTATIONS[parentMut] && Math.random() < 0.3) { g.mut = parentMut; g.inherited = true; }
  else if (Math.random() < 0.1) {
    // Weighted: camouflage is half as likely as the rest.
    const w = MUTATION_KEYS.map((k) => MUTATIONS[k].odds || 1), sum = w.reduce((a, b) => a + b, 0);
    let x = Math.random() * sum, i = 0;
    while (i < w.length - 1 && (x -= w[i]) >= 0) i++;
    g.mut = MUTATION_KEYS[i];
  }
  if (Math.random() < 0.3) {
    g.traits.push(pick(TRAIT_KEYS));
    if (Math.random() < 0.3) g.traits.push(pick(TRAIT_KEYS.filter((t) => t !== g.traits[0])));
  }
  return g;
}

// A trait's multiplier (1 if the worm hasn't got it).
export function traitK(genes, key) {
  return genes && genes.traits && genes.traits.includes(key) ? multOf(genes, key) : 1;
}

// The skin colour change (SmallWorm's tint): { mul, to, k }.
// base: an extra multiply (your young as wild worms are drawn a little paler).
export function geneTint(genes, base = null) {
  const t = genes && genes.tone ? genes.tone : [1, 1, 1];
  const mul = new THREE.Color(t[0], t[1], t[2]);
  if (base) mul.multiply(base);
  const m = genes && genes.mut && MUTATIONS[genes.mut];
  if (m && m.mul) mul.multiply(new THREE.Color(m.mul[0], m.mul[1], m.mul[2]));
  return { mul, to: m ? new THREE.Color(m.to) : null, k: m ? m.k : 0, camo: !!(m && m.camo) };
}

// A line for messages: "Albino! Traits: Swift (+10% speed)".
export function genesText(g) {
  if (!g) return '';
  const parts = [];
  if (g.mut) parts.push(`mutation: ${MUTATIONS[g.mut].name}${g.inherited ? ' (from you)' : ''}`);
  if (g.traits && g.traits.length) parts.push(`${g.traits.length > 1 ? 'traits' : 'trait'}: ${g.traits.map((k) => `${nameOf(g, k, TRAITS[k].name)} (${textAt(TRAITS[k].text, k, levelOfTrait(g, k))})`).join(', ')}`);
  return parts.length ? parts.join('; ') : '';
}
