import { expect, test } from "@playwright/test";

test("stats shows the league table with sample sizes", async ({ page }) => {
  await page.goto("/aos/stats");
  await expect(page.getByTestId("stats-scope")).toContainText("Based on 20 games");
  const matt = page.getByTestId("league-table").getByRole("row", { name: /^Matt/ });
  await expect(matt).toContainText("n=10");
  await expect(matt).toContainText("8-2-0");
  await expect(matt).toContainText("80%");
  const records = page.getByTestId("records");
  await expect(records).toContainText("47 VP margin");
  await expect(records).toContainText("Kurt 55 v Thom 55");
  await expect(page.getByTestId("elo-Matt")).toBeVisible();
  await expect(page.getByTestId("elo-Kurt")).toBeVisible();
});

test("the game switch and handbook filter change the stats and stay in the URL", async ({
  page,
}) => {
  await page.goto("/aos/stats");
  await page.getByRole("link", { name: "GH 2026-27" }).click();
  await expect(page).toHaveURL(/\/stats\?handbook=2026-27$/);
  await expect(page.getByTestId("stats-scope")).toContainText("Based on 3 games");
  await expect(page.getByTestId("stats-scope").locator("[data-low-sample]")).toContainText("Low sample");

  await page.getByTestId("game-switch").getByRole("link", { name: "Spearhead" }).click();
  await expect(page).toHaveURL(/\/spearhead\/stats$/);
  await expect(page.getByTestId("stats-scope")).toContainText("Based on 79 games");
  const table = page.getByTestId("league-table");
  await expect(table.getByRole("link", { name: "Ben", exact: true })).toBeVisible();
  await expect(table.getByRole("link", { name: "Matt (Thom)", exact: true })).toBeVisible();
  await expect(page.getByTestId("elo-Ben")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Handbook year" })).toHaveCount(0);
});

test("a player profile states how much round data it uses", async ({ page }) => {
  await page.goto("/aos/players/Jonty");
  await expect(page.getByRole("heading", { level: 1, name: "Jonty" })).toBeVisible();
  await expect(page.getByTestId("player-overall")).toContainText("4-6-0");
  await expect(page.getByTestId("by-faction")).toContainText("Helsmiths of Hashut");
  await expect(page.getByTestId("by-opponent")).toContainText("Kurt");
  await expect(page.getByTestId("first-turn-note")).toContainText(
    "From 10 games with a known first player, including 1 where it was inferred",
  );
  await expect(page.getByTestId("plan-note")).toContainText("not counted");
  await expect(page.getByTestId("round-note")).toContainText("of 10 games with round data");
  await expect(page.getByTestId("split-note")).toContainText("objective and tactic split");
  await expect(page.getByTestId("round-average-chart")).toBeVisible();
});

test("the player matrix drills down to the games", async ({ page }) => {
  await page.goto("/aos/head-to-head");
  const cell = page.getByTestId("cell-Matt-Kurt");
  await expect(cell).toContainText("n=");
  await cell.getByRole("link").click();
  await expect(page).toHaveURL(/\/aos\/games\?player=Matt&opponent=Kurt$/);
  await expect(page.getByTestId("game-count")).toContainText("Showing 3 of 20 games");
});

test("the faction matrix uses canonical names", async ({ page }) => {
  await page.goto("/aos/head-to-head");
  const matrix = page.getByTestId("faction-matrix");
  await expect(matrix).toContainText("Hedonites of Slaanesh");
  await expect(matrix).not.toContainText("Slannesh");
  await expect(matrix).not.toContainText("Helmsmiths");
});

test("a faction page shows record, players and opponents", async ({ page }) => {
  await page.goto("/aos/factions/Sons%20of%20Behemat");
  await expect(page.getByRole("heading", { level: 1, name: "Sons of Behemat" })).toBeVisible();
  await expect(page.getByTestId("faction-overall")).toContainText("n=9");
  await expect(page.getByTestId("faction-players")).toContainText("Kurt");
  await expect(page.getByTestId("faction-opponents")).toContainText("Helsmiths of Hashut");
});

test("Ben and Matt (Thom) have profiles and appear head to head", async ({
  page,
}) => {
  await page.goto("/spearhead/players/Ben");
  await expect(page.getByTestId("player-overall")).toContainText("0-1-0");
  await expect(page.getByTestId("by-opponent")).toContainText("Matt");

  await page.goto("/aos/players/Ben");
  await expect(page).toHaveURL(/\/spearhead\/players\/Ben$/);

  await page.goto("/spearhead/players/Matt%20(Thom)");
  await expect(page.getByRole("heading", { level: 1, name: "Matt (Thom)" })).toBeVisible();
  await expect(page.getByTestId("player-overall")).toContainText("n=3");

  await page.goto("/spearhead/head-to-head");
  const cell = page.getByTestId("cell-Matt-Ben");
  await expect(cell).toContainText("1-0-0");
  await cell.getByRole("link").click();
  await expect(page.getByTestId("game-count")).toContainText("Showing 1 of 79 games");
});

test("unknown players and factions are not found", async ({ page }) => {
  expect((await page.goto("/aos/players/Nobody"))?.status()).toBe(404);
  expect((await page.goto("/aos/factions/Not%20A%20Faction"))?.status()).toBe(404);
});

test("stats pages fit a 380px screen", async ({ page }) => {
  await page.setViewportSize({ width: 380, height: 800 });
  for (const path of [
    "/aos/stats",
    "/spearhead/stats",
    "/aos/players/Matt",
    "/aos/head-to-head",
    "/spearhead/head-to-head",
    "/aos/factions/Sons%20of%20Behemat",
  ]) {
    await page.goto(path);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
});

test("filter links change the page in a production build", async ({ page }) => {
  await page.goto("/aos/season");
  await expect(page.getByTestId("season-scope")).toContainText("3 standard games");
  await page.waitForLoadState("networkidle");
  await page.getByRole("link", { name: "2025-26" }).click();
  await expect(page).toHaveURL(/year=2025-26/);
  await expect(page.getByTestId("season-scope")).toContainText("17 standard games");
  await page.goBack();
  await expect(page.getByTestId("season-scope")).toContainText("3 standard games");
});
