// How strong each trait is at levels I to V (user, 2026-12-27). A worm is only
// ever born with traits, from a nest (genes.js); shedding its skin (shed.js)
// makes one of them a level stronger. genes.lv: { trait: level }, 1 if not there.
export const LEVELS = {
  strong:   [1.10, 1.13, 1.16, 1.20, 1.25],
  hardy:    [1.10, 1.13, 1.16, 1.20, 1.25],
  swift:    [1.10, 1.12, 1.14, 1.16, 1.18],
  glutton:  [1.15, 1.20, 1.25, 1.30, 1.40],
  hide:     [0.85, 0.82, 0.79, 0.75, 0.70],
  healer:   [1.50, 1.65, 1.80, 2.00, 2.25],
  tireless: [1.20, 1.26, 1.32, 1.40, 1.50],
};
export const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'], TOP = 5;
// Your length (m) at each shed: one shed for every one you've reached.
export const SHED_AT = [50, 100, 150, 200, 300];

export const levelOfTrait = (genes, k) => { const v = Math.floor(genes && genes.lv && genes.lv[k]); return v >= 1 ? Math.min(TOP, v) : 1; };
export const multOf = (genes, k) => LEVELS[k][levelOfTrait(genes, k) - 1];
// "+10% speed" with the number for this level.
export const textAt = (text, k, lv) => text.replace(/\d+/, Math.round(Math.abs(LEVELS[k][lv - 1] - 1) * 100));
export const nameOf = (genes, k, name) => { const l = levelOfTrait(genes, k); return l > 1 ? `${name} ${ROMAN[l]}` : name; };
// Sheds it has used (each made one trait one level stronger) and has earned.
export const shedsUsed = (genes) => ((genes && genes.traits) || []).reduce((n, k) => n + levelOfTrait(genes, k) - 1, 0);
export const shedsEarned = (metres) => SHED_AT.filter((m) => metres >= m).length;
