// "Your whole body breathes with you": joins each short text to its point on the figure, and lights both up together.
// The figure in index.html is traced from BodyParts3D, like the ribs and lungs.
export function startMap() {
  const map = document.querySelector('.map'), links = map.querySelector('.links'), items = [...map.querySelectorAll('li')], lines = {};
  for (const li of items) { const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); links.append(p); lines[li.dataset.at] = p; }
  const dot = (k) => map.querySelector(`[data-dot="${k}"]`);
  const join = () => {
    const box = map.getBoundingClientRect(); if (!box.width) return;
    for (const li of items) {
      const a = li.getBoundingClientRect(), d = dot(li.dataset.at).querySelector('circle:not(.halo):not(.hit)').getBoundingClientRect(), left = a.left < d.left, i = li.querySelector('.ico').getBoundingClientRect();
      const words = document.createRange(); words.selectNodeContents(li.querySelector('h3')); const h = words.getBoundingClientRect();
      const x1 = (left ? h.right + 12 : i.left - 8) - box.left, y1 = i.top + i.height / 2 - box.top, x2 = (left ? d.left : d.right) - box.left, y2 = d.top + d.height / 2 - box.top, mid = x1 + (x2 - x1) * 0.45;
      lines[li.dataset.at].setAttribute('d', `M${x1},${y1} C${mid},${y1} ${mid},${y2} ${x2},${y2}`);
    }
  };
  const light = (k) => { for (const li of items) { const on = li.dataset.at === k; li.classList.toggle('on', on); lines[li.dataset.at].classList.toggle('on', on); dot(li.dataset.at).classList.toggle('on', on); } };
  // Pointing at either one lights both. Pressing a point keeps it lit and brings its text into view when it is off screen, as on a phone.
  let kept = null;
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), dots = [...map.querySelectorAll('.dot')], text = (k) => items.find((li) => li.dataset.at === k);
  const choose = (k) => {
    kept = k; light(k);
    const li = text(k), r = li.getBoundingClientRect(), top = document.querySelector('header').getBoundingClientRect().bottom;
    if (r.top < Math.max(0, top) || r.bottom > innerHeight - 16) li.scrollIntoView({ block: 'center', behavior: calm.matches ? 'auto' : 'smooth' });
  };
  for (const el of [...items, ...dots]) {
    const k = el.dataset.at || el.dataset.dot;
    el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') light(k); });
    el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') light(kept); });
  }
  for (const li of items) li.tabIndex = -1;
  for (const d of dots) {
    d.setAttribute('role', 'button'); d.setAttribute('tabindex', '0');
    d.addEventListener('click', () => choose(d.dataset.dot));
    d.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(d.dataset.dot); text(d.dataset.dot).focus({ preventScroll: true }); } });
  }
  document.addEventListener('click', (e) => { if (kept && !e.target.closest('.dot, .map li')) { kept = null; light(null); } });
  const name = () => { for (const d of dots) d.setAttribute('aria-label', text(d.dataset.dot).querySelector('h3').textContent); };
  name();
  new ResizeObserver(join).observe(map); document.fonts?.ready.then(join);
  return { relabel() { name(); join(); } };
}
