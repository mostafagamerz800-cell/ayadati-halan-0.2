import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const BASE = process.env.WALK_BASE;
const c = JSON.parse(readFileSync("/tmp/bcwalk.json", "utf8"));
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG" })).newPage();
try {
  await p.goto(BASE + "#/doctor", { waitUntil: "load" });
  await p.waitForTimeout(2500);
  await p.locator("#auth-email").fill(c.eO);
  await p.locator("#auth-password").fill(c.pO);
  await p.locator(".auth-submit").click();
  await p.waitForTimeout(9000);
  console.log("signed in, queue rows=" + (await p.locator("article").count()));
  // the database becomes unreachable while the session is live
  await p.context().setOffline(true);
  await p.goto(BASE + "#/doctor", { waitUntil: "load" });
  await p.waitForTimeout(6000);
  const body = (await p.locator("body").innerText()).replace(/\s+/g, " ");
  console.log("after firestore goes away, screen says: " + body.slice(0, 260));
  await p.screenshot({ path: "/downloads/ayadati-reception/I0-outage-doctor.png", fullPage: false });
  // a write while the database is unreachable
  const examined = p.getByRole("button", { name: "تم الكشف" }).first();
  if (await examined.count()) {
    await examined.click();
    await p.waitForTimeout(4000);
    const after = (await p.locator("body").innerText()).replace(/\s+/g, " ");
    console.log("after a write while offline: " + after.slice(0, 200) + " ... " + after.slice(-260));
  } else {
    console.log("no rows to act on while offline");
  }
  await p.screenshot({ path: "/downloads/ayadati-reception/I1-outage-write.png", fullPage: false });
  // the patient side, same failure
  const q = await (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG" })).newPage();
  await q.context().setOffline(true);
  await q.goto(BASE + "#/directory", { waitUntil: "load" });
  await q.waitForTimeout(6000);
  console.log("patient directory while offline: " + (await q.locator("body").innerText()).replace(/\s+/g, " ").slice(-260));
  await q.screenshot({ path: "/downloads/ayadati-reception/I2-outage-directory.png", fullPage: false });
} catch (e) { console.log("FAILED " + e.message.slice(0, 200)); }
finally { await b.close(); }
