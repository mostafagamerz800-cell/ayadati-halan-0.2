import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const BASE = process.env.WALK_BASE || "https://mostafagamerz800-cell.github.io/ayadati-preview/";
const c = JSON.parse(readFileSync("/tmp/bcwalk.json", "utf8"));
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG" });
const p = await ctx.newPage();
p.on("console", (m) => { if (m.type() === "error") console.log("CONSOLE " + m.text().slice(0, 160)); });
const signIn = async (page, email, password) => {
  await page.goto(BASE + "#/doctor", { waitUntil: "load" });
  await page.waitForTimeout(2500);
  await page.locator("#auth-email").fill(email);
  await page.locator("#auth-password").fill(password);
  await page.locator(".auth-submit").click();
  await page.waitForTimeout(7000);
};
try {
  await signIn(p, c.eO, c.pO);
  console.log("after signin=" + (await p.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 250));
  await p.goto(BASE + "#/clinic/profile", { waitUntil: "load" });
  await p.waitForTimeout(7000);
  console.log("profile page=" + (await p.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 350));
  p.setDefaultTimeout(8000);
  console.log("price before=" + (await p.locator("#profile-price").inputValue()));
  const before = Number(await p.locator("#profile-price").inputValue() || "0");
  const next = String(before + 10);
  console.log("new price=" + next);
  await p.locator("#profile-price").fill(next);
  await p.getByRole("button", { name: "احفظ بيانات العيادة", exact: true }).click();
  await p.waitForTimeout(9000);
  console.log("notice panel=" + (await p.locator("#price-notice").count()));
  const panel = (await p.locator("#price-notice").innerText().catch(() => "")).replace(/\s+/g, " ");
  console.log("notice text=" + panel.slice(0, 300));
  console.log("body has=" + (await p.locator("#price-notice-body").inputValue().catch(() => "")));
  await p.screenshot({ path: "/downloads/ayadati-reception/20-price-notice.png", fullPage: true });
  await p.locator("#price-notice-send").click();
  await p.waitForTimeout(7000);
  console.log("after send=" + (await p.locator("#price-notice").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 200));
  await p.screenshot({ path: "/downloads/ayadati-reception/21-price-notice-sent.png", fullPage: true });
  const q = await (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG" })).newPage();
  await signIn(q, c.eP, c.pP);
  await q.goto(BASE + "#/messages", { waitUntil: "load" });
  await q.waitForTimeout(9000);
  const body = (await q.locator("body").innerText()).replace(/\s+/g, " ");
  console.log("patient messages page=" + body.slice(0, 400));
  console.log("patient sees the clinic message=" + (body.includes("بقى") || body.includes("الكشف")));
  await q.screenshot({ path: "/downloads/ayadati-reception/22-patient-message.png", fullPage: true });
} catch (e) { console.log("FAILED " + e.message.slice(0, 300)); }
finally { await b.close(); }
