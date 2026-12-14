// Booking at a clinic that is not the pilot: the slot picker, the write, and where the
// documents land. Rules are on (initializeTestEnvironment with firestore.rules).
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

const day = new Date(Date.now() + 86400000);
const dayKey = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;

await env.withSecurityRulesDisabled(async (c) => {
  const f = c.firestore();
  await setDoc(doc(f, "clinics/clinic-nile"), {
    id: "clinic-nile", name: "عيادة النيل", doctorName: "أحمد سامي", phone: "+201000000001",
    status: "active", ownerUid: "doc-nile", createdAt: 1, updatedAt: 1,
    slotMinutes: 20, openFrom: "09:00", openTo: "17:00",
    address: "١٢ شارع التحرير، الدقي، الجيزة", mapsUrl: "https://maps.app.goo.gl/nile1",
    specialtyId: "internal-medicine", specialtyCustom: "",
  });
  await setDoc(doc(f, "clinicDirectory/clinic-nile"), {
    id: "clinic-nile", name: "عيادة النيل", specialtyId: "internal-medicine", specialtyCustom: "",
    address: "١٢ شارع التحرير، الدقي، الجيزة", mapsUrl: "https://maps.app.goo.gl/nile1",
    openFrom: "09:00", openTo: "17:00", slotMinutes: 20, updatedAt: 1,
  });
});
mkdirSync("/downloads/ayadati-booking-any-clinic", { recursive: true });

// patient account through the auth emulator so the test holds its uid
async function createUser(email, password) {
  const res = await fetch("http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  const body = await res.json();
  if (!body.localId) throw Error("auth signup failed: " + JSON.stringify(body).slice(0, 160));
  return body.localId;
}

const previous = readFileSync("index.html");
copyFileSync("index.source.html", "index.html");
const vite = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--host", "127.0.0.1", "--port", "4179", "--strictPort"], {
  stdio: "ignore",
  env: { ...process.env, VITE_SECURE_PILOT: "true", VITE_PILOT_EMULATOR: "true" },
});
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });

try {
  let ready = false;
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch("http://127.0.0.1:4179")).ok) { ready = true; break; } } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  if (!ready) throw Error("vite did not start");

  for (const width of [390, 1280]) {
    const email = `booker-${width}@example.invalid`;
    const uid = await createUser(email, "PatientPass123456");
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: "ar-EG", timezoneId: "Africa/Cairo" });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => console.log(`PAGEERROR-${width}:`, e.message));

    // sign in as the patient
    await page.goto("http://127.0.0.1:4179/#/portals");
    await page.getByRole("button", { name: "دخول بوابة المريض", exact: true }).click();
    await page.locator("#auth-email").fill(email);
    await page.locator("#auth-password").fill("PatientPass123456");
    await page.locator(".auth-submit").click();
    await page.locator('[data-portal="patient"]').waitFor({ timeout: 30000 });

    // open the clinic page and book a real slot there
    await page.goto("http://127.0.0.1:4179/#/directory/clinic-nile");
    await page.locator(".directory-booking").waitFor({ timeout: 20000 });
    await page.locator("#booking-day").fill(dayKey);
    await page.locator(".slot-chip").first().waitFor({ timeout: 15000 });
    const slotCount = await page.locator(".slot-chip").count();
    const chosen = await page.locator(".slot-chip").first().innerText();
    await page.locator(".slot-chip").first().click();
    await page.locator("#booking-name").fill("منى عبد الرحمن");
    await page.locator("#booking-phone").fill("01012345678");
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `/downloads/ayadati-booking-any-clinic/form-${width}.png`, fullPage: true });
    await page.getByRole("button", { name: "أكد الحجز", exact: true }).click();
    await page.locator(".directory-booked").waitFor({ timeout: 20000 });
    const confirmation = (await page.locator(".directory-booked").innerText()).replace(/\s+/g, " ");
    console.log(`BOOKED-${width}: slots=${slotCount} chosen=${chosen} confirm="${confirmation}"`);
    await page.screenshot({ path: `/downloads/ayadati-booking-any-clinic/done-${width}.png`, fullPage: true });

    // where the documents actually landed
    await env.withSecurityRulesDisabled(async (c) => {
      const f = c.firestore();
      const bookings = await f.collection("clinics/clinic-nile/bookings").get();
      const slots = await f.collection("clinics/clinic-nile/slots").get();
      const pilot = await f.collection("clinics/pilot-clinic-1/bookings").get();
      const alerts = await f.collection("alerts").get();
      let contact = "";
      for (const b of bookings.docs) {
        const card = await f.doc(`clinics/clinic-nile/bookings/${b.id}/private/contact`).get();
        if (card.exists) contact = card.data().phone;
      }
      const first = bookings.docs[0]?.data() || {};
      console.log(
        `STORE-${width}: bookings=${bookings.size} pilotBookings=${pilot.size} slots=${slots.size} alerts=${alerts.size} contact=${contact} createdByMatches=${first.createdBy === uid} status=${first.status}`,
      );
    });
    await ctx.close();
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async (c) => {
      const f = c.firestore();
      await setDoc(doc(f, "clinics/clinic-nile"), {
        id: "clinic-nile", name: "عيادة النيل", doctorName: "أحمد سامي", phone: "+201000000001",
        status: "active", ownerUid: "doc-nile", createdAt: 1, updatedAt: 1,
        slotMinutes: 20, openFrom: "09:00", openTo: "17:00",
        address: "١٢ شارع التحرير، الدقي، الجيزة", mapsUrl: "https://maps.app.goo.gl/nile1",
        specialtyId: "internal-medicine", specialtyCustom: "",
      });
      await setDoc(doc(f, "clinicDirectory/clinic-nile"), {
        id: "clinic-nile", name: "عيادة النيل", specialtyId: "internal-medicine", specialtyCustom: "",
        address: "١٢ شارع التحرير، الدقي، الجيزة", mapsUrl: "https://maps.app.goo.gl/nile1",
        openFrom: "09:00", openTo: "17:00", slotMinutes: 20, updatedAt: 1,
      });
    });
  }
} finally {
  await browser.close();
  vite.kill("SIGTERM");
  writeFileSync("index.html", previous);
  await env.cleanup();
}
