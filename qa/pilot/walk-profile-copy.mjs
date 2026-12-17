// The clinic profile screen, opened by its owner: the copy it shows, and that it still saves.
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const BASE = process.env.WALK_BASE;
const c = JSON.parse(readFileSync("/tmp/bcwalk.json", "utf8"));
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG" })).newPage();
const loud = [];
p.on("console", (m) => { if (m.type() === "error") loud.push(m.text().slice(0, 160)); });
p.on("pageerror", (e) => loud.push("pageerror: " + e.message.slice(0, 160)));
const text = async () => (await p.locator("body").innerText()).replace(/\s+/g, " ");
try {
  await p.goto(BASE + "#/doctor", { waitUntil: "load" });
  await p.waitForTimeout(2500);
  await p.locator("#auth-email").fill(c.eO);
  await p.locator("#auth-password").fill(c.pO);
  await p.locator(".auth-submit").click();
  await p.waitForTimeout(8000);
  await p.goto(BASE + "#/clinic/profile", { waitUntil: "load" });
  await p.waitForTimeout(6000);
  const t = await text();
  console.log("profile open=" + t.includes("بيانات العيادة"));
  const want = ["اسم الطبيب", "موعد الفتح", "موعد الإغلاق", "الاثنين", "الثلاثاء", "الأربعاء", "اختر التخصص", "ما سيقوله المساعد عن العيادة", "احفظ بيانات العيادة"];
  want.forEach((w) => console.log("  has '" + w + "'=" + t.includes(w)));
  // "الأربع" is a prefix of "الأربعاء", so the day check uses the old status words instead.
  const old = ["اسم الدكتور", "ميعاد الفتح", "ميعاد القفل", "الاتنين", "التلات", "اللي المساعد", "لسه مش متحدد", "اختار التخصص", "مقفول", "شغّال"];
  console.log("old wording gone=" + old.every((w) => !t.includes(w)) + " leftovers=" + JSON.stringify(old.filter((w) => t.includes(w))));
  console.log("fact sheet present=" + t.includes("التخصص المسجّل"));
  // Saving with the same values must still confirm, and say which of the two outcomes happened.
  await p.getByRole("button", { name: "احفظ بيانات العيادة" }).click();
  await p.waitForTimeout(6000);
  const after = await text();
  const saved = (after.match(/تم الحفظ[^.]{0,80}/) || [""])[0];
  console.log("save confirms=" + saved);
  await p.screenshot({ path: "/downloads/ayadati-reception/S1-profile.png", fullPage: true });
} catch (e) { console.log("FAILED " + e.message.slice(0, 200)); }
finally { await b.close(); console.log("console=" + JSON.stringify([...new Set(loud)].slice(0, 4))); }
