// Form pieces and messages shared by the account screens.
import { h, t } from './dom.js';

export function explain(e) {
  const m = {
    'auth/invalid-credential': t('El correo o la contraseña no coinciden. Revísalos o crea una cuenta.', 'That email and password don’t match. Check them or create an account.'),
    'auth/email-already-in-use': t('Ya hay una cuenta con ese correo. Entra con ella.', 'There is already an account with that email. Sign in with it.'),
    'auth/invalid-email': t('Revisa el correo: le falta algo.', 'Check the email address: something is missing.'),
    'auth/weak-password': t('Elige una contraseña más larga.', 'Choose a longer password.'),
    'auth/too-many-requests': t('Demasiados intentos. Espera unos minutos y vuelve a probar.', 'Too many attempts. Wait a few minutes and try again.'),
    'auth/popup-blocked': t('El navegador ha bloqueado la ventana de Google. Permite las ventanas emergentes y vuelve a probar.', 'Your browser blocked the Google window. Allow pop-ups and try again.'),
    'auth/user-mismatch': t('Elige la misma cuenta de Google con la que has entrado.', 'Choose the same Google account you signed in with.'),
    'agenda/taken': t('Esa hora ya no está libre. Elige otra.', 'That time is no longer free. Choose another.'),
    'agenda/many': t('Ya tienes tres citas reservadas. Cuando pase una podrás reservar otra.', 'You already have three appointments booked. Once one has passed you can book another.'),
    'agenda/closed': t('Ahora mismo no se puede reservar. Escribe a Daniela y lo veis.', 'Booking is closed right now. Write to Daniela and she will arrange it.'),
    'agenda/gone': t('Esa cita ya no está en la agenda. Recarga la página.', 'That appointment is no longer in the calendar. Reload the page.'),
    'agenda/past': t('Elige un día y una hora que no hayan pasado.', 'Choose a day and time still to come.'),
    'agenda/wait': t('La agenda está ocupada con otra reserva. Prueba otra vez en unos segundos.', 'The calendar is busy with another booking. Try again in a few seconds.'),
    'agenda/signin': t('Tu sesión ha caducado. Sal y vuelve a entrar.', 'Your session has expired. Sign out and sign in again.'),
    'agenda/error': t('La agenda ha tenido un problema. Recarga la página para ver cómo están tus citas.', 'The calendar had a problem. Reload the page to see how your appointments stand.'),
    'agenda/link': t('Ese enlace no es el de la aplicación web. Copia el que termina en /exec.', 'That isn’t the web app link. Copy the one ending in /exec.'),
    'agenda/rules': t('Firebase no ha dejado guardar. Publica primero las reglas nuevas de Firestore.', 'Firebase refused to save. Publish the new Firestore rules first.'),
    'agenda/pay': t('El sistema de pago no ha respondido bien. Prueba otra vez en un momento.', 'The payment system had a problem. Try again in a moment.'),
    'agenda/late': t('Falta muy poco para la cita y ya no se puede cambiar aquí. Escribe a Daniela.', 'It is too close to the appointment to change it here. Write to Daniela.'),
    'agenda/shared': t('La agenda no puede leer uno de los calendarios. Si eres Daniela, compártelo con la cuenta de @breathetomove.com y vuelve a guardarlo.', 'The program can’t read one of the calendars. If you are Daniela, share it with the @breathetomove.com account and save it again.'),
    'agenda/offline': t('La agenda no contesta. Recarga la página para ver cómo están tus citas antes de repetir.', 'The calendar isn’t answering. Reload the page to see how your appointments stand before trying again.'),
    'video/link': t('Hay una línea sin un enlace de vídeo de YouTube. Copia el enlace con el botón Compartir del vídeo.', 'One of the lines has no YouTube video link. Copy the link from the video’s Share button.'),
    'video/list': t('Ese enlace es de una lista entera. Pega el enlace de cada vídeo.', 'That link is for a whole playlist. Paste the link of each video.'),
    'video/name': t('No hemos podido leer el nombre de un vídeo. Escríbelo delante del enlace.', 'We couldn’t read the name of one of the videos. Write it before the link.'),
    'auth/network-request-failed': t('No hay conexión. Revisa tu internet y vuelve a probar.', 'No connection. Check your internet and try again.'),
  };
  m['auth/wrong-password'] = m['auth/user-not-found'] = m['auth/invalid-credential'];
  if (!m[e.code]) console.error(e);
  return m[e.code] || t('No se ha podido completar. Recarga la página y vuelve a probar.', 'That didn’t go through. Reload the page and try again.');
}
export const field = (label, props, hint) => h('label.f', label, hint && h('small', hint), h('input', props));
export const select = (label, name, options, value) => h('label.f', label, h('select', { name }, options.map(([v, text]) => h('option', { value: v, selected: v === value }, text))));
// A form whose button is locked while it works, and whose errors appear above that button.
export function form(kids, button, submit) {
  const msg = h('p.msg', { role: 'alert' }), btn = h('button.btn', { type: 'submit' }, button);
  return h('form', { onsubmit: async (e) => {
    e.preventDefault(); if (btn.disabled) return; btn.disabled = true; msg.textContent = '';
    try { await submit(Object.fromEntries(new FormData(e.target)), msg); } catch (x) { msg.classList.remove('ok'); msg.textContent = explain(x); }
    btn.disabled = false;
  } }, kids, msg, h('div', btn));
}
// Destructive or final actions ask once, in place.
export function ask(label, question, yes, action) {
  const box = h('span.acts.tight');
  const reset = () => box.replaceChildren(h('button.link', { type: 'button', onclick: () => {
    const go = h('button.btn.small', { type: 'button', onclick: async () => { go.disabled = true; try { await action(); } catch (x) { box.replaceChildren(h('span.msg', explain(x))); } } }, yes);
    box.replaceChildren(h('span', question), go, h('button.link', { type: 'button', onclick: reset }, t('No', 'No'))); go.focus();
  } }, label));
  reset(); return box;
}
