// Booking: the free times a patient picks from, and the page where Daniela sets her hours and links her calendar.
import { h, t, fmtDay, fmtTime, dayStr, wall, away, HERE, ZONE } from './dom.js';
import { explain, field, select, form, ask } from './ui.js';
import * as db from './backend.js';

export const TYPE = { first: () => t('Primera visita', 'First visit'), follow: () => t('Visita de seguimiento', 'Follow-up visit') };
export const PLACE = { online: () => t('Videoconsulta', 'Video call'), clinic: () => t('En la consulta', 'At the clinic') };
// Patients can book once the calendar is linked and Daniela has opened booking. She can use it as soon as it is linked.
export const active = (s, clinic) => !!s?.url && (clinic || (s.open && (s.online || s.clinic)));
const mins = (n) => t(`${n} minutos`, `${n} minutes`, `${n} minút`);
export const money = (cents) => (cents / 100).toLocaleString(t('es-ES', 'en-GB'), { minimumFractionDigits: cents % 100 ? 2 : 0 }) + ' €';
const hoursBack = (s) => s?.refund ?? 24;
export const early = (a, s) => a.start - Date.now() >= hoursBack(s) * 36e5;       // still time for a refund
const price = (s, type) => Math.round(100 * (type === 'first' ? s.priceFirst : s.priceFollow)) || 0;

// ---- For patients
export function picker({ s, moving, first, email, done, back }) {
  const places = ['online', 'clinic'].filter(p => s[p]);
  let type = moving ? moving.type : first ? 'first' : 'follow', place = moving ? moving.place : places[0], start = null, day = null, more = false, turn = 0, info = {};
  const free = h('div');
  const box = h('div.picker',
    moving ? h('p', t(`Ahora la tienes el ${fmtDay(wall(moving.start, zone()))} a las ${fmtTime(wall(moving.start, zone()))}. Se mantiene hasta que elijas otra.`, `It is now on ${fmtDay(wall(moving.start, zone()))} at ${fmtTime(wall(moving.start, zone()))}. It stays there until you choose another.`, `Teraz je to ${fmtDay(wall(moving.start, zone()))} o ${fmtTime(wall(moving.start, zone()))}. Platí to, kým si nevyberiete iný čas.`))
      : h('div.pair',
        select(t('Tipo de visita', 'Kind of visit'), 'type', ['first', 'follow'].map(k => [k, `${TYPE[k]()}, ${s[k]} min${price(s, k) ? ', ' + money(price(s, k)) : ''}`]), type),
        places.length > 1 ? select(t('Dónde', 'Where'), 'place', places.map(k => [k, PLACE[k]()]), place) : h('p.f', h('b', t('Dónde', 'Where')), h('span.fixed', PLACE[place]()))),
    free);
  function zone() { return place === 'online' ? HERE : ZONE; }
  box.addEventListener('change', (e) => { if (e.target.name === 'type') type = e.target.value; else if (e.target.name === 'place') place = e.target.value; else return; load(); });

  async function load(note) {
    const mine = ++turn; start = day = null; more = false;
    free.replaceChildren(h('p.empty', t('Buscando horas libres…', 'Looking for free times…')));
    let list;
    try { info = await db.callAgenda('slots', { type, place, id: moving?.id }); list = info.slots; }
    catch (x) { if (mine === turn) free.replaceChildren(h('p.msg', { role: 'alert' }, explain(x)), h('button.btn.small.line', { type: 'button', onclick: () => load() }, t('Volver a probar', 'Try again'))); return; }
    if (mine !== turn) return;
    if (moving) list = list.filter(ms => ms !== moving.start);
    const days = new Map(); for (const ms of list) { const d = wall(ms, zone()).slice(0, 10); days.has(d) ? days.get(d).push(ms) : days.set(d, [ms]); }
    if (!days.size) { free.replaceChildren(h('p.empty', t('No quedan horas libres por ahora. Vuelve a mirar en unos días o escribe a Daniela.', 'There are no free times for now. Look again in a few days or write to Daniela.')), leave()); return; }
    day = days.keys().next().value; paint(days, note);
  }
  const leave = () => moving ? h('button.link', { type: 'button', onclick: back }, t('Dejarla como está', 'Leave it as it is')) : '';

  function paint(days, note, focus) {
    const SHOWN = 8, all = [...days.keys()], shown = more ? all : all.slice(0, SHOWN), part = (d, o) => new Date(d + 'T12:00').toLocaleDateString(t('es-ES', 'en-GB'), o).replace('.', '');
    const msg = h('p.msg', { role: 'alert' }, note || '');
    const go = h('button.btn', { type: 'button', disabled: start == null, onclick: async () => {
      const text = go.textContent; go.disabled = true; go.textContent = t('Un momento…', 'One moment…'); msg.textContent = '';
      try {
        const r = await db.callAgenda(moving ? 'move' : 'book', moving ? { id: moving.id, start } : { type, place, start });
        if (r.pay) { go.textContent = t('Abriendo el pago…', 'Opening the payment…'); location.assign(r.pay); return; }
        done(moving ? t(`Hora cambiada. Te llega el aviso a ${email}.`, `Time changed. The update is on its way to ${email}.`, `Čas je zmenený. Oznámenie príde na ${email}.`) : t(`Cita reservada. Te llega la invitación a ${email}.`, `Appointment booked. The invitation is on its way to ${email}.`, `Termín je rezervovaný. Pozvánka príde na ${email}.`));
      } catch (x) { if (x.code === 'agenda/taken') return load(explain(x)); msg.textContent = explain(x); go.disabled = false; go.textContent = text; }
    } }, moving ? t('Cambiar a esta hora', 'Move it to this time') : info.price ? t(`Pagar ${money(info.price)}`, `Pay ${money(info.price)}`, `Zaplatiť ${money(info.price)}`) : t('Reservar', 'Book'));
    const pick = (fn, key) => () => { fn(); paint(days, '', key); };
    free.replaceChildren(
      h('p.step', t('Día', 'Day')),
      h('div.days', { role: 'group', 'aria-label': t('Día', 'Day') }, shown.map(d => h('button', { type: 'button', 'data-k': d, 'aria-pressed': String(d === day), 'aria-label': fmtDay(d), onclick: pick(() => { if (day !== d) start = null; day = d; }, d) },
        h('span', part(d, { weekday: 'short' })), h('b', String(+d.slice(8))), h('span', part(d, { month: 'short' }))))),
      !more && all.length > SHOWN ? h('button.link', { type: 'button', onclick: pick(() => { more = true; }, all[SHOWN]) }, t('Ver más días', 'Show more days')) : '',
      h('p.step', t('Hora', 'Time')),
      h('div.times', { role: 'group', 'aria-label': t('Hora', 'Time') }, days.get(day).map(ms => h('button', { type: 'button', 'data-k': String(ms), 'aria-pressed': String(ms === start), onclick: pick(() => { start = ms; }, String(ms)) }, fmtTime(wall(ms, zone()))))),
      place === 'online' && away(days.get(day)[0]) ? h('p.hint', t(`Son horas de donde estás tú (${HERE.split('/').pop().replace(/_/g, ' ')}), no de Canarias.`, `These are times where you are (${HERE.split('/').pop().replace(/_/g, ' ')}), not in the Canaries.`, `Časy sú podľa miesta, kde ste (${HERE.split('/').pop().replace(/_/g, ' ')}), nie podľa Kanárskych ostrovov.`)) : '',
      h('p.sum', { role: 'status' }, start == null ? (moving ? t('Elige la nueva hora.', 'Choose the new time.') : t('Elige una hora para reservar.', 'Choose a time to book.')) : [h('b.cap', `${fmtDay(wall(start, zone()))}, ${fmtTime(wall(start, zone()))}`), h('br'), `${PLACE[place]()}, ${mins(moving ? Math.round((moving.end - moving.start) / 60000) : s[type])}${!moving && price(s, type) ? ', ' + money(price(s, type)) : ''}`]),
      !moving && (info.price ? h('p.hint', t(`Se paga ahora, en la página segura de Stripe. Si cancelas al menos ${hoursBack(s)} horas antes, te devolvemos todo. Después no hay devolución.`, `You pay now, on Stripe’s secure page. Cancel at least ${hoursBack(s)} hours before and you get it all back. After that there is no refund.`, `Platí sa hneď, na zabezpečenej stránke Stripe. Ak termín zrušíte aspoň ${hoursBack(s)} hodín vopred, vrátime vám celú sumu. Neskôr už platbu nevraciame.`))
        : place === 'clinic' && price(s, type) ? h('p.hint', t('Se paga en la consulta, el día de la cita.', 'You pay at the clinic, on the day.')) : '') || '',
      info.pay === 'test' ? h('p.said', t('Modo de prueba: no se cobra dinero de verdad. Usa la tarjeta 4242 4242 4242 4242, una fecha futura y cualquier CVC.', 'Test mode: no real money is charged. Use the card 4242 4242 4242 4242, any future date and any CVC.')) : '',
      msg, h('div.acts.tight', go, leave()));
    if (focus) free.querySelector(`[data-k="${focus}"]`)?.focus();
  }
  load(); return box;
}

// ---- For Daniela
const DAYS = [t.bind(null, 'Lunes', 'Monday'), t.bind(null, 'Martes', 'Tuesday'), t.bind(null, 'Miércoles', 'Wednesday'), t.bind(null, 'Jueves', 'Thursday'), t.bind(null, 'Viernes', 'Friday'), t.bind(null, 'Sábado', 'Saturday'), t.bind(null, 'Domingo', 'Sunday')];
const span = (r) => { const [a, b] = r.split('/'); return a === b ? fmtDay(a) : t(`Del ${fmtDay(a)} al ${fmtDay(b)}`, `${fmtDay(a)} to ${fmtDay(b)}`, `${fmtDay(a)} – ${fmtDay(b)}`); };

export function scheduleView(saved, booked, again) {
  const s = { ...db.AGENDA, ...saved };
  const num = (label, name, min, max, hint) => field(label, { name, type: 'number', required: true, min: String(min), max: String(max), step: /^price/.test(name) ? '0.01' : '1', value: String(s[name]), inputmode: /^price/.test(name) ? 'decimal' : 'numeric' }, hint);
  let stripe = '';
  const check = (name, text) => h('label.check', h('input', { type: 'checkbox', name, checked: s[name] }), h('span', text));
  // Plain lists of hours: a browser's own time box can show 2 pm as 02:00.
  const clock = Array.from({ length: 69 }, (_, i) => `${String(6 + (i >> 2)).padStart(2, '0')}:${String(i % 4 * 15).padStart(2, '0')}`);
  const time = (n, k, i, label) => { const v = s.hours[n]?.[k > 1 ? 1 : 0]?.split('-')[i] || ''; return h('select', { name: `h${n}${k}`, 'aria-label': label }, h('option', { value: '', selected: !v }, '–'), clock.map(c => h('option', { value: c, selected: c === v }, c))); };

  const payState = h('p.hint', { role: 'status' });
  const main = form([
    h('fieldset', h('legend', t('Horas de trabajo', 'Working hours')), h('p.hint', t('Deja en blanco las horas que no trabajes. Es la hora de Canarias.', 'Leave blank the hours you don’t work. This is Canary time.')),
      h('div.week', DAYS.map((name, i) => { const n = i + 1, from = t('desde', 'from'), to = t('hasta', 'to'), m = t('mañana', 'morning'), a = t('tarde', 'afternoon'); return h('div', h('b', name()),
        h('span', time(n, 0, 0, `${name()}, ${m}, ${from}`), h('i', t('a', 'to')), time(n, 1, 1, `${name()}, ${m}, ${to}`)),
        h('span', time(n, 2, 0, `${name()}, ${a}, ${from}`), h('i', t('a', 'to')), time(n, 3, 1, `${name()}, ${a}, ${to}`))); }))),
    h('fieldset', h('legend', t('Las citas', 'Appointments')),
      check('online', t('Ofrecer videoconsulta', 'Offer video calls')), check('clinic', t('Ofrecer citas en la consulta', 'Offer appointments at the clinic')),
      field(t('Dirección de la consulta', 'Clinic address'), { name: 'address', maxLength: 200, value: s.address }, t('Va en la invitación de las citas presenciales.', 'Goes in the invitation for appointments at the clinic.')),
      h('div.pair', num(t('Primera visita (min)', 'First visit (min)'), 'first', 10, 240), num(t('Seguimiento (min)', 'Follow-up (min)'), 'follow', 10, 240)),
      h('div.pair', num(t('Descanso entre citas (min)', 'Break between appointments (min)'), 'gap', 0, 120), num(t('Antelación mínima (horas)', 'Minimum notice (hours)'), 'notice', 0, 168)),
      num(t('Con cuántos días por delante se puede reservar', 'How many days ahead people can book'), 'horizon', 1, 180)),
    h('fieldset', h('legend', t('Precios y pago', 'Prices and payment')),
      h('div.pair', num(t('Primera visita (€)', 'First visit (€)'), 'priceFirst', 0, 1000), num(t('Seguimiento (€)', 'Follow-up (€)'), 'priceFollow', 0, 1000)),
      check('pay', t('Cobrar las videoconsultas al reservar', 'Take payment for video calls when booking')),
      num(t('Devolver el dinero si cancelan con estas horas de antelación', 'Refund if they cancel this many hours before'), 'refund', 0, 168),
      payState),
    h('fieldset', h('legend', t('Reservas en la web', 'Booking on the site')),
      check('open', t('Dejar que los pacientes reserven solos', 'Let patients book by themselves')),
      !s.url && h('p.hint', t('Empezará a funcionar cuando conectes el calendario.', 'This starts working once the calendar is linked.'))),
  ], t('Guardar horario', 'Save hours'), async (v, msg) => {
    const hours = {}, bad = (text) => { msg.classList.remove('ok'); msg.textContent = text; };
    for (let n = 1; n <= 7; n++) {
      const [a, b, c, d] = [0, 1, 2, 3].map(k => v[`h${n}${k}`]), name = DAYS[n - 1]();
      if (!!a !== !!b || !!c !== !!d || (a && a >= b) || (c && c >= d) || (a && c && c < b)) return bad(t(`Revisa las horas del ${name.toLowerCase()}.`, `Check the hours on ${name}.`, `Skontrolujte hodiny: ${name.toLowerCase()}.`));
      hours[n] = [a && `${a}-${b}`, c && `${c}-${d}`].filter(Boolean);
    }
    if (v.open && !v.online && !v.clinic) return bad(t('Marca videoconsulta, consulta o las dos para abrir las reservas.', 'Tick video calls, the clinic or both to open booking.'));
    if (v.pay && !/^(test|live)$/.test(stripe)) return bad(t('Para cobrar hace falta conectar Stripe primero.', 'Connect Stripe first to take payments.'));
    await db.saveAgenda({ hours, pay: !!v.pay, priceFirst: +v.priceFirst, priceFollow: +v.priceFollow, refund: Math.round(+v.refund), open: !!v.open, online: !!v.online, clinic: !!v.clinic, address: v.address.trim(), ...Object.fromEntries(['first', 'follow', 'gap', 'notice', 'horizon'].map(k => [k, Math.round(+v[k])])) });
    msg.classList.add('ok'); msg.textContent = t('Horario guardado.', 'Hours saved.');
  });

  const off = s.off.filter(r => r.split('/')[1] >= dayStr()).sort();
  const holiday = form([h('div.pair', field(t('Desde', 'From'), { name: 'a', type: 'date', required: true, min: dayStr() }), field(t('Hasta', 'To'), { name: 'b', type: 'date', min: dayStr() }, null))],
    t('Añadir días libres', 'Add days off'), async (v, msg) => {
      const b = v.b || v.a; if (b < v.a) { msg.textContent = t('La segunda fecha tiene que ir después de la primera.', 'The second date has to come after the first.'); return; }
      await db.saveAgenda({ off: [...off, `${v.a}/${b}`] }); again();
    });
  const hits = off.flatMap(r => booked.filter(a => a.at.slice(0, 10) >= r.split('/')[0] && a.at.slice(0, 10) <= r.split('/')[1]));

  const status = h('p', { role: 'status' }, s.url ? t('Comprobando la conexión…', 'Checking the link…') : t('Todavía sin conectar. Al conectarlo, las citas entran solas en tu calendario, y lo que tengas apuntado en él deja de ofrecerse.', 'Not linked yet. Once linked, appointments go into your calendar by themselves, and anything you have in it stops being offered.'));
  const extra = h('div'), alsoForm = (now) => extra.replaceChildren(form([field(t('Tu otro calendario', 'Your other calendar'), { name: 'calendar', type: 'email', required: !now, value: now || '', autocomplete: 'off' },
    t('Las horas ocupadas en él tampoco se ofrecerán. Antes, compártelo con la cuenta de arriba.', 'Hours when you are busy in it won’t be offered either. Share it with the account above first.'))], t('Guardar', 'Save'),
    async (v, msg) => { await db.callAgenda('also', { calendar: v.calendar }); msg.classList.add('ok'); msg.textContent = v.calendar ? t('Guardado. También se mira ese calendario.', 'Saved. That calendar is checked too.') : t('Guardado. Ya no se mira ningún otro.', 'Saved. No other calendar is checked now.'); }));
  if (s.url) db.callAgenda('check').then(r => {
    status.textContent = t(`Conectado con ${r.calendar}.`, `Linked to ${r.calendar}.`, `Prepojené s ${r.calendar}.`) + (r.notify ? t(` Las citas nuevas, los cambios y las cancelaciones te llegan a ${r.notify}.`, ` New bookings, changes and cancellations are emailed to ${r.notify}.`, ` Nové termíny, zmeny a zrušenia vám chodia na ${r.notify}.`) : '');
    if (r.notify) alsoForm(r.also);
    stripe = r.pay || '';
    payState.textContent = { test: t('Stripe conectado en modo de prueba: no se mueve dinero de verdad.', 'Stripe is connected in test mode: no real money moves.'), live: t('Stripe conectado: los cobros son reales.', 'Stripe is connected: payments are real.'), bad: t('Stripe no acepta la clave guardada. Cópiala otra vez.', 'Stripe doesn’t accept the saved key. Copy it again.') }[stripe] || t('Stripe todavía no está conectado.', 'Stripe is not connected yet.');
  }, (x) => { status.className = 'msg'; status.textContent = explain(x); if (x.code === 'agenda/shared') alsoForm(''); });
  const link = form([field(t('Enlace de la aplicación web', 'Web app link'), { name: 'link', type: 'url', required: true, placeholder: 'https://script.google.com/…/exec', autocomplete: 'off' })],
    t('Conectar', 'Link'), async (v) => { await db.linkAgenda(v.link); again(); });

  return h('div.cols.hours', h('section.sec', main), h('div',
    h('section.sec', h('h2', 'Google Calendar'), status, extra, s.url ? h('details', { style: 'margin-top:18px' }, h('summary', t('Cambiar el enlace', 'Change the link')), link) : link),
    h('section.sec', h('h2', t('Días libres', 'Days off')),
      off.length ? h('ul.rows', off.map(r => h('li', h('div.cap', span(r)), ask(t('Quitar', 'Remove'), t('¿Quitarlo?', 'Remove it?'), t('Sí', 'Yes'), async () => { await db.saveAgenda({ off: off.filter(x => x !== r) }); again(); })))) : h('p.empty', t('Sin días libres apuntados.', 'No days off yet.')),
      hits.length > 0 && h('p.said', hits.length === 1 ? t('Tienes una cita en esos días y sigue en pie. Muévela en tu Google Calendar o cancélala en Citas.', 'You have one appointment on those days and it still stands. Move it in your Google Calendar or cancel it under Appointments.')
        : t(`Tienes ${hits.length} citas en esos días y siguen en pie. Muévelas en tu Google Calendar o cancélalas en Citas.`, `You have ${hits.length} appointments on those days and they still stand. Move them in your Google Calendar or cancel them under Appointments.`, `V týchto dňoch máte ${hits.length} ${hits.length < 5 ? 'termíny' : 'termínov'} a stále platia. Presuňte ich v Google Kalendári alebo ich zrušte v časti Termíny.`)),
      holiday)));
}
