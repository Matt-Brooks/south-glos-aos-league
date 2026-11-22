import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";

export const AUTH_FILE = ".e2e-auth.json";
export const ADMIN_PASSWORD = "e2e-password";

/** Signs in through the form. Use only in tests about login itself. */
export async function signInWithForm(page: Page) {
  await page.goto("/admin");
  await page.getByLabel("Password").fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
}

/** Reuses the session from the setup project, so tests don't hit the login limit. */
export async function signIn(page: Page) {
  const { cookies } = JSON.parse(readFileSync(AUTH_FILE, "utf8"));
  await page.context().addCookies(cookies);
}
