# Breathe to Move, the clinic of Daniela Dvorska

Public site plus accounts for patients and for Daniela. Static files, no build step, made for GitHub Pages (same approach as Cinema and Tenerife).

- `index.html`: all public text, Spanish in the page and English in `data-en`.
- `img/logo.png`: the logo, scaled from the original and otherwise untouched. Keep it on white or very pale grounds. Site colours are its colours (top of `css/site.css` and `js/ribs.js`).
- `img/daniela-*.jpg`: Daniela’s own photos, cropped and reduced from the originals. When one changes, raise the `?v=` after its name in `index.html`.
- `js/lungs.js`, `js/lungview.js`, `js/lungdata.js`: the section on where the lungs are, and the comparison between breathing with the diaphragm and only pushing the belly out. `lungdata.js` comes from the same source as `ribdata.js` and has the same licence.
- `js/bodymap.js`: the figure that joins breathing with the rest of the body. Its pictures, `img/telo-1.webp` (body, spine and pelvis), `telo-2.webp` (liver and stomach), `telo-3.webp` (front of the diaphragm, fixed to the xiphoid and the rib arch), `telo-4.webp` (heart and the five lobes, in front of the dome), `telo-5.webp` (ribs), `telo-6.webp` (pelvic floor) and `telo-7.webp` (the pubic bones in front of it), are rendered from BodyParts3D, © The Database Center for Life Science, and keep its licence, CC BY-SA 2.1 JP. The video call drawing uses them too.
- `js/ribdata.js`: the shape of a real rib cage, traced from BodyParts3D (© The Database Center for Life Science, CC BY-SA 2.1 Japan). That file keeps the same licence, and the credit in the footer has to stay.
- `js/ribs.js`: the breathing ribcage in 3D. `js/orbit.js`: turning it by drag or view buttons. `js/home.js`: the hero and the breathing patterns. `js/patterns.js`: how each pattern moves, after Boulding et al. 2016; the sources are listed on the page.
- `js/area.js`: sign-in, patient space, Daniela's space. `js/backend.js`: accounts and data.
- `js/video.js`: exercise videos, played from YouTube only once someone presses play. Daniela's list is kept in `exercises` with the uid `library`.
- `js/agenda.js`: booking for patients and the hours page for Daniela. `js/ui.js`: form pieces both use.
- `js/sk.js`: every Slovak text, looked up by its English one. `python3 tools/slovak.py` lists what is missing.
- Payments: video calls are paid on Stripe's page when booking (`google/Code.gs`, "Payments"). The secret key lives only in the script's properties as `STRIPE_KEY`; `sk_test_` means test mode, `sk_live_` means real money.
- `google/Code.gs`: the booking program. It runs in Daniela's Google account (Apps Script), reads her calendar, books, and keeps the site and the calendar the same. After changing it, paste it there again and deploy a new version of the same deployment, so the link stays valid. `google/SETUP.md` has the setup.
- `data/config.json`: `firebase: null` runs the trial version (invented patients, saved in the browser). Put the Firebase web config there to go live. `clinic` is a salted hash of Daniela's sign-in email; it only picks which screens to show.
- `firebase/firestore.rules`: who can read and write what, enforced by the server. Replace `CLINIC_EMAIL` when pasting them into the console.

Before every commit: `python3 tools/stamp.py`.

Going live: Firebase project in an EU region, email/password and Google sign-in on, `vilamiu.github.io` in the authorised domains, rules pasted, config added, one real test with two accounts, privacy page completed, then remove the `noindex` line in `index.html`.
