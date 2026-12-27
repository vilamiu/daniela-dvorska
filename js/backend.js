// Accounts and data. With a Firebase config in data/config.json, sign-in is Firebase Authentication and data lives in
// Firestore, where firebase/firestore.rules decide who reads what. Without one, the site runs as a trial: invented
// patients, saved only in this browser, and passwords are never stored.
import { store, dayStr, lang, HERE } from './dom.js';

const V = '10.12.2', CDN = `https://www.gstatic.com/firebasejs/${V}/`;
let config = null, fb = null, me = null;
const err = (code) => Object.assign(new Error(code), { code });

async function hash(email) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${config.salt}:${email.trim().toLowerCase()}`));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const isClinic = async (email) => (await hash(email)) === config.clinic;

let ready = null;
export const init = () => (ready ||= boot());
async function boot() {
  config = await (await fetch('data/config.json', { cache: 'no-cache' })).json();
  if (!config.firebase?.projectId) { trialSeed(); me = trial().session; return; }
  const [{ initializeApp }, A, F] = await Promise.all(['app', 'auth', 'firestore'].map(m => import(`${CDN}firebase-${m}.js`)));
  const app = initializeApp(config.firebase);
  fb = { auth: A.getAuth(app), db: F.getFirestore(app), A, F };
  await fb.auth.authStateReady();
  await fromFirebase();
}
async function fromFirebase() {
  const u = fb.auth.currentUser;
  // This only picks which screens to show. The access rules on the server are what protect the data.
  me = u && { uid: u.uid, email: u.email, name: u.displayName || '', verified: u.emailVerified, google: !u.providerData.some(p => p.providerId === 'password'), clinic: await isClinic(u.email) };
}
export const isTrial = () => !fb;
export const user = () => me;

// ---- Trial store
const trial = () => store.get('trial') || memory;
let memory = null;
const save = (d) => { memory = d; store.set('trial', d); };
const id = () => Math.random().toString(36).slice(2, 10);
function trialSeed() {
  if (store.get('trial') || memory) return;
  save({
    session: null,
    patients: [{ uid: 'ana', name: 'Ana Ejemplo', email: 'ana@example.com', phone: '600 000 001' }, { uid: 'marco', name: 'Marco Muestra', email: 'marco@example.com', phone: '600 000 002' }, { uid: 'lucia', name: 'Lucía Prueba', email: 'lucia@example.com', phone: '' }],
    appointments: [
      { id: 'a1', uid: 'ana', name: 'Ana Ejemplo', type: 'follow', prefDate: dayStr(3), prefPart: 'morning', status: 'confirmed', at: dayStr(3) + 'T10:30' },
      { id: 'a2', uid: 'marco', name: 'Marco Muestra', type: 'first', prefDate: dayStr(5), prefPart: 'afternoon', status: 'requested', at: null },
      { id: 'a3', uid: 'lucia', name: 'Lucía Prueba', type: 'first', prefDate: dayStr(1), prefPart: 'morning', status: 'confirmed', at: dayStr(1) + 'T09:00' }],
    exercises: [
      { id: 'e1', uid: 'ana', name: 'Baja y lenta', inhale: 4, hold: 0, exhale: 6, minutes: 3, note: 'Tumbada, con una mano en las costillas de abajo.' },
      { id: 'e2', uid: 'ana', name: 'Con pausa', inhale: 4, hold: 2, exhale: 6, minutes: 2, note: 'Sentada, hombros sueltos.' }],
  });
}
const edit = (fn) => { const d = trial(); const out = fn(d); save(d); return out; };
export async function trialAs(who) {
  me = who === 'clinic' ? { uid: 'clinic', name: 'Daniela', email: '', verified: true, clinic: true } : { uid: 'ana', name: 'Ana Ejemplo', email: 'ana@example.com', verified: true, clinic: false };
  edit(d => { d.session = me; });
}

// ---- Accounts
export async function register({ name, email, phone, password }) {
  email = email.trim().toLowerCase(); name = name.trim(); phone = phone.trim();
  if (!fb) {
    if (await isClinic(email)) return trialAs('clinic');
    if (trial().patients.some(p => p.email === email)) throw err('auth/email-already-in-use');
    const p = { uid: id(), name, email, phone };
    me = { uid: p.uid, name, email, verified: true, clinic: false };
    return edit(d => { d.patients.push(p); d.session = me; });
  }
  const { A, auth } = fb;
  const { user: u } = await A.createUserWithEmailAndPassword(auth, email, password);
  await A.updateProfile(u, { displayName: name });
  if (!(await isClinic(email))) await writePatient(u, { name, phone });
  await A.sendEmailVerification(u);
  await fromFirebase();
}
const writePatient = (u, { name, phone }) => fb.F.setDoc(fb.F.doc(fb.db, 'patients', u.uid), { name: name || u.email, email: u.email, phone: phone || '', consentAt: fb.F.serverTimestamp() });
export async function login(email, password) {
  email = email.trim().toLowerCase();
  if (!fb) {
    if (await isClinic(email)) return trialAs('clinic');
    const p = trial().patients.find(x => x.email === email);
    if (!p) throw err('auth/invalid-credential');
    me = { uid: p.uid, name: p.name, email, verified: true, clinic: false };
    return edit(d => { d.session = me; });
  }
  await fb.A.signInWithEmailAndPassword(fb.auth, email, password); await fromFirebase();
}
// Google accounts arrive with a confirmed email. Someone new has no patient record yet: the area asks them to finish it.
export async function google() {
  const p = new fb.A.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' });
  await fb.A.signInWithPopup(fb.auth, p); await fromFirebase();
}
export async function finish({ name, phone }) {
  await writePatient(fb.auth.currentUser, { name: name.trim(), phone: phone.trim() });
}
export async function recheck() { await fb.auth.currentUser.reload(); await fb.auth.currentUser.getIdToken(true); await fromFirebase(); return me.verified; }
export const resend = () => fb.A.sendEmailVerification(fb.auth.currentUser);
export const reset = async (email) => { if (fb) await fb.A.sendPasswordResetEmail(fb.auth, email.trim()); };
export async function logout() { if (fb) await fb.auth.signOut(); else edit(d => { d.session = null; }); me = null; }
export async function removeAccount(password) {
  const uid = me.uid;
  if (!fb) { edit(d => { d.patients = d.patients.filter(p => p.uid !== uid); d.appointments = d.appointments.filter(a => a.uid !== uid); d.exercises = d.exercises.filter(e => e.uid !== uid); d.session = null; }); me = null; return; }
  const { A, F, auth, db } = fb, u = auth.currentUser;
  if (me.google) await A.reauthenticateWithPopup(u, new A.GoogleAuthProvider());
  else await A.reauthenticateWithCredential(u, A.EmailAuthProvider.credential(u.email, password));
  // Free the hours in Daniela's calendar. If it doesn't answer, it clears them itself within the hour, but money has to be settled first.
  if (await agenda()) for (const a of await list('appointments', uid)) {
    if (a.status === 'pay') await callAgenda('release', { id: a.id });
    else if (booked(a.id) && a.status === 'confirmed' && a.start > Date.now()) await callAgenda('cancel', { id: a.id }).catch((e) => { if (a.paid) throw e; });
  }
  for (const kind of ['appointments', 'exercises']) for (const x of await list(kind, uid)) await F.deleteDoc(F.doc(db, kind, x.id));
  await F.deleteDoc(F.doc(db, 'patients', uid));
  await A.deleteUser(u); me = null;
}

// ---- Data. A patient's queries always carry their own uid; the rules refuse anything wider.
async function list(kind, uid) {
  if (!fb) return trial()[kind].filter(x => !uid || x.uid === uid);
  const { F, db } = fb, col = F.collection(db, kind);
  const qs = await F.getDocs(uid ? F.query(col, F.where('uid', '==', uid)) : col);
  return qs.docs.map(d => ({ id: d.id, ...d.data() }));
}
async function add(kind, data) {
  if (!fb) return edit(d => { d[kind].push({ id: id(), ...data }); });
  await fb.F.addDoc(fb.F.collection(fb.db, kind), { ...data, createdAt: fb.F.serverTimestamp() });
}
async function patch(kind, key, data) {
  if (!fb) return edit(d => { Object.assign(d[kind].find(x => (x.id || x.uid) === key), data); });
  await fb.F.updateDoc(fb.F.doc(fb.db, kind, key), data);
}
export const appointments = (uid) => list('appointments', uid);
export const exercises = (uid) => list('exercises', uid);
export async function patients() { return fb ? (await list('patients')).map(p => ({ uid: p.id, ...p })) : trial().patients; }
export async function patient(uid) {
  if (!fb) return trial().patients.find(p => p.uid === uid);
  const s = await fb.F.getDoc(fb.F.doc(fb.db, 'patients', uid));
  if (s.exists()) return { uid, ...s.data() };
  return null;
}
export const updatePatient = (uid, { name, phone }) => patch('patients', uid, { name, phone });
export const requestAppointment = (p, { type, prefDate, prefPart }) => add('appointments', { uid: p.uid, name: p.name, type, prefDate, prefPart, status: 'requested', at: null });
export async function giveAppointment(p, at, type, place, mail) {
  if (place) return callAgenda('give', { uid: p.uid, at, type, place, mail });
  await add('appointments', { uid: p.uid, name: p.name, type, prefDate: at.slice(0, 10), prefPart: 'any', status: 'confirmed', at });
}
export async function confirmAppointment(a, at, place, mail) {
  if (!place) return patch('appointments', a.id, { status: 'confirmed', at });
  await callAgenda('give', { uid: a.uid, at, type: a.type, place, mail }); await fb.F.deleteDoc(fb.F.doc(fb.db, 'appointments', a.id));
}
export const cancelAppointment = (key) => booked(key) ? callAgenda('cancel', { id: key }) : patch('appointments', key, { status: 'cancelled' });

// ---- Booking. Working hours live in settings/agenda; the booking program in Daniela's Google account (google/Code.gs)
// works out what is free, books it in her calendar and writes the appointment.
const booked = (key) => /^btm/.test(key);
export const AGENDA = { open: false, online: true, clinic: false, address: '', first: 60, follow: 30, priceFirst: 50, priceFollow: 30, pay: false, refund: 24, gap: 15, notice: 12, horizon: 60, off: [], url: '', uid: '',
  hours: { 1: ['09:00-14:00'], 2: ['09:00-14:00'], 3: ['09:00-14:00'], 4: ['09:00-14:00'], 5: ['09:00-14:00'], 6: [], 7: [] } };
export async function agenda() {
  if (!fb) return null;
  try { const s = await fb.F.getDoc(fb.F.doc(fb.db, 'settings', 'agenda')); return s.exists() ? s.data() : null; }
  catch (e) { if (e.code === 'permission-denied') return null; throw e; }        // rules from before booking existed
}
export async function saveAgenda(data) {
  try { await fb.F.setDoc(fb.F.doc(fb.db, 'settings', 'agenda'), { ...AGENDA, ...await agenda(), ...data }); }
  catch (e) { throw e.code === 'permission-denied' ? err('agenda/rules') : e; }
}
export async function callAgenda(action, data = {}, url) {
  url ||= (await agenda())?.url; if (!url) throw err('agenda/closed');
  let r;
  // Sent as plain text on purpose: Google's scripts can't answer the extra permission request a browser makes for JSON.
  try { r = await (await fetch(url, { method: 'POST', body: JSON.stringify({ action, lang, zone: HERE, token: await fb.auth.currentUser.getIdToken(), ...data }), signal: AbortSignal.timeout(60000) })).json(); }
  catch (e) { console.error(e); throw err('agenda/offline'); }
  if (!r.ok) throw err(r.code);
  return r;
}
export async function linkAgenda(link) {
  const key = link.match(/script\.google\.com\/.*\/s\/([\w-]{20,})/)?.[1]; if (!key) throw err('agenda/link');
  const url = `https://script.google.com/macros/s/${key}/exec`, { uid } = await callAgenda('hello', { token: '' }, url);
  await saveAgenda({ url, uid });
}
export const addExercise = (uid, e) => add('exercises', { uid, ...e });
// Daniela's list of videos: exercises that belong to nobody. The rules let only her read them, and no account can have this uid.
const LIBRARY = 'library';
export const videos = async () => (await list('exercises', LIBRARY)).sort((a, b) => a.name.localeCompare(b.name));
export const addVideo = (v) => add('exercises', { uid: LIBRARY, ...v });
export async function removeExercise(key) {
  if (!fb) return edit(d => { d.exercises = d.exercises.filter(x => x.id !== key); });
  await fb.F.deleteDoc(fb.F.doc(fb.db, 'exercises', key));
}
