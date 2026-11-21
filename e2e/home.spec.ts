import { expect, test } from "@playwright/test";

const SITE_NAME = "South Gloucestershire Age of Sigmar League";

test("home page shows the site name in the title and header", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page).toHaveTitle(SITE_NAME);
  await expect(page.getByRole("banner")).toContainText(SITE_NAME);
});
