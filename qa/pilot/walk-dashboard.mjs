import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const BASE = process.env.WALK_BASE;
const c = JSON.parse(readFileSync("/tmp/bcwalk.json", "utf8"));
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG" })).newPage();
try {
  await p.goto(BASE + "#/doctor", { waitUntil: "load" });
  await p.waitForTimeout(2500);
  await p.locator("#auth-email").fill(c.eO);
  await p.locator("#auth-password").fill(c.pO);
  await p.locator(".auth-submit").click();
  await p.waitForTimeout(8000);
  console.log("staff tabs=" + (await p.locator(".app-bottom-bar a").allInnerTexts()).join("|"));
  await p.goto(BASE + "#/dashboard", { waitUntil: "load" });
  await p.waitForTimeout(9000);
  console.log("dashboard=" + (await p.locator("#dashboard-screen").count()));
  console.log("visits=" + (await p.locator("#dash-visits").innerText().catch(() => "")) + " cash=" + (await p.locator("#dash-cash").innerText().catch(() => "")) + " owed=" + (await p.locator("#dash-owed").innerText().catch(() => "")) + " noshow=" + (await p.locator("#dash-noshow").innerText().catch(() => "")));
  console.log("rows=" + (await p.locator(".dash-row").count()));
  console.log("first row=" + (await p.locator(".dash-row").first().innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 140));
  await p.screenshot({ path: "/downloads/ayadati-reception/50-dashboard.png", fullPage: true });
} catch (e) { console.log("FAILED " + e.message.slice(0, 200)); }
finally { await b.close(); }
