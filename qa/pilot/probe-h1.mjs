import { chromium } from "playwright";
const BASE = "https://mostafagamerz800-cell.github.io/ayadati-preview/";
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome-stable", headless: true, args: ["--no-sandbox"] });
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, locale: "ar-EG" })).newPage();
await p.goto(BASE + "#/directory", { waitUntil: "load" });
await p.waitForTimeout(5000);
console.log("h1s=" + JSON.stringify(await p.locator("h1").evaluateAll((n) => n.map((x) => x.innerText.trim()))));
await p.screenshot({ path: "/downloads/ayadati-reception/03-directory-copy.png", fullPage: true });
await b.close();
