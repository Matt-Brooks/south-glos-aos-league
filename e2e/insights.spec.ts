import { expect, test } from "@playwright/test";

const CARDS = [
  "first-turn",
  "underdog",
  "comebacks",
  "battleplans",
  "tactics",
  "objectives",
  "points",
  "rules-source",
];

test("every insight has a headline, sample size and caveat", async ({ page }) => {
  await page.goto("/insights");
  for (const id of CARDS) {
    const card = page.getByTestId(`insight-${id}`);
    await expect(page.getByTestId(`headline-${id}`)).not.toBeEmpty();
    await expect(card).toContainText(/n=\d+/);
    await expect(page.getByTestId(`caveat-${id}`)).toContainText("Caveat:");
  }
});

test("the trust banner states the small sample and coverage", async ({ page }) => {
  await page.goto("/insights");
  const banner = page.getByTestId("trust-banner");
  await expect(banner).toHaveAttribute("data-level", "low");
  await expect(banner).toContainText("How much to trust this: Low");
  await expect(banner).toContainText("Small sample: 20 games");
  await expect(banner).toContainText("Round analysis uses 15 of 20 games");
  await expect(banner).toContainText("Named tactic scoring exists for 1 game");
});

test("insights show values computed from the league data", async ({ page }) => {
  await page.goto("/insights");
  await expect(page.getByTestId("headline-first-turn")).toContainText("won 9 of 20 games (45%)");
  await expect(page.getByTestId("caveat-first-turn")).toContainText("19 from BG Stats, 1 inferred");
  await expect(page.getByTestId("headline-underdog")).toContainText("of 57 rounds");
  await expect(page.getByTestId("headline-underdog")).toContainText("4 of 14 winners came from behind");
  await expect(page.getByTestId("insight-underdog")).toContainText("from 14 VP behind");
  await expect(page.getByTestId("headline-comebacks")).toContainText("won 11 of 15 games, drew 1 and lost 3");
  await expect(page.getByTestId("blown-leads")).toContainText("Kurt led by 14, Jonty won");
  await expect(page.getByTestId("headline-objectives")).toContainText("2 of 13 winners");
  await expect(page.getByTestId("close-games")).toContainText("n=3");
  await expect(page.getByTestId("points-table")).toContainText("2000");
  await expect(page.getByTestId("headline-battleplans")).toContainText("from 1 game");
  await expect(page.getByTestId("caveat-objectives")).toContainText("leaving out 1 game with round totals only");
});

test("caveats follow the filtered games", async ({ page }) => {
  await page.goto("/insights?handbook=2026-27");
  await expect(page.getByTestId("caveat-objectives")).not.toContainText("round totals only");
  await expect(page.getByTestId("caveat-points")).toContainText("Only one points level");
});

test("insights load with no browser errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  for (const path of ["/insights", "/insights?mode=spearhead", "/insights?handbook=2026-27"]) {
    await page.goto(path, { waitUntil: "networkidle" });
  }
  expect(errors).toEqual([]);
});

test("filters change the insights", async ({ page }) => {
  await page.goto("/insights?handbook=2026-27");
  await expect(page.getByTestId("trust-banner")).toHaveAttribute("data-level", "very-low");
  await expect(page.getByTestId("trust-banner")).toContainText("only 3 games");

  await page.goto("/insights?mode=spearhead");
  await expect(page.getByTestId("trust-banner")).toHaveAttribute("data-level", "low");
  await expect(page.getByTestId("trust-banner")).toContainText("Small sample: 26 games");
  await expect(page.getByTestId("headline-first-turn")).toContainText("won 18 of 26 games");
  await expect(page.getByTestId("caveat-first-turn")).toContainText("53 games with no first player");
  await expect(page.getByTestId("insight-underdog")).toHaveCount(0);
  await expect(page.getByTestId("spearhead-note")).toBeVisible();
});

test("insights fit a 380px screen", async ({ page }) => {
  await page.setViewportSize({ width: 380, height: 800 });
  for (const path of ["/insights", "/insights?mode=spearhead", "/insights?handbook=2026-27"]) {
    await page.goto(path);
    await page.evaluate(() => {
      document.querySelectorAll("details").forEach((item) => {
        item.open = true;
      });
    });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
});
