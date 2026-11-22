import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("games browser shows badges with a release date tooltip", async ({
  page,
}) => {
  await page.goto("/aos/games");
  const game2 = page.getByTestId("game-2");
  const badge = game2.getByText("Index", { exact: true });
  await expect(badge).toBeVisible();
  await badge.focus();
  await expect(game2.getByRole("tooltip").filter({ visible: true })).toContainText(
    "Cities of Sigmar battletome released 6 Jun 2026",
  );
});

test("the rules source filter narrows the games", async ({ page }) => {
  await page.goto("/aos/games");
  await expect(page.getByTestId("game-count")).toHaveText(
    "Showing 20 of 20 games",
  );
  await page.getByText("Filters and sorting").click();
  await page.getByLabel("Rules source").selectOption("index");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(page).toHaveURL(/\/games\?rules=index$/);
  await expect(page.getByTestId("game-count")).toHaveText(
    "Showing 9 of 20 games",
  );
  await expect(page.getByTestId("game-1")).toHaveCount(0);
  await expect(page.getByTestId("game-2")).toBeVisible();
});

test("game 18 shows both lists confirmed with no warning", async ({ page }) => {
  await page.goto("/aos/games");
  const game18 = page.getByTestId("game-18");
  await expect(game18.getByText("✓ confirmed")).toHaveCount(2);
  await expect(game18).not.toContainText(/check this/i);
  await expect(game18).toContainText("Hedonites of Slaanesh");
  await expect(page.locator("body")).not.toContainText("Slannesh");
});

test("insights states counts, with caveats for admins only", async ({
  page,
}) => {
  await page.goto("/aos/insights");
  await expect(page.getByTestId("rules-index")).toContainText("9 list uses");
  await expect(page.getByTestId("rules-index")).toContainText("33%");
  await expect(page.getByTestId("rules-battletome")).toContainText("30 list uses");
  await expect(page.getByTestId("rules-battletome")).toContainText("50%");
  await expect(page.getByTestId("head-to-head")).toContainText(
    "index lists won 3, tied 1 and lost 5",
  );
  await expect(page.getByTestId("caveats")).toHaveCount(0);
  await signIn(page);
  await page.goto("/aos/insights");
  const caveats = page.getByTestId("caveats");
  await expect(caveats).not.toContainText("Small sample");
  await expect(caveats).toContainText("7 of the 9 index lists were Kurt's Sons of Behemat");
});

test("key pages fit a 380px screen", async ({ page }) => {
  await page.setViewportSize({ width: 380, height: 800 });
  for (const path of ["/aos/games", "/aos/insights", "/admin"]) {
    await page.goto(path);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
});

test("only a signed-in admin can override a rules source", { tag: "@mutates" }, async ({ page }) => {
  await page.goto("/aos/games");
  await page
    .getByTestId("game-2")
    .getByRole("link", { name: "View Game 2" })
    .click();
  const kurt = page.getByTestId("seat-Kurt");
  await expect(kurt.getByText("Index", { exact: true })).toBeVisible();
  await expect(kurt.getByRole("button", { name: "Save and confirm" })).toHaveCount(0);
  const gameUrl = page.url();

  await page.goto("/admin");
  await page.getByLabel("Password").fill("wrong-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("That password didn't work.")).toBeVisible();

  await page.getByLabel("Password").fill("e2e-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();

  await page.goto(gameUrl);
  await kurt.getByLabel("Rules source").selectOption("battletome");
  await kurt.getByRole("button", { name: "Save and confirm" }).click();
  await expect(kurt.getByText("✓ confirmed")).toBeVisible();
  await expect(
    kurt.locator("span", { hasText: /^Battletome$/ }).first(),
  ).toBeVisible();
  await expect(kurt.getByLabel("Rules source")).toHaveValue("battletome");
});
