import { expect, test } from "@playwright/test";

const sons = "/aos/armies?faction=Sons%20of%20Behemat";
const FOOTER = /Unit stats as of 1 Nov 2026 \(current data, which may differ from the rules when this game was played\)/;

test("hovering a unit shows its card, footer and points note", async ({ page }) => {
  await page.goto("/aos/games?player=Kurt&from=2026-11-05&to=2026-11-05");
  await page.getByRole("link", { name: "View Game 19", exact: true }).click();
  await page
    .getByTestId("seat-Kurt")
    .getByRole("button", { name: "Mancrusher Gargant" })
    .first()
    .hover();
  const card = page.getByTestId("unit-card");
  await expect(card).toContainText("Test Blade");
  await expect(card).toContainText("Test Ability");
  await expect(card).toContainText("TEST");
  await expect(card).toContainText(FOOTER);
  await expect(card).toContainText(/Points in this list: \d+\. Current data: 999\./);
  await expect(page.getByTestId("unit-data-attribution")).toContainText("The source states no licence.");
});

test("list points stay as written when current data differs", async ({ page }) => {
  await page.goto(sons);
  const href = await page.getByTestId("points-breakdown").getByRole("link", { name: "New Book Who Dis" }).getAttribute("href");
  await page.goto(href!);
  const row = page.getByTestId("full-list").locator("li", { hasText: "Mancrusher Gargant" }).first();
  await expect(row).toContainText("140");
  await expect(row).not.toContainText("999");
});

test("units with no match are plain text", async ({ page }) => {
  await page.goto("/aos/armies?faction=Lumineth%20Realm-lords");
  const map = page.getByTestId("unit-heat-map");
  await expect(map).toContainText("Vanari Bladelords");
  await expect(map.getByRole("button", { name: "Vanari Bladelords" })).toHaveCount(0);
});

test("heat maps have unit cards and an attribution footer", async ({ page }) => {
  await page.goto(sons);
  // A click before the page hydrates does nothing, so retry until the card opens.
  await expect(async () => {
    await page.getByTestId("unit-heat-map").getByRole("button", { name: "King Brodd" }).click();
    await expect(page.getByTestId("unit-card")).toContainText(FOOTER, { timeout: 1000 });
  }).toPass();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("unit-data-attribution")).toContainText("not affiliated");
});

test("a phone tap opens a bottom sheet that fits the screen", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 380, height: 800 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await page.goto(sons);
  await page.getByTestId("unit-heat-map").getByRole("button", { name: "King Brodd" }).tap();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toHaveAttribute("aria-modal", "true");
  await expect(sheet).toContainText("Test Blade");
  const box = await sheet.boundingBox();
  expect(box!.x).toBe(0);
  expect(box!.width).toBeLessThanOrEqual(380);
  expect(Math.round(box!.y + box!.height)).toBe(800);
  await page.getByRole("button", { name: "Close", exact: true }).tap();
  await expect(sheet).toHaveCount(0);
  await context.close();
});

test("an admin can refresh unit data and see the change log", { tag: "@mutates" }, async ({ page }) => {
  await page.goto("/admin");
  await expect(page.getByRole("button", { name: "Refresh unit data" })).toHaveCount(0);
  await page.getByLabel("Password").fill("e2e-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  const panel = page.getByTestId("unit-data-admin");
  await expect(panel).toContainText("first load");
  await page.getByRole("button", { name: "Refresh unit data" }).click();
  await expect(panel.getByRole("status")).toContainText("Unit data refreshed.");
  await expect(page.getByTestId("unit-change-log")).toContainText("King Brodd (Sons of Behemat): 430 to 440");
  await page.getByRole("button", { name: "Refresh unit data" }).click();
  await expect(panel.getByRole("status")).toContainText("already at the latest commit");
  await expect(panel).toContainText("Unit names to review");
});
