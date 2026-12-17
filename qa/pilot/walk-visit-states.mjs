import { chromium } from "playwright";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
const BASE = process.env.WALK_BASE || "https://mostafagamerz800-cell.github.io/ayadati-preview/";
const OUT = "/downloads/ayadati-two-doctors"; mkdirSync(OUT, { recursive: true });
const AT = readFileSync("/tmp/at.txt", "utf8").trim();
const KEY = "AIzaSyBIDxmLw7IlaCZNnCtcD2uOq6wZIRGzP7A", PROJ = "calm-plate-hkm2h";
const DB = "ai-studio-remixremixayadat-d7b900d3-3da9-4bcf-a6c7-9461f16a89e0";
const stamp = Date.now().toString().slice(-6);
const DOC = `two-${stamp}@example.invalid`, PAT = `ptwo-${stamp}@example.invalid`, PASS = "WalkPass123456";
const log = []; const say = (s) => { log.push(s); console.log(s); };
const api = (path, body, method = "POST") => fetch(`https://identitytoolkit.googleapis.com/v1/projects/${PROJ}/${path}`, { method, headers: { authorization: `Bearer ${AT}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined }).then((r) => r.json()).catch(() => ({}));
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const mk = async () => { const c = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG", timezoneId: "Africa/Cairo" }); const p = await c.newPage(); p.on("pageerror", (e) => say("PAGEERROR " + e.message.slice(0, 120))); return p; };
const watchConsole = (p, tag) => { p.on("console", (m) => { if (m.type() === "warning" || m.type() === "error") say(`${tag} CONSOLE ${m.type()}: ${m.text().slice(0, 220)}`); }); };
const shot = async (p, n) => { try { await p.evaluate(() => document.fonts.ready); } catch {} await p.screenshot({ path: `${OUT}/${n}.png`, fullPage: true }); };
const doc = await mk(), pat = await mk();
watchConsole(doc, "doc"); watchConsole(pat, "pat");
let step = "owner clinic";
try {
  await doc.goto(BASE + "#/portals", { waitUntil: "load" });
  await doc.waitForTimeout(3000);
  await doc.getByRole("link", { name: "سجّل عيادتك", exact: true }).or(doc.getByRole("button", { name: "سجّل عيادتك", exact: true })).first().click();
  await doc.waitForTimeout(2000);
  await doc.locator(".auth-mode button", { hasText: "حساب جديد" }).first().click();
  await doc.waitForTimeout(1500);
  await doc.locator("#auth-name").fill("سامي عبد الله");
  await doc.locator("#auth-email").fill(DOC);
  await doc.locator("#auth-password").fill(PASS);
  await doc.locator(".auth-submit").click();
  await doc.waitForTimeout(5000);
  await doc.locator("#clinic-name").fill("عيادة الثنائي");
  await doc.locator("#clinic-doctor").fill("سامي عبد الله");
  await doc.locator("#clinic-specialty").selectOption({ index: 1 });
  await doc.locator("#clinic-governorate").selectOption("EG13");
  await doc.waitForTimeout(600);
  const centers = await doc.locator("#clinic-center option").evaluateAll((n) => n.length);
  await doc.locator("#clinic-center").selectOption({ index: 1 });
  say(`clinic location: governorate EG13, centers offered=${centers}`);
  await doc.locator("#clinic-price").fill("150");
  await doc.locator("#clinic-address").fill("شارع التحرير " + stamp);
  await doc.locator("#clinic-maps").fill("https://maps.app.goo.gl/example");
  await doc.locator("#clinic-phone").fill("01012345678");
  await doc.locator(".auth-submit").click();
  await doc.waitForTimeout(7000);
  say(`owner clinic -> ${doc.url()}`);

  step = "second doctor";
  const signIn = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${KEY}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: DOC, password: PASS, returnSecureToken: true }) }).then((r) => r.json());
  const uid = signIn.localId, idToken = signIn.idToken;
  const cid = `clinic-${uid.slice(0, 10).toLowerCase()}`;
  const second = { id: "doc-second", name: "هبة مصطفى", specialtyId: "internal", specialtyCustom: "", openFrom: "09:00", openTo: "17:00", slotMinutes: 20, active: true, createdAt: Date.now(), updatedAt: Date.now() };
  const w = await fetch(`https://firestore.googleapis.com/v1/projects/${PROJ}/databases/${DB}/documents/clinics/${cid}/doctors/doc-second`, { method: "PATCH", headers: { authorization: `Bearer ${idToken}`, "content-type": "application/json" }, body: JSON.stringify({ fields: { id: { stringValue: "doc-second" }, name: { stringValue: "هبة مصطفى" }, specialtyId: { stringValue: "internal" }, specialtyCustom: { stringValue: "" }, openFrom: { stringValue: "09:00" }, openTo: { stringValue: "17:00" }, slotMinutes: { integerValue: "20" }, active: { booleanValue: true }, createdAt: { integerValue: String(Date.now()) }, updatedAt: { integerValue: String(Date.now()) } } }) });
  say(`second doctor write: ${w.status}`);

  step = "verify + save";
  const q = await api("accounts:query", { limit: "300" });
  const me = (q.userInfo || []).find((u) => u.email === DOC);
  await api("accounts:update", { localId: me.localId, emailVerified: true });
  await doc.goto(BASE + "#/clinic/profile", { waitUntil: "load" });
  await doc.waitForTimeout(3500);
  const sb = doc.getByRole("button", { name: "احفظ بيانات العيادة", exact: true });
  if (await sb.count()) { await sb.click(); await doc.waitForTimeout(8000); }
  const ptxt = (await doc.locator("body").innerText()).replace(/\s+/g, " ");
  say(`save: ${ptxt.includes("اتحفظ، والبطاقة العامة اتحدّثت") || ptxt.includes("البطاقة العامة") ? "LISTED" : "NOT-LISTED"}`);

  step = "patient books a doctor";
  // The portal chooser was rebuilt, so the patient account is made through the admin API and
  // then signed in at the auth screen every portal shares. The walk tests the app, not the door.
  const made = await api("accounts", { email: PAT, password: PASS, emailVerified: true });
  say(`patient account created: ${made && made.localId ? "yes" : JSON.stringify(made).slice(0, 80)}`);
  await pat.goto(BASE + "#/doctor", { waitUntil: "load" });
  await pat.waitForTimeout(2500);
  await pat.locator("#auth-email").fill(PAT);
  await pat.locator("#auth-password").fill(PASS);
  await pat.locator(".auth-submit").click();
  await pat.waitForTimeout(6000);
  const ploc = (await pat.locator("body").innerText()).replace(/\s+/g, " ");
  say(`patient signed in: ${ploc.includes("طلباتي") || ploc.includes("حجز موعد") || ploc.includes("متابعتي") ? "yes" : "no"}`);
  await pat.goto(BASE + "#/directory", { waitUntil: "load" });
  await pat.waitForTimeout(6000);
  const cards = pat.locator(".clinic-card");
  const cardCount = await cards.count();
  const names = await cards.locator("h2").evaluateAll((n) => n.map((x) => x.innerText.trim()));
  say(`cards=${JSON.stringify(names)}`);
  await shot(pat, "01-directory");
  let target = -1;
  for (let i = 0; i < cardCount; i += 1) {
    const cardText = (await cards.nth(i).innerText()).replace(/\s+/g, " ");
    if (cardText.includes(stamp)) { target = i; break; }
  }
  if (target < 0) throw new Error("this run's clinic card not found in the directory");
  await cards.nth(target).getByRole("button", { name: "احجز مع الدكتور", exact: true }).click();
  await pat.waitForTimeout(4000);
  const hasPicker = await pat.locator("#booking-doctor").count();
  say(`doctor picker present=${hasPicker}`);
  let pickedDoctor = "";
  if (hasPicker) {
    const pickerOpts = await pat.locator("#booking-doctor option").evaluateAll((n) => n.map((o) => ({ v: o.value, t: o.textContent.trim() })));
    say(`picker options=${JSON.stringify(pickerOpts)}`);
    const pick = pickerOpts.find((o) => o.t.includes("هبة")) || pickerOpts[1] || pickerOpts[0];
    await pat.locator("#booking-doctor").selectOption(pick.v);
    pickedDoctor = pick.t;
    say(`picked doctor=${pickedDoctor}`);
  }
  const d = new Date(Date.now() + 86400000);
  const dayKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  await pat.locator("#booking-day").fill(dayKey);
  await pat.waitForTimeout(3500);
  const chips = await pat.locator(".slot-chip").count();
  say(`slots=${chips}`);
  if (chips) await pat.locator(".slot-chip").first().click();
  await pat.locator("#booking-name").fill("منى عبد الرحمن");
  await pat.locator("#booking-phone").fill("01012345678");
  await shot(pat, "02-booking-form");
  await pat.getByRole("button", { name: "أكد الحجز", exact: true }).click();
  await pat.waitForTimeout(7000);
  const btxt = (await pat.locator("body").innerText()).replace(/\s+/g, " ");
  await shot(pat, "03-booked");
  say(`booking: ${btxt.includes("تم حفظ طلبك") ? "BOOKED" : "NOT-SAVED :: " + (btxt.match(/الحجز ما اتحفظش[^.]*/) || [""])[0]}`);

  step = "queue";
  await doc.goto(BASE + "#/portals", { waitUntil: "load" });
  await doc.waitForTimeout(5000);
  const filter = await doc.locator("#queue-doctor").count();
  say(`queue filter present=${filter}`);
  const rowsNow = async () => (await doc.locator(".portal-metric").first().locator("strong").innerText()).trim();
  say(`rows all=${await rowsNow()}`);
  await shot(doc, "04-queue-all");
  if (filter) {
    const opts = await doc.locator("#queue-doctor option").evaluateAll((n) => n.map((o) => ({ v: o.value, t: o.textContent.trim() })));
    say(`filter options=${JSON.stringify(opts)}`);
    const booked = opts.find((o) => o.t === pickedDoctor) || opts[1];
    const other = opts.find((o) => o.t !== booked.t && o.v !== "");
    if (booked) {
      await doc.locator("#queue-doctor").selectOption(booked.v);
      await doc.waitForTimeout(1500);
      say(`rows for booked (${booked.t})=${await rowsNow()}`);
      await shot(doc, "05-queue-booked");
    }
    if (other) {
      await doc.locator("#queue-doctor").selectOption(other.v);
      await doc.waitForTimeout(1500);
      say(`rows for other (${other.t})=${await rowsNow()}`);
      await shot(doc, "06-queue-other");
    }
  }
  step = "patient says they arrived";
  await pat.goto(BASE + "#/patient", { waitUntil: "load" });
  await pat.waitForTimeout(5000);
  const arrivedBtn = pat.getByRole("button", { name: "وصلت", exact: true });
  say(`patient arrival button=${await arrivedBtn.count()}`);
  if (await arrivedBtn.count()) { await arrivedBtn.first().click(); await pat.waitForTimeout(4000); }
  await shot(pat, "07-arrived");

  step = "clinic marks the visit";
  // The doctor's page was open before the booking existed: reload it so the queue it shows is
  // the one the patient just created, instead of a stale snapshot.
  await doc.goto(BASE + "#/portals", { waitUntil: "load" });
  await doc.reload({ waitUntil: "load" });
  await doc.waitForTimeout(8000);
  const examinedBtn = doc.getByRole("button", { name: "تم الكشف", exact: true });
  say(`clinic examined button (expected 0: the desk does not finish a visit)=${await examinedBtn.count()}`);
  if (await examinedBtn.count()) { await examinedBtn.first().click(); await doc.waitForTimeout(4000); }
  const paidBtn = doc.getByRole("button", { name: "تحصيل نقدي", exact: true });
  say(`clinic cash button (expected 0 until the doctor finishes)=${await paidBtn.count()}`);
  if (await paidBtn.count()) { await paidBtn.first().click(); await doc.waitForTimeout(4000); }
  const noShowBtn = doc.getByRole("button", { name: "لم يحضر", exact: true });
  say(`clinic no-show button=${await noShowBtn.count()}`);
  await shot(doc, "08-clinic-actions");
  say("done");
} catch (e) { say(`FAILED at ${step}: ${e.message.slice(0, 200)}`); try { await shot(doc, "98-doc"); await shot(pat, "98-pat"); } catch {} }
finally { writeFileSync(`${OUT}/walk.log`, log.join("\n")); await b.close(); }
