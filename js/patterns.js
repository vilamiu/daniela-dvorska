// Calm breathing and the five breathing pattern disorders proposed by Boulding et al. (Eur Respir Rev 2016;25:287-294).
// at(t) gives the moment t (seconds) of each: c = how far the chest is opened, a = how far the diaphragm has dropped and the
// belly come forward. 0 is the resting level after a calm breath out. up / low: how the chest movement is shared between
// upper and lower ribs. Shapes follow the paper's descriptions; speeds and sizes are chosen so the difference can be seen.
const PI = Math.PI;
const breath = (t, T, rise, fall) => {           // one breath of T seconds: in for `rise`, out for `fall`, then rest
  t = ((t % T) + T) % T;
  return t < rise ? (1 - Math.cos(t / rise * PI)) / 2 : t < rise + fall ? (1 + Math.cos((t - rise) / fall * PI)) / 2 : 0;
};
// Sighing: uneven breaths and then one of three times the usual size
const SIGHS = [[0.40, 3.5], [0.34, 2.9], [0.44, 4.1], [1.26, 6.0], [0.30, 4.4], [0.42, 3.2]], ROUND = SIGHS.reduce((s, x) => s + x[1], 0);

export const PATTERNS = {
  calm: { up: 0.5, low: 1.5, lift: 0, at(t) { const w = 0.42 * breath(t, 60 / 14, 1.7, 2.1); return { c: w, a: w * 1.5 }; } },
  hyper: { up: 0.9, low: 0.8, lift: 0.02, at(t) { const w = breath(t, 2, 0.9, 1.1); return { c: 0.42 + 0.62 * w, a: 0.40 + 0.45 * w }; } },
  sigh: { up: 0.9, low: 0.95, lift: 0.02, at(t) { t = ((t % ROUND) + ROUND) % ROUND; let i = 0; while (t > SIGHS[i][1]) t -= SIGHS[i++][1]; const [size, T] = SIGHS[i], w = size * breath(t, T, T * 0.42, T * 0.5); return { c: w, a: w * 0.95 }; } },
  chest: { up: 1.3, low: 0.12, lift: 0.08, at(t) { const w = breath(t, 3, 1.3, 1.6); return { c: 0.14 + 0.92 * w, a: 0.02 + 0.10 * w }; } },
  push: { up: 0.5, low: 1.0, lift: 0, at(t) { const w = breath(t, 4.6, 1.5, 2.5); return { c: -0.26 + 0.44 * w, a: -0.62 + 0.88 * w }; } },
  apart: { up: 0.7, low: 1.0, lift: 0, at(t) { return { c: 0.72 * breath(t, 3.8, 1.7, 2.1), a: 0.72 * breath(t - 1.5, 3.8, 1.7, 2.1) }; } },
};
