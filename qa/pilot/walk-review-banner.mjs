import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const BASE = process.env.WALK_BASE;
const u = JSON.parse(readFileSync("/tmp/unverified.json", "utf8"));
const w = JSON.parse(readFileSync("/tmp/bcwalk.json", "utf8"));
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const signIn = async (p, email, pw) => {
  await p.goto(BASE + "#/doctor", { waitUntil: "load" });
  await p.waitForTimeout(2500);
  await p.locator("#auth-email").fill(email);
  await p.locator("#auth-password").fill(pw);
  await p.locator(".auth-submit").click();
  await p.waitForTimeout(9000);
};
try {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG" });
  const p = await ctx.newPage();
  await signIn(p, u.email, u.pw);
  await p.waitForTimeout(3000);
  console.log("banner for unverified clinic=" + (await p.locator("#review-banner").count()));
  console.log("text=" + (await p.locator("#review-banner").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 160));
  await p.screenshot({ path: "/downloads/ayadati-reception/H0-review-banner.png", fullPage: false });
  const vctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG" });
  const q = await vctx.newPage();
  await signIn(q, w.eO, w.pO);
  await q.waitForTimeout(3000);
  console.log("banner for a verified, listed clinic=" + (await q.locator("#review-banner").count()));
} catch (e) { console.log("FAILED " + e.message.slice(0, 200)); }
finally { await b.close(); }
