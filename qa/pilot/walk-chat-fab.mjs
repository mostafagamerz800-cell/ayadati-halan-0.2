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
  await p.waitForTimeout(9000);
  await p.goto(BASE + "#/directory", { waitUntil: "load" });
  await p.waitForTimeout(9000);
  console.log("cards=" + (await p.locator("article").count()));
  const titles = await p.locator(".clinic-card").allInnerTexts();
  console.log("first cards=" + JSON.stringify(titles.map((t) => t.replace(/\s+/g, " ").slice(0, 30))));
  // open the clinic the patient actually booked with, straight from the walk data
  await p.goto(BASE + "#/directory/" + c.cid, { waitUntil: "load" });
  await p.waitForTimeout(9000);
  console.log("clinic page=" + (await p.locator(".directory-clinic-page").count()));
  const walk = p.locator(".directory-clinic-page").first();
  console.log("walk card=" + (await walk.count()));
  if (await walk.count()) {
    console.log("chat fab=" + (await p.locator("#clinic-chat").count()));
    await p.screenshot({ path: "/downloads/ayadati-reception/G2-chat-fab.png", fullPage: false });
    if (await p.locator("#clinic-chat").count()) {
      await p.locator("#clinic-chat").click();
      await p.waitForTimeout(5000);
      console.log("after chat tap hash=" + new URL(p.url()).hash);
    }
  }
  await p.goto(BASE + "#/directory/clinic-zwqjk5b2sq", { waitUntil: "load" });
  await p.waitForTimeout(9000);
  console.log("no booking at his clinic: fab=" + (await p.locator("#clinic-chat").count()) + " page=" + (await p.locator(".directory-clinic-page").count()));
  await p.screenshot({ path: "/downloads/ayadati-reception/G3-no-chat.png", fullPage: false });
} catch (e) { console.log("FAILED " + e.message.slice(0, 200)); }
finally { await b.close(); }
