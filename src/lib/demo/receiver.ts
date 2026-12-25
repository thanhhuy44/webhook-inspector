import { env } from "@/env";
import { readBoundedBody } from "@/lib/http/bounded-body";

const MAX_TEXT_BODY_CHARS = 2000;

export const handleDemoReceiver = async (
  request: Request,
): Promise<Response> => {
  const body = await readBoundedBody(request, env.MAX_BODY_BYTES);
  if (!body.ok) {
    return Response.json(
      {
        error: {
          code: "payload_too_large",
          message: `Demo receiver payload must not exceed ${body.maxBytes} bytes.`,
        },
      },
      { status: 413, headers: { Connection: "close" } },
    );
  }

  const text = body.bytes.toString("utf8");
  let capturedBody: unknown = text.slice(0, MAX_TEXT_BODY_CHARS);
  try {
    capturedBody = JSON.parse(text);
  } catch {
    // Non-JSON payloads are returned as a bounded text preview.
  }

  return Response.json({
    ok: true,
    method: request.method,
    receivedAt: new Date().toISOString(),
    contentType: request.headers.get("content-type"),
    bodySize: body.bytes.byteLength,
    body: capturedBody,
    headerCount: Array.from(request.headers.keys()).length,
  });
};
