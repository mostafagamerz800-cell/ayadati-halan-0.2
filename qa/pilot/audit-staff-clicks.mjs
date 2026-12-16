// The staff portals by clicks, with the same error capture as the screen pass: the queue, its
// doctor filter, the dashboard, a clinic message, the notices screen, the clinic settings
// pickers and the sign-out path. It does not change any visit's state on purpose; the visit
// state buttons are covered by `walk-visit-states.mjs`, which captures page errors itself.
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const BASE = process.env.WALK_BASE;
const c = JSON.parse(readFileSync("/tmp/bcwalk.json", "utf8"));
const found = [];
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, locale: "ar-EG" });
const p = await ctx.newPage();
let step = "start";
const note = (kind, text) => found.push({ step, kind, text: String(text).replace(/\s+/g, " ").slice(0, 220) });
p.on("pageerror", (e) => note("pageerror", e.message));
p.on("console", (m) => { if (m.type() === "error") note("console", m.text()); });
p.on("requestfailed", (r) => {
  const err = r.failure()?.errorText || "";
  if (err.includes("ERR_ABORTED")) return;
  note("requestfailed", `${r.method()} ${r.url().slice(0, 110)} ${err}`);
});
const body = async () => (await p.locator("body").innerText()).replace(/\s+/g, " ");
try {
  step = "sign in";
  await p.goto(BASE + "#/doctor", { waitUntil: "load" });
  await p.waitForTimeout(2500);
  await p.locator("#auth-email").fill(c.eO);
  await p.locator("#auth-password").fill(c.pO);
  await p.locator(".auth-submit").click();
  await p.waitForTimeout(8000);
  console.log("signed in=" + !(await p.locator("#auth-email").count()));

  step = "queue";
  await p.goto(BASE + "#/portals", { waitUntil: "load" });
  await p.waitForTimeout(7000);
  const metric = await p.locator(".portal-metric strong").first().innerText().catch(() => "?");
  console.log("queue rows=" + metric);
  const filter = p.locator("#queue-doctor");
  if (await filter.count()) {
    const opts = await filter.locator("option").evaluateAll((n) => n.map((o) => o.value));
    for (const v of opts.slice(0, 3)) {
      await filter.selectOption(v);
      await p.waitForTimeout(1200);
    }
    console.log("queue filter options=" + opts.length);
  }
  // Open the first visit row's actions, then close them again without choosing a state.
  const expand = p.locator(".queue-person button, .queue-row button").first();
  if (await expand.count()) {
    await expand.click({ timeout: 3000 }).catch(() => {});
    await p.waitForTimeout(1200);
  }
  const stateButtons = await p.getByRole("button", { name: /تم الكشف|لم يحضر|تحصيل نقدي/ }).count();
  console.log("visit state buttons offered=" + stateButtons);
  await p.screenshot({ path: "/downloads/ayadati-reception/J1-staff-queue.png", fullPage: true });

  step = "dashboard";
  await p.goto(BASE + "#/dashboard", { waitUntil: "load" });
  await p.waitForTimeout(8000);
  console.log("dashboard screen=" + (await p.locator("#dashboard-screen").count()) + " rows=" + (await p.locator(".dash-row").count()));
  await p.screenshot({ path: "/downloads/ayadati-reception/J2-staff-dashboard.png", fullPage: true });

  step = "clinic message";
  await p.goto(BASE + "#/messages", { waitUntil: "load" });
  await p.waitForTimeout(6000);
  // A thread has to be opened before there is a composer.
  const threadRow = p.locator(".messages-row").first();
  if (await threadRow.count()) { await threadRow.click({ timeout: 3000 }).catch(() => {}); await p.waitForTimeout(3500); }
  const box = p.locator("textarea").first();
  if (await box.count()) {
    await box.fill("رسالة من العيادة للتجربة");
    await p.getByRole("button", { name: /ابعت|إرسال/ }).first().click();
    await p.waitForTimeout(6000);
    const t = await body();
    console.log("clinic message on screen=" + t.includes("رسالة من العيادة للتجربة"));
    console.log("send error shown=" + t.includes("الرسالة ما اتبعتتش"));
  } else console.log("no compose box on the messages screen");
  await p.screenshot({ path: "/downloads/ayadati-reception/J3-staff-messages.png", fullPage: true });

  step = "notices";
  await p.goto(BASE + "#/notices", { waitUntil: "load" });
  await p.waitForTimeout(4000);
  const clear = p.locator("#notify-clear");
  console.log("notices screen clear button=" + (await clear.count()));
  await p.screenshot({ path: "/downloads/ayadati-reception/J4-staff-notices.png", fullPage: true });

  step = "settings";
  await p.goto(BASE + "#/settings", { waitUntil: "load" });
  await p.waitForTimeout(4000);
  console.log("settings links=" + (await p.locator(".settings-link").count()));

  step = "clinic profile pickers";
  await p.goto(BASE + "#/clinic/profile", { waitUntil: "load" });
  await p.waitForTimeout(6000);
  const gov = p.locator("#clinic-governorate");
  if (await gov.count()) {
    const before = await gov.inputValue();
    const options = await gov.locator("option").evaluateAll((n) => n.map((o) => o.value).filter(Boolean));
    const other = options.find((v) => v !== before);
    if (other) {
      await gov.selectOption(other);
      await p.waitForTimeout(900);
      const centers = await p.locator("#clinic-center option").count();
      console.log(`picked ${other}, districts offered=${centers}`);
      await gov.selectOption(before || options[0]);
      await p.waitForTimeout(900);
    }
    console.log("governorate restored=" + (await gov.inputValue()));
  } else console.log("no governorate picker");
  await p.screenshot({ path: "/downloads/ayadati-reception/J5-staff-profile.png", fullPage: true });

  step = "sign out";
  await p.goto(BASE + "#/portals", { waitUntil: "load" });
  await p.waitForTimeout(5000);
  await p.locator("#app-menu-button").click();
  await p.waitForTimeout(1200);
  await p.locator("#menu-signout").click();
  await p.waitForTimeout(2000);
  const t = await body();
  console.log("confirm bar asked=" + t.includes("متأكد"));
  await p.screenshot({ path: "/downloads/ayadati-reception/J6-signout-confirm.png", fullPage: true });
  const confirmBtn = p.getByRole("button", { name: /تسجيل الخروج|أيوه/ }).last();
  if (await confirmBtn.count()) { await confirmBtn.click(); await p.waitForTimeout(5000); }
  console.log("signed out=" + ((await body()).includes("بوابة") || (await p.locator("#auth-email").count()) > 0));
} catch (e) {
  note("script", `${step}: ${e.message}`);
  console.log(`FAILED at ${step}: ${e.message.slice(0, 200)}`);
} finally {
  await b.close();
  console.log("\n---- collected ----");
  if (!found.length) console.log("no uncaught errors, no console errors, no failed requests");
  for (const f of found) console.log(`${f.step} [${f.kind}] ${f.text}`);
  console.log(`SUMMARY: ${found.length} finding(s)`);
}
