import { ORPCError } from "@orpc/server";
import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { deliveries, endpoints, forwardAttempts } from "@/db/schema";
import { generateSecret, generateSlug } from "@/lib/endpoints/ids";
import { getOrCreateWorkspace } from "@/lib/workspaces";
import { protectedProcedure } from "@/orpc/procedure";

const paginationInput = {
  page: z.number().int().positive().default(1),
  limit: z.number().int().positive().max(100).default(20),
};

const endpointNameSchema = z.string().trim().min(1).max(120);

const forwardUrlSchema = z
  .string()
  .trim()
  .max(2048)
  .refine(
    (value: string): boolean => {
      try {
        const url = new URL(value);
        return url.protocol === "http:" || url.protocol === "https:";
      } catch {
        return false;
      }
    },
    { message: "Forward URL must be a valid http or https URL" },
  );

const deliveryCountSql = sql<number>`(
  select count(*)::int
  from ${deliveries}
  where ${deliveries.endpointId} = ${endpoints.id}
)`;

const attemptCountSql = sql<number>`(
  select count(*)::int
  from ${forwardAttempts}
  where ${forwardAttempts.endpointId} = ${endpoints.id}
)`;

const escapeLike = (value: string): string => value.replace(/[\\%_]/g, "\\$&");

export const endpointRouter = {
  list: protectedProcedure
    .input(
      z.object({
        ...paginationInput,
        q: z.string().trim().max(120).optional(),
      }),
    )
    .handler(async ({ input, context }) => {
      const workspace = await getOrCreateWorkspace(context.user.id);
      const query = input.q;
      const where =
        query && query.length > 0
          ? and(
              eq(endpoints.workspaceId, workspace.id),
              or(
                ilike(endpoints.name, `%${escapeLike(query)}%`),
                ilike(endpoints.slug, `%${escapeLike(query)}%`),
              ),
            )
          : eq(endpoints.workspaceId, workspace.id);

      const [rows, totalRows] = await Promise.all([
        db
          .select({
            id: endpoints.id,
            name: endpoints.name,
            slug: endpoints.slug,
            forwardUrl: endpoints.forwardUrl,
            active: endpoints.active,
            createdAt: endpoints.createdAt,
            updatedAt: endpoints.updatedAt,
            deliveryCount: deliveryCountSql,
          })
          .from(endpoints)
          .where(where)
          .orderBy(desc(endpoints.createdAt), desc(endpoints.id))
          .limit(input.limit)
          .offset((input.page - 1) * input.limit),
        db
          .select({ total: sql<number>`count(*)::int` })
          .from(endpoints)
          .where(where),
      ]);

      return {
        data: rows.map((row) => ({
          ...row,
          createdAt: row.createdAt.toISOString(),
          updatedAt: row.updatedAt.toISOString(),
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
      const [endpoint] = await db
        .select({
          id: endpoints.id,
          name: endpoints.name,
          slug: endpoints.slug,
          secret: endpoints.secret,
          forwardUrl: endpoints.forwardUrl,
          active: endpoints.active,
          createdAt: endpoints.createdAt,
          updatedAt: endpoints.updatedAt,
          deliveryCount: deliveryCountSql,
          attemptCount: attemptCountSql,
        })
        .from(endpoints)
        .where(
          and(
            eq(endpoints.id, input.id),
            eq(endpoints.workspaceId, workspace.id),
          ),
        )
        .limit(1);

      if (!endpoint) {
        throw new ORPCError("NOT_FOUND", { message: "Endpoint not found" });
      }

      return {
        ...endpoint,
        ingestPath: `/hooks/${endpoint.slug}`,
        createdAt: endpoint.createdAt.toISOString(),
        updatedAt: endpoint.updatedAt.toISOString(),
      };
    }),

  create: protectedProcedure
    .input(
      z.object({
        name: endpointNameSchema,
        forwardUrl: forwardUrlSchema.optional(),
      }),
    )
    .handler(async ({ input, context }) => {
      const workspace = await getOrCreateWorkspace(context.user.id);
      const [created] = await db
        .insert(endpoints)
        .values({
          workspaceId: workspace.id,
          name: input.name,
          slug: generateSlug(),
          secret: generateSecret(),
          forwardUrl: input.forwardUrl ?? null,
        })
        .returning();

      if (!created) {
        throw new Error("Endpoint insert did not return a record");
      }

      return {
        id: created.id,
        name: created.name,
        slug: created.slug,
        secret: created.secret,
        forwardUrl: created.forwardUrl,
        active: created.active,
        createdAt: created.createdAt.toISOString(),
        updatedAt: created.updatedAt.toISOString(),
        ingestPath: `/hooks/${created.slug}`,
        deliveryCount: 0,
        attemptCount: 0,
      };
    }),
};
