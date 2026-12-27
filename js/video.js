// Exercise videos. They stay on YouTube, usually unlisted; here we only keep each one's id and the name Daniela gives it.
import { h, t, lang } from './dom.js';

const ID = /(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^\s#]*&)?v=|embed\/|shorts\/|live\/))([\w-]{11})(?![\w-])/;
const fail = (code) => Object.assign(new Error(code), { code });

// One video per line, with or without a name in front of the link. Videos without a name take the one they have on YouTube.
export async function readLinks(text) {
  const out = [];
  for (const line of text.split('\n').map(x => x.trim()).filter(Boolean)) {
    const video = line.match(ID)?.[1];
    if (!video) throw fail(/[?&]list=|\/playlist/.test(line) ? 'video/list' : 'video/link');
    const name = line.replace(/\S*youtu\S*/, '').replace(/^[\s|:,–-]+|[\s|:,–-]+$/g, '') || await title(video);
    if (!name) throw fail('video/name');
    out.push({ name: name.slice(0, 80), video });
  }
  return out;
}
async function title(video) {
  try { return (await (await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent('https://www.youtube.com/watch?v=' + video)}`, { signal: AbortSignal.timeout(8000) })).json()).title.trim(); }
  catch { return ''; }
}

// Nothing is asked of YouTube until someone presses play.
export function player({ name, video }) {
  const box = h('div.video'), play = h('button', { type: 'button', 'aria-label': t(`Ver el vídeo: ${name}`, `Watch the video: ${name}`, `Pozrieť video: ${name}`), onclick: () => {
    const f = h('iframe', { src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(video)}?autoplay=1&rel=0&playsinline=1&hl=${lang}`, title: name, allow: 'autoplay; encrypted-media; fullscreen; picture-in-picture', allowfullscreen: true, referrerpolicy: 'strict-origin-when-cross-origin' });
    box.replaceChildren(f); f.focus();
  } }, h('span.go'), h('span', t('Ver el vídeo', 'Watch the video')));
  box.append(play); return box;
}
