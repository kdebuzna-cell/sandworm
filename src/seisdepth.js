// The sand depth the seismic view shows: the true depth, blurred over about
// 100 m, so the map reads as broad gradual bands (shallow by the rocks, deeper
// further out) instead of blotchy pockets and holes. Only the colours use it:
// diving, digging and everything else go by the true depth.
// (Own module: no new exports from files others already import.)
import { sandHeight, bedrockHeight } from './terrain.js';

const S = 32;            // metres between the blurred samples
const cache = new Map();
const KEEP = 60000;

function trueDepth(x, z) {
  const b0 = bedrockHeight(x, z), s = sandHeight(x, z);
  const b = bedrockHeight.rockUnder ? bedrockHeight.rockUnder(s, b0) : b0;
  return s > b ? s - b : 0;
}

function lattice(i, j) {
  const key = i * 100003 + j;
  let v = cache.get(key);
  if (v !== undefined) return v;
  // A soft 5×5 blur, 24 m apart (reaches ±48 m), centre weighted most.
  const x0 = i * S, z0 = j * S;
  let sum = 0, wsum = 0;
  for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) {
    const w = (3 - Math.abs(a)) * (3 - Math.abs(b));
    sum += w * trueDepth(x0 + a * 24, z0 + b * 24); wsum += w;
  }
  v = sum / wsum;
  if (cache.size > KEEP) cache.clear();
  cache.set(key, v);
  return v;
}

// d: the true depth here, if known. Thin sand (near rock) keeps its true depth,
// so the rocks still get their red-to-yellow rims; from ~40 m down it's all blur.
export function seisDepth(x, z, d) {
  const sm = blurred(x, z);
  if (d === undefined) return sm;
  const k = d >= 45 ? 1 : d <= 0 ? 0 : (d / 45) * (d / 45) * (3 - 2 * d / 45);
  return d + (sm - d) * k;
}
function blurred(x, z) {
  const fx = x / S, fz = z / S, i = Math.floor(fx), j = Math.floor(fz);
  let u = fx - i, t = fz - j;
  u = u * u * (3 - 2 * u) * 0.5 + u * 0.5; t = t * t * (3 - 2 * t) * 0.5 + t * 0.5;   // softened corners
  const a = lattice(i, j), b = lattice(i + 1, j), c = lattice(i, j + 1), d = lattice(i + 1, j + 1);
  return (a + (b - a) * u) * (1 - t) + (c + (d - c) * u) * t;
}
