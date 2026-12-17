// The five queue actions, clicked for real on the fixture's two bookings.
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const BASE = process.env.WALK_BASE;
const me = JSON.parse(readFileSync("/tmp/recwalk.json", "utf8"));
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG" })).newPage();
const loud = [];
p.on("console", (m) => { if (m.type() === "error") loud.push(m.text().slice(0, 160)); });
p.on("pageerror", (e) => loud.push("pageerror: " + e.message.slice(0, 160)));
const row = (id) => p.locator(`article[data-booking-id="${id}"]`);
const buttons = async (id) => (await row(id).locator("button").allInnerTexts()).map((x) => x.trim());
const badge = async (id) => (await row(id).innerText()).replace(/\s+/g, " ").slice(0, 60);
try {
  await p.goto(BASE + "#/doctor", { waitUntil: "load" });
  await p.waitForTimeout(2500);
  await p.locator("#auth-email").fill(me.email);
  await p.locator("#auth-password").fill(me.password);
  await p.locator(".auth-submit").click();
  await p.waitForTimeout(8000);
  await p.goto(BASE + "#/reception", { waitUntil: "load" });
  await p.waitForTimeout(8000);

  // 1. arrival
  console.log("bw1 before=" + JSON.stringify(await buttons("bw1")));
  await row("bw1").getByRole("button", { name: "تسجيل الوصول" }).click();
  await p.waitForTimeout(4000);
  console.log("bw1 after arrival=" + JSON.stringify(await buttons("bw1")) + " | " + (await badge("bw1")));

  // 2. examined
  if ((await buttons("bw1")).includes("تم الكشف")) {
    await row("bw1").getByRole("button", { name: "تم الكشف" }).click();
    await p.waitForTimeout(4500);
    console.log("bw1 after examined=" + JSON.stringify(await buttons("bw1")) + " | " + (await badge("bw1")));
  } else console.log("bw1 examined button missing");

  // 3. cash collection
  if ((await buttons("bw1")).includes("تحصيل نقدي")) {
    await row("bw1").getByRole("button", { name: "تحصيل نقدي" }).click();
    await p.waitForTimeout(4000);
    console.log("bw1 after cash=" + JSON.stringify(await buttons("bw1")));
  } else console.log("bw1 cash button missing after examined");

  // 4. cancel the second booking
  console.log("past1 before=" + JSON.stringify(await buttons("past1")));
  await row("past1").getByRole("button", { name: "إلغاء" }).click();
  await p.waitForTimeout(4000);
  console.log("past1 after cancel=" + JSON.stringify(await buttons("past1")) + " | " + (await badge("past1")));
} catch (e) { console.log("FAILED " + e.message.slice(0, 200)); }
finally { await b.close(); console.log("console=" + JSON.stringify([...new Set(loud)].slice(0, 4))); }
