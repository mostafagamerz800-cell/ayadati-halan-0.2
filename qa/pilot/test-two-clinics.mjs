// Two clinics, end to end in the real pilot UI against the Firestore emulator.
// Proves: each clinic's doctor sees only its own bookings, a cross-clinic read is
// refused by the rules from inside the page, and a doctor signup lands in review.
import { chromium } from "playwright";
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, setDoc } from "firebase/firestore";
import { readFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { randomBytes } from "node:crypto";

const output = process.env.PILOT_QA_OUTPUT || "qa-artifacts";
mkdirSync(output, { recursive: true });
const base = "http://127.0.0.1:4173/";
const rules = readFileSync("firestore.pilot.rules", "utf8");
const env = await initializeTestEnvironment({ projectId: "demo-ayadati-secure", firestore: { host: "127.0.0.1", port: 8081, rules } });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox"] });

let checks = 0;
const failures = [];
function check(value, name) {
  if (!value) throw Error(name);
  checks++;
  console.log("PASS", checks, name);
}
const clinic = (id, owner) => ({ id, name: "عيادة " + id, doctorName: "د. " + id, phone: "01000000001", status: "active", ownerUid: owner, createdAt: 1, updatedAt: 1 });

const pages = [];
async function newPage() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1050 }, locale: "ar-EG", timezoneId: "Africa/Cairo" });
  const page = await context.newPage();
  page.on("pageerror", (error) => failures.push(error.message));
  pages.push(page);
  return page;
}
async function settle(page) {
  await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().endTime !== Infinity).map((a) => a.finished.catch(() => {}))));
  await page.evaluate(() => document.fonts.ready);
}
async function shot(page, name) {
  await settle(page);
  await page.screenshot({ path: join(output, name + ".png"), fullPage: true });
  console.log("SHOT", name);
}
async function signup(page, url, label, displayName) {
  await page.goto(url);
  await page.getByRole("button", { name: "دخول بوابة المريض", exact: true }).click();
  await page.getByRole("button", { name: "حساب جديد", exact: true }).click();
  await page.locator("#auth-name").fill(displayName);
  await page.locator("#auth-email").fill(label + "@example.invalid");
  await page.locator("#auth-password").fill(randomBytes(20).toString("hex"));
  await page.getByRole("button", { name: "إنشاء حساب", exact: true }).click();
  await page.locator('[data-portal="patient"]').waitFor();
  return await page.evaluate(async () => {
    const { auth } = await import("/src/lib/firebase.ts");
    return auth.currentUser.uid;
  });
}
async function book(page, name, phone) {
  await page.locator(".patient-tabs").getByRole("button", { name: "طلب جديد", exact: true }).click();
  const form = page.locator(".booking-stepper");
  await form.locator("button[type=submit]").click();
  await form.locator("input:not([type])").first().fill(name);
  await form.locator("input[type=tel]").fill(phone);
  await form.locator("button[type=submit]").click();
  await page.getByText(name, { exact: false }).first().waitFor();
}

try {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    const f = c.firestore();
    await setDoc(doc(f, "clinics/clinic-a"), clinic("clinic-a", "doctor-a"));
    await setDoc(doc(f, "clinics/clinic-b"), clinic("clinic-b", "doctor-b"));
  });

  // --- patients book into their own clinic
  const pa = await newPage();
  const uidA = await signup(pa, base + "?clinic=clinic-a", "patient-a", "مريض عيادة أ");
  const pb = await newPage();
  const uidB = await signup(pb, base + "?clinic=clinic-b", "patient-b", "مريض عيادة ب");

  // Each patient writes one booking with their own identity; the rules decide where it may go.
  const bookingDoc = (id, uid, name, phone) => ({ id, name, phone, type: "new", date: "2026-12-15", note: "", status: "requested", turn: null, createdBy: uid, createdAt: 3, updatedAt: 3 });
  const patientA = env.authenticatedContext(uidA).firestore();
  const patientB = env.authenticatedContext(uidB).firestore();
  await setDoc(doc(patientA, "clinics/clinic-a/bookings/a1"), bookingDoc("a1", uidA, "مريض عيادة أ", "01000000001"));
  await setDoc(doc(patientA, "clinics/clinic-a/bookings/a2"), bookingDoc("a2", uidA, "مريض عيادة أ ٢", "01000000003"));
  await setDoc(doc(patientB, "clinics/clinic-b/bookings/b1"), bookingDoc("b1", uidB, "مريض عيادة ب", "01000000002"));
  check(true, "each patient books in their own clinic under the rules");

  // --- two doctors, one clinic each, provisioned by the admin (console path)
  const doctorA = await newPage();
  const docA = await signup(doctorA, base, "doctor-a", "د. عيادة أ").catch(async (e) => {
    console.log("DOCTOR-A SIGNUP FAILED", e.message.slice(0, 120));
    console.log("URL", doctorA.url());
    console.log("BODY", (await doctorA.locator("body").innerText()).slice(0, 400));
    throw e;
  });
  const doctorB = await newPage();
  const docB = await signup(doctorB, base, "doctor-b", "د. عيادة ب");

  await env.withSecurityRulesDisabled(async (c) => {
    const f = c.firestore();
    await setDoc(doc(f, "clinics/clinic-a/members/" + docA), { role: "doctor" });
    await setDoc(doc(f, "clinics/clinic-b/members/" + docB), { role: "doctor" });
    await setDoc(doc(f, "users/" + docA), { clinicId: "clinic-a", role: "doctor", updatedAt: 2 });
    await setDoc(doc(f, "users/" + docB), { clinicId: "clinic-b", role: "doctor", updatedAt: 2 });
    await setDoc(doc(f, "clinics/clinic-a"), { ...clinic("clinic-a", docA) });
    await setDoc(doc(f, "clinics/clinic-b"), { ...clinic("clinic-b", docB) });
  });

  await doctorA.goto(base + "#/doctor");
  await doctorA.reload();
  await doctorA.locator('[data-portal="doctor"]').waitFor();
  const textA = await doctorA.locator("body").innerText();
  const countA = Number((textA.match(/طلبات التجربة[\s\S]{0,40}?(\d+)/) || [])[1]);
  check(countA === 2, "doctor A sees only clinic A's two requests (saw " + countA + ")");
  await shot(doctorA, "two-clinics-doctor-a");

  const crossRead = await doctorA.evaluate(async () => {
    const { auth } = await import("/src/lib/firebase.ts");
    const token = await auth.currentUser.getIdToken();
    const url = "http://127.0.0.1:8081/v1/projects/demo-ayadati-secure/databases/(default)/documents/clinics/clinic-b/bookings";
    const response = await fetch(url, { headers: { Authorization: "Bearer " + token } });
    return response.status === 200 ? "read" : "denied:" + response.status;
  });
  check(crossRead.startsWith("denied"), "doctor A reading clinic B from the page is refused (" + crossRead + ")");

  await doctorB.goto(base + "#/doctor");
  await doctorB.reload();
  await doctorB.locator('[data-portal="doctor"]').waitFor();
  const textB = await doctorB.locator("body").innerText();
  const countB = Number((textB.match(/طلبات التجربة[\s\S]{0,40}?(\d+)/) || [])[1]);
  check(countB === 1, "doctor B sees only clinic B's one request (saw " + countB + ")");
  await shot(doctorB, "two-clinics-doctor-b");

  // --- doctor self-signup goes to review, and the clinic is closed until approval
  const dc = await newPage();
  await dc.goto(base);
  await signup(dc, base, "doctor-c", "د. عيادة جديدة");
  await dc.goto(base + "#/join");
  await dc.reload();
  await dc.locator("#clinic-name").fill("عيادة جديدة");
  await dc.locator("#clinic-doctor").fill("د. عيادة جديدة");
  await dc.locator("#clinic-phone").fill("01000000009");
  await dc.getByRole("button", { name: "ابعت الطلب", exact: true }).click();
  await dc.getByRole("heading", { name: "طلب عيادتك تحت المراجعة" }).waitFor();
  check(true, "doctor signup lands in review");
  await shot(dc, "two-clinics-signup-pending");

  const pendingState = await dc.evaluate(async () => {
    const { auth } = await import("/src/lib/firebase.ts");
    const token = await auth.currentUser.getIdToken();
    const uid = auth.currentUser.uid;
    const id = "clinic-" + uid.slice(0, 10).toLowerCase();
    const root = "http://127.0.0.1:8081/v1/projects/demo-ayadati-secure/databases/(default)/documents/";
    const clinicResponse = await fetch(root + "clinics/" + id, { headers: { Authorization: "Bearer " + token } });
    const body = await clinicResponse.json();
    const bookingsResponse = await fetch(root + "clinics/" + id + "/bookings", { headers: { Authorization: "Bearer " + token } });
    return { status: body?.fields?.status?.stringValue, bookingsReadable: bookingsResponse.status === 200 ? "read" : "denied" };
  });
  check(pendingState.status === "pending", "saved clinic record is pending");
  check(pendingState.bookingsReadable === "denied", "pending clinic has no booking access");

  console.log(`\nRESULT ${checks} checks passed`);
  if (failures.length) console.log("PAGE ERRORS:", failures.join(" | "));
} catch (error) {
  console.log("FAILED:", error.message);
  for (const p of pages) {
    try {
      console.log("--- page", p.url());
      console.log((await p.locator("body").innerText()).slice(0, 500).replace(/\n+/g, " | "));
    } catch { /* page may be closed */ }
  }
  process.exitCode = 1;
} finally {
  await browser.close();
  await env.cleanup();
}
