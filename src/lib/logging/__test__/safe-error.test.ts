// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

import { logOpenApiError, safeErrorLabel } from "@/lib/logging/safe-error";

describe("safe API error logging", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("logs only a sanitized name and code without messages or bound parameters", () => {
    const log = vi.spyOn(console, "error").mockImplementation((): void => {});
    const error = Object.assign(
      new Error(
        "Failed query: select * from endpoints where secret = $1\nparams: whsec_supersecret",
      ),
      { name: "DrizzleQueryError", code: "22P02" },
    );

    logOpenApiError(error);

    expect(log).toHaveBeenCalledOnce();
    const output = log.mock.calls.flat().join(" ");
    expect(output).toContain("DrizzleQueryError");
    expect(output).toContain("22P02");
    expect(output).not.toContain("whsec_supersecret");
    expect(output).not.toContain("Failed query");
  });

  it("never serializes arbitrary names, codes, or unknown values", () => {
    expect(safeErrorLabel(new Error("secret token"))).toBe("Error");
    expect(safeErrorLabel({ name: "Bad\nName with secret", code: "x y" })).toBe(
      "Error",
    );
    expect(safeErrorLabel({ name: "ORPCError", code: "BAD_REQUEST" })).toBe(
      "ORPCError (BAD_REQUEST)",
    );
    expect(safeErrorLabel({ message: "secret token" })).toBe("Error");
    expect(safeErrorLabel("whsec_supersecret")).toBe("Error");
  });
});
