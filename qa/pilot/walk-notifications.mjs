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
  await p.waitForTimeout(9000);
  console.log("badge before=" + (await p.locator("#app-bell-badge").innerText().catch(() => "none")));
  const examined = p.getByRole("button", { name: "تم الكشف" }).first();
  console.log("examined buttons=" + (await examined.count()));
  if (await examined.count()) {
    await examined.click();
    await p.waitForTimeout(5000);
  }
  console.log("badge after=" + (await p.locator("#app-bell-badge").innerText().catch(() => "none")));
  await p.screenshot({ path: "/downloads/ayadati-reception/B0-bell.png", fullPage: false });
  await p.locator("#app-bell").click();
  await p.waitForTimeout(4000);
  console.log("screen=" + (await p.locator("#notifications-screen").count()));
  console.log("items=" + JSON.stringify((await p.locator(".notify-item").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").slice(0, 70))));
  await p.screenshot({ path: "/downloads/ayadati-reception/B1-notifications.png", fullPage: true });
} catch (e) { console.log("FAILED " + e.message.slice(0, 200)); }
finally { await b.close(); }
