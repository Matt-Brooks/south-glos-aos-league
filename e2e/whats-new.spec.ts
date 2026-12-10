import { expect, test } from "@playwright/test";
import { RELEASES } from "../src/lib/whats-new";

// A first-time visitor, with no record of seeing any release.
test.use({ storageState: { cookies: [], origins: [] } });

test("the What's new pop-up shows once and stays gone after it is dismissed", async ({ page, context }) => {
  await page.goto("/aos");
  const dialog = page.getByRole("dialog", { name: RELEASES[0].title });
  await expect(dialog).toBeVisible();
  await page.getByRole("button", { name: "Got it" }).click();
  await expect(dialog).toBeHidden();

  await page.reload();
  await page.goto("/aos/games");
  await expect(page.getByTestId("whats-new")).toHaveCount(0);
  const seen = (await context.cookies()).find((cookie) => cookie.name === "whats_new_seen");
  expect(seen?.value).toBeTruthy();
});

test("seeing the pop-up counts even without dismissing it", async ({ page }) => {
  await page.goto("/spearhead");
  await expect(page.getByTestId("whats-new")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("whats-new")).toHaveCount(0);
});

test("Escape closes it, and every update stays on the What's new page", async ({ page }) => {
  await page.setViewportSize({ width: 380, height: 740 });
  await page.goto("/aos");
  await expect(page.getByTestId("whats-new")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("whats-new")).toBeHidden();

  await page.getByRole("link", { name: "What's new" }).click();
  await expect(page.getByTestId("releases")).toContainText("Tactic levels");
  await expect(page.getByTestId("releases")).toContainText("In-game mode");
});
