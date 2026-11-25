import { expect, test } from "@playwright/test";
import { ADMIN_PASSWORD, signIn } from "./helpers";

// Changing the password signs out every other session, including the shared
// one the other tests reuse, so this file is named to run after them.

const NEW_PASSWORD = "a brand new admin password";

test("an admin changes the password, which signs out other devices", { tag: "@mutates" }, async ({ page, browser }) => {
  await signIn(page);
  await page.goto("/admin");
  const form = page.getByTestId("password-form");
  const change = form.getByRole("button", { name: "Change password" });

  // The two new passwords must match before the button works.
  await form.getByLabel("Current password").fill(ADMIN_PASSWORD);
  await form.getByLabel("New password", { exact: true }).fill(NEW_PASSWORD);
  await form.getByLabel("New password again").fill(`${NEW_PASSWORD}!`);
  await expect(page.getByTestId("password-mismatch")).toBeVisible();
  await expect(change).toBeDisabled();

  // A wrong current password is refused.
  await form.getByLabel("Current password").fill("not the password");
  await form.getByLabel("New password again").fill(NEW_PASSWORD);
  await expect(change).toBeEnabled();
  page.once("dialog", (dialog) => dialog.accept());
  await change.click();
  await expect(page.getByTestId("password-message")).toHaveText("The current password isn't right.");

  // Declining the confirmation changes nothing.
  await form.getByLabel("Current password").fill(ADMIN_PASSWORD);
  await form.getByLabel("New password", { exact: true }).fill(NEW_PASSWORD);
  await form.getByLabel("New password again").fill(NEW_PASSWORD);
  page.once("dialog", (dialog) => dialog.dismiss());
  await change.click();
  await expect(page).toHaveURL(/\/admin(\?password=.*)?$/);
  await expect(page.getByTestId("password-message")).not.toHaveText(/changed/);

  // Confirmed: this device stays signed in.
  page.once("dialog", (dialog) => dialog.accept());
  await change.click();
  await expect(page.getByTestId("password-message")).toHaveText("Password changed. Other devices have been signed out.");
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();

  // Another device with an old session is signed out, and only the new password works.
  const other = await (await browser.newContext()).newPage();
  await signIn(other);
  await other.goto("/admin");
  await expect(other.getByLabel("Password")).toBeVisible();
  await other.getByLabel("Password").fill(ADMIN_PASSWORD);
  await other.getByRole("button", { name: "Sign in" }).click();
  await expect(other.getByRole("alert").filter({ hasText: "didn't work" })).toBeVisible();
  await other.getByLabel("Password").fill(NEW_PASSWORD);
  await other.getByRole("button", { name: "Sign in" }).click();
  await expect(other.getByRole("button", { name: "Sign out" })).toBeVisible();
});
