// End-to-end check of the audit fixes in the real UI, against the Firestore emulator.
// Covers: a real phone + a picked slot instead of a synthetic number, the contact card
// that only reception can read, attribution on a status change, patient self-cancel with
// the slot released, and the in-app admin approval that replaces console work.
// Run: node run.mjs audit   (qa/pilot)
import { chromium } from "playwright";
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc, getDocs, collection, query, where } from "firebase/firestore";
import { readFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { randomBytes } from "node:crypto";

const output = process.env.PILOT_QA_OUTPUT || "qa-artifacts";
mkdirSync(output, { recursive: true });
const base = "http://127.0.0.1:4173/";
const rules = readFileSync("firestore.rules", "utf8");
const env = await initializeTestEnvironment({
  projectId: "demo-ayadati-secure",
  firestore: { host: "127.0.0.1", port: 8081, rules },
});
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome",
  headless: true,
  args: ["--no-sandbox"],
});
let checks = 0;
const failures = [];
function check(value, name) {
  if (!value) throw Error(name);
  checks++;
  console.log("PASS", checks, name);
}
async function withAdmin(fn) {
  let out;
  await env.withSecurityRulesDisabled(async (c) => {
    out = await fn(c.firestore());
  });
  return out;
}
const seed = (path, data) => withAdmin((f) => setDoc(doc(f, path), data));
const read = (path) =>
  withAdmin(async (f) => {
    const snap = await getDoc(doc(f, path));
    return snap.exists() ? snap.data() : null;
  });
const listBookings = () =>
  withAdmin(async (f) => {
    const snap = await getDocs(collection(f, "clinics/pilot-clinic-1/bookings"));
    return snap.docs.map((d) => d.data());
  });
async function page() {
  const c = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "ar-EG", timezoneId: "Africa/Cairo" });
  await c.route("**/*", (route) => {
    const u = route.request().url();
    if (!u.startsWith("data:") && !["127.0.0.1", "localhost"].includes(new URL(u).hostname)) return route.abort();
    return route.continue();
  });
  const p = await c.newPage();
  p.on("pageerror", (e) => failures.push(e.message));
  await p.goto(base + "#/portals");
  await p.getByRole("button", { name: "دخول بوابة المريض", exact: true }).waitFor();
  return p;
}
async function shot(p, name) {
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: join(output, name + ".png"), fullPage: true });
}
async function signup(p, label, name) {
  await p.getByRole("button", { name: "دخول بوابة المريض", exact: true }).click();
  await p.getByRole("button", { name: "حساب جديد", exact: true }).click();
  await p.locator("#auth-name").fill(name);
  await p.locator("#auth-email").fill(label + "@example.invalid");
  await p.locator("#auth-password").fill(randomBytes(20).toString("hex"));
  await p.getByRole("button", { name: "إنشاء حساب", exact: true }).click();
  await p.locator('[data-portal="patient"]').waitFor();
  return await p.evaluate(async () => (await import("/src/lib/firebase.ts")).auth.currentUser.uid);
}
const tomorrow = () => {
  const d = new Date(Date.now() + 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
// The patient books a real slot: name, a real Egyptian mobile, a day, then a time chip.
async function book(p, name, phone) {
  await p.locator(".patient-tabs").getByRole("button", { name: "طلب جديد", exact: true }).click();
  const form = p.locator(".booking-stepper");
  await form.locator("button[type=submit]").click();
  await form.locator("input:not([type])").first().fill(name);
  await form.locator("input[type=tel]").fill("0223456789");
  await form.locator("input[type=date]").fill(tomorrow());
  await form.locator(".slot-chip").first().waitFor();
  const slots = await form.locator(".slot-chip").count();
  check(slots > 0, "the day offers bookable times (" + slots + ")");
  await form.locator(".slot-chip").first().click();
  await form.locator("button[type=submit]").click();
  await form.getByRole("alert").filter({hasText:"010 أو 011 أو 012 أو 015"}).waitFor();
  check((await listBookings()).length === 0, "landline is rejected by the form before saving");
  await shot(p, "audit-phone-validation");
  await form.locator("input[type=tel]").fill(phone);
  await shot(p, "audit-slot-picker");
  await form.locator("button[type=submit]").click();
  await form.locator("button[type=submit]").click();
  await p.getByText("اتحفظ طلب التجربة", { exact: true }).waitFor();
  return form;
}
try {
  await env.clearFirestore();
  // The public directory entry the slot picker reads its hours from.
  await seed("clinicDirectory/pilot-clinic-1", {
    id: "pilot-clinic-1", name: "عيادة التجربة", specialty: "باطنة", address: "القاهرة",
    phone: "01000000001", updatedAt: Date.now(), slotMinutes: 20, openFrom: "09:00", openTo: "17:00",
  });

  const p = await page();
  const puid = await signup(p, "audit-patient", "مريض مراجعة");
  await book(p, "مريض مراجعة", "00201012345678");

  // ---- what the write actually produced ----
  const rows = await listBookings();
  check(rows.length === 1, "one booking was written");
  const booking = rows[0];
  check(/^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}$/.test(booking.slotId), "the booking carries a slot id");
  check(booking.lastActor === puid, "the booking names its actor");
  check(booking.phone === undefined, "no phone number on the booking document");
  const contact = await read(`clinics/pilot-clinic-1/bookings/${booking.id}/private/contact`);
  check(contact && contact.phone === "+201012345678", "the contact card holds the normalised mobile");
  const alert = await read(`alerts/${booking.id}`);
  check(alert && alert.bookingId === booking.id && alert.clinicId === "pilot-clinic-1", "an alert work item was queued");
  check(!("phone" in alert) && !("name" in alert), "the alert item carries no patient data");
  const slot = await read(`clinics/pilot-clinic-1/slots/${booking.slotId}`);
  check(slot && slot.bookingId === booking.id, "the slot is locked to this booking");

  // ---- reception sees the phone, the doctor does not ----
  const r = await page();
  const ruid = await signup(r, "audit-reception", "استقبال مراجعة");
  await seed(`clinics/pilot-clinic-1/members/${ruid}`, { role: "receptionist" });
  await r.goto(base + "#/reception");
  await r.reload();
  await r.locator('[data-portal="receptionist"]').waitFor();
  await r.locator("article[data-booking-id]").first().waitFor();
  await r.getByText("+201012345678").first().waitFor({ timeout: 15000 });
  check((await r.getByText("+201012345678").count()) > 0, "reception reads the contact phone");
  await shot(r, "audit-reception-queue");

  const d = await page();
  const duid = await signup(d, "audit-doctor", "طبيب مراجعة");
  await seed(`clinics/pilot-clinic-1/members/${duid}`, { role: "doctor" });
  await d.goto(base + "#/doctor");
  await d.reload();
  await d.locator('[data-portal="doctor"]').waitFor();
  await d.waitForTimeout(2500);
  check((await d.getByText("+201012345678").count()) === 0, "the doctor never sees the phone");

  // ---- reception confirms: turn allocated, change attributed, history written ----
  await r.getByRole("button", { name: "تأكيد الطلب", exact: true }).first().click();
  await r.getByText("مؤكد", { exact: true }).first().waitFor();
  const confirmed = (await listBookings())[0];
  check(confirmed.status === "confirmed" && confirmed.turn === 1, "confirming allocates turn 1");
  check(confirmed.lastActor === ruid, "the confirm names the receptionist");
  const history = await read(`clinics/pilot-clinic-1/bookings/${booking.id}/history/${confirmed.updatedAt}`);
  check(history && history.actor === ruid && history.to === "confirmed", "an append-only history entry records the change");

  // ---- the patient cancels their own appointment and the slot comes back ----
  await p.reload();
  await p.locator("article[data-booking-id]").first().waitFor();
  await p.getByRole("button", { name: "إلغاء الموعد", exact: true }).first().waitFor({ timeout: 15000 });
  await p.getByRole("button", { name: "إلغاء الموعد", exact: true }).first().click();
  let cancelled = (await listBookings())[0];
  for (let i = 0; i < 40 && cancelled.status !== "cancelled"; i++) {
    await p.waitForTimeout(250);
    cancelled = (await listBookings())[0];
  }
  check(cancelled.status === "cancelled", "the patient cancelled their own booking");
  check(cancelled.lastActor === puid, "the cancellation names the patient");
  check((await read(`clinics/pilot-clinic-1/slots/${booking.slotId}`)) === null, "the cancelled slot is released");
  await shot(p, "audit-patient-cancelled");

  // ---- no approval gate: a doctor opens a working clinic immediately ----
  const o = await page();
  const ouid = await signup(o, "audit-owner", "د. مالك");
  const newId = "clinic-" + ouid.slice(0, 10).toLowerCase();
  await o.goto(base + "#/join");
  const submitClinic = o.getByRole("button", {name:"افتح عيادتي",exact:true});
  await submitClinic.click();
  await o.getByRole("alert").filter({hasText:"اكتب اسم العيادة."}).waitFor();
  await o.locator("#clinic-name").fill("عيادة جديدة");
  await submitClinic.click();
  await o.getByRole("alert").filter({hasText:"اكتب اسم الدكتور."}).waitFor();
  await o.locator("#clinic-doctor").fill("د. مالك");
  await o.locator("#clinic-phone").fill("0223456789");
  await submitClinic.click();
  await o.getByRole("alert").filter({hasText:"اكتب رقم موبايل مصري"}).waitFor();
  check((await read("clinics/" + newId)) === null,"Arabic clinic field errors block the write before submission");
  await shot(o, "clinic-signup-phone-error");
  await o.locator("#clinic-phone").fill("00201000000002");
  await submitClinic.click();
  await o.locator('[data-portal="doctor"]').waitFor({timeout:20000});
  check(true, "a doctor creates a clinic with no approval step");
  const created_clinic = await read("clinics/" + newId);
  check(created_clinic?.phone === "+201000000002", "clinic signup stores the canonical +20 number");
  check(created_clinic?.status === "active", "the clinic is active straight away");
  check((await read(`clinics/${newId}/members/${ouid}`))?.role === "doctor", "the owner is its doctor immediately");
  check((await read(`users/${ouid}`))?.clinicId === newId, "the account points at its own clinic");
  const pub = await o.evaluate(async () => {
    const b = await import("/src/lib/pilotBackend.ts");
    try {
      await b.publishDirectory({ specialty: "باطنة" });
      return "ok";
    } catch {
      return "refused";
    }
  });
  check(pub === "refused", "the public listing waits for a confirmed email");
  await o.goto(base + "#/doctor");
  await o.reload();
  await o.locator('[data-portal="doctor"]').waitFor({ timeout: 20000 });
  check(true, "the doctor portal opens with no admin action");
  await shot(o, "audit-owner-portal");

  // ---- admin oversight: see clinics, suspend one ----
  const a = await page();
  const auid = await signup(a, "audit-admin", "إدارة مراجعة");
  await seed(`admins/${auid}`, { createdAt: Date.now() });
  await a.goto(base + "#/admin");
  await a.reload();
  await a.getByRole("heading", { name: "العيادات", exact: true }).waitFor();
  await a.locator(`article[data-clinic-id="${newId}"]`).waitFor();
  await shot(a, "audit-admin-oversight");
  await a.locator(`article[data-clinic-id="${newId}"] button`).first().click();
  let suspended = null;
  for (let i = 0; i < 40; i++) {
    suspended = await read("clinics/" + newId);
    if (suspended?.status === "suspended") break;
    await a.waitForTimeout(250);
  }
  check(suspended?.status === "suspended", "an admin can suspend a clinic as oversight");

  // All auth outcomes use the same visible message; reset does not confirm registration.
  const loginPage = await page();
  await loginPage.getByRole("button", { name:"دخول بوابة المريض", exact:true }).click();
  const neutral = "تعذر إكمال العملية. راجع البيانات وحاول تاني.";
  const resetNotice = "لو فيه حساب مرتبط بالبريد ده والإرسال متاح";
  for (const email of ["audit-patient@example.invalid", "audit-unknown@example.invalid"]) {
    await loginPage.locator("#auth-email").fill(email);
    await loginPage.locator("#auth-password").fill("not-a-real-password");
    await loginPage.getByRole("button", {name:"تسجيل الدخول",exact:true}).last().click();
    await loginPage.getByRole("alert").filter({hasText:neutral}).waitFor();
    await loginPage.locator("#auth-email").fill(email);
    await loginPage.getByRole("button", {name:"نسيت كلمة المرور؟",exact:true}).click();
    await loginPage.getByRole("status").filter({hasText:resetNotice}).waitFor();
  }
  check(true,"wrong password and unknown address have identical sign-in and reset responses");
  await shot(loginPage,"audit-reset-neutral");
  await loginPage.getByRole("button", {name:"حساب جديد",exact:true}).click();
  await loginPage.locator("#auth-email").fill("not-an-email");
  await loginPage.getByRole("button", {name:"إنشاء حساب",exact:true}).click();
  await loginPage.getByRole("alert").filter({hasText:"اكتب بريد إلكتروني صحيح."}).waitFor();
  await loginPage.locator("#auth-email").fill("audit-new@example.invalid");
  await loginPage.locator("#auth-password").fill("a");
  await loginPage.getByRole("button", {name:"إنشاء حساب",exact:true}).click();
  await loginPage.getByRole("alert").filter({hasText:"اكتب كلمة مرور من 6 أحرف على الأقل."}).waitFor();
  check(true,"malformed signup fields get specific Arabic guidance");

  // ---- a patient cannot read the queue or another patient's card ----
  const denied = await p.evaluate(async () => {
    const b = await import("/src/lib/pilotBackend.ts");
    try {
      const { getDocs, collection: c } = await import("firebase/firestore");
      const { db } = await import("/src/lib/firebase.ts");
      await getDocs(c(db, "clinics/pilot-clinic-1/bookings"));
      return false;
    } catch {
      return true;
    }
  });
  check(denied, "a patient cannot list the clinic queue");

  if (failures.length) throw Error("page errors: " + failures.join(" | "));
  console.log(`\n${checks} checks passed`);
} finally {
  await browser.close();
  await env.cleanup();
}
