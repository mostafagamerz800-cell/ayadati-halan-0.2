// The unhandled-exception pass: open every screen a patient and a clinic owner can reach and
// record what actually breaks. Nothing here judges the product; it collects uncaught errors,
// console errors and failed requests, with the route they happened on, so the list is real
// failures instead of a reading of the code.
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const BASE = process.env.WALK_BASE;
const c = JSON.parse(readFileSync("/tmp/bcwalk.json", "utf8"));

const SCREENS = [
  "#/doctor",
  "#/directory",
  "#/portals",
  "#/patient",
  "#/messages",
  "#/notices",
  "#/settings",
  "#/clinic/profile",
  "#/dashboard",
  "#/join",
  "#/",
];

const found = [];
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });

async function run(role, email, password) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG" });
  const p = await ctx.newPage();
  let route = "sign-in";
  const note = (kind, text) => found.push({ role, route, kind, text: String(text).replace(/\s+/g, " ").slice(0, 220) });
  p.on("pageerror", (e) => note("pageerror", e.message));
  p.on("console", (m) => {
    if (m.type() !== "error") return;
    const t = m.text();
    // The app logs some expected refusals itself; those are listed, not hidden.
    note("console", t);
  });
  p.on("requestfailed", (r) => {
    const err = r.failure()?.errorText || "";
    if (err.includes("ERR_ABORTED")) return;
    note("requestfailed", `${r.method()} ${r.url().slice(0, 120)} ${err}`);
  });
  try {
    await p.goto(BASE + "#/doctor", { waitUntil: "load" });
    await p.waitForTimeout(2500);
    await p.locator("#auth-email").fill(email);
    await p.locator("#auth-password").fill(password);
    await p.locator(".auth-submit").click();
    await p.waitForTimeout(7000);
    const signedIn = (await p.locator("body").innerText()).includes("خروج") || !(await p.locator("#auth-email").count());
    console.log(`${role}: signed in=${signedIn}`);
    for (const hash of SCREENS) {
      route = hash;
      await p.goto(BASE + hash, { waitUntil: "load" });
      await p.waitForTimeout(4000);
      const body = (await p.locator("body").innerText()).replace(/\s+/g, " ");
      const blank = body.trim().length < 40;
      if (blank) note("blank", `screen rendered ${body.trim().length} characters`);
      const broken = body.includes("حدث خطأ") || body.includes("حصل خطأ") || body.includes("Something went wrong");
      if (broken) note("error-screen", "the app showed an error screen");
      console.log(`  ${hash} -> ${blank ? "BLANK" : "ok"} (${body.trim().length} chars)`);
    }
  } catch (e) {
    note("script", e.message);
    console.log(`${role}: FAILED ${e.message.slice(0, 160)}`);
  }
  await ctx.close();
}

await run("patient", c.eP, c.pP);
await run("owner", c.eO, c.pO);
await b.close();

console.log("\n---- collected ----");
if (!found.length) console.log("no uncaught errors, no console errors, no failed requests");
for (const f of found) console.log(`${f.role} ${f.route} [${f.kind}] ${f.text}`);
console.log(`SUMMARY: ${found.length} finding(s)`);
