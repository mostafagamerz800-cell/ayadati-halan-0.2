import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const BASE = process.env.WALK_BASE;
const me = JSON.parse(readFileSync("/tmp/recwalk.json", "utf8"));
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG" })).newPage();
try {
  await p.goto(BASE + "#/doctor", { waitUntil: "load" });
  await p.waitForTimeout(2500);
  await p.locator("#auth-email").fill(me.email);
  await p.locator("#auth-password").fill(me.password);
  await p.locator(".auth-submit").click();
  await p.waitForTimeout(8000);
  await p.goto(BASE + "#/reception", { waitUntil: "load" });
  await p.waitForTimeout(8000);
  const info = await p.evaluate(() => {
    const fixed = [...document.querySelectorAll("*")].filter((el) => getComputedStyle(el).position === "fixed").map((el) => ({ cls: el.className && String(el.className).slice(0, 60), tag: el.tagName, top: Math.round(el.getBoundingClientRect().top), h: Math.round(el.getBoundingClientRect().height) }));
    return { bodyPad: getComputedStyle(document.body).paddingBottom, fixed: fixed.slice(0, 8), scrollH: document.body.scrollHeight, vh: innerHeight };
  });
  console.log(JSON.stringify(info, null, 1));
} catch (e) { console.log("FAILED " + e.message.slice(0, 200)); }
finally { await b.close(); }
