// A patient who types the clinic-settings URL gets a plain explanation, not a broken screen and
// not a permission error in the console.
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const BASE = process.env.WALK_BASE;
const c = JSON.parse(readFileSync("/tmp/bcwalk.json", "utf8"));
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG" })).newPage();
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
try {
  await p.goto(BASE + "#/doctor", { waitUntil: "load" });
  await p.waitForTimeout(2500);
  await p.locator("#auth-email").fill(c.eP);
  await p.locator("#auth-password").fill(c.pP);
  await p.locator(".auth-submit").click();
  await p.waitForTimeout(7000);
  await p.goto(BASE + "#/clinic/profile", { waitUntil: "load" });
  await p.waitForTimeout(5000);
  const body = (await p.locator("body").innerText()).replace(/\s+/g, " ");
  console.log("explained=" + body.includes("لحساب العيادة"));
  console.log("edit form shown=" + body.includes("اسم العيادة"));
  console.log("errors=" + JSON.stringify(errors));
  await p.screenshot({ path: "/downloads/ayadati-reception/I6-patient-clinic-profile.png", fullPage: true });
} catch (e) { console.log("FAILED " + e.message.slice(0, 200)); }
finally { await b.close(); }
