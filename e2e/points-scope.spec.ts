import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("the points checkbox scopes the stats and stays in the URL", async ({ page }) => {
  await page.goto("/aos/insights");
  const toggle = page.getByRole("checkbox", { name: "Include all points levels" });
  await expect(toggle).toBeChecked();
  await expect(page.getByTestId("stats-scope")).toContainText("Based on 20 games");
  await expect(page.getByTestId("points-scope-count")).toHaveCount(0);

  await toggle.uncheck();
  await expect(page).toHaveURL(/\/aos\/insights\?points=2000$/);
  await expect(page.getByTestId("stats-scope")).toContainText("Based on 12 games");
  await expect(page.getByTestId("points-scope-count")).toHaveText("Only 2000-point games count: 12 games.");
  await expect(toggle).not.toBeChecked();

  // Links to other stats pages keep the choice, so it can be shared.
  await page.goto("/aos/players?points=2000");
  await page.getByTestId("players-table").getByRole("link", { name: "Matt", exact: true }).click();
  await expect(page).toHaveURL(/\/aos\/players\/Matt\?points=2000$/);
  await expect(page.getByRole("checkbox", { name: "Include all points levels" })).not.toBeChecked();

  await page.goto("/aos/insights?points=2000");
  await page.getByRole("checkbox", { name: "Include all points levels" }).check();
  await expect(page).toHaveURL(/\/aos\/insights\?points=all$/);
  await expect(page.getByTestId("stats-scope")).toContainText("Based on 20 games");
});

test("every Age of Sigmar stats page has the checkbox, and Spearhead has none", async ({ page }) => {
  for (const path of ["/aos", "/aos/head-to-head", "/aos/insights", "/aos/armies", "/aos/season", "/aos/players", "/aos/factions", "/aos/units", "/aos/players/Kurt", "/aos/factions/Sons%20of%20Behemat"]) {
    await page.goto(path);
    await expect(page.getByRole("checkbox", { name: "Include all points levels" }), path).toBeVisible();
  }
  await page.goto("/spearhead/insights");
  await expect(page.getByTestId("points-scope")).toHaveCount(0);
});

test("the games browser always shows every game", async ({ page }) => {
  await page.goto("/aos/games");
  await expect(page.getByTestId("game-count")).toHaveText("Showing 20 of 20 games");
  await expect(page.getByTestId("points-scope")).toHaveCount(0);
});

test("an admin changes the stats default without hiding any game", { tag: "@mutates" }, async ({ page }) => {
  await signIn(page);
  await page.goto("/admin");
  const settings = page.getByTestId("stats-settings");
  await expect(settings.getByRole("radio", { name: "All points levels" })).toBeChecked();
  // 12 of 20 games are at 2000 points, below the threshold, so no banner yet.
  await expect(page.getByTestId("points-switch-banner")).toHaveCount(0);

  await settings.getByRole("radio", { name: "2000 points only" }).check();
  await settings.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Stats default saved.")).toBeVisible();

  await page.goto("/aos/insights");
  await expect(page.getByRole("checkbox", { name: "Include all points levels" })).not.toBeChecked();
  await expect(page.getByTestId("points-scope-count")).toContainText("Only 2000-point games count");
  await page.goto("/aos/insights?points=all");
  await expect(page.getByRole("checkbox", { name: "Include all points levels" })).toBeChecked();
  await page.goto("/aos/games");
  await expect(page.getByTestId("game-count")).toHaveText(/^Showing (\d+) of \1 games$/);

  await page.goto("/admin");
  await settings.getByRole("radio", { name: "All points levels" }).check();
  await settings.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Stats default saved.")).toBeVisible();
  await page.goto("/aos/insights");
  await expect(page.getByRole("checkbox", { name: "Include all points levels" })).toBeChecked();
});
