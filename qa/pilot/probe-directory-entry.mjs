import { chromium } from "playwright";
const BASE = "https://mostafagamerz800-cell.github.io/ayadati-preview/";
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const mk = async () => { const c = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG", timezoneId: "Africa/Cairo" }); const p = await c.newPage(); p.on("pageerror", (e) => console.log("PAGEERROR " + e.message.slice(0, 140))); return p; };
try {
  const anon = await mk();
  await anon.goto(BASE + "#/portals", { waitUntil: "load" });
  await anon.waitForTimeout(4000);
  const links = await anon.locator("a").evaluateAll((n) => n.map((x) => x.innerText.trim()).filter(Boolean));
  console.log("signed-out gateway links=" + JSON.stringify(links));
  await anon.getByRole("link", { name: "مريض وتدور على دكتور؟ دليل الدكاترة", exact: true }).click();
  await anon.waitForTimeout(6000);
  console.log("after click url=" + anon.url());
  console.log("cards=" + JSON.stringify(await anon.locator(".clinic-card").evaluateAll((n) => n.map((x) => x.innerText.replace(/\s+/g, " ").trim()))));
  await anon.screenshot({ path: "/downloads/ayadati-reception/05-directory-his-clinic.png", fullPage: true });

  const pat = await mk();
  await pat.goto(BASE + "#/patient", { waitUntil: "load" });
  await pat.waitForTimeout(2500);
  await pat.locator("#auth-email").fill("ptwo-651105@example.invalid");
  await pat.locator("#auth-password").fill("WalkPass123456");
  await pat.locator(".auth-submit").click();
  await pat.waitForTimeout(7000);
  console.log("patient url=" + pat.url());
  const nav = await pat.locator(".pilot-messages-bar a").evaluateAll((n) => n.map((x) => x.innerText.trim()));
  console.log("patient nav=" + JSON.stringify(nav));
  await pat.screenshot({ path: "/downloads/ayadati-reception/06-patient-nav.png", fullPage: false });
} catch (e) { console.log("FAILED " + e.message.slice(0, 200)); }
finally { await b.close(); }
