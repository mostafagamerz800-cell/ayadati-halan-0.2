// The doctor types a name, possibly with a title; the site must store it without one and show
// it with exactly one "د. " in front.
import { spawn } from "node:child_process";
import { chromium } from "playwright";
import { readFileSync, writeFileSync, copyFileSync, mkdirSync } from "node:fs";

const previous = readFileSync("index.html");
copyFileSync("index.source.html", "index.html");
mkdirSync("/downloads/ayadati-doctor-name", { recursive: true });

const vite = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--host", "127.0.0.1", "--port", "4176", "--strictPort"], {
  stdio: "ignore",
  env: { ...process.env, VITE_SECURE_PILOT: "true", VITE_PILOT_EMULATOR: "true" },
});
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
try {
  let ready = false;
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch("http://127.0.0.1:4176")).ok) { ready = true; break; } } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  if (!ready) throw Error("vite did not start");

  for (const width of [390, 1280]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: "ar-EG", timezoneId: "Africa/Cairo" });
    const page = await ctx.newPage();
    await page.goto("http://127.0.0.1:4176/#/portals");
    await page.getByRole("button", { name: "دخول بوابة المريض", exact: true }).click();
    await page.getByRole("button", { name: "حساب جديد", exact: true }).click();
    await page.locator("#auth-name").fill("تجربة الاسم");
    await page.locator("#auth-email").fill(`doctor-name-${width}@example.invalid`);
    await page.locator("#auth-password").fill("ShotPassword123456");
    await page.getByRole("button", { name: "إنشاء حساب", exact: true }).click();
    await page.locator('[data-portal="patient"]').waitFor();
    await page.goto("http://127.0.0.1:4176/#/join");
    await page.locator("#clinic-name").waitFor();

    // the doctor types the title themselves
    await page.locator("#clinic-doctor").fill("Dr. أحمد سامي");
    const hint = await page.locator(".auth-hint").first().innerText();
    console.log(`HINT-${width}:`, hint.replace(/\s+/g, " ").trim());
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `/downloads/ayadati-doctor-name/signup-typed-title-${width}.png` });

    await page.locator("#clinic-name").fill("عيادة النيل");
    await page.locator("#clinic-specialty").selectOption("internal-medicine");
    await page.locator("#clinic-address").fill("١٢ شارع التحرير، الدقي");
    await page.locator("#clinic-maps").fill("https://maps.app.goo.gl/abc123");
    await page.locator("#clinic-phone").fill("01012345678");
    await page.locator(".auth-submit").click();
    await page.locator('[data-portal="doctor"]').waitFor({ timeout: 30000 });

    await page.goto("http://127.0.0.1:4176/#/clinic/profile");
    await page.locator("#profile-address").waitFor({ timeout: 20000 });
    const stored = await page.locator("#profile-doctor").inputValue();
    const facts = await page.locator(".clinic-profile-facts pre").innerText();
    const doctorLine = facts.split("\n").find((line) => line.startsWith("الدكتور")) || "";
    console.log(`STORED-${width}:`, JSON.stringify(stored));
    console.log(`FACTS-${width}:`, doctorLine.trim());
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `/downloads/ayadati-doctor-name/profile-${width}.png`, fullPage: true });
    await ctx.close();
  }
} finally {
  await browser.close();
  vite.kill("SIGTERM");
  writeFileSync("index.html", previous);
}
