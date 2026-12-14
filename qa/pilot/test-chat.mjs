// The clinic/patient chat, end to end with the real rules on:
// patient writes, their clinic replies, another clinic sees nothing.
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

const day = new Date(Date.now() + 86400000);
const dayKey = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;

async function seedChat(P, S_NILE, S_OTHER) {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    const f = c.firestore();
    const clinic = (id, name, owner, phone) => ({
      id, name, doctorName: "أحمد سامي", phone, status: "active", ownerUid: owner,
      createdAt: 1, updatedAt: 1, slotMinutes: 20, openFrom: "09:00", openTo: "17:00",
    });
    await setDoc(doc(f, "clinics/clinic-nile"), clinic("clinic-nile", "عيادة النيل", S_NILE, "+201000000001"));
    await setDoc(doc(f, "clinics/clinic-other"), clinic("clinic-other", "عيادة الحركة", S_OTHER, "+201000000002"));
    await setDoc(doc(f, "clinicDirectory/clinic-nile"), { id: "clinic-nile", name: "عيادة النيل", openFrom: "09:00", openTo: "17:00", slotMinutes: 20, updatedAt: 1 });
    await setDoc(doc(f, "clinicDirectory/clinic-other"), { id: "clinic-other", name: "عيادة الحركة", openFrom: "09:00", openTo: "17:00", slotMinutes: 20, updatedAt: 1 });
    await setDoc(doc(f, "clinics/clinic-nile/members/" + S_NILE), { role: "doctor", createdAt: 1 });
    await setDoc(doc(f, "clinics/clinic-other/members/" + S_OTHER), { role: "doctor", createdAt: 1 });
    await setDoc(doc(f, "users/" + P), { clinicId: "clinic-nile" });
    await setDoc(doc(f, "clinics/clinic-nile/patients/" + P + "/private/contact"), { phone: "+201012345678", updatedAt: 1 });
    await setDoc(doc(f, "clinics/clinic-nile/bookings/b-chat"), {
      id: "b-chat", name: "منى عبد الرحمن", type: "new", date: "", note: "", status: "confirmed", turn: 1,
      createdBy: P, createdAt: Date.now(), updatedAt: Date.now(), lastActor: S_NILE,
      slotId: "2026-12-15T09:00", slotAt: Date.parse("2026-12-15T09:00:00"),
    });
  });
}

mkdirSync("/downloads/ayadati-chat", { recursive: true });

const previous = readFileSync("index.html");
copyFileSync("index.source.html", "index.html");
const vite = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--host", "127.0.0.1", "--port", "4180", "--strictPort"], {
  stdio: "ignore",
  env: { ...process.env, VITE_SECURE_PILOT: "true", VITE_PILOT_EMULATOR: "true" },
});
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });

const signIn = async (page, email, password, clinicParam = "") => {
  await page.goto(`http://127.0.0.1:4180/${clinicParam}#/portals`);
  await page.getByRole("button", { name: "دخول بوابة المريض", exact: true }).click();
  await page.locator("#auth-email").fill(email);
  await page.locator("#auth-password").fill(password);
  await page.locator(".auth-submit").click();
  // The account lands on whichever portal its role allows; the screens we test are at #/messages.
  await page.waitForTimeout(3000);
};

try {
  let ready = false;
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch("http://127.0.0.1:4180")).ok) { ready = true; break; } } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  if (!ready) throw Error("vite did not start");

  const P = await createUser("chat-patient@example.invalid", "ChatPass123456");
  const S_NILE = await createUser("chat-nile@example.invalid", "ChatPass123456");
  const S_OTHER = await createUser("chat-other@example.invalid", "ChatPass123456");
  console.log("PATIENT-UID:", P);
  await seedChat(P, S_NILE, S_OTHER);

  // --- patient writes ---
  const pctx = await browser.newContext({ viewport: { width: 390, height: 900 }, locale: "ar-EG", timezoneId: "Africa/Cairo" });
  const ppage = await pctx.newPage();
  ppage.on("pageerror", (e) => console.log("PAGEERROR-patient:", e.message));
  ppage.on("console", (m) => { if (m.type() === "error" || m.text().includes("writing message")) console.log("CONSOLE-patient:", m.text().slice(0, 240)); });
  await signIn(ppage, "chat-patient@example.invalid", "ChatPass123456");
  await ppage.goto("http://127.0.0.1:4180/#/messages");
  await ppage.waitForTimeout(3000);
  console.log("PATIENT-PAGE:", (await ppage.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 300));
  await ppage.screenshot({ path: "/downloads/ayadati-chat/debug-patient.png", fullPage: true });
  await ppage.locator("#start-clinic").waitFor({ timeout: 20000 });
  await ppage.locator("#start-clinic").selectOption("clinic-nile");
  await ppage.getByRole("button", { name: "ابدأ محادثة", exact: true }).click();
  await ppage.locator("#message-draft").waitFor({ timeout: 20000 });
  await ppage.locator("#message-draft").fill("السلام عليكم، عايزة أحجز كشف عند الدكتور.");
  await ppage.getByRole("button", { name: "ابعت", exact: true }).click();
  await ppage.locator(".bubble").first().waitFor({ timeout: 20000 });
  await ppage.waitForTimeout(2500);
  const alertCount = await ppage.locator(".auth-alert").count();
  console.log("PATIENT-SENT:", await ppage.locator(".bubble").count(), "bubbles; alert=", alertCount ? (await ppage.locator(".auth-alert").innerText()).slice(0, 120) : "none");
  await ppage.evaluate(() => document.fonts.ready);
  await ppage.screenshot({ path: "/downloads/ayadati-chat/patient-390.png", fullPage: true });

  // --- their clinic replies ---
  const sctx = await browser.newContext({ viewport: { width: 390, height: 900 }, locale: "ar-EG", timezoneId: "Africa/Cairo" });
  const spage = await sctx.newPage();
  spage.on("pageerror", (e) => console.log("PAGEERROR-staff:", e.message));
  await signIn(spage, "chat-nile@example.invalid", "ChatPass123456", "?clinic=clinic-nile");
  await spage.goto("http://127.0.0.1:4180/?clinic=clinic-nile#/messages");
  await spage.waitForTimeout(3500);
  console.log("STAFF-PAGE:", (await spage.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 320));
  await spage.screenshot({ path: "/downloads/ayadati-chat/debug-staff.png", fullPage: true });
  await spage.locator(".messages-row").first().waitFor({ timeout: 20000 });
  const staffRows = await spage.locator(".messages-row").count();
  await spage.locator(".messages-row").first().click();
  await spage.locator("#message-draft").waitFor({ timeout: 15000 });
  await spage.locator("#message-draft").fill("وعليكم السلام. متاح بكرة ٩ الصبح، تحبي أحجزلك؟");
  await spage.getByRole("button", { name: "ابعت", exact: true }).click();
  await spage.waitForTimeout(1500);
  const bubbles = await spage.locator(".bubble").count();
  console.log(`STAFF-NILE: threads=${staffRows} bubbles=${bubbles}`);
  await spage.evaluate(() => document.fonts.ready);
  await spage.screenshot({ path: "/downloads/ayadati-chat/staff-390.png", fullPage: true });

  await env.withSecurityRulesDisabled(async (c) => {
    const f = c.firestore();
    const threads = await f.collection("clinics/clinic-nile/threads").get();
    for (const th of threads.docs) {
      const msgs = await f.collection(`clinics/clinic-nile/threads/${th.id}/messages`).get();
      console.log(
        `STORE-THREAD: id=${th.id} patientUid=${th.data().patientUid} name=${th.data().patientName} messages=${msgs.size} roles=${JSON.stringify(msgs.docs.map((m) => m.data().senderRole))}`,
      );
    }
  });

  await spage.getByRole("button", { name: "احجز للمريض", exact: true }).click();
  await spage.locator("#thread-booking-day").fill(dayKey);
  await spage.locator(".thread-booking-panel .slot-chip").first().waitFor({ timeout: 15000 });
  await spage.locator(".thread-booking-panel .slot-chip").first().click();
  const phoneField = await spage.locator("#thread-booking-phone").count();
  await spage.evaluate(() => document.fonts.ready);
  await spage.screenshot({ path: "/downloads/ayadati-chat/booking-panel-390.png", fullPage: true });
  await spage.getByRole("button", { name: "احجز", exact: true }).click();
  await spage.locator(".directory-booked").first().waitFor({ timeout: 20000 });
  console.log("STAFF-BOOKED:", (await spage.locator(".directory-booked").first().innerText()).replace(/\s+/g, " ").slice(0, 80), "phoneFieldShown=", phoneField);
  await spage.screenshot({ path: "/downloads/ayadati-chat/booking-done-390.png", fullPage: true });

  await env.withSecurityRulesDisabled(async (c) => {
    const f = c.firestore();
    const bookings = await f.collection("clinics/clinic-nile/bookings").get();
    for (const b of bookings.docs) {
      const d = b.data();
      const card = await f.doc(`clinics/clinic-nile/bookings/${b.id}/private/contact`).get();
      console.log(`BOOKING: id=${b.id} createdBy=${d.createdBy} lastActor=${d.lastActor} slot=${d.slotId} hasCard=${card.exists}`);
    }
  });

  await spage.goto("http://127.0.0.1:4180/?clinic=clinic-nile#/portals");
  await spage.waitForTimeout(3000);
  const queueText = (await spage.locator("body").innerText()).replace(/\s+/g, " ");
  console.log("QUEUE:", queueText.slice(0, 220));
  await spage.evaluate(() => document.fonts.ready);
  await spage.screenshot({ path: "/downloads/ayadati-chat/queue-390.png", fullPage: true });

  // --- another clinic must see nothing ---
  const octx = await browser.newContext({ viewport: { width: 390, height: 900 }, locale: "ar-EG", timezoneId: "Africa/Cairo" });
  const opage = await octx.newPage();
  opage.on("pageerror", (e) => console.log("PAGEERROR-other:", e.message));
  await signIn(opage, "chat-other@example.invalid", "ChatPass123456", "?clinic=clinic-other");
  await opage.goto("http://127.0.0.1:4180/?clinic=clinic-other#/messages");
  await opage.waitForTimeout(2500);
  const otherRows = await opage.locator(".messages-row").count();
  const otherText = (await opage.locator("body").innerText()).replace(/\s+/g, " ");
  console.log(`STAFF-OTHER: threads=${otherRows} seesPatientName=${otherText.includes("السلام عليكم")}`);
  await opage.screenshot({ path: "/downloads/ayadati-chat/other-clinic-390.png", fullPage: true });

  // --- the patient sees the reply ---
  await ppage.reload();
  await ppage.locator(".bubble").nth(1).waitFor({ timeout: 20000 });
  const patientBubbles = await ppage.locator(".bubble").count();
  console.log(`PATIENT-AFTER: bubbles=${patientBubbles}`);
  await ppage.setViewportSize({ width: 1280, height: 900 });
  await ppage.evaluate(() => document.fonts.ready);
  await ppage.screenshot({ path: "/downloads/ayadati-chat/patient-1280.png", fullPage: true });

  await pctx.close();
  await sctx.close();
  await octx.close();
} finally {
  await browser.close();
  vite.kill("SIGTERM");
  writeFileSync("index.html", previous);
  await env.cleanup();
}
