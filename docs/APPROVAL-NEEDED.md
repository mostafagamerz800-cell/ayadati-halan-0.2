# What needs his decision or his money

Nothing in this list has been done. Everything else in `AUDIT-FIXES.md` is code and tests.

## 1. Deploying the new rules (his go-ahead, then one command)

`firestore.rules` replaces the revision live in the console since 2 Dec 2026. Deploying it is a
single command, but it changes what the live project allows, and the legacy app that GitHub Pages
serves today does not fit it:

- the legacy build reads `clinics/{id}/{any}` for any signed-in user, which the new rules refuse;
- it keeps clinic data in a shape the new rules do not accept, so its writes would be refused even
  where its reads are allowed.

So deploying rules and publishing the pilot as the site are one step, not two. Two safe orders:

1. Publish the pilot as the site, then deploy the rules (recommended).
2. Deploy the rules first and accept that the legacy pages stop working.

Before deploying, create `admins/{his uid}` in the console if the legacy approval screen is still
wanted. Without it no account is an admin and `#/admin` is unreachable. New clinics do not need
that screen: a doctor signs up and works immediately, and the public listing only needs a
confirmed email.

## 2. One decision the rules cannot make

An admin account can read every clinic's bookings, and every patient phone number, without being
staff of that clinic. That is item 1 in `AUDIT-FIXES.md`: it is one account rather than a blanket
read, but the effect for a patient is the same. The options are: leave it (an admin is trusted and
audited), split admin into roles so oversight does not include patient contact data, or take the
phone number out of the admin path entirely and give it only to the clinic's own reception. Each
is a different amount of work, and none of them is a rule tweak.

## 3. Anything that costs money (deferred by him until before launch)

- **Backups and restore**: scheduled Firestore exports need Blaze. On the free plan there is no
  export, no point-in-time recovery and no budget alert.
- **Cloud Functions**: notification sends, retention/erase jobs and the server-side checks that
  stop a scripted client all need Functions, which need Blaze.
- **Staging project**: free while it stays inside the free quota, but a second place to keep rules
  and indexes in sync. The cheapest item here.
- **Error and budget alerts**: budget alerts are free to configure; error reporting needs nothing
  beyond the console. Both are his console actions.

## 4. Free, but only he can do it in the console

- **App Check** with reCAPTCHA v3 (free): register the web app, then enforcement for Firestore.
  The code change is small once the site key exists.
- **Deleting the two test accounts** (`asdasdasa@gmail.com`, `djjddj@gmail.com`) and the
  `alerts@ayadati.app` service account, or scoping the latter. Under the new rules it has no
  access at all, so deleting it is cleanup rather than security.
- **The second Firebase project** the non-pilot build points at (`calm-plate-hkm2h`): decide
  whether it still exists and whether anything writes to it.

## 5. Product decisions the code cannot make

- Whether a doctor may see a patient's phone at all (today: no, reception only).
- Whether a patient may cancel up to the appointment time or with a cutoff (today: any time before
  the slot).
- How many future appointments one account may hold. There is no cap today, so one account can
  take a whole clinic's calendar. A cap needs a per-account counter document written in the same
  batch, which is a data-model change, not a rule tweak.
- Whether the public clinic page should be built from the clinic document or keep the static
  content it has now. The directory screen is the piece that decides this.
