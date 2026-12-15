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
  for (const route of ["#/portals", "#/directory", "#/messages"]) {
    await p.goto(BASE + route, { waitUntil: "load" });
    await p.waitForTimeout(5000);
    const bar = p.locator(".app-bottom-bar");
    const n = await bar.count();
    const box = n ? await bar.boundingBox() : null;
    console.log(route, "bar=" + n, "top=" + (box ? Math.round(box.y) : "-"), "labels=" + (n ? (await bar.innerText()).replace(/\s+/g, "|") : ""));
    console.log(route, "old floating bar=" + (await p.locator(".pilot-messages-bar").count()));
    await p.screenshot({ path: `/downloads/ayadati-reception/30-bar-${route.replace(/[#/]/g, "")}.png`, fullPage: false });
  }
} catch (e) { console.log("FAILED " + e.message.slice(0, 200)); }
finally { await b.close(); }
