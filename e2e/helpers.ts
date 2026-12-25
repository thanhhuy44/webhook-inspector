import { expect, type Page } from "@playwright/test";

import { e2eDemoEmail, e2eDemoPassword } from "./config";

export const loginAsDemo = async (page: Page): Promise<void> => {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(e2eDemoEmail);
  await page.getByLabel("Password", { exact: true }).fill(e2eDemoPassword);
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  await expect(page).toHaveURL(/\/endpoints(?:\?|$)/);
};

export const openDemoEndpoint = async (page: Page): Promise<void> => {
  await page.getByRole("link", { name: "Demo endpoint", exact: true }).click();
  await expect(page).toHaveURL(/\/endpoints\/[0-9a-f-]{36}(?:\?.*)?$/);
  await expect(
    page.getByRole("heading", { name: "Demo endpoint", level: 1 }),
  ).toBeVisible();
};
