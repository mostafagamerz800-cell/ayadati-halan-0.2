import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
const BASE = "https://mostafagamerz800-cell.github.io/ayadati-preview/";
const OUT = "/downloads/ayadati-walk2";
mkdirSync(OUT, { recursive: true });
const stamp = Date.now().toString().slice(-6);
const DOC = `walkdoc-${stamp}@example.invalid`, PAT = `walkpat-${stamp}@example.invalid`, PASS = "WalkPass123456";
const log = []; const say = (s) => { log.push(s); console.log(s); };
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const mk = async () => {
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "ar-EG", timezoneId: "Africa/Cairo" });
  const p = await c.newPage();
  p.on("pageerror", (e) => say("PAGEERROR " + e.message.slice(0, 140)));
  p.on("console", (m) => { if (m.type() === "error") say("CONSOLE " + m.text().slice(0, 140)); });
  return p;
};
const shot = async (p, n) => { try { await p.evaluate(() => document.fonts.ready); } catch {} await p.screenshot({ path: `${OUT}/${n}.png`, fullPage: true }); };
const body = async (p) => (await p.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 260);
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
  step = "doctor signup";
  await signup(doc, "سامي عبد الله", DOC);
  await shot(doc, "01-doctor-account");
  say(`doctor account: ${doc.url()} :: ${await body(doc)}`);

  step = "doctor clinic";
  await doc.goto(BASE + "#/join", { waitUntil: "load" });
  await doc.locator("#clinic-name").waitFor({ timeout: 25000 });
  await doc.locator("#clinic-name").fill("عيادة المشرفة");
  await doc.locator("#clinic-doctor").fill("سامي عبد الله");
  await doc.locator("#clinic-specialty").selectOption({ index: 1 });
  await doc.locator("#clinic-address").fill("١٢ شارع التحرير، الدقي، الجيزة");
  await doc.locator("#clinic-maps").fill("https://maps.app.goo.gl/example");
  await doc.locator("#clinic-phone").fill("01012345678");
  await doc.locator(".auth-submit").click();
  await doc.waitForTimeout(9000);
  await shot(doc, "02-doctor-portal");
  say(`clinic submit -> ${doc.url()} :: ${await body(doc)}`);

  step = "notice";
  await doc.goto(BASE + "#/notices", { waitUntil: "load" });
  await doc.waitForTimeout(4000);
  const hasNotice = await doc.locator("#notice-title").count();
  if (hasNotice) {
    await doc.locator("#notice-kind").selectOption("closure");
    await doc.locator("#notice-title").fill("العيادة مقفولة بكرة");
    await doc.locator("#notice-body").fill("بنفتح تاني الخميس ٩ الصبح.");
    await doc.getByRole("button", { name: "انشر الإعلان", exact: true }).click();
    await doc.waitForTimeout(5000);
  }
  await shot(doc, "03-notice");
  say(`notice form=${hasNotice} :: ${await body(doc)}`);

  step = "patient signup";
  await signup(pat, "منى عبد الرحمن", PAT);
  await shot(pat, "04-patient-account");
  say(`patient account: ${pat.url()} :: ${await body(pat)}`);

  step = "directory";
  await pat.goto(BASE + "#/directory", { waitUntil: "load" });
  await pat.waitForTimeout(6000);
  await shot(pat, "05-directory");
  const cards = await pat.locator(".clinic-card").count();
  say(`directory cards=${cards} :: ${await body(pat)}`);
  if (cards) {
    await pat.getByRole("button", { name: "احجز مع الدكتور", exact: true }).first().click();
    await pat.waitForTimeout(4000);
    await shot(pat, "06-clinic-page");
    say(`clinic page: ${pat.url()} :: ${await body(pat)}`);
  }

  step = "patient thread";
  await pat.goto(BASE + "#/messages", { waitUntil: "load" });
  await pat.waitForTimeout(4000);
  const sel = await pat.locator("#start-clinic").count();
  say(`messages select=${sel}`);
  if (sel) {
    const opts = await pat.locator("#start-clinic option").evaluateAll((n) => n.map((o) => o.value).filter(Boolean));
    say("clinic options=" + JSON.stringify(opts));
    if (opts.length) {
      await pat.locator("#start-clinic").selectOption(opts[0]);
      await pat.getByRole("button", { name: "ابدأ محادثة", exact: true }).click();
      await pat.locator("#message-draft").waitFor({ timeout: 20000 });
      await pat.locator("#message-draft").fill("السلام عليكم، عايزة أحجز كشف بكرة الصبح.");
      await pat.getByRole("button", { name: "ابعت", exact: true }).click();
      await pat.waitForTimeout(4000);
    }
  }
  await shot(pat, "07-patient-thread");
  say(`patient thread: ${pat.url()} :: ${await body(pat)}`);

  step = "clinic reply";
  await doc.goto(BASE + "#/messages", { waitUntil: "load" });
  await doc.waitForTimeout(6000);
  await shot(doc, "08-clinic-inbox");
  const draft = await doc.locator("#message-draft").count();
  if (draft) {
    await doc.locator("#message-draft").fill("وعليكم السلام، متاح بكرة ٩ الصبح. أحجلك؟");
    await doc.getByRole("button", { name: "ابعت", exact: true }).click();
    await doc.waitForTimeout(4000);
  }
  await shot(doc, "09-clinic-replied");
  say(`clinic reply draft=${draft} :: ${await body(doc)}`);

  step = "book from thread";
  const bookBtn = await doc.getByRole("button", { name: "احجز للمريض", exact: true }).count();
  if (bookBtn) {
    await doc.getByRole("button", { name: "احجز للمريض", exact: true }).first().click();
    await doc.waitForTimeout(1500);
    const d = new Date(Date.now() + 86400000);
    const dayKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    if (await doc.locator("#thread-booking-day").count()) await doc.locator("#thread-booking-day").fill(dayKey);
    if (await doc.locator("#thread-booking-phone").count()) await doc.locator("#thread-booking-phone").fill("01012345678");
    await doc.waitForTimeout(1200);
    await shot(doc, "10-booking-form");
    await doc.getByRole("button", { name: "احجز", exact: true }).click();
    await doc.waitForTimeout(6000);
  }
  await shot(doc, "11-booked");
  say(`book button=${bookBtn} :: ${await body(doc)}`);
  step = "done";
} catch (e) {
  say(`FAILED at ${step}: ${e.message.slice(0, 240)}`);
  try { await shot(doc, "99-doctor"); await shot(pat, "99-patient"); } catch {}
} finally {
  writeFileSync(`${OUT}/walk2.log`, log.join("\n"));
  await b.close();
}
