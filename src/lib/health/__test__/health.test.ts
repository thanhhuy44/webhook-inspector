import { beforeEach, describe, expect, it, vi } from "vitest";

import { getHealth } from "@/lib/health";

const { execute } = vi.hoisted(() => ({
  execute: vi.fn<() => Promise<unknown>>(),
}));

vi.mock("@/db", () => ({ db: { execute } }));

describe("health check", () => {
  beforeEach(() => {
    execute.mockReset();
  });

  it("reports healthy only after the database query succeeds", async () => {
    execute.mockResolvedValue({ rows: [{ "?column?": 1 }] });

    const response = await getHealth();

    expect(execute).toHaveBeenCalledOnce();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("reports an unavailable database without exposing connection details", async () => {
    execute.mockRejectedValue(new Error("database password must stay private"));

    const response = await getHealth();

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ ok: false });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});
