import { expect, test } from "@playwright/test";

test("the home hero shows the league, standings and latest result", async ({ page }) => {
  await page.goto("/aos");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("South Gloucestershire");
  await expect(page.getByTestId("hero-leader")).toContainText("Matt");
  await expect(page.getByTestId("hero-games")).toContainText("20");
  await expect(page.getByTestId("home-latest")).toContainText("Game 20");
  await expect(page.getByTestId("home-table")).toContainText("8-2-0");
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

test("the Elo chart has tooltips, zoom, keyboard control and click-through", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/aos/stats");
  await page.waitForLoadState("networkidle");
  const chart = page.getByTestId("elo-explorer");
  const slider = chart.getByRole("slider");
  await slider.scrollIntoViewIfNeeded();

  const box = (await slider.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.getByTestId("elo-tooltip")).toContainText(/Game \d+/);
  await page.mouse.move(0, 0);

  await chart.getByRole("button", { name: "Last 5" }).click();
  await expect(chart.getByText("Showing 5 of 20 games")).toBeVisible();
  await chart.getByRole("button", { name: "All", exact: true }).click();
  await expect(chart.getByText("Showing 20 of 20 games")).toBeVisible();

  await slider.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(slider).toHaveAttribute("aria-valuetext", /^Game 19:/);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/aos\/games\/\d+$/);
  await expect(page.getByRole("heading", { level: 1, name: "Game 19" })).toBeVisible();
});

test("a tap on the Elo chart shows a link to the game on a phone", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const page = await context.newPage();
  await page.goto("/aos/stats");
  await page.waitForLoadState("networkidle");
  const slider = page.getByTestId("elo-explorer").getByRole("slider");
  await slider.scrollIntoViewIfNeeded();
  const box = (await slider.boundingBox())!;
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height - 20);
  await expect(page.getByTestId("elo-tooltip").getByRole("link", { name: "Open game" })).toBeVisible();
  await context.close();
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
