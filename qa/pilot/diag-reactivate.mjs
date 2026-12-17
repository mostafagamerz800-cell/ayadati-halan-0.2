// Diagnostic: reactivate the fixture clinic and leave it active, then look at what a visitor gets.
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const BASE = process.env.WALK_BASE;
const admin = JSON.parse(readFileSync("/tmp/walkadmin.json", "utf8"));
const CLINIC = "clinic-bw-336479";
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const loud = [];
const p = await (await b.newContext({ viewport: { width: 1280, height: 900 }, locale: "ar-EG" })).newPage();
p.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") loud.push(m.type() + ": " + m.text().slice(0, 240)); });
try {
  await p.goto(BASE + "#/doctor", { waitUntil: "load" });
  await p.waitForTimeout(2500);
  await p.locator("#auth-email").fill(admin.email);
  await p.locator("#auth-password").fill(admin.password);
  await p.locator(".auth-submit").click();
  await p.waitForTimeout(8000);
  await p.goto(BASE + "#/admin", { waitUntil: "load" });
  await p.waitForTimeout(7000);
  const row = p.locator(`article[data-clinic-id="${CLINIC}"]`);
  await row.waitFor({ timeout: 20000 });
  console.log("status before=" + (await row.locator(".admin-status").innerText()).trim());
  await row.locator(`#clinic-toggle-${CLINIC}`).click();
  await p.waitForTimeout(6000);
  console.log("status after=" + (await row.locator(".admin-status").innerText()).trim());
  console.log("admin page error text=" + (await p.locator("body").innerText()).replace(/\s+/g, " ").match(/(اترجعت|ما رجعتش|السبب[^.]{0,80})/g));
  const v = await (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG" })).newPage();
  await v.goto(BASE + "#/directory", { waitUntil: "load" });
  await v.waitForTimeout(15000);
  const cards = (await v.locator(".clinic-card").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").slice(0, 50));
  console.log("visitor cards=" + cards.length + " " + JSON.stringify(cards));
} catch (e) { console.log("FAILED " + e.message.slice(0, 200)); }
finally { await b.close(); console.log("console=" + JSON.stringify([...new Set(loud)].filter((m) => !m.includes("doctor queue filter")).slice(0, 6))); }
