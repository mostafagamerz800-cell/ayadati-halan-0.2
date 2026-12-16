# Audit fixes: what is done, half done, and not started

Branch `audit-fixes`. This file is the audit list; the state of each item below was re-checked
against the **live** preview and the **live** rules on 15 Dec 2026, and the rows say so where it
matters. The preview is at https://mostafagamerz800-cell.github.io/ayadati-preview/ and its rules
are deployed to project `calm-plate-hkm2h`.

Tests today: `qa/pilot/test-rules-v3.mjs` (94 assertions), `qa/pilot/probe-rules-gaps.mjs`
(35 assertions, the invariants the rules must not break), `qa/pilot/test-audit-flow.mjs`
(30 browser checks). The browser flow has **not** been re-run since the rules changes of
14 Dec 2026; the rules and probe suites and `tsc --noEmit` have. `qa/pilot/probe-thread-rules.mjs`
was updated for the booking gate on conversations but could not be run here: the Firestore
emulator needs JDK 21 and this machine has Java 11, so the gate was proved with live REST probes
and the app walk `qa/pilot/walk-chat-booking.mjs` instead.

## Blocking real patient data

| # | Item | Status | Where |
|---|------|--------|-------|
| 1 | Two accounts can read every clinic | **Closed for the service accounts, proved on the live rules (15 Dec 2026).** A service account (`serviceAccounts/{uid}`) can no longer read any clinic document, any booking, or any patient contact card: all refused with 403; it can only touch the `alerts` queue. What remains is the admin role, which is a document rather than a hardcoded uid and can read across clinics by design; that is the owner's decision to keep or remove. | `firestore.rules` |
| 2 | Nobody can tell who changed a booking | **Done, re-proved on the live rules (15 Dec 2026).** `lastActor` is the caller, every change appends an append-only history entry in the same write, and the entry's `from` and role are checked against the booking and the membership instead of the payload. A status change written without its history entry is refused (403). The examined stamp added for ratings is written in the same batch and attributed the same way. | `firestore.rules`, `pilotBackend.ts` |
| 3 | Nothing can be deleted, archived or exported | Not started. Needs a Cloud Function plus Blaze. | parked |
| 4 | No backups, no staging, no alerting | Not started. Money and console work. | parked |
| 5 | Nothing stops a scripted client | Not started. App Check with reCAPTCHA v3 is free but has to be enabled in the console and wired into the build. | parked |
| 6 | Patient details plain text and clinic-wide | Done for phone numbers: `bookings/{id}/private/contact`, reception and the patient only, never listable, never the doctor. A mistyped number can now be corrected by the patient or reception. The name stays on the booking because the queue shows it. | `firestore.rules`, `SecurePortals.tsx` |
| 7 | A real phone number cannot book | Done. Real Egyptian mobiles, normalised to +201xxxxxxxxx, checked in the app and in the rules. | rules + `pilotBackend.ts` |
| 7b | The chat button's "only if you booked here" gate was on the screen, not in the rules | **Closed, proved on the live rules (15 Dec 2026).** A signed-in patient with no booking at a clinic could open a conversation there and post messages straight through the API: both returned 200 before the fix. A thread now has to name the booking it grows out of (`bookedVia`), and the rules check that booking exists at that clinic and belongs to that patient; a message also needs a conversation that carries such a booking. Probed live after the change: opening a conversation with no booking, naming someone else's booking, naming a missing one, posting into a conversation that never existed, posting into an old conversation with no booking behind it, and re-pointing a thread at another booking are all 403. A patient who did book still opens the conversation and sends (walked in the app), and a clinic's price notice to a booked patient still sends. | `firestore.rules`, `threads.ts`, `qa/pilot/probe-thread-rules.mjs`, `qa/pilot/walk-chat-booking.mjs` |

## Before publishing to real clinics

| # | Item | Status |
|---|------|--------|
| 8 | One clinic is hardcoded | Half done. The clinic resolves per account and per `?clinic=` link; the patient-facing copy and the default pilot clinic remain. |
| 9 | Clinic content lives in code | Half done. `clinics/{c}/content` exists in the rules with public read and owner write; the owner now has a profile screen (`#/clinic/profile`) for name, doctor, specialty, address, map link, mobile and hours, but the public page still reads `clinic.config.ts`. |
| 10 | A patient cannot find a clinic | Half done. `clinicDirectory` is public, carries the address, map link and specialty, and `listDirectory()` reads it; the directory screen still renders the demo tenants, so real clinics are not listed there yet. |
| 11 | Nothing is ever sent to anyone | Not started, and it is the one that costs money. The PII-free `alerts` queue is in place. |
| 12 | No password reset and no verified email | Done. |
| 13 | A patient cannot cancel | Done, with the slot released in the same write and the change attributed. |
| 14 | There is no appointment time | Done. Slot documents, a picker, and a batch write that makes a double booking impossible: a slot can only be released when its booking ends in the same write, and a slot document carries no account id. |
| 15 | Admin work is console work | Done for the legacy path. `#/admin` lists pending clinics and approves one. New clinics do not need it: a doctor signs up and works immediately, and the public listing only needs a confirmed email. |
| 16 | A doctor has to type their title | Done. The name is stored without د / Dr / Doctor and the prefix is added only when it is shown, in every screen, the WhatsApp templates and the fact sheet. The rules refuse a stored title. |
| 17 | A suspended clinic stays visible | Done. A clinic that is not active cannot keep a directory entry; the app deletes the listing in the same write. |

## Devices and what signup loses

| # | Item | Status |
|---|------|--------|
| 18 | What a visitor records before signup is thrown away | Done on one device; it does not follow the person to another device. |
| 19 | Device-local data that looks like account data | Partly done: the notification feed moved off localStorage on 15 Dec 2026 and now lives at `users/{uid}/notices` (rules: only that account reads, writes or clears it), so the bell follows the person to another device. Proved by signing in on a fresh browser with empty device storage and seeing the unread badge. Still on the device: billing numbers, reminder templates and the demo queue. |
| 20 | Two devices on one clinic is safe, but expensive | Not started. The subscription still watches the whole clinic collection. |
| 20b | Unhandled exceptions across the screens | **First pass done (16 Dec 2026).** `qa/pilot/audit-page-errors.mjs` signs in as a patient and as the owner and opens every screen each can reach (11 routes each), recording uncaught exceptions, console errors and failed requests. First run found one: a patient opening `#/clinic/profile` by URL fired a read of the clinic document they are not allowed to read, and the rejection was unhandled. Fixed with a route guard (the screen now says it belongs to the clinic account) plus a caught load failure inside the screen. Re-run on the pushed build: 0 findings on 22 screen visits. A second pass, `qa/pilot/audit-staff-clicks.mjs`, then drove the staff side by clicks at desktop width with the same capture: the queue and its doctor filter, the visit-state buttons, the dashboard tiles and rows, opening a patient conversation and sending as the clinic, the notices screen, the settings links, the clinic settings form, and the sign-out path through the confirmation bar. It found one more: signing out threw an uncaught "Missing or insufficient permissions." because the review banner read the clinic document and the read was still in flight when the session ended, with no catch on that promise. Fixed by catching it (the banner stays away when it cannot load). Re-run: 0 findings, and the clinic message and the sign-out both complete. What neither pass covers: submitting the clinic settings form, the receptionist role (there is no receptionist account in the test set), and a live two-device race. |
| 21 | Phone layouts are untested for the staff portals | Partly done. The clinic profile screen and the signup form are checked at 390 and 1280; the staff portals are still desktop-only. |

## Before 100,000 users

| # | Item | Status |
|---|------|--------|
| 22 | Reads grow with history | Not started. |
| 23 | The rules do the queue work | Unchanged, and attribution adds a few document reads per write. Rule `get()` calls are billed as reads, so this needs measuring before clinics are onboarded. |
| 24 | One counter document per clinic | Not started. |
| 25 | No indexes, no CI, no observability | Half done: `firestore.indexes.json` exists, and the typecheck plus the rules tests are run by hand before each push. The CI workflow was removed from the repo on 15 Dec 2026: the backup remote refuses any push that contains a workflow file without `workflow` scope, so a repo with CI in it could not be backed up at all. No monitoring or error reporting. |
| 26 | Legacy weight and a second project | Not started. |

## At millions

| # | Item | Status |
|---|------|--------|
| 27 | One database, one region | Not started. Needs a decision, not code. |
| 28 | Cost per clinic is not measured | Not started. |
| 29 | Operations is one person | Not started. The outage plan is the first draft of the runbook, and its recovery steps are marked unproven there. |
