// The menu of sections: marks where the reader is, and on a phone opens and closes as a list.
export function startMenu() {
  const bar = document.getElementById('jump'), button = document.getElementById('jumpOpen'), home = document.getElementById('home');
  const links = [...bar.querySelectorAll('li a')], sections = [...home.querySelectorAll('section[id]')];
  const open = (on) => { bar.classList.toggle('open', on); button.setAttribute('aria-expanded', on); };
  button.addEventListener('click', () => open(!bar.classList.contains('open')));
  document.addEventListener('click', (e) => { if (!e.target.closest('#jumpOpen')) open(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && bar.classList.contains('open')) { open(false); button.focus(); } });
  // "Home" has no section of its own, so pressing it twice would do nothing
  for (const a of document.querySelectorAll('a[href="#inicio"]')) a.addEventListener('click', () => { if (location.hash === '#inicio' && !home.hidden) scrollTo({ top: 0 }); });

  let waiting = false;
  const mark = () => {
    waiting = false; if (home.hidden) return;
    const line = innerHeight * 0.4, here = sections.filter((s) => s.getBoundingClientRect().top <= line).pop()?.id ?? 'hero', id = here === 'hero' ? 'inicio' : here;
    for (const a of links) a.hash === `#${id}` ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current');
    bar.classList.toggle('past', here !== 'hero');
    bar.classList.toggle('stuck', bar.getBoundingClientRect().top <= 0);
  };
  const soon = () => { if (!waiting) { waiting = true; requestAnimationFrame(mark); } };
  addEventListener('scroll', soon, { passive: true }); addEventListener('resize', soon); addEventListener('hashchange', soon);
  mark();
}
