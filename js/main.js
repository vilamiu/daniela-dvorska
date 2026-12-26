// Shows the home page, the privacy page or the account area, depending on the address.
import { applyLang, t } from './dom.js';
import { startHome } from './home.js';
import { isArea, show, leave, signedIn, signOut } from './area.js';

const $ = (id) => document.getElementById(id);
const home = startHome();
const account = $('account');
let out = false;

function label() {
  out = document.body.classList.contains('in-area') && signedIn();
  account.textContent = out ? t('Salir', 'Sign out', 'Odhlásiť') : signedIn() ? t('Mi espacio', 'My space') : t('Entrar', 'Sign in', 'Prihlásiť');
  account.href = out ? '#inicio' : signedIn() ? '#mi-espacio' : '#entrar';
}
account.addEventListener('click', (e) => { if (out) { e.preventDefault(); signOut(); } });

async function route(moved) {
  const hash = decodeURIComponent(location.hash.slice(1)), area = isArea(hash), priv = hash === 'privacidad';
  $('home').hidden = area || priv; $('area').hidden = !area; $('privacy').hidden = !priv;
  document.body.classList.toggle('in-area', area || priv);
  if (area) { if (moved) scrollTo({ top: 0, behavior: 'instant' }); await show(hash); }
  else {
    leave();
    const target = !priv && hash && $(hash);
    if (target && hash !== 'contenido') target.scrollIntoView(); else if (moved) scrollTo({ top: 0, behavior: 'instant' });
  }
  label();
}
for (const b of document.querySelectorAll('[data-lang]')) b.addEventListener('click', () => { applyLang(b.dataset.lang); home.relabel(); route(false); });
addEventListener('hashchange', () => route(true));
applyLang(); home.relabel(); route(false);
