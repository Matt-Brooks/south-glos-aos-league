import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("the units page lists every unit with its first appearance and filters", async ({ page }) => {
  await page.goto("/aos/units");
  await expect(page.getByTestId("unit-count")).toHaveText(/^117 units/);
  const spears = page.getByTestId("unit-Infernal Cohort with Hashutite Spears");
  await expect(spears).toContainText("Variant of Infernal Cohort");
  await expect(spears).toContainText(/Game \d+/);
  await expect(page.getByTestId("unit-Infernal Cohort with Hashutite Blades")).toBeVisible();

  await page.getByLabel("Faction").selectOption("Helsmiths of Hashut");
  await page.getByLabel("Group variants").check();
  await page.getByRole("button", { name: "Show units" }).click();
  await expect(page).toHaveURL(/faction=Helsmiths\+of\+Hashut/);
  await expect(page.getByTestId("group-Infernal Cohort")).toContainText("2 variants");
  await expect(page.getByTestId("unit-Mancrusher Gargant")).toHaveCount(0);
});

test("a game page marks first appearances with the player and game", async ({ page }) => {
  await page.goto("/aos/games?sort=date&dir=asc");
  await page.getByRole("link", { name: "View Game 1", exact: true }).click();
  const badge = page.getByTestId("first-appearance").first();
  await expect(badge).toBeVisible();
  await badge.locator("[tabindex='0']").focus();
  await expect(badge.getByRole("tooltip")).toContainText(/First time on the table: \w+, Game 1\./);
});

test("the lists browser searches lists and shows first appearances", async ({ page }) => {
  await page.goto("/aos/lists");
  await expect(page.getByTestId("list-count")).toContainText("Showing");
  await expect(page.getByTestId("first-appearance").first()).toBeVisible();
  await page.getByLabel("Search").fill("Hashutite Spears");
  await page.getByRole("button", { name: "Show lists" }).click();
  await expect(page).toHaveURL(/q=Hashutite\+Spears/);
  await expect(page.getByTestId("lists").locator("li[data-testid^='list-']").first()).toBeVisible();
});

test("insight cards follow the points scope and flag missing hero data", async ({ page }) => {
  await page.goto("/aos/insights");
  await expect(page.getByTestId("summary-total-games")).toContainText("20");
  await expect(page.getByTestId("summary-most-taken-unit")).toContainText("Warstomper Mega-Gargant");
  await expect(page.getByTestId("summary-leanest-winning-list")).toContainText(/point game/);
  await expect(page.getByTestId("summary-hero-share").getByTestId("hero-data-incomplete")).toBeVisible();
  await page.getByRole("checkbox", { name: "Include all points levels" }).uncheck();
  await expect(page).toHaveURL(/points=2000/);
  await expect(page.getByTestId("summary-total-games")).toContainText("12");
  await expect(page.getByTestId("summary-total-games")).toHaveAttribute("href", "/aos/games?points=2000");
});

test("a player profile shows their signature unit", async ({ page }) => {
  await page.goto("/aos/players/Kurt");
  await expect(page.getByTestId("summary-signature-unit")).toContainText("Signature unit");
});

test("the admin units page needs a session", async ({ page }) => {
  await page.goto("/admin/units");
  await expect(page).toHaveURL(/\/admin$/);
});

test("an admin reviews names and sets hero flags", { tag: "@mutates" }, async ({ page }) => {
  await signIn(page);
  await page.goto("/admin/units");
  await expect(page.getByTestId("normalisation-report")).toContainText("Nothing to review.");
  await expect(page.getByTestId("normalisation-report")).toContainText("Close names kept separate (7)");
  const heroes = page.getByTestId("hero-flags");
  await heroes.getByLabel("Hero status of Vindictors").selectOption("unit");
  await heroes.getByRole("button", { name: "Save hero flags" }).click();
  await expect(page.getByRole("status")).toContainText(/hero flags? saved/);
  await expect(page.getByTestId("hero-flags").getByLabel("Hero status of Vindictors")).toHaveValue("unit");
});
