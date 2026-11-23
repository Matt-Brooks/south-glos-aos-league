import { expect, test } from "@playwright/test";

test("the home page leads with tracking, then insights, then a small standings strip", async ({ page }) => {
  await page.goto("/aos");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("South Gloucestershire");
  await expect(page.getByTestId("hero-games")).toContainText("20");
  await expect(page.getByTestId("hero-lists")).toContainText("37");
  await expect(page.getByTestId("hero-latest")).toContainText("Game 20");
  await expect(page.getByRole("checkbox", { name: "Include all points levels" })).toBeVisible();

  const latest = page.getByTestId("home-latest");
  await expect(latest.locator("article")).toHaveCount(4);
  await expect(latest.locator("article").first()).toContainText("Game 20");
  await expect(latest.getByText(/pts$/).first()).toBeVisible();
  await expect(latest.getByTestId("first-appearance").first()).toBeVisible();

  const insights = page.getByTestId("home-insights").locator("a[data-testid^='summary-']");
  const ids = await insights.evaluateAll((cards) => cards.slice(0, 5).map((card) => card.getAttribute("data-testid")));
  expect(ids).toEqual([
    "summary-most-taken-unit",
    "summary-newest-unit",
    "summary-leanest-winning-list",
    "summary-hero-share",
    "summary-reinforced-share",
  ]);
  await expect(page.getByTestId("home-standings")).toContainText("8-2-0");

  // Sections come in this order.
  const order = await page.locator("[data-testid^='home-']").evaluateAll((sections) =>
    sections.map((section) => section.getAttribute("data-testid")).filter((id) => id !== "home-browse"),
  );
  expect(order).toEqual(["home-hero", "home-latest", "home-insights", "home-standings"]);
});

test("games and lists are one click from the home page", async ({ page }) => {
  await page.goto("/aos");
  await page.getByTestId("home-browse").getByRole("link", { name: "Browse lists" }).click();
  await expect(page).toHaveURL(/\/aos\/lists$/);
  await page.goto("/aos");
  await page.getByTestId("home-browse").getByRole("link", { name: "Browse games" }).click();
  await expect(page).toHaveURL(/\/aos\/games$/);
});

test.describe("with reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("numbers show their final value and nothing animates", async ({ page }) => {
    await page.goto("/aos");
    await expect(page.getByTestId("hero-games")).toContainText("20");
    const animated = await page.evaluate(() =>
      [...document.querySelectorAll("*")].filter((element) => getComputedStyle(element).animationName !== "none").length,
    );
    expect(animated).toBe(0);
  });
});

test("the running score chart highlights its table", async ({ page }) => {
  await page.goto("/aos/games");
  const href = await page.getByRole("link", { name: "View Game 12", exact: true }).getAttribute("href");
  await page.goto(href!);
  await page.waitForLoadState("networkidle");
  const chart = page.getByTestId("running-score");
  await chart.getByText("Show as a table").click();
  await chart.getByRole("img", { name: /After round 3/ }).focus();
  await expect(chart.locator('tr[data-active="true"]')).toHaveCount(2);
});
