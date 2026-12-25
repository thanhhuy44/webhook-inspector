import { randomBytes, randomInt } from "node:crypto";

const base62 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

export const generateSlug = (): string =>
  Array.from(
    { length: 24 },
    (): string => base62[randomInt(base62.length)],
  ).join("");

export const generateSecret = (): string =>
  `whsec_${randomBytes(32).toString("base64url")}`;

export const rotateSecret = (currentSecret: string): string => {
  let replacement = generateSecret();
  while (replacement === currentSecret) {
    replacement = generateSecret();
  }
  return replacement;
};

export const nextAttemptNumber = (
  latestAttemptNumber: number | null,
): number => {
  if (
    latestAttemptNumber !== null &&
    (!Number.isInteger(latestAttemptNumber) ||
      latestAttemptNumber < 0 ||
      latestAttemptNumber >= 2147483647)
  ) {
    throw new RangeError("Invalid or exhausted attempt number");
  }
  return (latestAttemptNumber ?? 0) + 1;
};
