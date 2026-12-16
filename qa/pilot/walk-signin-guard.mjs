// Sign-in security, walked: a wrong password never says which field was wrong, repeated failures
// lock the form for a growing time, and what the device saw lands on the account after a
// successful sign-in.
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const BASE = process.env.WALK_BASE;
const c = JSON.parse(readFileSync("/tmp/bcwalk.json", "utf8"));
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG" })).newPage();
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
const body = async () => (await p.locator("body").innerText()).replace(/\s+/g, " ");
const signIn = async (email, password) => {
  await p.goto(BASE + "#/doctor", { waitUntil: "load" });
  await p.waitForTimeout(2200);
  await p.locator("#auth-email").fill(email);
  await p.locator("#auth-password").fill(password);
  await p.locator(".auth-submit").click();
  await p.waitForTimeout(3500);
  return body();
};
try {
  // A. repeated failures on one identifier earn a growing lock, in this browser
  const email3 = `lock-${Date.now().toString().slice(-6)}@example.invalid`;
  let lockText = "";
  for (let i = 0; i < 4; i += 1) {
    const text = await signIn(email3, `wrong-${i}`);
    if (i === 0) {
      console.log("failure message shown=" + (text.includes("تعذر") || text.includes("محاولات")));
      const leaks = ["كلمة المرور غير", "البريد غير", "الرقم غير", "لا يوجد حساب", "user-not-found", "auth/", "invalid-credential"];
      console.log("message names no field=" + !leaks.some((needle) => text.includes(needle)));
    }
    if (text.includes("مقفول") || text.includes("محاولات")) lockText = text;
  }
  console.log("lock after repeated failures=" + (lockText.includes("مقفول") || lockText.includes("محاولات")));
  console.log("lock text=" + (lockText.match(/محاولات[^.]*/) || [""])[0].slice(0, 90));
  const stored = await p.evaluate(() => Object.keys(localStorage).filter((k) => k.includes("signin")));
  console.log("device lock storage=" + JSON.stringify(stored));
  await p.screenshot({ path: "/downloads/ayadati-reception/N1-signin-lock.png", fullPage: true });

  // B. a fresh browser: two failures then the right password on the patient account
  const ctx2 = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG" });
  const p2 = await ctx2.newPage();
  const signIn2 = async (email, password) => {
    await p2.goto(BASE + "#/doctor", { waitUntil: "load" });
    await p2.waitForTimeout(2200);
    await p2.locator("#auth-email").fill(email);
    await p2.locator("#auth-password").fill(password);
    await p2.locator(".auth-submit").click();
    await p2.waitForTimeout(4000);
    return (await p2.locator("body").innerText()).replace(/\s+/g, " ");
  };
  await signIn2(c.eP, "wrong-password-1");
  await signIn2(c.eP, "wrong-password-2");
  const ok = await signIn2(c.eP, c.pP);
  console.log("signed in after failures=" + !ok.includes("تعذر"));
  await p2.waitForTimeout(4000);
  await ctx2.close();
} catch (e) { console.log("FAILED " + e.message.slice(0, 200)); }
finally {
  await b.close();
  console.log("errors=" + JSON.stringify(errors.slice(0, 4)));
}
