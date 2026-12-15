import { chromium } from "playwright";
const BASE = process.env.WALK_BASE;
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG" })).newPage();
try {
  await p.goto(BASE, { waitUntil: "load" });

  await p.waitForTimeout(4000);
  console.log("landing=" + (await p.locator("#landing-screen").count()));
  console.log("floating links left=" + (await p.locator(".billing-gateway-link").count()));
  await p.screenshot({ path: "/downloads/ayadati-reception/80-landing.png", fullPage: true });
  await p.locator("#landing-book").click();
  await p.waitForTimeout(4000);
  console.log("book goes to=" + new URL(p.url()).hash);
  await p.goto(BASE, { waitUntil: "load" });
  await p.waitForTimeout(3000);
  await p.locator("#landing-register").click();
  await p.waitForTimeout(4000);
  console.log("register goes to=" + new URL(p.url()).hash);
} catch (e) { console.log("FAILED " + e.message.slice(0, 200)); }
finally { await b.close(); }
