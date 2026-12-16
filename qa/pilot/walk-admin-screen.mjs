// The admin screen, opened by an account that is admin only because admins/{uid} exists.
// Proves the flag works end to end and shows what the screen actually gets from the rules.
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const BASE = process.env.WALK_BASE;
const admin = JSON.parse(readFileSync("/tmp/walkadmin.json", "utf8"));
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const p = await (await b.newContext({ viewport: { width: 1280, height: 900 }, locale: "ar-EG" })).newPage();
const errors = [];
p.on("pageerror", (e) => errors.push("pageerror: " + e.message));
p.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text().slice(0, 180)); });
const body = async () => (await p.locator("body").innerText()).replace(/\s+/g, " ");
try {
  await p.goto(BASE + "#/doctor", { waitUntil: "load" });
  await p.waitForTimeout(2500);
  await p.locator("#auth-email").fill(admin.email);
  await p.locator("#auth-password").fill(admin.password);
  await p.locator(".auth-submit").click();
  await p.waitForTimeout(8000);
  await p.goto(BASE + "#/admin", { waitUntil: "load" });
  await p.waitForTimeout(7000);
  const t = await body();
  console.log("refused panel=" + t.includes("لحساب الإدارة فقط"));
  console.log("admin screen open=" + !t.includes("لحساب الإدارة فقط"));
  console.log("screen text=" + t.slice(0, 220));
  console.log("error line on screen=" + (t.includes("تعذر") || t.includes("مش متاح")));
  await p.screenshot({ path: "/downloads/ayadati-reception/L1-admin-screen.png", fullPage: true });
} catch (e) { console.log("FAILED " + e.message.slice(0, 200)); }
finally {
  await b.close();
  console.log("errors=" + JSON.stringify([...new Set(errors)].slice(0, 6)));
}
