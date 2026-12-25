import type { ReactNode } from "react";

import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { EndpointDetailPage } from "@/features/endpoint/detail";
import { orpc } from "@/orpc/client";

const endpointDetailSearchSchema = z.object({
  page: z.number().int().positive().default(1).catch(1),
  limit: z.number().int().min(1).max(100).default(20).catch(20),
  signatureStatus: z
    .enum(["valid", "invalid", "missing"])
    .optional()
    .catch(undefined),
  forwardStatus: z
    .enum(["not_forwarded", "pending", "running", "succeeded", "failed"])
    .optional()
    .catch(undefined),
  q: z.string().trim().max(200).optional().catch(undefined),
});

const EndpointDetailRoute = (): ReactNode => {
  const { endpointId } = Route.useParams();
  const searchParams = Route.useSearch();
  return (
    <EndpointDetailPage endpointId={endpointId} searchParams={searchParams} />
  );
};

export const Route = createFileRoute("/_authenicated/endpoints/$endpointId/")({
  validateSearch: endpointDetailSearchSchema,
  loaderDeps: ({ search }) => ({
    page: search.page,
    limit: search.limit,
    signatureStatus: search.signatureStatus,
    forwardStatus: search.forwardStatus,
    q: search.q,
  }),
  loader: async ({ deps, params, context }): Promise<void> => {
    await Promise.all([
      context.queryClient.ensureQueryData(
        orpc.endpoint.get.queryOptions({ input: { id: params.endpointId } }),
      ),
      context.queryClient.ensureQueryData(
        orpc.delivery.list.queryOptions({
          input: {
            endpointId: params.endpointId,
            ...deps,
          },
        }),
      ),
    ]);
  },
  component: EndpointDetailRoute,
  head: () => ({
    meta: [{ title: "Endpoint — Webhook Inspector" }],
  }),
});
