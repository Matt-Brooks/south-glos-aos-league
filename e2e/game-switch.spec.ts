import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./helpers";

const gameSwitch = (page: Page) => page.getByTestId("game-switch");

async function firstSpearheadGameId(page: Page): Promise<string> {
  await page.goto("/spearhead/games");
  const href = await page.getByRole("link", { name: "View Spearhead" }).first().getAttribute("href");
  return href!.split("/").pop()!;
}

test("the switch is on every kind of page and marks the selected game", async ({ page }) => {
  for (const [path, selected] of [
    ["/aos", "Age of Sigmar"],
    ["/spearhead/insights", "Spearhead"],
    ["/aos/this-page-does-not-exist", "Age of Sigmar"],
    ["/admin", "Age of Sigmar"],
  ]) {
    await page.goto(path);
    await expect(gameSwitch(page), path).toBeVisible();
    await expect(gameSwitch(page).locator('[aria-current="true"]'), path).toHaveText(selected);
  }
});

test("switching keeps the section and the URL can be shared", async ({ page }) => {
  await page.goto("/aos/head-to-head");
  await page.waitForLoadState("networkidle");
  await gameSwitch(page).getByRole("link", { name: "Spearhead" }).click();
  await expect(page).toHaveURL(/\/spearhead\/head-to-head$/);
  await expect(page.getByTestId("cell-Matt-Ben")).toBeVisible();

  await page.goto("/spearhead/games");
  await expect(page.getByTestId("game-count")).toHaveText("Showing 79 of 79 games");
  await page.goto("/aos/games");
  await expect(page.getByTestId("game-count")).toHaveText("Showing 20 of 20 games");
});

test("the root goes to the last game chosen, which stays in the URL", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/aos$/);
  await page.waitForLoadState("networkidle");
  await gameSwitch(page).getByRole("link", { name: "Spearhead" }).click();
  await expect(page).toHaveURL(/\/spearhead$/);
  await expect
    .poll(async () => (await page.context().cookies()).find((c) => c.name === "league_game")?.value)
    .toBe("spearhead");
  await page.goto("/");
  await expect(page).toHaveURL(/\/spearhead$/);
  // A shared link always wins over the cookie.
  await page.goto("/aos/insights");
  await expect(page.getByTestId("stats-scope")).toContainText("Based on 20 games");
});

test("old links reach the matching page", async ({ page }) => {
  for (const [from, to] of [
    // Stats became Insights, and old Stats links still arrive there with their filters.
    ["/stats", /\/aos\/insights$/],
    ["/aos/stats", /\/aos\/insights$/],
    ["/stats?handbook=2026-27", /\/aos\/insights\?handbook=2026-27$/],
    ["/stats?mode=spearhead", /\/spearhead\/insights/],
    ["/head-to-head?mode=spearhead", /\/spearhead\/head-to-head/],
    ["/games/12", /\/aos\/games\/12$/],
    ["/lists/1", /\/aos\/lists\/1$/],
    ["/season?year=2025-26", /\/aos\/season\?year=2025-26$/],
    ["/plan-roller", /\/aos\/plan-roller$/],
    ["/players/Matt", /\/aos\/players\/Matt$/],
    ["/players/Ben", /\/spearhead\/players\/Ben$/],
  ] as const) {
    const response = await page.goto(from);
    expect(response?.status(), from).toBe(200);
    await expect(page, from).toHaveURL(to);
  }
});

test("old links to a Spearhead game reach Spearhead", async ({ page }) => {
  const id = await firstSpearheadGameId(page);
  await page.goto(`/games/${id}`);
  await expect(page).toHaveURL(new RegExp(`/spearhead/games/${id}$`));
  await page.goto(`/share/${id}`);
  await expect(page).toHaveURL(new RegExp(`/spearhead/share/${id}$`));
  const image = await page.request.get(`/games/${id}/recap.png`);
  expect(image.status()).toBe(200);
  expect(image.url()).toContain(`/spearhead/games/${id}/recap.png`);
});

test("Spearhead hides what it doesn't have", async ({ page }) => {
  await page.setViewportSize({ width: 380, height: 800 });
  const nav = page.getByRole("navigation", { name: "Main" });
  await page.goto("/spearhead");
  for (const name of ["Armies", "Season", "Plan roller"]) {
    await expect(nav.getByRole("link", { name })).toHaveCount(0);
  }
  for (const path of ["armies", "season", "plan-roller", "lists", "lists/1", "units"]) {
    expect((await page.goto(`/spearhead/${path}`))?.status(), path).toBe(404);
  }

  await page.goto("/spearhead/insights");
  await expect(page.getByRole("heading", { name: "Battleplans" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Battle tactic cards" })).toHaveCount(0);

  await page.goto("/spearhead/games");
  await page.getByText("Filters and sorting").click();
  for (const label of ["Points level", "Handbook year", "Battleplan", "Rules source", "Has lists"]) {
    await expect(page.getByLabel(label)).toHaveCount(0);
  }

  const id = await firstSpearheadGameId(page);
  await page.goto(`/spearhead/games/${id}`);
  await expect(page.getByTestId("scoreboard")).toBeVisible();
  const main = page.locator("main");
  for (const text of ["Battleplan", "Round by round", "Battletome", "GH "]) {
    await expect(main).not.toContainText(text);
  }

  await page.goto("/spearhead/players/Matt");
  await expect(page.getByTestId("by-plan")).toHaveCount(0);
  await expect(page.getByTestId("award-tactic-master")).toHaveCount(0);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("a profile links to the same player in the other game only if they played it", async ({ page }) => {
  await page.goto("/aos/players/Matt");
  const link = page.getByTestId("other-game-link");
  await expect(link).toHaveAttribute("href", "/spearhead/players/Matt");
  await expect(page.getByTestId("player-overall")).toContainText("8-2-0");

  await page.goto("/spearhead/players/Ben");
  await expect(page.getByTestId("other-game-link")).toHaveCount(0);
  await page.goto("/aos/players");
  await expect(page.getByTestId("players-table").getByRole("link", { name: "Ben", exact: true })).toHaveCount(0);
});

test("an unknown game is not found", async ({ page }) => {
  expect((await page.goto("/chess/stats"))?.status()).toBe(404);
});

test("recording a game asks for the game first and shows only its fields", async ({ page }) => {
  await signIn(page);
  await page.goto("/admin/games/new");
  await page.locator('[data-ready="true"]').waitFor();
  const choice = page.getByTestId("game-choice");
  await expect(choice).toBeVisible();
  await expect(page.getByLabel("Date played")).toHaveCount(0);

  await choice.getByRole("button", { name: "Spearhead" }).click();
  await expect(page.getByTestId("wizard-game")).toContainText("Spearhead");
  await expect(page.getByLabel("Date played")).toBeVisible();
  for (const label of ["Points level", "Handbook year", "Battleplan"]) {
    await expect(page.getByLabel(label)).toHaveCount(0);
  }

  await page.getByRole("button", { name: "Change game" }).click();
  await page.getByTestId("game-choice").getByRole("button", { name: "Age of Sigmar" }).click();
  await expect(page.getByLabel("Points level")).toBeVisible();
  await expect(page.getByLabel("Battleplan")).toBeVisible();
});

test("the admin game list names the game", async ({ page }) => {
  await signIn(page);
  await page.goto("/admin/games");
  const labels = page.getByTestId("admin-game-label");
  await expect(labels.filter({ hasText: "Age of Sigmar" }).first()).toBeVisible();
  await expect(labels.filter({ hasText: "Spearhead" }).first()).toBeVisible();
});
