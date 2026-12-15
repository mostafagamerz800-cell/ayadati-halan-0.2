import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const BASE = process.env.WALK_BASE;
const c = JSON.parse(readFileSync("/tmp/bcwalk.json", "utf8"));
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG" })).newPage();
try {
  await p.goto(BASE + "#/doctor", { waitUntil: "load" });
  await p.waitForTimeout(2500);
  await p.locator("#auth-email").fill(c.eP);
  await p.locator("#auth-password").fill(c.pP);
  await p.locator(".auth-submit").click();
  await p.waitForTimeout(8000);
  await p.goto(BASE + "#/portals", { waitUntil: "load" });
  await p.waitForTimeout(8000);
  console.log("star groups=" + (await p.locator(".visit-rating").count()));
  console.log("ids=" + JSON.stringify(await p.locator(".visit-rating").evaluateAll((rows) => rows.map((r) => r.id))));
  await p.screenshot({ path: "/downloads/ayadati-reception/95-rate.png", fullPage: true });
  const star = p.locator("#rate-past1-3");
  if (await star.count()) {
    await star.click();
    await p.waitForTimeout(4000);
    console.log("after rating=" + (await p.locator("#rating-past1").innerText().catch(() => "")).replace(/\s+/g, " "));
  } else {
    console.log("no star button for past1");
  }
  await p.goto(BASE + "#/directory", { waitUntil: "load" });
  await p.waitForTimeout(8000);
  console.log("card stars=" + JSON.stringify(await p.locator(".clinic-card p[id^='stars-']").allInnerTexts()));
  await p.locator("#directory-stars").selectOption("4");
  await p.waitForTimeout(2000);
  console.log("cards with 4+=" + (await p.locator(".clinic-card").count()));
  await p.screenshot({ path: "/downloads/ayadati-reception/96-rating-card.png", fullPage: true });
} catch (e) { console.log("FAILED " + e.message.slice(0, 200)); }
finally { await b.close(); }
