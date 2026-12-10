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
  // The code itself is shown to admins, ready to copy.
  await expect(panel.getByTestId("league-code-value")).toHaveText(CODE);
  await expect(panel.getByRole("button", { name: "Copy league code" })).toBeVisible();
}

/** Pastes, checks and locks a list for a seat whose player is already chosen. */
async function lockList(page: Page, seat: 1 | 2, player: string, list: string) {
  const form = page.getByTestId(`seat-form-${seat}`);
  await form.getByLabel(`${player}'s list`).fill(list);
  await form.getByRole("button", { name: "Check list" }).click();
  await expect(page.getByTestId(`seat-check-${seat}`)).toContainText("Ready to lock");
  await form.getByRole("button", { name: "Lock list" }).click();
}

test("players plan a game, lock lists face down, reveal, share, confirm and score it", { tag: "@mutates" }, async ({ page, browser }) => {
  test.setTimeout(120_000);
  await signIn(page);
  await setCode(page);

  // Phone A plans the game, choosing one player now. The header button is there for everyone.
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
  await a.getByRole("combobox", { name: "Player 2 (optional)" }).selectOption({ label: "Kurt" });
  await a.getByRole("button", { name: "Plan the game" }).click();
  await expect(a).toHaveURL(/\/aos\/upcoming\/\d+$/);
  const path = new URL(a.url()).pathname;
  await expect(a.getByTestId("planned-summary")).toContainText("1000 points");
  await expect(a.getByTestId("league-code-form")).toHaveCount(0);

  // Only one game at a time: the header button goes, and the new page points here.
  await expect(a.getByTestId("plan-game-button")).toHaveCount(0);
  await a.goto("/aos/upcoming/new");
  await expect(a.getByTestId("already-planned")).toBeVisible();
  await a.goto(path);

  // Phone A adds a new player to seat 1. It's saved without a list.
  const seatA = a.getByTestId("seat-form-1");
  await seatA.getByRole("combobox", { name: "Player 1" }).selectOption({ label: "Add a new player…" });
  await seatA.getByLabel("New player's name").fill("Zara");
  await seatA.getByRole("button", { name: "Add player" }).click();
  await expect(seatA.getByLabel("Zara's list")).toBeVisible();
  await a.goto("/aos");
  await expect(a.getByTestId("upcoming-banner")).toContainText("Zara v Kurt");
  await expect(a.getByTestId("upcoming-banner")).toContainText("0 of 2 lists locked");

  // A locks Zara's list.
  await a.goto(path);
  await lockList(a, 1, "Zara", LIST);
  await expect(a.getByTestId("seat-locked-1")).toContainText("Zara");
  await expect(a.getByRole("button", { name: "Unlock to edit" })).toBeVisible();

  // Phone B can see the page but needs the code to do anything, and never sees A's list.
  const b = await phone(browser);
  const firstLook = await b.goto(path);
  expect(await firstLook!.text()).not.toContain("Radukar");
  await expect(b.getByTestId("seat-locked-1")).toContainText("List submitted");
  await expect(b.getByTestId("seat-waiting-2")).toContainText("Kurt");
  await enterCode(b);
  await expect(b.getByTestId("seat-form-2").getByLabel("Kurt's list")).toBeVisible();
  await expect(b.getByRole("button", { name: "Unlock to edit" })).toHaveCount(0);
  expect(await b.content()).not.toContain("Radukar");

  // A unlocks, keeping the player and the draft on A's phone, then locks again.
  await a.getByRole("button", { name: "Unlock to edit" }).click();
  await expect(a.getByTestId("seat-form-1").getByLabel("Zara's list")).toHaveValue(LIST);
  await a.getByTestId("seat-form-1").getByRole("button", { name: "Check list" }).click();
  await a.getByTestId("seat-form-1").getByRole("button", { name: "Lock list" }).click();
  await expect(a.getByTestId("seat-locked-1")).toContainText("Zara");

  // B locks, and both lists are revealed with their tactic cards and new units.
  await b.reload();
  await lockList(b, 2, "Kurt", SECOND_LIST);
  await expect(b.getByTestId("planned-tactics")).toContainText("Intercept and Recover");
  await expect(b.getByTestId("planned-lists")).toContainText("Radukar the Beast");
  await expect(b.getByTestId("planned-list-2").getByTestId("new-to-league")).toHaveCount(1);
  await expect(b.getByTestId("planned-list-1").getByTestId("new-to-league")).toHaveCount(0);

  // The WhatsApp message has the game, the battleplan (not chosen yet) and both lists.
  const share = b.getByTestId("whatsapp-share");
  await expect(share.getByRole("link", { name: "Share to WhatsApp" })).toHaveAttribute("href", /^https:\/\/wa\.me\/\?text=/);
  const message = share.getByTestId("whatsapp-text");
  await expect(message).toContainText("*Zara v Kurt*");
  await expect(message).toContainText("Battleplan: not chosen yet");
  await expect(message).toContainText("Battle tactics: Intercept and Recover, Master the Paths");
  await expect(message).toContainText("Grave Guard (150)");

  // Choose the battleplan and confirm. The message now names it.
  await b.getByRole("combobox", { name: "Battleplan" }).selectOption({ label: "Roiling Roots" });
  await b.getByRole("button", { name: "Confirm game" }).click();
  await expect(b.getByTestId("planned-status")).toContainText("Confirmed, ready to score");
  await expect(b.getByTestId("whatsapp-text")).toContainText("Battleplan: Roiling Roots");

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

  // It's an ordinary game now. No banner, and a new game can be planned.
  await a.goto("/aos");
  await expect(a.getByTestId("upcoming-banner")).toHaveCount(0);
  await expect(a.getByTestId("plan-game-button")).toBeVisible();

  // The admin sees it to check, and the planned game links to the result.
  await page.goto("/aos/needs-attention");
  await expect(page.getByTestId("planned-to-check")).toBeVisible();
  await page.goto(path);
  await expect(page.getByRole("link", { name: "See the game and its scores" })).toBeVisible();
});

test("one phone can lock both lists, and an admin can clear them keeping the date", { tag: "@mutates" }, async ({ page }) => {
  await signIn(page);
  await setCode(page);
  await page.goto("/aos/upcoming/new");
  await page.getByLabel("Date").fill("2026-02-20");
  await page.getByRole("combobox", { name: "Player 1 (optional)" }).selectOption({ label: "Matt" });
  await page.getByRole("combobox", { name: "Player 2 (optional)" }).selectOption({ label: "Thom" });
  await page.getByRole("button", { name: "Plan the game" }).click();
  await expect(page).toHaveURL(/\/aos\/upcoming\/\d+$/);

  const twoThousand = LIST.replace("960/1000", "960/2000");
  await lockList(page, 1, "Matt", twoThousand);
  await expect(page.getByTestId("seat-locked-1")).toContainText("Matt");
  await lockList(page, 2, "Thom", twoThousand);
  await expect(page.getByTestId("planned-lists")).toContainText("Thom");

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByTestId("planned-admin").getByRole("button", { name: "Clear lists" }).click();
  await expect(page.getByTestId("seat-form-1").getByRole("combobox", { name: "Player 1" })).toHaveValue("");
  await expect(page.getByTestId("planned-status")).toContainText("0 of 2 lists locked");
  await expect(page.getByTestId("planned-summary")).toContainText("20 Feb 2026");
  await expect(page.getByTestId("planned-summary")).toContainText("2000 points");

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Cancel game" }).click();
  await expect(page.getByText("This game was cancelled.")).toBeVisible();
});

test("in-game mode shows both lists and answers unit questions", { tag: "@mutates" }, async ({ page, browser }) => {
  test.setTimeout(90_000);
  await signIn(page);
  await setCode(page);
  await page.goto("/aos/upcoming/new");
  await page.getByLabel("Date").fill("2026-03-10");
  await page.getByRole("combobox", { name: "Player 1 (optional)" }).selectOption({ label: "Matt" });
  await page.getByRole("combobox", { name: "Player 2 (optional)" }).selectOption({ label: "Thom" });
  await page.getByRole("button", { name: "Plan the game" }).click();
  await expect(page).toHaveURL(/\/aos\/upcoming\/\d+$/);
  const path = new URL(page.url()).pathname;

  // Before the reveal there's nothing to show.
  await page.goto(`${path}/live`);
  await expect(page.getByTestId("live-waiting")).toBeVisible();
  await page.goto(path);

  // The test unit data has the Vampire Lord, but not Deathrattle Skeletons.
  const list = LIST.replace("960/1000", "960/2000").replace("Vengorian Lord (220)", "Vampire Lord on Nightmare Steed (190)");
  await lockList(page, 1, "Matt", list);
  await lockList(page, 2, "Thom", list);
  await page.getByTestId("in-game-mode").click();
  await expect(page).toHaveURL(new RegExp(`${path}/live$`));
  await expect(page.getByTestId("live-seat-1")).toContainText("Radukar the Beast");
  await expect(page.getByTestId("live-seat-2")).toContainText("Intercept and Recover");

  const bar = page.getByTestId("ask-bar");
  await bar.getByRole("textbox", { name: "Question" }).fill("what's the save on the vampire lord");
  await bar.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page.getByTestId("ask-answer")).toHaveText("Vampire Lord on Nightmare Steed: Save 4+.");
  const highlighted = page.locator('[data-testid="live-unit"][data-highlighted="true"]');
  await expect(highlighted).toHaveCount(2);
  await expect(highlighted.first()).toContainText("Test Blade");

  // No data means no guess.
  await bar.getByRole("textbox", { name: "Question" }).fill("ward save on matt's deathrattle skellies");
  await bar.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page.getByTestId("ask-answer")).toHaveText("There's no unit data for Deathrattle Skeletons yet, so I can't answer that.");

  // Anyone can look, but asking needs the league code.
  const other = await phone(browser);
  await other.goto(`${path}/live`);
  await expect(other.getByTestId("live-seat-1")).toContainText("Radukar the Beast");
  await expect(other.getByTestId("ask-bar")).toHaveCount(0);
  await enterCode(other);
  await expect(other.getByTestId("ask-bar")).toBeVisible();

  await page.goto(path);
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Cancel game" }).click();
  await expect(page.getByText("This game was cancelled.")).toBeVisible();
});

test("planned games are Age of Sigmar only", async ({ request }) => {
  expect((await request.get("/spearhead/upcoming/new")).status()).toBe(404);
  expect((await request.get("/aos/upcoming/999999")).status()).toBe(404);
});
