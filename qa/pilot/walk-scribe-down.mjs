// The السكرايب tab with nothing running on the bridge address: the doctor is told plainly that
// the bridge is not running, and nothing else on the screen pretends to work.
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const BASE = process.env.WALK_BASE;
const c = JSON.parse(readFileSync("/tmp/bcwalk.json", "utf8"));
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG" })).newPage();
const errors = [];
const foreign = [];
p.on("pageerror", (e) => errors.push("pageerror: " + e.message));
p.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text().slice(0, 200)); });
p.on("request", (r) => {
  const url = r.url();
  if (url.startsWith("http://127.0.0.1:8899") || url.startsWith("http://127.0.0.1:8777")) return;
  if (url.startsWith("https://") && (url.includes("googleapis.com") || url.includes("gstatic.com") || url.includes("firebase") || url.includes("firestore"))) return;
  foreign.push(url.slice(0, 120));
});
const body = async () => (await p.locator("body").innerText()).replace(/\s+/g, " ");
try {
  await p.goto(BASE + "#/doctor", { waitUntil: "load" });
  await p.waitForTimeout(2500);
  await p.locator("#auth-email").fill(c.eO);
  await p.locator("#auth-password").fill(c.pO);
  await p.locator(".auth-submit").click();
  await p.waitForTimeout(8000);
  await p.goto(BASE + "#/clinic/scribe", { waitUntil: "load" });
  await p.waitForTimeout(3000);
  const consent = await p.locator("#scribe-consent").count();
  console.log("consent shown=" + consent);
  if (consent) {
    const t = await body();
    console.log("consent says stays on machine=" + t.includes("مش بيخرجوا منه"));
    console.log("consent names the address=" + t.includes("127.0.0.1:8777"));
    await p.screenshot({ path: "/downloads/ayadati-reception/K1-scribe-consent.png", fullPage: true });
    await p.locator("#scribe-consent-accept").click();
    await p.waitForTimeout(6000);
  }
  const down = await p.locator("#scribe-bridge-down").count();
  console.log("bridge-down panel=" + down);
  const t2 = await body();
  console.log("says what to do=" + (t2.includes("شغّل برنامج الجسر") && t2.includes("جرّب تاني")));
  console.log("recording button absent=" + ((await p.locator("#scribe-start").count()) === 0 && (await p.locator("#scribe-restart").count()) === 0));
  await p.screenshot({ path: "/downloads/ayadati-reception/K2-scribe-bridge-down.png", fullPage: true });
  // retry with the bridge still down keeps the same honest state
  if (await p.locator("#scribe-retry").count()) {
    await p.locator("#scribe-retry").click();
    await p.waitForTimeout(6000);
    console.log("still down after retry=" + (await p.locator("#scribe-bridge-down").count()));
  }
} catch (e) { console.log("FAILED " + e.message.slice(0, 200)); }
finally {
  await b.close();
  console.log("errors=" + JSON.stringify(errors));
  console.log("non-local requests=" + JSON.stringify([...new Set(foreign)]));
}
