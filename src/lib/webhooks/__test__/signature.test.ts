// @vitest-environment node
import { timingSafeEqual } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { signPayload, verifySignature } from "@/lib/webhooks/signature";

vi.mock(import("node:crypto"), async (importOriginal) => {
  const original = await importOriginal();
  return {
    ...original,
    timingSafeEqual: vi.fn(original.timingSafeEqual),
  };
});

// RFC 4231 §4.3 test case 2, independently published expected digest.
const vectorBody = Buffer.from("what do ya want for nothing?", "utf8");
const vectorHeader =
  "sha256=5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843";

describe("webhook HMAC signatures", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("matches the RFC 4231 HMAC-SHA256 test vector", () => {
    expect(signPayload("Jefe", vectorBody)).toBe(vectorHeader);
  });

  it("accepts the published signature using equal-length constant-time comparison", () => {
    expect(verifySignature("Jefe", vectorBody, vectorHeader)).toBe("valid");
    expect(timingSafeEqual).toHaveBeenCalledOnce();
    const [expected, received] = vi.mocked(timingSafeEqual).mock.calls[0];
    expect(expected.byteLength).toBe(32);
    expect(received.byteLength).toBe(32);
  });

  it("accepts case-insensitive hex and algorithm prefix", () => {
    expect(
      verifySignature("Jefe", vectorBody, vectorHeader.toUpperCase()),
    ).toBe("valid");
  });

  it("rejects a mismatched digest through the same constant-time comparison", () => {
    expect(
      verifySignature("Jefe", vectorBody, `sha256=${"0".repeat(64)}`),
    ).toBe("invalid");
    expect(timingSafeEqual).toHaveBeenCalledOnce();
  });

  it.each([null, undefined])(
    "treats an absent header (%s) as missing",
    (header) => {
      expect(verifySignature("Jefe", vectorBody, header)).toBe("missing");
      expect(timingSafeEqual).not.toHaveBeenCalled();
    },
  );

  it.each([
    "",
    "sha256=",
    `sha1=${"a".repeat(64)}`,
    `sha256=${"a".repeat(63)}`,
    `sha256=${"a".repeat(65)}`,
    `sha256=${"g".repeat(64)}`,
    ` ${vectorHeader}`,
    `${vectorHeader} `,
    `${vectorHeader}\n`,
    `${vectorHeader}\r\n`,
    `${vectorHeader}, ${vectorHeader}`,
  ])(
    "rejects malformed signature syntax without unsafe comparisons: %j",
    (header) => {
      expect(verifySignature("Jefe", vectorBody, header)).toBe("invalid");
      expect(timingSafeEqual).not.toHaveBeenCalled();
    },
  );

  it("signs exact binary bytes rather than a UTF-8 re-encoding", () => {
    const binary = Buffer.from([0x00, 0xff, 0xc3, 0x28, 0x0a]);
    const reencoded = Buffer.from(binary.toString("utf8"), "utf8");
    const signature = signPayload("binary-secret", binary);

    expect(verifySignature("binary-secret", binary, signature)).toBe("valid");
    expect(verifySignature("binary-secret", reencoded, signature)).toBe(
      "invalid",
    );
  });

  it("preserves whitespace and line endings in JSON bodies", () => {
    const raw = Buffer.from('{\r\n  "event": "ping"\r\n}\n');
    const normalized = Buffer.from('{"event":"ping"}');
    const signature = signPayload("json-secret", raw);

    expect(verifySignature("json-secret", normalized, signature)).toBe(
      "invalid",
    );
  });

  it("uses the current secret rather than accepting an old signing key", () => {
    const signature = signPayload("old-secret", vectorBody);

    expect(verifySignature("new-secret", vectorBody, signature)).toBe(
      "invalid",
    );
  });
});
