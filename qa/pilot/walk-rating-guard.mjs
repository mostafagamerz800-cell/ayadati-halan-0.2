import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const BASE = process.env.WALK_BASE;
const c = JSON.parse(readFileSync("/tmp/bcwalk.json", "utf8"));
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const signIn = async (p, email, pw) => {
  await p.goto(BASE + "#/doctor", { waitUntil: "load" });
  await p.waitForTimeout(2500);
  await p.locator("#auth-email").fill(email);
  await p.locator("#auth-password").fill(pw);
  await p.locator(".auth-submit").click();
  await p.waitForTimeout(8000);
};
try {
  const dctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG" });
  const d = await dctx.newPage();
  await signIn(d, c.eO, c.pO);
  await d.goto(BASE + "#/doctor", { waitUntil: "load" });
  await d.waitForTimeout(9000);
  const examined = d.getByRole("button", { name: "تم الكشف" }).first();
  console.log("examined buttons=" + (await examined.count()));
  if (await examined.count()) {
    await examined.click();
    await d.waitForTimeout(5000);
  }
  const pctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG" });
  const p = await pctx.newPage();
  await signIn(p, c.eP, c.pP);
  await p.goto(BASE + "#/portals", { waitUntil: "load" });
  await p.waitForTimeout(9000);
  console.log("rating groups=" + JSON.stringify(await p.locator(".visit-rating").evaluateAll((rows) => rows.map((r) => r.id))));
  console.log("unstamped visit offered stars=" + (await p.locator("#rate-past1").count()));
  const star = p.locator("#rate-bw1-5");
  console.log("can rate the examined visit=" + (await star.count()));
  if (await star.count()) {
    await star.click();
    await p.waitForTimeout(4000);
    console.log("after=" + (await p.locator("#rating-bw1").innerText().catch(() => "")).replace(/\s+/g, " "));
  }
  await p.screenshot({ path: "/downloads/ayadati-reception/97-rating-guard.png", fullPage: true });
} catch (e) { console.log("FAILED " + e.message.slice(0, 220)); }
finally { await b.close(); }
