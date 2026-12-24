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
  // The public API shares nothing of a locked list before the reveal.
  const hidden = await (await page.request.get("/api/v1/upcoming")).text();
  expect(JSON.parse(hidden).upcoming).toMatchObject({ revealed: false, seats: [{ player: "Matt", locked: true, listText: null, faction: null }, { locked: false }] });
  expect(hidden).not.toContain("Vengorian");
  await lockList(page, 2, "Thom", twoThousand);
  await expect(page.getByTestId("planned-lists")).toContainText("Thom");
  const shown = (await (await page.request.get("/api/v1/upcoming")).json()).upcoming;
  expect(shown.revealed).toBe(true);
  expect(shown.seats[0].listText).toContain("Vengorian");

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

/**
 * Speech recognition can't run in a headless browser, so a fake one "hears"
 * whatever `say` sets, and spoken answers are recorded instead of played.
 */
async function fakeVoice(page: Page) {
  await page.addInitScript(() => {
    const scope = window as unknown as Record<string, unknown>;
    scope.__spoken = [];
    class FakeRecognition {
      onresult: ((event: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        // One question, or several guesses at it, best first.
        const said = scope.__say;
        const guesses = (Array.isArray(said) ? said : [said ?? ""]).map((transcript) => ({ transcript: String(transcript) }));
        setTimeout(() => {
          this.onresult?.({ resultIndex: 0, results: [Object.assign(guesses, { isFinal: true })] });
          this.onend?.();
        }, 10);
      }
      stop() {
        this.onend?.();
      }
    }
    scope.SpeechRecognition = FakeRecognition;
    scope.webkitSpeechRecognition = FakeRecognition;
    window.speechSynthesis.speak = (utterance) => {
      (scope.__spoken as string[]).push(utterance.text);
    };
  });
}

async function say(page: Page, question: string | string[]) {
  await page.evaluate((text) => {
    (window as unknown as Record<string, unknown>).__say = text;
  }, question);
  await page.getByTestId("mic-button").click();
}

const spoken = (page: Page) => page.evaluate(() => (window as unknown as { __spoken: string[] }).__spoken);

test("in-game mode is a full-screen view of both armies with voice questions", { tag: "@mutates" }, async ({ page, browser }) => {
  test.setTimeout(90_000);
  await fakeVoice(page);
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
  // The scoreboard comes first. The units are one tap away.
  await expect(page.getByTestId("scoreboard")).toBeVisible();
  await page.getByTestId("view-units").click();
  await expect(page).toHaveURL(new RegExp(`${path}/live\\?view=units$`));

  // The view covers the whole screen, site header and footer included.
  const view = page.getByTestId("live-view");
  await expect(view).toBeVisible();
  expect(await view.boundingBox()).toEqual({ x: 0, y: 0, ...page.viewportSize()! });

  // Each army shows its player, faction and tactic card names, but not the list name.
  const seat1 = page.getByTestId("live-seat-1");
  await expect(seat1).toContainText("Matt");
  await expect(seat1).toContainText("Soulblight Gravelords");
  await expect(seat1.getByTestId("live-tactics")).toContainText("Intercept and Recover");
  await expect(seat1).not.toContainText("Planned Test");
  await expect(page.getByTestId("live-seat-2")).toContainText("Thom");

  // Unit cards show the figures needed at a glance, and open a full sheet.
  const lord = seat1.getByTestId("live-unit").filter({ hasText: "Vampire Lord on Nightmare Steed" });
  for (const label of ["Move", "Health", "Save", "Control"]) await expect(lord).toContainText(label);
  await expect(lord).toContainText("4+");
  await expect(seat1.getByTestId("live-unit").filter({ hasText: "Deathrattle Skeletons" })).toContainText("No unit data yet.");
  await lord.getByRole("button").click();
  const sheet = page.getByTestId("unit-sheet");
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText("Test Blade");
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(sheet).toBeHidden();

  // A tactic card opens with its three stages.
  await seat1.getByRole("button", { name: "Intercept and Recover" }).click();
  const tactic = page.getByTestId("tactic-sheet");
  for (const tier of ["Affray", "Strike", "Domination"]) await expect(tactic).toContainText(tier);
  await page.keyboard.press("Escape");
  await expect(tactic).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`${path}/live\\?view=units$`));

  // Questions are asked by voice and answers are read aloud.
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await say(page, "what's the save on the vampire lord");
  await expect(page.getByTestId("ask-answer")).toHaveText("Vampire Lord on Nightmare Steed: Save 4+.");
  await expect(page.locator('[data-testid="live-unit"][data-highlighted="true"]')).toHaveCount(2);
  expect(await spoken(page)).toEqual(["Vampire Lord on Nightmare Steed: Save 4+."]);

  // When the best guess names no unit, a later guess can.
  await say(page, ["what's the save on the bus stop", "what's the save on the vampire lord"]);
  await expect.poll(() => spoken(page)).toHaveLength(2);
  await expect(page.getByTestId("ask-answer")).toHaveText("Vampire Lord on Nightmare Steed: Save 4+.");

  // An answer about one unit opens its card.
  await say(page, "what's the save on matt's vampire lord");
  await expect(page.getByTestId("unit-sheet")).toContainText("Test Blade");
  await page.getByTestId("unit-sheet").getByRole("button", { name: "Close" }).click();

  // Muted, the answer is only shown. No data means no guess.
  await page.getByTestId("read-aloud").click();
  await say(page, "ward save on matt's deathrattle skellies");
  await expect(page.getByTestId("ask-answer")).toHaveText("There's no unit data for Deathrattle Skeletons yet, so I can't answer that.");
  expect(await spoken(page)).toHaveLength(3);

  // The cross goes back to the game page.
  await page.getByTestId("live-exit").click();
  await expect(page).toHaveURL(new RegExp(`${path}$`));

  // Anyone can look, but asking needs the league code. Phones show one army at a time.
  const other = await phone(browser);
  await other.context().addCookies([{ name: "whats_new_seen", value: "9999-12-31", domain: "localhost", path: "/" }]);
  await fakeVoice(other);
  await other.goto(`${path}/live?view=units`);
  await expect(other.getByTestId("live-seat-1")).toContainText("Matt");
  await expect(other.getByTestId("live-seat-2")).toBeHidden();
  await other.getByTestId("seat-switch-2").click();
  await expect(other.getByTestId("live-seat-2")).toBeVisible();
  await expect(other.getByTestId("live-seat-1")).toBeHidden();
  await expect(other.getByTestId("mic-button")).toHaveCount(0);
  await enterCode(other);
  await expect(other.getByTestId("mic-button")).toBeVisible();

  // A voice answer about the other army switches to it.
  await say(other, "what's the save on matt's vampire lord");
  await expect(other.getByTestId("unit-sheet")).toBeVisible();
  await other.getByTestId("unit-sheet").getByRole("button", { name: "Close" }).click();
  await expect(other.getByTestId("live-seat-1")).toBeVisible();

  // Without speech recognition there's no mic, just a note.
  const noVoice = await other.context().newPage();
  await noVoice.addInitScript(() => {
    Object.defineProperty(window, "SpeechRecognition", { value: undefined });
    Object.defineProperty(window, "webkitSpeechRecognition", { value: undefined });
  });
  await noVoice.goto(`${path}/live`);
  await expect(noVoice.getByTestId("voice-unsupported")).toContainText("Voice questions need Chrome, Edge or Safari");
  await expect(noVoice.getByTestId("mic-button")).toHaveCount(0);

  await page.goto(path);
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Cancel game" }).click();
  await expect(page.getByText("This game was cancelled.")).toBeVisible();
});

test("the in-game scoreboard tracks rounds, scores and counters, and finishes the game", { tag: "@mutates" }, async ({ page, browser }) => {
  test.setTimeout(120_000);
  await signIn(page);
  await setCode(page);
  await page.goto("/aos/upcoming/new");
  // A 2026-27 game, so Fury Level and Rage Dice are tracked too.
  await page.getByLabel("Date").fill("2026-12-12");
  await page.getByRole("combobox", { name: "Player 1 (optional)" }).selectOption({ label: "Matt" });
  await page.getByRole("combobox", { name: "Player 2 (optional)" }).selectOption({ label: "Thom" });
  await page.getByRole("button", { name: "Plan the game" }).click();
  await expect(page).toHaveURL(/\/aos\/upcoming\/\d+$/);
  const path = new URL(page.url()).pathname;
  const list = LIST.replace("960/1000", "960/2000")
    .replace("General's Handbook 2025-26", "General's Handbook 2026-27")
    .replace("Intercept and Recover, Master The Paths", "Blazing Onslaught, Smokescreen");
  await lockList(page, 1, "Matt", list);
  // Thom's list leaves only 40 points spare, so he starts on 4 Command Points, not 5.
  await lockList(page, 2, "Thom", list.replace("960/2000", "1960/2000").replace("Vengorian Lord (220)", "Vengorian Lord (1220)"));
  await page.goto(`${path}/live`);

  const round = page.getByTestId("battle-round");
  await expect(round).toHaveText("Battle round 1 · Top");
  const counter = (seat: 1 | 2, key: string) => page.getByTestId(`trackers-${seat}`).getByTestId(`tracker-${key}`);
  for (const key of ["command_points", "fury_level", "rage_dice"]) await expect(counter(1, key)).toBeVisible();

  // Command Points start at 5 for Matt (960 of 2000 points) and 4 for Thom, and stop at 5.
  const mattCp = counter(1, "command_points");
  await expect(mattCp.locator("output")).toHaveText("5");
  await expect(counter(2, "command_points").locator("output")).toHaveText("4");
  await expect(mattCp.getByRole("button", { name: /add one/ })).toBeDisabled();
  // Every device sees the saved value.
  await mattCp.getByRole("button", { name: /take one/ }).click();
  await mattCp.getByRole("button", { name: /take one/ }).click();
  await expect(mattCp.locator("output")).toHaveText("3");
  await counter(2, "fury_level").getByRole("button", { name: /add one/ }).click();
  await counter(2, "fury_level").getByRole("button", { name: /add one/ }).click();
  await page.waitForTimeout(1500);
  await page.reload();
  await expect(counter(1, "command_points").locator("output")).toHaveText("3");
  await expect(counter(2, "command_points").locator("output")).toHaveText("4");
  await expect(counter(2, "fury_level").locator("output")).toHaveText("2");

  // With no signal, a tap stays on screen, a banner says so, and it saves once the connection is back.
  const connection = page.getByTestId("live-connection");
  await page.context().setOffline(true);
  await mattCp.getByRole("button", { name: /take one/ }).click();
  await expect(connection).toContainText("will save when it's back");
  await expect(mattCp.locator("output")).toHaveText("2");
  await page.context().setOffline(false);
  await expect(connection).toBeHidden({ timeout: 15_000 });
  await page.reload();
  await expect(counter(1, "command_points").locator("output")).toHaveText("2");

  // Scores wait for the battleplan.
  await round.click();
  await expect(page.getByTestId("confirm-first")).toBeVisible();
  await page.getByTestId("round-sheet").getByRole("button", { name: "Close" }).click();
  await page.goto(path);
  await page.getByRole("combobox", { name: "Battleplan" }).selectOption({ index: 1 });
  await page.getByRole("button", { name: "Confirm game" }).click();
  await expect(page.getByTestId("planned-status")).toContainText("Confirmed, ready to score");
  await page.goto(`${path}/live`);

  // Matt scores round 1: 3 objectives and a tactic. It's now the bottom of the round.
  await round.click();
  let sheet = page.getByTestId("round-sheet");
  await expect(sheet.getByRole("button", { name: "Round 1", exact: true })).toHaveAttribute("aria-pressed", "true");
  await sheet.getByRole("button", { name: "Score round 1 for Matt" }).click();
  for (let i = 0; i < 3; i++) await sheet.getByRole("button", { name: "Matt: one more" }).click();
  await sheet.getByTestId("round-seat").first().getByRole("button", { name: /Blazing Onslaught/ }).click();
  // Saving with no signal keeps the sheet and its scores open, with a message.
  await page.context().setOffline(true);
  await sheet.getByTestId("save-round").click();
  await expect(sheet.getByRole("alert")).toContainText("Couldn't reach the league site");
  await page.context().setOffline(false);
  await sheet.getByTestId("save-round").click();
  await expect(sheet).toBeHidden();
  await expect(round).toHaveText("Battle round 1 · Bottom");
  await expect(page.getByTestId("score-card-1")).toContainText("8");

  // Thom scores 0, which still counts: round 2 starts, both players have 4 Command Points,
  // Fury Level carries over and Rage Dice start the round equal to it.
  await round.click();
  sheet = page.getByTestId("round-sheet");
  await sheet.getByRole("button", { name: "Score round 1 for Thom" }).click();
  await sheet.getByTestId("save-round").click();
  await expect(round).toHaveText("Battle round 2 · Top");
  await expect(page.getByTestId("score-card-2")).toContainText("0");
  await expect(counter(1, "command_points").locator("output")).toHaveText("4");
  await expect(counter(2, "command_points").locator("output")).toHaveText("4");
  await expect(counter(2, "fury_level").locator("output")).toHaveText("2");
  await expect(counter(2, "rage_dice").locator("output")).toHaveText("2");
  await expect(counter(1, "rage_dice").locator("output")).toHaveText("0");

  // The score page carries on from the same scores, and saves progress back.
  await page.goto(`${path}/score`);
  await expect(page.getByLabel("Matt round 1 objectives")).toHaveValue("3");
  await expect(page.getByLabel("Thom round 1 objectives")).toHaveValue("0");
  for (const r of [2, 3, 4, 5]) {
    await page.getByLabel(`Matt round ${r} objectives`).fill(r === 2 ? "4" : "1");
    await page.getByLabel(`Matt round ${r} tactic VP`).fill("0");
    await page.getByLabel(`Thom round ${r} objectives`).fill(r === 2 ? "2" : "1");
    await page.getByLabel(`Thom round ${r} tactic VP`).fill("0");
  }
  await page.getByTestId("save-progress").click();
  await expect(page.getByText("Progress saved.")).toBeVisible();

  await page.goto(`${path}/live`);
  await expect(round).toHaveText("All five rounds scored");
  await expect(page.getByTestId("score-card-1")).toContainText("15");
  await expect(page.getByTestId("score-card-2")).toContainText("5");

  // A phone shows the same scoreboard, one player above the other.
  const phonePage = await phone(browser);
  await phonePage.goto(`${path}/live`);
  await expect(phonePage.getByTestId("battle-round")).toHaveText("All five rounds scored");
  const [card, counters] = [phonePage.getByTestId("score-card-1"), phonePage.getByTestId("trackers-1")];
  expect((await card.boundingBox())!.y).toBeLessThan((await counters.boundingBox())!.y);
  expect((await counters.boundingBox())!.x + (await counters.boundingBox())!.width).toBeLessThanOrEqual(390);

  // Finishing adds the game.
  await page.getByTestId("finish-button").click();
  const finish = page.getByTestId("finish-sheet");
  await expect(finish.getByTestId("finish-scores")).toHaveText("Matt 15 v Thom 5");
  await finish.getByRole("button", { name: "Matt", exact: true }).click();
  await finish.getByTestId("finish-game").click();
  await expect(page).toHaveURL(/\/aos\/games\/\d+$/);
  await expect(page.getByTestId("seat-Matt")).toContainText("15");
  await expect(page.getByTestId("seat-Thom")).toContainText("5");
});

/** Plans a 1000-point game between Matt and Thom, and returns its path. */
async function planGame(page: Page): Promise<string> {
  await page.goto("/aos/upcoming/new");
  await page.getByLabel("Points").selectOption("1000");
  await page.getByLabel("Date").fill("2026-01-15");
  await page.getByRole("combobox", { name: "Player 1 (optional)" }).selectOption({ label: "Matt" });
  await page.getByRole("combobox", { name: "Player 2 (optional)" }).selectOption({ label: "Thom" });
  await page.getByRole("button", { name: "Plan the game" }).click();
  await expect(page).toHaveURL(/\/aos\/upcoming\/\d+$/);
  return new URL(page.url()).pathname;
}

async function cancelGame(page: Page, path: string) {
  await page.goto(path);
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Cancel game" }).click();
  await expect(page.getByRole("button", { name: "Cancel game" })).toBeHidden();
}

test("two phones can score at once, and finishing waits for scores not seen yet", { tag: "@mutates" }, async ({ page, browser }) => {
  test.setTimeout(120_000);
  await signIn(page);
  await setCode(page);
  const path = await planGame(page);
  await lockList(page, 1, "Matt", LIST);
  await expect(page.getByRole("button", { name: "Unlock to edit" })).toBeVisible();
  await lockList(page, 2, "Thom", LIST);
  await page.getByRole("combobox", { name: "Battleplan" }).selectOption({ index: 1 });
  await page.getByRole("button", { name: "Confirm game" }).click();
  await expect(page.getByTestId("planned-status")).toContainText("Confirmed, ready to score");

  const other = await phone(browser);
  await other.context().addCookies([{ name: "whats_new_seen", value: "9999-12-31", domain: "localhost", path: "/" }]);
  await other.goto(`${path}/live`);
  await enterCode(other);
  await expect(other.getByTestId("league-code-form")).toBeHidden();
  await page.goto(`${path}/live`);

  // Both sheets are open before either saves.
  await page.getByTestId("battle-round").click();
  await other.getByTestId("battle-round").click();
  await page.getByRole("button", { name: "Score round 1 for Matt" }).click();
  await page.getByRole("button", { name: "Matt: one more" }).click();
  await other.getByRole("button", { name: "Score round 1 for Thom" }).click();
  await page.getByTestId("save-round").click();
  await expect(page.getByTestId("round-sheet")).toBeHidden();
  await other.getByTestId("save-round").click();
  await expect(other.getByTestId("round-sheet")).toBeHidden();
  await expect(other.getByTestId("battle-round")).toHaveText("Battle round 2 · Top");
  await expect(other.getByTestId("score-card-1")).toContainText("1");

  // The score page is filled in from here, but another phone changes round 1 before it's sent.
  await page.goto(`${path}/score`);
  for (const r of [2, 3, 4, 5]) {
    for (const name of ["Matt", "Thom"]) {
      await page.getByLabel(`${name} round ${r} objectives`).fill("1");
      await page.getByLabel(`${name} round ${r} tactic VP`).fill("0");
    }
  }
  await other.goto(`${path}/score`);
  await other.getByLabel("Thom round 1 objectives").fill("3");
  await other.getByTestId("save-progress").click();
  await expect(other.getByText("Progress saved.")).toBeVisible();
  const add = page.getByRole("button", { name: "Save scores and add the game" });
  await add.click();
  await expect(page.getByTestId("planned-scoring").getByRole("alert")).toContainText("Another phone changed the scores");
  await expect(page.getByLabel("Thom round 1 objectives")).toHaveValue("3");
  await expect(page.getByLabel("Matt round 5 objectives")).toHaveValue("1");
  await add.click();
  await expect(page).toHaveURL(/\/aos\/games\/\d+$/);
  await expect(page.getByTestId("seat-Matt")).toContainText("5");
  await expect(page.getByTestId("seat-Thom")).toContainText("7");
});

test("a lost signal while choosing a player or locking a list keeps the form", { tag: "@mutates" }, async ({ page, playwright }) => {
  await signIn(page);
  await setCode(page);
  const path = await planGame(page);
  const form = page.getByTestId("seat-form-1");
  await page.context().setOffline(true);
  await form.getByRole("combobox").first().selectOption({ label: "Kurt" });
  await expect(form.getByRole("alert")).toContainText("Couldn't reach the league site");
  await page.context().setOffline(false);

  await form.getByLabel("Matt's list").fill(LIST);
  await form.getByRole("button", { name: "Check list" }).click();
  await expect(page.getByTestId("seat-check-1")).toContainText("Ready to lock");
  // The lock reaches the server, but its reply (and any cookie in it) never reaches the phone.
  const server = await playwright.request.newContext();
  let sent = 0;
  await page.route(`**${path}`, async (route) => {
    const request = route.request();
    if (request.method() !== "POST") return route.continue();
    const headers = await request.allHeaders();
    const reply = await server.fetch(request.url(), {
      method: "POST",
      headers: Object.fromEntries(Object.entries(headers).filter(([name]) => !name.startsWith(":") && name !== "content-length")),
      data: request.postDataBuffer()!,
    });
    expect(reply.status()).toBe(200);
    sent++;
    await route.abort();
  });
  await form.getByRole("button", { name: "Lock list" }).click();
  await expect(form.getByRole("alert")).toContainText("Couldn't reach the league site");
  expect(sent).toBe(1);
  await page.unroute(`**${path}`);
  await server.dispose();

  // Trying again works, and this phone can still unlock.
  await form.getByRole("button", { name: "Lock list" }).click();
  await page.getByRole("button", { name: "Unlock to edit" }).click();
  await expect(form.getByLabel("Matt's list")).toHaveValue(LIST);
  await cancelGame(page, path);
});

test("planned games are Age of Sigmar only", async ({ request }) => {
  expect((await request.get("/spearhead/upcoming/new")).status()).toBe(404);
  expect((await request.get("/aos/upcoming/999999")).status()).toBe(404);
});
