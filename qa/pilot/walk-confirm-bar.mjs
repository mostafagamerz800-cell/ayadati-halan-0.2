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

  // sign-out: the bar comes down, choosing no keeps the session
  await p.goto(BASE + "#/settings", { waitUntil: "load" });
  await p.waitForTimeout(5000);
  await p.locator("#signout-ask").click();
  await p.waitForTimeout(700);
  const bar = p.locator("#confirm-bar");
  console.log("signout bar=" + (await bar.count()));
  const box = await bar.boundingBox();
  console.log("bar top=" + (box ? Math.round(box.y) : "-") + " text=" + (await bar.innerText()).replace(/\s+/g, " "));
  await p.screenshot({ path: "/downloads/ayadati-reception/F0-confirm-signout.png", fullPage: false });
  await p.locator("#confirm-no").click();
  await p.waitForTimeout(600);
  console.log("after no: bar=" + (await p.locator("#confirm-bar").count()) + " still in=" + (await p.locator("#app-bell").count()));

  // cancel an appointment: same bar
  await p.goto(BASE + "#/portals", { waitUntil: "load" });
  await p.waitForTimeout(7000);
  const cancel = p.getByRole("button", { name: "إلغاء الموعد" }).first();
  console.log("cancel buttons=" + (await cancel.count()));
  if (await cancel.count()) {
    await cancel.click();
    await p.waitForTimeout(700);
    console.log("cancel bar=" + (await p.locator("#confirm-bar").count()) + " text=" + (await p.locator("#confirm-bar").innerText().catch(() => "")).replace(/\s+/g, " "));
    await p.screenshot({ path: "/downloads/ayadati-reception/F1-confirm-cancel.png", fullPage: false });
    await p.locator(".confirm-outside").click({ position: { x: 10, y: 700 } });
    await p.waitForTimeout(600);
    console.log("tap outside dismisses=" + ((await p.locator("#confirm-bar").count()) === 0));
    console.log("appointment still there=" + (await p.getByRole("button", { name: "إلغاء الموعد" }).count()));
  }
} catch (e) { console.log("FAILED " + e.message.slice(0, 220)); }
finally { await b.close(); }
