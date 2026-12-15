import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const BASE = process.env.WALK_BASE;
const c = JSON.parse(readFileSync("/tmp/bcwalk.json", "utf8"));
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG" });
const signIn = async (p, email, pw) => {
  await p.goto(BASE + "#/doctor", { waitUntil: "load" });
  await p.waitForTimeout(2500);
  await p.locator("#auth-email").fill(email);
  await p.locator("#auth-password").fill(pw);
  await p.locator(".auth-submit").click();
  await p.waitForTimeout(7000);
};
const nextDow = (dow) => { const d = new Date(); d.setDate(d.getDate() + ((dow - d.getDay() + 7) % 7 || 7)); return d.toISOString().slice(0, 10); };
const friday = nextDow(5), sunday = nextDow(0);
try {
  const o = await ctx.newPage();
  await signIn(o, c.eO, c.pO);
  await o.goto(BASE + "#/clinic/profile", { waitUntil: "load" });
  await o.waitForTimeout(6000);
  console.log("schedule fields=" + (await o.locator("#profile-open-from").count()) + (await o.locator("#profile-slot-minutes").count()) + (await o.locator(".clinic-day").count()));
  await o.locator("#profile-slot-minutes").selectOption("10");
  if ((await o.locator("#day-الجمعة").getAttribute("aria-pressed")) !== "true") {
    await o.locator("#day-الجمعة").click();
  }
  await o.waitForTimeout(400);
  console.log("friday marked closed=" + (await o.locator("#day-الجمعة").getAttribute("aria-pressed")));
  await o.getByRole("button", { name: "احفظ بيانات العيادة", exact: true }).click();
  await o.waitForTimeout(8000);
  const savedText = (await o.locator(".clinic-profile").innerText()).replace(/\s+/g, " ");
  console.log("saved=" + savedText.includes("اتحفظ") + " | error=" + savedText.includes("ما اتحفظش"));
  await o.screenshot({ path: "/downloads/ayadati-reception/40-schedule.png", fullPage: true });

  const pctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG" });
  const p = await pctx.newPage();
  await signIn(p, c.eP, c.pP);
  await p.goto(BASE + "#/directory", { waitUntil: "load" });
  await p.waitForTimeout(7000);
  const walkCard = p.locator("article").filter({ hasText: "شارع الجيش" }).first();
  console.log("walk card=" + (await walkCard.count()));
  await walkCard.getByRole("button", { name: /احجز مع الدكتور/ }).click();
  await p.waitForTimeout(5000);
  await p.locator("#booking-day").fill(friday);
  await p.waitForTimeout(6000);
  console.log("friday slots=" + (await p.locator(".slot-chip").count()));
  const body = (await p.locator("body").innerText()).replace(/\s+/g, " ");
  console.log("closed day message=" + body.includes("مفيش مواعيد فاضية"));
  await p.screenshot({ path: "/downloads/ayadati-reception/41-closed-day.png", fullPage: true });
  await p.locator("#booking-day").fill(sunday);
  await p.waitForTimeout(6000);
  const chips = await p.locator(".slot-chip").allInnerTexts();
  console.log("sunday slots=" + chips.length + " first=" + chips.slice(0, 3).join(","));
} catch (e) { console.log("FAILED " + e.message.slice(0, 240)); }
finally { await b.close(); }
