// Walk the published preview on GitHub Pages as a phone: doctor signup + clinic + notice,
// then patient signup + directory + thread, then clinic reply + booking from the thread.
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = process.env.WALK_BASE || "https://mostafagamerz800-cell.github.io/ayadati-preview/";
const OUT = "/downloads/ayadati-live-walk";
mkdirSync(OUT, { recursive: true });
const stamp = Date.now().toString().slice(-6);
const DOC_EMAIL = `walk-doc-${stamp}@example.invalid`;
const PAT_EMAIL = `walk-pat-${stamp}@example.invalid`;
const PASS = "WalkPass123456";
const log = [];
function note(s) { log.push(s); console.log(s); }

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome-stable",
  headless: true,
  args: ["--no-sandbox"],
});
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  locale: "ar-EG",
  timezoneId: "Africa/Cairo",
});
async function newPage() {
  const p = await ctx.newPage();
  p.on("pageerror", (e) => note("PAGEERROR: " + e.message.slice(0, 200)));
  p.on("console", (m) => { if (m.type() === "error") note("CONSOLE: " + m.text().slice(0, 200)); });
  return p;
}
async function shot(p, name) {
  try { await p.evaluate(() => document.fonts.ready); } catch {}
  await p.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
}
async function body(p) {
  return (await p.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 400);
}
async function signUp(p, name, email) {
  await p.goto(BASE + "#/portals", { waitUntil: "load" });
  await p.getByRole("button", { name: "دخول بوابة المريض", exact: true }).click();
  await p.getByRole("button", { name: "حساب جديد", exact: true }).click();
  await p.locator("#auth-name").fill(name);
  await p.locator("#auth-email").fill(email);
  await p.locator("#auth-password").fill(PASS);
  await p.locator(".auth-submit").click();
  await p.waitForTimeout(4000);
}

const doc = await newPage();
const pat = await newPage();
let step = "start";
try {
  // ---------- A. doctor ----------
  step = "A1 doctor signup";
  await signUp(doc, "سامي عبد الله", DOC_EMAIL);
  await shot(doc, "01-doctor-signed-up");
  note(`A1 url=${doc.url()} body=${await body(doc)}`);

  step = "A2 clinic form";
  await doc.goto(BASE + "#/join", { waitUntil: "load" });
  await doc.locator("#clinic-name").waitFor({ timeout: 25000 });
  await doc.locator("#clinic-name").fill("عيادة المشرفة");
  await doc.locator("#clinic-doctor").fill("سامي عبد الله");
  await doc.locator("#clinic-specialty").selectOption({ index: 1 });
  await doc.locator("#clinic-address").fill("١٢ شارع التحرير، الدقي، الجيزة");
  await doc.locator("#clinic-maps").fill("https://maps.app.goo.gl/example");
  await doc.locator("#clinic-phone").fill("01012345678");
  await shot(doc, "02-clinic-form-filled");
  await doc.locator(".auth-submit").click();
  await doc.waitForTimeout(6000);
  await shot(doc, "03-after-clinic-create");
  note(`A2 url=${doc.url()} body=${await body(doc)}`);

  step = "A3 publish notice";
  await doc.goto(BASE + "#/notices", { waitUntil: "load" });
  await doc.waitForTimeout(3000);
  const hasNoticeForm = await doc.locator("#notice-title").count();
  if (hasNoticeForm) {
    await doc.locator("#notice-kind").selectOption("closure");
    await doc.locator("#notice-title").fill("العيادة مقفولة بكرة");
    await doc.locator("#notice-body").fill("بنفتح تاني الخميس ٩ الصبح.");
    await doc.getByRole("button", { name: "انشر الإعلان", exact: true }).click();
    await doc.waitForTimeout(4000);
  }
  await shot(doc, "04-doctor-notice");
  note(`A3 notices=${hasNoticeForm} body=${await body(doc)}`);

  // ---------- B. patient ----------
  step = "B1 patient signup";
  await signUp(pat, "منى عبد الرحمن", PAT_EMAIL);
  await shot(pat, "05-patient-signed-up");
  note(`B1 url=${pat.url()} body=${await body(pat)}`);

  step = "B2 directory";
  await pat.goto(BASE + "#/directory", { waitUntil: "load" });
  await pat.waitForTimeout(5000);
  await shot(pat, "06-directory");
  const cards = await pat.locator(".clinic-card").count();
  note(`B2 cards=${cards} body=${await body(pat)}`);
  if (cards > 0) {
    await pat.getByRole("button", { name: "احجز مع الدكتور", exact: true }).first().click();
    await pat.waitForTimeout(4000);
    await shot(pat, "07-clinic-page");
    note(`B2b url=${pat.url()} body=${await body(pat)}`);
  }

  step = "B3 thread";
  await pat.goto(BASE + "#/messages", { waitUntil: "load" });
  await pat.waitForTimeout(4000);
  const sel = await pat.locator("#start-clinic").count();
  note(`B3 select=${sel} body=${await body(pat)}`);
  if (sel) {
    const opts = await pat.locator("#start-clinic option").evaluateAll((n) => n.map((o) => o.value));
    note("B3 options=" + JSON.stringify(opts));
    const val = opts.find((v) => v && v !== "");
    if (val) {
      await pat.locator("#start-clinic").selectOption(val);
      await pat.getByRole("button", { name: "ابدأ محادثة", exact: true }).click();
      await pat.locator("#message-draft").waitFor({ timeout: 25000 });
      await pat.locator("#message-draft").fill("السلام عليكم، عايزة أحجز كشف عند الدكتور بكرة الصبح.");
      await pat.getByRole("button", { name: "ابعت", exact: true }).click();
      await pat.waitForTimeout(4000);
    }
  }
  await shot(pat, "08-patient-thread");
  note(`B3b url=${pat.url()} body=${await body(pat)}`);

  // ---------- C. clinic replies + books from the thread ----------
  step = "C1 reply";
  await doc.goto(BASE + "#/messages", { waitUntil: "load" });
  await doc.waitForTimeout(5000);
  note(`C1 body=${await body(doc)}`);
  await shot(doc, "09-clinic-inbox");
  const draft = await doc.locator("#message-draft").count();
  if (draft) {
    await doc.locator("#message-draft").fill("وعليكم السلام. متاح بكرة ٩ الصبح، أحجلك؟");
    await doc.getByRole("button", { name: "ابعت", exact: true }).click();
    await doc.waitForTimeout(4000);
  }
  await shot(doc, "10-clinic-replied");
  note(`C1b draft=${draft} body=${await body(doc)}`);

  step = "C2 book from thread";
  const bookBtn = await doc.getByRole("button", { name: "احجز للمريض", exact: true }).count();
  if (bookBtn) {
    await doc.getByRole("button", { name: "احجز للمريض", exact: true }).first().click();
    await doc.waitForTimeout(1500);
    const d = new Date(Date.now() + 86400000);
    const dayKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    if (await doc.locator("#thread-booking-day").count()) await doc.locator("#thread-booking-day").fill(dayKey);
    if (await doc.locator("#thread-booking-phone").count()) await doc.locator("#thread-booking-phone").fill("01012345678");
    await doc.waitForTimeout(1000);
    await shot(doc, "11-thread-booking-form");
    await doc.getByRole("button", { name: "احجز", exact: true }).click();
    await doc.waitForTimeout(5000);
  }
  await shot(doc, "12-thread-booked");
  note(`C2 bookBtn=${bookBtn} body=${await body(doc)}`);

  step = "done";
} catch (e) {
  note(`FAILED at ${step}: ${e.message.slice(0, 300)}`);
  try { await shot(doc, "99-doctor-fail"); await shot(pat, "99-patient-fail"); } catch {}
  note(`doctor url=${doc.url()} body=${await body(doc)}`);
  note(`patient url=${pat.url()} body=${await body(pat)}`);
} finally {
  writeFileSync(`${OUT}/walk.log`, log.join("\n"));
  await browser.close();
}
