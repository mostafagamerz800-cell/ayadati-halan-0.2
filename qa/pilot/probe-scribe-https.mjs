// The one thing a local walk cannot prove: the published site is https, and the bridge is plain
// http on 127.0.0.1. This opens the LIVE preview over https with the stub bridge running and
// reports whether the browser let the page reach the bridge.
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const LIVE = "https://mostafagamerz800-cell.github.io/ayadati-preview/";
const c = JSON.parse(readFileSync("/tmp/bcwalk.json", "utf8"));
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox", "--disable-features=LocalNetworkAccessChecks"] });
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG" })).newPage();
const errors = [];
p.on("pageerror", (e) => errors.push("pageerror: " + e.message));
p.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text().slice(0, 160)); });
p.on("requestfailed", (r) => {
  if (r.url().includes("8765")) errors.push("failed: " + r.url() + " " + (r.failure()?.errorText || ""));
});
try {
  await p.goto(LIVE + "#/doctor", { waitUntil: "load" });
  await p.waitForTimeout(4000);
  await p.locator("#auth-email").fill(c.eO);
  await p.locator("#auth-password").fill(c.pO);
  await p.locator(".auth-submit").click();
  await p.waitForTimeout(9000);
  await p.goto(LIVE + "#/clinic/scribe", { waitUntil: "load" });
  await p.waitForTimeout(3000);
  if (await p.locator("#scribe-consent").count()) {
    await p.locator("#scribe-consent-accept").click();
    await p.waitForTimeout(7000);
  }
  console.log("visit picker (bridge reachable)=" + (await p.locator("#scribe-pick-visit").count()));
  console.log("bridge-down panel (blocked or not running)=" + (await p.locator("#scribe-bridge-down").count()));
  await p.screenshot({ path: "/downloads/ayadati-reception/K6-scribe-live-https.png", fullPage: true });
} catch (e) { console.log("FAILED " + e.message.slice(0, 200)); }
finally {
  await b.close();
  console.log("errors=" + JSON.stringify(errors.slice(0, 6)));
}
