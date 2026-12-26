# Linking the site to Daniela's Google Calendar

1. **Rules.** Firebase console > Firestore Database > Rules: replace everything with `firebase/firestore.rules` (with Daniela's sign-in email in place of `CLINIC_EMAIL`) and press Publish.
2. **Program.** Signed in as the @breathetomove.com account, open script.google.com > New project. Replace everything in the editor with `google/Code.gs`.
3. **Calendar service.** Left side, Services > + > Google Calendar API > Add. Save.
4. **Run it once.** Choose `setup` in the bar at the top and press Run. Accept the permissions. The log should end with "Ready".
5. **Publish it.** Deploy > New deployment > gear > Web app. Execute as: Me. Who has access: Anyone. Deploy, and copy the web app link ending in `/exec`.
6. **Link it.** On the site, sign in as Daniela > Horario > Google Calendar: paste the link and press Conectar. It should say which calendar it is linked to.
7. **Hours.** Set the hours, add holidays under Días libres, tick "Dejar que los pacientes reserven solos" and save.

Good to know: only events marked "Busy" block an hour. All-day events are often "Free" in Google Calendar.

## After changing Code.gs
Paste it over the old one, save, run `setup` again (it may ask for a new permission), then Deploy > Manage deployments > pencil > Version: New version > Deploy. The link stays the same. A "New deployment" would give a different link.

## Her other calendar
In Google Calendar with the other account: Settings > that calendar > Share with specific people > the @breathetomove.com address, "See only free/busy". Then write its address on the site under Horario > Google Calendar.

## Payments
1. Stripe Dashboard, in a sandbox / test mode: Developers > API keys > copy the **secret key** (`sk_test_...`).
2. In the script: Project Settings (gear) > Script Properties > Add script property. Name `STRIPE_KEY`, value the key. Save. It never goes in the code, the site or a chat.
3. On the site: Horario > Precios y pago: check the prices, tick "Cobrar las videoconsultas al reservar", save.
4. Going live: activate the Stripe account, switch on Bizum under payment methods, and replace `STRIPE_KEY` with the `sk_live_...` key. Cancel or finish test bookings first: a test payment can't be refunded with the live key.

