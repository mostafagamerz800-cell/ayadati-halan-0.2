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
  await p.locator("#auth-email").fill(c.eP);
  await p.locator("#auth-password").fill(c.pP);
  await p.locator(".auth-submit").click();
  await p.waitForTimeout(8000);
  // A session now exists. Hold the token refresh so the app has to verify it on the next load.
  await p.route("**/identitytoolkit.googleapis.com/**", () => {});
  await p.goto(BASE, { waitUntil: "load" });
  await p.waitForTimeout(1200);
  console.log("loading screen=" + (await p.locator("#loading-screen").count()));
  console.log("label=" + (await p.locator("#loading-screen p").innerText().catch(() => "")));
  console.log("ring/dots=" + (await p.locator(".loading-ring").count()) + "/" + (await p.locator(".loading-dot").count()));
  await p.screenshot({ path: "/downloads/ayadati-reception/90-loading.png", fullPage: false });
} catch (e) { console.log("FAILED " + e.message.slice(0, 200)); }
finally { await b.close(); }
