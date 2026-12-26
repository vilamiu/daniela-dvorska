// "Your whole body breathes with you": joins each short text to its point on the figure, and lights both up together.
// The figure in index.html is traced from BodyParts3D, like the ribs and lungs.
export function startMap() {
  const map = document.querySelector('.map'), links = map.querySelector('.links'), items = [...map.querySelectorAll('li')], lines = {};
  for (const li of items) { const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); links.append(p); lines[li.dataset.at] = p; }
  const dot = (k) => map.querySelector(`[data-dot="${k}"]`);
  const join = () => {
    const box = map.getBoundingClientRect(); if (!box.width) return;
    for (const li of items) {
      const a = li.getBoundingClientRect(), d = dot(li.dataset.at).querySelector('circle:not(.halo)').getBoundingClientRect(), left = a.left < d.left, i = li.querySelector('.ico').getBoundingClientRect();
      const words = document.createRange(); words.selectNodeContents(li.querySelector('h3')); const h = words.getBoundingClientRect();
      const x1 = (left ? h.right + 12 : i.left - 8) - box.left, y1 = i.top + i.height / 2 - box.top, x2 = (left ? d.left : d.right) - box.left, y2 = d.top + d.height / 2 - box.top, mid = x1 + (x2 - x1) * 0.45;
      lines[li.dataset.at].setAttribute('d', `M${x1},${y1} C${mid},${y1} ${mid},${y2} ${x2},${y2}`);
    }
  };
  const light = (k) => { for (const li of items) { const on = li.dataset.at === k; li.classList.toggle('on', on); lines[li.dataset.at].classList.toggle('on', on); dot(li.dataset.at).classList.toggle('on', on); } };
  for (const el of [...items, ...map.querySelectorAll('.dot')]) { const k = el.dataset.at || el.dataset.dot; el.addEventListener('pointerenter', () => light(k)); el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') light(null); }); }
  new ResizeObserver(join).observe(map); document.fonts?.ready.then(join);
  return { relabel: join };
}
