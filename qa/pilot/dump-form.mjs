import { chromium } from "playwright";
import { readFileSync, writeFileSync } from "node:fs";
const BASE = "https://mostafagamerz800-cell.github.io/ayadati-preview/";
const AT = readFileSync("/tmp/at.txt", "utf8").trim();
const PROJ = "calm-plate-hkm2h";
const stamp = Date.now().toString().slice(-6);
const DOC = `form-${stamp}@example.invalid`, PAT = `pform-${stamp}@example.invalid`, PASS = "WalkPass123456";
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const mk = async () => { const c = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG", timezoneId: "Africa/Cairo" }); return c.newPage(); };
const doc = await mk();
await doc.goto(BASE + "#/portals", { waitUntil: "load" });
await doc.waitForTimeout(3000);
await doc.getByRole("button", { name: "دخول بوابة الدكتور", exact: true }).click();
await doc.waitForTimeout(2000);
await doc.locator(".auth-mode button", { hasText: "حساب جديد" }).first().click();
await doc.waitForTimeout(1500);
await doc.locator("#auth-name").fill("سامي عبد الله");
await doc.locator("#auth-email").fill(DOC);
await doc.locator("#auth-password").fill(PASS);
await doc.locator(".auth-submit").click();
await doc.waitForTimeout(5000);
await doc.locator("#clinic-name").fill("عيادة النموذج");
await doc.locator("#clinic-doctor").fill("سامي عبد الله");
await doc.locator("#clinic-specialty").selectOption({ index: 1 });
await doc.locator("#clinic-address").fill("شارع التحرير");
await doc.locator("#clinic-maps").fill("https://maps.app.goo.gl/example");
await doc.locator("#clinic-phone").fill("01012345678");
await doc.locator(".auth-submit").click();
await doc.waitForTimeout(7000);
const q = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${PROJ}/accounts:query`, { method: "POST", headers: { authorization: `Bearer ${AT}`, "content-type": "application/json" }, body: JSON.stringify({ limit: "300" }) });
const me = ((await q.json()).userInfo || []).find((u) => u.email === DOC);
await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${PROJ}/accounts:update`, { method: "POST", headers: { authorization: `Bearer ${AT}`, "content-type": "application/json" }, body: JSON.stringify({ localId: me.localId, emailVerified: true }) });
await doc.goto(BASE + "#/clinic/profile", { waitUntil: "load" });
await doc.waitForTimeout(3500);
const sb = doc.getByRole("button", { name: "احفظ بيانات العيادة", exact: true });
if (await sb.count()) { await sb.click(); await doc.waitForTimeout(7000); }
console.log("OWNER", DOC);
// patient side
const pat = await mk();
await pat.goto(BASE + "#/portals", { waitUntil: "load" });
await pat.waitForTimeout(2500);
await pat.getByRole("button", { name: "مريض جديد؟ اعمل حساب", exact: true }).click();
await pat.locator("#auth-name").fill("منى عبد الرحمن");
await pat.locator("#auth-email").fill(PAT);
await pat.locator("#auth-password").fill(PASS);
await pat.locator(".auth-submit").click();
await pat.waitForTimeout(5000);
await pat.goto(BASE + "#/directory", { waitUntil: "load" });
await pat.waitForTimeout(5000);
const cards = await pat.locator(".clinic-card").count();
console.log("CARDS", cards);
if (cards) {
  await pat.getByRole("button", { name: "احجز مع الدكتور", exact: true }).first().click();
  await pat.waitForTimeout(4000);
  const dump = await pat.evaluate(() => {
    const out = [];
    document.querySelectorAll("input,select,textarea,button,[role=button]").forEach((el) => {
      const r = el.getBoundingClientRect();
      out.push({
        tag: el.tagName.toLowerCase(),
        id: el.id || "",
        name: el.getAttribute("name") || "",
        type: el.getAttribute("type") || "",
        placeholder: el.getAttribute("placeholder") || "",
        label: (el.innerText || "").trim().slice(0, 40),
        cls: (el.className || "").toString().slice(0, 40),
        y: Math.round(r.top + window.scrollY),
      });
    });
    return out;
  });
  writeFileSync("/downloads/form-dump.json", JSON.stringify(dump, null, 1));
  console.log("DUMP", JSON.stringify(dump.filter((d) => d.tag !== "button" || d.label).slice(0, 40)));
}
await b.close();
