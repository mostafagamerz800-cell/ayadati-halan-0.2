# Outage and recovery plan

What the app does when something breaks, what the people on each side see, and what recovery
looks like. Written against the code as it is today, not as it should be.

## The pieces and who owns them

| Piece | Where it lives | What breaks if it goes |
|-------|----------------|------------------------|
| The app itself | GitHub Pages, one static HTML file | Nobody can open the site at all |
| Data, sign-in, rules | Firebase (Firestore + Auth) in project `calm-plate-hkm2h`, database `ai-studio-remixremixayadat-…` | The app opens, but nothing loads or saves |
| Sign-in tokens | Firebase Auth | A signed-in session keeps working until its token expires (about an hour), then reads and writes fail |
| The single-file build | `/tmp/pub` → `mostafagamerz800-cell/ayadati-preview` (Pages from `main`) | Rollback is a `git revert` and a push; Pages republishes in under a minute |

## What people see today

**Site down (Pages unreachable).** The browser shows its own error page. Nothing of ours runs,
so there is no in-app message. Recovery is the Pages deploy itself.

**Data layer unreachable, app loaded (Firebase down, network cut, or DNS).**

- *Sign-in check:* the app shows the loading screen with the logo and "بنجهّز حسابك...". It does
  not invent a session. With no connection the session check fails and the person is shown the
  landing page or an error, not a broken portal.
- *Reads:* whatever was already loaded stays on screen (the queue, the last directory list).
  A screen that needs fresh data shows its loading state, then either its error line or an
  honest empty state. The directory now says "مفيش عيادات ظاهرة دلوقتي. لو الإنترنت عندك شغال،
  حدّث الصفحة وجرّب تاني." instead of claiming no clinic has published.
- *Writes:* a device that knows it is offline is refused immediately with "مفيش اتصال بالإنترنت.
  الحركة مش محفوظة، جرّب تاني لما الاتصال يرجع." A network that accepts the connection and then
  never answers is cut off after 12 seconds with "الطلب مش وصلك للسيرفر. التغيير مش محفوظ…". The
  message appears in the app's own error line, and the button stops spinning.
- *What is never claimed:* the app does not say "saved" before the write lands. Every screen that
  writes waits for the result.

**Session lost mid-use (token expired, account signed out elsewhere).** The next read or write is
refused; the app returns to the landing page on the next session check. Nothing is half-written:
each booking write is one batch, and each visit change is one batch with its history entry.

**A rule deploy goes wrong.** The last deploy is a ruleset release; the Firebase console keeps
every previous ruleset, so the fix is to re-release the last good one. This happened once during
the pilot (an expired admin token made a deploy fail silently while the build shipped) and the
lesson is now in the deploy script: it prints the ruleset id it released, and the deploy is only
counted when that id appears.

## Recovery, in order

1. **Confirm the failure, not the report.** Open the live URL, then the Firebase console's
   Firestore usage. A 404 on the site is Pages; a page that loads with empty data is Firebase.
2. **Roll back the app if the failure arrived with a deploy.** `git revert` the last commit in
   `/tmp/pub`, push, and poll the live file size until it matches the reverted build.
3. **Roll back the rules if the failure arrived with a rules deploy.** Release the previous
   ruleset from the console, then re-run `/tmp/rules-deploy-ours.py` so the local file and the
   live ruleset agree again.
4. **Data.** Firestore is the source of truth and the app keeps no server state of its own. A
   reload after the outage restores every screen. There are no backups today (item 4 below), so
   a deleted document is gone.
5. **Tell the people who were mid-action.** Anyone whose write was refused saw the message; they
   should redo the action once. Nothing needs to be reconciled by hand, because a refused write
   wrote nothing.

## What is not covered yet, honestly

1. **No alerting.** Nobody is told when the site or the database goes down; the first signal is a
   person saying "it does not work".
2. **No backups and no staging.** There is one project and one database. A bad write or a bad
   migration cannot be undone from a copy. This is money and console work (Blaze), parked.
   The free workaround was tried on 15 Dec 2026 and is not enough: walking every collection and
   subcollection through the REST API to write a JSON copy (`/tmp/export-db.py`) did not get
   through the `clinics` collection in 100 seconds, because each clinic, booking, thread and
   history entry is its own listing call. It is fine for pulling one clinic by hand; it is not a
   backup. The real answer is `gcloud firestore export` on a schedule, or a scheduled Cloud
   Function, and both need Blaze.
3. **No status page or scheduled notice.** Patients and clinics learn about an outage by trying.
4. **Reads do not time out as cleanly as writes.** A blocked (rather than offline) network can
   leave a list loading for longer than the 12-second write cutoff.
5. **Offline booking is refused, not queued.** A patient who books with no connection is told to
   try again; the draft stays on the device so the typing is not lost.

## Who does what, today

One person (the agent) holds the preview repo, the Firebase project and the deploy scripts, and
main reports to the owner. With real clinics this becomes: an owner on call for the app, the
Firebase console for data, and a written handover of the project and the database id. Until
then, recovery is only as fast as reaching the person who holds the credentials.
