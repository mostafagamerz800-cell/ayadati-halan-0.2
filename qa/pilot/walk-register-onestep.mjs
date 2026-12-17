// Registration in one step: a doctor signs up with an unverified email, fills the clinic form
// once, saves, and the clinic is in the public directory immediately. No review, no waiting.
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const BASE = process.env.WALK_BASE;
const stamp = Date.now().toString().slice(-6);
const email = `onestep-${stamp}@example.invalid`;
const pass = "WalkPass123456";
const clinicName = `عيادة الخطوة الواحدة ${stamp}`;
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const errors = [];
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG" })).newPage();
p.on("pageerror", (e) => errors.push(e.message));
// Nothing about the publish may be swallowed: a refusal has to show up in this output.
const loud = [];
p.on("console", (m) => {
  if (m.type() === "error" || m.type() === "warning") loud.push(m.type() + ": " + m.text().slice(0, 300));
});
const text = async () => (await p.locator("body").innerText()).replace(/\s+/g, " ");
try {
  await p.goto(BASE + "#/join", { waitUntil: "load" });
  await p.waitForTimeout(2500);
  if (await p.locator(".auth-mode button", { hasText: "حساب جديد" }).count()) {
    await p.locator(".auth-mode button", { hasText: "حساب جديد" }).first().click();
    await p.waitForTimeout(1200);
  }
  await p.locator("#auth-name").fill("سامي عبد الله");
  await p.locator("#auth-email").fill(email);
  await p.locator("#auth-password").fill(pass);
  if (await p.locator("#auth-governorate").count()) {
    await p.locator("#auth-governorate").selectOption("EG13");
    await p.waitForTimeout(600);
    if (await p.locator("#auth-center option").count() > 1) await p.locator("#auth-center").selectOption({ index: 1 });
  }
  await p.locator(".auth-submit").click();
  await p.waitForTimeout(7000);
  console.log("after signup, no review screen=" + !(await text()).includes("تحت المراجعة"));
  // The clinic form is the same screen the signup lands on: one pass, no second stage.
  await p.waitForTimeout(6000);
  await p.locator("#clinic-name").fill(clinicName);
  await p.locator("#clinic-doctor").fill("سامي عبد الله");
  await p.locator("#clinic-specialty").selectOption({ index: 1 });
  if (await p.locator("#clinic-governorate").count()) {
    await p.locator("#clinic-governorate").selectOption("EG13");
    await p.waitForTimeout(700);
    if (await p.locator("#clinic-center option").count() > 1) await p.locator("#clinic-center").selectOption({ index: 1 });
  }
  await p.locator("#clinic-price").fill("150");
  await p.locator("#clinic-address").fill(`شارع التحرير ${stamp}`);
  await p.locator("#clinic-maps").fill("https://maps.app.goo.gl/example");
  await p.locator("#clinic-phone").fill("01012345678");
  const save = p.locator("form .auth-submit").last();
  await save.click();
  await p.waitForTimeout(9000);
  const after = await text();
  // A successful save navigates straight into the doctor portal, so the proof is landing there.
  console.log("landed in the doctor portal=" + after.includes("مساحة الدكتور"));
  const shown = after.match(/(الطلب ما اتبعتش|بطاقتها ما ظهرتش|اتحفظ[^.]{0,160})/);
  console.log("what the page says=" + (shown ? shown[0].slice(0, 200) : "nothing"));
  console.log("page text after save=" + after.slice(0, 420));
  console.log("publish-failure console=" + JSON.stringify(loud.filter((m) => /PUBLISH|insufficient|permission|denied/i.test(m)).slice(0, 6)));
  console.log("no unverified notice=" + !after.includes("مش موثّق") && !after.includes("تحت المراجعة"));

  // a visitor, signed out, sees it in the directory straight away
  const v = await (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG" })).newPage();
  await v.goto(BASE + "#/directory", { waitUntil: "load" });
  // Wait for the card itself, not a fixed sleep: the list is fetched after the page loads.
  let listed = true;
  try {
    // The public card leads with the doctor's name and the address, not the clinic name.
    await v.locator(".clinic-card", { hasText: `شارع التحرير ${stamp}` }).first().waitFor({ timeout: 30000 });
  } catch {
    listed = false;
  }
  const listing = (await v.locator("body").innerText()).replace(/\s+/g, " ");
  console.log("in the public directory immediately=" + listed);
  await v.screenshot({ path: "/downloads/ayadati-reception/P1-one-step-listed.png", fullPage: true });
  console.log("clinic name for cleanup=" + clinicName);
  console.log("VERDICT listed-immediately=" + (listed ? "PASS" : "FAIL"));
} catch (e) { console.log("FAILED " + e.message.slice(0, 220)); }
finally {
  await b.close();
  console.log("errors=" + JSON.stringify(errors.slice(0, 4)));
  console.log("page console error/warning=" + JSON.stringify(loud.filter((m) => !m.includes("doctor queue filter")).slice(0, 8)));
  console.log("queue-filter warnings=" + loud.filter((m) => m.includes("doctor queue filter")).length);
  console.log("all loud count=" + loud.length);
}
