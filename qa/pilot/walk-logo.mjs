import { chromium } from "playwright";
const BASE = process.env.WALK_BASE;
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG" })).newPage();
try {
  // the first screen: the boot shell before the app mounts
  await p.route("**/identitytoolkit.googleapis.com/**", () => {});
  await p.goto(BASE, { waitUntil: "domcontentloaded" });
  await p.waitForTimeout(600);
  console.log("boot logo=" + (await p.locator(".boot-logo").count()));
  const src = await p.locator(".boot-logo").getAttribute("src").catch(() => "");
  console.log("boot logo inline=" + String(src).startsWith("data:image"));
  await p.screenshot({ path: "/downloads/ayadati-reception/D0-boot.png", fullPage: false });
  console.log("favicon=" + ((await p.locator('link[rel="icon"]').getAttribute("href").catch(() => "")) || "").slice(0, 22));
  await p.unroute("**/identitytoolkit.googleapis.com/**");
  await p.goto(BASE, { waitUntil: "load" });
  await p.waitForTimeout(4000);
  console.log("landing logo=" + (await p.locator(".landing-logo").count()));
  await p.screenshot({ path: "/downloads/ayadati-reception/D1-landing-logo.png", fullPage: false });
} catch (e) { console.log("FAILED " + e.message.slice(0, 200)); }
finally { await b.close(); }
