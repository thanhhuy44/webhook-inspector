import { expect, test } from "@playwright/test";

import { loginAsDemo, openDemoEndpoint } from "./helpers";

test("inspect: filters valid signatures and shows the permanent 404 error", async ({
  page,
}) => {
  await loginAsDemo(page);
  await openDemoEndpoint(page);

  await expect(page.getByRole("table", { name: "Deliveries" })).toBeVisible();
  await page.getByLabel("Signature status").selectOption("valid");
  await expect(page).toHaveURL(/signatureStatus=valid/);

  const rows = page.locator('table[aria-label="Deliveries"] tbody tr');
  await expect(rows).toHaveCount(7);
  await expect(rows.filter({ hasText: "Invalid" })).toHaveCount(0);
  await expect(rows.filter({ hasText: "Missing" })).toHaveCount(0);

  const failedRow = rows
    .filter({ hasText: "Failed" })
    .filter({ hasText: "HTTP 404" });
  await expect(failedRow).toHaveCount(1);
  await failedRow.getByRole("link", { name: /Open delivery/ }).click();
  await expect(page).toHaveURL(/\/deliveries\/[0-9a-f-]{36}(?:\?.*)?$/);
  const summary = page.locator('section[aria-labelledby="delivery-heading"]');
  await expect(summary.getByText("Valid", { exact: true })).toBeVisible();

  await page.getByRole("tab", { name: /Attempts/ }).click();
  const attempts = page.getByRole("list", { name: "Forwarding attempts" });
  await expect(
    attempts.getByRole("heading", { name: "Attempt #1" }),
  ).toBeVisible();
  await expect(attempts).toContainText("http_404");
  await expect(attempts).toContainText("404");
});
