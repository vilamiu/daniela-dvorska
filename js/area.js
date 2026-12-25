// Sign-in, the patient's space and Daniela's space.
import { h, t, fmtDay, fmtTime, dayStr } from './dom.js';
import * as db from './backend.js';
import { drawRibs, wave, mix, OUT, IN } from './ribs.js';
import { orbit } from './orbit.js';

const root = document.getElementById('area');
const go = (hash) => { if (location.hash === '#' + hash) show(hash); else location.hash = hash; };
let run = 0;            // stops an old view's animation or late data once another view is shown

const PART = { morning: () => t('por la mañana', 'in the morning'), afternoon: () => t('por la tarde', 'in the afternoon'), any: () => t('a cualquier hora', 'any time') };
const TYPE = { first: () => t('Primera visita', 'First visit'), follow: () => t('Visita de seguimiento', 'Follow-up visit') };
const pattern = (e) => [t(`inhala ${e.inhale} s`, `in ${e.inhale} s`), e.hold ? t(`pausa ${e.hold} s`, `hold ${e.hold} s`) : null, t(`exhala ${e.exhale} s`, `out ${e.exhale} s`)].filter(Boolean).join(', ') + t(`, durante ${e.minutes} min`, `, for ${e.minutes} min`);

function explain(e) {
  const m = {
    'auth/invalid-credential': t('El correo o la contraseña no coinciden. Revísalos o crea una cuenta.', 'That email and password don’t match. Check them or create an account.'),
    'auth/email-already-in-use': t('Ya hay una cuenta con ese correo. Entra con ella.', 'There is already an account with that email. Sign in with it.'),
    'auth/invalid-email': t('Revisa el correo: le falta algo.', 'Check the email address: something is missing.'),
    'auth/weak-password': t('Elige una contraseña más larga.', 'Choose a longer password.'),
    'auth/too-many-requests': t('Demasiados intentos. Espera unos minutos y vuelve a probar.', 'Too many attempts. Wait a few minutes and try again.'),
    'auth/popup-blocked': t('El navegador ha bloqueado la ventana de Google. Permite las ventanas emergentes y vuelve a probar.', 'Your browser blocked the Google window. Allow pop-ups and try again.'),
    'auth/user-mismatch': t('Elige la misma cuenta de Google con la que has entrado.', 'Choose the same Google account you signed in with.'),
    'auth/network-request-failed': t('No hay conexión. Revisa tu internet y vuelve a probar.', 'No connection. Check your internet and try again.'),
  };
  m['auth/wrong-password'] = m['auth/user-not-found'] = m['auth/invalid-credential'];
  if (!m[e.code]) console.error(e);
  return m[e.code] || t('No se ha podido completar. Recarga la página y vuelve a probar.', 'That didn’t go through. Reload the page and try again.');
}
const field = (label, props, hint) => h('label.f', label, hint && h('small', hint), h('input', props));
const select = (label, name, options, value) => h('label.f', label, h('select', { name }, options.map(([v, text]) => h('option', { value: v, selected: v === value }, text))));
// A form whose button is locked while it works, and whose errors appear above that button.
function form(kids, button, submit) {
  const msg = h('p.msg', { role: 'alert' }), btn = h('button.btn', { type: 'submit' }, button);
  return h('form', { onsubmit: async (e) => {
    e.preventDefault(); if (btn.disabled) return; btn.disabled = true; msg.textContent = '';
    try { await submit(Object.fromEntries(new FormData(e.target)), msg); } catch (x) { msg.classList.remove('ok'); msg.textContent = explain(x); }
    btn.disabled = false;
  } }, kids, msg, h('div', btn));
}
// Destructive or final actions ask once, in place.
function ask(label, question, yes, action) {
  const box = h('span.acts.tight');
  const reset = () => box.replaceChildren(h('button.link', { type: 'button', onclick: () => {
    const go = h('button.btn.small', { type: 'button', onclick: async () => { go.disabled = true; try { await action(); } catch (x) { box.replaceChildren(h('span.msg', explain(x))); } } }, yes);
    box.replaceChildren(h('span', question), go, h('button.link', { type: 'button', onclick: reset }, t('No', 'No'))); go.focus();
  } }, label));
  reset(); return box;
}
const trialBar = () => db.isTrial() && h('div.trial', { role: 'note' }, h('p', t('Versión de prueba: los pacientes son inventados y todo se guarda solo en este navegador.', 'Trial version: the patients are invented and everything is saved only in this browser.')));

function gate(...kids) {
  const canvas = h('canvas', { 'aria-hidden': 'true' }), pic = h('div.gate-pic', canvas), mine = run;
  root.replaceChildren(trialBar() || '', h('div.gate', h('div.gate-form', kids), pic));
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const paint = (ms) => {
    if (mine !== run) return;
    const v = still ? 0.6 : wave(ms / 1000, 4, 0, 6), g = mix(OUT, IN, v);
    if (pic.offsetWidth) { pic.style.backgroundColor = g; drawRibs(canvas, v, { yaw: 0.3, ground: g }); }
    if (!still) requestAnimationFrame(paint);
  };
  requestAnimationFrame(paint);
}

// Not shown in the trial, where there are no real accounts.
function googleButton() {
  if (db.isTrial()) return null;
  const msg = h('p.msg', { role: 'alert' });
  const btn = h('button.btn.line.wide-btn', { type: 'button', onclick: async () => {
    btn.disabled = true; msg.textContent = '';
    try { await db.google(); go('mi-espacio'); }
    catch (x) { if (!/popup-closed-by-user|cancelled-popup-request/.test(x.code)) msg.textContent = explain(x); }
    btn.disabled = false;
  } }, t('Continuar con Google', 'Continue with Google'));
  return h('div.google', btn, msg, h('p.or', t('o con tu correo', 'or with your email')));
}
const consent = () => h('label.check', h('input', { type: 'checkbox', required: true, id: 'upOk' }), h('span', t('He leído y acepto la ', 'I have read and accept the '), h('a', { href: '#privacidad' }, t('información de privacidad', 'privacy information')), '.'));

// First visit with Google, or a registration that was cut short
function finishView() {
  const u = db.user();
  gate(h('h1', t('Un último paso', 'One last step')), h('p', { style: 'margin-top:1em' }, t(`Vas a crear tu cuenta con ${u.email}.`, `You are creating your account with ${u.email}.`)),
    form([
      field(t('Nombre y apellidos', 'Full name'), { name: 'name', required: true, maxLength: 120, autocomplete: 'name', id: 'upName', value: u.name }),
      field(t('Teléfono', 'Phone'), { name: 'phone', type: 'tel', maxLength: 40, autocomplete: 'tel', id: 'upPhone' }, t('Opcional, por si hay que mover una cita.', 'Optional, in case an appointment has to move.')),
      consent(),
    ], t('Crear cuenta', 'Create account'), async (v) => { await db.finish(v); go('mi-espacio'); }));
}

function loginView() {
  const trial = db.isTrial();
  const f = form([
    field(t('Correo', 'Email'), { name: 'email', type: 'email', required: true, autocomplete: 'email', id: 'inEmail' }),
    field(t('Contraseña', 'Password'), { name: 'password', type: 'password', required: !trial, autocomplete: trial ? 'off' : 'current-password', id: 'inPass' }, trial && t('En la prueba no hace falta. No escribas una real.', 'Not needed in the trial. Don’t type a real one.')),
  ], t('Entrar', 'Sign in'), async (v) => { await db.login(v.email, v.password); go('mi-espacio'); });
  const msg = f.querySelector('.msg');
  gate(h('h1', t('Entra en tu cuenta', 'Sign in to your account')), googleButton(), f,
    !trial && h('button.link', { type: 'button', onclick: async () => {
      const email = f.elements.email.value;
      if (!email) { msg.classList.remove('ok'); msg.textContent = t('Escribe tu correo arriba y vuelve a pulsar.', 'Type your email above and press again.'); return; }
      try { await db.reset(email); } catch (x) { if (x.code !== 'auth/user-not-found') { msg.textContent = explain(x); return; } }
      msg.classList.add('ok'); msg.textContent = t('Si hay una cuenta con ese correo, acabas de recibir un enlace para cambiar la contraseña.', 'If there is an account with that email, a link to change the password is on its way.');
    } }, t('He olvidado la contraseña', 'I forgot my password')),
    trial && h('div.trybox', h('p', t('Para probar la web sin crear nada:', 'To try the site without creating anything:')), h('div.acts',
      h('button.btn.small.line', { type: 'button', onclick: async () => { await db.trialAs('clinic'); go('mi-espacio'); } }, t('Entrar como Daniela', 'Sign in as Daniela')),
      h('button.btn.small.line', { type: 'button', onclick: async () => { await db.trialAs('patient'); go('mi-espacio'); } }, t('Entrar como paciente', 'Sign in as a patient')))),
    h('p.alt', t('¿Es tu primera vez? ', 'First time here? '), h('a', { href: '#registro' }, t('Crea tu cuenta', 'Create your account'))));
}

function registerView() {
  const trial = db.isTrial();
  gate(h('h1', t('Crea tu cuenta', 'Create your account')), googleButton(),
    form([
      field(t('Nombre y apellidos', 'Full name'), { name: 'name', required: true, maxLength: 120, autocomplete: 'name', id: 'upName' }),
      field(t('Correo', 'Email'), { name: 'email', type: 'email', required: true, autocomplete: 'email', id: 'upEmail' }),
      field(t('Teléfono', 'Phone'), { name: 'phone', type: 'tel', maxLength: 40, autocomplete: 'tel', id: 'upPhone' }, t('Opcional, por si hay que mover una cita.', 'Optional, in case an appointment has to move.')),
      field(t('Contraseña', 'Password'), { name: 'password', type: 'password', required: !trial, minLength: 8, autocomplete: trial ? 'off' : 'new-password', id: 'upPass' }, trial ? t('En la prueba no hace falta. No escribas una real.', 'Not needed in the trial. Don’t type a real one.') : t('Al menos 8 caracteres.', 'At least 8 characters.')),
      consent(),
    ], t('Crear cuenta', 'Create account'), async (v) => { await db.register(v); go('mi-espacio'); }),
    h('p.alt', t('¿Ya tienes cuenta? ', 'Already have an account? '), h('a', { href: '#entrar' }, t('Entra', 'Sign in'))));
}

function verifyView() {
  gate(h('h1', t('Confirma tu correo', 'Confirm your email')),
    h('p', { style: 'margin-top:1em' }, t(`Hemos enviado un enlace a ${db.user().email}. Ábrelo y vuelve aquí. Si no lo ves, mira en el correo no deseado.`, `We sent a link to ${db.user().email}. Open it, then come back here. If you can’t find it, check your spam folder.`)),
    form([], t('Ya lo he confirmado', 'I have confirmed it'), async (_, msg) => { if (await db.recheck()) go('mi-espacio'); else msg.textContent = t('Todavía no consta como confirmado. Abre el enlace del correo y vuelve a pulsar.', 'It isn’t confirmed yet. Open the link in the email and press again.'); }),
    h('button.link', { type: 'button', onclick: async (e) => { const b = e.target; try { await db.resend(); b.textContent = t('Enlace enviado otra vez', 'Link sent again'); } catch (x) { b.textContent = explain(x); } } }, t('Enviar el enlace otra vez', 'Send the link again')));
}

// ---- Patient
const upcoming = (list) => list.filter(a => a.status === 'confirmed' && a.at.slice(0, 10) >= dayStr()).sort((a, b) => a.at.localeCompare(b.at));
async function patientView() {
  const mine = run, uid = db.user().uid;
  const [p, apps, exs] = await Promise.all([db.patient(uid), db.appointments(uid), db.exercises(uid)]);
  if (mine !== run) return;
  if (!p) return finishView();
  const again = () => show('mi-espacio');
  const next = upcoming(apps), waiting = apps.filter(a => a.status === 'requested'), hadVisit = apps.some(a => a.status === 'confirmed' && a.at.slice(0, 10) < dayStr());
  const cancel = (a, label) => ask(label, t('¿Seguro?', 'Are you sure?'), t('Sí, cancelar', 'Yes, cancel'), async () => { await db.cancelAppointment(a.id); again(); });
  const visits = [
    ...next.map(a => h('div.next', h('p.when', fmtDay(a.at)), h('p', t(`A las ${fmtTime(a.at)}. ${TYPE[a.type]()}.`, `At ${fmtTime(a.at)}. ${TYPE[a.type]()}.`)), cancel(a, t('Cancelar cita', 'Cancel appointment')))),
    ...waiting.map(a => h('div.next.wait', h('p', h('b', t('Solicitud enviada', 'Request sent'))), h('p', t(`Has pedido el ${fmtDay(a.prefDate)}, ${PART[a.prefPart]()}. Aquí verás la hora cuando Daniela la confirme.`, `You asked for ${fmtDay(a.prefDate)}, ${PART[a.prefPart]()}. The time will show here once Daniela confirms it.`)), cancel(a, t('Cancelar solicitud', 'Cancel request')))),
  ];
  const request = form([
    select(t('Tipo de visita', 'Kind of visit'), 'type', [['first', TYPE.first()], ['follow', TYPE.follow()]], hadVisit ? 'follow' : 'first'),
    h('div.pair', field(t('Día que prefieres', 'Preferred day'), { name: 'prefDate', type: 'date', required: true, min: dayStr(1), value: dayStr(7), id: 'reqDay' }),
      select(t('Momento', 'Time of day'), 'prefPart', [['morning', t('Mañana', 'Morning')], ['afternoon', t('Tarde', 'Afternoon')], ['any', t('Me da igual', 'Either')]], 'morning')),
  ], t('Pedir cita', 'Request appointment'), async (v) => { await db.requestAppointment(p, v); again(); });

  root.replaceChildren(trialBar() || '', h('div.wrap',
    h('div.head', h('h1', t(`Hola, ${p.name.split(' ')[0]}`, `Hello, ${p.name.split(' ')[0]}`))),
    h('div.cols',
      h('div',
        h('section.sec', h('h2', t('Tus ejercicios', 'Your exercises')),
          exs.length ? h('ul.rows', exs.map(e => h('li', h('div', h('b', e.name), h('p.sub.cap', pattern(e)), e.note && h('p', e.note)),
            h('button.btn', { type: 'button', onclick: () => pacer(e) }, t('Empezar', 'Start')))))
            : h('p.empty', t('Aquí aparecerán los ejercicios que Daniela te ponga después de tu visita.', 'The exercises Daniela gives you after your visit will appear here.')))),
      h('div',
        h('section.sec', h('h2', t('Tus citas', 'Your appointments')), visits.length ? visits : h('p.empty', t('No tienes ninguna cita. Pide una aquí abajo.', 'You have no appointments. Request one below.'))),
        h('section.sec', h('h2', t('Pedir una cita', 'Request an appointment')), request),
        h('section.sec', h('h2', t('Tus datos', 'Your details')),
          form([h('div.pair', field(t('Nombre y apellidos', 'Full name'), { name: 'name', required: true, maxLength: 120, value: p.name, id: 'meName' }), field(t('Teléfono', 'Phone'), { name: 'phone', type: 'tel', maxLength: 40, value: p.phone || '', id: 'mePhone' })), h('p.hint', p.email)],
            t('Guardar cambios', 'Save changes'), async (v, msg) => { await db.updatePatient(uid, { name: v.name.trim(), phone: v.phone.trim() }); msg.classList.add('ok'); msg.textContent = t('Cambios guardados.', 'Changes saved.'); }),
          h('details', { style: 'margin-top:28px' }, h('summary', t('Eliminar mi cuenta', 'Delete my account')),
            h('p', t('Se borran tus datos, tus citas y tus ejercicios de esta web. No se puede deshacer.', 'Your details, appointments and exercises are erased from this site. This can’t be undone.')),
            form([!db.isTrial() && !db.user().google && field(t('Tu contraseña', 'Your password'), { name: 'password', type: 'password', required: true, autocomplete: 'current-password', id: 'delPass' })],
              t('Eliminar mi cuenta', 'Delete my account'), async (v) => { await db.removeAccount(v.password); go('inicio'); })))))));
}

// Full-screen guide: the ribcage sets the pace.
function pacer(e) {
  const back = document.activeElement, canvas = h('canvas', { 'aria-hidden': 'true' }), cue = h('p.cue', { 'aria-live': 'off' }), left = h('p.left');
  const stop = h('button.btn.small.line', { type: 'button', onclick: () => end() }, t('Terminar', 'Finish'));
  const views = [['front', t('De frente', 'Front')], ['side', t('De lado', 'Side')], ['back', t('De espaldas', 'Back')]].map(([v, text]) => h('button', { type: 'button', 'data-view': v, 'aria-pressed': String(v === 'front') }, text));
  const box = h('div.pacer', { role: 'dialog', 'aria-modal': 'true', 'aria-label': e.name }, h('div.bar', h('span', e.name), h('div.views', { role: 'group', 'aria-label': t('Vista', 'View') }, views), stop), canvas, cue, left);
  const total = e.minutes * 60, T = e.inhale + e.hold + e.exhale, cycles = Math.max(1, Math.round(total / T)), length = cycles * T;
  const turn = orbit(canvas, { buttons: views }); let was = 0;
  let open = true, t0 = null;
  const end = () => { open = false; box.remove(); document.body.style.overflow = ''; removeEventListener('keydown', key); removeEventListener('hashchange', end); back?.focus(); };
  const key = (ev) => { if (ev.key === 'Escape') end(); if (ev.key === 'Tab') { ev.preventDefault(); const all = [...views, stop], i = all.indexOf(document.activeElement); all[(i + (ev.shiftKey ? all.length - 1 : 1)) % all.length].focus(); } };
  addEventListener('keydown', key); addEventListener('hashchange', end);
  document.body.append(box); document.body.style.overflow = 'hidden'; stop.focus();
  const LEAD = 3;
  const paint = (ms) => {
    if (!open) return;
    t0 ??= ms; const s = (ms - t0) / 1000 - LEAD, over = s >= length, v = s < 0 || over ? 0 : wave(s, e.inhale, e.hold, e.exhale), g = mix(OUT, IN, v);
    box.style.backgroundColor = g; turn.step(Math.min(0.05, (ms - was) / 1000)); was = ms; drawRibs(canvas, v, { yaw: turn.yaw, pitch: turn.pitch, ground: g, trail: true });
    cue.style.fontStretch = `${Math.round(82 + 43 * v)}%`;
    const c = s % T, m = Math.max(0, Math.ceil(length - s));
    cue.textContent = over ? t('Hecho', 'Done') : s < 0 ? t('Suelta el aire', 'Let your air out') : c < e.inhale ? t('Inhala', 'Breathe in') : c < e.inhale + e.hold ? t('Pausa', 'Hold') : t('Exhala', 'Breathe out');
    left.textContent = over ? t('Quédate un momento respirando a tu aire.', 'Stay a moment and breathe as you like.') : s < 0 ? t('Empezamos enseguida', 'Starting in a moment') : t(`Quedan ${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`, `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')} left`);
    requestAnimationFrame(paint);
  };
  requestAnimationFrame(paint);
}

// ---- Daniela
const clinicTop = (title, tab) => [h('div.head', h('h1', title)), h('nav.tabs', { 'aria-label': t('Secciones', 'Sections') },
  h('a', { href: '#mi-espacio', 'aria-current': tab === 'day' && 'page' }, t('Citas', 'Appointments')), h('a', { href: '#pacientes', 'aria-current': tab === 'people' && 'page' }, t('Pacientes', 'Patients')))];
const whenFields = (day, time) => [field(t('Día', 'Day'), { name: 'day', type: 'date', required: true, value: day }), field(t('Hora', 'Time'), { name: 'time', type: 'time', required: true, value: time, step: 300 })];
const person = (a) => h('a.person', { href: '#paciente-' + a.uid }, h('b', a.name));

async function clinicView() {
  const mine = run, apps = await db.appointments();
  if (mine !== run) return;
  const again = () => show('mi-espacio');
  const asks = apps.filter(a => a.status === 'requested').sort((a, b) => a.prefDate.localeCompare(b.prefDate)), next = upcoming(apps);
  const days = [...new Set(next.map(a => a.at.slice(0, 10)))];
  root.replaceChildren(trialBar() || '', h('div.wrap', clinicTop(t('Hola, Daniela', 'Hello, Daniela'), 'day'),
    h('div.cols',
      h('section.sec', h('h2', t('Agenda', 'Schedule')),
        days.length ? days.map(d => h('div', { style: 'margin-top:26px' }, h('h3.cap', d === dayStr() ? t('Hoy', 'Today') : d === dayStr(1) ? t('Mañana', 'Tomorrow') : fmtDay(d)),
          h('ul.rows', next.filter(a => a.at.startsWith(d)).map(a => h('li', h('div', person(a), h('p.sub', `${fmtTime(a.at)}, ${TYPE[a.type]().toLowerCase()}`)),
            ask(t('Cancelar', 'Cancel'), t('¿Cancelar?', 'Cancel it?'), t('Sí', 'Yes'), async () => { await db.cancelAppointment(a.id); again(); }))))))
          : h('p.empty', t('No hay citas confirmadas. Cuando confirmes una solicitud, aparecerá aquí.', 'No confirmed appointments. When you confirm a request, it will appear here.'))),
      h('section.sec', h('h2', t('Por confirmar', 'To confirm')),
        asks.length ? h('ul.rows', asks.map(a => h('li', h('div.full', person(a), h('p.sub', t(`${TYPE[a.type]()}. Prefiere el ${fmtDay(a.prefDate)}, ${PART[a.prefPart]()}.`, `${TYPE[a.type]()}. Prefers ${fmtDay(a.prefDate)}, ${PART[a.prefPart]()}.`))),
          h('div.full', form(whenFields(a.prefDate, a.prefPart === 'afternoon' ? '16:00' : '10:00'), t('Confirmar', 'Confirm'), async (v) => { await db.confirmAppointment(a.id, `${v.day}T${v.time}`); again(); }),
            ask(t('No puedo atenderla', 'I can’t take it'), t('¿Rechazar la solicitud?', 'Decline the request?'), t('Sí', 'Yes'), async () => { await db.cancelAppointment(a.id); again(); })))))
          : h('p.empty', t('Todo confirmado. Las nuevas solicitudes llegan aquí.', 'All confirmed. New requests arrive here.'))))));
}

async function peopleView() {
  const mine = run, [people, apps] = await Promise.all([db.patients(), db.appointments()]);
  if (mine !== run) return;
  people.sort((a, b) => a.name.localeCompare(b.name));
  const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), listEl = h('ul.rows');
  const fill = (q = '') => { const hit = people.filter(p => plain(`${p.name} ${p.email} ${p.phone}`).includes(plain(q)));
    listEl.replaceChildren(...(hit.length ? hit.map(p => { const n = upcoming(apps.filter(a => a.uid === p.uid))[0]; return h('li', h('div', person(p), h('p.sub', [p.email, p.phone].filter(Boolean).join(', '))), h('p.sub', n ? t(`Próxima: ${fmtDay(n.at)}`, `Next: ${fmtDay(n.at)}`) : t('Sin cita', 'No appointment'))); }) : [h('li', t('Nadie coincide con esa búsqueda.', 'Nobody matches that search.'))])); };
  fill();
  root.replaceChildren(trialBar() || '', h('div.wrap', clinicTop(t('Pacientes', 'Patients'), 'people'), h('section.sec', { style: 'max-width:900px;padding-bottom:88px' },
    people.length ? [h('label.f', { style: 'max-width:420px' }, t('Buscar', 'Search'), h('input', { type: 'search', id: 'find', placeholder: t('Nombre, correo o teléfono', 'Name, email or phone'), oninput: (e) => fill(e.target.value) })), listEl]
      : h('p.empty', t('Cuando alguien se registre en la web, aparecerá aquí.', 'When someone registers on the site, they will appear here.')))));
}

async function personView(uid) {
  const mine = run, [p, apps, exs] = await Promise.all([db.patient(uid), db.appointments(uid), db.exercises(uid)]);
  if (mine !== run) return;
  if (!p) return go('pacientes');
  const again = () => show('paciente-' + uid), num = (label, name, value, min, max) => field(label, { name, type: 'number', required: true, min: String(min), max: String(max), value: String(value), inputmode: 'numeric' });
  const next = upcoming(apps);
  root.replaceChildren(trialBar() || '', h('div.wrap', clinicTop(p.name, 'people'),
    h('p', { style: 'margin-top:18px' }, h('a', { href: 'mailto:' + p.email }, p.email), p.phone && [', ', h('a', { href: 'tel:' + p.phone.replace(/[^\d+]/g, '') }, p.phone)]),
    h('div.cols',
      h('section.sec', h('h2', t('Ejercicios', 'Exercises')),
        exs.length ? h('ul.rows', exs.map(e => h('li', h('div', h('b', e.name), h('p.sub.cap', pattern(e)), e.note && h('p', e.note)),
          h('div.acts.tight', h('button.link', { type: 'button', onclick: () => pacer(e) }, t('Ver', 'Preview')), ask(t('Quitar', 'Remove'), t('¿Quitarlo?', 'Remove it?'), t('Sí', 'Yes'), async () => { await db.removeExercise(e.id); again(); })))))
          : h('p.empty', t('Todavía no tiene ejercicios. Pon el primero aquí abajo.', 'No exercises yet. Give the first one below.')),
        h('h3', { style: 'margin-top:40px' }, t('Poner un ejercicio', 'Give an exercise')),
        form([field(t('Nombre', 'Name'), { name: 'name', required: true, maxLength: 80, value: t('Baja y lenta', 'Low and slow'), id: 'exName' }),
          h('div.three', num(t('Inhala (s)', 'In (s)'), 'inhale', 4, 1, 20), num(t('Pausa (s)', 'Hold (s)'), 'hold', 0, 0, 20), num(t('Exhala (s)', 'Out (s)'), 'exhale', 6, 1, 30), num(t('Minutos', 'Minutes'), 'minutes', 5, 1, 30)),
          field(t('Indicación', 'Instruction'), { name: 'note', maxLength: 240, id: 'exNote' }, t('Postura o en qué fijarse. Opcional.', 'Position or what to notice. Optional.'))],
        t('Poner ejercicio', 'Give exercise'), async (v) => { await db.addExercise(uid, { name: v.name.trim(), inhale: +v.inhale, hold: +v.hold, exhale: +v.exhale, minutes: +v.minutes, note: v.note.trim() }); again(); })),
      h('section.sec', h('h2', t('Citas', 'Appointments')),
        next.length ? h('ul.rows', next.map(a => h('li', h('div', h('b.cap', { style: 'display:block' }, fmtDay(a.at)), h('p.sub', `${fmtTime(a.at)}, ${TYPE[a.type]().toLowerCase()}`)), ask(t('Cancelar', 'Cancel'), t('¿Cancelar?', 'Cancel it?'), t('Sí', 'Yes'), async () => { await db.cancelAppointment(a.id); again(); }))))
          : h('p.empty', t('Sin citas próximas.', 'No upcoming appointments.')),
        h('h3', { style: 'margin-top:40px' }, t('Dar una cita', 'Book an appointment')),
        form([h('div.pair', whenFields(dayStr(7), '10:00')), select(t('Tipo de visita', 'Kind of visit'), 'type', [['follow', TYPE.follow()], ['first', TYPE.first()]], apps.some(a => a.status === 'confirmed' && a.at.slice(0, 10) < dayStr()) ? 'follow' : 'first')],
          t('Dar cita', 'Book appointment'), async (v) => { await db.giveAppointment(p, `${v.day}T${v.time}`, v.type); again(); })))));
}

// ---- Which view
export const isArea = (hash) => /^(entrar|registro|mi-espacio|pacientes|paciente-.+)$/.test(hash);
export async function show(hash) {
  const mine = ++run;
  try {
    await db.init();
    if (mine !== run) return;
    const u = db.user();
    if (!u) return hash === 'registro' ? registerView() : loginView();
    if (!u.verified) return verifyView();
    if (u.clinic) return hash === 'pacientes' ? await peopleView() : hash.startsWith('paciente-') ? await personView(hash.slice(9)) : await clinicView();
    return await patientView();
  } catch (e) {
    if (mine !== run) return;
    root.replaceChildren(h('div.wrap.text', h('h1', t('No se ha podido cargar', 'This couldn’t load')), h('p.msg', { style: 'margin-block:1em' }, explain(e)), h('button.btn', { type: 'button', onclick: () => location.reload() }, t('Recargar', 'Reload'))));
  }
}
export const leave = () => { run++; root.replaceChildren(); };
export const signedIn = () => !!db.user();
export async function signOut() { await db.logout(); go('inicio'); }
