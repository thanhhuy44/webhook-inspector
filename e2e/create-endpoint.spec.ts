import { expect, test } from "@playwright/test";
import { createHmac } from "node:crypto";

import { loginAsDemo } from "./helpers";

test("create endpoint: signed ingest, protocol limits and inspection", async ({
  page,
  request,
}) => {
  await loginAsDemo(page);
  const name = `E2E webhook ${Date.now()}`;
  await page.getByRole("button", { name: "New endpoint", exact: true }).click();
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page
    .getByRole("button", { name: "Create endpoint", exact: true })
    .click();

  await expect(page).toHaveURL(/\/endpoints\/[0-9a-f-]{36}(?:\?.*)?$/);
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  await expect(
    page.getByText("No deliveries yet.", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Not forwarding to a downstream URL.", { exact: true }),
  ).toBeVisible();

  const ingestCode = page
    .locator("code")
    .filter({ hasText: /^\/hooks\/[A-Za-z0-9]{24}$/ });
  await expect(ingestCode).toBeVisible();
  const ingestPath = (await ingestCode.textContent())?.trim();
  expect(ingestPath).toMatch(/^\/hooks\/[A-Za-z0-9]{24}$/);
  if (!ingestPath) {
    throw new Error("Ingest path was not rendered");
  }

  const methodNotAllowed = await request.get(ingestPath);
  expect(methodNotAllowed.status()).toBe(405);
  expect(methodNotAllowed.headers()["allow"]).toBe("POST");
  expect(await methodNotAllowed.json()).toMatchObject({
    error: { code: "method_not_allowed" },
  });

  const missingEndpoint = await request.post(`/hooks/${"z".repeat(24)}`, {
    data: "missing endpoint",
  });
  expect(missingEndpoint.status()).toBe(404);
  expect(await missingEndpoint.json()).toMatchObject({
    error: { code: "endpoint_not_found" },
  });

  const oversizedHeaders = await request.post(ingestPath, {
    headers: { "x-oversized": "a".repeat(33000) },
    data: "header check",
  });
  expect(oversizedHeaders.status()).toBe(431);
  expect(await oversizedHeaders.json()).toMatchObject({
    error: { code: "headers_too_large" },
  });

  const wideHeaders = await request.post(ingestPath, {
    headers: { "content-type": "text/plain", "x-wide": "b".repeat(20000) },
    data: "wide headers accepted",
  });
  expect(wideHeaders.status()).toBe(202);

  const oversizedBody = await request.post(ingestPath, {
    headers: { "content-type": "text/plain" },
    data: "c".repeat(1048577),
  });
  expect(oversizedBody.status()).toBe(413);
  expect(await oversizedBody.json()).toMatchObject({
    error: { code: "payload_too_large" },
  });

  await page
    .getByRole("button", { name: "Reveal secret", exact: true })
    .click();
  const secretCode = page
    .locator("code")
    .filter({ hasText: /^whsec_[A-Za-z0-9_-]{43}$/ });
  await expect(secretCode).toBeVisible();
  const secret = (await secretCode.textContent())?.trim();
  expect(secret).toMatch(/^whsec_[A-Za-z0-9_-]{43}$/);
  if (!secret) {
    throw new Error("Signing secret was not rendered");
  }

  const rawBody = JSON.stringify({
    event: "e2e.created",
    id: "evt_e2e_1001",
    amount: 4200,
  });
  const signature = `sha256=${createHmac("sha256", secret).update(rawBody, "utf8").digest("hex")}`;
  const accepted = await request.post(ingestPath, {
    headers: {
      "content-type": "application/json",
      "x-webhook-signature": signature,
      "x-e2e-marker": "visible",
    },
    data: rawBody,
  });
  expect(accepted.status()).toBe(202);
  const { id } = (await accepted.json()) as { id: string };
  expect(id).toMatch(
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
  );

  const inspect = page.getByRole("link", {
    name: `Open delivery ${id.slice(0, 8)}`,
  });
  await expect(inspect).toBeVisible({ timeout: 8000 });
  await inspect.click();
  await expect(page).toHaveURL(new RegExp(`/deliveries/${id}(?:\\?.*)?$`));
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    id.slice(0, 8),
  );
  const summary = page.locator('section[aria-labelledby="delivery-heading"]');
  await expect(summary.getByText("Valid", { exact: true })).toBeVisible();
  await expect(page.getByText("JSON", { exact: true })).toBeVisible();
  await expect(page.locator("pre code").first()).toContainText(
    '"event": "e2e.created"',
  );

  await page.getByRole("tab", { name: "Headers", exact: true }).click();
  const headersTable = page.getByRole("table", { name: "Request headers" });
  await expect(headersTable).toContainText("x-e2e-marker");
  await expect(headersTable).toContainText("visible");
  await expect(headersTable).toContainText("x-webhook-signature");
  await expect(page.locator("body")).not.toContainText(secret);

  await page.getByRole("tab", { name: /Attempts/ }).click();
  await expect(
    page.getByText("No forwarding attempts yet.", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Replay delivery" }),
  ).toBeDisabled();
  await expect(
    page.getByText("Set a forward URL before replaying deliveries."),
  ).toBeVisible();

  for (const width of [1440, 375]) {
    await page.setViewportSize({ width, height: 900 });
    const layout = await page.evaluate(() => ({
      viewport: window.innerWidth,
      document: document.documentElement.scrollWidth,
    }));
    expect(layout.document).toBe(layout.viewport);
  }
});
