import { eq } from "drizzle-orm";

import { db } from "@/db";
import { deliveries, endpoints, forwardAttempts, jobs } from "@/db/schema";
import { env } from "@/env";
import { cancelBody, readBoundedBody } from "@/lib/http/bounded-body";
import { verifySignature } from "@/lib/webhooks/signature";

const errorResponse = (
  status: number,
  code: string,
  message: string,
): Response => Response.json({ error: { code, message } }, { status });

const decodeUtf8 = (
  bytes: Uint8Array,
):
  | { bodyText: string; isBinary: false }
  | { bodyText: null; isBinary: true } => {
  try {
    return {
      bodyText: new TextDecoder("utf-8", { fatal: true }).decode(bytes),
      isBinary: false,
    };
  } catch {
    return { bodyText: null, isBinary: true };
  }
};

const normalizeHeaders = (headers: Headers): Record<string, string> => {
  const result: Record<string, string> = {};
  headers.forEach((value: string, name: string): void => {
    const key = name.toLowerCase();
    const previous = result[key];
    result[key] = previous === undefined ? value : `${previous}, ${value}`;
  });
  return result;
};

export const handleIngest = async (
  request: Request,
  slug: string,
): Promise<Response> => {
  const [endpoint] = await db
    .select()
    .from(endpoints)
    .where(eq(endpoints.slug, slug))
    .limit(1);

  if (!endpoint) {
    await cancelBody(request);
    return errorResponse(
      404,
      "endpoint_not_found",
      "No endpoint exists for this ingest URL.",
    );
  }

  const body = await readBoundedBody(request, env.MAX_BODY_BYTES);
  if (!body.ok) {
    return errorResponse(
      413,
      "payload_too_large",
      `Request body must not exceed ${body.maxBytes} bytes.`,
    );
  }

  const headers = normalizeHeaders(request.headers);
  const signatureHeader = headers["x-webhook-signature"] ?? null;
  const signatureStatus = verifySignature(
    endpoint.secret,
    body.bytes,
    signatureHeader,
  );
  const decoded = decodeUtf8(body.bytes);

  const deliveryId = await db.transaction(async (tx): Promise<string> => {
    const [delivery] = await tx
      .insert(deliveries)
      .values({
        endpointId: endpoint.id,
        workspaceId: endpoint.workspaceId,
        method: request.method,
        headers,
        body: body.bytes,
        bodyText: decoded.bodyText,
        isBinary: decoded.isBinary,
        contentType: headers["content-type"] ?? null,
        bodySize: body.bytes.byteLength,
        signatureStatus,
        signatureHeader: signatureHeader?.slice(0, 256) ?? null,
      })
      .returning({ id: deliveries.id });

    if (!delivery) {
      throw new Error("Delivery insert did not return an id");
    }

    if (endpoint.forwardUrl !== null) {
      const attemptId = crypto.randomUUID();
      const [attempt] = await tx
        .insert(forwardAttempts)
        .values({
          id: attemptId,
          chainId: attemptId,
          deliveryId: delivery.id,
          workspaceId: endpoint.workspaceId,
          endpointId: endpoint.id,
          attemptNumber: 1,
          retryCount: 0,
          trigger: "initial",
          status: "pending",
        })
        .returning({ id: forwardAttempts.id });

      if (!attempt) {
        throw new Error("Initial attempt insert did not return an id");
      }

      await tx.insert(jobs).values({ attemptId: attempt.id });
    }

    return delivery.id;
  });

  return Response.json({ id: deliveryId }, { status: 202 });
};
