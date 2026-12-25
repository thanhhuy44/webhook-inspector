// @vitest-environment node
import { Readable } from "node:stream";
import { describe, expect, it } from "vitest";

import { cancelBody, readBoundedBody } from "@/lib/http/bounded-body";

const nodeRequest = (source: Readable, headers: HeadersInit = {}): Request => {
  const request = new Request("http://localhost/hook", {
    method: "POST",
    headers,
  });
  Object.defineProperty(request, "runtime", {
    value: { name: "node", node: { req: source } },
  });
  Object.defineProperty(request, "body", {
    get: (): never => {
      throw new Error("Node input must not enter the Web stream bridge");
    },
  });
  return request;
};

describe("bounded Node request body", () => {
  it("reads native byte chunks exactly without invoking the Web stream bridge", async () => {
    const source = Readable.from([
      Buffer.from([0, 255, 195]),
      Buffer.from([40, 10]),
    ]);
    const result = await readBoundedBody(nodeRequest(source), 5);
    expect(result).toEqual({
      ok: true,
      bytes: Buffer.from([0, 255, 195, 40, 10]),
    });
  });

  it("stops an oversized native stream without destroying the response socket", async () => {
    const source = Readable.from([
      Buffer.alloc(3),
      Buffer.alloc(3),
      Buffer.alloc(3),
    ]);
    try {
      expect(await readBoundedBody(nodeRequest(source), 5)).toEqual({
        ok: false,
        maxBytes: 5,
      });
      expect(source.destroyed).toBe(false);
      expect(source.isPaused()).toBe(true);
    } finally {
      source.destroy();
    }
  });

  it("pauses declared oversized bodies and early rejections without cancelling the shared socket", async () => {
    const source = Readable.from([Buffer.alloc(3)]);
    try {
      const request = nodeRequest(source, { "content-length": "6" });
      expect(await readBoundedBody(request, 5)).toEqual({
        ok: false,
        maxBytes: 5,
      });
      expect(source.destroyed).toBe(false);
      expect(source.isPaused()).toBe(true);
      await cancelBody(request);
      expect(source.destroyed).toBe(false);
    } finally {
      source.destroy();
    }
  });

  it("supports an adapter-provided rawBody without re-reading a consumed stream", async () => {
    const source = Object.assign(Readable.from([]), {
      rawBody: Buffer.from([1, 2]),
    });
    expect(await readBoundedBody(nodeRequest(source), 2)).toEqual({
      ok: true,
      bytes: Buffer.from([1, 2]),
    });
    expect(await readBoundedBody(nodeRequest(source), 1)).toEqual({
      ok: false,
      maxBytes: 1,
    });
    source.destroy();
  });
});
