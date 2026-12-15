import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const BASE = process.env.WALK_BASE;
const c = JSON.parse(readFileSync("/tmp/bcwalk.json", "utf8"));
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const ctx = await b.newContext({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  locale: "ar-EG",
  geolocation: { latitude: 30.0444, longitude: 31.2357 },
  permissions: ["geolocation"],
});
const p = await ctx.newPage();
try {
  await p.goto(BASE + "#/doctor", { waitUntil: "load" });
  await p.waitForTimeout(2500);
  await p.locator("#auth-email").fill(c.eP);
  await p.locator("#auth-password").fill(c.pP);
  await p.locator(".auth-submit").click();
  await p.waitForTimeout(7000);
  await p.goto(BASE + "#/directory", { waitUntil: "load" });
  await p.waitForTimeout(8000);
  const names = async () => (await p.locator(".clinic-card").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").slice(0, 34));
  console.log("cards before=" + JSON.stringify(await names()));
  await p.locator("#directory-use-my-place").click();
  await p.waitForTimeout(3000);
  console.log("note=" + (await p.locator("#directory-place-note").innerText().catch(() => "")));
  console.log("cards after=" + JSON.stringify(await names()));
  console.log("places=" + JSON.stringify(await p.locator(".clinic-card p[id^='place-']").allInnerTexts()));
  const order = (await p.locator(".clinic-card p[id^='place-']").allInnerTexts()).map((t) => {
    const m = t.match(/([0-9]+) كم/);
    return m ? Number(m[1]) : null;
  });
  const placed = order.filter((n) => n !== null);
  const ascending = placed.every((n, i) => i === 0 || placed[i - 1] <= n);
  console.log("distances=" + JSON.stringify(order) + " ascending=" + ascending + " unknownLast=" + (order.length > 0 && order[order.length - 1] === null));
  await p.screenshot({ path: "/downloads/ayadati-reception/70-home-list.png", fullPage: true });
  await p.locator("#directory-open-now").click();
  await p.waitForTimeout(2500);
  console.log("cards open-now=" + JSON.stringify(await names()));
  await p.screenshot({ path: "/downloads/ayadati-reception/71-open-now.png", fullPage: true });
} catch (e) { console.log("FAILED " + e.message.slice(0, 220)); }
finally { await b.close(); }
