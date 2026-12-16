// The home page, walked: the admin writes a banner, a visitor sees it at the top of the home
// screen and can close it, the doctor list is still there with its filters, and the patient home
// no longer offers "طلب جديد".
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const BASE = process.env.WALK_BASE;
const admin = JSON.parse(readFileSync("/tmp/walkadmin.json", "utf8"));
const patient = JSON.parse(readFileSync("/tmp/bcwalk.json", "utf8"));
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const errors = [];
const mk = async () => {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG" });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 160)); });
  return p;
};
const text = async (p) => (await p.locator("body").innerText()).replace(/\s+/g, " ");
try {
  // 1. the admin writes the banner
  const a = await mk();
  await a.goto(BASE + "#/doctor", { waitUntil: "load" });
  await a.waitForTimeout(2500);
  await a.locator("#auth-email").fill(admin.email);
  await a.locator("#auth-password").fill(admin.password);
  await a.locator(".auth-submit").click();
  await a.waitForTimeout(8000);
  await a.goto(BASE + "#/admin", { waitUntil: "load" });
  await a.waitForTimeout(6000);
  console.log("banner editor present=" + (await a.locator("#admin-banner-panel").count()));
  const line = "مواعيد العيادات بقت متاحة على مدار اليوم.";
  await a.locator("#banner-text").fill(line);
  await a.locator("#banner-label").fill("احجز دلوقتي");
  await a.locator("#banner-href").fill("#/directory");
  await a.locator("#banner-save").click();
  await a.waitForTimeout(4000);
  const saved = await text(a);
  console.log("saved=" + saved.includes("اتحفظ"));
  await a.screenshot({ path: "/downloads/ayadati-reception/O1-admin-banner.png", fullPage: true });

  // 2. a visitor sees it at the top of the home screen
  const v = await mk();
  await v.goto(BASE + "#/directory", { waitUntil: "load" });
  await v.waitForTimeout(6000);
  const home = await text(v);
  console.log("banner on the home screen=" + home.includes(line));
  console.log("banner link shown=" + (await v.locator("#home-banner a").count()));
  console.log("doctors still listed=" + (await v.locator(".directory-card, .directory-clinic").count() > 0));
  console.log("filters still there=" + ((await v.locator("#directory-search").count()) === 1 && (await v.locator("#directory-specialty").count()) === 1));
  await v.screenshot({ path: "/downloads/ayadati-reception/O2-home-banner.png", fullPage: true });
  await v.locator("#home-banner-close").click();
  await v.waitForTimeout(800);
  console.log("banner closes=" + ((await v.locator("#home-banner").count()) === 0));

  // 3. the patient home no longer offers طلب جديد
  const p = await mk();
  await p.goto(BASE + "#/doctor", { waitUntil: "load" });
  await p.waitForTimeout(2500);
  await p.locator("#auth-email").fill(patient.eP);
  await p.locator("#auth-password").fill(patient.pP);
  await p.locator(".auth-submit").click();
  await p.waitForTimeout(8000);
  await p.goto(BASE + "#/portals", { waitUntil: "load" });
  await p.waitForTimeout(6000);
  const tabs = await p.locator(".patient-tabs button").allInnerTexts();
  console.log("patient tabs=" + JSON.stringify(tabs.map((t) => t.replace(/\s+/g, " ").trim())));
  console.log("طلب جديد gone=" + !tabs.some((t) => t.includes("طلب جديد")));
  await p.screenshot({ path: "/downloads/ayadati-reception/O3-patient-tabs.png", fullPage: true });
} catch (e) { console.log("FAILED " + e.message.slice(0, 220)); }
finally {
  await b.close();
  console.log("errors=" + JSON.stringify([...new Set(errors)].slice(0, 5)));
}
