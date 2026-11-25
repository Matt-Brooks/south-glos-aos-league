import { expect, test } from "@playwright/test";

const PUBLIC_PAGES = [
  "/aos",
  "/aos/games",
  "/aos/lists",
  "/aos/units",
  "/aos/insights",
  "/aos/factions",
  "/aos/factions/Sons%20of%20Behemat",
  "/aos/players",
  "/aos/head-to-head",
  "/aos/season",
  "/aos/armies",
  "/aos/wrapped",
  "/aos/wrapped/Matt?year=2025-26",
  "/aos/wrapped/Kurt?year=2026-27",
  "/spearhead",
  "/spearhead/insights",
  "/spearhead/players",
];

test("the navigation puts tracking and insights first", async ({ page }) => {
  await page.goto("/aos");
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("link")).toHaveText(["Games", "Lists", "Units", "Insights", "Factions", "Players", "Head to head"]);
  await page.goto("/spearhead");
  await expect(nav.getByRole("link")).toHaveText(["Games", "Insights", "Factions", "Players", "Head to head"]);
  // Admin joins the bar only when signed in, so the footer offers sign in.
  await expect(page.getByRole("contentinfo").getByRole("link", { name: "Admin sign in" })).toBeVisible();
});

test("Elo appears only on a player's own page", async ({ page }) => {
  for (const path of PUBLIC_PAGES) {
    await page.goto(path);
    await expect(page.locator("main"), path).not.toContainText(/\belo\b|\bratings?\b/i);
  }
  await page.goto("/aos/players/Matt");
  await expect(page.getByTestId("player-rating")).toBeVisible();
});

test("public pages use no ranking language", async ({ page }) => {
  for (const path of PUBLIC_PAGES) {
    await page.goto(path);
    await expect(page.locator("main"), path).not.toContainText(/\b(best|top|worst|leader ?board|league leader)\b/i);
  }
});
