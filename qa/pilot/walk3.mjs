import { chromium } from "playwright";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
const BASE = "https://mostafagamerz800-cell.github.io/ayadati-preview/";
const OUT = "/downloads/ayadati-walk3";
mkdirSync(OUT, { recursive: true });
const AT = readFileSync("/tmp/at.txt", "utf8").trim();
const PROJ = "calm-plate-hkm2h";
const stamp = Date.now().toString().slice(-6);
const DOC = `walkdoc-${stamp}@example.invalid`, PAT = `walkpat-${stamp}@example.invalid`, PASS = "WalkPass123456";
const log = []; const say = (s) => { log.push(s); console.log(s); };
async function adminVerify(email) {
  const q = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${PROJ}/accounts:query`, { method: "POST", headers: { authorization: `Bearer ${AT}`, "content-type": "application/json" }, body: JSON.stringify({ limit: "300" }) });
  const users = (await q.json()).userInfo || [];
  const u = users.find((x) => x.email === email);
  if (!u) return "no-account";
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${PROJ}/accounts:update`, { method: "POST", headers: { authorization: `Bearer ${AT}`, "content-type": "application/json" }, body: JSON.stringify({ localId: u.localId, emailVerified: true }) });
  return `${r.status}`;
}
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const mk = async () => {
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "ar-EG", timezoneId: "Africa/Cairo" });
  const p = await c.newPage();
  p.on("pageerror", (e) => say("PAGEERROR " + e.message.slice(0, 140)));
  return p;
};
const shot = async (p, n) => { try { await p.evaluate(() => document.fonts.ready); } catch {} await p.screenshot({ path: `${OUT}/${n}.png`, fullPage: true }); };
const body = async (p) => (await p.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 240);
async function signup(p, name, email) {
  await p.goto(BASE + "#/portals", { waitUntil: "load" });
  await p.getByRole("button", { name: "مريض جديد؟ اعمل حساب", exact: true }).click();
  await p.locator("#auth-name").fill(name);
  await p.locator("#auth-email").fill(email);
  await p.locator("#auth-password").fill(PASS);
  await p.locator(".auth-submit").click();
  await p.waitForTimeout(5000);
}
const doc = await mk(), pat = await mk();
let step = "start";
try {
  step = "doctor + clinic";
  await signup(doc, "سامي عبد الله", DOC);
  await doc.goto(BASE + "#/join", { waitUntil: "load" });
  await doc.locator("#clinic-name").waitFor({ timeout: 25000 });
  await doc.locator("#clinic-name").fill("عيادة المشرفة");
  await doc.locator("#clinic-doctor").fill("سامي عبد الله");
  await doc.locator("#clinic-specialty").selectOption({ index: 1 });
  await doc.locator("#clinic-address").fill("١٢ شارع التحرير، الدقي، الجيزة");
  await doc.locator("#clinic-maps").fill("https://maps.app.goo.gl/example");
  await doc.locator("#clinic-phone").fill("01012345678");
  await doc.locator(".auth-submit").click();
  await doc.waitForTimeout(8000);
  say(`clinic -> ${doc.url()}`);

  step = "profile save";
  await doc.goto(BASE + "#/clinic/profile", { waitUntil: "load" });
  await doc.waitForTimeout(4000);
  const saveBtn = doc.getByRole("button", { name: "احفظ بيانات العيادة", exact: true });
  if (await saveBtn.count()) {
    await saveBtn.click();
    await doc.waitForTimeout(5000);
  }
  await shot(doc, "01-profile-saved");
  say(`profile save :: ${await body(doc)}`);

  step = "verify email";
  say("admin verify: " + (await adminVerify(DOC)));
  await doc.reload({ waitUntil: "load" });
  await doc.waitForTimeout(3000);
  await doc.goto(BASE + "#/clinic/profile", { waitUntil: "load" });
  await doc.waitForTimeout(3000);
  const saveBtn2 = doc.getByRole("button", { name: "احفظ بيانات العيادة", exact: true });
  if (await saveBtn2.count()) { await saveBtn2.click(); await doc.waitForTimeout(5000); }
  await shot(doc, "02-profile-after-verify");
  say(`after verify :: ${await body(doc)}`);

  step = "notice";
  await doc.goto(BASE + "#/notices", { waitUntil: "load" });
  await doc.waitForTimeout(3500);
  if (await doc.locator("#notice-title").count()) {
    await doc.locator("#notice-kind").selectOption("closure");
    await doc.locator("#notice-title").fill("العيادة مقفولة بكرة");
    await doc.locator("#notice-body").fill("بنفتح تاني الخميس ٩ الصبح.");
    await doc.getByRole("button", { name: "انشر الإعلان", exact: true }).click();
    await doc.waitForTimeout(5000);
  }
  await shot(doc, "03-notice");
  say(`notice :: ${await body(doc)}`);

  step = "patient directory";
  await signup(pat, "منى عبد الرحمن", PAT);
  await pat.goto(BASE + "#/directory", { waitUntil: "load" });
  await pat.waitForTimeout(6000);
  await shot(pat, "04-directory");
  const cards = await pat.locator(".clinic-card").count();
  say(`directory cards=${cards} :: ${await body(pat)}`);

  step = "thread";
  if (cards) {
    await pat.getByRole("button", { name: "احجز مع الدكتور", exact: true }).first().click();
    await pat.waitForTimeout(4000);
    await shot(pat, "05-clinic-page");
  }
  await pat.goto(BASE + "#/messages", { waitUntil: "load" });
  await pat.waitForTimeout(4000);
  const sel = await pat.locator("#start-clinic").count();
  say(`start-clinic select=${sel}`);
  if (sel) {
    const opts = await pat.locator("#start-clinic option").evaluateAll((n) => n.map((o) => o.value).filter(Boolean));
    if (opts.length) {
      await pat.locator("#start-clinic").selectOption(opts[0]);
      await pat.getByRole("button", { name: "ابدأ محادثة", exact: true }).click();
      await pat.locator("#message-draft").waitFor({ timeout: 20000 });
      await pat.locator("#message-draft").fill("السلام عليكم، عايزة أحجز كشف بكرة الصبح.");
      await pat.getByRole("button", { name: "ابعت", exact: true }).click();
      await pat.waitForTimeout(4000);
    }
  }
  await shot(pat, "06-patient-thread");
  say(`patient thread :: ${await body(pat)}`);

  step = "clinic reply + booking";
  await doc.goto(BASE + "#/messages", { waitUntil: "load" });
  await doc.waitForTimeout(6000);
  await shot(doc, "07-clinic-inbox");
  if (await doc.locator("#message-draft").count()) {
    await doc.locator("#message-draft").fill("وعليكم السلام، متاح بكرة ٩ الصبح. أحجلك؟");
    await doc.getByRole("button", { name: "ابعت", exact: true }).click();
    await doc.waitForTimeout(4000);
  }
  const bookBtn = doc.getByRole("button", { name: "احجز للمريض", exact: true });
  if (await bookBtn.count()) {
    await bookBtn.first().click();
    await doc.waitForTimeout(1500);
    const d = new Date(Date.now() + 86400000);
    const dayKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    if (await doc.locator("#thread-booking-day").count()) await doc.locator("#thread-booking-day").fill(dayKey);
    if (await doc.locator("#thread-booking-phone").count()) await doc.locator("#thread-booking-phone").fill("01012345678");
    await doc.waitForTimeout(1200);
    await shot(doc, "08-booking-form");
    await doc.getByRole("button", { name: "احجز", exact: true }).click();
    await doc.waitForTimeout(6000);
  }
  await shot(doc, "09-booked");
  say(`clinic thread :: ${await body(doc)}`);
  step = "done";
} catch (e) {
  say(`FAILED at ${step}: ${e.message.slice(0, 220)}`);
  try { await shot(doc, "99-doctor"); await shot(pat, "99-patient"); } catch {}
} finally {
  writeFileSync(`${OUT}/walk3.log`, log.join("\n"));
  await b.close();
}
