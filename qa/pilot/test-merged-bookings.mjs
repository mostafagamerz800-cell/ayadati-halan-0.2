// Two checks: a patient's bookings from two clinics in one list, and a signed-out visitor on a
// clinic page seeing the sign-in prompt with nothing pending above it.
import { spawn } from "node:child_process";
import { chromium } from "playwright";
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, setDoc } from "firebase/firestore";
import { readFileSync, writeFileSync, copyFileSync, mkdirSync } from "node:fs";

const env = await initializeTestEnvironment({
  projectId: "demo-ayadati-secure",
  firestore: { host: "127.0.0.1", port: 8081, rules: readFileSync("firestore.rules", "utf8") },
});
await env.clearFirestore();

async function createUser(email, password) {
  const res = await fetch("http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  const body = await res.json();
  if (!body.localId) throw Error("signup failed " + JSON.stringify(body).slice(0, 140));
  return body.localId;
}

const P = await createUser("merge-patient@example.invalid", "MergePass123456");
await env.withSecurityRulesDisabled(async (c) => {
  const f = c.firestore();
  const clinic = (id, name, from, to) => ({
    id, name, doctorName: "أحمد سامي", phone: "+201000000001", status: "active", ownerUid: "doc-" + id,
    createdAt: 1, updatedAt: 1, slotMinutes: 20, openFrom: from, openTo: to,
    address: "الدقي", mapsUrl: "", specialtyId: "internal-medicine", specialtyCustom: "",
  });
  await setDoc(doc(f, "clinics/clinic-nile"), clinic("clinic-nile", "عيادة النيل", "09:00", "17:00"));
  await setDoc(doc(f, "clinics/clinic-other"), clinic("clinic-other", "عيادة الحركة", "16:00", "21:00"));
  await setDoc(doc(f, "clinicDirectory/clinic-nile"), { id: "clinic-nile", name: "عيادة النيل", specialtyId: "internal-medicine", specialtyCustom: "", address: "الدقي", mapsUrl: "", openFrom: "09:00", openTo: "17:00", slotMinutes: 20, updatedAt: 1 });
  await setDoc(doc(f, "clinicDirectory/clinic-other"), { id: "clinic-other", name: "عيادة الحركة", specialtyId: "internal-medicine", specialtyCustom: "", address: "المعادي", mapsUrl: "", openFrom: "16:00", openTo: "21:00", slotMinutes: 20, updatedAt: 1 });
  await setDoc(doc(f, "users/" + P), { clinicId: "clinic-nile" });
  const booking = (id, clinicId, name, turn, status) => ({
    id, name, type: "new", date: "", note: "", status, turn,
    createdBy: P, createdAt: Date.now(), updatedAt: Date.now(), lastActor: P,
    slotId: "2026-12-15T09:00", slotAt: Date.parse("2026-12-15T09:00:00"), clinicId,
  });
  await setDoc(doc(f, "clinics/clinic-nile/bookings/b-nile"), booking("b-nile", "clinic-nile", "منى عبد الرحمن", 1, "confirmed"));
  await setDoc(doc(f, "clinics/clinic-other/bookings/b-other"), booking("b-other", "clinic-other", "منى عبد الرحمن", 4, "confirmed"));
});
mkdirSync("/downloads/ayadati-merged", { recursive: true });

const previous = readFileSync("index.html");
copyFileSync("index.source.html", "index.html");
const vite = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--host", "127.0.0.1", "--port", "4182", "--strictPort"], {
  stdio: "ignore",
  env: { ...process.env, VITE_SECURE_PILOT: "true", VITE_PILOT_EMULATOR: "true" },
});
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });

try {
  let ready = false;
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch("http://127.0.0.1:4182")).ok) { ready = true; break; } } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  if (!ready) throw Error("vite did not start");

  // --- signed out on a clinic page ---
  const actx = await browser.newContext({ viewport: { width: 390, height: 900 }, locale: "ar-EG", timezoneId: "Africa/Cairo" });
  const apage = await actx.newPage();
  apage.on("pageerror", (e) => console.log("PAGEERROR-anon:", e.message));
  await apage.goto("http://127.0.0.1:4182/#/directory/clinic-nile");
  await apage.locator(".directory-booking").waitFor({ timeout: 20000 });
  await apage.waitForTimeout(2000);
  const anonText = (await apage.locator(".directory-booking").innerText()).replace(/\s+/g, " ");
  console.log("ANON-PANEL:", anonText.slice(0, 140));
  console.log("ANON-PENDING:", /بنجيب المواعيد|Loading available times/.test(anonText));
  await apage.evaluate(() => document.fonts.ready);
  await apage.screenshot({ path: "/downloads/ayadati-merged/anon-clinic-390.png", fullPage: true });

  // --- the patient's merged list ---
  const pctx = await browser.newContext({ viewport: { width: 390, height: 900 }, locale: "ar-EG", timezoneId: "Africa/Cairo" });
  const ppage = await pctx.newPage();
  ppage.on("pageerror", (e) => console.log("PAGEERROR-patient:", e.message));
  await ppage.goto("http://127.0.0.1:4182/#/portals");
  await ppage.getByRole("button", { name: "دخول بوابة المريض", exact: true }).click();
  await ppage.locator("#auth-email").fill("merge-patient@example.invalid");
  await ppage.locator("#auth-password").fill("MergePass123456");
  await ppage.locator(".auth-submit").click();
  await ppage.locator('[data-portal="patient"]').waitFor({ timeout: 30000 });
  await ppage.waitForTimeout(3500);
  const body = (await ppage.locator("body").innerText()).replace(/\s+/g, " ");
  console.log("PORTAL-TEXT:", body.slice(0, 320));
  console.log("HAS-TURN-1:", body.includes("1"), "HAS-TURN-4:", body.includes("4"));
  await ppage.evaluate(() => document.fonts.ready);
  await ppage.screenshot({ path: "/downloads/ayadati-merged/patient-portal-390.png", fullPage: true });

  await actx.close();
  await pctx.close();
} finally {
  await browser.close();
  vite.kill("SIGTERM");
  writeFileSync("index.html", previous);
  await env.cleanup();
}
