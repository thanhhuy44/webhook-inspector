import { eq } from "drizzle-orm";

import { db } from "@/db";
import { deliveries, endpoints, forwardAttempts, jobs } from "@/db/schema";
import type {
  Delivery,
  Endpoint,
  ForwardAttempt,
  ForwardJob,
} from "@/db/schema";
import type { user } from "@/db/schema/user";
import type { Workspace } from "@/db/schema/workspace";
import { generateSecret, generateSlug } from "@/lib/endpoints/ids";
import { getOrCreateWorkspace } from "@/lib/workspaces";
import { createTestUser } from "@/test/database";

export interface EndpointFixture {
  owner: typeof user.$inferSelect;
  workspace: Workspace;
  endpoint: Endpoint;
}

export interface QueuedDeliveryFixture extends EndpointFixture {
  delivery: Delivery;
  attempt: ForwardAttempt;
  job: ForwardJob;
}

export const createQueuedDeliveryFixture = async (options?: {
  body?: Buffer;
  headers?: Record<string, string>;
  forwardUrl?: string | null;
  active?: boolean;
}): Promise<QueuedDeliveryFixture> => {
  const base = await createEndpointFixture();
  const [endpoint] = await db
    .update(endpoints)
    .set({
      forwardUrl:
        options?.forwardUrl === undefined
          ? "https://1.1.1.1/webhooks"
          : options.forwardUrl,
      active: options?.active ?? true,
    })
    .where(eq(endpoints.id, base.endpoint.id))
    .returning();
  if (!endpoint) {
    throw new Error("Endpoint fixture was not updated");
  }

  const body = options?.body ?? Buffer.from('{"event":"queued"}');
  const headers = options?.headers ?? {
    "content-type": "application/json",
  };
  let bodyText: string | null = null;
  let isBinary = false;
  try {
    bodyText = new TextDecoder("utf-8", { fatal: true }).decode(body);
  } catch {
    bodyText = null;
    isBinary = true;
  }
  const [delivery] = await db
    .insert(deliveries)
    .values({
      endpointId: endpoint.id,
      workspaceId: endpoint.workspaceId,
      headers,
      body,
      bodyText,
      isBinary,
      contentType: headers["content-type"] ?? null,
      bodySize: body.byteLength,
      signatureStatus: "missing",
      signatureHeader: null,
    })
    .returning();
  if (!delivery) {
    throw new Error("Delivery fixture was not created");
  }
  const attemptId = crypto.randomUUID();
  const [attempt] = await db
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
    .returning();
  if (!attempt) {
    throw new Error("Attempt fixture was not created");
  }
  const [job] = await db
    .insert(jobs)
    .values({ attemptId: attempt.id })
    .returning();
  if (!job) {
    throw new Error("Job fixture was not created");
  }

  return {
    ...base,
    endpoint,
    delivery,
    attempt,
    job,
  };
};

export const createEndpointFixture = async (): Promise<EndpointFixture> => {
  const owner = await createTestUser();
  const workspace = await getOrCreateWorkspace(owner.id);
  const [endpoint] = await db
    .insert(endpoints)
    .values({
      workspaceId: workspace.id,
      name: "Test endpoint",
      slug: generateSlug(),
      secret: generateSecret(),
    })
    .returning();

  return { owner, workspace, endpoint };
};
