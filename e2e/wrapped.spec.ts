import { expect, test } from "@playwright/test";

test("the season page leads to each player's Wrapped", async ({ page }) => {
  await page.goto("/aos/season?year=2025-26");
  await page.getByTestId("season-wrapped").getByRole("link", { name: "Matt", exact: true }).click();
  await expect(page).toHaveURL(/\/aos\/wrapped\/Matt\?year=2025-26$/);
  await expect(page.getByRole("heading", { level: 2, name: "Matt's 2025-26" })).toBeVisible();
});

test("the Wrapped index lists the season's players in name order", async ({ page }) => {
  await page.goto("/aos/wrapped?year=2025-26");
  const names = await page.getByTestId("wrapped-players").getByRole("link").allInnerTexts();
  expect(names.map((name) => name.replace("→", "").trim())).toEqual([...names.map((n) => n.replace("→", "").trim())].sort());
  expect(names.length).toBeGreaterThan(1);
  await page.goto("/aos/insights");
  await expect(page.getByTestId("more-links").getByRole("link", { name: "Season Wrapped" })).toBeVisible();
  await page.goto("/aos/players/Matt");
  await expect(page.getByTestId("wrapped-links").getByRole("link", { name: "Wrapped 2025-26" })).toBeVisible();
});

test("slides move with the keyboard, taps and buttons, and end on the share card", async ({ page }) => {
  await page.goto("/aos/wrapped/Matt?year=2025-26");
  const story = page.getByTestId("wrapped-story");
  await expect(story).toHaveAttribute("data-mode", "story");
  const position = page.getByTestId("wrapped-position");
  await expect(position).toContainText(/^Slide 1 of \d+: Intro$/);
  await expect(page.getByTestId("wrapped-slide-intro")).toBeVisible();
  await expect(page.getByTestId("wrapped-slide-record")).toBeHidden();

  await page.keyboard.press("ArrowRight");
  await expect(position).toContainText("Slide 2 of");
  await expect(page.getByTestId("wrapped-slide-record")).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await expect(position).toContainText("Slide 1 of");
  await page.getByRole("button", { name: "Next" }).click();
  await expect(position).toContainText("Slide 2 of");

  await page.getByRole("button", { name: "Skip to summary" }).click();
  await expect(position).toContainText("Summary");
  const summary = page.getByTestId("wrapped-slide-summary");
  await expect(summary.getByTestId("share-page-link")).toHaveValue(/\/aos\/wrapped\/Matt\?year=2025-26$/);
  await expect(summary.getByTestId("share-image-link")).toHaveValue(/\/aos\/wrapped\/Matt\/image\.png\?year=2025-26$/);

  await page.getByRole("button", { name: "Show as a page" }).click();
  await expect(story).toHaveAttribute("data-mode", "page");
  await expect(page.getByTestId("wrapped-slide-intro")).toBeVisible();
  await expect(page.getByTestId("wrapped-slide-summary")).toBeVisible();
});

test("the share image is a PNG and links preview it", async ({ page, request }) => {
  const image = await request.get("/aos/wrapped/Matt/image.png?year=2025-26");
  expect(image.status()).toBe(200);
  expect(image.headers()["content-type"]).toBe("image/png");
  await page.goto("/aos/wrapped/Matt?year=2025-26");
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", /\/aos\/wrapped\/Matt\/image\.png\?year=2025-26$/);
});

test("Wrapped is for Age of Sigmar players with games that season", async ({ request }) => {
  expect((await request.get("/spearhead/wrapped")).status()).toBe(404);
  expect((await request.get("/aos/wrapped/Nobody?year=2025-26")).status()).toBe(404);
  expect((await request.get("/aos/wrapped/Nobody/image.png?year=2025-26")).status()).toBe(404);
  expect((await request.get("/aos/wrapped/Ben?year=2025-26")).status()).toBe(404);
});

test("a phone shows one slide at a time without sideways scrolling", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await page.goto("/aos/wrapped/Kurt?year=2025-26");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  const position = page.getByTestId("wrapped-position");
  await expect(position).toContainText("Slide 1 of");
  const slide = page.getByTestId("wrapped-slide-intro");
  const box = (await slide.boundingBox())!;
  // A tap on the right of the slide goes forward, away from the points checkbox.
  await page.touchscreen.tap(box.x + box.width - 20, box.y + 30);
  await expect(position).toContainText("Slide 2 of");
  await context.close();
});
