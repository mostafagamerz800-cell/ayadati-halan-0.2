// Does the #/join clinic form actually create a clinic + doctor membership?
import { chromium } from "playwright";
const KEY = "AIzaSyBIDxmLw7IlaCZNnCtcD2uOq6wZIRGzP7A";
const PROJ = "calm-plate-hkm2h";
const DB = "ai-studio-remixremixayadat-d7b900d3-3da9-4bcf-a6c7-9461f16a89e0";
const email = `join-${Date.now().toString().slice(-6)}@example.invalid`;
const pass = "WalkPass123456";
const up = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${KEY}`, {
  method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ email, password: pass, returnSecureToken: true }),
});
const u = await up.json();
if (!u.idToken) { console.log("SIGNUP FAIL", JSON.stringify(u).slice(0, 200)); process.exit(1); }
console.log("uid", u.localId);
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "ar-EG", timezoneId: "Africa/Cairo", isMobile: true, hasTouch: true });
const p = await ctx.newPage();
p.on("pageerror", (e) => console.log("PAGEERROR", e.message.slice(0, 150)));
await p.goto("http://127.0.0.1:5055/index.html#/portals", { waitUntil: "load" });
await p.getByRole("button", { name: "دخول بوابة المريض", exact: true }).click();
await p.locator("#auth-email").fill(email);
await p.locator("#auth-password").fill(pass);
await p.locator(".auth-submit").click();
await p.waitForTimeout(4000);
await p.goto("http://127.0.0.1:5055/index.html#/join", { waitUntil: "load" });
await p.locator("#clinic-name").waitFor({ timeout: 20000 });
await p.locator("#clinic-name").fill("عيادة الفحص");
await p.locator("#clinic-doctor").fill("سامي عبد الله");
await p.locator("#clinic-specialty").selectOption({ index: 1 });
await p.locator("#clinic-address").fill("١٢ شارع التحرير، الدقي، الجيزة");
await p.locator("#clinic-maps").fill("https://maps.app.goo.gl/example");
await p.locator("#clinic-phone").fill("01012345678");
await p.locator(".auth-submit").click();
await p.waitForTimeout(7000);
await p.screenshot({ path: "/downloads/ayadati-live-walk/20-join-result.png", fullPage: true });
console.log("URL", p.url());
console.log("BODY", (await p.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 400));
// read back with the user's own token
const q = {
  structuredQuery: {
    from: [{ collectionId: "clinics" }],
    where: { fieldFilter: { field: { fieldPath: "ownerUid" }, op: "EQUAL", value: { stringValue: u.localId } } },
  },
};
const rq = await fetch(`https://firestore.googleapis.com/v1/projects/${PROJ}/databases/${DB}/documents:runQuery`, {
  method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${u.idToken}` },
  body: JSON.stringify(q),
});
const rb = await rq.json();
console.log("QUERY", rq.status, JSON.stringify(rb).slice(0, 400));
const docs = (Array.isArray(rb) ? rb : []).map((x) => x.document).filter(Boolean);
for (const d of docs) {
  const id = d.name.split("/").pop();
  const mem = await fetch(`https://firestore.googleapis.com/v1/projects/${PROJ}/databases/${DB}/documents/clinics/${id}/members/${u.localId}`, {
    headers: { authorization: `Bearer ${u.idToken}` },
  });
  const mb = await mem.json();
  console.log("MEMBER", id, mem.status, JSON.stringify(mb).slice(0, 200));
}
console.log("clinics-found", docs.length);
await browser.close();
