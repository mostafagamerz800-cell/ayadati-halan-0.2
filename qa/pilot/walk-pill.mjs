import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const BASE = process.env.WALK_BASE;
const c = JSON.parse(readFileSync("/tmp/bcwalk.json", "utf8"));
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const signIn = async (p, email, pw) => {
  await p.goto(BASE + "#/doctor", { waitUntil: "load" });
  await p.waitForTimeout(2500);
  await p.locator("#auth-email").fill(email);
  await p.locator("#auth-password").fill(pw);
  await p.locator(".auth-submit").click();
  await p.waitForTimeout(8000);
};
try {
  const pctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG" });
  const p = await pctx.newPage();
  await signIn(p, c.eP, c.pP);
  await p.goto(BASE + "#/directory", { waitUntil: "load" });
  await p.waitForTimeout(7000);
  console.log("patient pill=" + JSON.stringify(await p.locator(".app-pill a").allInnerTexts()));
  console.log("menu button=" + (await p.locator("#app-menu-button").count()));
  const box = await p.locator(".app-pill").boundingBox();
  console.log("pill radius=" + (await p.locator(".app-pill").evaluate((el) => getComputedStyle(el).borderRadius)) + " bottom=" + (box ? Math.round(box.y + box.height) : "-"));
  await p.screenshot({ path: "/downloads/ayadati-reception/A0-pill-patient.png", fullPage: false });
  await p.locator("#app-menu-button").click();
  await p.waitForTimeout(800);
  console.log("sheet links=" + JSON.stringify(await p.locator(".app-sheet-link").allInnerTexts()));
  await p.screenshot({ path: "/downloads/ayadati-reception/A1-pill-menu.png", fullPage: false });
  await p.locator("#app-sheet-close").click();

  const sctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG" });
  const s = await sctx.newPage();
  await signIn(s, c.eO, c.pO);
  await s.goto(BASE + "#/doctor", { waitUntil: "load" });
  await s.waitForTimeout(8000);
  console.log("staff pill=" + JSON.stringify(await s.locator(".app-pill a").allInnerTexts()));
  await s.locator("#app-menu-button").click();
  await s.waitForTimeout(800);
  console.log("staff sheet=" + JSON.stringify(await s.locator(".app-sheet-link").allInnerTexts()));
  await s.screenshot({ path: "/downloads/ayadati-reception/A2-pill-staff.png", fullPage: false });
} catch (e) { console.log("FAILED " + e.message.slice(0, 200)); }
finally { await b.close(); }
