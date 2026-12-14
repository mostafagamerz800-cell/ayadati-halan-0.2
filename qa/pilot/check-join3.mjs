import { chromium } from "playwright";
const KEY = "AIzaSyBIDxmLw7IlaCZNnCtcD2uOq6wZIRGzP7A";
const PROJ = "calm-plate-hkm2h";
const DB = "ai-studio-remixremixayadat-d7b900d3-3da9-4bcf-a6c7-9461f16a89e0";
const BASE = "https://mostafagamerz800-cell.github.io/ayadati-preview/";
const email = `join3-${Date.now().toString().slice(-6)}@example.invalid`;
const pass = "WalkPass123456";
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const c = await b.newContext({ viewport: { width: 390, height: 844 }, locale: "ar-EG", timezoneId: "Africa/Cairo", isMobile: true, hasTouch: true });
const p = await c.newPage();
const logs = [];
p.on("console", (m) => { if (m.type() === "error") logs.push(m.text().slice(0, 200)); });
await p.goto(BASE + "#/portals", { waitUntil: "load" });
await p.getByRole("button", { name: "دخول بوابة المريض", exact: true }).click();
await p.getByRole("button", { name: "حساب جديد", exact: true }).click();
await p.locator("#auth-name").fill("سامي عبد الله");
await p.locator("#auth-email").fill(email);
await p.locator("#auth-password").fill(pass);
await p.locator(".auth-submit").click();
await p.waitForTimeout(5000);
console.log("SIGNED-UP", p.url());
await p.goto(BASE + "#/join", { waitUntil: "load" });
await p.waitForTimeout(4000);
const n = await p.locator("#clinic-name").count();
console.log("FORM-PRESENT", n);
if (n) {
  await p.locator("#clinic-name").fill("عيادة الفحص");
  await p.locator("#clinic-doctor").fill("سامي عبد الله");
  await p.locator("#clinic-specialty").selectOption({ index: 1 });
  await p.locator("#clinic-address").fill("١٢ شارع التحرير، الدقي، الجيزة");
  await p.locator("#clinic-maps").fill("https://maps.app.goo.gl/example");
  await p.locator("#clinic-phone").fill("01012345678");
  await p.locator(".auth-submit").click();
  await p.waitForTimeout(9000);
  await p.screenshot({ path: "/downloads/ayadati-live-walk/22-join-submit.png", fullPage: true });
  console.log("AFTER", (await p.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 300));
}
console.log("CONSOLE", JSON.stringify([...new Set(logs)].slice(0, 4)));
const si = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${KEY}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: pass, returnSecureToken: true }) });
const su = await si.json();
console.log("REST-SIGNIN", si.status, su.localId || JSON.stringify(su).slice(0, 120));
if (su.idToken) {
  const q = { structuredQuery: { from: [{ collectionId: "clinics" }], where: { fieldFilter: { field: { fieldPath: "ownerUid" }, op: "EQUAL", value: { stringValue: su.localId } } } } };
  const rq = await fetch(`https://firestore.googleapis.com/v1/projects/${PROJ}/databases/${DB}/documents:runQuery`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${su.idToken}` }, body: JSON.stringify(q) });
  const rb = await rq.json();
  const docs = (Array.isArray(rb) ? rb : []).map((x) => x.document).filter(Boolean);
  console.log("CLINICS-AS-OWNER", rq.status, docs.length, docs.map((d) => d.name.split("/").pop()).join(","));
  for (const d of docs) {
    const id = d.name.split("/").pop();
    const mem = await fetch(`https://firestore.googleapis.com/v1/projects/${PROJ}/databases/${DB}/documents/clinics/${id}/members/${su.localId}`, { headers: { authorization: `Bearer ${su.idToken}` } });
    console.log("MEMBER-DOC", id, mem.status, (await mem.text()).slice(0, 140));
  }
}
await b.close();
