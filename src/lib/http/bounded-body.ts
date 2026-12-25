import { Buffer } from "node:buffer";
import { Readable } from "node:stream";

export type BoundedBody =
  { ok: true; bytes: Buffer } | { ok: false; maxBytes: number };

const nodeBodySource = (request: Request): Readable | null => {
  const runtime = "runtime" in request ? request.runtime : undefined;
  if (typeof runtime !== "object" || runtime === null || !("node" in runtime)) {
    return null;
  }
  const node = runtime.node;
  if (typeof node !== "object" || node === null || !("req" in node)) {
    return null;
  }
  return node.req instanceof Readable ? node.req : null;
};

const readNodeBody = async (
  source: Readable,
  maxBytes: number,
): Promise<BoundedBody> => {
  const rawBody = "rawBody" in source ? source.rawBody : undefined;
  if (Buffer.isBuffer(rawBody)) {
    if (rawBody.byteLength > maxBytes) {
      source.pause();
      return { ok: false, maxBytes };
    }
    return { ok: true, bytes: Buffer.from(rawBody) };
  }

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  // Breaking a default async iterator destroys IncomingMessage and its socket,
  // losing the HTTP error response. Let Connection: close end it after flushing.
  const iterator = source.iterator({
    destroyOnReturn: false,
  }) as AsyncIterable<unknown>;
  for await (const value of iterator) {
    if (!(value instanceof Uint8Array)) {
      throw new TypeError("Request stream emitted a non-byte chunk");
    }
    totalBytes += value.byteLength;
    if (totalBytes > maxBytes) {
      source.pause();
      return { ok: false, maxBytes };
    }
    chunks.push(value);
  }
  return { ok: true, bytes: Buffer.concat(chunks, totalBytes) };
};

export const cancelBody = async (request: Request): Promise<void> => {
  const source = nodeBodySource(request);
  if (source) {
    // Do not instantiate srvx's Web bridge or destroy the shared HTTP socket.
    source.pause();
    return;
  }
  try {
    await request.body?.cancel();
  } catch {
    // The body may already be closed or unusable; the error response is final.
  }
};

export const readBoundedBody = async (
  request: Request,
  maxBytes: number,
): Promise<BoundedBody> => {
  const declaredLength = request.headers.get("content-length");
  if (
    declaredLength !== null &&
    /^\d+$/.test(declaredLength) &&
    Number(declaredLength) > maxBytes
  ) {
    await cancelBody(request);
    return { ok: false, maxBytes };
  }

  const source = nodeBodySource(request);
  if (source) {
    return readNodeBody(source, maxBytes);
  }

  if (!request.body) {
    return { ok: true, bytes: Buffer.alloc(0) };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  let tooLarge = false;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        tooLarge = true;
        await reader.cancel();
        break;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  return tooLarge
    ? { ok: false, maxBytes }
    : { ok: true, bytes: Buffer.concat(chunks, totalBytes) };
};
