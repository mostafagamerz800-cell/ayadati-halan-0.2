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
  await p.waitForTimeout(7000);
  await p.goto(BASE + "#/portals", { waitUntil: "load" });
  await p.waitForTimeout(6000);
  const talk = p.getByRole("button", { name: "تواصل مع العيادة" }).first();
  console.log("talk button on the row=" + (await talk.count()));
  await p.screenshot({ path: "/downloads/ayadati-reception/34-talk-row.png", fullPage: true });
  await talk.click();
  await p.waitForTimeout(6000);
  console.log("hash=" + new URL(p.url()).hash);
  const body = (await p.locator("body").innerText()).replace(/\s+/g, " ");
  console.log("messages page open=" + body.includes("الرسائل"));
  console.log("clinic thread present=" + (body.includes("عيادة") || body.includes("clinic-bw")));
  await p.screenshot({ path: "/downloads/ayadati-reception/35-talk-opened.png", fullPage: true });
} catch (e) { console.log("FAILED " + e.message.slice(0, 200)); }
finally { await b.close(); }
