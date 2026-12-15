import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
const BASE = "https://mostafagamerz800-cell.github.io/ayadati-preview/";
const OUT = "/downloads/ayadati-walk4"; mkdirSync(OUT, { recursive: true });
const stamp = Date.now().toString().slice(-6);
const PAT = `walkpat-${stamp}@example.invalid`, DOC = "walkdoc-508128@example.invalid", PASS = "WalkPass123456";
const log = []; const say = (s) => { log.push(s); console.log(s); };
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const mk = async () => { const c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "ar-EG", timezoneId: "Africa/Cairo" }); const p = await c.newPage(); p.on("pageerror", (e) => say("PAGEERROR " + e.message.slice(0, 140))); return p; };
const shot = async (p, n) => { try { await p.evaluate(() => document.fonts.ready); } catch {} await p.screenshot({ path: `${OUT}/${n}.png`, fullPage: true }); };
const body = async (p) => (await p.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 220);
const pat = await mk(), doc = await mk();
let step = "start";
try {
  step = "patient signup";
  await pat.goto(BASE + "#/portals", { waitUntil: "load" });
  await pat.getByRole("button", { name: "مريض جديد؟ اعمل حساب", exact: true }).click();
  await pat.locator("#auth-name").fill("منى عبد الرحمن");
  await pat.locator("#auth-email").fill(PAT);
  await pat.locator("#auth-password").fill(PASS);
  await pat.locator(".auth-submit").click();
  await pat.waitForTimeout(5000);
  step = "directory";
  await pat.goto(BASE + "#/directory", { waitUntil: "load" });
  await pat.waitForTimeout(6000);
  const cards = await pat.locator(".clinic-card").count();
  await shot(pat, "01-directory");
  say(`cards=${cards} :: ${await body(pat)}`);
  if (cards) { await pat.getByRole("button", { name: "احجز مع الدكتور", exact: true }).first().click(); await pat.waitForTimeout(4000); await shot(pat, "02-clinic-page"); say(`clinic page :: ${await body(pat)}`); }
  step = "thread";
  await pat.goto(BASE + "#/messages", { waitUntil: "load" });
  await pat.waitForTimeout(4000);
  if (await pat.locator("#start-clinic").count()) {
    const opts = await pat.locator("#start-clinic option").evaluateAll((n) => n.map((o) => o.value).filter(Boolean));
    say("options=" + JSON.stringify(opts));
    if (opts.length) {
      await pat.locator("#start-clinic").selectOption(opts[0]);
      await pat.getByRole("button", { name: "ابدأ محادثة", exact: true }).click();
      await pat.locator("#message-draft").waitFor({ timeout: 20000 });
      await pat.locator("#message-draft").fill("السلام عليكم، عايزة أحجز كشف بكرة الصبح.");
      await pat.getByRole("button", { name: "ابعت", exact: true }).click();
      await pat.waitForTimeout(4000);
    }
  }
  await shot(pat, "03-patient-thread");
  say(`patient thread :: ${await body(pat)}`);
  step = "doctor login + reply";
  await doc.goto(BASE + "#/portals", { waitUntil: "load" });
  await doc.getByRole("button", { name: "دخول بوابة المريض", exact: true }).click();
  await doc.locator("#auth-email").fill(DOC);
  await doc.locator("#auth-password").fill(PASS);
  await doc.locator(".auth-submit").click();
  await doc.waitForTimeout(5000);
  await doc.goto(BASE + "#/messages", { waitUntil: "load" });
  await doc.waitForTimeout(6000);
  await shot(doc, "04-clinic-inbox");
  say(`clinic inbox :: ${await body(doc)}`);
  if (await doc.locator("#message-draft").count()) {
    await doc.locator("#message-draft").fill("وعليكم السلام، متاح بكرة ٩ الصبح. أحجلك؟");
    await doc.getByRole("button", { name: "ابعت", exact: true }).click();
    await doc.waitForTimeout(4000);
  }
  const bookBtn = doc.getByRole("button", { name: "احجز للمريض", exact: true });
  if (await bookBtn.count()) {
    await bookBtn.first().click(); await doc.waitForTimeout(1500);
    const d = new Date(Date.now() + 86400000);
    const dayKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    if (await doc.locator("#thread-booking-day").count()) await doc.locator("#thread-booking-day").fill(dayKey);
    if (await doc.locator("#thread-booking-phone").count()) await doc.locator("#thread-booking-phone").fill("01012345678");
    await doc.waitForTimeout(1200); await shot(doc, "05-booking-form");
    await doc.getByRole("button", { name: "احجز", exact: true }).click();
    await doc.waitForTimeout(6000);
  }
  await shot(doc, "06-after-booking");
  say(`clinic thread+booking :: ${await body(doc)}`);
  step = "done";
} catch (e) { say(`FAILED at ${step}: ${e.message.slice(0, 200)}`); try { await shot(pat, "99-pat"); await shot(doc, "99-doc"); } catch {} }
finally { writeFileSync(`${OUT}/walk4.log`, log.join("\n")); await b.close(); }
