import { Buffer } from "node:buffer";

export type BoundedBody =
  { ok: true; bytes: Buffer } | { ok: false; maxBytes: number };

export const cancelBody = async (request: Request): Promise<void> => {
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
