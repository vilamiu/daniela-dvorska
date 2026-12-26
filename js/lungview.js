// "Where are your lungs?": one drawing to turn around, and two side by side that breathe in time, one with the diaphragm and
// one where only the belly is pushed out. Loaded when the reader gets near it.
import { drawLungs } from './lungs.js';
import { orbit, FRONT } from './orbit.js';
import { t } from './dom.js';

const GOOD = { up: 0.45, low: 1.25, dia: 1, lift: 0 }, STILL = { up: 0, low: -0.12, dia: 0.1, lift: 0 };
const LOOK = { ground: '#edf2fa', skin: '#ffffff' }, YAW = 1.02;
const T = 5, breath = (s) => { s %= T; return s < 1.9 ? (1 - Math.cos(s / 1.9 * Math.PI)) / 2 : s < 4.4 ? (1 + Math.cos((s - 1.9) / 2.5 * Math.PI)) / 2 : 0; };

export function startLungs() {
  const $ = (id) => document.getElementById(id), still = matchMedia('(prefers-reduced-motion: reduce)');
  const big = $('lungs'), good = $('mythGood'), belly = $('mythBelly'), seen = new Set(), bars = {};
  let clock = 0, last = 0, w = still.matches ? 1 : 0;
  const paint = () => {
    if (seen.has(big)) drawLungs(big, { ...LOOK, v: still.matches ? 0.3 : w * 0.8, pattern: GOOD, belly: still.matches ? 0 : w * 0.08, yaw: turn.yaw, pitch: turn.pitch, edge: true });
    if (seen.has(good)) drawLungs(good, { ...LOOK, v: w, pattern: GOOD, belly: 0.12 * w, yaw: YAW, dots: true, edge: true });
    if (seen.has(belly)) drawLungs(belly, { ...LOOK, v: w, pattern: STILL, belly: 0.42 * w, yaw: YAW, dots: true, edge: true });
    if (seen.has(good) || seen.has(belly)) for (const [kind, share] of [['good', [0.4, 1, 1]], ['belly', [1, 0.05, 0.02]]]) bars[kind].forEach((el, i) => el.style.setProperty('--v', (share[i] * w).toFixed(3)));
  };
  const label = () => {
    for (const box of document.querySelectorAll('.bars')) {
      box.replaceChildren(...[t('Barriga', 'Belly'), t('Costillas inferiores', 'Lower ribs'), t('Aire que entra', 'Air breathed in')].map((text, i) => { const s = document.createElement('span'); if (i === 2) s.className = 'air'; s.append(text, document.createElement('i')); return s; }));
      bars[box.dataset.kind] = [...box.querySelectorAll('i')];
    }
  };
  label();
  const turn = orbit(big, { yaw: FRONT, buttons: [...document.querySelectorAll('#lungViews [data-view]')], onturn: () => { if (still.matches) paint(); } });
  const eye = new IntersectionObserver((es) => { for (const e of es) e.isIntersecting ? seen.add(e.target) : seen.delete(e.target); if (still.matches) paint(); });
  for (const c of [big, good, belly]) eye.observe(c);
  requestAnimationFrame(function frame(ms) {
    requestAnimationFrame(frame);
    const dt = ms / 1000 - last; if (dt < 0.03 || still.matches) return;                  // 30 pictures a second is plenty
    last = ms / 1000; if (!seen.size) return;
    clock += Math.min(dt, 0.1); w = breath(clock); turn.step(Math.min(dt, 0.1)); paint();
  });
  addEventListener('resize', paint);
  return { relabel() { label(); paint(); } };
}
