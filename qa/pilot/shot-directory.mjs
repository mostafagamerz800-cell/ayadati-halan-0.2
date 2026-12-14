// The public directory with real clinic documents in it.
import { spawn } from "node:child_process";
import { chromium } from "playwright";
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, setDoc } from "firebase/firestore";
import { readFileSync, writeFileSync, copyFileSync, mkdirSync } from "node:fs";

const env = await initializeTestEnvironment({
  projectId: "demo-ayadati-secure",
  firestore: { host: "127.0.0.1", port: 8081, rules: readFileSync("firestore.rules", "utf8") },
});
await env.clearFirestore();
await env.withSecurityRulesDisabled(async (c) => {
  const f = c.firestore();
  const clinic = (id, name, specialtyId, custom, address, maps, from, to, minutes, status = "active") => ({
    id, name, doctorName: "أحمد سامي", phone: "+201000000001", status, ownerUid: "doc-" + id,
    createdAt: 1, updatedAt: 1, slotMinutes: minutes, openFrom: from, openTo: to,
    address, mapsUrl: maps, specialtyId, specialtyCustom: custom,
  });
  await setDoc(doc(f, "clinics/clinic-nile"), clinic("clinic-nile", "عيادة النيل", "internal-medicine", "", "١٢ شارع التحرير، الدقي، الجيزة", "https://maps.app.goo.gl/nile1", "09:00", "17:00", 20));
  await setDoc(doc(f, "clinicDirectory/clinic-nile"), { id: "clinic-nile", name: "عيادة النيل", specialtyId: "internal-medicine", specialtyCustom: "", address: "١٢ شارع التحرير، الدقي، الجيزة", mapsUrl: "https://maps.app.goo.gl/nile1", openFrom: "09:00", openTo: "17:00", slotMinutes: 20, updatedAt: 1 });
  await setDoc(doc(f, "clinics/clinic-sport"), clinic("clinic-sport", "عيادة الحركة", "other", "طب رياضي", "٥ شارع ٩، المعادي، القاهرة", "https://maps.app.goo.gl/sport2", "16:00", "21:00", 30));
  await setDoc(doc(f, "clinicDirectory/clinic-sport"), { id: "clinic-sport", name: "عيادة الحركة", specialtyId: "other", specialtyCustom: "طب رياضي", address: "٥ شارع ٩، المعادي، القاهرة", mapsUrl: "https://maps.app.goo.gl/sport2", openFrom: "16:00", openTo: "21:00", slotMinutes: 30, updatedAt: 1 });
  await setDoc(doc(f, "clinics/clinic-off"), clinic("clinic-off", "عيادة مقفولة", "cardiology", "", "الجيزة", "", "10:00", "14:00", 15, "suspended"));
});
mkdirSync("/downloads/ayadati-directory", { recursive: true });

const previous = readFileSync("index.html");
copyFileSync("index.source.html", "index.html");
const vite = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--host", "127.0.0.1", "--port", "4177", "--strictPort"], {
  stdio: "ignore",
  env: { ...process.env, VITE_SECURE_PILOT: "true", VITE_PILOT_EMULATOR: "true" },
});
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
try {
  let ready = false;
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch("http://127.0.0.1:4177")).ok) { ready = true; break; } } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  if (!ready) throw Error("vite did not start");

  for (const width of [390, 1280]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: "ar-EG", timezoneId: "Africa/Cairo" });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => console.log("PAGEERROR:", e.message));
    await page.goto("http://127.0.0.1:4177/#/directory");
    await page.locator(".clinic-card").first().waitFor({ timeout: 20000 });
    const cards = await page.locator(".clinic-card").count();
    const names = await page.locator(".clinic-card h2").allInnerTexts();
    console.log(`LIST-${width}: cards=${cards} names=${JSON.stringify(names)}`);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `/downloads/ayadati-directory/list-${width}.png`, fullPage: true });

    await page.locator("#directory-search").fill("الحركة");
    await page.waitForTimeout(400);
    const filtered = await page.locator(".clinic-card").count();
    console.log(`SEARCH-${width}: cards=${filtered}`);
    await page.screenshot({ path: `/downloads/ayadati-directory/search-${width}.png`, fullPage: true });
    await page.locator("#directory-search").fill("");
    await page.waitForTimeout(400);

    await page.locator(".clinic-card .clinic-button").first().click();
    await page.locator(".directory-clinic-page h1").waitFor({ timeout: 10000 });
    const title = await page.locator(".directory-clinic-page h1").innerText();
    const facts = await page.locator(".directory-facts dd").allInnerTexts();
    const mapHref = await page.locator(".directory-actions a").first().getAttribute("href");
    const pageText = await page.locator("body").innerText();
    const leaks = ["+201000000001", "tel:"].filter((needle) => pageText.includes(needle));
    console.log(`CLINIC-${width}: title=${title} facts=${JSON.stringify(facts)} map=${mapHref} phoneLeak=${JSON.stringify(leaks)}`);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `/downloads/ayadati-directory/clinic-${width}.png`, fullPage: true });
    await ctx.close();
  }
} finally {
  await browser.close();
  vite.kill("SIGTERM");
  writeFileSync("index.html", previous);
  await env.cleanup();
}
