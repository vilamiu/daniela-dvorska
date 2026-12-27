// Sign-in, the patient's space and Daniela's space.
import { h, t, lang, fmtDay, fmtTime, dayStr, when } from './dom.js';
import { explain, field, select, form, ask } from './ui.js';
import { TYPE, PLACE, active, picker, scheduleView, money, early } from './agenda.js';
import * as db from './backend.js';
import { player, readLinks } from './video.js';
import { drawRibs, wave, mix, OUT, IN } from './ribs.js';
import { orbit } from './orbit.js';

const root = document.getElementById('area');
const go = (hash) => { if (location.hash === '#' + hash) show(hash); else location.hash = hash; };
let flash = '';        // said once, after a booking goes through
let run = 0;            // stops an old view's animation or late data once another view is shown

const PART = { morning: () => t('por la mañana', 'in the morning'), afternoon: () => t('por la tarde', 'in the afternoon'), any: () => t('a cualquier hora', 'any time') };
const pattern = (e) => [t(`inhala ${e.inhale} s`, `in ${e.inhale} s`, `nádych ${e.inhale} s`), e.hold ? t(`pausa ${e.hold} s`, `hold ${e.hold} s`, `pauza ${e.hold} s`) : null, t(`exhala ${e.exhale} s`, `out ${e.exhale} s`, `výdych ${e.exhale} s`)].filter(Boolean).join(', ') + t(`, durante ${e.minutes} min`, `, for ${e.minutes} min`, `, ${e.minutes} min`);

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
  gate(h('h1', t('Un último paso', 'One last step')), h('p', { style: 'margin-top:1em' }, t(`Vas a crear tu cuenta con ${u.email}.`, `You are creating your account with ${u.email}.`, `Vytvárate si účet s adresou ${u.email}.`)),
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
    h('p', { style: 'margin-top:1em' }, t(`Hemos enviado un enlace a ${db.user().email}. Ábrelo y vuelve aquí. Si no lo ves, mira en el correo no deseado.`, `We sent a link to ${db.user().email}. Open it, then come back here. If you can’t find it, check your spam folder.`, `Poslali sme odkaz na ${db.user().email}. Otvorte ho a vráťte sa sem. Ak ho nevidíte, pozrite sa do spamu.`)),
    form([], t('Ya lo he confirmado', 'I have confirmed it'), async (_, msg) => { if (await db.recheck()) go('mi-espacio'); else msg.textContent = t('Todavía no consta como confirmado. Abre el enlace del correo y vuelve a pulsar.', 'It isn’t confirmed yet. Open the link in the email and press again.'); }),
    h('button.link', { type: 'button', onclick: async (e) => { const b = e.target; try { await db.resend(); b.textContent = t('Enlace enviado otra vez', 'Link sent again'); } catch (x) { b.textContent = explain(x); } } }, t('Enviar el enlace otra vez', 'Send the link again')));
}

// ---- Patient
const upcoming = (list) => list.filter(a => a.status === 'confirmed' && (a.end ? a.end > Date.now() : a.at.slice(0, 10) >= dayStr())).sort((a, b) => a.at.localeCompare(b.at));
// Stripe sends people back with ?pago= (paid) or ?sinpagar= (left without paying) in the address.
async function backFromPaying(mine) {
  const q = new URLSearchParams(location.search), id = q.get('pago') || q.get('sinpagar'); if (!id) return;
  history.replaceState(null, '', location.pathname + location.hash);
  root.replaceChildren(h('div.wrap.text', h('p', { role: 'status', style: 'margin-block:3em' }, q.has('pago') ? t('Comprobando el pago…', 'Checking the payment…') : t('Un momento…', 'One moment…'))));
  try {
    if (!q.has('pago')) { await db.callAgenda('release', { id }); flash = t('No se ha cobrado nada y la hora vuelve a estar libre.', 'Nothing was charged, and the time is free again.'); return; }
    for (let i = 0; i < 5 && mine === run; i++) {
      const { status } = await db.callAgenda('paid', { id });
      if (status === 'confirmed') { flash = t(`Pago recibido y cita reservada. Te llega la invitación a ${db.user().email}.`, `Payment received and appointment booked. The invitation is on its way to ${db.user().email}.`, `Platba prijatá a termín rezervovaný. Pozvánka príde na ${db.user().email}.`); return; }
      if (status !== 'pay') { flash = t('Ese pago no se completó y no hay ninguna cita reservada.', 'That payment wasn’t completed and nothing is booked.'); return; }
      await new Promise(r => setTimeout(r, 2500));
    }
    flash = t('El pago se está procesando. En cuanto se confirme, la cita aparecerá aquí y te llegará la invitación.', 'The payment is being processed. Once it is confirmed, the appointment will show here and you will get the invitation.');
  } catch (x) { flash = explain(x); }
}
// The question before cancelling says what happens to the money.
const sure = (a, s) => !a.paid ? t('¿Seguro?', 'Are you sure?') : early(a, s) ? t(`¿Seguro? Te devolvemos ${money(a.paid)}.`, `Are you sure? You get ${money(a.paid)} back.`, `Naozaj? Vrátime vám ${money(a.paid)}.`)
  : t(`¿Seguro? Ya no hay devolución de los ${money(a.paid)}, porque falta muy poco para la cita.`, `Are you sure? The ${money(a.paid)} can’t be refunded this close to the appointment.`, `Naozaj? Tak krátko pred termínom už ${money(a.paid)} nevraciame.`);
async function patientView() {
  const mine = run, uid = db.user().uid;
  await backFromPaying(mine);
  if (mine !== run) return;
  const [p, apps, exs, s] = await Promise.all([db.patient(uid), db.appointments(uid), db.exercises(uid), db.agenda()]);
  if (mine !== run) return;
  if (!p) return finishView();
  const live = active(s), said = flash; flash = '';
  const again = () => show('mi-espacio');
  const next = upcoming(apps), waiting = apps.filter(a => a.status === 'requested'), hadVisit = apps.some(a => a.status === 'confirmed' && a.at.slice(0, 10) < dayStr());
  const cancel = (a, label) => ask(label, sure(a, s), t('Sí, cancelar', 'Yes, cancel'), async () => {
    const r = await db.cancelAppointment(a.id);
    if (r?.refunded) flash = t(`Cita cancelada. Te devolvemos ${money(r.refunded)}; puede tardar unos días en verse en tu cuenta.`, `Appointment cancelled. We are refunding ${money(r.refunded)}; it can take a few days to show in your account.`, `Termín je zrušený. Vraciame vám ${money(r.refunded)}, na účte to môže byť o pár dní.`);
    again();
  });
  const visits = [
    ...apps.filter(a => a.status === 'pay').map(a => { const w = when(a); return h('div.next.wait', h('p', h('b', t('Falta el pago', 'Payment pending'))), h('p', h('span.cap', w.day), ', ', w.time, w.note, '. ', t('Te guardamos la hora media hora.', 'We hold the time for half an hour.')),
      h('div.acts.tight', a.url && h('a.btn.small', { href: a.url }, t('Pagar', 'Pay')), ask(t('Dejarlo', 'Leave it'), t('¿Soltar la hora?', 'Let the time go?'), t('Sí', 'Yes'), async () => { await db.callAgenda('release', { id: a.id }); again(); }))); }),
    ...next.map(a => { const w = when(a); return h('div.next', h('p.when', w.day), h('p', t(`A las ${w.time}`, `At ${w.time}`, `O ${w.time}`), w.note, '. ', TYPE[a.type](), a.place && [', ', PLACE[a.place]().toLowerCase()], '.'), a.address && h('p', a.address), a.paid && h('p', t(`Pagado: ${money(a.paid)}`, `Paid: ${money(a.paid)}`, `Zaplatené: ${money(a.paid)}`)),
      a.place === 'online' && (a.meet ? h('p', h('a.btn', { href: a.meet, target: '_blank', rel: 'noopener' }, t('Entrar en la videollamada', 'Join the video call'))) : h('p', t('El enlace de la videollamada aparecerá aquí en breve.', 'The video call link will appear here shortly.'))),
      h('div.acts.tight', live && a.start && (!a.paid || early(a, s)) && h('button.link', { type: 'button', onclick: () => { slot.replaceChildren(book(a)); slot.scrollIntoView({ block: 'start' }); } }, t('Cambiar la hora', 'Change the time')), cancel(a, t('Cancelar cita', 'Cancel appointment')))); }),
    ...waiting.map(a => h('div.next.wait', h('p', h('b', t('Solicitud enviada', 'Request sent'))), h('p', t(`Has pedido el ${fmtDay(a.prefDate)}, ${PART[a.prefPart]()}. Aquí verás la hora cuando Daniela la confirme.`, `You asked for ${fmtDay(a.prefDate)}, ${PART[a.prefPart]()}. The time will show here once Daniela confirms it.`, `Požiadali ste o ${fmtDay(a.prefDate)}, ${PART[a.prefPart]()}. Čas sa tu ukáže, keď ho Daniela potvrdí.`)), cancel(a, t('Cancelar solicitud', 'Cancel request')))),
  ];
  const done = (msg) => { flash = msg; again(); scrollTo({ top: 0, behavior: 'instant' }); };
  const book = (moving) => h('div', h('h2', moving ? t('Cambiar la hora', 'Change the time') : t('Reservar una cita', 'Book an appointment')),
    picker({ s, moving, first: !hadVisit, email: p.email, done, back: () => slot.replaceChildren(book()) }));
  const request = () => form([
    select(t('Tipo de visita', 'Kind of visit'), 'type', [['first', TYPE.first()], ['follow', TYPE.follow()]], hadVisit ? 'follow' : 'first'),
    h('div.pair', field(t('Día que prefieres', 'Preferred day'), { name: 'prefDate', type: 'date', required: true, min: dayStr(1), value: dayStr(7), id: 'reqDay' }),
      select(t('Momento', 'Time of day'), 'prefPart', [['morning', t('Mañana', 'Morning')], ['afternoon', t('Tarde', 'Afternoon')], ['any', t('Me da igual', 'Either')]], 'morning')),
  ], t('Pedir cita', 'Request appointment'), async (v) => { await db.requestAppointment(p, v); again(); });

  const mineEx = h('div',
        h('section.sec', h('h2', t('Tus ejercicios', 'Your exercises')),
          exs.length ? h('ul.rows', exs.map(e => h('li', h(e.inhale ? 'div' : 'div.full', h('b', e.name), e.inhale && h('p.sub.cap', pattern(e)), e.note && h('p', e.note)),
            e.inhale && h('button.btn', { type: 'button', onclick: () => pacer(e) }, t('Empezar', 'Start')), e.video && h('div.full', player(e)))))
            : h('p.empty', t('Aquí aparecerán los ejercicios que Daniela te ponga después de tu visita.', 'The exercises Daniela gives you after your visit will appear here.'))));      // first once there are any
  const slot = h('section.sec', live ? book() : [h('h2', t('Pedir una cita', 'Request an appointment', 'Požiadajte o termín')), request()]);

  root.replaceChildren(trialBar() || '', h('div.wrap',
    h('div.head', h('h1', t(`Hola, ${p.name.split(' ')[0]}`, `Hello, ${p.name.split(' ')[0]}`, `Dobrý deň, ${p.name.split(' ')[0]}`))),
    h('div.cols',
      exs.length > 0 && mineEx,
      h('div',
        h('section.sec', h('h2', t('Tus citas', 'Your appointments')), said && h('p.said', { role: 'status' }, said), visits.length ? visits : h('p.empty', live ? t('No tienes ninguna cita. Reserva una aquí abajo.', 'You have no appointments. Book one below.') : t('No tienes ninguna cita. Pide una aquí abajo.', 'You have no appointments. Request one below.'))),
        slot,
        h('section.sec', h('h2', t('Tus datos', 'Your details')),
          form([h('div.pair', field(t('Nombre y apellidos', 'Full name'), { name: 'name', required: true, maxLength: 120, value: p.name, id: 'meName' }), field(t('Teléfono', 'Phone'), { name: 'phone', type: 'tel', maxLength: 40, value: p.phone || '', id: 'mePhone' })), h('p.hint', p.email)],
            t('Guardar cambios', 'Save changes'), async (v, msg) => { await db.updatePatient(uid, { name: v.name.trim(), phone: v.phone.trim() }); msg.classList.add('ok'); msg.textContent = t('Cambios guardados.', 'Changes saved.'); }),
          h('details', { style: 'margin-top:28px' }, h('summary', t('Eliminar mi cuenta', 'Delete my account')),
            h('p', t('Se borran tus datos, tus citas y tus ejercicios de esta web. No se puede deshacer.', 'Your details, appointments and exercises are erased from this site. This can’t be undone.')),
            form([!db.isTrial() && !db.user().google && field(t('Tu contraseña', 'Your password'), { name: 'password', type: 'password', required: true, autocomplete: 'current-password', id: 'delPass' })],
              t('Eliminar mi cuenta', 'Delete my account'), async (v) => { await db.removeAccount(v.password); go('inicio'); })))),
      !exs.length && mineEx)));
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
    left.textContent = over ? t('Quédate un momento respirando a tu aire.', 'Stay a moment and breathe as you like.') : s < 0 ? t('Empezamos enseguida', 'Starting in a moment') : t(`Quedan ${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`, `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')} left`, `Zostáva ${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`);
    requestAnimationFrame(paint);
  };
  requestAnimationFrame(paint);
}

// ---- Daniela
const clinicTop = (title, tab) => [h('div.head', h('h1', title)), h('nav.tabs', { 'aria-label': t('Secciones', 'Sections') },
  h('a', { href: '#mi-espacio', 'aria-current': tab === 'day' && 'page' }, t('Citas', 'Appointments')), h('a', { href: '#pacientes', 'aria-current': tab === 'people' && 'page' }, t('Pacientes', 'Patients')),
  h('a', { href: '#videos', 'aria-current': tab === 'videos' && 'page' }, t('Vídeos', 'Videos')),
  !db.isTrial() && h('a', { href: '#horario', 'aria-current': tab === 'hours' && 'page' }, t('Horario', 'Hours')))];
const whenFields = (day, time) => [field(t('Día', 'Day'), { name: 'day', type: 'date', required: true, value: day }), field(t('Hora', 'Time'), { name: 'time', type: 'time', required: true, value: time, step: 300 })];
const whereField = (s) => active(s, true) && select(t('Dónde', 'Where'), 'place', [['online', PLACE.online()], ['clinic', PLACE.clinic()]], s.online ? 'online' : 'clinic');
const mailField = (s) => active(s, true) && select(t('Idioma de sus correos', 'Language of their emails'), 'mail', [['es', 'Español'], ['en', 'English'], ['sk', 'Slovenčina']], lang);
const drop = (a) => a.paid ? t(`¿Cancelar y devolver ${money(a.paid)}?`, `Cancel and refund ${money(a.paid)}?`, `Zrušiť a vrátiť ${money(a.paid)}?`) : t('¿Cancelar?', 'Cancel it?');
const about = (a) => h('p.sub', `${fmtTime(a.at)}, ${TYPE[a.type]().toLowerCase()}${a.place ? ', ' + PLACE[a.place]().toLowerCase() : ''}`, a.meet && [', ', h('a', { href: a.meet, target: '_blank', rel: 'noopener' }, t('entrar', 'join'))], a.paid && t(`, pagada (${money(a.paid)})`, `, paid (${money(a.paid)})`, `, zaplatené (${money(a.paid)})`));
const person = (a) => h('a.person', { href: '#paciente-' + a.uid }, h('b', a.name));

async function clinicView() {
  const mine = run, [apps, s] = await Promise.all([db.appointments(), db.agenda()]);
  if (mine !== run) return;
  const again = () => show('mi-espacio');
  const asks = apps.filter(a => a.status === 'requested').sort((a, b) => a.prefDate.localeCompare(b.prefDate)), next = upcoming(apps);
  const days = [...new Set(next.map(a => a.at.slice(0, 10)))];
  root.replaceChildren(trialBar() || '', h('div.wrap', clinicTop(t('Hola, Daniela', 'Hello, Daniela'), 'day'),
    h('div.cols',
      h('section.sec', h('h2', t('Agenda', 'Schedule')),
        days.length ? days.map(d => h('div', { style: 'margin-top:26px' }, h('h3.cap', d === dayStr() ? t('Hoy', 'Today') : d === dayStr(1) ? t('Mañana', 'Tomorrow') : fmtDay(d)),
          h('ul.rows', next.filter(a => a.at.startsWith(d)).map(a => h('li', h('div', person(a), about(a)),
            ask(t('Cancelar', 'Cancel'), drop(a), t('Sí', 'Yes'), async () => { await db.cancelAppointment(a.id); again(); }))))))
          : h('p.empty', t('No hay citas confirmadas. Cuando confirmes una solicitud, aparecerá aquí.', 'No confirmed appointments. When you confirm a request, it will appear here.'))),
      h('section.sec', h('h2', t('Por confirmar', 'To confirm')),
        asks.length ? h('ul.rows', asks.map(a => h('li', h('div.full', person(a), h('p.sub', t(`${TYPE[a.type]()}. Prefiere el ${fmtDay(a.prefDate)}, ${PART[a.prefPart]()}.`, `${TYPE[a.type]()}. Prefers ${fmtDay(a.prefDate)}, ${PART[a.prefPart]()}.`, `${TYPE[a.type]()}. Uprednostňuje ${fmtDay(a.prefDate)}, ${PART[a.prefPart]()}.`))),
          h('div.full', form([whenFields(a.prefDate, a.prefPart === 'afternoon' ? '16:00' : '10:00'), whereField(s), mailField(s)], t('Confirmar', 'Confirm'), async (v) => { await db.confirmAppointment(a, `${v.day}T${v.time}`, v.place, v.mail); again(); }),
            ask(t('No puedo atenderla', 'I can’t take it'), t('¿Rechazar la solicitud?', 'Decline the request?'), t('Sí', 'Yes'), async () => { await db.cancelAppointment(a.id); again(); })))))
          : h('p.empty', t('Todo confirmado. Las nuevas solicitudes llegan aquí.', 'All confirmed. New requests arrive here.'))))));
}

async function peopleView() {
  const mine = run, [people, apps] = await Promise.all([db.patients(), db.appointments()]);
  if (mine !== run) return;
  people.sort((a, b) => a.name.localeCompare(b.name));
  const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), listEl = h('ul.rows');
  const fill = (q = '') => { const hit = people.filter(p => plain(`${p.name} ${p.email} ${p.phone}`).includes(plain(q)));
    listEl.replaceChildren(...(hit.length ? hit.map(p => { const n = upcoming(apps.filter(a => a.uid === p.uid))[0]; return h('li', h('div', person(p), h('p.sub', [p.email, p.phone].filter(Boolean).join(', '))), h('p.sub', n ? t(`Próxima: ${fmtDay(n.at)}`, `Next: ${fmtDay(n.at)}`, `Najbližšie: ${fmtDay(n.at)}`) : t('Sin cita', 'No appointment'))); }) : [h('li', t('Nadie coincide con esa búsqueda.', 'Nobody matches that search.'))])); };
  fill();
  root.replaceChildren(trialBar() || '', h('div.wrap', clinicTop(t('Pacientes', 'Patients'), 'people'), h('section.sec', { style: 'max-width:900px;padding-bottom:88px' },
    people.length ? [h('label.f', { style: 'max-width:420px' }, t('Buscar', 'Search'), h('input', { type: 'search', id: 'find', placeholder: t('Nombre, correo o teléfono', 'Name, email or phone'), oninput: (e) => fill(e.target.value) })), listEl]
      : h('p.empty', t('Cuando alguien se registre en la web, aparecerá aquí.', 'When someone registers on the site, they will appear here.')))));
}

// A breathing guide, a video, both, or just written instructions.
function exerciseForm(uid, vids, again) {
  const num = (label, name, value, min, max) => field(label, { name, type: 'number', required: true, min: String(min), max: String(max), value: String(value), inputmode: 'numeric' });
  const usual = t('Baja y lenta', 'Low and slow'), name = field(t('Nombre', 'Name'), { name: 'name', required: true, maxLength: 80, value: usual, id: 'exName' }), nameBox = name.querySelector('input');
  const times = h('fieldset.three', num(t('Inhala (s)', 'In (s)'), 'inhale', 4, 1, 20), num(t('Pausa (s)', 'Hold (s)'), 'hold', 0, 0, 20), num(t('Exhala (s)', 'Out (s)'), 'exhale', 6, 1, 30), num(t('Minutos', 'Minutes'), 'minutes', 5, 1, 30));
  const guide = h('input', { type: 'checkbox', checked: true, id: 'exGuide' }), pick = select(t('Vídeo', 'Video'), 'video', [['', t('Sin vídeo', 'No video')], ...vids.map(v => [v.video, v.name])], ''), choice = pick.querySelector('select');
  const note = field(t('Indicación', 'Instruction'), { name: 'note', maxLength: 240, id: 'exNote' }, t('Postura o en qué fijarse. Opcional.', 'Position or what to notice. Optional.'));
  // Switched-off fields are neither checked nor sent. With no guide and no video, the instruction is all there is.
  const sync = () => { times.hidden = times.disabled = !guide.checked; note.querySelector('input').required = !guide.checked && !choice.value; };
  let offered = usual;                                       // the name follows the video until she writes her own
  guide.addEventListener('change', sync);
  choice.addEventListener('change', () => {
    guide.checked = !choice.value; sync();
    if (nameBox.value.trim() === offered) nameBox.value = offered = choice.value ? choice.selectedOptions[0].text : usual;
  });
  return form([vids.length ? pick : h('p.hint', t('Para poner un vídeo, añádelo antes en ', 'To give a video, first add it in '), h('a', { href: '#videos' }, t('Vídeos', 'Videos')), '.'), name,
    h('label.check', guide, h('span', t('Con guía de respiración', 'With the breathing guide'))), times, note],
    t('Poner ejercicio', 'Give exercise'), async (v) => {
      const e = { name: v.name.trim(), note: v.note.trim() };
      if (v.inhale) Object.assign(e, { inhale: +v.inhale, hold: +v.hold, exhale: +v.exhale, minutes: +v.minutes });
      if (v.video) e.video = v.video;
      await db.addExercise(uid, e); again();
    });
}

async function videosView() {
  const mine = run, vids = await db.videos();
  if (mine !== run) return;
  const again = () => show('videos');
  root.replaceChildren(trialBar() || '', h('div.wrap', clinicTop(t('Vídeos', 'Videos'), 'videos'), h('div.cols',
    h('section.sec', h('h2', t('Tus vídeos', 'Your videos')),
      vids.length ? h('ul.rows', vids.map(v => { const spot = h('div.full', { hidden: true }); return h('li', h('b', v.name), h('div.acts.tight',
        h('button.link', { type: 'button', onclick: () => { spot.hidden = !spot.hidden; spot.replaceChildren(...(spot.hidden ? [] : [player(v)])); } }, t('Ver', 'Preview')),
        ask(t('Quitar', 'Remove'), t('¿Quitarlo?', 'Remove it?'), t('Sí', 'Yes'), async () => { await db.removeExercise(v.id); again(); })), spot); }))
        : h('p.empty', t('Todavía no hay ninguno. Añade el primero.', 'There are none yet. Add the first one.'))),
    h('section.sec', h('h2', t('Añadir vídeos', 'Add videos')),
      form([h('label.f', t('Enlaces de YouTube', 'YouTube links'), h('small', t('Uno por línea. Si quieres otro nombre, escríbelo delante del enlace.', 'One per line. To use another name, write it before the link.')), h('textarea', { name: 'links', rows: 6, required: true, id: 'vidLinks', spellcheck: 'false' }))],
        t('Añadir', 'Add'), async (v) => { const have = new Set(vids.map(x => x.video)); for (const x of await readLinks(v.links)) if (!have.has(x.video)) { have.add(x.video); await db.addVideo(x); } again(); }),
      h('p.hint', { style: 'margin-top:20px' }, t('Esta lista solo la ves tú. Cada paciente ve únicamente los vídeos que le pones en sus ejercicios. En YouTube tienen que estar como «Oculto», no como «Privado».', 'Only you see this list. Each patient sees only the videos you give them with their exercises. On YouTube they have to be “Unlisted”, not “Private”.')),
      h('p.hint', { style: 'margin-top:12px' }, t('Si quitas un vídeo de aquí, los pacientes que ya lo tienen lo conservan.', 'If you remove a video here, patients who already have it keep it.'))))));
}

async function personView(uid) {
  const mine = run, [p, apps, exs, s, vids] = await Promise.all([db.patient(uid), db.appointments(uid), db.exercises(uid), db.agenda(), db.videos()]);
  if (mine !== run) return;
  if (!p) return go('pacientes');
  const again = () => show('paciente-' + uid);
  const next = upcoming(apps);
  root.replaceChildren(trialBar() || '', h('div.wrap', clinicTop(p.name, 'people'),
    h('p', { style: 'margin-top:18px' }, h('a', { href: 'mailto:' + p.email }, p.email), p.phone && [', ', h('a', { href: 'tel:' + p.phone.replace(/[^\d+]/g, '') }, p.phone)]),
    h('div.cols',
      h('section.sec', h('h2', t('Ejercicios', 'Exercises')),
        exs.length ? h('ul.rows', exs.map(e => h('li', h('div', h('b', e.name), e.inhale && h('p.sub.cap', pattern(e)), e.video && h('p.sub', t('Con vídeo', 'With a video')), e.note && h('p', e.note)),
          h('div.acts.tight', e.inhale && h('button.link', { type: 'button', onclick: () => pacer(e) }, t('Ver', 'Preview')), ask(t('Quitar', 'Remove'), t('¿Quitarlo?', 'Remove it?'), t('Sí', 'Yes'), async () => { await db.removeExercise(e.id); again(); })))))
          : h('p.empty', t('Todavía no tiene ejercicios. Pon el primero aquí abajo.', 'No exercises yet. Give the first one below.')),
        h('h3', { style: 'margin-top:40px' }, t('Poner un ejercicio', 'Give an exercise')),
        exerciseForm(uid, vids, again)),
      h('section.sec', h('h2', t('Citas', 'Appointments')),
        next.length ? h('ul.rows', next.map(a => h('li', h('div', h('b.cap', { style: 'display:block' }, fmtDay(a.at)), about(a)), ask(t('Cancelar', 'Cancel'), drop(a), t('Sí', 'Yes'), async () => { await db.cancelAppointment(a.id); again(); }))))
          : h('p.empty', t('Sin citas próximas.', 'No upcoming appointments.')),
        h('h3', { style: 'margin-top:40px' }, t('Dar una cita', 'Book an appointment')),
        form([h('div.pair', whenFields(dayStr(7), '10:00')), select(t('Tipo de visita', 'Kind of visit'), 'type', [['follow', TYPE.follow()], ['first', TYPE.first()]], apps.some(a => a.status === 'confirmed' && a.at.slice(0, 10) < dayStr()) ? 'follow' : 'first'), whereField(s), mailField(s)],
          t('Dar cita', 'Book appointment'), async (v) => { await db.giveAppointment(p, `${v.day}T${v.time}`, v.type, v.place, v.mail); again(); })))));
}

async function hoursView() {
  const mine = run, [s, apps] = await Promise.all([db.agenda(), db.appointments()]);
  if (mine === run) root.replaceChildren(h('div.wrap', clinicTop(t('Horario', 'Hours'), 'hours'), scheduleView(s, upcoming(apps), () => show('horario'))));
}

// ---- Which view
export const isArea = (hash) => /^(entrar|registro|mi-espacio|pacientes|videos|horario|paciente-.+)$/.test(hash);
export async function show(hash) {
  const mine = ++run;
  try {
    await db.init();
    if (mine !== run) return;
    const u = db.user();
    if (!u) return hash === 'registro' ? registerView() : loginView();
    if (!u.verified) return verifyView();
    if (u.clinic) return hash === 'pacientes' ? await peopleView() : hash === 'videos' ? await videosView() : hash === 'horario' && !db.isTrial() ? await hoursView() : hash.startsWith('paciente-') ? await personView(hash.slice(9)) : await clinicView();
    return await patientView();
  } catch (e) {
    if (mine !== run) return;
    root.replaceChildren(h('div.wrap.text', h('h1', t('No se ha podido cargar', 'This couldn’t load')), h('p.msg', { style: 'margin-block:1em' }, explain(e)), h('button.btn', { type: 'button', onclick: () => location.reload() }, t('Recargar', 'Reload'))));
  }
}
export const leave = () => { run++; root.replaceChildren(); };
export const signedIn = () => !!db.user();
export async function signOut() { await db.logout(); go('inicio'); }
