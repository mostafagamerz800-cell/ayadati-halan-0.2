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
  await p.goto(BASE + "#/clinic/profile", { waitUntil: "load" });
  await p.waitForTimeout(6000);
  const gov = p.locator("#profile-governorate");
  console.log("governorate picker=" + (await gov.count()) + " options=" + (await gov.locator("option").count()));
  await gov.selectOption({ index: 3 });
  await p.waitForTimeout(600);
  const center = p.locator("#profile-center");
  console.log("center picker=" + (await center.count()) + " options=" + (await center.locator("option").count()));
  await center.selectOption({ index: 1 });
  await p.getByRole("button", { name: "احفظ بيانات العيادة", exact: true }).click();
  await p.waitForTimeout(8000);
  await p.goto(BASE + "#/clinic/profile", { waitUntil: "load" });
  await p.waitForTimeout(7000);
  console.log("saved governorate=" + (await p.locator("#profile-governorate").inputValue()) + " center=" + (await p.locator("#profile-center").inputValue()));
  await p.screenshot({ path: "/downloads/ayadati-reception/60-place.png", fullPage: true });
} catch (e) { console.log("FAILED " + e.message.slice(0, 200)); }
finally { await b.close(); }
