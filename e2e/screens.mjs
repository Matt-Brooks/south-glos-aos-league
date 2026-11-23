// Takes design review screenshots of a running server. Not part of the test suite.
// Usage: node e2e/screens.mjs <output folder> [base URL] [only these paths...]
import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";

const [out = ".screens", base = "http://localhost:3100", ...only] = process.argv.slice(2);
const PAGES = [
  "/aos",
  "/spearhead",
  "/aos/games",
  "/spearhead/games",
  "/aos/games/12",
  "/aos/games/4",
  "/aos/lists",
  "/aos/units",
  "/aos/insights",
  "/spearhead/insights",
  "/aos/players",
  "/aos/factions",
  "/aos/head-to-head",
  "/aos/players/Matt",
  "/aos/factions/Skaven",
  "/aos/armies?faction=Stormcast%20Eternals",
  "/aos/lists/1",
  "/aos/season",
  "/aos/plan-roller",
  "/aos/next-matchup",
  "/admin",
];

mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
for (const width of [390, 1440]) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
  for (const path of only.length > 0 ? only : PAGES) {
    await page.goto(base + path, { waitUntil: "load" });
    await page.waitForTimeout(350);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    const name = path.replace(/^\//, "").replace(/[^a-z0-9]+/gi, "-");
    await page.screenshot({ path: `${out}/${name}-${width}.png`, fullPage: true });
    console.log(`${width} ${path} overflow=${overflow}`);
  }
  await page.close();
}
await browser.close();
