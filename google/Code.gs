/**
 * Breathe to Move: bookings.
 * Runs inside Daniela's Google account (script.google.com). The website asks it for free times and to book, move or
 * cancel; it reads and writes her Google Calendar, and keeps the website's appointments the same as the calendar.
 * Setup steps are in google/SETUP.md. Needs the "Google Calendar API" service switched on in the script.
 * Payments: put Stripe's secret key in Project Settings > Script Properties, named STRIPE_KEY. Never in this file.
 */
const SITE = 'https://vilamiu.github.io/daniela-dvorska/';
const PROJECT = 'daniela-dvorska';                              // Firebase project
const KEY = 'AIzaSyA6hJFyi99lWnyRlu2uRCsQSdvp8OkkeY0';          // Firebase web key: public by design, the same one the site uses
const SALT = 'dd-v1', CLINIC = '1af85a9724b6cca4786e12cc783fc1635f79bf84e24a737efab023f999fce142'; // recognises Daniela's sign-in
const ZONE = 'Atlantic/Canary';
const MAX_OPEN = 3;                                             // appointments one patient can have booked at a time
const STEP = 30, MIN = 60000, DAY = 86400000;

// ---------- Run once
function setup() {
  Calendar.Calendars.get('primary');                            // stops here if the Calendar service is not switched on
  robot_();
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('sync').forUserCalendar(Session.getEffectiveUser().getEmail()).onEventUpdated().create();
  ScriptApp.newTrigger('sync').timeBased().everyHours(1).create();
  ScriptApp.newTrigger('remind').timeBased().everyMinutes(15).create();
  ScriptApp.newTrigger('settle').timeBased().everyMinutes(5).create();
  MailApp.getRemainingDailyQuota();                             // asks for permission to send email now, not at the first booking
  console.log('Ready. Next: publish it. First time: Deploy > New deployment > Web app. After a change: Deploy > Manage deployments > pencil > New version.');
}

// ---------- What the website can ask
function doGet() { return ContentService.createTextOutput('Breathe to Move: bookings are running.'); }
function doPost(e) {
  let out;
  try { out = Object.assign({ ok: true }, answer_(JSON.parse(e.postData.contents))); }
  catch (x) { if (!x.code) console.error(x && x.stack || x); out = { ok: false, code: x.code || 'agenda/error' }; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}
function answer_(q) {
  if (q.action === 'hello') return { uid: robot_().uid };
  const who = person_(q.token, q.lang), act = { slots: slots_, book: book_, move: move_, cancel: cancel_, give: give_, check: check_, also: also_, paid: paid_, release: release_ }[q.action];
  if (!act) throw fail_('agenda/unknown');
  if (q.action === 'slots' || q.action === 'check') return act(q, who);
  const lock = LockService.getScriptLock();                     // one booking at a time, so nobody gets the same hour twice
  if (!lock.tryLock(25000)) throw fail_('agenda/wait');
  try { return act(q, who); } finally { lock.releaseLock(); }
}
const fail_ = (code) => Object.assign(new Error(code), { code });

// Reads one thing from each side, so Daniela's page can say that both work.
function check_(q, who) {
  if (!who.clinic) throw fail_('agenda/denied');
  settings_(); busy_(Date.now(), Date.now() + DAY);
  return { calendar: Calendar.Calendars.get('primary').id, notify: who.email, also: others_(), pay: stripeWorks_() };
}
// One more calendar of hers whose busy hours are not offered, such as her private one. It has to be shared with this account.
function also_(q, who) {
  if (!who.clinic) throw fail_('agenda/denied');
  const id = String(q.calendar || '').trim().toLowerCase();
  if (id) shared_(id, Date.now(), Date.now() + DAY);
  PropertiesService.getScriptProperties().setProperty('also', id);
  return {};
}
const others_ = () => PropertiesService.getScriptProperties().getProperty('also') || '';
function shared_(id, from, to) {
  const c = Calendar.Freebusy.query({ timeMin: iso_(from), timeMax: iso_(to), items: [{ id }] }).calendars[id];
  if (!c || (c.errors && c.errors.length)) throw fail_('agenda/shared');
  return (c.busy || []).map(b => ({ start: Date.parse(b.start), end: Date.parse(b.end) }));
}
function slots_(q, who) {
  const s = settings_(), minutes = length_(s, q.type); offered_(s, q.place);
  if (q.id) own_(q.id, who);
  const price = q.id ? 0 : charge_(s, q.type, q.place);
  return { slots: free_(s, minutes, q.id), minutes, price, pay: price ? mode_() : '' };
}
function book_(q, who) {
  const s = settings_(), minutes = length_(s, q.type), price = charge_(s, q.type, q.place); offered_(s, q.place);
  const p = fs_('GET', 'patients/' + who.uid); if (!p) throw fail_('agenda/patient');
  unpaid_().filter(a => a.uid === who.uid).forEach(a => letGo_(a));      // only one time held per patient
  const open = future_().filter(a => a.uid === who.uid && a.status === 'confirmed');
  if (open.length >= MAX_OPEN) throw fail_('agenda/many');
  if (free_(s, minutes).indexOf(q.start) < 0) throw fail_('agenda/taken');
  const a = record_(s, { uid: who.uid, name: p.name, type: q.type, place: q.place, start: q.start, end: q.start + minutes * MIN }, q.lang, zone_(q.zone));
  return price ? hold_(a, price, minutes, who.email) : create_(a, who.email, !who.clinic);
}
function move_(q, who) {
  const s = settings_(), a = own_(q.id, who), minutes = Math.round((a.end - a.start) / MIN);
  if (a.paid && !who.clinic && !early_(s, a)) throw fail_('agenda/late');       // or moving would get round the refund rule
  if (free_(s, minutes, q.id).indexOf(q.start) < 0) throw fail_('agenda/taken');
  const end = q.start + minutes * MIN;
  Calendar.Events.patch({ start: at_(q.start), end: at_(end) }, 'primary', q.id, { sendUpdates: 'all' });
  fs_('PATCH', 'appointments/' + q.id, { at: wall_(q.start), start: q.start, end, told: told_(q.start) });
  if (!who.clinic) tell_('moved', Object.assign({}, a, { start: q.start, was: a.start }));
  return {};
}
function cancel_(q, who) {
  const a = own_(q.id, who), back = !!a.paid && !a.refunded && (who.clinic || early_(settings_(), a));
  if (back) refund_(a);                                         // first the money: if it fails, nothing else has changed
  fs_('PATCH', 'appointments/' + q.id, { status: 'cancelled' });
  drop_(q.id);
  if (!who.clinic) tell_('cancelled', Object.assign({ back }, a));
  return { refunded: back ? a.paid : 0 };
}
// Daniela books for a patient, or answers a request: any hour she likes, as long as nothing else is there.
function give_(q, who) {
  if (!who.clinic) throw fail_('agenda/denied');
  const s = settings_(), p = fs_('GET', 'patients/' + String(q.uid).replace(/[^\w-]/g, '')); if (!p) throw fail_('agenda/patient');
  const minutes = length_(s, q.type), start = ms_(q.at), end = start + minutes * MIN;
  if (['online', 'clinic'].indexOf(q.place) < 0) throw fail_('agenda/closed');
  if (!(start > Date.now())) throw fail_('agenda/past');
  if (busy_(start, end).concat(unpaid_()).some(b => start < b.end && end > b.start)) throw fail_('agenda/taken');
  const lang = lang_(q.mail || q.lang);
  return create_(record_(s, { uid: q.uid, name: p.name, type: q.type, place: q.place, start, end }, lang, lang === 'sk' ? 'Europe/Bratislava' : ''), p.email);
}

// ---------- Free times
function free_(s, minutes, except) {
  const now = Date.now();
  return starts_(s, minutes, busy_(now, now + (s.horizon + 2) * DAY, except).concat(unpaid_()), now);
}
function starts_(s, minutes, busy, now) {
  const out = [], first = Date.parse(wall_(now).slice(0, 10) + 'T00:00:00Z'), gap = s.gap * MIN;
  for (let d = 0; d <= s.horizon; d++) {
    const u = new Date(first + d * DAY), day = u.toISOString().slice(0, 10);
    if (s.off.some(r => day >= r.split('/')[0] && day <= r.split('/')[1])) continue;
    for (const span of s.hours[String(u.getUTCDay() || 7)] || []) {
      const [a, b] = span.split('-').map(x => +x.slice(0, 2) * 60 + +x.slice(3));
      for (let m = a; m + minutes <= b; m += STEP) {
        const t = ms_(`${day}T${two_(Math.floor(m / 60))}:${two_(m % 60)}`), end = t + minutes * MIN;
        if (t >= now + s.notice * 3600000 && !busy.some(x => t < x.end + gap && end + gap > x.start)) out.push(t);
      }
    }
  }
  return out;
}
// Everything in her calendar that is marked "busy" and that she has not declined.
function busy_(from, to, except) {
  const out = [];
  each_({ timeMin: iso_(from), timeMax: iso_(to), singleEvents: true }, ev => {
    if (ev.id === except || ev.status === 'cancelled' || ev.transparency === 'transparent') return;
    if ((ev.attendees || []).some(a => a.self && a.responseStatus === 'declined')) return;
    out.push({ start: stamp_(ev.start), end: stamp_(ev.end) });
  });
  const more = others_();                                       // Google answers for at most about three months at a time
  if (more) for (let a = from; a < to; a += 60 * DAY) out.push(...shared_(more, a, Math.min(to, a + 60 * DAY)));
  return out;
}
function each_(args, fn) {
  let pageToken;
  do { const r = Calendar.Events.list('primary', Object.assign({ maxResults: 2500 }, pageToken ? { pageToken } : {}, args)); (r.items || []).forEach(fn); pageToken = r.nextPageToken; } while (pageToken);
}

// ---------- Appointments: one Calendar event and one website record with the same id
const record_ = (s, a, lang, zone) => Object.assign({}, a, { status: 'confirmed', at: wall_(a.start), meet: '', address: a.place === 'online' ? '' : s.address || '', lang: lang_(lang), zone: zone || '', told: told_(a.start) });
const newId_ = () => 'btm' + Utilities.getUuid().replace(/-/g, '');
function create_(a, email, tell) {
  const id = newId_(), path = 'appointments/' + id;
  fs_('PATCH', path, a, true);
  let ev;
  try { ev = insert_(id, a, email); } catch (x) { fs_('DELETE', path); throw x; }
  // The booking stands from here on. If the video link is slow to arrive, sync() fills it in.
  const meet = link_(id, a, ev);
  try { if (meet) fs_('PATCH', path, { meet }); } catch (x) { console.error(x); }
  if (tell) tell_('new', Object.assign({}, a, { meet }));
  return { id };
}
function insert_(id, a, email) {
  const online = a.place === 'online', w = (es, en, sk) => word_(a.lang, es, en, sk);
  try {
    return Calendar.Events.insert(tidy_({
      id, summary: (online ? w('Videoconsulta', 'Video appointment', 'Videokonzultácia') : w('Cita', 'Appointment', 'Termín')) + ': ' + a.name,
      description: w('Con Daniela Dvorska, Breathe to Move.\nPara cambiar la hora o cancelar, entra en tu espacio: ', 'With Daniela Dvorska, Breathe to Move.\nTo change the time or cancel, open your space: ', 'S Danielou Dvorskou, Breathe to Move.\nČas zmeníte alebo termín zrušíte vo svojom priestore: ') + SITE + '#mi-espacio',
      location: online ? undefined : a.address || undefined,
      start: at_(a.start), end: at_(a.end), attendees: [{ email, displayName: a.name }],
      guestsCanInviteOthers: false, guestsCanModify: false,
      reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 60 }, { method: 'popup', minutes: 10 }] },   // Daniela's own alerts
      conferenceData: online ? { createRequest: { requestId: id, conferenceSolutionKey: { type: 'hangoutsMeet' } } } : undefined,
    }), 'primary', { conferenceDataVersion: 1, sendUpdates: 'all' });
  } catch (x) {
    if (/already exists|\b409\b/i.test(String(x && x.message || x))) return Calendar.Events.get('primary', id);   // a second try after a payment
    throw x;
  }
}
function link_(id, a, ev) {
  if (a.place !== 'online' || ev.hangoutLink) return ev.hangoutLink || '';
  try { Utilities.sleep(1500); return Calendar.Events.get('primary', id).hangoutLink || ''; } catch (x) { console.error(x); return ''; }
}
const tidy_ = (o) => JSON.parse(JSON.stringify(o));             // leaves out what is undefined
function drop_(id) {
  try { Calendar.Events.remove('primary', id, { sendUpdates: 'all' }); } catch (x) { if (!gone_(x)) throw x; }
}
const gone_ = (x) => /not found|has been deleted|\b404\b|\b410\b/i.test(String(x && x.message || x));
function event_(id) {
  try { const ev = Calendar.Events.get('primary', id); return ev.status === 'cancelled' ? null : ev; } catch (x) { if (gone_(x)) return null; throw x; }
}

// Runs whenever the calendar changes, and every hour. The calendar decides the time; the website record decides who and whether.
function sync() {
  const lock = LockService.getScriptLock(); if (!lock.tryLock(60000)) return;
  try {
    const now = Date.now(), seen = {}, docs = {};
    future_().forEach(a => { docs[a.id] = a; });
    each_({ timeMin: iso_(now), singleEvents: true }, ev => { if (/^btm[0-9a-f]{32}$/.test(ev.id) && ev.status !== 'cancelled') seen[ev.id] = ev; });
    Object.keys(seen).forEach(id => {
      const a = docs[id] || fs_('GET', 'appointments/' + id);
      if (a && a.status === 'pay') return;                      // paid a moment ago and still being confirmed by settle()
      if (!a || a.status !== 'confirmed') drop_(id); else follow_(id, a, seen[id]);
    });
    Object.keys(docs).forEach(id => {
      if (seen[id] || docs[id].status !== 'confirmed' || !/^btm/.test(id)) return;
      const ev = event_(id);
      if (ev) return follow_(id, docs[id], ev);
      try { refund_(docs[id]); } catch (x) { console.error(x); return; }        // Daniela took it out: always refunded. Tried again next time if Stripe fails
      fs_('PATCH', 'appointments/' + id, { status: 'cancelled' });
    });
  } finally { lock.releaseLock(); }
}
function follow_(id, a, ev) {
  const start = stamp_(ev.start), end = stamp_(ev.end), meet = a.place === 'online' ? ev.hangoutLink || '' : '';
  if (start !== a.start || end !== a.end || meet !== a.meet) fs_('PATCH', 'appointments/' + id, Object.assign({ at: wall_(start), start, end, meet }, start !== a.start ? { told: told_(start) } : {}));
}

// ---------- Payments, through Stripe's own page. While someone pays, the appointment exists with status "pay": its time is
// held, but it is not in the calendar. It is confirmed only after asking Stripe whether that payment went through.
const stripeKey_ = () => (PropertiesService.getScriptProperties().getProperty('STRIPE_KEY') || '').trim();
const mode_ = () => { const k = stripeKey_(); return !k ? '' : /_live_/.test(k) ? 'live' : 'test'; };
const early_ = (s, a) => a.start - Date.now() >= (s.refund == null ? 24 : s.refund) * 3600000;
const euros_ = (cents) => (cents % 100 ? (cents / 100).toFixed(2) : String(cents / 100)) + ' €';
// What has to be paid to book, in cents. Zero when it is not paid online.
function charge_(s, type, place) {
  if (!s.pay || place !== 'online') return 0;
  const cents = Math.round(100 * (type === 'first' ? s.priceFirst : s.priceFollow)) || 0;
  if (cents && !stripeKey_()) throw fail_('agenda/closed');
  return cents;
}
function stripe_(method, path, data, once) {
  const headers = { Authorization: 'Bearer ' + stripeKey_() }; if (once) headers['Idempotency-Key'] = once;
  const r = UrlFetchApp.fetch('https://api.stripe.com/v1/' + path, Object.assign({ method, headers, muteHttpExceptions: true }, data ? { payload: data } : {}));
  const out = JSON.parse(r.getContentText());
  if (r.getResponseCode() !== 200) { const e = out.error || {}; console.error('Stripe ' + path + ': ' + e.message); throw Object.assign(fail_('agenda/pay'), { stripe: e.code }); }
  return out;
}
function stripeWorks_() {
  if (!stripeKey_()) return '';
  try { stripe_('get', 'checkout/sessions?limit=1'); return mode_(); } catch (x) { return 'bad'; }
}
const unpaid_ = () => query_('status', 'EQUAL', 'pay');

function hold_(a, price, minutes, email) {
  const id = newId_(), path = 'appointments/' + id, w = (es, en, sk) => word_(a.lang, es, en, sk);
  fs_('PATCH', path, Object.assign({}, a, { status: 'pay' }), true);
  try {
    const x = stripe_('post', 'checkout/sessions', {
      mode: 'payment', locale: a.lang, customer_email: email, client_reference_id: id, 'metadata[appointment]': id,
      'line_items[0][quantity]': '1', 'line_items[0][price_data][currency]': 'eur', 'line_items[0][price_data][unit_amount]': String(price),
      'line_items[0][price_data][product_data][name]': (a.type === 'first' ? w('Primera visita', 'First visit', 'Prvá návšteva') : w('Visita de seguimiento', 'Follow-up visit', 'Kontrolná návšteva')) + ', ' + w('videoconsulta', 'video call', 'videokonzultácia') + ', ' + minutes + ' min',
      'line_items[0][price_data][product_data][description]': say_(a.start, a.lang, a.zone),
      expires_at: String(Math.floor(Date.now() / 1000) + 31 * 60),              // half an hour is the shortest Stripe allows
      success_url: SITE + '?pago=' + id + '#mi-espacio', cancel_url: SITE + '?sinpagar=' + id + '#mi-espacio',
    }, id);
    fs_('PATCH', path, { session: x.id, url: x.url });
    return { id, pay: x.url };
  } catch (x) { fs_('DELETE', path); throw x; }
}
// Asks Stripe about one held time. Paid: into the calendar. Given up: free again. Otherwise it stays held.
function check1_(a) {
  if (!a.session) { fs_('DELETE', 'appointments/' + a.id); return ''; }          // stopped halfway, before there was anything to pay
  const x = stripe_('get', 'checkout/sessions/' + a.session);
  if (x.payment_status === 'paid') { confirm_(a, x); return 'confirmed'; }
  if (x.status === 'complete') {                                                 // some methods take a while
    const pi = x.payment_intent ? stripe_('get', 'payment_intents/' + x.payment_intent) : {};
    if (pi.status !== 'canceled' && pi.status !== 'requires_payment_method') return 'pay';
  } else if (x.status === 'open') return 'pay';
  fs_('DELETE', 'appointments/' + a.id); return '';
}
function confirm_(a, x) {
  const p = fs_('GET', 'patients/' + a.uid), email = p ? p.email : (x.customer_details || {}).email || x.customer_email;
  const ev = insert_(a.id, a, email), meet = link_(a.id, a, ev);
  fs_('PATCH', 'appointments/' + a.id, { status: 'confirmed', paid: x.amount_total, pi: x.payment_intent, url: '', meet, told: told_(a.start) });
  tell_('new', Object.assign({}, a, { meet, paid: x.amount_total }));
}
function letGo_(a) {
  if (check1_(a) !== 'pay') return;
  stripe_('post', 'checkout/sessions/' + a.session + '/expire', {});             // so that it can't be paid afterwards
  fs_('DELETE', 'appointments/' + a.id);
}
function refund_(a) {
  if (!a.paid || a.refunded || !a.pi) return;
  try { stripe_('post', 'refunds', { payment_intent: a.pi }, 'refund-' + a.id); } catch (x) { if (x.stripe !== 'charge_already_refunded') throw x; }
  fs_('PATCH', 'appointments/' + a.id, { refunded: true });
}
const held_ = (q, who) => { const a = /^btm[0-9a-f]{32}$/.test(q.id) && fs_('GET', 'appointments/' + q.id); return a && a.uid === who.uid ? a : null; };
// The patient is back from the payment page
function paid_(q, who) { const a = held_(q, who); return { status: !a ? '' : a.status === 'pay' ? check1_(a) : a.status }; }
function release_(q, who) { const a = held_(q, who); if (a && a.status === 'pay') letGo_(a); return {}; }
// Every 5 minutes, for those who paid and closed the page, or never paid.
function settle() {
  const lock = LockService.getScriptLock(); if (!lock.tryLock(30000)) return;
  try { unpaid_().forEach(a => { try { check1_(a); } catch (x) { console.error(x); } }); } finally { lock.releaseLock(); }
}

// ---------- Emails. Nothing about health in them, only when and where.
const LANGS = ['es', 'en', 'sk'], lang_ = (l) => LANGS.indexOf(l) < 0 ? 'es' : l;
const word_ = (lang, es, en, sk) => ({ es, en, sk })[lang_(lang)];
const DAYS = { es: ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'], en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], sk: ['v nedeľu', 'v pondelok', 'v utorok', 'v stredu', 'vo štvrtok', 'v piatok', 'v sobotu'] };
const MONTHS = { es: ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'], en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], sk: ['januára', 'februára', 'marca', 'apríla', 'mája', 'júna', 'júla', 'augusta', 'septembra', 'októbra', 'novembra', 'decembra'] };
function say_(ms, lang, zone) {
  lang = lang_(lang);
  const w = wall_(ms, zone), d = new Date(w.slice(0, 10) + 'T00:00:00Z'), day = DAYS[lang][d.getUTCDay()], n = d.getUTCDate(), month = MONTHS[lang][d.getUTCMonth()], time = w.slice(11);
  return word_(lang, `${day}, ${n} de ${month}, a las ${time}`, `${day} ${n} ${month} at ${time}`, `${day} ${n}. ${month} o ${time}`);
}
// The time where the patient is, and the clinic's next to it when they differ.
function sayBoth_(a) {
  const here = a.place === 'online' && a.zone, home = wall_(a.start).slice(11);
  if (!here || wall_(a.start, a.zone) === wall_(a.start)) return say_(a.start, a.lang) + word_(a.lang, ' (hora de Canarias)', ' (Canary Islands time)', ' (čas na Kanárskych ostrovoch)');
  return say_(a.start, a.lang, a.zone) + word_(a.lang, ` en tu zona (${home} en Canarias)`, ` your time (${home} in the Canaries)`, ` vášho času (${home} na Kanárskych ostrovoch)`);
}
const zone_ = (z) => typeof z === 'string' && z.length < 60 && /^[A-Za-z]+(\/[A-Za-z0-9_+-]+)+$/.test(z) ? z : '';
function mail_(to, subject, lines) { MailApp.sendEmail({ to, subject, body: lines.filter(Boolean).join('\n\n'), name: 'Breathe to Move' }); }

// Daniela hears about what patients do. A failed email never undoes a booking.
function tell_(what, a) {
  try {
    const props = PropertiesService.getScriptProperties(), lang = lang_(props.getProperty('lang')), w = (es, en, sk) => word_(lang, es, en, sk);
    const title = { new: w('Nueva cita', 'New booking', 'Nový termín'), moved: w('Cita cambiada', 'Booking moved', 'Zmena termínu'), cancelled: w('Cita cancelada', 'Booking cancelled', 'Zrušený termín') }[what];
    const kind = a.type === 'first' ? w('Primera visita', 'First visit', 'Prvá návšteva') : w('Visita de seguimiento', 'Follow-up visit', 'Kontrolná návšteva'), place = a.place === 'online' ? w('videoconsulta', 'video call', 'videokonzultácia') : w('en la consulta', 'at the clinic', 'v ambulancii');
    const sum = a.paid ? euros_(a.paid) : '';
    mail_(props.getProperty('notify') || Session.getEffectiveUser().getEmail(), `${title}: ${a.name}, ${say_(a.start, lang)}`, [
      `${a.name}\n${say_(a.start, lang)}\n${kind}, ${place}`,
      a.was && w('Antes era el ', 'It was on ', 'Pôvodne: ') + say_(a.was, lang) + '.',
      sum && what === 'new' && w('Pagado: ', 'Paid: ', 'Zaplatené: ') + sum + (mode_() === 'test' ? w(' (prueba, sin dinero real)', ' (test, no real money)', ' (test, nie sú to skutočné peniaze)') : ''),
      sum && what === 'cancelled' && (a.back ? w('Devuelto: ', 'Refunded: ', 'Vrátené: ') + sum : w('Sin devolución, por cancelar tarde: ', 'Not refunded, cancelled late: ', 'Bez vrátenia, zrušené neskoro: ') + sum),
      what !== 'cancelled' && a.meet && w('Videollamada: ', 'Video call: ', 'Videohovor: ') + a.meet,
      w('Tus citas: ', 'Your appointments: ', 'Vaše termíny: ') + SITE + '#mi-espacio']);
  } catch (x) { console.error(x); }
}
// told: 0 nothing yet, 1 the day-before email is done or not needed, 2 the hour-before one too.
const told_ = (start) => start - Date.now() <= 65 * MIN ? 2 : start - Date.now() <= DAY ? 1 : 0;
// Runs every 15 minutes: one email the day before and one about an hour before.
function remind() {
  const lock = LockService.getScriptLock(); if (!lock.tryLock(30000)) return;
  try {
    future_().forEach(a => {
      const due = a.status === 'confirmed' && a.place ? told_(a.start) : 0, before = a.told || 0;
      if (due <= before) return;
      const path = 'appointments/' + a.id;
      fs_('PATCH', path, { told: due });                         // noted first, so nobody gets the same reminder twice
      try {
        const p = fs_('GET', 'patients/' + a.uid); if (!p) return;
        const w = (es, en, sk) => word_(a.lang, es, en, sk), when = say_(a.start, a.lang, a.place === 'online' ? a.zone : ''), soon = due === 2;
        mail_(p.email, w('Recordatorio: tu cita ', 'Reminder: your appointment ', 'Pripomienka: váš termín ') + (soon ? w('es dentro de una hora', 'is in an hour', 'je o hodinu') : w('del ', 'on ', '') + when), [
          w(`Hola, ${p.name}:`, `Hello ${p.name},`, `Dobrý deň, ${p.name},`),
          w('Tienes cita con Daniela Dvorska el ', 'You have an appointment with Daniela Dvorska on ', 'máte termín u Daniely Dvorskej ') + sayBoth_(a) + '.',
          a.place === 'online' ? a.meet && w('Entra en la videollamada aquí: ', 'Join the video call here: ', 'Na videohovor sa pripojíte tu: ') + a.meet : a.address && w('Es en la consulta: ', 'It is at the clinic: ', 'Stretneme sa v ambulancii: ') + a.address,
          w('Para cambiar la hora o cancelar, entra en tu espacio: ', 'To change the time or cancel, open your space: ', 'Čas zmeníte alebo termín zrušíte vo svojom priestore: ') + SITE + '#mi-espacio',
          'Breathe to Move']);
      } catch (x) { console.error(x); fs_('PATCH', path, { told: before }); }     // tried again in 15 minutes
    });
  } finally { lock.releaseLock(); }
}


// ---------- Who is asking
function person_(token, lang) {
  const r = post_('accounts:lookup', { idToken: String(token || '') }), u = r.users && r.users[0];
  if (!u || !u.emailVerified || u.disabled) throw fail_('agenda/signin');
  const email = u.email.toLowerCase();
  const hash = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, SALT + ':' + email, Utilities.Charset.UTF_8).map(b => two_((b & 255).toString(16))).join('');
  const clinic = hash === CLINIC, props = PropertiesService.getScriptProperties();
  if (clinic && (props.getProperty('notify') !== email || props.getProperty('lang') !== lang_(lang))) props.setProperties({ notify: email, lang: lang_(lang) });   // where and how to write to Daniela
  return { uid: u.localId, email, clinic };
}
function own_(id, who) {
  if (!/^btm[0-9a-f]{32}$/.test(id)) throw fail_('agenda/gone');
  const a = fs_('GET', 'appointments/' + id);
  if (!a || a.status !== 'confirmed' || a.start < Date.now()) throw fail_('agenda/gone');
  if (a.uid !== who.uid && !who.clinic) throw fail_('agenda/denied');
  return a;
}
function settings_() {
  const s = fs_('GET', 'settings/agenda');
  if (!s) throw fail_('agenda/closed');
  return s;
}
const length_ = (s, type) => { const m = { first: s.first, follow: s.follow }[type]; if (!m) throw fail_('agenda/unknown'); return m; };
const offered_ = (s, place) => { if (!s.open || !(place === 'online' ? s.online : place === 'clinic' && s.clinic)) throw fail_('agenda/closed'); };

// ---------- The website's database. The script has its own account there, with a password only this script knows;
// firebase/firestore.rules let that account touch appointments and nothing else that matters.
function robot_() {
  const props = PropertiesService.getScriptProperties(), cache = CacheService.getScriptCache(), kept = cache.get('robot');
  if (kept) return JSON.parse(kept);
  let email = props.getProperty('email'), password = props.getProperty('password'), r;
  if (!email) {
    email = 'agenda-' + Utilities.getUuid().slice(0, 8) + '@breathetomove.com'; password = Utilities.getUuid() + Utilities.getUuid();
    r = post_('accounts:signUp', { email, password, returnSecureToken: true });
    if (r.idToken) props.setProperties({ email, password });
  } else r = post_('accounts:signInWithPassword', { email, password, returnSecureToken: true });
  if (!r.idToken) throw new Error('The booking account could not sign in: ' + JSON.stringify(r.error));
  const out = { uid: r.localId, token: r.idToken };
  cache.put('robot', JSON.stringify(out), 3000);
  return out;
}
const post_ = (what, body) => JSON.parse(UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/' + what + '?key=' + KEY, { method: 'post', contentType: 'application/json', payload: JSON.stringify(body), muteHttpExceptions: true }).getContentText());
function call_(method, path, body) {
  const r = UrlFetchApp.fetch('https://firestore.googleapis.com/v1/projects/' + PROJECT + '/databases/(default)/documents' + path,
    Object.assign({ method: method.toLowerCase(), headers: { Authorization: 'Bearer ' + robot_().token }, muteHttpExceptions: true }, body ? { contentType: 'application/json', payload: JSON.stringify(body) } : {}));
  const code = r.getResponseCode();
  if (code === 404 && method === 'GET') return null;
  if (code !== 200) throw new Error('Database ' + method + ' ' + path.split('?')[0] + ': ' + code + ' ' + r.getContentText().slice(0, 300));
  return JSON.parse(r.getContentText());
}
function fs_(method, path, data, fresh) {
  const mask = data ? '?' + Object.keys(data).map(k => 'updateMask.fieldPaths=' + k).concat('currentDocument.exists=' + !fresh).join('&') : '';
  const r = call_(method, '/' + path + mask, data && { fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, enc_(v)])) });
  return r && r.fields ? Object.assign({ id: path.split('/')[1] }, dec_({ mapValue: r })) : r && r.name ? { id: path.split('/')[1] } : null;
}
const future_ = () => query_('start', 'GREATER_THAN_OR_EQUAL', Date.now());
function query_(field, op, value) {
  const r = call_('POST', ':runQuery', { structuredQuery: { from: [{ collectionId: 'appointments' }], where: { fieldFilter: { field: { fieldPath: field }, op, value: enc_(value) } } } });
  return r.filter(x => x.document).map(x => Object.assign({ id: x.document.name.split('/').pop() }, dec_({ mapValue: x.document })));
}
const enc_ = (v) => typeof v === 'string' ? { stringValue: v } : typeof v === 'boolean' ? { booleanValue: v } : v == null ? { nullValue: null } : { integerValue: String(Math.round(v)) };
function dec_(v) {
  if ('integerValue' in v) return +v.integerValue;
  if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, dec_(x)]));
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(dec_);
  return 'nullValue' in v ? null : v[Object.keys(v)[0]];
}

// ---------- Times. "Wall" times are what a clock in the Canaries shows: 2027-02-03T10:30
const two_ = (n) => String(n).padStart(2, '0');
const wall_ = (ms, zone) => Utilities.formatDate(new Date(ms), zone || ZONE, "yyyy-MM-dd'T'HH:mm");
const ms_ = (wall) => { if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(wall)) throw fail_('agenda/past'); return Utilities.parseDate(wall, ZONE, "yyyy-MM-dd'T'HH:mm").getTime(); };
const iso_ = (ms) => new Date(ms).toISOString();
const at_ = (ms) => ({ dateTime: iso_(ms), timeZone: ZONE });
const stamp_ = (x) => x.dateTime ? Date.parse(x.dateTime) : ms_(x.date + 'T00:00');
