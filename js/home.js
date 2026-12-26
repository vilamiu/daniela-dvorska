// Home page: the hero ribcage you can breathe with, and the breathing patterns.
import { drawRibs, drawPair, drawRibbon, wave, mix, OUT, IN, INK } from './ribs.js';
import { PATTERNS } from './patterns.js';
import { orbit, FRONT } from './orbit.js';
import { startMenu } from './menu.js';
import { startMap } from './bodymap.js';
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
      result.textContent = t(`Tu ritmo ahora: ${rate} respiraciones por minuto. En calma, un adulto suele respirar entre 10 y 14. Es una curiosidad, no un diagnóstico.`,
        `Your pace right now: ${rate} breaths a minute. A calm adult usually takes 10 to 14. A curiosity, not a diagnosis.`,
        `Vaše tempo teraz: ${rate} dychov za minútu. Pri pokojnom dýchaní je to u dospelého zvyčajne 10 až 14. Je to len zaujímavosť, nie diagnóza.`);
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

  // Breathing patterns
  const cmpTurn = orbit($('cmpRibs'), { yaw: FRONT, buttons: buttons('cmpViews'), onturn: paintSoon });
  const cmp = $('cmpRibs'), cmpTrace = $('cmpTrace'), picks = [...document.querySelectorAll('[data-mode]')];
  let mode = 'calm', cmpSamples = [], clock = 0, since = 9, was = null, nowShape = null;
  const BIG = 1.25;                                    // drawn a little larger than life
  const shape = (m, at) => { const p = PATTERNS[m], q = p.at(at); return { c: q.c, a: q.a, up: p.up * q.c * BIG, low: p.low * q.c * BIG, dia: q.a * BIG, lift: p.lift * q.c }; };
  const setMode = (m) => {
    mode = m; was = nowShape; since = 0; clock = 0;
    for (const b of picks) b.setAttribute('aria-pressed', String(b.dataset.mode === m));
    for (const p of document.querySelectorAll('[data-for]')) p.classList.toggle('off', p.dataset.for !== m);
    cmpSamples = []; for (let k = 20; k > 0; k -= 0.04) { const q = PATTERNS[m].at(-k); cmpSamples.push([last - k, q.c, q.a]); }
    if (still.matches) { nowShape = shape(m, 1.6); was = null; paintCmp(last); }
  };
  const paintCmp = (now) => {
    if (!nowShape) nowShape = shape(mode, 0);
    drawRibs(cmp, 1, { pattern: nowShape, yaw: cmpTurn.yaw, pitch: cmpTurn.pitch, ink: '#dce8f6', blood: '#7cc4f2', ground: INK, bone: '#2f6496', trail: true });
    drawPair(cmpTrace, cmpSamples, now);
  };
  for (const b of picks) b.addEventListener('click', () => setMode(b.dataset.mode));
  // Opening the details of one pattern opens them for all, so they can be compared
  const folds = [...document.querySelectorAll('.both .more')];
  for (const f of folds) f.addEventListener('toggle', () => { for (const o of folds) o.open = f.open; });
  setMode('calm');

  // Drawing pauses off screen; slide the past forward so the line carries on without a flat stretch
  const closeGap = (list, now) => { const gap = now - list[list.length - 1][0]; if (gap > 0.3) for (const x of list) x[0] += gap - 0.02; };
  const eye = new IntersectionObserver((es) => { for (const e of es) { if (e.target === hero) heroOn = e.isIntersecting; else cmpOn = e.isIntersecting; } });
  eye.observe(hero); eye.observe($('patrones'));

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
      clock += dt; since += dt; const goal = shape(mode, clock);
      if (was && since < 0.7) { const k = since / 0.7, e = k * k * (3 - 2 * k); nowShape = {}; for (const n in goal) nowShape[n] = was[n] + (goal[n] - was[n]) * e; } else nowShape = goal;
      closeGap(cmpSamples, now); cmpSamples.push([now, goal.c, goal.a]); if (cmpSamples.length > 2200) cmpSamples.splice(0, 500);
      cmpTurn.step(dt); paintCmp(now);
    }
  }
  requestAnimationFrame(frame);
  addEventListener('resize', () => { paintHero(last); paintCmp(last); });
  // The lungs further down are a bigger download, so they wait until the reader is getting close
  startMenu();
  const map = startMap();
  let lungs = null;
  const soon = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { soon.disconnect(); import('./lungview.js').then((m) => { lungs = m.startLungs(); }).catch((e) => console.error(e)); } }, { rootMargin: '1200px 0px' });
  soon.observe($('pulmones'));
  return { relabel() { map.relabel(); lungs?.relabel(); const s = state; state = '-'; setWord(s === '-' ? '' : s); if (!done) result.textContent = t('Arrastra la caja torácica para girarla.', 'Drag the ribcage to turn it.'); } };
}
