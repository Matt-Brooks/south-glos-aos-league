import { expect, test } from "@playwright/test";
import { API_ROUTES } from "../src/lib/public-api/about";

const ADMIN_KEYS = ["MatchConfidence", "MatchNotes", "firstPlayerSource", "roundScoresSource", "roundScoresNotes", "rulesSourceBasis", '"notes"', "lockTokenHash", '"mine"'];

test("the feed has both games, kept apart, with no admin details", async ({ request }) => {
  const response = await request.get("/api/v1/feed.json");
  expect(response.ok()).toBe(true);
  expect(response.headers()["access-control-allow-origin"]).toBe("*");
  const text = await response.text();
  for (const key of ADMIN_KEYS) expect(text, key).not.toContain(key);
  const feed = JSON.parse(text);
  expect(feed.ageOfSigmar.games.length).toBeGreaterThan(0);
  expect(feed.spearhead.games.length).toBeGreaterThan(0);
  expect(feed.ageOfSigmar.games.every((g: { game: string }) => g.game === "aos")).toBe(true);
  expect(feed.spearhead.games.every((g: { game: string }) => g.game === "spearhead")).toBe(true);
  expect(feed.spearhead.lists).toBeUndefined();
  expect(feed.ageOfSigmar.lists.length).toBeGreaterThan(0);
  expect(feed.about.routes.length).toBe(API_ROUTES.length);
  const names = feed.ageOfSigmar.players.map((p: { name: string }) => p.name);
  expect(names).toEqual([...names].sort((a: string, b: string) => a.localeCompare(b)));
});

test("one game matches its page, and stays in its own game", async ({ request, page }) => {
  const { games } = await (await request.get("/api/v1/aos/games")).json();
  const game = games.find((g: { gameNumber: number | null; seats: { score: number | null }[] }) => g.gameNumber !== null && g.seats.every((s) => s.score !== null));
  const one = await (await request.get(`/api/v1/aos/games/${game.id}`)).json();
  expect(one.game.id).toBe(game.id);
  for (const list of one.lists) expect(one.game.seats.map((s: { listId: number }) => s.listId)).toContain(list.id);

  await page.goto(new URL(game.url).pathname);
  for (const seat of game.seats) await expect(page.getByTestId(`seat-${seat.player}`)).toContainText(String(seat.score));

  expect((await request.get(`/api/v1/spearhead/games/${game.id}`)).status()).toBe(404);
  expect((await request.get("/api/v1/chess/games")).status()).toBe(404);
  expect((await request.get("/api/v1/spearhead/lists")).status()).toBe(404);
  expect((await request.get("/api/v1/aos/games/999999")).status()).toBe(404);
});

test("llms.txt explains every route, and the site links to it", async ({ request, page }) => {
  const response = await request.get("/llms.txt");
  expect(response.headers()["content-type"]).toContain("text/plain");
  const text = await response.text();
  for (const route of API_ROUTES) expect(text).toContain(route.path);
  for (const path of ["/api/v1/aos/players", "/api/v1/aos/factions", "/api/v1/spearhead/players", "/api/v1/aos/lists", "/api/v1/upcoming"]) {
    expect((await request.get(path)).ok(), path).toBe(true);
  }
  await page.goto("/aos");
  await expect(page.getByRole("contentinfo").getByRole("link", { name: "Data API" })).toHaveAttribute("href", "/llms.txt");
});
