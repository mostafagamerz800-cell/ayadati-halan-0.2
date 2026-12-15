import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const BASE = process.env.WALK_BASE || "https://mostafagamerz800-cell.github.io/ayadati-preview/";
const c = JSON.parse(readFileSync("/tmp/bcwalk.json", "utf8"));
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG" })).newPage();
try {
  await p.goto(BASE + "#/doctor", { waitUntil: "load" });
  await p.waitForTimeout(3000);
  await p.locator("#auth-email").fill(c.eP);
  await p.locator("#auth-password").fill(c.pP);
  await p.locator(".auth-submit").click();
  await p.waitForTimeout(9000);
  console.log("signed in=" + (await p.locator("#app-bell").count()));
  await p.goto(BASE + "#/settings", { waitUntil: "load" });
  await p.waitForTimeout(6000);
  console.log("settings=" + (await p.locator("#settings-screen").count()) + " signout button=" + (await p.locator("#signout-ask").count()));
  await p.locator("#signout-ask").click();
  await p.waitForTimeout(900);
  console.log("confirm dialog=" + (await p.locator("#signout-confirm").count()));
  console.log("still signed in after pressing=" + (await p.locator("#signout-ask").count()));
  await p.screenshot({ path: "/downloads/ayadati-reception/E0-signout-live.png", fullPage: false });
  // the side menu: does it hold any sign-out?
  await p.locator("#app-menu-button").click();
  await p.waitForTimeout(800);
  console.log("menu links=" + JSON.stringify(await p.locator(".app-sheet-link").allInnerTexts()));
  console.log("menu has signout=" + (await p.locator(".app-sheet").innerText()).includes("خروج"));
  await p.screenshot({ path: "/downloads/ayadati-reception/E1-menu-live.png", fullPage: false });
} catch (e) { console.log("FAILED " + e.message.slice(0, 200)); }
finally { await b.close(); }
