// Visual check for the two new screens: the clinic signup form and the owner's profile screen.
// Booted the same way the audit flow boots: emulators:exec with the auth and firestore emulators.
import { spawn } from "node:child_process";
import { chromium } from "playwright";
import { readFileSync, writeFileSync, copyFileSync, mkdirSync } from "node:fs";

const rules = readFileSync("firestore.rules", "utf8");
const previous = readFileSync("index.html");
copyFileSync("index.source.html", "index.html");
mkdirSync("/downloads/ayadati-profile-shots", { recursive: true });

const vite = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--host", "127.0.0.1", "--port", "4175", "--strictPort"], {
  stdio: "ignore",
  env: { ...process.env, VITE_SECURE_PILOT: "true", VITE_PILOT_EMULATOR: "true" },
});
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
try {
  let ready = false;
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch("http://127.0.0.1:4175")).ok) { ready = true; break; } } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  if (!ready) throw Error("vite did not start");

  for (const width of [390, 1280]) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: "ar-EG", timezoneId: "Africa/Cairo" });
  const page = await ctx.newPage();
  await page.goto("http://127.0.0.1:4175/#/portals");
  await page.getByRole("button", { name: "دخول بوابة المريض", exact: true }).click();
  await page.getByRole("button", { name: "حساب جديد", exact: true }).click();
  await page.locator("#auth-name").fill("د. تجربة الملف");
  await page.locator("#auth-email").fill(`profile-shot-${width}@example.invalid`);
  await page.locator("#auth-password").fill("ShotPassword123456");
  await page.getByRole("button", { name: "إنشاء حساب", exact: true }).click();
  await page.locator('[data-portal="patient"]').waitFor();
  await page.goto("http://127.0.0.1:4175/#/join");
  await page.locator("#clinic-name").waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `/downloads/ayadati-profile-shots/signup-${width}-top.png` });

  // fill it the way a doctor would, including the free-text specialty
  await page.locator("#clinic-name").fill("عيادة النيل");
  await page.locator("#clinic-doctor").fill("د. أحمد سامي");
  await page.locator("#clinic-specialty").selectOption("other");
  await page.locator("#clinic-specialty-custom").fill("طب رياضي");
  await page.locator("#clinic-address").fill("١٢ شارع التحرير، الدقي، الجيزة");
  await page.locator("#clinic-maps").fill("https://maps.app.goo.gl/abc123");
  await page.locator("#clinic-phone").fill("01012345678");
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `/downloads/ayadati-profile-shots/signup-${width}-filled.png`, fullPage: true });

  // the map field rejects a written address
  await page.locator("#clinic-maps").fill("١٢ شارع التحرير");
  await page.locator(".auth-submit").click();
  await page.locator(".auth-alert").waitFor();
  const alert = await page.locator(".auth-alert").innerText();
  await page.screenshot({ path: `/downloads/ayadati-profile-shots/signup-${width}-bad-map.png` });
  console.log("MAP-ERROR:", alert.replace(/\s+/g, " ").trim());

  // finish the signup with a good link, then open the owner's profile screen
  await page.locator("#clinic-maps").fill("https://maps.app.goo.gl/abc123");
  await page.locator(".auth-submit").click();
  await page.locator('[data-portal="doctor"]').waitFor({ timeout: 30000 });
  await page.goto("http://127.0.0.1:4175/#/clinic/profile");
  await page.locator("#profile-address").waitFor({ timeout: 20000 });
  const address = await page.locator("#profile-address").inputValue();
  const maps = await page.locator("#profile-maps").inputValue();
  const facts = await page.locator(".clinic-profile-facts pre").innerText();
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `/downloads/ayadati-profile-shots/profile-${width}.png`, fullPage: true });
  console.log("PROFILE-ADDRESS:", address);
  console.log("PROFILE-MAPS:", maps);
  console.log("FACT-SHEET:", facts.replace(/\n/g, " | "));
  await ctx.close();
  }
} finally {
  await browser.close();
  vite.kill("SIGTERM");
  writeFileSync("index.html", previous);
}
