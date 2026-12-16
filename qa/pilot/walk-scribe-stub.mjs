// The السكرايب tab with a bridge answering on the local address: the doctor picks a visit,
// records, gets a draft back, checks the numbers it flags, and approves it. The fake microphone
// is Chromium's own, so no real room is recorded.
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const BASE = process.env.WALK_BASE;
const c = JSON.parse(readFileSync("/tmp/bcwalk.json", "utf8"));
const b = await chromium.launch({
  executablePath: "/usr/bin/google-chrome-stable",
  headless: true,
  args: [
    "--no-sandbox",
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
  ],
});
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG" });
await ctx.grantPermissions(["microphone"]);
const p = await ctx.newPage();
await p.addInitScript(() => {
  const md = navigator.mediaDevices;
  if (!md || !md.getUserMedia) return;
  const original = md.getUserMedia.bind(md);
  md.getUserMedia = async (constraints) => {
    const stream = await original(constraints);
    window.__scribeStream = stream;
    return stream;
  };
});
const setHidden = (hidden) =>
  p.evaluate((h) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (h ? "hidden" : "visible") });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => h });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
const errors = [];
const foreign = [];
p.on("pageerror", (e) => errors.push("pageerror: " + e.message));
p.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text().slice(0, 200)); });
p.on("request", (r) => {
  const url = r.url();
  if (url.startsWith("http://127.0.0.1:8899") || url.startsWith("http://127.0.0.1:8777")) return;
  if (url.includes("googleapis.com") || url.includes("gstatic.com") || url.includes("firestore")) return;
  foreign.push(url.slice(0, 120));
});
const body = async () => (await p.locator("body").innerText()).replace(/\s+/g, " ");
try {
  await p.goto(BASE + "#/doctor", { waitUntil: "load" });
  await p.waitForTimeout(2500);
  await p.locator("#auth-email").fill(c.eO);
  await p.locator("#auth-password").fill(c.pO);
  await p.locator(".auth-submit").click();
  await p.waitForTimeout(8000);
  await p.goto(BASE + "#/clinic/scribe", { waitUntil: "load" });
  await p.waitForTimeout(2500);
  if (await p.locator("#scribe-consent").count()) {
    await p.locator("#scribe-consent-accept").click();
    await p.waitForTimeout(6000);
  }
  console.log("bridge ready, visit picker=" + (await p.locator("#scribe-pick-visit").count()));
  const t = await body();
  console.log("says nothing leaves the machine=" + t.includes("مش بيخرجوا منه"));
  console.log("start blocked before a visit=" + (await p.locator("#scribe-start").isDisabled().catch(() => "no-button")));
  console.log("asks for a visit=" + (await p.locator("#scribe-need-visit").count()));
  console.log("stt state shown=" + (await p.locator("#scribe-stt-state").innerText().catch(() => "")));
  await p.screenshot({ path: "/downloads/ayadati-reception/K3-scribe-no-visit.png", fullPage: true });

  const options = await p.locator("#scribe-visit option").evaluateAll((n) => n.map((o) => o.value).filter(Boolean));
  console.log("visits offered=" + options.length);
  await p.locator("#scribe-visit").selectOption(options[0]);
  await p.waitForTimeout(800);
  console.log("start enabled after picking=" + !(await p.locator("#scribe-start").isDisabled()));
  await p.locator("#scribe-start").click();
  await p.waitForTimeout(3000);
  console.log("recording line=" + (await p.locator("#scribe-recording-line").count()));
  await p.screenshot({ path: "/downloads/ayadati-reception/K4-scribe-recording.png", fullPage: true });
  await p.locator("#scribe-stop").click();
  await p.waitForTimeout(9000);
  const draft = await p.locator("#scribe-draft").inputValue().catch(() => "");
  console.log("draft text=" + draft.slice(0, 60));
  const warn = await p.locator("#scribe-warning").innerText().catch(() => "");
  console.log("warning says machine draft=" + warn.includes("مسودة من الماكينة"));
  console.log("warning names the error rate=" + warn.includes("٨١٪"));
  console.log("warning names the 240->42 case=" + (warn.includes("٢٤٠") && warn.includes("٤٢")));
  const segs = await p.locator("#scribe-segments li").count();
  const pairs = await p.locator("#scribe-segments .scribe-pair").count();
  console.log(`segments=${segs} answers showing their question=${pairs}`);
  const confirmCount = await p.locator("#scribe-confirm input[type=checkbox]").count();
  console.log("things to confirm one by one=" + confirmCount);
  console.log("approve blocked before confirming=" + (await p.locator("#scribe-approve").isDisabled()));
  console.log("unchecked line=" + (await p.locator("#scribe-unchecked").innerText().catch(() => "")));
  console.log("guard list=" + (await p.locator("#scribe-guard").count()));
  await p.screenshot({ path: "/downloads/ayadati-reception/K5-scribe-draft.png", fullPage: true });
  const boxes = p.locator("#scribe-confirm input[type=checkbox]");
  for (let i = 0; i < confirmCount; i += 1) {
    await boxes.nth(i).check();
    await p.waitForTimeout(250);
    if (i < confirmCount - 1) {
      console.log(`  after ${i + 1} of ${confirmCount} approve still blocked=` + (await p.locator("#scribe-approve").isDisabled()));
    }
  }
  console.log("approve enabled after all confirmed=" + !(await p.locator("#scribe-approve").isDisabled()));
  await p.locator("#scribe-draft").fill(draft + " الضغط ١٢٠ على ٨٠.");
  await p.waitForTimeout(600);
  console.log("after editing: confirmations=" + (await p.locator("#scribe-confirm input[type=checkbox]").count()) +
    " approve blocked again=" + (await p.locator("#scribe-approve").isDisabled()));
  const all = await p.locator("#scribe-confirm input[type=checkbox]").count();
  for (let i = 0; i < all; i += 1) await p.locator("#scribe-confirm input[type=checkbox]").nth(i).check();
  await p.waitForTimeout(400);
  console.log("approve enabled after confirming the edited draft=" + !(await p.locator("#scribe-approve").isDisabled()));
  await p.locator("#scribe-approve").click();
  await p.waitForTimeout(1200);
  console.log("approved line=" + (await p.locator("#scribe-approved").count()));
  await p.screenshot({ path: "/downloads/ayadati-reception/K5-scribe-draft.png", fullPage: true });
  // discard clears the draft from the screen
  await p.locator("#scribe-discard").click();
  await p.waitForTimeout(1500);
  console.log("after discard draft gone=" + ((await p.locator("#scribe-draft").count()) === 0));
  console.log("back at the visit picker=" + (await p.locator("#scribe-pick-visit").count()));

  // ---- second pass: the screen staying on, a hidden tab, and a microphone that goes away ----
  await p.locator("#scribe-start").click();
  await p.waitForTimeout(2500);
  const wake = await p.locator("#scribe-wake-line").innerText().catch(() => "");
  console.log("wake lock line=" + wake.replace(/\s+/g, " ").slice(0, 80));
  // what the browser is actually holding while the tab records and after the draft arrives
  const storageDuring = await p.evaluate(async () => {
    const dbs = (indexedDB.databases ? await indexedDB.databases() : []).map((d) => d.name);
    const keys = Object.keys(localStorage);
    let cacheNames = [];
    if (typeof caches !== "undefined") { try { cacheNames = await caches.keys(); } catch { cacheNames = ["unreadable"]; } }
    const sw = navigator.serviceWorker ? (await navigator.serviceWorker.getRegistrations()).length : 0;
    return { dbs, keys, cacheNames, sw };
  });
  console.log("browser storage while recording=" + JSON.stringify(storageDuring));
  console.log("wake lock state=" + (wake.includes("مش هتقفل") ? "held" : wake.includes("رفض") ? "refused" : wake.includes("بقى ممكن تقفل") ? "lost" : "unknown"));
  console.log("tells the doctor to keep the tab open=" + (await p.locator("#scribe-keep-open").count()));
  await p.screenshot({ path: "/downloads/ayadati-reception/K7-scribe-awake.png", fullPage: true });

  await setHidden(true);
  await p.waitForTimeout(1200);
  await setHidden(false);
  await p.waitForTimeout(1500);
  const hiddenWarn = await p.locator("#scribe-hidden-warning").innerText().catch(() => "");
  console.log("hidden-tab warning shown=" + (hiddenWarn.length > 0));
  console.log("hidden warning is honest=" + (hiddenWarn.includes("مش مضمون") || hiddenWarn.includes("ممكن يكون وقّف")));
  const wakeAfter = await p.locator("#scribe-wake-line").innerText().catch(() => "");
  console.log("wake lock re-requested after coming back=" + (wakeAfter.includes("مش هتقفل") || wakeAfter.includes("رفض")));
  await p.screenshot({ path: "/downloads/ayadati-reception/K8-scribe-hidden.png", fullPage: true });

  await p.evaluate(() => {
    const stream = window.__scribeStream;
    if (stream) stream.getAudioTracks().forEach((track) => track.dispatchEvent(new Event("ended")));
  });
  await p.waitForTimeout(1200);
  console.log("microphone-lost notice=" + (await p.locator("#scribe-mic-lost").count()));
  console.log("recording line gone=" + ((await p.locator("#scribe-recording-line").count()) === 0));
  console.log("stop button gone=" + ((await p.locator("#scribe-stop").count()) === 0));
  await p.waitForTimeout(9000);
  const keptDraft = await p.locator("#scribe-draft").inputValue().catch(() => "");
  console.log("captured audio still transcribed=" + (keptDraft.length > 20));
  console.log("draft after a lost microphone=" + keptDraft.slice(0, 50));
  await p.screenshot({ path: "/downloads/ayadati-reception/K9-scribe-mic-lost.png", fullPage: true });
  const storageAfter = await p.evaluate(async () => {
    const dbs = (indexedDB.databases ? await indexedDB.databases() : []).map((d) => d.name);
    const keys = Object.keys(localStorage);
    let cacheNames = [];
    if (typeof caches !== "undefined") { try { cacheNames = await caches.keys(); } catch { cacheNames = ["unreadable"]; } }
    const sw = navigator.serviceWorker ? (await navigator.serviceWorker.getRegistrations()).length : 0;
    return { dbs, keys, cacheNames, sw };
  });
  console.log("browser storage after the draft=" + JSON.stringify(storageAfter));
  await p.reload({ waitUntil: "load" });
  await p.waitForTimeout(6000);
  console.log("draft after a reload (should be gone)=" + ((await p.locator("#scribe-draft").count()) === 0));
  console.log("still past the consent after reload=" + ((await p.locator("#scribe-pick-visit").count()) === 1));
} catch (e) { console.log("FAILED " + e.message.slice(0, 240)); }
finally {
  await b.close();
  console.log("errors=" + JSON.stringify(errors));
  console.log("non-local requests=" + JSON.stringify([...new Set(foreign)]));
}
