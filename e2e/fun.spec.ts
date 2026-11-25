import { expect, test } from "@playwright/test";

const gameId = async (page: import("@playwright/test").Page, number: number) => {
  await page.goto("/aos/games");
  const href = await page
    .getByTestId(`game-${number}`)
    .getByRole("link", { name: `View Game ${number}` })
    .getAttribute("href");
  return href!.split("/").pop()!;
};

/** Retries until the page has hydrated and the roller has switched year. */
async function chooseYear(page: import("@playwright/test").Page, year: string) {
  const select = page.getByLabel("Handbook year");
  const other = year === "2025-26" ? "2026-27" : "2025-26";
  await expect(async () => {
    await select.selectOption(other);
    await select.selectOption(year);
    await expect(page.getByTestId("roll-pool")).toContainText(`for ${year}.`, { timeout: 500 });
  }).toPass();
}

test("plan roller rolls only unplayed plans and is honest about unknowns", async ({ page }) => {
  await page.goto("/aos/plan-roller");
  await chooseYear(page, "2025-26");
  await expect(page.getByTestId("plans-played")).toContainText("Roiling Roots");
  await expect(page.getByTestId("unknown-plan-note")).toContainText("4 of 17 games");
  // Other tests may add plans, so compare with what the tracker shows.
  const count = (id: string) => page.getByTestId(id).getByRole("listitem").count();
  const unplayed = await count("plans-unplayed");
  const total = unplayed + (await count("plans-possibly")) + (await count("plans-played"));
  expect(total).toBeGreaterThanOrEqual(8);
  await expect(page.getByTestId("roll-pool")).toContainText(`Rolling from ${unplayed} of ${total}`);

  await page.getByLabel("Skip plans already played").uncheck();
  await expect(page.getByTestId("roll-pool")).toContainText(`Rolling from ${total} of ${total}`);
  await page.getByRole("button", { name: "Roll a battleplan" }).click();
  await expect(page.getByTestId("rolled-plan")).toBeVisible();
});

test("next matchup suggests least-played pairs and optional factions", async ({ page }) => {
  await page.goto("/aos/next-matchup");
  const cards = page.getByTestId("pairings").getByRole("listitem");
  await expect(cards).toHaveCount(6);

  await expect(page.getByLabel("Matt", { exact: true })).toBeChecked();

  // Other players can be picked, but aren't assumed to be available.
  await page.goto("/spearhead/next-matchup");
  await expect(page.getByLabel("Ben")).not.toBeChecked();
  await page.goto("/aos/next-matchup");

  await page.getByLabel("Suggest faction pairings").check();
  await page.getByRole("button", { name: "Update suggestions" }).click();
  await expect(page).toHaveURL(/factions=1/);
  await expect(cards.first()).toContainText(/ v .*'s /);
});

test("a profile shows a player card and award rules on tap", async ({ page }) => {
  await page.goto("/aos/players/Matt");
  await expect(page.getByTestId("player-card")).toContainText("8-2-0");
  const award = page.getByTestId("award-tactic-master");
  const rule = award.getByText("Highest average battle tactic VP");
  await expect(rule).toBeHidden();
  await award.locator("summary").click();
  await expect(rule).toBeVisible();
});

test("the recap image is a 1200x630 PNG that follows edits", async ({ page }) => {
  const id = await gameId(page, 20);
  const response = await page.request.get(`/aos/games/${id}/recap.png`);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toBe("image/png");
  expect(response.headers()["cache-control"]).toContain("max-age=0");
  const body = await response.body();
  expect(body.readUInt32BE(16)).toBe(1200);
  expect(body.readUInt32BE(20)).toBe(630);
  expect((await page.request.get("/aos/games/999999/recap.png")).status()).toBe(404);
});

test("the share page gives both links", async ({ page }) => {
  const id = await gameId(page, 20);
  await page.goto(`/aos/games/${id}`);
  await page.getByRole("link", { name: "Share" }).click();
  await expect(page).toHaveURL(new RegExp(`/aos/share/${id}$`));
  await expect(page.getByTestId("share-page-link")).toHaveValue(new RegExp(`/aos/games/${id}$`));
  await expect(page.getByTestId("share-image-link")).toHaveValue(new RegExp(`/aos/games/${id}/recap\\.png$`));
  await expect(page.getByRole("img", { name: /Recap card/ })).toBeVisible();
});

test("season recap covers each handbook year", async ({ page }) => {
  await page.goto("/aos/season");
  await expect(page.getByRole("heading", { name: "Season 2026-27 so far" })).toBeVisible();
  await expect(page.getByTestId("season-scope")).toContainText("3 standard games");
  await page.getByRole("link", { name: "2025-26" }).click();
  await expect(page.getByTestId("season-scope")).toContainText("17 standard games");
  await expect(page.getByTestId("season-best-game")).toContainText("lead change");
  await expect(page.getByTestId("season-plans")).not.toContainText("not counted");
});

test("new pages fit a 380px screen", async ({ page }) => {
  await page.setViewportSize({ width: 380, height: 800 });
  const id = await gameId(page, 20);
  for (const path of ["/aos/plan-roller", "/aos/next-matchup?factions=1", "/aos/season", "/aos/players/Matt", `/aos/share/${id}`]) {
    await page.goto(path);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
});

test("a game shows its underdog rule and each card's tactics", async ({ page }) => {
  const id = await gameId(page, 12);
  await page.goto(`/aos/games/${id}`);
  await expect(page.getByTestId("underdog-rule")).toContainText("Must use Tangling Tendrils.");
  const cards = page.getByTestId("tactic-cards").first();
  await expect(cards).toContainText("Affray");
  await expect(cards).toContainText("Strike");
  await expect(cards).toContainText("Domination");
});

test("insights show battleplan and tactic card usage with sample sizes", async ({ page }) => {
  await page.goto("/aos/insights");
  await expect(page.getByTestId("plan-usage")).toContainText("Roiling Roots");
  await expect(page.getByTestId("plan-usage")).toContainText("n=");
  await expect(page.getByTestId("plan-usage-note")).not.toContainText("not counted");
  await expect(page.getByTestId("card-usage")).toContainText("Master the Paths");
  await expect(page.getByTestId("card-usage-note")).not.toContainText("not counted");
  await page.setViewportSize({ width: 380, height: 800 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
