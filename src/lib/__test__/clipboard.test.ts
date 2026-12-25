import { afterEach, describe, expect, it, vi } from "vitest";

import { copyToClipboard } from "@/lib/clipboard";

describe("clipboard helper", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("copies text through the Clipboard API", async () => {
    const writeText = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });

    expect(await copyToClipboard("secret-value")).toBe(true);
    expect(writeText).toHaveBeenCalledWith("secret-value");
  });

  it("reports failure when the Clipboard API is unavailable", async () => {
    vi.stubGlobal("navigator", {});

    expect(await copyToClipboard("secret-value")).toBe(false);
  });

  it("reports failure when clipboard permission is rejected", async () => {
    const writeText = vi
      .fn<() => Promise<void>>()
      .mockRejectedValue(new Error("Permission denied"));
    vi.stubGlobal("navigator", { clipboard: { writeText } });

    expect(await copyToClipboard("secret-value")).toBe(false);
  });
});
