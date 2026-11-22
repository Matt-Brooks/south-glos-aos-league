import { test as setup } from "@playwright/test";
import { AUTH_FILE, signInWithForm } from "./helpers";

setup("sign in once for the admin tests", async ({ page }) => {
  await signInWithForm(page);
  await page.context().storageState({ path: AUTH_FILE });
});
