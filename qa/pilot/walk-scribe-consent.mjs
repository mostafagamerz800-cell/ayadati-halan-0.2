// The consent notice has to say what the system actually does, including what is not guaranteed.
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const BASE = process.env.WALK_BASE;
const c = JSON.parse(readFileSync("/tmp/bcwalk.json", "utf8"));
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG" })).newPage();
try {
  await p.goto(BASE + "#/doctor", { waitUntil: "load" });
  await p.waitForTimeout(2500);
  await p.locator("#auth-email").fill(c.eO);
  await p.locator("#auth-password").fill(c.pO);
  await p.locator(".auth-submit").click();
  await p.waitForTimeout(8000);
  await p.goto(BASE + "#/clinic/scribe", { waitUntil: "load" });
  await p.waitForTimeout(3000);
  const text = await p.locator("#scribe-consent").innerText().catch(() => "");
  const checks = {
    "says the bridge deletes the temp file after transcription": text.includes("بيشيله بعد التحويل"),
    "says it is deleted when transcription fails too": text.includes("لو التحويل فشل بخطأ"),
    "says a crash can leave the temp file on disk": text.includes("ممكن يفضل على القرص"),
    "says nobody else removes it": text.includes("محدش بيشيله غيرك"),
    "says the app holds the audio in page memory then drops it": text.includes("ذاكرة الصفحة") && text.includes("بيرميه"),
    "says nothing is stored in the browser": text.includes("مفيش صوت بيتحفظ في المتصفح"),
    "no longer claims the temp file is always deleted": !text.includes("الملف المؤقت اللي بيتكتب عليه بيتشال بعد التحويل"),
    "says discard drops the audio too": text.includes("الصوت بيترمي من ذاكرة الصفحة"),
  };
  for (const [label, ok] of Object.entries(checks)) console.log(`${ok ? "ok  " : "FAIL"} ${label}`);
  console.log("lines in the notice=" + (await p.locator("#scribe-consent li").count()));
  await p.screenshot({ path: "/downloads/ayadati-reception/M1-consent-honest.png", fullPage: true });
} catch (e) { console.log("FAILED " + e.message.slice(0, 200)); }
finally { await b.close(); }
