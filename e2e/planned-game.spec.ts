import { expect, test, type Browser, type Page } from "@playwright/test";
import { signIn } from "./helpers";

const CODE = "Waaagh Twenty Six";

const LIST = `Planned Test 960/1000 pts
Soulblight Gravelords
Bacchanal of Blood
General's Handbook 2025-26
Drops: 2
Battle Tactic Cards: Intercept and Recover, Master The Paths

General's Regiment
Radukar the Beast (250)
• General
Askurgan Trueblades (130)
Dire Wolves (150)
Vargheists (120)
Deathrattle Skeletons (90)

Regiment 1
Vengorian Lord (220)`;

// Grave Guard has never been fielded in the test data, so it's new to the league.
const SECOND_LIST = LIST.replace("Dire Wolves (150)", "Grave Guard (150)");

/** A fresh phone with no cookies. */
async function phone(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  return context.newPage();
}

async function enterCode(page: Page, code = CODE) {
  const form = page.getByTestId("league-code-form").first();
  await form.getByRole("textbox").fill(code);
  await form.getByRole("button", { name: "Use code" }).click();
}

async function setCode(admin: Page) {
  await admin.goto("/admin");
  const panel = admin.getByTestId("league-code-admin");
  await panel.getByRole("textbox").fill(CODE);
  await panel.getByRole("button", { name: /Set code|Change code/ }).click();
  await expect(admin.getByText("League code saved.")).toBeVisible();
}

async function lockList(page: Page, seat: 1 | 2, player: string, list: string) {
  const form = page.getByTestId(`seat-form-${seat}`);
  await form.getByRole("combobox", { name: `Player ${seat}` }).selectOption({ label: player });
  await form.getByLabel(`Player ${seat}'s list`).fill(list);
  await form.getByRole("button", { name: "Check list" }).click();
  await expect(page.getByTestId(`seat-check-${seat}`)).toContainText("Ready to lock");
  await form.getByRole("button", { name: /Lock list/ }).click();
  await expect(page.getByTestId(`seat-locked-${seat}`)).toContainText(player);
}

test("players plan a game, lock lists face down, reveal, confirm and score it", { tag: "@mutates" }, async ({ page, browser }) => {
  test.setTimeout(120_000);
  await signIn(page);
  await setCode(page);

  // Phone A plans the game. The header button is there for everyone.
  const a = await phone(browser);
  await a.goto("/aos");
  await a.getByTestId("plan-game-button").click();
  await expect(a).toHaveURL(/\/aos\/upcoming\/new$/);
  await enterCode(a, "wrong code");
  await expect(a.getByTestId("league-code-form").getByRole("alert")).toHaveText("That code didn't work.");
  await enterCode(a);
  const points = a.getByLabel("Points");
  await expect(points).toHaveValue("2000");
  await points.selectOption("1000");
  await a.getByLabel("Date").fill("2026-01-15");
  await a.getByRole("button", { name: "Plan the game" }).click();
  await expect(a).toHaveURL(/\/aos\/upcoming\/\d+$/);
  const path = new URL(a.url()).pathname;
  await expect(a.getByTestId("planned-summary")).toContainText("1000 points");

  // The phone is remembered: no code form now.
  await expect(a.getByTestId("league-code-form")).toHaveCount(0);

  // Phone A adds a new player and locks a list.
  const seatA = a.getByTestId("seat-form-1");
  await seatA.getByRole("combobox", { name: "Player 1" }).selectOption({ label: "Add a new player…" });
  await seatA.getByLabel("New player's name").fill("Zara");
  await seatA.getByRole("button", { name: "Add player" }).click();
  await expect(seatA.getByRole("combobox", { name: "Player 1" })).toHaveValue(/\d+/);
  await seatA.getByLabel("Player 1's list").fill(LIST);
  await seatA.getByRole("button", { name: "Check list" }).click();
  await expect(a.getByTestId("seat-check-1")).toContainText("Soulblight Gravelords");
  await seatA.getByRole("button", { name: /Lock list/ }).click();
  await expect(a.getByTestId("seat-locked-1")).toContainText("Zara");
  await expect(a.getByRole("button", { name: "Unlock to edit" })).toBeVisible();

  // The home page shows the upcoming game, without the list.
  await a.goto("/aos");
  await expect(a.getByTestId("upcoming-banner")).toContainText("Zara v ?");
  await expect(a.getByTestId("upcoming-banner")).toContainText("1 of 2 lists locked");

  // Phone B can see the page, but needs the code to do anything, and never sees A's list.
  const b = await phone(browser);
  const firstLook = await b.goto(path);
  expect(await firstLook!.text()).not.toContain("Radukar");
  await expect(b.getByTestId("seat-locked-1")).toContainText("List submitted");
  await expect(b.getByTestId("seat-form-2")).toHaveCount(0);
  await enterCode(b);
  await expect(b.getByTestId("seat-form-2")).toBeVisible();
  await expect(b.getByRole("button", { name: "Unlock to edit" })).toHaveCount(0);
  expect(await b.content()).not.toContain("Radukar");

  // A unlocks, and the draft is still on A's phone, then locks again.
  await a.goto(path);
  await a.getByRole("button", { name: "Unlock to edit" }).click();
  await expect(a.getByTestId("seat-form-1").getByLabel("Player 1's list")).toHaveValue(LIST);
  await a.getByTestId("seat-form-1").getByRole("button", { name: "Check list" }).click();
  await a.getByTestId("seat-form-1").getByRole("button", { name: /Lock list/ }).click();
  await expect(a.getByTestId("seat-locked-1")).toContainText("Zara");

  // B locks, and both lists are revealed with their tactic cards and new units.
  await b.reload();
  const seatB = b.getByTestId("seat-form-2");
  await seatB.getByRole("combobox", { name: "Player 2" }).selectOption({ label: "Kurt" });
  await seatB.getByLabel("Player 2's list").fill(SECOND_LIST);
  await seatB.getByRole("button", { name: "Check list" }).click();
  await expect(b.getByTestId("seat-check-2")).toContainText("Ready to lock");
  await seatB.getByRole("button", { name: /Lock list/ }).click();
  await expect(b.getByTestId("planned-tactics")).toContainText("Intercept and Recover");
  await expect(b.getByTestId("planned-lists")).toContainText("Radukar the Beast");
  await expect(b.getByTestId("planned-list-2").getByTestId("new-to-league")).toHaveCount(1);
  await expect(b.getByTestId("planned-list-1").getByTestId("new-to-league")).toHaveCount(0);

  // Choose the battleplan and confirm.
  await b.getByLabel("Battleplan").selectOption({ label: "Roiling Roots" });
  await b.getByRole("button", { name: "Confirm game" }).click();
  await expect(b.getByTestId("planned-status")).toContainText("Confirmed, ready to score");

  // Scores can wait for another day: the game page and home page link to them.
  await a.goto("/aos");
  await expect(a.getByTestId("upcoming-banner")).toContainText("Ready to score");
  await a.goto(path);
  await a.getByTestId("submit-scores").click();
  await expect(a).toHaveURL(new RegExp(`${path}/score$`));
  await a.getByLabel("How were scores recorded?").selectOption("manual");
  await a.getByLabel("Zara final score").fill("62");
  await a.getByLabel("Kurt final score").fill("48");
  await a.getByRole("button", { name: "Save scores and add the game" }).click();
  await expect(a).toHaveURL(/\/aos\/games\/\d+$/);
  await expect(a.getByTestId("seat-Zara")).toContainText("62");
  await expect(a.getByTestId("seat-Kurt")).toContainText("48");

  // It's an ordinary game now: in the browser, with no banner left.
  await a.goto("/aos");
  await expect(a.getByTestId("upcoming-banner")).toHaveCount(0);
  await a.goto("/aos/players/Zara");
  await expect(a.locator("main")).toContainText("Zara");

  // The admin sees it to check, and the planned game links to the result.
  await page.goto("/aos/needs-attention");
  await expect(page.getByTestId("planned-to-check")).toBeVisible();
  await page.goto(path);
  await expect(page.getByRole("link", { name: "See the game and its scores" })).toBeVisible();
});

test("an admin clears a planned game's lists, keeping its date", { tag: "@mutates" }, async ({ page }) => {
  await signIn(page);
  await setCode(page);
  await page.goto("/aos/upcoming/new");
  await page.getByLabel("Date").fill("2026-02-20");
  await page.getByRole("button", { name: "Plan the game" }).click();
  await expect(page).toHaveURL(/\/aos\/upcoming\/\d+$/);
  await page.getByTestId("seat-form-1").getByRole("combobox", { name: "Player 1" }).selectOption({ label: "Matt" });
  await lockList(page, 1, "Matt", LIST.replace("960/1000", "960/2000"));

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByTestId("planned-admin").getByRole("button", { name: "Clear lists" }).click();
  await expect(page.getByTestId("seat-form-1")).toBeVisible();
  await expect(page.getByTestId("planned-status")).toContainText("0 of 2 lists locked");
  await expect(page.getByTestId("planned-summary")).toContainText("20 Feb 2026");
  await expect(page.getByTestId("planned-summary")).toContainText("2000 points");

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Cancel game" }).click();
  await expect(page.getByText("This game was cancelled.")).toBeVisible();
});

test("planned games are Age of Sigmar only", async ({ request }) => {
  expect((await request.get("/spearhead/upcoming/new")).status()).toBe(404);
  expect((await request.get("/aos/upcoming/999999")).status()).toBe(404);
});
