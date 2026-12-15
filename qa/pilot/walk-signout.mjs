import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const BASE = process.env.WALK_BASE;
const c = JSON.parse(readFileSync("/tmp/bcwalk.json", "utf8"));
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG" })).newPage();
try {
  await p.goto(BASE + "#/doctor", { waitUntil: "load" });
  await p.waitForTimeout(2500);
  await p.locator("#auth-email").fill(c.eP);
  await p.locator("#auth-password").fill(c.pP);
  await p.locator(".auth-submit").click();
  await p.waitForTimeout(9000);
  // the portal's own sign-out button
  await p.goto(BASE + "#/portals", { waitUntil: "load" });
  await p.waitForTimeout(6000);
  const portalOut = p.getByRole("button", { name: "تسجيل الخروج" }).first();
  console.log("portal signout buttons=" + (await portalOut.count()));
  if (await portalOut.count()) {
    await portalOut.click();
    await p.waitForTimeout(900);
    console.log("modal after portal button=" + (await p.locator("#signout-modal").count()) + " still signed in=" + (await p.locator("#app-bell").count()));
    await p.locator("#signout-modal-no").click();
    await p.waitForTimeout(700);
    console.log("after cancel, still signed in=" + (await p.locator("#app-bell").count()));
  }
  // the settings button
  await p.goto(BASE + "#/settings", { waitUntil: "load" });
  await p.waitForTimeout(5000);
  await p.locator("#signout-ask").click();
  await p.waitForTimeout(900);
  console.log("modal after settings=" + (await p.locator("#signout-modal").count()));
  await p.screenshot({ path: "/downloads/ayadati-reception/E2-signout-modal.png", fullPage: false });
  await p.locator("#signout-modal-yes").click();
  await p.waitForTimeout(5000);
  console.log("signed out=" + ((await p.locator("#app-bell").count()) === 0) + " landing=" + (await p.locator("#landing-screen").count()));
  await p.screenshot({ path: "/downloads/ayadati-reception/E3-after-signout.png", fullPage: false });
} catch (e) { console.log("FAILED " + e.message.slice(0, 200)); }
finally { await b.close(); }
