// Tiny helpers: safe storage, element builder (text only, never HTML strings), language.
import { SK } from './sk.js';
export const store = {
  get(k) { try { return JSON.parse(localStorage.getItem('dd.' + k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('dd.' + k, JSON.stringify(v)); } catch { /* private window */ } },
  del(k) { try { localStorage.removeItem('dd.' + k); } catch { /* ignore */ } },
};
export function h(tag, props, ...kids) {
  const [name, ...cls] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (cls.length) el.className = cls.join(' ');
  if (props && (props.nodeType || Array.isArray(props) || typeof props !== 'object')) { kids.unshift(props); props = null; }
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : String(kid));
  return el;
}
const guess = () => { const l = (navigator.language || 'es').toLowerCase(); return l.startsWith('es') ? 'es' : /^(sk|cs)/.test(l) ? 'sk' : 'en'; };
export let lang = store.get('lang') || guess();
// Slovak is looked up by its English text in sk.js; sentences with a value inside carry theirs as the third argument.
export const t = (es, en, sk) => (lang === 'es' ? es : lang === 'sk' ? sk ?? SK[en] ?? en : en);
export function applyLang(next) {
  if (next) { lang = next; store.set('lang', next); }
  document.documentElement.lang = lang;
  for (const el of document.querySelectorAll('[data-en]')) {
    if (el.dataset.es == null) el.dataset.es = el.textContent;
    el.textContent = t(el.dataset.es, el.dataset.en);
  }
  for (const b of document.querySelectorAll('[data-lang]')) b.setAttribute('aria-pressed', String(b.dataset.lang === lang));
}
const loc = () => ({ es: 'es-ES', en: 'en-GB', sk: 'sk-SK' })[lang];
// Appointment times are clinic wall-clock strings ("2027-02-03T10:30"), so they never shift with the reader's time zone.
const parts = (s) => { const [d, hm = '12:00'] = s.split('T'); const [y, m, dd] = d.split('-').map(Number), [H, M] = hm.split(':').map(Number); return new Date(y, m - 1, dd, H, M); };
export const fmtDay = (s) => parts(s).toLocaleDateString(loc(), { weekday: 'long', day: 'numeric', month: 'long' });
export const fmtTime = (s) => parts(s).toLocaleTimeString(loc(), { hour: '2-digit', minute: '2-digit' });
export const dayStr = (offset = 0) => { const d = new Date(); d.setDate(d.getDate() + offset); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// Clinic time, and the visitor's own when they are somewhere else (video calls only).
export const ZONE = 'Atlantic/Canary', HERE = Intl.DateTimeFormat().resolvedOptions().timeZone || ZONE;
export const wall = (ms, zone = ZONE) => new Date(ms).toLocaleString('sv-SE', { timeZone: zone }).replace(' ', 'T').slice(0, 16);
export const away = (ms) => wall(ms) !== wall(ms, HERE);
export function when(a) {
  if (!a.start || a.place !== 'online' || !away(a.start)) return { day: fmtDay(a.at), time: fmtTime(a.at), note: '' };
  const w = wall(a.start, HERE); return { day: fmtDay(w), time: fmtTime(w), note: t(` en tu zona (${fmtTime(a.at)} en Canarias)`, ` your time (${fmtTime(a.at)} in the Canaries)`, ` vášho času (${fmtTime(a.at)} na Kanárskych ostrovoch)`) };
}
