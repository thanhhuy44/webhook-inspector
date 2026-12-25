import { describe, expect, it } from "vitest";

import { formatBytes, formatDuration, formatTimestamp } from "@/lib/format";

describe("display formatting", () => {
  it("formatting bytes uses binary units", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1024)).toBe("1.0 KB");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(1024 * 1024)).toBe("1.00 MB");
  });

  it("formats timestamps as deterministic UTC strings", () => {
    expect(formatTimestamp("2026-12-24T12:34:56.000Z")).toBe(
      "2026-12-24 12:34:56 UTC",
    );
    expect(formatTimestamp("invalid-date")).toBe("invalid-date");
  });

  it("formats missing and recorded durations", () => {
    expect(formatDuration(null)).toBe("Not recorded");
    expect(formatDuration(0)).toBe("0 ms");
    expect(formatDuration(42)).toBe("42 ms");
  });
});
