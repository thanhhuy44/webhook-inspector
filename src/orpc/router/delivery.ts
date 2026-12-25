import { ORPCError } from "@orpc/server";
import { and, asc, desc, eq, ilike, or, sql } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import {
  deliveries,
  endpoints,
  type ForwardAttempt,
  forwardAttempts,
  jobs,
  signatureStatusEnum,
} from "@/db/schema";
import { nextAttemptNumber } from "@/lib/endpoints/ids";
import { getOrCreateWorkspace } from "@/lib/workspaces";
import { protectedProcedure } from "@/orpc/procedure";

const paginationInput = {
  page: z.number().int().positive().default(1),
  limit: z.number().int().positive().max(100).default(20),
};

type ForwardStatus = "not_forwarded" | ForwardAttempt["status"];

const escapeLike = (value: string): string => value.replace(/[\\%_]/g, "\\$&");

const serializeAttempt = (attempt: ForwardAttempt) => ({
  id: attempt.id,
  attemptNumber: attempt.attemptNumber,
  retryCount: attempt.retryCount,
  trigger: attempt.trigger,
  status: attempt.status,
  responseStatus: attempt.responseStatus,
  responseSnippet: attempt.responseSnippet,
  error: attempt.error,
  durationMs: attempt.durationMs,
  createdAt: attempt.createdAt.toISOString(),
  startedAt: attempt.startedAt?.toISOString() ?? null,
  finishedAt: attempt.finishedAt?.toISOString() ?? null,
});

export const deliveryRouter = {
  list: protectedProcedure
    .input(
      z.object({
        endpointId: z.uuid(),
        ...paginationInput,
        signatureStatus: z.enum(signatureStatusEnum.enumValues).optional(),
        forwardStatus: z
          .enum(["not_forwarded", "pending", "running", "succeeded", "failed"])
          .optional(),
        q: z.string().trim().max(200).optional(),
      }),
    )
    .handler(async ({ input, context }) => {
      const workspace = await getOrCreateWorkspace(context.user.id);
      const [endpoint] = await db
        .select({
          id: endpoints.id,
          forwardUrl: endpoints.forwardUrl,
        })
        .from(endpoints)
        .where(
          and(
            eq(endpoints.id, input.endpointId),
            eq(endpoints.workspaceId, workspace.id),
          ),
        )
        .limit(1);

      if (!endpoint) {
        throw new ORPCError("NOT_FOUND", { message: "Endpoint not found" });
      }

      const latestStatusSql = sql<ForwardAttempt["status"] | null>`(
        select ${forwardAttempts.status}
        from ${forwardAttempts}
        where ${forwardAttempts.deliveryId} = ${deliveries.id}
          and ${forwardAttempts.workspaceId} = ${workspace.id}
        order by ${forwardAttempts.attemptNumber} desc
        limit 1
      )`;
      const forwardStatusSql =
        endpoint.forwardUrl === null
          ? sql<ForwardStatus>`'not_forwarded'`
          : sql<ForwardStatus>`coalesce(${latestStatusSql}::text, 'not_forwarded')`;
      const pattern = input.q ? `%${escapeLike(input.q)}%` : undefined;
      const scope = and(
        eq(deliveries.endpointId, endpoint.id),
        eq(deliveries.workspaceId, workspace.id),
        input.signatureStatus
          ? eq(deliveries.signatureStatus, input.signatureStatus)
          : undefined,
        input.forwardStatus
          ? eq(forwardStatusSql, input.forwardStatus)
          : undefined,
        pattern
          ? or(
              ilike(sql<string>`${deliveries.id}::text`, pattern),
              ilike(deliveries.bodyText, pattern),
            )
          : undefined,
      );
      const [rows, totalRows] = await Promise.all([
        db
          .select({
            id: deliveries.id,
            method: deliveries.method,
            contentType: deliveries.contentType,
            bodySize: deliveries.bodySize,
            signatureStatus: deliveries.signatureStatus,
            receivedAt: deliveries.receivedAt,
            forwardStatus: forwardStatusSql,
            latestAttemptNumber: sql<number | null>`${db
              .select({ value: forwardAttempts.attemptNumber })
              .from(forwardAttempts)
              .where(
                and(
                  eq(forwardAttempts.deliveryId, deliveries.id),
                  eq(forwardAttempts.workspaceId, workspace.id),
                ),
              )
              .orderBy(desc(forwardAttempts.attemptNumber))
              .limit(1)}`,
            latestResponseStatus: sql<number | null>`${db
              .select({ value: forwardAttempts.responseStatus })
              .from(forwardAttempts)
              .where(
                and(
                  eq(forwardAttempts.deliveryId, deliveries.id),
                  eq(forwardAttempts.workspaceId, workspace.id),
                ),
              )
              .orderBy(desc(forwardAttempts.attemptNumber))
              .limit(1)}`,
          })
          .from(deliveries)
          .where(scope)
          .orderBy(desc(deliveries.receivedAt), desc(deliveries.id))
          .limit(input.limit)
          .offset((input.page - 1) * input.limit),
        db
          .select({ total: sql<number>`count(*)::int` })
          .from(deliveries)
          .where(scope),
      ]);

      return {
        data: rows.map((row) => ({
          ...row,
          receivedAt: row.receivedAt.toISOString(),
        })),
        pagination: {
          page: input.page,
          limit: input.limit,
          total: totalRows[0]?.total ?? 0,
        },
      };
    }),

  get: protectedProcedure
    .input(z.object({ id: z.uuid() }))
    .handler(async ({ input, context }) => {
      const workspace = await getOrCreateWorkspace(context.user.id);
      const [delivery] = await db
        .select()
        .from(deliveries)
        .where(
          and(
            eq(deliveries.id, input.id),
            eq(deliveries.workspaceId, workspace.id),
          ),
        )
        .limit(1);

      if (!delivery) {
        throw new ORPCError("NOT_FOUND", { message: "Delivery not found" });
      }

      const [endpoint] = await db
        .select({
          id: endpoints.id,
          name: endpoints.name,
          slug: endpoints.slug,
          forwardUrl: endpoints.forwardUrl,
          active: endpoints.active,
        })
        .from(endpoints)
        .where(
          and(
            eq(endpoints.id, delivery.endpointId),
            eq(endpoints.workspaceId, workspace.id),
          ),
        )
        .limit(1);

      if (!endpoint) {
        throw new ORPCError("NOT_FOUND", { message: "Delivery not found" });
      }

      const attempts = await db
        .select()
        .from(forwardAttempts)
        .where(
          and(
            eq(forwardAttempts.deliveryId, delivery.id),
            eq(forwardAttempts.workspaceId, workspace.id),
          ),
        )
        .orderBy(asc(forwardAttempts.attemptNumber));

      return {
        id: delivery.id,
        endpointId: delivery.endpointId,
        method: delivery.method,
        headers: delivery.headers,
        bodyText: delivery.bodyText,
        ...(delivery.isBinary
          ? { bodyBase64: delivery.body.toString("base64") }
          : {}),
        isBinary: delivery.isBinary,
        contentType: delivery.contentType,
        bodySize: delivery.bodySize,
        signatureStatus: delivery.signatureStatus,
        signatureHeader: delivery.signatureHeader,
        receivedAt: delivery.receivedAt.toISOString(),
        createdAt: delivery.createdAt.toISOString(),
        endpoint,
        attempts: attempts.map(serializeAttempt),
      };
    }),

  replay: protectedProcedure
    .input(z.object({ deliveryId: z.uuid() }))
    .handler(async ({ input, context }) => {
      const workspace = await getOrCreateWorkspace(context.user.id);
      const [delivery] = await db
        .select()
        .from(deliveries)
        .where(
          and(
            eq(deliveries.id, input.deliveryId),
            eq(deliveries.workspaceId, workspace.id),
          ),
        )
        .limit(1);

      if (!delivery) {
        throw new ORPCError("NOT_FOUND", { message: "Delivery not found" });
      }

      const [endpoint] = await db
        .select()
        .from(endpoints)
        .where(
          and(
            eq(endpoints.id, delivery.endpointId),
            eq(endpoints.workspaceId, workspace.id),
          ),
        )
        .limit(1);

      if (!endpoint) {
        throw new ORPCError("NOT_FOUND", { message: "Delivery not found" });
      }

      if (!endpoint.active) {
        throw new ORPCError("endpoint_unavailable", {
          status: 409,
          message: "This endpoint is inactive and cannot replay deliveries.",
        });
      }

      if (endpoint.forwardUrl === null) {
        throw new ORPCError("forward_url_missing", {
          status: 400,
          message: "Set a forward URL before replaying this delivery.",
        });
      }

      return db.transaction(async (tx) => {
        await tx
          .select({ id: deliveries.id })
          .from(deliveries)
          .where(
            and(
              eq(deliveries.id, delivery.id),
              eq(deliveries.workspaceId, workspace.id),
            ),
          )
          .for("update");

        const [latest] = await tx
          .select({
            maxAttemptNumber: sql<
              number | null
            >`max(${forwardAttempts.attemptNumber})`,
          })
          .from(forwardAttempts)
          .where(eq(forwardAttempts.deliveryId, delivery.id));
        const attemptNumber = nextAttemptNumber(
          latest?.maxAttemptNumber ?? null,
        );

        const attemptId = crypto.randomUUID();
        const [attempt] = await tx
          .insert(forwardAttempts)
          .values({
            id: attemptId,
            chainId: attemptId,
            deliveryId: delivery.id,
            workspaceId: workspace.id,
            endpointId: endpoint.id,
            attemptNumber,
            retryCount: 0,
            trigger: "replay",
            status: "pending",
          })
          .returning({ id: forwardAttempts.id });

        if (!attempt) {
          throw new Error("Replay attempt insert did not return an id");
        }

        await tx.insert(jobs).values({ attemptId: attempt.id });

        return {
          attemptId: attempt.id,
          attemptNumber,
        };
      });
    }),
};
