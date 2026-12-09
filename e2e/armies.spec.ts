import { expect, test, type Page } from "@playwright/test";

const sons = "/aos/armies?faction=Sons%20of%20Behemat";

async function firstListHref(page: Page, name: string) {
  await page.goto("/aos/armies?faction=Lumineth%20Realm-lords");
  return page.getByTestId("points-breakdown").getByRole("link", { name }).first().getAttribute("href");
}

test("shows the unit heat map with copies and frequency", async ({ page }) => {
  await page.goto(sons);
  await expect(page.getByTestId("army-scope")).toContainText("9 lists");
  const map = page.getByTestId("unit-heat-map");
  const row = map.getByRole("row", { name: /Mancrusher Gargant/ });
  await expect(row).toContainText(/\d of 9 \(\d+%\)/);
  await expect(row.locator('[aria-label*="Mancrusher Gargant: 3 in"], [aria-label*="Mancrusher Gargant: 4 in"], [aria-label*="Mancrusher Gargant: 2 in"]').first()).toBeVisible();
});

test("tapping a co-occurrence square shows count and percentage", async ({
  page,
}) => {
  await page.goto(sons);
  const readout = page.getByTestId("pair-readout");
  await expect(readout).toContainText("Tap a square");
  await page.getByTestId("cooccurrence-map").getByRole("button", { name: /\+ .*together in/ }).first().click();
  await expect(readout).toContainText(/together in \d of 9 lists \(\d+%\)/);
  await expect(page.getByTestId("top-pairs").locator("li")).toHaveCount(10);
});

test("shows choice charts, points and plain win rates", async ({
  page,
}) => {
  await page.goto("/aos/armies?faction=Stormcast%20Eternals");
  await expect(page.getByTestId("choice-enhancements")).toContainText("Grandhammer");
  await expect(page.getByTestId("choice-enhancements")).not.toContainText("2x");
  await expect(page.getByTestId("choice-tactics")).toContainText(" + ");
  await expect(page.getByTestId("wounds")).toContainText("Average");
  await expect(page.getByTestId("points-breakdown")).toContainText("Heroes");
  await expect(page.getByTestId("win-rate-note")).not.toContainText("High-confidence");
  await expect(page.getByTestId("low-sample-banner")).toHaveCount(0);
  await expect(page.getByTestId("unit-win-rates")).toContainText("n=");
  await expect(page.getByTestId("unit-win-rates")).not.toContainText("Low sample");
  await expect(page.getByTestId("drop-record")).toContainText("2 drops");
  await expect(page.getByTestId("drops-note")).not.toContainText("High-confidence");
});


test("a list page shows the list, its games and a diff", async ({ page }) => {
  const href = await firstListHref(page, "Enlightener");
  await page.goto(href!);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Enlightener");
  await expect(page.getByTestId("full-list")).toContainText("General's Regiment");
  await expect(page.getByTestId("list-uses").getByRole("link", { name: /Game 1[123]/ }).first()).toBeVisible();
  const history = page.getByTestId("version-history");
  await expect(history).toContainText("this list");
  await expect(history).toContainText("Changes from");
});

test("the game page links to its full list", async ({ page }) => {
  await page.goto("/aos/games");
  await page.getByTestId("game-20").getByRole("link", { name: "View Game 20", exact: true }).click();
  await page.getByTestId("seat-Matt").getByRole("link", { name: "View full list and versions" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Q4 Bones" })).toBeVisible();
});

test("unknown lists are not found", async ({ page }) => {
  expect((await page.goto("/aos/lists/999999"))?.status()).toBe(404);
});

test("heat maps scroll on a phone with sticky unit names", async ({ page }) => {
  await page.setViewportSize({ width: 380, height: 800 });
  await page.goto("/aos/armies?faction=Stormcast%20Eternals");
  const pageOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(pageOverflow).toBeLessThanOrEqual(0);

  for (const id of ["unit-heat-map", "cooccurrence-map"]) {
    const map = page.getByTestId(id);
    await expect(map).toBeVisible();
    const result = await map.evaluate((element) => {
      const label = element.querySelector("tbody th") as HTMLElement;
      const before = label.getBoundingClientRect().left;
      element.scrollLeft = 200;
      return {
        scrolled: element.scrollLeft > 0,
        position: getComputedStyle(label).position,
        moved: Math.abs(label.getBoundingClientRect().left - before),
      };
    });
    expect(result.scrolled, id).toBe(true);
    expect(result.position, id).toBe("sticky");
    expect(result.moved, id).toBeLessThan(1);
  }
});

test("a list page fits a 380px screen", async ({ page }) => {
  const href = await firstListHref(page, "Enlightener");
  await page.setViewportSize({ width: 380, height: 800 });
  await page.goto(href!);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
