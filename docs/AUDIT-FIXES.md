# Audit fixes: what is done, half done, and not started

Branch `audit-fixes`. Nothing here is pushed, deployed or live. Rules are tested against the
Firestore emulator; the app flow is tested end to end in a browser against the emulator.

Tests: `qa/pilot/test-rules-v3.mjs` (50 assertions) and `qa/pilot/test-audit-flow.mjs`
(22 checks: real slot booking, contact privacy, attribution, patient cancel, admin approval).

## Blocking real patient data

| # | Item | Status | Where |
|---|------|--------|-------|
| 1 | Two accounts can read every clinic | Done in rules. No blanket admin read; admin is a document and every admin read is granted per collection; the alerts account only sees a PII-free queue. | `firestore.rules` |
| 2 | Nobody can tell who changed a booking | Done. `lastActor` is forced to the caller and every change appends an append-only history entry in the same write. | `firestore.rules`, `pilotBackend.ts` |
| 3 | Nothing can be deleted, archived or exported | Not started. Needs a Cloud Function plus Blaze. | parked |
| 4 | No backups, no staging, no alerting | Not started. Money and console work. | parked |
| 5 | Nothing stops a scripted client | Not started. App Check with reCAPTCHA v3 is free but has to be enabled in the console and the key wired into the build; that is his action plus a code change. | parked |
| 6 | Patient details plain text and clinic-wide | Done for phone numbers: they moved to `bookings/{id}/private/contact`, readable by reception and the patient, never listable, never by the doctor. The name stays on the booking because the queue shows it. | `firestore.rules`, `SecurePortals.tsx` |
| 7 | A real phone number cannot book | Done. Real Egyptian mobiles are accepted and normalised to +201xxxxxxxxx; the synthetic pattern is gone. | rules + `pilotBackend.ts` |

## Before publishing to real clinics

| # | Item | Status |
|---|------|--------|
| 8 | One clinic is hardcoded | Half done. The clinic resolves per account and per `?clinic=` link; the patient-facing copy and the default pilot clinic remain. |
| 9 | Clinic content lives in code | Half done. A `clinics/{c}/content` collection with public read and owner write exists in the rules; there is no editor UI yet and the legacy page still reads `clinic.config.ts`. |
| 10 | A patient cannot find a clinic | Half done. `clinicDirectory` is public, written by the admin approval, and `listDirectory()` reads it; there is no directory screen yet. |
| 11 | Nothing is ever sent to anyone | Not started, and it is the one that costs money. The PII-free `alerts` queue is in place so the worker has something to read. |
| 12 | No password reset and no verified email | Done. Reset link on the sign-in screen, verification mail on signup. |
| 13 | A patient cannot cancel | Done, with the slot released and the change attributed. |
| 14 | There is no appointment time | Done. Slot documents, a picker in the booking form, and a batch write that makes a double booking impossible. |
| 15 | Admin work is console work | Done. `#/admin` lists pending clinics and approves one: clinic active, owner becomes doctor, pointer written, directory entry published. |

## Devices and what signup loses

| # | Item | Status |
|---|------|--------|
| 16 | What a visitor records before signup is thrown away | Done on one device: the draft is saved locally and restored after the sign-in round trip. It still does not follow the person to another device. |
| 17 | Device-local data that looks like account data | Not started. Billing numbers, reminder templates and the demo queue are still in localStorage. |
| 18 | Two devices on one clinic is safe, but expensive | Not started. The subscription still watches the whole clinic collection. |
| 19 | Phone layouts are untested for the staff portals | Not done. Only the patient flow was exercised, at desktop width. |

## Before 100,000 users

| # | Item | Status |
|---|------|--------|
| 20 | Reads grow with history | Not started. |
| 21 | The rules do the queue work | Unchanged, and the new attribution adds a couple of document reads per write. Worth measuring before scaling. |
| 22 | One counter document per clinic | Not started. |
| 23 | No indexes, no CI, no observability | Half done: `firestore.indexes.json` and a CI workflow that typechecks and runs the rules tests. No monitoring or error reporting. |
| 24 | Legacy weight and a second project | Not started. |

## At millions

| # | Item | Status |
|---|------|--------|
| 25 | One database, one region | Not started. Needs a decision, not code. |
| 26 | Cost per clinic is not measured | Not started. |
| 27 | Operations is one person | Not started. The outage plan is the first draft of the runbook. |
