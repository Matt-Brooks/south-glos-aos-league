import { expect, test, type Page } from "@playwright/test";
import { signIn, signInWithForm } from "./helpers";

const LIST = `1000 Infantry 960/1000 pts
Soulblight Gravelords
Bacchanal of Blood
General's Handbook 2025-26
Drops: 2
Wounds: 81
Spell Lore - Lore of Undeath
Manifestation Lore - Manifestations of the Grave
Battle Tactic Cards: Intercept and Recover, Master the Paths

General's Regiment
Radukar the Beast (250)
• General
Askurgan Trueblades (130)
Dire Wolves (150)
Vargheists (120)
Deathrattle Skeletons (90)

Regiment 1
Vengorian Lord (220)
• Terminus Clock
• Immortal Ego

Faction Terrain
Cursed Sepulchre`;

const next = (page: Page) => page.getByRole("button", { name: "Next", exact: true }).click();

test("admin pages and exports need a session", async ({ page, request }) => {
  for (const path of ["/admin/games", "/admin/games/new", "/admin/lists", "/admin/audit"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByLabel("Password")).toBeVisible();
  }
  expect((await request.get("/admin/export/all.json")).status()).toBe(404);
  expect((await request.get("/admin/export/games.csv")).status()).toBe(404);
});

test("the session cookie is httpOnly and sameSite strict", { tag: "@mutates" }, async ({ page, context }) => {
  await signInWithForm(page);
  const cookie = (await context.cookies()).find((c) => c.name === "admin_session");
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Strict" });
});

test("record a game on a phone, from draft to the public stats", { tag: "@mutates" }, async ({ page }) => {
  await page.setViewportSize({ width: 380, height: 800 });
  await signIn(page);
  await page.goto("/admin/games/new");
  await page.locator('[data-ready="true"]').waitFor();
  await page.getByTestId("game-choice").getByRole("button", { name: "Age of Sigmar" }).click();

  await page.getByLabel("Date played").fill("2026-11-20");
  await page.getByLabel("Points level").selectOption("1000");
  await page.getByLabel("Handbook year").selectOption("2025-26");
  await page.getByLabel("Battleplan").selectOption({ label: "Grasp of Thorns" });
  await page.getByLabel("First player").selectOption({ label: "Matt" });
  await next(page);

  await page.getByLabel("Player 1 name").selectOption({ label: "Matt" });
  await page.getByLabel("Player 1 faction").selectOption({ label: "Soulblight Gravelords" });
  await page.getByLabel("Player 2 name").selectOption({ label: "Kurt" });
  await page.getByLabel("Player 2 faction").selectOption({ label: "Skaven" });
  await next(page);

  // The draft survives a reload.
  await page.getByLabel("Paste Matt's army list").fill(LIST.replace("Vargheists (120)", "Vargheists (130)"));
  await expect(page.getByTestId("preview-points")).toContainText("adds up to 970");
  await next(page);
  await expect(page.getByText("Matt: the points don't add up")).toBeVisible();
  await page.getByLabel("Paste Matt's army list").fill(LIST);
  await expect(page.getByTestId("preview-points")).toContainText("960 points, adds up correctly");
  await expect(page.getByTestId("list-preview")).toContainText("Cursed Sepulchre");
  await expect
    .poll(() => page.evaluate(() => Object.values(localStorage).some((value) => value.includes("Vargheists (120)"))))
    .toBe(true);
  await page.reload();
  await page.locator('[data-ready="true"]').waitFor();
  await expect(page.getByText("Restored your unsaved draft.")).toBeVisible();
  await expect(page.getByLabel("Paste Matt's army list")).toHaveValue(LIST);
  await next(page);

  for (const round of [1, 2, 3, 4, 5]) {
    await page.getByLabel(`Matt round ${round} objectives`).fill("8");
    await page.getByLabel(`Matt round ${round} tactic VP`).fill("0");
    await page.getByLabel(`Kurt round ${round} objectives`).fill("6");
    await page.getByLabel(`Kurt round ${round} tactic VP`).fill("0");
  }
  await page.getByRole("group", { name: "Round 2" }).getByLabel("Master the Paths").check();
  await expect(page.getByLabel("Matt round 2 tactic VP")).toHaveValue("5");
  // A tactic's first scored round is its level 1, so round 3 would be level 2.
  await expect(page.getByRole("group", { name: "Round 2" }).getByLabel("Master the Paths")).toBeChecked();
  await expect(page.getByRole("group", { name: "Round 3" }).getByText("Level 2").first()).toBeVisible();
  // Rule breaks are warnings only.
  await expect(page.getByTestId("score-warnings")).toHaveCount(0);
  await page.getByLabel("Matt round 1 objectives").fill("20");
  await expect(page.getByTestId("score-warnings")).toContainText(
    "Matt: Objectives add up to 52 VP. The most a game can score is 50.",
  );
  await page.getByLabel("Matt round 1 objectives").fill("8");
  await expect(page.getByTestId("score-warnings")).toHaveCount(0);
  await expect(page.getByTestId("final-score")).toHaveText("Final: Matt 45 v Kurt 30");

  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await next(page);
  await next(page);

  await expect(page.getByTestId("review")).toContainText("1000 Infantry");
  await page.getByRole("button", { name: "Save as draft" }).click();
  await expect(page.getByText("Game saved.")).toBeVisible();

  // A draft is private.
  await page.goto("/aos/games");
  await expect(page.getByTestId("game-count")).toHaveText("Showing 20 of 20 games");
  await expect(page.getByText("Grasp of Thorns")).toHaveCount(0);

  await page.goto("/admin/games?status=draft");
  await expect(page.getByText("Kurt 30 (Skaven) v Matt 45 (Soulblight Gravelords)")).toBeVisible();
  await page.getByRole("link", { name: "Edit Unnumbered draft" }).click();
  await page.locator('[data-ready="true"]').waitFor();
  for (let i = 0; i < 5; i++) await next(page);
  await page.getByRole("button", { name: "Save as confirmed" }).click();
  await expect(page.getByText("Game saved.")).toBeVisible();

  // Confirmed games update the public pages immediately.
  await page.goto("/aos/games");
  await expect(page.getByTestId("game-count")).toHaveText("Showing 21 of 21 games");
  await page.goto("/aos/insights");
  await expect(page.getByTestId("stats-scope")).toContainText("Based on 21 games");
  await expect(page.locator("tr", { hasText: "Grasp of Thorns" })).toBeVisible();
  await page.goto("/aos/players");
  await expect(
    page.getByTestId("players-table").getByRole("row", { name: /^Matt/ }),
  ).toContainText("9-2-0");

  await page.goto("/admin/audit");
  await expect(page.getByTestId("audit-entry").first()).toContainText("update game");

  // Soft delete removes it publicly and it can be restored.
  await page.goto("/admin/games?status=confirmed");
  await page.getByRole("button", { name: "Delete Game 21" }).click();
  await expect(page).toHaveURL(/status=deleted/);
  await page.goto("/aos/games");
  await expect(page.getByTestId("game-count")).toHaveText("Showing 20 of 20 games");
  await page.goto("/aos/insights");
  await expect(page.getByTestId("stats-scope")).toContainText("Based on 20 games");
  await page.goto("/admin/games?status=deleted");
  await page.getByRole("button", { name: "Restore Game 21" }).click();
  await expect(page).toHaveURL(/\/admin\/games$/);
  await page.goto("/aos/games");
  await expect(page.locator("tr", { hasText: "Grasp of Thorns" })).toBeVisible();

  // Leave the shared database as other tests expect it.
  await page.goto("/admin/games?status=confirmed");
  await page.getByRole("button", { name: "Delete Game 21" }).click();
  await expect(page).toHaveURL(/status=deleted/);
});

test("dropdowns follow the handbook and unrecognised names must be resolved", async ({ page }) => {
  await signIn(page);
  await page.goto("/admin/games/new");
  await page.locator('[data-ready="true"]').waitFor();
  await page.getByTestId("game-choice").getByRole("button", { name: "Age of Sigmar" }).click();

  await page.getByLabel("Date played").fill("2026-07-03");
  await expect(page.getByLabel("Handbook year")).toHaveValue("2025-26");
  const plan = page.getByLabel("Battleplan");
  await expect(plan.getByRole("option", { name: "Roiling Roots" })).toHaveCount(1);
  await expect(plan.getByRole("option", { name: "Seize the Embers" })).toHaveCount(0);
  await plan.selectOption({ label: "Roiling Roots" });

  await page.getByLabel("Date played").fill("2026-07-04");
  await expect(page.getByLabel("Handbook year")).toHaveValue("2026-27");
  await expect(plan).toHaveValue("");
  await expect(page.getByTestId("handbook-notice")).toContainText("cleared");
  await expect(plan.getByRole("option", { name: "Seize the Embers" })).toHaveCount(1);
  await expect(plan.locator("input")).toHaveCount(0);

  await page.getByLabel("Handbook year").selectOption("2025-26");
  await page.getByLabel("Date played").fill("2026-08-01");
  await expect(page.getByLabel("Handbook year")).toHaveValue("2025-26");
  await next(page);

  await page.getByLabel("Player 1 name").selectOption({ label: "Matt" });
  await page.getByLabel("Player 1 faction").selectOption({ label: "Soulblight Gravelords" });
  await page.getByLabel("Player 2 name").selectOption({ label: "Kurt" });
  await page.getByLabel("Player 2 faction").selectOption({ label: "Skaven" });
  await next(page);

  await page
    .getByLabel("Paste Matt's army list")
    .fill(LIST.replace("Intercept and Recover, Master the Paths", "Made Up Card, Master The Paths").replace("Drops: 2", "Battleplan: Rooling Roots\nDrops: 2"));
  await expect(page.getByTestId("unrecognised-cards")).toContainText("Made Up Card");
  await expect(page.getByTestId("unrecognised-plan")).toContainText("Rooling Roots");
  const first = page.getByLabel("Matt tactic card 1");
  const second = page.getByLabel("Matt tactic card 2");
  await expect(first.locator("option:checked")).toHaveText("Master the Paths");
  await expect(second).toHaveValue("");
  await expect(second.getByRole("option", { name: "Smokescreen" })).toHaveCount(0);

  await next(page);
  await expect(page.getByText(/pick the right battleplan/)).toBeVisible();
  await page.getByLabel("Battleplan for Matt's list").selectOption({ label: "Roiling Roots" });
  await next(page);
  await expect(page.getByText(/exactly two tactic cards/)).toBeVisible();
  await second.selectOption({ label: "Restless Energy" });
  await next(page);
  await expect(page.getByTestId("wizard-step")).toContainText("Scores");

  // Leave no autosaved draft behind for later tests.
  await page.evaluate(() => localStorage.clear());
});

test("edit a list and download exports", { tag: "@mutates" }, async ({ page }) => {
  await signIn(page);
  await page.goto("/admin/lists");
  await page.getByRole("link", { name: "Gsg" }).first().click();
  await expect(page.getByTestId("preview-points")).toContainText("adds up correctly");
  await page.getByRole("button", { name: "Save list" }).click();
  await expect(page.getByText("List saved.")).toBeVisible();

  const json = await page.request.get("/admin/export/all.json");
  expect(json.status()).toBe(200);
  expect(json.headers()["content-disposition"]).toContain("attachment");
  expect((await json.json()).tables.games.length).toBeGreaterThanOrEqual(99);
  const csv = await page.request.get("/admin/export/rounds.csv");
  expect(csv.headers()["content-type"]).toContain("text/csv");
  expect((await page.request.get("/admin/export/login_attempts.csv")).status()).toBe(404);
});

test("a mutation without a valid CSRF token is refused", { tag: "@mutates" }, async ({ page }) => {
  await signIn(page);
  await page.goto("/admin/games?status=confirmed");
  const form = page.locator("form").filter({ has: page.getByRole("button", { name: /^Delete/ }) }).first();
  await form.locator('input[name="csrf"]').evaluate((el: HTMLInputElement) => { el.value = "forged"; });
  const before = await page.getByRole("link", { name: /^Confirmed/ }).innerText();
  const refused = page.waitForResponse((r) => r.request().method() === "POST");
  await form.getByRole("button", { name: /^Delete/ }).click();
  await refused;
  await page.goto("/admin/games?status=confirmed");
  await expect(page.getByRole("link", { name: /^Confirmed/ })).toHaveText(before);
});

test("an admin refreshes the cached site data", { tag: "@mutates" }, async ({ page }) => {
  await signIn(page);
  await page.goto("/admin");
  // Every list entry in the test data has a unit, so there is nothing to sync.
  await expect(page.getByTestId("unmatched-units-banner")).toHaveCount(0);
  const siteData = page.getByTestId("site-data");
  await siteData.getByRole("button", { name: "Refresh site data" }).click();
  await expect(page).toHaveURL(/\/admin\?cache=cleared$/);
  await expect(siteData.getByRole("status")).toHaveText(/Site data refreshed/);
  await page.goto("/aos");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});
