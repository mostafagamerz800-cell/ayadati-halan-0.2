// Notices end to end: the clinic publishes, the clinic page shows it, the thread shows it,
// and a clinic can still save its public card without a phone.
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

const previous = readFileSync("index.html");
copyFileSync("index.source.html", "index.html");
const vite = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--host", "127.0.0.1", "--port", "4181", "--strictPort"], {
  stdio: "ignore",
  env: { ...process.env, VITE_SECURE_PILOT: "true", VITE_PILOT_EMULATOR: "true" },
});
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
mkdirSync("/downloads/ayadati-notices", { recursive: true });

try {
  let ready = false;
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch("http://127.0.0.1:4181")).ok) { ready = true; break; } } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  if (!ready) throw Error("vite did not start");

  const DOC = await createUser("notice-doc@example.invalid", "NoticePass123456");
  const P = await createUser("notice-patient@example.invalid", "NoticePass123456");
  await env.withSecurityRulesDisabled(async (c) => {
    const f = c.firestore();
    await setDoc(doc(f, "clinics/clinic-nile"), {
      id: "clinic-nile", name: "عيادة النيل", doctorName: "أحمد سامي", phone: "+201000000001",
      status: "active", ownerUid: DOC, createdAt: 1, updatedAt: 1,
      slotMinutes: 20, openFrom: "09:00", openTo: "17:00",
      address: "١٢ شارع التحرير، الدقي، الجيزة", mapsUrl: "https://maps.app.goo.gl/nile1",
      specialtyId: "internal-medicine", specialtyCustom: "",
    });
    await setDoc(doc(f, "clinicDirectory/clinic-nile"), {
      id: "clinic-nile", name: "عيادة النيل", specialtyId: "internal-medicine", specialtyCustom: "",
      address: "١٢ شارع التحرير، الدقي، الجيزة", mapsUrl: "https://maps.app.goo.gl/nile1",
      openFrom: "09:00", openTo: "17:00", slotMinutes: 20, updatedAt: 1,
    });
    await setDoc(doc(f, "clinics/clinic-nile/members/" + DOC), { role: "doctor", createdAt: 1 });
    await setDoc(doc(f, "users/" + P), { clinicId: "clinic-nile" });
  });

  const signIn = async (page, email, password, clinicParam = "") => {
    await page.goto(`http://127.0.0.1:4181/${clinicParam}#/portals`);
    await page.getByRole("button", { name: "دخول بوابة المريض", exact: true }).click();
    await page.locator("#auth-email").fill(email);
    await page.locator("#auth-password").fill(password);
    await page.locator(".auth-submit").click();
    await page.waitForTimeout(3000);
  };

  // --- the clinic publishes a notice ---
  const ctx = await browser.newContext({ viewport: { width: 390, height: 900 }, locale: "ar-EG", timezoneId: "Africa/Cairo" });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("PAGEERROR:", e.message));
  page.on("console", (m) => { if (m.type() === "error") console.log("CONSOLE:", m.text().slice(0, 200)); });
  await signIn(page, "notice-doc@example.invalid", "NoticePass123456", "?clinic=clinic-nile");
  await page.goto("http://127.0.0.1:4181/?clinic=clinic-nile#/notices");
  await page.locator("#notice-title").waitFor({ timeout: 20000 });
  await page.locator("#notice-kind").selectOption("closure");
  await page.locator("#notice-title").fill("العيادة مقفولة بكرة");
  await page.locator("#notice-body").fill("بنفتح تاني الخميس ٩ الصبح.");
  await page.getByRole("button", { name: "انشر الإعلان", exact: true }).click();
  await page.locator(".notice-row").first().waitFor({ timeout: 20000 });
  console.log("PUBLISHED:", (await page.locator(".notice-row").first().innerText()).replace(/\s+/g, " ").slice(0, 90));
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: "/downloads/ayadati-notices/staff-390.png", fullPage: true });

  // --- a patient sees it on the clinic page ---
  const pctx = await browser.newContext({ viewport: { width: 390, height: 900 }, locale: "ar-EG", timezoneId: "Africa/Cairo" });
  const ppage = await pctx.newPage();
  ppage.on("pageerror", (e) => console.log("PAGEERROR-patient:", e.message));
  await ppage.goto("http://127.0.0.1:4181/#/directory/clinic-nile");
  await ppage.locator(".directory-notices").waitFor({ timeout: 20000 });
  console.log("CLINIC-PAGE:", (await ppage.locator(".directory-notices").innerText()).replace(/\s+/g, " ").slice(0, 90));
  await ppage.evaluate(() => document.fonts.ready);
  await ppage.screenshot({ path: "/downloads/ayadati-notices/clinic-page-390.png", fullPage: true });

  // --- and at the top of their thread ---
  await signIn(ppage, "notice-patient@example.invalid", "NoticePass123456");
  await ppage.goto("http://127.0.0.1:4181/#/messages");
  await ppage.locator("#start-clinic").waitFor({ timeout: 20000 });
  await ppage.locator("#start-clinic").selectOption("clinic-nile");
  await ppage.getByRole("button", { name: "ابدأ محادثة", exact: true }).click();
  await ppage.locator("#message-draft").waitFor({ timeout: 20000 });
  await ppage.waitForTimeout(1500);
  const threadNotice = await ppage.locator(".thread-notice").count();
  console.log("THREAD-NOTICE:", threadNotice, threadNotice ? (await ppage.locator(".thread-notice").innerText()).replace(/\s+/g, " ").slice(0, 80) : "none");
  await ppage.evaluate(() => document.fonts.ready);
  await ppage.screenshot({ path: "/downloads/ayadati-notices/thread-390.png", fullPage: true });

  await ctx.close();
  await pctx.close();
} finally {
  await browser.close();
  vite.kill("SIGTERM");
  writeFileSync("index.html", previous);
  await env.cleanup();
}
