import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const BASE = process.env.WALK_BASE;
const c = JSON.parse(readFileSync("/tmp/bcwalk.json", "utf8"));
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
try {
  // the boot shell exactly as it ships, with scripts off
  const nojs = await b.newContext({ viewport: { width: 390, height: 844 }, javaScriptEnabled: false, locale: "ar-EG" });
  const bp = await nojs.newPage();
  await bp.goto(BASE, { waitUntil: "domcontentloaded" });
  await bp.waitForTimeout(800);
  console.log("boot shell logo=" + (await bp.locator(".boot-logo").count()) + " visible=" + (await bp.locator(".boot-logo").isVisible().catch(() => false)));
  await bp.screenshot({ path: "/downloads/ayadati-reception/D2-boot-shell.png", fullPage: false });

  // the in-app loading screen: sign in, then hold the token refresh and reload
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG" });
  const p = await ctx.newPage();
  await p.goto(BASE + "#/doctor", { waitUntil: "load" });
  await p.waitForTimeout(2500);
  await p.locator("#auth-email").fill(c.eP);
  await p.locator("#auth-password").fill(c.pP);
  await p.locator(".auth-submit").click();
  await p.waitForTimeout(8000);
  await p.route("**/identitytoolkit.googleapis.com/**", () => {});
  await p.goto(BASE, { waitUntil: "load" });
  await p.waitForTimeout(1200);
  console.log("loading logo=" + (await p.locator(".loading-logo").count()) + " label=" + (await p.locator("#loading-screen p").innerText().catch(() => "")));
  await p.screenshot({ path: "/downloads/ayadati-reception/D3-loading-logo.png", fullPage: false });
} catch (e) { console.log("FAILED " + e.message.slice(0, 200)); }
finally { await b.close(); }
