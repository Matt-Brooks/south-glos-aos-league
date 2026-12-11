import { expect, test } from "@playwright/test";

const PNG = "image/png";

test("pages link the logo icons, manifest and share image, and each one serves", async ({ page, request }) => {
  await page.goto("/aos");
  await expect(page.locator("header svg").first()).toBeVisible();

  const icon = await page.locator('link[rel="icon"][type="image/svg+xml"]').getAttribute("href");
  const apple = await page.locator('link[rel="apple-touch-icon"]').getAttribute("href");
  const manifestHref = await page.locator('link[rel="manifest"]').getAttribute("href");
  const og = await page.locator('meta[property="og:image"]').first().getAttribute("content");
  expect(icon && apple && manifestHref && og).toBeTruthy();

  const svg = await request.get(icon!);
  expect(svg.ok()).toBe(true);
  expect(await svg.text()).toContain("<svg");
  for (const href of [apple!, new URL(og!).pathname + new URL(og!).search]) {
    const response = await request.get(href);
    expect(response.ok(), href).toBe(true);
    expect(response.headers()["content-type"]).toBe(PNG);
  }

  const manifest = await (await request.get(manifestHref!)).json();
  expect(manifest.short_name).toBe("South Glos AoS");
  for (const { src, type } of manifest.icons as { src: string; type: string }[]) {
    const response = await request.get(src);
    expect(response.ok(), src).toBe(true);
    expect(response.headers()["content-type"]).toBe(type);
  }
  expect((await request.get("/app-icon/100")).status()).toBe(404);
});

test("game pages keep the share image", async ({ page }) => {
  await page.goto("/aos/games");
  await expect(page.locator('meta[property="og:image"]').first()).toHaveAttribute("content", /opengraph-image/);
});
