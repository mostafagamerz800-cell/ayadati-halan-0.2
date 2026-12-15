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
  await p.waitForTimeout(7000);
  await p.goto(BASE + "#/settings", { waitUntil: "load" });
  await p.waitForTimeout(5000);
  console.log("settings screen=" + (await p.locator("#settings-screen").count()));
  console.log("settings text=" + (await p.locator("#settings-screen").innerText()).replace(/\s+/g, " ").slice(0, 220));
  console.log("bar tabs=" + (await p.locator(".app-bottom-bar a").allInnerTexts()).join("|"));
  await p.screenshot({ path: "/downloads/ayadati-reception/31-settings.png", fullPage: true });
  await p.locator("#signout-ask").click();
  await p.waitForTimeout(600);
  console.log("confirm shown=" + (await p.locator("#signout-confirm").count()));
  await p.screenshot({ path: "/downloads/ayadati-reception/32-signout-confirm.png", fullPage: false });
  await p.getByRole("button", { name: "لأ، خليك" }).click();
  await p.waitForTimeout(500);
  console.log("still signed in after cancel=" + (await p.locator("#signout-ask").count()));
  await p.goto(BASE + "#/portals", { waitUntil: "load" });
  await p.waitForTimeout(6000);
  const cancelBtn = p.getByRole("button", { name: "إلغاء الموعد" }).first();
  console.log("cancel button=" + (await cancelBtn.count()));
  if (await cancelBtn.count()) {
    await cancelBtn.click();
    await p.waitForTimeout(800);
    console.log("cancel confirm=" + (await p.locator("#cancel-confirm").count()));
    await p.screenshot({ path: "/downloads/ayadati-reception/33-cancel-confirm.png", fullPage: false });
    await p.getByRole("button", { name: "رجوع" }).first().click();
    await p.waitForTimeout(500);
    console.log("booking untouched, cancel button back=" + (await p.getByRole("button", { name: "إلغاء الموعد" }).count()));
  }
} catch (e) { console.log("FAILED " + e.message.slice(0, 200)); }
finally { await b.close(); }
