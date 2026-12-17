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
  await p.waitForTimeout(9000);
};
try {
  const pctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG" });
  const p = await pctx.newPage();
  await signIn(p, c.eP, c.pP);
  // 1. settings no longer carries sign-out
  await p.goto(BASE + "#/settings", { waitUntil: "load" });
  await p.waitForTimeout(5000);
  console.log("settings signout button=" + (await p.locator("#signout-ask").count()));
  // 2. the side menu carries it
  await p.locator("#app-menu-button").click();
  await p.waitForTimeout(700);
  console.log("menu signout=" + (await p.locator("#menu-signout").count()) + " menu=" + JSON.stringify(await p.locator(".app-sheet-link").allInnerTexts()));
  await p.screenshot({ path: "/downloads/ayadati-reception/G0-menu-signout.png", fullPage: false });
  await p.locator("#menu-signout").click();
  await p.waitForTimeout(700);
  console.log("confirm bar from menu=" + (await p.locator("#confirm-bar").count()));
  await p.locator("#confirm-no").click();
  await p.waitForTimeout(500);
  // 3. the logo on the personal page goes home
  await p.goto(BASE + "#/portals", { waitUntil: "load" });
  await p.waitForTimeout(7000);
  const brand = p.locator(".portal-brand").first();
  console.log("portal brand is link=" + (await brand.evaluate((el) => el.tagName)) + " href=" + (await brand.getAttribute("href")));
  console.log("portal header signout=" + (await p.locator('.portal-header button[aria-label="تسجيل الخروج"]').count()));
  await p.screenshot({ path: "/downloads/ayadati-reception/G1-portal-brand.png", fullPage: false });
  await brand.click();
  await p.waitForTimeout(5000);
  console.log("after logo tap hash=" + new URL(p.url()).hash);
  // 4. the floating chat button on a clinic page the patient booked with
  await p.goto(BASE + "#/directory", { waitUntil: "load" });
  await p.waitForTimeout(8000);
  // Any listed clinic will do: the walk tests the floating chat button, not one fixture's state.
  await p.locator(".clinic-card").first().waitFor({ timeout: 20000 });
  const card = p.locator(".clinic-card").first();
  await card.getByRole("button", { name: /احجز مع الطبيب/ }).click();
  await p.waitForTimeout(5000);
  console.log("chat fab=" + (await p.locator("#clinic-chat").count()));
  await p.screenshot({ path: "/downloads/ayadati-reception/G2-chat-fab.png", fullPage: false });
  if (await p.locator("#clinic-chat").count()) {
    await p.locator("#clinic-chat").click();
    await p.waitForTimeout(5000);
    console.log("after chat tap hash=" + new URL(p.url()).hash);
  }
  // a clinic the patient never booked with must not show it
  await p.goto(BASE + "#/directory", { waitUntil: "load" });
  await p.waitForTimeout(8000);
  const other = p.locator("article").filter({ hasText: "الزجازيج" }).first();
  if (await other.count()) {
    await other.getByRole("button", { name: /احجز مع الطبيب/ }).click();
    await p.waitForTimeout(5000);
    console.log("chat fab at a clinic with no booking=" + (await p.locator("#clinic-chat").count()));
  }
} catch (e) { console.log("FAILED " + e.message.slice(0, 220)); }
finally { await b.close(); }
