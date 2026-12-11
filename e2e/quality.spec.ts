import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./helpers";

const VIEWPORTS = [
  { name: "phone", width: 380, height: 800 },
  { name: "desktop", width: 1280, height: 800 },
];
const SCHEMES = ["light", "dark"] as const;

const PUBLIC_ROUTES = [
  "/",
  "/aos/games",
  "/aos/games/12",
  "/aos/games/16",
  "/aos/games/21",
  "/aos/players",
  "/aos/factions",
  "/aos/lists",
  "/aos/units",
  "/spearhead/players",
  "/aos/head-to-head",
  "/aos/armies",
  "/aos/insights",
  "/aos/season",
  "/aos/season?year=2025-26",
  "/aos/wrapped",
  "/aos/wrapped/Matt?year=2025-26",
  "/aos/plan-roller",
  "/aos/next-matchup?factions=1",
  "/aos/players/Matt",
  "/spearhead/players/Ben",
  "/aos/factions/Skaven",
  "/aos/lists/1",
  "/aos/share/12",
  "/aos/upcoming/new",
  "/this-page-does-not-exist",
];
const ADMIN_ROUTES = [
  "/admin",
  "/admin/games",
  "/admin/games/new",
  "/admin/games/12",
  "/admin/lists",
  "/admin/lists/1",
  "/admin/audit",
  "/aos/needs-attention",
  "/spearhead/needs-attention",
];

async function check(page: Page, path: string) {
  const response = await page.goto(path);
  expect.soft(response?.status(), `${path} status`).toBe(path === "/this-page-does-not-exist" ? 404 : 200);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect.soft(overflow, `${path} overflows sideways`).toBeLessThanOrEqual(0);
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect
    .soft(
      violations.map((v) => `${v.id} (${v.nodes.length}): ${v.nodes[0]?.target.join(" ")}`),
      `${path} accessibility`,
    )
    .toEqual([]);
}

for (const viewport of VIEWPORTS) {
  for (const colorScheme of SCHEMES) {
    test.describe(`${viewport.name} ${colorScheme}`, () => {
      test.use({ viewport: { width: viewport.width, height: viewport.height }, colorScheme });

      test("public pages fit and pass accessibility checks", async ({ page }) => {
        test.setTimeout(240_000);
        for (const path of PUBLIC_ROUTES) await check(page, path);
      });

      test("admin pages fit and pass accessibility checks", async ({ page }) => {
        test.setTimeout(120_000);
        await signIn(page);
        for (const path of ADMIN_ROUTES) await check(page, path);
      });
    });
  }
}

for (const colorScheme of SCHEMES) {
  test(`the site has one look when the system prefers ${colorScheme}`, async ({ browser }) => {
    const context = await browser.newContext({ colorScheme });
    const page = await context.newPage();
    await page.goto("/aos/insights");
    await expect(page.getByLabel("Colour theme")).toHaveCount(0);
    const background = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(background).toBe("rgb(19, 17, 20)");
    await context.close();
  });
}

test("keyboard users can skip the navigation and reach scrolling tables", async ({ page }) => {
  await page.goto("/aos/players");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#content$/);
  await expect(page.getByTestId("players-table")).toHaveAttribute("tabindex", "0");
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Players" })).toHaveAttribute("aria-current", "page");
});

test("sticky first columns stay put when a table scrolls on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 380, height: 800 });
  await page.goto("/aos/players");
  const table = page.getByTestId("players-table");
  const name = table.getByRole("rowheader").first();
  const before = (await name.boundingBox())!.x;
  await table.evaluate((el) => { el.scrollLeft = 200; });
  await expect.poll(() => table.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  expect(Math.abs((await name.boundingBox())!.x - before)).toBeLessThanOrEqual(1);
});

test("the friendly 404 offers a way back", async ({ page }) => {
  const response = await page.goto("/aos/games/999999");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Game not found" })).toBeVisible();
  await page.getByRole("link", { name: "All games" }).click();
  await expect(page).toHaveURL(/\/aos\/games$/);
});

test("each kind of missing page says what's missing", async ({ page }) => {
  const cases: [string, string][] = [
    ["/aos/not-a-page", "Lost in the Mortal Realms"],
    ["/aos/players/Nobody%20Here", "Player not found"],
    ["/spearhead/games/999999", "Game not found"],
    ["/aos/lists/999999", "List not found"],
    ["/aos/upcoming/999999", "Planned game not found"],
  ];
  for (const [path, heading] of cases) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(404);
    await expect(page.getByRole("heading", { name: heading }), path).toBeVisible();
  }
});

test("the nightly backup route refuses requests without the secret", async ({ request }) => {
  expect((await request.get("/api/cron/backup")).status()).toBe(401);
  const forged = await request.get("/api/cron/backup", { headers: { authorization: "Bearer wrong" } });
  expect(forged.status()).toBe(401);
});

test("usage tables show the win rate on a phone without scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 380, height: 800 });
  await page.goto("/aos/insights");
  for (const id of ["plan-usage", "card-usage"]) {
    const table = page.getByTestId(id);
    await expect(table).toBeVisible();
    const hidden = await table.evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(hidden, id).toBeLessThanOrEqual(0);
  }
});
