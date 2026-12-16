// What fires after sign-out and is refused. Prints the message and the stack so the source can
// be found instead of guessed.
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const BASE = process.env.WALK_BASE;
const c = JSON.parse(readFileSync("/tmp/bcwalk.json", "utf8"));
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const p = await (await b.newContext({ viewport: { width: 1280, height: 900 }, locale: "ar-EG" })).newPage();
p.on("pageerror", (e) => console.log("PAGEERROR " + e.message + "\nSTACK " + String(e.stack || "").slice(0, 900)));
p.on("console", (m) => { if (m.type() === "error" || m.text().startsWith("REJECT")) console.log("CONSOLE " + m.text().slice(0, 800)); });
await p.addInitScript(() => {
  window.addEventListener("unhandledrejection", (e) => {
    const r = e.reason || {};
    console.log("REJECT " + String((r && r.message) || r) + " || " + String((r && r.stack) || "").slice(0, 700));
  });
});
try {
  await p.goto(BASE + "#/doctor", { waitUntil: "load" });
  await p.waitForTimeout(2500);
  await p.locator("#auth-email").fill(c.eO);
  await p.locator("#auth-password").fill(c.pO);
  await p.locator(".auth-submit").click();
  await p.waitForTimeout(8000);
  await p.goto(BASE + "#/portals", { waitUntil: "load" });
  await p.waitForTimeout(5000);
  console.log("before sign-out url=" + p.url());
  await p.locator("#app-menu-button").click();
  await p.waitForTimeout(1000);
  await p.locator("#menu-signout").click();
  await p.waitForTimeout(1500);
  await p.getByRole("button", { name: "أيوه، اخرج" }).click();
  await p.waitForTimeout(6000);
  const t = (await p.locator("body").innerText()).replace(/\s+/g, " ");
  console.log("after sign-out url=" + p.url());
  console.log("portal chooser=" + t.includes("بوابة") + " login form=" + (await p.locator("#auth-email").count()));
  await p.screenshot({ path: "/downloads/ayadati-reception/J7-after-signout.png", fullPage: true });
} catch (e) { console.log("FAILED " + e.message.slice(0, 200)); }
finally { await b.close(); }
