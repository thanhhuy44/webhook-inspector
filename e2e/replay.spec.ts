import { expect, test } from "@playwright/test";

import { loginAsDemo, openDemoEndpoint } from "./helpers";

test("replay: queues a new attempt and succeeds against the demo receiver", async ({
  page,
}) => {
  await loginAsDemo(page);
  await openDemoEndpoint(page);

  const table = page.getByRole("table", { name: "Deliveries" });
  await expect(table).toBeVisible();
  const succeededRow = table
    .locator("tbody tr")
    .filter({ hasText: "Succeeded" })
    .first();
  await expect(succeededRow).toBeVisible();
  await succeededRow.getByRole("link", { name: /Open delivery/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Delivery",
  );

  await page.getByRole("tab", { name: /Attempts/ }).click();
  const attempts = page.getByRole("list", { name: "Forwarding attempts" });
  const items = attempts.getByRole("listitem");
  const before = await items.count();
  const replay = page.getByRole("button", { name: "Replay delivery" });
  await expect(replay).toBeEnabled();
  await replay.click();

  await expect(items).toHaveCount(before + 1, { timeout: 15000 });
  const newAttempt = items.last();
  await expect(newAttempt).toContainText("Replay");
  await expect(newAttempt).toContainText("Succeeded", { timeout: 15000 });
  await expect(newAttempt.getByText("200", { exact: true })).toBeVisible();
  await expect(newAttempt.getByText("Response snippet")).toBeVisible();
});
