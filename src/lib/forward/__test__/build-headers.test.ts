import { describe, expect, it } from "vitest";

import { buildForwardHeaders } from "@/lib/forward/build-headers";

const originalHeaders: Record<string, string> = {
  Host: "ingest.local",
  "Content-Length": "27",
  Connection: "keep-alive",
  "Keep-Alive": "timeout=5",
  "Transfer-Encoding": "chunked",
  TE: "trailers",
  Trailer: "X-Checksum",
  Upgrade: "h2c",
  "Proxy-Authorization": "Basic abc",
  "Proxy-Connection": "keep-alive",
  Expect: "100-continue",
  "User-Agent": "original-client/1.0",
  "x-webhook-id": "spoofed-id",
  "X-Webhook-Attempt": "99",
  "x-webhook-replay": "true",
  "Content-Type": "application/json",
  "X-Webhook-Signature": "sha256=original-signature",
  "X-Custom": "first, second",
};

describe("forward header construction", () => {
  it("removes hop-by-hop and request-specific headers and adds forwarding metadata", () => {
    const headers = buildForwardHeaders(originalHeaders, {
      deliveryId: "delivery-123",
      attemptNumber: 2,
      replay: true,
    });

    expect(headers).toEqual({
      "content-type": "application/json",
      "x-webhook-signature": "sha256=original-signature",
      "x-custom": "first, second",
      "user-agent": "webhook-inspector/1.0",
      "x-webhook-id": "delivery-123",
      "x-webhook-attempt": "2",
      "x-webhook-replay": "true",
    });
  });

  it("marks non-replay attempts explicitly false", () => {
    const headers = buildForwardHeaders(
      {},
      {
        deliveryId: "delivery-456",
        attemptNumber: 1,
        replay: false,
      },
    );

    expect(headers).toEqual({
      "user-agent": "webhook-inspector/1.0",
      "x-webhook-id": "delivery-456",
      "x-webhook-attempt": "1",
      "x-webhook-replay": "false",
    });
  });

  it("does not mutate the stored delivery headers", () => {
    const before = { ...originalHeaders };

    buildForwardHeaders(originalHeaders, {
      deliveryId: "delivery-789",
      attemptNumber: 1,
      replay: false,
    });

    expect(originalHeaders).toEqual(before);
  });

  it("keeps unrelated original headers unchanged", () => {
    const headers = buildForwardHeaders(
      {
        Authorization: "Bearer original-token",
        "X-Idempotency-Key": "event-42",
      },
      {
        deliveryId: "delivery-000",
        attemptNumber: 1,
        replay: false,
      },
    );

    expect(headers.authorization).toBe("Bearer original-token");
    expect(headers["x-idempotency-key"]).toBe("event-42");
  });
});
