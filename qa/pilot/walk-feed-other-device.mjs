// The bell is the account's, not the device's: a fresh browser with nothing stored still shows
// the notices that account already has. This is the "another phone" check for the feed.
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const BASE = process.env.WALK_BASE;
const c = JSON.parse(readFileSync("/tmp/bcwalk.json", "utf8"));
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG" });
const p = await ctx.newPage();
try {
  await p.goto(BASE + "#/doctor", { waitUntil: "load" });
  await p.waitForTimeout(2500);
  const stored = await p.evaluate(() => window.localStorage.getItem("ayadati.feed"));
  console.log("device storage before sign-in=" + (stored === null ? "empty" : stored.slice(0, 40)));
  await p.locator("#auth-email").fill(c.eO);
  await p.locator("#auth-password").fill(c.pO);
  await p.locator(".auth-submit").click();
  await p.waitForTimeout(8000);
  const stillEmpty = await p.evaluate(() => window.localStorage.getItem("ayadati.feed"));
  console.log("device storage after sign-in=" + (stillEmpty === null ? "empty" : "written"));
  const bell = p.locator("#notifications-bell, [aria-label*='التنبيهات'], .bell").first();
  const label = (await p.locator("body").innerText()).replace(/\s+/g, " ");
  const badge = await p.evaluate(() => {
    const el = document.querySelector("#notifications-bell, .bell, [aria-label*='التنبيهات']");
    return el ? (el.textContent || "").trim() : "no-bell";
  });
  console.log("bell=" + badge);
  await p.screenshot({ path: "/downloads/ayadati-reception/I5-bell-other-device.png", fullPage: true });
} catch (e) { console.log("FAILED " + e.message.slice(0, 200)); }
finally { await b.close(); }
