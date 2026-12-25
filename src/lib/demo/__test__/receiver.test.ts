// @vitest-environment node
import { describe, expect, it } from "vitest";

import { handleDemoReceiver } from "@/lib/demo/receiver";

describe("demo receiver handler", () => {
  it("answers GET with an empty captured body and no writes", async () => {
    const request = new Request("http://localhost:3001/demo/receiver");
    const response = await handleDemoReceiver(request);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(await response.json()).toEqual({
      ok: true,
      method: "GET",
      receivedAt: expect.stringMatching(
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
      ),
      contentType: null,
      bodySize: 0,
      body: "",
      headerCount: 0,
    });
  });

  it("parses valid JSON bodies and reports request metadata", async () => {
    const request = new Request("http://localhost:3001/demo/receiver", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-custom": "demo",
      },
      body: '{"event":"order.created","id":"ord_1001"}',
    });
    const response = await handleDemoReceiver(request);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      method: "POST",
      receivedAt: expect.stringMatching(
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
      ),
      contentType: "application/json",
      bodySize: 41,
      body: { event: "order.created", id: "ord_1001" },
      headerCount: 2,
    });
  });

  it("returns the first 2000 characters for non-JSON payloads", async () => {
    const text = "x".repeat(2500);
    const request = new Request("http://localhost:3001/demo/receiver", {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: text,
    });
    const response = await handleDemoReceiver(request);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      method: "POST",
      receivedAt: expect.stringMatching(
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
      ),
      contentType: "text/plain",
      bodySize: 2500,
      body: "x".repeat(2000),
      headerCount: 1,
    });
  });

  it("closes an oversized upload only after returning the 413 response", async () => {
    const response = await handleDemoReceiver(
      new Request("http://localhost/demo/receiver", {
        method: "POST",
        headers: { "content-length": "1048577" },
        body: "small",
      }),
    );
    expect(response.status).toBe(413);
    expect(response.headers.get("connection")).toBe("close");
    expect(await response.json()).toMatchObject({
      error: { code: "payload_too_large" },
    });
  });
});
