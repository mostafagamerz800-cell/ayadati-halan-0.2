import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const BASE = process.env.WALK_BASE || "https://mostafagamerz800-cell.github.io/ayadati-preview/";
const cfg = JSON.parse(readFileSync("/tmp/doc-view.json", "utf8"));
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG" })).newPage();
p.on("console", (m) => { if (m.type() !== "log") console.log("CONSOLE " + m.type() + ": " + m.text().slice(0, 200)); });
try {
  await p.goto(BASE + "#/doctor", { waitUntil: "load" });
  await p.waitForTimeout(2500);
  await p.locator("#auth-email").fill(cfg.email);
  await p.locator("#auth-password").fill(cfg.password);
  await p.locator(".auth-submit").click();
  await p.waitForTimeout(8000);
  console.log("url=" + p.url());
  console.log("metrics=" + JSON.stringify(await p.locator(".portal-metric strong").evaluateAll((n) => n.map((x) => x.innerText.trim()))));
  console.log("rows=" + (await p.locator("[data-booking-id]").count()));
  console.log("buttons=" + JSON.stringify(await p.locator("button").evaluateAll((n) => n.map((x) => x.innerText.trim()).filter(Boolean))));
  const body = (await p.locator("body").innerText()).replace(/\s+/g, " ");
  console.log("body=" + body.slice(0, 300));
  const examined = p.getByRole("button", { name: "تم الكشف", exact: true });
  if (await examined.count()) { await examined.first().click(); await p.waitForTimeout(3500); }
  const paid = p.getByRole("button", { name: "تحصيل نقدي", exact: true });
  if (await paid.count()) { await paid.first().click(); await p.waitForTimeout(3500); }
  console.log("after clicks body=" + (await p.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 300));
  await p.screenshot({ path: "/downloads/ayadati-reception/09-doctor-view.png", fullPage: true });
} catch (e) { console.log("FAILED " + e.message.slice(0, 200)); }
finally { await b.close(); }
