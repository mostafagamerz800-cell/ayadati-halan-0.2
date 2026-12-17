// The reception screen, as a receptionist account on the fixture clinic.
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const BASE = process.env.WALK_BASE;
const me = JSON.parse(readFileSync("/tmp/recwalk.json", "utf8"));
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-EG", timezoneId: "Africa/Cairo" })).newPage();
const loud = [];
p.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") loud.push(m.type() + ": " + m.text().slice(0, 200)); });
p.on("pageerror", (e) => loud.push("pageerror: " + e.message.slice(0, 200)));
const text = async () => (await p.locator("body").innerText()).replace(/\s+/g, " ");
try {
  await p.goto(BASE + "#/doctor", { waitUntil: "load" });
  await p.waitForTimeout(2500);
  await p.locator("#auth-email").fill(me.email);
  await p.locator("#auth-password").fill(me.password);
  await p.locator(".auth-submit").click();
  await p.waitForTimeout(9000);
  await p.goto(BASE + "#/reception", { waitUntil: "load" });
  await p.waitForTimeout(9000);
  const t = await text();
  console.log("page at #/reception=" + t.slice(0, 300));
  console.log("reception open=" + t.includes("مكتب الاستقبال"));
  console.log("heading=" + (t.match(/مكتب الاستقبال.{0,100}/) || ["?"])[0]);
  console.log("metrics=" + (t.match(/طلبات جديدة.{0,70}/) || ["?"])[0]);
  const rows = await p.locator("article[data-booking-id]").count();
  console.log("booking rows=" + rows);
  const first = await p.locator("article[data-booking-id]").allInnerTexts();
  first.slice(0, 3).forEach((r, i) => console.log(" row" + i + "=" + r.replace(/\s+/g, " ").slice(0, 140)));
  console.log("row actions=" + JSON.stringify(await p.locator("article[data-booking-id] button").allInnerTexts()));
  const perRow = [];
  for (let i = 0; i < rows; i++) {
    const btns = await p.locator("article[data-booking-id]").nth(i).locator("button").allInnerTexts();
    const primaries = await p.locator("article[data-booking-id]").nth(i).locator("button.primary").count();
    perRow.push({ i, btns: btns.map((x) => x.trim()), primaries });
  }
  perRow.forEach((r) => console.log("row" + r.i + " buttons=" + JSON.stringify(r.btns) + " primaries=" + r.primaries));
  console.log("duplicate no-show on any row=" + perRow.some((r) => r.btns.filter((b) => b === "لم يحضر").length > 1));
  console.log("rows with exactly one primary=" + perRow.every((r) => r.primaries === 1));
  await p.screenshot({ path: "/downloads/ayadati-reception/Q3-reception-viewport.png" });
  await p.screenshot({ path: "/downloads/ayadati-reception/Q2-reception.png", fullPage: true });
  for (const label of ["طلبات جديدة", "الطابور", "منتهية", "الكل"]) {
    await p.locator(".portal-filter button", { hasText: label }).first().click();
    await p.waitForTimeout(1000);
    console.log("filter " + label + " rows=" + (await p.locator("article[data-booking-id]").count()));
  }
  await p.locator(".portal-search input").fill("zzz");
  await p.waitForTimeout(1000);
  console.log("search no match rows=" + (await p.locator("article[data-booking-id]").count()) + " empty state=" + (await text()).includes("جرّب تصفية"));
  await p.locator(".portal-search input").fill("");
  await p.waitForTimeout(800);
  // The fixed bottom bar must not cover the last row once the list is scrolled to the end.
  const measure = await p.evaluate(async () => {
    window.scrollTo(0, document.body.scrollHeight);
    await new Promise((r) => setTimeout(r, 600));
    const bar = document.querySelector(".app-pill") || document.querySelector(".app-bottom-bar");
    const rows = [...document.querySelectorAll("article[data-booking-id]")];
    const last = rows[rows.length - 1];
    return {
      barTop: bar ? Math.round(bar.getBoundingClientRect().top) : null,
      lastBottom: last ? Math.round(last.getBoundingClientRect().bottom) : null,
    };
  });
  console.log("last row clears the bar=" + (measure.barTop !== null && measure.lastBottom !== null && measure.lastBottom <= measure.barTop) + " " + JSON.stringify(measure));
  await p.screenshot({ path: "/downloads/ayadati-reception/Q4-reception-bottom.png" });
  console.log("page text=" + (await text()).slice(0, 400));
} catch (e) { console.log("FAILED " + e.message.slice(0, 220)); }
finally { await b.close(); console.log("console=" + JSON.stringify([...new Set(loud)].slice(0, 6))); }
