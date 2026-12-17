// The clinic's billing screen, opened by the fixture owner: it renders, and it says what it means.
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
  await p.goto(BASE + "#/billing", { waitUntil: "load" });
  await p.waitForTimeout(5000);
  const t = await text();
  console.log("billing open=" + t.includes("محاسبة الأطباء بالحجز"));
  console.log("brand untouched=" + t.includes("عيادتي حالا"));
  const want = ["هذه أرقام مبدئية", "قائمة الأطباء", "كشف طبيب واحد", "هذه البيانات على هذا الجهاز", "سجّل حجزاً", "اطرح حجزاً", "طريقة التحصيل", "تم النسخ"];
  want.forEach((w) => console.log("  has '" + w + "'=" + t.includes(w)));
  const old = ["دي أرقام مبدئية", "قائمة الدكاترة", "كشف دكتور واحد", "البيانات دي على الجهاز ده", "محاسبة الدكاترة", "لسه مفيش دكاترة", "اتنسخ"];
  console.log("old wording gone=" + old.every((w) => !t.includes(w)) + " leftovers=" + JSON.stringify(old.filter((w) => t.includes(w))));
  console.log("copy button present=" + (await p.getByRole("button", { name: "انسخ الكشف" }).count()));
  await p.getByRole("button", { name: "املأ بيانات تجريبية للعرض" }).click();
  await p.waitForTimeout(1500);
  console.log("demo data fills=" + (await text()).includes("د. أحمد سامي"));
  // The statement and the entry form only render once a doctor is selected.
  await p.locator(".bill-doctor-row, .bill-doctors button, .bill-table button").first().click().catch(() => {});
  await p.waitForTimeout(1500);
  const t2 = await text();
  ["كشف طبيب واحد", "طريقة التحصيل", "انسخ الكشف", "سجّل حجزاً", "اطرح حجزاً"].forEach((w) => console.log("  after select has '" + w + "'=" + t2.includes(w)));
  await p.screenshot({ path: "/downloads/ayadati-reception/R1-billing.png", fullPage: true });
} catch (e) { console.log("FAILED " + e.message.slice(0, 200)); }
finally { await b.close(); console.log("console=" + JSON.stringify([...new Set(loud)].slice(0, 4))); }
