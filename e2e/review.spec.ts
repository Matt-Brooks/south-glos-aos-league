import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./helpers";

const count = (page: Page) => page.getByTestId("game-count");

async function openGame(page: Page, number: number) {
  await page.goto("/aos/games");
  await page
    .getByTestId(`game-${number}`)
    .getByRole("link", { name: `View Game ${number}`, exact: true })
    .click();
  await expect(
    page.getByRole("heading", { level: 1, name: `Game ${number}` }),
  ).toBeVisible();
}

test.describe("games filters", () => {
  test("combines filters and keeps them in a clean URL", async ({ page }) => {
    await page.goto("/aos/games");
    await page.getByText("Filters and sorting").click();
    await page
      .getByRole("combobox", { name: "Player", exact: true })
      .selectOption("Kurt");
    await page.getByLabel("Faction").selectOption("Sons of Behemat");
    await page.getByRole("button", { name: "Apply filters" }).click();

    await expect(page).toHaveURL(
      /\/aos\/games\?player=Kurt&faction=Sons\+of\+Behemat$/,
    );
    await expect(count(page)).toHaveText("Showing 9 of 20 games");
    await expect(page.getByTestId("game-2")).toHaveCount(0);
  });

  test("a shared URL restores the filters", async ({ page }) => {
    await page.goto("/aos/games?points=1500");
    await expect(count(page)).toHaveText("Showing 1 of 20 games");
    await expect(page.getByTestId("game-7")).toBeVisible();
    await expect(page.getByLabel("Points level")).toHaveValue("1500");
  });

  test("searches inside list units", async ({ page }) => {
    await page.goto("/aos/games");
    await page.getByRole("searchbox").fill("one-eyed grunnock");
    await page.getByRole("button", { name: "Search" }).click();
    await expect(page).toHaveURL(/q=one-eyed\+grunnock/);
    await expect(count(page)).toHaveText("Showing 1 of 20 games");
    await expect(page.getByTestId("game-18")).toBeVisible();
  });

  test("filters by has round scores and date range", async ({ page }) => {
    await page.goto("/aos/games?rounds=no");
    await expect(count(page)).toHaveText("Showing 5 of 20 games");
    await page.goto("/aos/games?from=2026-03-20&to=2026-03-23");
    await expect(count(page)).toHaveText("Showing 2 of 20 games");
    await expect(page.getByTestId("game-13")).toBeVisible();
  });

  test("column headings sort and show the direction", async ({ page }) => {
    await page.goto("/aos/games");
    await page.getByRole("link", { name: "Result" }).click();
    await expect(page).toHaveURL(/sort=margin/);
    await expect(page.locator("tbody tr").first()).toHaveAttribute(
      "data-testid",
      "game-6",
    );
    await expect(
      page.getByRole("columnheader", { name: "Result" }),
    ).toHaveAttribute("aria-sort", "descending");
  });
});

test.describe("game page", () => {
  test("shows the header, both armies and marks the general", async ({
    page,
  }) => {
    await openGame(page, 20);
    await expect(page.getByTestId("seat-Matt")).toContainText("Q4 Bones");
    await expect(page.getByTestId("seat-Thom")).toContainText("Shalaxi");
    await expect(page.getByTestId("seat-Thom")).toContainText("Hedonites of Slaanesh");
    await expect(page.getByTestId("seat-Matt").getByText("General", { exact: true })).toHaveCount(1);
    await expect(page.getByText("Source: BG Stats")).toHaveCount(0);
  });

  test("shows the round charts and tactics scored", async ({ page }) => {
    await openGame(page, 20);
    const charts = page.getByTestId("round-charts");
    await expect(charts.getByRole("group", { name: "Running score after each round" })).toBeVisible();
    await expect(page.getByTestId("round-legend")).toContainText("Objectives");
    await expect(page.getByTestId("tactics-scored")).toContainText("Round 1: Siege of Ashes");
    await charts.getByText("Show as a table").click();
    await expect(charts.getByRole("row", { name: "Matt 5 10 0 10 59" })).toBeVisible();
  });

  test("game 16 shows round totals with no invented split", async ({ page }) => {
    await openGame(page, 16);
    const charts = page.getByTestId("round-charts");
    await expect(charts.getByText("Round total (no split recorded)")).toBeVisible();
    await expect(page.getByTestId("round-legend")).not.toContainText("Objectives");
  });

  test("admins see uncertain matches hedged, with their note on tap", async ({
    page,
  }) => {
    await signIn(page);
    await openGame(page, 2);
    await expect(page.getByText("Possibly:").first()).toBeVisible();
    await page.getByLabel("Battleplan confidence: Medium. Show note").click();
    await expect(page.getByText("Text only: Jonty on 29 Nov")).toBeVisible();
  });

  test("admins see an inferred first player hedged", async ({ page }) => {
    await signIn(page);
    await openGame(page, 5);
    await page.getByLabel("First player confidence: Medium. Show note").click();
    await expect(page.locator("main header")).toContainText("Possibly: Jonty");
  });

  test("the game page and chart fit a 380px screen", async ({ page }) => {
    await page.setViewportSize({ width: 380, height: 800 });
    await openGame(page, 20);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

test("needs attention lists every kind of gap", async ({ page }) => {
  await signIn(page);
  await page.goto("/aos/needs-attention");
  const expected = {
    missing_list: 1,
    missing_plan: 5,
    missing_rounds: 5,
    partial_rounds: 1,
    uncertain_list: 6,
    uncertain_plan: 3,
    uncertain_first_player: 1,
  };
  for (const [kind, n] of Object.entries(expected)) {
    await expect(page.getByTestId(`gaps-${kind}`)).toContainText(`(n=${n})`);
  }
  await expect(page.getByTestId("gaps-to-review")).toContainText("Nothing needs attention.");
  await expect(page.getByTestId("gaps-accepted")).toContainText("can't be recovered");
  await expect(page.locator("main")).toHaveCount(1);
  await expect(page.locator("main")).not.toContainText(/check this/i);
  await expect(page.getByTestId("gaps-spearhead_no_scores")).toHaveCount(0);

  await page.goto("/spearhead/needs-attention");
  const spearhead = { spearhead_no_scores: 13, spearhead_no_faction: 2, spearhead_no_first_player: 53 };
  for (const [kind, n] of Object.entries(spearhead)) {
    await expect(page.getByTestId(`gaps-${kind}`)).toContainText(`(n=${n})`);
  }
  await expect(page.getByTestId("gaps-missing_list")).toHaveCount(0);
});
