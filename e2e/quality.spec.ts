import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const VIEWPORTS = [
  { name: "phone", width: 380, height: 800 },
  { name: "desktop", width: 1280, height: 800 },
];
const SCHEMES = ["light", "dark"] as const;

const PUBLIC_ROUTES = [
  "/",
  "/games",
  "/games/12",
  "/games/16",
  "/games/21",
  "/stats",
  "/stats?mode=spearhead",
  "/head-to-head",
  "/armies",
  "/insights",
  "/needs-attention",
  "/season",
  "/season?year=2025-26",
  "/plan-roller",
  "/next-matchup?factions=1",
  "/players/Matt",
  "/players/Ben?mode=spearhead",
  "/factions/Skaven",
  "/lists/1",
  "/share/12",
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
];

async function signIn(page: Page) {
  await page.goto("/admin");
  await page.getByLabel("Password").fill("e2e-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
}

async function check(page: Page, path: string) {
  const response = await page.goto(path);
  expect.soft(response?.status(), `${path} status`).toBe(path === "/this-page-does-not-exist" ? 404 : 200);
  await page.waitForLoadState("networkidle");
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

test("the theme toggle persists and applies before first paint", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveClass(/light/);
  await expect(async () => {
    await page.getByLabel("Colour theme").selectOption("dark");
    await expect(page.locator("html")).toHaveClass(/dark/, { timeout: 500 });
  }).toPass();
  await page.goto("/stats");
  await expect(page.locator("html")).toHaveClass(/dark/);
  const background = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(background).toBe("rgb(10, 10, 10)");
  await page.getByLabel("Colour theme").selectOption("light");
  await expect(page.locator("html")).toHaveClass(/light/);
});

test("keyboard users can skip the navigation and reach scrolling tables", async ({ page }) => {
  await page.goto("/stats");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#content$/);
  await expect(page.getByTestId("league-table")).toHaveAttribute("tabindex", "0");
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Stats" })).toHaveAttribute("aria-current", "page");
});

test("sticky first columns stay put when a table scrolls on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 380, height: 800 });
  await page.goto("/stats");
  const table = page.getByTestId("league-table");
  const name = table.getByRole("rowheader").first();
  const before = (await name.boundingBox())!.x;
  await table.evaluate((el) => { el.scrollLeft = 200; });
  await expect.poll(() => table.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  expect(Math.abs((await name.boundingBox())!.x - before)).toBeLessThanOrEqual(1);
});

test("the friendly 404 offers a way back", async ({ page }) => {
  const response = await page.goto("/games/999999");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Lost in the Mortal Realms" })).toBeVisible();
  await page.getByRole("link", { name: "All games" }).click();
  await expect(page).toHaveURL(/\/games$/);
});

test("the nightly backup route refuses requests without the secret", async ({ request }) => {
  expect((await request.get("/api/cron/backup")).status()).toBe(401);
  const forged = await request.get("/api/cron/backup", { headers: { authorization: "Bearer wrong" } });
  expect(forged.status()).toBe(401);
});

test("usage tables show the win rate on a phone without scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 380, height: 800 });
  await page.goto("/stats");
  for (const id of ["plan-usage", "card-usage"]) {
    const table = page.getByTestId(id);
    await expect(table).toBeVisible();
    const hidden = await table.evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(hidden, id).toBeLessThanOrEqual(0);
  }
});
