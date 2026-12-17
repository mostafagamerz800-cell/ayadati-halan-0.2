import { chromium } from "playwright";
const BASE = process.env.WALK_BASE;
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, locale: "ar-EG" })).newPage();
for (const h of ["#/portals", "#/gateway", "#/join", "#/doctor"]) {
  await p.goto(BASE + h, { waitUntil: "load" });
  await p.waitForTimeout(2500);
  const t = (await p.locator("body").innerText()).replace(/\s+/g, " ");
  const btns = await p.locator("button, a.portal-button").allInnerTexts();
  console.log(h + " -> " + t.slice(0, 110) + " | controls=" + JSON.stringify(btns.map((x) => x.trim()).slice(0, 6)));
}
await b.close();
