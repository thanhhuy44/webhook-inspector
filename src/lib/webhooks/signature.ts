import { Buffer } from "node:buffer";
import { createHmac, timingSafeEqual } from "node:crypto";

import type { Delivery } from "@/db/schema/delivery";

export type SignatureStatus = Delivery["signatureStatus"];

const digestPayload = (secret: string, rawBytes: Uint8Array): Buffer =>
  createHmac("sha256", secret).update(rawBytes).digest();

export const signPayload = (secret: string, rawBytes: Uint8Array): string =>
  `sha256=${digestPayload(secret, rawBytes).toString("hex")}`;

export const verifySignature = (
  secret: string,
  rawBytes: Uint8Array,
  header: string | null | undefined,
): SignatureStatus => {
  if (header === null || header === undefined) {
    return "missing";
  }

  // The length check also rejects a trailing newline accepted by JS's `$`.
  if (header.length !== 71) {
    return "invalid";
  }
  const match = /^sha256=([0-9a-f]{64})$/i.exec(header);
  if (!match) {
    return "invalid";
  }

  const received = Buffer.from(match[1], "hex");
  const expected = digestPayload(secret, rawBytes);
  return timingSafeEqual(expected, received) ? "valid" : "invalid";
};
