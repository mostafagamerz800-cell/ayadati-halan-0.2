import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
const BASE = "https://mostafagamerz800-cell.github.io/ayadati-preview/";
const OUT = "/downloads/ayadati-walk5"; mkdirSync(OUT, { recursive: true });
const stamp = Date.now().toString().slice(-6);
const DOC = `w5doc-${stamp}@example.invalid`, PAT = `w5pat-${stamp}@example.invalid`, PASS = "WalkPass123456";
const log = []; const say = (s) => { log.push(s); console.log(s); };
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const mk = async () => { const c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "ar-EG", timezoneId: "Africa/Cairo" }); const p = await c.newPage(); p.on("pageerror", (e) => say("PAGEERROR " + e.message.slice(0, 120))); return p; };
const shot = async (p, n) => { try { await p.evaluate(() => document.fonts.ready); } catch {} await p.screenshot({ path: `${OUT}/${n}.png`, fullPage: true }); };
const body = async (p) => (await p.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 200);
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
  step = "doctor+clinic";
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
  await shot(doc, "01-doctor-portal");
  say(`doctor portal: ${doc.url()} :: ${await body(doc)}`);
  step = "profile save";
  await doc.goto(BASE + "#/clinic/profile", { waitUntil: "load" });
  await doc.waitForTimeout(4000);
  const sb = doc.getByRole("button", { name: "احفظ بيانات العيادة", exact: true });
  if (await sb.count()) { await sb.click(); await doc.waitForTimeout(6000); }
  const t = (await doc.locator("body").innerText()).replace(/\s+/g, " ");
  await shot(doc, "02-profile-save");
  say(`profile save: ${t.includes("اتحفظ") ? "SUCCESS" : "FAILED"} :: ${t.slice(0, 120)}`);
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
  say(`notice: ${(await doc.locator("body").innerText()).includes("مقفولة") ? "PUBLISHED" : "CHECK"}`);
  step = "patient";
  await signup(pat, "منى عبد الرحمن", PAT);
  await pat.goto(BASE + "#/directory", { waitUntil: "load" });
  await pat.waitForTimeout(6000);
  const cards = await pat.locator(".clinic-card").count();
  await shot(pat, "04-directory");
  say(`directory cards=${cards}`);
  if (cards) { await pat.getByRole("button", { name: "احجز مع الدكتور", exact: true }).first().click(); await pat.waitForTimeout(4000); await shot(pat, "05-clinic-page"); }
  step = "thread";
  await pat.goto(BASE + "#/messages", { waitUntil: "load" });
  await pat.waitForTimeout(4000);
  if (await pat.locator("#start-clinic").count()) {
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
  await shot(pat, "06-thread");
  say(`patient thread :: ${await body(pat)}`);
  step = "clinic reply + booking";
  await doc.goto(BASE + "#/messages", { waitUntil: "load" });
  await doc.waitForTimeout(6000);
  if (await doc.locator("#message-draft").count()) {
    await doc.locator("#message-draft").fill("وعليكم السلام، متاح بكرة ٩ الصبح. أحجلك؟");
    await doc.getByRole("button", { name: "ابعت", exact: true }).click();
    await doc.waitForTimeout(4000);
  }
  await shot(doc, "07-reply");
  const bookBtn = doc.getByRole("button", { name: "احجز للمريض", exact: true });
  if (await bookBtn.count()) {
    await bookBtn.first().click();
    await doc.waitForTimeout(2000);
    const d = new Date(Date.now() + 86400000);
    const dayKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    await doc.locator("#thread-booking-day").fill(dayKey);
    await doc.waitForTimeout(2500);
    const slots = await doc.locator(".slot-chip").count();
    say(`slots offered=${slots}`);
    if (slots) await doc.locator(".slot-chip").first().click();
    if (await doc.locator("#thread-booking-phone").count()) await doc.locator("#thread-booking-phone").fill("01012345678");
    await shot(doc, "08-booking-form");
    await doc.getByRole("button", { name: "احجز", exact: true }).click();
    await doc.waitForTimeout(7000);
  }
  await shot(doc, "09-booked");
  const after = (await doc.locator("body").innerText()).replace(/\s+/g, " ");
  say(`booking: ${/اتحفظ|تم الحجز|اتحجز/.test(after) ? "SUCCESS" : "CHECK"} :: ${after.slice(0, 160)}`);
  step = "done";
} catch (e) { say(`FAILED at ${step}: ${e.message.slice(0, 200)}`); try { await shot(doc, "99-doc"); await shot(pat, "99-pat"); } catch {} }
finally { writeFileSync(`${OUT}/walk5.log`, log.join("\n")); await b.close(); }
