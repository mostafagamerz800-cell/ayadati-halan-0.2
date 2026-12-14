import { chromium } from "playwright";
const PREV = { key: "AIzaSyBIDxmLw7IlaCZNnCtcD2uOq6wZIRGzP7A" }; // calm-plate-hkm2h
const LIVE = { key: "AIzaSyCvpYceCYfQr7JEz_mpef_Y7WWiTk1iXQ0" }; // ayadati-halan
const BASE = "https://mostafagamerz800-cell.github.io/ayadati-preview/";
const email = `probe-${Date.now().toString().slice(-6)}@example.invalid`;
const pass = "WalkPass123456";
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const c = await b.newContext({ viewport: { width: 390, height: 844 }, locale: "ar-EG", timezoneId: "Africa/Cairo", isMobile: true, hasTouch: true });
const p = await c.newPage();
const errs = [];
p.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 120)); });
await p.goto(BASE + "#/portals", { waitUntil: "load" });
await p.getByRole("button", { name: "دخول بوابة المريض", exact: true }).click();
await p.getByRole("button", { name: "حساب جديد", exact: true }).click();
await p.locator("#auth-name").fill("مريض الفحص");
await p.locator("#auth-email").fill(email);
await p.locator("#auth-password").fill(pass);
await p.locator(".auth-submit").click();
await p.waitForTimeout(6000);
console.log("AFTER-SIGNUP-URL", p.url());
await p.screenshot({ path: "/downloads/ayadati-live-walk/40-repoint-signup.png", fullPage: true });
const sign = async (key) => {
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${key}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: pass, returnSecureToken: true }) });
  const j = await r.json();
  return [r.status, j.localId || (j.error && j.error.message)];
};
console.log("EMAIL", email);
console.log("IN-PREVIEW-PROJECT", JSON.stringify(await sign(PREV.key)));
console.log("IN-LIVE-PROJECT", JSON.stringify(await sign(LIVE.key)));
console.log("CONSOLE", JSON.stringify([...new Set(errs)].slice(0, 3)));
await b.close();
