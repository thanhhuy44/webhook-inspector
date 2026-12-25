import type { ReactNode } from "react";

import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { EndpointDetailPage } from "@/features/endpoint/detail";
import { orpc } from "@/orpc/client";

const endpointDetailSearchSchema = z.object({
  page: z.number().int().positive().default(1).catch(1),
  limit: z.number().int().min(1).max(100).default(20).catch(20),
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
  loaderDeps: ({ search }) => search,
  loader: async ({ deps, params, context }): Promise<void> => {
    await Promise.all([
      context.queryClient.ensureQueryData(
        orpc.endpoint.get.queryOptions({ input: { id: params.endpointId } }),
      ),
      context.queryClient.ensureQueryData(
        orpc.delivery.list.queryOptions({
          input: {
            endpointId: params.endpointId,
            page: deps.page,
            limit: deps.limit,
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
