// Accounts and data. With a Firebase config in data/config.json, sign-in is Firebase Authentication and data lives in
// Firestore, where firebase/firestore.rules decide who reads what. Without one, the site runs as a trial: invented
// patients, saved only in this browser, and passwords are never stored.
import { store, dayStr } from './dom.js';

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
export const giveAppointment = (p, at, type) => add('appointments', { uid: p.uid, name: p.name, type, prefDate: at.slice(0, 10), prefPart: 'any', status: 'confirmed', at });
export const confirmAppointment = (key, at) => patch('appointments', key, { status: 'confirmed', at });
export const cancelAppointment = (key) => patch('appointments', key, { status: 'cancelled' });
export const addExercise = (uid, e) => add('exercises', { uid, ...e });
export async function removeExercise(key) {
  if (!fb) return edit(d => { d.exercises = d.exercises.filter(x => x.id !== key); });
  await fb.F.deleteDoc(fb.F.doc(fb.db, 'exercises', key));
}
