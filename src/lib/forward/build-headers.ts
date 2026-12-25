const removedHeaders = new Set<string>([
  "host",
  "content-length",
  "connection",
  "keep-alive",
  "transfer-encoding",
  "te",
  "trailer",
  "upgrade",
  "proxy-authorization",
  "proxy-connection",
  "expect",
  "x-webhook-id",
  "x-webhook-attempt",
  "x-webhook-replay",
]);

export interface ForwardHeaderContext {
  deliveryId: string;
  attemptNumber: number;
  replay: boolean;
}

export const buildForwardHeaders = (
  storedHeaders: Record<string, string>,
  context: ForwardHeaderContext,
): Record<string, string> => {
  const preservedEntries = Object.entries(storedHeaders)
    .filter(([name]: [string, string]): boolean => {
      return !removedHeaders.has(name.toLowerCase());
    })
    .map(([name, value]: [string, string]): [string, string] => [
      name.toLowerCase(),
      value,
    ]);
  const preserved = Object.fromEntries(preservedEntries);

  return {
    ...preserved,
    "user-agent": "webhook-inspector/1.0",
    "x-webhook-id": context.deliveryId,
    "x-webhook-attempt": String(context.attemptNumber),
    "x-webhook-replay": context.replay ? "true" : "false",
  };
};
