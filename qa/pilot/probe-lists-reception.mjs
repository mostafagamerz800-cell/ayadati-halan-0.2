import { chromium } from "playwright";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
const BASE = "https://mostafagamerz800-cell.github.io/ayadati-preview/";
const OUT = "/downloads/ayadati-reception"; mkdirSync(OUT, { recursive: true });
const cfg = JSON.parse(readFileSync("/tmp/reception.json", "utf8"));
const log = []; const say = (s) => { log.push(s); console.log(s); };
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const mk = async () => { const c = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG", timezoneId: "Africa/Cairo" }); const p = await c.newPage(); p.on("pageerror", (e) => say("PAGEERROR " + e.message.slice(0, 160))); p.on("console", (m) => { if (m.type() === "error") say("CONSOLE-ERROR " + m.text().slice(0, 160)); }); return p; };
try {
  const anon = await mk();
  await anon.goto(BASE + "#/directory", { waitUntil: "load" });
  await anon.waitForTimeout(6000);
  const cards = await anon.locator(".clinic-card").count();
  const names = await anon.locator(".clinic-card h2").evaluateAll((n) => n.map((x) => x.innerText.trim()));
  say(`signed-out directory cards=${cards} names=${JSON.stringify(names)}`);
  await anon.screenshot({ path: `${OUT}/01-directory-signed-out.png`, fullPage: true });

  const rec = await mk();
  await rec.goto(BASE + "#/reception", { waitUntil: "load" });
  await rec.waitForTimeout(2500);
  await rec.locator("#auth-email").fill(cfg.email);
  await rec.locator("#auth-password").fill(cfg.password);
  await rec.locator(".auth-submit").click();
  await rec.waitForTimeout(7000);
  say(`reception url=${rec.url()}`);
  const body = (await rec.locator("body").innerText()).replace(/\s+/g, " ");
  say(`reception body=${body.slice(0, 400)}`);
  const rows = await rec.locator("[data-booking-id]").count();
  say(`reception booking rows=${rows}`);
  const metrics = await rec.locator(".portal-metric strong").evaluateAll((n) => n.map((x) => x.innerText.trim()));
  say(`reception metrics=${JSON.stringify(metrics)}`);
  const confirmBtn = await rec.getByRole("button", { name: /تأكيد|أكد/ }).count();
  say(`reception confirm buttons=${confirmBtn}`);
  await rec.screenshot({ path: `${OUT}/02-reception-390.png`, fullPage: true });
  say("done");
} catch (e) { say("FAILED " + e.message.slice(0, 220)); }
finally { writeFileSync(`${OUT}/probe.log`, log.join("\n")); await b.close(); }
