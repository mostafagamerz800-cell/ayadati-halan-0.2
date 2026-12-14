// Staff portals (doctor and reception) at phone width and at desktop width.
// Also exercises the bounded staff queue read with real bookings in it.
import { spawn } from "node:child_process";
import { chromium } from "playwright";
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, setDoc } from "firebase/firestore";
import { readFileSync, writeFileSync, copyFileSync, mkdirSync } from "node:fs";

const env = await initializeTestEnvironment({
  projectId: "demo-ayadati-secure",
  firestore: { host: "127.0.0.1", port: 8081, rules: readFileSync("firestore.rules", "utf8") },
});
mkdirSync("/downloads/ayadati-staff-phone", { recursive: true });

const previous = readFileSync("index.html");
copyFileSync("index.source.html", "index.html");
const vite = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--host", "127.0.0.1", "--port", "4178", "--strictPort"], {
  stdio: "ignore",
  env: { ...process.env, VITE_SECURE_PILOT: "true", VITE_PILOT_EMULATOR: "true" },
});
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });

// Create the reception account through the auth emulator's REST API so we hold its uid.
async function createUser(email, password) {
  const res = await fetch("http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  const body = await res.json();
  if (!body.localId) console.log("AUTH-SIGNUP-FAILED:", JSON.stringify(body).slice(0, 200));
  return body.localId || "";
}

try {
  let ready = false;
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch("http://127.0.0.1:4178")).ok) { ready = true; break; } } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  if (!ready) throw Error("vite did not start");

  for (const width of [390, 1280]) {
    await env.clearFirestore();
    const docEmail = `staff-doc-${width}@example.invalid`;
    const recEmail = `staff-rec-${width}@example.invalid`;

    // --- doctor: create the clinic the way a doctor does ---
    const dctx = await browser.newContext({ viewport: { width, height: 900 }, locale: "ar-EG", timezoneId: "Africa/Cairo" });
    const dpage = await dctx.newPage();
    dpage.on("pageerror", (e) => console.log(`PAGEERROR-${width}:`, e.message));
    await dpage.goto("http://127.0.0.1:4178/#/portals");
    await dpage.getByRole("button", { name: "دخول بوابة المريض", exact: true }).click();
    await dpage.getByRole("button", { name: "حساب جديد", exact: true }).click();
    await dpage.locator("#auth-name").fill("د. أحمد سامي");
    await dpage.locator("#auth-email").fill(docEmail);
    await dpage.locator("#auth-password").fill("StaffPassword123456");
    await dpage.getByRole("button", { name: "إنشاء حساب", exact: true }).click();
    await dpage.locator('[data-portal="patient"]').waitFor({ timeout: 30000 });
    await dpage.goto("http://127.0.0.1:4178/#/join");
    await dpage.locator("#clinic-name").fill("عيادة النيل");
    await dpage.locator("#clinic-doctor").fill("د. أحمد سامي");
    await dpage.locator("#clinic-specialty").selectOption({ index: 1 });
    await dpage.locator("#clinic-address").fill("١٢ شارع التحرير، الدقي، الجيزة");
    await dpage.locator("#clinic-maps").fill("https://maps.app.goo.gl/abc123");
    await dpage.locator("#clinic-phone").fill("01012345678");
    await dpage.locator(".auth-submit").click();
    await dpage.locator('[data-portal="doctor"]').waitFor({ timeout: 30000 });

    // --- seed a real queue into that clinic ---
    let clinicId = "";
    await env.withSecurityRulesDisabled(async (c) => {
      const f = c.firestore();
      const all = await f.collection("clinics").get();
      clinicId = all.docs[0].id;
      const now = Date.now();
      const rows = [
        ["b-req", "منى عبد الرحمن", "requested", null],
        ["b-con", "سيد إبراهيم", "confirmed", 1],
        ["b-arr", "هدى فتحي", "arrived", 2],
        ["b-ink", "كريم مصطفى", "in-consult", 3],
      ];
      for (const [id, name, status, turn] of rows) {
        await setDoc(doc(f, `clinics/${clinicId}/bookings/${id}`), {
          id, name, type: "new", date: "", note: "", status, turn,
          createdBy: "seed", createdAt: now, updatedAt: now, lastActor: "seed",
        });
      }
    });
    console.log(`CLINIC-${width}:`, clinicId);

    await dpage.goto("http://127.0.0.1:4178/#/portals");
    await dpage.waitForTimeout(2500);
    const docOverflow = await dpage.evaluate(() => ({ scroll: document.documentElement.scrollWidth, view: window.innerWidth }));
    const docText = (await dpage.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 260);
    console.log(`DOCTOR-${width}: overflow=${docOverflow.scroll - docOverflow.view} text="${docText}"`);
    await dpage.evaluate(() => document.fonts.ready);
    await dpage.screenshot({ path: `/downloads/ayadati-staff-phone/doctor-${width}.png`, fullPage: true });

    // --- reception: second account, made receptionist of that clinic ---
    const rctx = await browser.newContext({ viewport: { width, height: 900 }, locale: "ar-EG", timezoneId: "Africa/Cairo" });
    const rpage = await rctx.newPage();
    rpage.on("pageerror", (e) => console.log(`PAGEERROR-REC-${width}:`, e.message));
    const recUid = await createUser(recEmail, "StaffPassword123456");
    if (!recUid) throw Error("reception uid not created");
    await env.withSecurityRulesDisabled(async (c) => {
      const f = c.firestore();
      await setDoc(doc(f, `clinics/${clinicId}/members/${recUid}`), { role: "receptionist", createdAt: Date.now() });
    });
    console.log(`REC-UID-${width}:`, recUid ? "found" : "MISSING");
    await rpage.goto(`http://127.0.0.1:4178/?clinic=${clinicId}#/portals`);
    await rpage.getByRole("button", { name: "دخول بوابة المريض", exact: true }).click();
    await rpage.locator("#auth-email").fill(recEmail);
    await rpage.locator("#auth-password").fill("StaffPassword123456");
    await rpage.locator(".auth-submit").click();
    await rpage.locator('[data-portal="receptionist"], [data-portal="doctor"]').first().waitFor({ timeout: 30000 });
    await rpage.waitForTimeout(2500);
    const recOverflow = await rpage.evaluate(() => ({ scroll: document.documentElement.scrollWidth, view: window.innerWidth }));
    const recText = (await rpage.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 260);
    console.log(`REC-${width}: overflow=${recOverflow.scroll - recOverflow.view} text="${recText}"`);
    await rpage.evaluate(() => document.fonts.ready);
    await rpage.screenshot({ path: `/downloads/ayadati-staff-phone/reception-${width}.png`, fullPage: true });
    await dctx.close();
    await rctx.close();
  }
} finally {
  await browser.close();
  vite.kill("SIGTERM");
  writeFileSync("index.html", previous);
  await env.cleanup();
}
