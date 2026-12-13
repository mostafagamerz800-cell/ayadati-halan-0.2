# What needs his decision or his money

Nothing in this list has been done. Everything else in `AUDIT-FIXES.md` is code and tests.

## 1. Deploying the new rules (his go-ahead, then one command)

`firestore.rules` replaces the revision live in the console since 2 Dec 2026. Deploying it is a
single command, but it changes what the live project allows, and it breaks the legacy app that
GitHub Pages serves today:

- the legacy build reads `clinics/{id}/{any}` for any signed-in user, which the new rules refuse;
- it writes a `users/{uid}` profile at signup, which the new rules reserve for an admin.

So deploying rules and retiring the legacy routes are one step, not two. Two safe orders:

1. Publish the pilot as the site, then deploy the rules (recommended).
2. Deploy the rules first and accept that the legacy pages stop working.

Before deploying, create two documents in the console: `admins/{his uid}` and, only if a
notification worker is added later, `serviceAccounts/{uid}`. Without `admins/{uid}` no account is
an admin and the approval screen is unreachable.

## 2. Anything that costs money (deferred by him until before launch)

- **Backups and restore**: scheduled Firestore exports need the Blaze plan. On the free plan the
  database has 1 GiB of storage, 50,000 reads, 20,000 writes and 20,000 deletes per day, and no
  export, no point-in-time recovery, no budget alert.
- **Cloud Functions**: notification sends, retention/erase jobs, admin read logging and the
  server-side checks that stop a scripted client all need Functions, which need Blaze.
- **Staging project**: a second project is free while it stays inside the free quota, but it is a
  second place to keep rules and indexes in sync. It is the cheapest item on this list and the one
  that prevents "one mistake deploys to production".
- **Error and budget alerts**: budget alerts are free to configure; error reporting needs nothing
  beyond the console. Both are his console actions.

## 3. Free, but only he can do it in the console

- **App Check** with reCAPTCHA v3 (free): register the web app, then enforcement for Firestore.
  The code change is small once the site key exists.
- **Deleting the two test accounts** (`asdasdasa@gmail.com`, `djjddj@gmail.com`) and the
  `alerts@ayadati.app` service account, or scoping the latter. Under the new rules it has no
  access at all, so deleting it is cleanup rather than security.
- **The second Firebase project** the non-pilot build points at (`calm-plate-hkm2h`): decide
  whether it still exists and whether anything writes to it.

## 4. Decisions the code cannot make

- The two single-clinic labels and the clinic-request wording.
- Whether a doctor may see a patient's phone at all (today: no, reception only).
- Whether a patient may cancel up to the appointment time or with a cutoff (today: any time before
  the slot).
