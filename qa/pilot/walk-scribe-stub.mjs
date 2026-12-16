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
const errors = [];
const foreign = [];
p.on("pageerror", (e) => errors.push("pageerror: " + e.message));
p.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text().slice(0, 200)); });
p.on("request", (r) => {
  const url = r.url();
  if (url.startsWith("http://127.0.0.1:8899") || url.startsWith("http://127.0.0.1:8765")) return;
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
  console.log("guard list=" + (await p.locator("#scribe-guard").count()));
  console.log("approve button=" + (await p.locator("#scribe-approve").count()));
  await p.locator("#scribe-approve").click();
  await p.waitForTimeout(1200);
  console.log("approved line=" + (await p.locator("#scribe-approved").count()));
  await p.screenshot({ path: "/downloads/ayadati-reception/K5-scribe-draft.png", fullPage: true });
  // discard clears the draft from the screen
  await p.locator("#scribe-discard").click();
  await p.waitForTimeout(1500);
  console.log("after discard draft gone=" + ((await p.locator("#scribe-draft").count()) === 0));
  console.log("back at the visit picker=" + (await p.locator("#scribe-pick-visit").count()));
} catch (e) { console.log("FAILED " + e.message.slice(0, 240)); }
finally {
  await b.close();
  console.log("errors=" + JSON.stringify(errors));
  console.log("non-local requests=" + JSON.stringify([...new Set(foreign)]));
}
