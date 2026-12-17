// The admin screen: one clinic list with real facts, and the only two actions, suspend and
// reactivate. Suspending hides the clinic from the public directory; reactivating brings its
// card back at once, without the owner saving anything.
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const BASE = process.env.WALK_BASE;
const admin = JSON.parse(readFileSync("/tmp/walkadmin.json", "utf8"));
const CLINIC = "clinic-bw-336479";        // عيادة النور, the walk fixture, starts suspended
const PLACE = "شارع الجيش";               // its address, what its public card shows
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const loud = [];
const p = await (await b.newContext({ viewport: { width: 1280, height: 900 }, locale: "ar-EG" })).newPage();
p.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") loud.push(m.type() + ": " + m.text().slice(0, 200)); });
const row = () => p.locator(`article[data-clinic-id="${CLINIC}"]`);
// A fresh context each time: a page that already rendered the directory does not refetch it.
const visitorSees = async (ms) => {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG" });
  const v = await ctx.newPage();
  try {
    await v.goto(BASE + "#/directory", { waitUntil: "load" });
    await v.locator(".clinic-card", { hasText: PLACE }).first().waitFor({ timeout: ms });
    return true;
  } catch { return false; } finally { await ctx.close(); }
};
try {
  await p.goto(BASE + "#/doctor", { waitUntil: "load" });
  await p.waitForTimeout(2500);
  await p.locator("#auth-email").fill(admin.email);
  await p.locator("#auth-password").fill(admin.password);
  await p.locator(".auth-submit").click();
  await p.waitForTimeout(8000);
  await p.goto(BASE + "#/admin", { waitUntil: "load" });
  await p.waitForTimeout(7000);
  console.log("clinics panel open=" + (await p.locator("#admin-clinics-panel").count() > 0));
  await row().waitFor({ timeout: 20000 });
  const rows = await p.locator("#admin-clinics-panel article.admin-clinic").count();
  console.log("clinics listed=" + rows);
  console.log("row facts=" + (await row().locator("dl.admin-facts").innerText()).replace(/\s+/g, " ").slice(0, 220));
  const status = async () => (await row().locator(".admin-status").innerText()).trim();
  const button = async () => (await row().locator(`#clinic-toggle-${CLINIC}`).innerText()).trim();
  console.log("verify/approve wording gone=" + !(await p.locator("#admin-clinics-panel").innerText()).includes("تحت المراجعة"));
  console.log("status at start=" + (await status()) + " button=" + (await button()));

  // Drive to a known state first, so the walk does not depend on how the last run left it.
  if ((await status()).includes("ظاهرة")) {
    await row().locator(`#clinic-toggle-${CLINIC}`).click();
    await p.waitForTimeout(5000);
    console.log("normalised to suspended=" + (await status()).includes("موقوفة"));
  }
  console.log("hidden from directory while suspended=" + !(await visitorSees(8000)));

  // reactivate: the card has to come back without the owner doing anything
  await row().locator(`#clinic-toggle-${CLINIC}`).click();
  await p.waitForTimeout(5000);
  const active = (await status()).includes("ظاهرة");
  console.log("after reactivate row=" + (await status()) + " button=" + (await button()));
  const back = await visitorSees(25000);
  console.log("in the directory right after reactivate=" + back);

  // suspend again: the card goes at once
  await row().locator(`#clinic-toggle-${CLINIC}`).click();
  await p.waitForTimeout(5000);
  const stopped = (await status()).includes("موقوفة");
  console.log("after suspend row=" + (await status()) + " button=" + (await button()));
  const goneAfter = !(await visitorSees(8000));
  console.log("gone from the directory after suspend=" + goneAfter);
  await p.screenshot({ path: "/downloads/ayadati-reception/P3-admin-clinics.png", fullPage: true });
  console.log("VERDICT admin-clinics=" + (active && back && stopped && goneAfter ? "PASS" : "FAIL"));
} catch (e) { console.log("FAILED " + e.message.slice(0, 220)); }
finally { await b.close(); console.log("console=" + JSON.stringify([...new Set(loud)].filter((m) => !m.includes("doctor queue filter")).slice(0, 5))); }
