/**
 * Breathe to Move: bookings.
 * Runs inside Daniela's Google account (script.google.com). The website asks it for free times and to book, move or
 * cancel; it reads and writes her Google Calendar, and keeps the website's appointments the same as the calendar.
 * Setup steps are in google/SETUP.md. Needs the "Google Calendar API" service switched on in the script.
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
  const who = person_(q.token, q.lang), act = { slots: slots_, book: book_, move: move_, cancel: cancel_, give: give_, check: check_, also: also_ }[q.action];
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
  return { calendar: Calendar.Calendars.get('primary').id, notify: who.email, also: others_() };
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
  return { slots: free_(s, minutes, q.id), minutes };
}
function book_(q, who) {
  const s = settings_(), minutes = length_(s, q.type); offered_(s, q.place);
  const p = fs_('GET', 'patients/' + who.uid); if (!p) throw fail_('agenda/patient');
  const open = future_().filter(a => a.uid === who.uid && a.status === 'confirmed');
  if (open.length >= MAX_OPEN) throw fail_('agenda/many');
  if (free_(s, minutes).indexOf(q.start) < 0) throw fail_('agenda/taken');
  return create_(s, { uid: who.uid, name: p.name, type: q.type, place: q.place, start: q.start, end: q.start + minutes * MIN }, who.email, q.lang, !who.clinic);
}
function move_(q, who) {
  const s = settings_(), a = own_(q.id, who), minutes = Math.round((a.end - a.start) / MIN);
  if (free_(s, minutes, q.id).indexOf(q.start) < 0) throw fail_('agenda/taken');
  const end = q.start + minutes * MIN;
  Calendar.Events.patch({ start: at_(q.start), end: at_(end) }, 'primary', q.id, { sendUpdates: 'all' });
  fs_('PATCH', 'appointments/' + q.id, { at: wall_(q.start), start: q.start, end, told: told_(q.start) });
  if (!who.clinic) tell_('moved', Object.assign({}, a, { start: q.start, was: a.start }));
  return {};
}
function cancel_(q, who) {
  const a = own_(q.id, who);
  fs_('PATCH', 'appointments/' + q.id, { status: 'cancelled' });
  drop_(q.id);
  if (!who.clinic) tell_('cancelled', a);
  return {};
}
// Daniela books for a patient, or answers a request: any hour she likes, as long as nothing else is there.
function give_(q, who) {
  if (!who.clinic) throw fail_('agenda/denied');
  const s = settings_(), p = fs_('GET', 'patients/' + String(q.uid).replace(/[^\w-]/g, '')); if (!p) throw fail_('agenda/patient');
  const minutes = length_(s, q.type), start = ms_(q.at), end = start + minutes * MIN;
  if (['online', 'clinic'].indexOf(q.place) < 0) throw fail_('agenda/closed');
  if (!(start > Date.now())) throw fail_('agenda/past');
  if (busy_(start, end).some(b => start < b.end && end > b.start)) throw fail_('agenda/taken');
  return create_(s, { uid: q.uid, name: p.name, type: q.type, place: q.place, start, end }, p.email, q.lang);
}

// ---------- Free times
function free_(s, minutes, except) {
  const now = Date.now();
  return starts_(s, minutes, busy_(now, now + (s.horizon + 2) * DAY, except), now);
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
function create_(s, a, email, lang, tell) {
  const id = 'btm' + Utilities.getUuid().replace(/-/g, ''), path = 'appointments/' + id, es = lang !== 'en', online = a.place === 'online';
  fs_('PATCH', path, { uid: a.uid, name: a.name, type: a.type, place: a.place, status: 'confirmed', at: wall_(a.start), start: a.start, end: a.end, meet: '', address: online ? '' : s.address, lang: es ? 'es' : 'en', told: told_(a.start) }, true);
  let ev;
  try {
    ev = Calendar.Events.insert(tidy_({
      id, summary: (online ? (es ? 'Videoconsulta' : 'Video appointment') : (es ? 'Cita' : 'Appointment')) + ': ' + a.name,
      description: (es ? 'Con Daniela Dvorska, Breathe to Move.\nPara cambiar la hora o cancelar, entra en tu espacio: ' : 'With Daniela Dvorska, Breathe to Move.\nTo change the time or cancel, open your space: ') + SITE + '#mi-espacio',
      location: online ? undefined : s.address || undefined,
      start: at_(a.start), end: at_(a.end), attendees: [{ email, displayName: a.name }],
      guestsCanInviteOthers: false, guestsCanModify: false,
      reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 60 }, { method: 'popup', minutes: 10 }] },   // Daniela's own alerts
      conferenceData: online ? { createRequest: { requestId: id, conferenceSolutionKey: { type: 'hangoutsMeet' } } } : undefined,
    }), 'primary', { conferenceDataVersion: 1, sendUpdates: 'all' });
  } catch (x) { fs_('DELETE', path); throw x; }
  // The booking stands from here on. If the video link is slow to arrive, sync() fills it in.
  let meet = ev.hangoutLink || '';
  try {
    if (online && !meet) { Utilities.sleep(1500); meet = Calendar.Events.get('primary', id).hangoutLink || ''; }
    if (meet) fs_('PATCH', path, { meet });
  } catch (x) { console.error(x); }
  if (tell) tell_('new', Object.assign({ meet }, a, { meet }));
  return { id };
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
      if (!a || a.status !== 'confirmed') drop_(id); else follow_(id, a, seen[id]);
    });
    Object.keys(docs).forEach(id => {
      if (seen[id] || docs[id].status !== 'confirmed' || !/^btm/.test(id)) return;
      const ev = event_(id);
      if (ev) follow_(id, docs[id], ev); else fs_('PATCH', 'appointments/' + id, { status: 'cancelled' });
    });
  } finally { lock.releaseLock(); }
}
function follow_(id, a, ev) {
  const start = stamp_(ev.start), end = stamp_(ev.end), meet = a.place === 'online' ? ev.hangoutLink || '' : '';
  if (start !== a.start || end !== a.end || meet !== a.meet) fs_('PATCH', 'appointments/' + id, Object.assign({ at: wall_(start), start, end, meet }, start !== a.start ? { told: told_(start) } : {}));
}

// ---------- Emails. Nothing about health in them, only when and where.
const DAYS = { es: ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'], en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] };
const MONTHS = { es: ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'], en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] };
function say_(ms, lang) {
  const w = wall_(ms), d = new Date(w.slice(0, 10) + 'T00:00:00Z'), day = DAYS[lang][d.getUTCDay()], n = d.getUTCDate(), month = MONTHS[lang][d.getUTCMonth()], time = w.slice(11);
  return lang === 'es' ? `${day}, ${n} de ${month}, a las ${time}` : `${day} ${n} ${month} at ${time}`;
}
function mail_(to, subject, lines) { MailApp.sendEmail({ to, subject, body: lines.filter(Boolean).join('\n\n'), name: 'Breathe to Move' }); }

// Daniela hears about what patients do. A failed email never undoes a booking.
function tell_(what, a) {
  try {
    const props = PropertiesService.getScriptProperties(), lang = props.getProperty('lang') === 'en' ? 'en' : 'es', es = lang === 'es';
    const title = { new: es ? 'Nueva cita' : 'New booking', moved: es ? 'Cita cambiada' : 'Booking moved', cancelled: es ? 'Cita cancelada' : 'Booking cancelled' }[what];
    const kind = a.type === 'first' ? (es ? 'Primera visita' : 'First visit') : (es ? 'Visita de seguimiento' : 'Follow-up visit'), place = a.place === 'online' ? (es ? 'videoconsulta' : 'video call') : (es ? 'en la consulta' : 'at the clinic');
    mail_(props.getProperty('notify') || Session.getEffectiveUser().getEmail(), `${title}: ${a.name}, ${say_(a.start, lang)}`, [
      `${a.name}\n${say_(a.start, lang)}\n${kind}, ${place}`,
      a.was && (es ? 'Antes era el ' : 'It was on ') + say_(a.was, lang) + '.',
      what !== 'cancelled' && a.meet && (es ? 'Videollamada: ' : 'Video call: ') + a.meet,
      (es ? 'Tus citas: ' : 'Your appointments: ') + SITE + '#mi-espacio']);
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
        const es = a.lang !== 'en', when = say_(a.start, es ? 'es' : 'en'), soon = due === 2;
        mail_(p.email, es ? `Recordatorio: tu cita ${soon ? 'es dentro de una hora' : 'del ' + when}` : `Reminder: your appointment ${soon ? 'is in an hour' : 'on ' + when}`, [
          es ? `Hola, ${p.name}:` : `Hello ${p.name},`,
          es ? `Tienes cita con Daniela Dvorska el ${when} (hora de Canarias).` : `You have an appointment with Daniela Dvorska on ${when} (Canary Islands time).`,
          a.place === 'online' ? a.meet && (es ? 'Entra en la videollamada aquí: ' : 'Join the video call here: ') + a.meet : a.address && (es ? 'Es en la consulta: ' : 'It is at the clinic: ') + a.address,
          (es ? 'Para cambiar la hora o cancelar, entra en tu espacio: ' : 'To change the time or cancel, open your space: ') + SITE + '#mi-espacio',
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
  if (clinic && (props.getProperty('notify') !== email || props.getProperty('lang') !== lang)) props.setProperties({ notify: email, lang: lang === 'en' ? 'en' : 'es' });   // where and how to write to Daniela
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
function future_() {
  const r = call_('POST', ':runQuery', { structuredQuery: { from: [{ collectionId: 'appointments' }], where: { fieldFilter: { field: { fieldPath: 'start' }, op: 'GREATER_THAN_OR_EQUAL', value: enc_(Date.now()) } } } });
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
const wall_ = (ms) => Utilities.formatDate(new Date(ms), ZONE, "yyyy-MM-dd'T'HH:mm");
const ms_ = (wall) => { if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(wall)) throw fail_('agenda/past'); return Utilities.parseDate(wall, ZONE, "yyyy-MM-dd'T'HH:mm").getTime(); };
const iso_ = (ms) => new Date(ms).toISOString();
const at_ = (ms) => ({ dateTime: iso_(ms), timeZone: ZONE });
const stamp_ = (x) => x.dateTime ? Date.parse(x.dateTime) : ms_(x.date + 'T00:00');
