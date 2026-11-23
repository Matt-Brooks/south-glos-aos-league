import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./helpers";

const PUBLIC_PAGES = [
  "/aos",
  "/aos/games",
  "/aos/players",
  "/aos/factions",
  "/aos/lists",
  "/aos/units",
  "/aos/head-to-head",
  "/aos/armies",
  "/aos/armies?faction=Stormcast%20Eternals",
  "/aos/insights",
  "/aos/season",
  "/aos/season?year=2025-26",
  "/aos/plan-roller",
  "/aos/next-matchup",
  "/aos/players/Jonty",
  "/aos/factions/Skaven",
  "/aos/lists/1",
  "/spearhead",
  "/spearhead/games",
  "/spearhead/players",
  "/spearhead/insights",
  "/spearhead/head-to-head",
  "/spearhead/players/Matt",
];

const LABELS = /confidence|low sample|possibly:|inferred|how much to trust|anecdote|\bcaveat\b/i;

async function gameHref(page: Page, number: number): Promise<string> {
  await page.goto("/aos/games");
  const link = page.getByRole("link", { name: `View Game ${number}`, exact: true });
  return (await link.getAttribute("href"))!;
}

test.describe("logged out", () => {
  test("needs attention returns 404 and shows none of its data", async ({ page }) => {
    for (const path of ["/aos/needs-attention", "/spearhead/needs-attention", "/needs-attention"]) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(404);
      await expect(page.getByRole("heading", { name: "Lost in the Mortal Realms" })).toBeVisible();
      await expect(page.getByTestId("gap-count")).toHaveCount(0);
      await expect(page.locator("main")).not.toContainText("Accepted as unknown");
    }
  });

  test("the navigation has no needs attention link", async ({ page }) => {
    for (const path of ["/aos", "/spearhead", "/admin"]) {
      await page.goto(path);
      await expect(
        page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Needs attention" }),
        path,
      ).toHaveCount(0);
    }
  });

  test("no page shows confidence labels or low-sample warnings", async ({ page }) => {
    test.setTimeout(90_000);
    for (const path of PUBLIC_PAGES) {
      expect((await page.goto(path))?.status(), path).toBe(200);
      await expect(page.locator("main"), path).not.toContainText(LABELS);
      await expect(page.locator("[data-low-sample]"), path).toHaveCount(0);
      await expect(page.getByTestId("low-sample-banner"), path).toHaveCount(0);
      await expect(page.getByTestId("trust-banner"), path).toHaveCount(0);
      await expect(page.getByTestId("admin-view"), path).toHaveCount(0);
      await expect(page.getByTestId("unconfirmed-flag"), path).toHaveCount(0);
    }
  });

  test("hidden details aren't in the page source either", async ({ page, request }) => {
    const id = await gameHref(page, 4);
    for (const path of [...PUBLIC_PAGES, id]) {
      const source = await (await request.get(path)).text();
      for (const hidden of ['possibleConfidence\\":\\"', "listMatchNotes", "battleplanMatchNotes", "Text only:", "msg 200"]) {
        expect(source.includes(hidden), `${path} contains ${hidden}`).toBe(false);
      }
    }
  });

  test("a High or Medium game page shows no flag or notes", async ({ page }) => {
    for (const number of [2, 5, 12]) {
      await page.goto(await gameHref(page, number));
      const main = page.locator("main");
      await expect(main).not.toContainText(LABELS);
      await expect(page.getByTestId("unconfirmed-flag")).toHaveCount(0);
      await expect(page.getByTestId("data-notes")).toHaveCount(0);
      await expect(page.getByTestId("game-notes")).toHaveCount(0);
      await expect(main).not.toContainText("Source:");
    }
  });

  test("a Low game page shows its flag and data notes", async ({ page }) => {
    await page.goto(await gameHref(page, 4));
    await expect(page.getByTestId("unconfirmed-flag")).toHaveCount(1);
    await expect(page.locator("main header")).toContainText("Passing Seasons");
    const notes = page.getByTestId("data-notes");
    await notes.getByText("Data notes").click();
    await expect(notes).toContainText("Passing Seasons may not be the plan used in this game.");
    await expect(page.getByTestId("seat-Jonty")).toContainText("No list recorded");
    await expect(page.locator("main")).not.toContainText(/confidence|inferred/i);
  });

  test("search doesn't reveal hidden notes", async ({ page }) => {
    await page.goto("/aos/games?q=msg");
    await expect(page.getByTestId("game-count")).toHaveText("Showing 0 of 20 games");
  });
});

test.describe("signed in as admin", () => {
  test("needs attention is available and linked", async ({ page }) => {
    await signIn(page);
    expect((await page.goto("/aos/needs-attention"))?.status()).toBe(200);
    await expect(page.getByTestId("gap-count")).toBeVisible();
    await expect(page.getByTestId("admin-view")).toBeVisible();
    // It lives in the admin bar, and Admin joins the main navigation once signed in.
    await page.goto("/admin");
    await expect(
      page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Needs attention" }),
    ).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Admin" })).toBeVisible();
    expect((await page.goto("/spearhead/needs-attention"))?.status()).toBe(200);
  });

  test("game pages show labels, notes and the admin indicator", async ({ page }) => {
    await signIn(page);
    await page.goto(await gameHref(page, 4));
    await expect(page.getByTestId("admin-view")).toBeVisible();
    await expect(page.getByLabel(/Battleplan confidence: Low/)).toBeVisible();
    await expect(page.getByTestId("game-notes")).toBeVisible();
    await expect(page.getByText("Source: BG Stats")).toBeVisible();
  });

  test("the games browser shows confidence labels", async ({ page }) => {
    await signIn(page);
    await page.goto("/aos/games");
    await expect(page.getByTestId("admin-view")).toBeVisible();
    await expect(page.getByLabel(/Battleplan confidence: Medium/).first()).toBeVisible();
  });
});
