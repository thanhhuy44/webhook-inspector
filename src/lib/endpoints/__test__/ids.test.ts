// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  generateSecret,
  generateSlug,
  nextAttemptNumber,
  rotateSecret,
} from "@/lib/endpoints/ids";

describe("endpoint identifiers", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("generates distinct 24-character base62 slugs", () => {
    const slugs = Array.from({ length: 20 }, generateSlug);

    for (const slug of slugs) {
      expect(slug).toMatch(/^[A-Za-z0-9]{24}$/);
    }
    expect(new Set(slugs).size).toBe(20);
  });

  it("retains 32 random bytes after the whsec_ prefix", () => {
    const secret = generateSecret();

    expect(secret).toMatch(/^whsec_[A-Za-z0-9_-]{43}$/);
    expect(secret).toHaveLength(49);
    expect(Buffer.from(secret.slice(6), "base64url")).toHaveLength(32);
  });

  it("rotates to a different secret with the same required format", () => {
    const original = generateSecret();
    const rotated = rotateSecret(original);

    expect(rotated).not.toBe(original);
    expect(rotated).toMatch(/^whsec_[A-Za-z0-9_-]{43}$/);
  });

  it("never logs generated or rotated secrets", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    rotateSecret(generateSecret());
    generateSlug();

    expect(log).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });

  it.each([
    [null, 1],
    [0, 1],
    [1, 2],
    [42, 43],
  ])("numbers the attempt after %s as %s", (latest, expected) => {
    expect(nextAttemptNumber(latest)).toBe(expected);
  });

  it.each([-1, 1.5, Infinity, NaN, 2147483647])(
    "rejects invalid or exhausted attempt numbers: %s",
    (latest: number) => {
      expect(() => nextAttemptNumber(latest)).toThrow(RangeError);
    },
  );
});
