import { chromium } from "playwright";
const BASE = process.env.WALK_BASE;
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG" })).newPage();
try {
  await p.goto(BASE + "#/directory", { waitUntil: "load" });
  await p.waitForTimeout(11000);
  const cards = await p.locator(".clinic-card").allInnerTexts();
  console.log("cards=" + cards.length);
  cards.forEach((t, i) => console.log(" card" + i + "=" + t.replace(/\s+/g, " ")));
  const body = (await p.locator("body").innerText()).replace(/\s+/g, " ");
  console.log("body has الخطوة=" + body.includes("الخطوة"));
  console.log("body has 950141=" + body.includes("950141"));
  const m = body.match(/.{0,80}الخطوة.{0,80}/);
  console.log("context=" + (m ? m[0] : "none"));
} catch (e) { console.log("FAILED " + e.message.slice(0, 200)); }
finally { await b.close(); }
