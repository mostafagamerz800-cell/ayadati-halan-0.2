import { chromium } from "playwright";
const BASE = "https://mostafagamerz800-cell.github.io/ayadati-preview/";
const CLINIC = process.argv[2] || "clinic-cz3lksktll";
const stamp = Date.now().toString().slice(-6);
const PAT = `probe-${stamp}@example.invalid`, PASS = "WalkPass123456";
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const c = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG", timezoneId: "Africa/Cairo" });
const p = await c.newPage();
p.on("console", (m) => { if (m.type() !== "log") console.log(`CONSOLE ${m.type()}: ${m.text().slice(0, 240)}`); });
p.on("pageerror", (e) => console.log("PAGEERROR " + e.message.slice(0, 200)));
p.on("response", (r) => { const u = r.url(); if (!/firestore|identitytoolkit/.test(u)) return; if (/doctors|bookings|slots/.test(u) || r.status() >= 400) console.log(`NET ${r.status()} ${u.replace("https://firestore.googleapis.com/v1/projects/calm-plate-hkm2k/","").replace(/\?.*/, "").slice(-150)}`); });
try {
  await p.goto(BASE + "#/portals", { waitUntil: "load" });
  await p.waitForTimeout(2500);
  await p.getByRole("button", { name: "مريض جديد؟ اعمل حساب", exact: true }).click();
  await p.locator("#auth-name").fill("منى عبد الرحمن");
  await p.locator("#auth-email").fill(PAT);
  await p.locator("#auth-password").fill(PASS);
  await p.locator(".auth-submit").click();
  await p.waitForTimeout(5000);
  await p.goto(BASE + "#/directory/" + CLINIC, { waitUntil: "load" });
  await p.waitForTimeout(6000);
  console.log("url=" + p.url());
  console.log("picker=" + (await p.locator("#booking-doctor").count()));
  if (await p.locator("#booking-doctor").count())
    console.log("picker opts=" + JSON.stringify(await p.locator("#booking-doctor option").evaluateAll((n) => n.map((o) => o.textContent.trim()))));
  const d = new Date(Date.now() + 86400000);
  const dayKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  await p.locator("#booking-day").fill(dayKey);
  await p.waitForTimeout(3500);
  if (await p.locator("#booking-doctor").count()) await p.locator("#booking-doctor option").nth(2).evaluate((o) => { o.selected = true; o.parentElement.dispatchEvent(new Event("change", { bubbles: true })); });
  await p.waitForTimeout(1500);
  console.log("slots=" + (await p.locator(".slot-chip").count()));
  if (await p.locator(".slot-chip").count()) await p.locator(".slot-chip").first().click();
  await p.locator("#booking-name").fill("منى عبد الرحمن");
  await p.locator("#booking-phone").fill("01012345678");
  await p.getByRole("button", { name: "أكد الحجز", exact: true }).click();
  await p.waitForTimeout(8000);
  const t = (await p.locator("body").innerText()).replace(/\s+/g, " ");
  console.log("after-submit=" + t.slice(0, 700));
} catch (e) { console.log("FAILED " + e.message.slice(0, 200)); }
finally { await b.close(); }
