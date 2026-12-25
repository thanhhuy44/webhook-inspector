import { env } from "@/env";

const MAX_RESPONSE_SNIPPET_CHARS = 512;

export interface ForwardSendResult {
  responseStatus: number;
  responseSnippet: string;
  durationMs: number;
}

export const readResponseSnippet = async (
  response: Response,
  maxChars: number = MAX_RESPONSE_SNIPPET_CHARS,
): Promise<string> => {
  if (!response.body) {
    return "";
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let snippet = "";
  try {
    while (snippet.length < maxChars) {
      const { done, value } = await reader.read();
      if (done) {
        snippet += decoder.decode();
        break;
      }
      snippet += decoder.decode(value, { stream: true });
    }
    if (snippet.length >= maxChars) {
      snippet = snippet.slice(0, maxChars);
      try {
        await reader.cancel();
      } catch {
        // The stream may already have closed; the capped snippet is complete.
      }
    }
  } finally {
    reader.releaseLock();
  }
  return snippet;
};

export const sendForwardRequest = async (
  forwardUrl: string,
  headers: Record<string, string>,
  body: Uint8Array,
): Promise<ForwardSendResult> => {
  const startedAt = performance.now();
  const response = await fetch(forwardUrl, {
    method: "POST",
    headers,
    body: new Uint8Array(body),
    redirect: "manual",
    signal: AbortSignal.timeout(env.FORWARD_TIMEOUT_MS),
  });
  const responseSnippet = await readResponseSnippet(response);
  const durationMs = Math.max(0, Math.round(performance.now() - startedAt));
  return {
    responseStatus: response.status,
    responseSnippet,
    durationMs,
  };
};
