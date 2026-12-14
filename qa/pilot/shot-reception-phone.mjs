// The reception portal at phone width and at desktop width, with a real queue in it.
import { spawn } from "node:child_process";
import { chromium } from "playwright";
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, setDoc } from "firebase/firestore";
import { readFileSync, writeFileSync, copyFileSync, mkdirSync } from "node:fs";

const env = await initializeTestEnvironment({
  projectId: "demo-ayadati-secure",
  firestore: { host: "127.0.0.1", port: 8081, rules: readFileSync("firestore.rules", "utf8") },
});
mkdirSync("/downloads/ayadati-reception", { recursive: true });

async function createUser(email, password) {
  const res = await fetch("http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  const body = await res.json();
  if (!body.localId) throw Error("signup failed " + JSON.stringify(body).slice(0, 140));
  return body.localId;
}

const previous = readFileSync("index.html");
copyFileSync("index.source.html", "index.html");
const vite = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--host", "127.0.0.1", "--port", "4183", "--strictPort"], {
  stdio: "ignore",
  env: { ...process.env, VITE_SECURE_PILOT: "true", VITE_PILOT_EMULATOR: "true" },
});
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });

try {
  let ready = false;
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch("http://127.0.0.1:4183")).ok) { ready = true; break; } } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  if (!ready) throw Error("vite did not start");

  const REC = await createUser("reception@example.invalid", "ReceptionPass123456");
  const DOC = await createUser("rec-doc@example.invalid", "ReceptionPass123456");
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    const f = c.firestore();
    await setDoc(doc(f, "clinics/clinic-nile"), {
      id: "clinic-nile", name: "عيادة النيل", doctorName: "أحمد سامي", phone: "+201000000001",
      status: "active", ownerUid: DOC, createdAt: 1, updatedAt: 1, slotMinutes: 20, openFrom: "09:00", openTo: "17:00",
    });
    await setDoc(doc(f, "clinics/clinic-nile/members/" + DOC), { role: "doctor", createdAt: 1 });
    await setDoc(doc(f, "clinics/clinic-nile/members/" + REC), { role: "receptionist", createdAt: 1 });
    const now = Date.now();
    const rows = [
      ["b1", "منى عبد الرحمن", "requested", null],
      ["b2", "سيد إبراهيم", "confirmed", 1],
      ["b3", "هدى فتحي", "arrived", 2],
    ];
    for (const [id, name, status, turn] of rows) {
      await setDoc(doc(f, `clinics/clinic-nile/bookings/${id}`), {
        id, name, type: "new", date: "", note: "", status, turn,
        createdBy: "seed", createdAt: now, updatedAt: now, lastActor: "seed",
        slotId: "2026-12-15T09:00", slotAt: Date.parse("2026-12-15T09:00:00"), clinicId: "clinic-nile",
      });
      await setDoc(doc(f, `clinics/clinic-nile/bookings/${id}/private/contact`), { phone: "+201012345678", updatedAt: now });
    }
  });

  for (const width of [390, 1280]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: "ar-EG", timezoneId: "Africa/Cairo" });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => console.log(`PAGEERROR-${width}:`, e.message));
    await page.goto("http://127.0.0.1:4183/?clinic=clinic-nile#/portals");
    await page.getByRole("button", { name: "دخول بوابة المريض", exact: true }).click();
    await page.locator("#auth-email").fill("reception@example.invalid");
    await page.locator("#auth-password").fill("ReceptionPass123456");
    await page.locator(".auth-submit").click();
    await page.waitForTimeout(3500);
    await page.goto("http://127.0.0.1:4183/?clinic=clinic-nile#/portals");
    await page.waitForTimeout(3000);
    const overflow = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, view: window.innerWidth }));
    const text = (await page.locator("body").innerText()).replace(/\s+/g, " ");
    console.log(`RECEPTION-${width}: overflow=${overflow.scroll - overflow.view} text="${text.slice(0, 200)}"`);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `/downloads/ayadati-reception/reception-${width}.png`, fullPage: true });
    await ctx.close();
  }
} finally {
  await browser.close();
  vite.kill("SIGTERM");
  writeFileSync("index.html", previous);
  await env.cleanup();
}
