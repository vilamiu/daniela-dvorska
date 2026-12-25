// Home page: the hero ribcage you can breathe with, and the two-patterns comparison.
import { drawRibs, drawTrace, drawRibbon, wave, mix, PATTERNS, OUT, IN, INK } from './ribs.js';
import { orbit, FRONT, BACK } from './orbit.js';
import { t } from './dom.js';

const $ = (id) => document.getElementById(id);
const still = matchMedia('(prefers-reduced-motion: reduce)');

export function startHome() {
  const hero = $('hero'), ribs = $('ribs'), trace = $('trace'), hold = $('hold'), word = $('holdWord'), result = $('result');
  let v = 0, mid = 0, holding = false, lastTouch = -1e9, autoT = 0, starts = [], done = false;
  const paintSoon = () => { if (still.matches) { paintHero(last); paintCmp(last); } };
  const buttons = (id) => [...document.querySelectorAll(`#${id} [data-view]`)];
  const turn = orbit(ribs, { yaw: FRONT, buttons: buttons('heroViews'), onturn: paintSoon });
  const samples = [];
  let last = performance.now() / 1000, heroOn = true, cmpOn = false, state = '';
  // Give the trace a past, so it isn't empty on arrival
  for (let k = 36; k > 0; k -= 0.05) samples.push([last - k, wave(-k, 4, 0, 6)]);

  const setWord = (s) => {
    if (s === state) return; state = s;
    word.textContent = s === 'in' ? t('Inhala', 'Breathe in') : s === 'out' ? t('Exhala, suelta', 'Let it go') : t('Mantén pulsado e inhala', 'Hold to breathe in');
  };
  const press = () => {
    if (holding) return;
    const now = performance.now() / 1000;
    if (starts.length && now - starts[starts.length - 1] > 25) starts = [];
    if (!starts.length || now - starts[starts.length - 1] > 1.2) starts.push(now);
    holding = true; lastTouch = now; hold.classList.add('on'); setWord('in');
    if (starts.length >= 4) {
      const span = starts.slice(-4), rate = Math.round(60 / ((span[3] - span[0]) / 3)); done = true;
      result.textContent = t(`Tu ritmo ahora: ${rate} respiraciones por minuto. En reposo, lo habitual en un adulto es entre 12 y 20. Es una curiosidad, no un diagnóstico.`,
        `Your pace right now: ${rate} breaths a minute. For an adult at rest, 12 to 20 is usual. A curiosity, not a diagnosis.`);
    } else if (!done) result.textContent = t('Suelta para exhalar. Hazlo tres veces a tu ritmo.', 'Release to breathe out. Do it three times at your own pace.');
  };
  const release = () => { if (!holding) return; holding = false; lastTouch = performance.now() / 1000; hold.classList.remove('on'); setWord('out'); };
  hold.addEventListener('pointerdown', (e) => { if (e.button) return; hold.setPointerCapture?.(e.pointerId); press(); });
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) hold.addEventListener(n, release);
  hold.addEventListener('contextmenu', (e) => e.preventDefault());
  hold.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) press(); } });
  hold.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); release(); } });

  const paintHero = (now) => {
    const ground = mix(OUT, IN, v);
    hero.style.backgroundColor = ground;
    drawRibs(ribs, v, { yaw: turn.yaw, pitch: turn.pitch, ground, trail: true });
    drawRibbon(trace, samples, now, { seconds: innerWidth < 760 ? 16 : 34 });
    word.style.fontStretch = `${Math.round(80 + 45 * v)}%`;
  };

  // Comparison
  const cmpTurn = orbit($('cmpRibs'), { yaw: BACK, buttons: buttons('cmpViews'), onturn: paintSoon });
  const cmp = $('cmpRibs'), cmpTrace = $('cmpTrace'), cmpSamples = [];
  let amp = 0.38, mode = 'high', cv = 0, cphase = 0, blend = { ...PATTERNS.high };
  const setMode = (m) => {
    mode = m;
    for (const b of document.querySelectorAll('[data-mode]')) b.setAttribute('aria-pressed', String(b.dataset.mode === m));
    for (const p of document.querySelectorAll('[data-for]')) p.classList.toggle('off', p.dataset.for !== m);
    if (still.matches) { blend = { ...PATTERNS[m] }; cv = 1; paintCmp(performance.now() / 1000); }
  };
  const paintCmp = (now) => {
    drawRibs(cmp, cv, { pattern: blend, yaw: cmpTurn.yaw, pitch: cmpTurn.pitch, ink: '#dce8f6', blood: '#7cc4f2', ground: INK, bone: '#2f6496', trail: true });
    drawTrace(cmpTrace, cmpSamples, now, { seconds: 24, color: '#dce8f6', dot: '#7cc4f2' });
  };
  for (const b of document.querySelectorAll('[data-mode]')) b.addEventListener('click', () => setMode(b.dataset.mode));
  for (let k = 36; k > 0; k -= 0.05) cmpSamples.push([last - k, 0.38 * wave(-k, 1.4, 0, 1.6)]);
  setMode('high');

  // Drawing pauses off screen; slide the past forward so the line carries on without a flat stretch
  const closeGap = (list, now) => { const gap = now - list[list.length - 1][0]; if (gap > 0.3) for (const x of list) x[0] += gap - 0.02; };
  const eye = new IntersectionObserver((es) => { for (const e of es) { if (e.target === hero) heroOn = e.isIntersecting; else cmpOn = e.isIntersecting; } });
  eye.observe(hero); eye.observe($('dos'));

  function frame(ms) {
    requestAnimationFrame(frame);
    const now = ms / 1000, dt = Math.min(0.05, Math.max(0, now - last)); last = now;
    if (document.getElementById('home').hidden) return;
    if (heroOn) {
      const mine = holding || now - lastTouch < 5;
      if (mine || still.matches) {
        const k = 1 - Math.exp(-dt / (holding ? 0.75 : 0.9)), to = holding ? 1 : still.matches && lastTouch < 0 ? 0.55 : 0;
        mid += (to - mid) * k; v += (mid - v) * (1 - Math.exp(-dt / 0.35));
        autoT = 4 + 6 * Math.acos(Math.max(-1, Math.min(1, 2 * v - 1))) / Math.PI;   // resume the slow rhythm from here
      } else {
        autoT += dt; const w = wave(autoT, 4, 0, 6); v = w; mid = w; setWord('');
      }
      closeGap(samples, now); samples.push([now, v]); if (samples.length > 2600) samples.splice(0, 600);
      turn.step(dt);
      paintHero(now);
    }
    if (cmpOn && !still.matches) {
      const goal = PATTERNS[mode]; const k = 1 - Math.exp(-dt / 0.6);
      for (const key in goal) blend[key] += (goal[key] - blend[key]) * k;
      const T = mode === 'high' ? 3 : 8.6; cphase = (cphase + dt / T) % 1;
      cv = mode === 'high' ? wave(cphase * 3, 1.4, 0, 1.6) : wave(cphase * 8.6, 3.6, 0, 5);
      amp += ((mode === 'high' ? 0.38 : 1) - amp) * k; closeGap(cmpSamples, now); cmpSamples.push([now, cv * amp]); if (cmpSamples.length > 2200) cmpSamples.splice(0, 500);
      cmpTurn.step(dt); paintCmp(now);
    }
  }
  requestAnimationFrame(frame);
  addEventListener('resize', () => { paintHero(last); paintCmp(last); });
  return { relabel() { const s = state; state = '-'; setWord(s === '-' ? '' : s); if (!done) result.textContent = t('Arrastra la caja torácica para girarla.', 'Drag the ribcage to turn it.'); } };
}
