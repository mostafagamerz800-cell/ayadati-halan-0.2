import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const BASE = process.env.WALK_BASE || "https://mostafagamerz800-cell.github.io/ayadati-preview/";
const cfg = JSON.parse(readFileSync("/tmp/profile.json", "utf8"));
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
  await p.goto(BASE + "#/clinic/profile", { waitUntil: "load" });
  await p.waitForTimeout(6000);
  console.log("url=" + p.url());
  console.log("price field=" + (await p.locator("#profile-price").count()));
  console.log("price before=" + (await p.locator("#profile-price").inputValue()));
  await p.locator("#profile-price").fill("200");
  await p.getByRole("button", { name: "احفظ بيانات العيادة", exact: true }).click();
  await p.waitForTimeout(8000);
  const body = (await p.locator("body").innerText()).replace(/\s+/g, " ");
  console.log("after save=" + body.slice(-400));
  await p.screenshot({ path: "/downloads/ayadati-reception/10-profile-price.png", fullPage: true });
} catch (e) { console.log("FAILED " + e.message.slice(0, 200)); }
finally { await b.close(); }
