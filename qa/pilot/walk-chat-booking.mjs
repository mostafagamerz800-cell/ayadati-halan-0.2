// The booking gate on talking to a clinic, walked through the app itself: a patient with a
// booking opens the conversation, sends a message and sees it arrive; a clinic the patient
// never visited offers no way in. The rules are what enforce the gate; this proves the app
// still works for the patient who is allowed.
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const BASE = process.env.WALK_BASE;
const c = JSON.parse(readFileSync("/tmp/bcwalk.json", "utf8"));
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG" })).newPage();
const text = async () => (await p.locator("body").innerText()).replace(/\s+/g, " ");
try {
  await p.goto(BASE + "#/doctor", { waitUntil: "load" });
  await p.waitForTimeout(2500);
  await p.locator("#auth-email").fill(c.eP);
  await p.locator("#auth-password").fill(c.pP);
  await p.locator(".auth-submit").click();
  await p.waitForTimeout(7000);

  // 1. the conversation the patient is allowed to have
  await p.goto(BASE + "#/portals", { waitUntil: "load" });
  await p.waitForTimeout(6000);
  const talk = p.getByRole("button", { name: "تواصل مع العيادة" }).first();
  console.log("talk button on the appointment=" + (await talk.count()));
  await talk.click();
  await p.waitForTimeout(6000);
  console.log("hash=" + new URL(p.url()).hash);

  const box = p.locator("textarea").first();
  const line = "استفسار بسيط عن الموعد";
  await box.fill(line);
  await p.waitForTimeout(400);
  const sendBtn = p.getByRole("button", { name: /ابعت|إرسال|send/i }).first();
  await sendBtn.click();
  await p.waitForTimeout(7000);
  const after = await text();
  console.log("message on the screen=" + after.includes(line));
  console.log("send error shown=" + after.includes("الرسالة ما اتبعتتش"));
  await p.screenshot({ path: "/downloads/ayadati-reception/I3-chat-sent.png", fullPage: true });

  // 2. the clinic the patient never booked with offers no conversation
  await p.goto(BASE + "#/doctor", { waitUntil: "load" });
  await p.waitForTimeout(6000);
  const cards = p.locator("[id^='clinic-open'], .directory-card, .directory-clinic").first();
  const count = await p.locator(".directory-card, .directory-clinic").count();
  console.log("cards on the directory=" + count);
  if (count > 0) {
    await cards.click().catch(() => {});
    await p.waitForTimeout(5000);
    const body = await text();
    const chatFab = await p.locator("#clinic-chat").count();
    console.log("opened a clinic page, chat button=" + chatFab);
  }
  await p.screenshot({ path: "/downloads/ayadati-reception/I4-directory.png", fullPage: true });
} catch (e) { console.log("FAILED " + e.message.slice(0, 200)); }
finally { await b.close(); }
