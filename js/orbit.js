// Lets a drawing be turned: drag it, or press one of its view buttons. Vertical swipes still scroll the page on a phone.
export const FRONT = -0.28, SIDE = 1.45, BACK = Math.PI - 0.22;
const NAMED = { front: FRONT, side: SIDE, back: BACK };

export function orbit(canvas, { yaw = FRONT, buttons = [], onturn } = {}) {
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const o = { yaw, pitch: 0.07, to: null, toPitch: 0.07 };
  let from = null;
  const mark = (name) => { for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.view === name)); };
  o.view = (name) => {
    const a = NAMED[name]; o.to = o.yaw + Math.atan2(Math.sin(a - o.yaw), Math.cos(a - o.yaw)); o.toPitch = 0.07; mark(name);
    if (still.matches) { o.yaw = o.to; o.pitch = o.toPitch; o.to = null; }
    onturn?.();
  };
  o.step = (dt) => {
    if (o.to == null) return;
    const k = 1 - Math.exp(-dt / 0.28); o.yaw += (o.to - o.yaw) * k; o.pitch += (o.toPitch - o.pitch) * k;
    if (Math.abs(o.to - o.yaw) < 0.002) { o.yaw = o.to; o.to = null; }
  };
  canvas.classList.add('turns');
  canvas.addEventListener('pointerdown', (e) => { if (e.button) return; from = [e.clientX, e.clientY]; o.to = null; canvas.setPointerCapture?.(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    if (!from) return;
    o.yaw += (e.clientX - from[0]) * 0.011; if (e.pointerType === 'mouse') o.pitch = Math.min(0.7, Math.max(-0.6, o.pitch + (e.clientY - from[1]) * 0.006));
    from = [e.clientX, e.clientY]; mark(null); onturn?.();
  });
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(n, () => { from = null; });
  for (const b of buttons) b.addEventListener('click', () => o.view(b.dataset.view));
  return o;
}
