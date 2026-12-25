import type { ReactNode } from "react";

import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { EndpointsPage } from "@/features/endpoint";
import { orpc } from "@/orpc/client";

const endpointListSearchSchema = z.object({
  page: z.number().int().positive().default(1).catch(1),
  limit: z.number().int().min(1).max(100).default(20).catch(20),
  q: z.string().max(120).optional().catch(undefined),
});

const EndpointsRoute = (): ReactNode => {
  const searchParams = Route.useSearch();
  return <EndpointsPage searchParams={searchParams} />;
};

export const Route = createFileRoute("/_authenicated/endpoints/")({
  validateSearch: endpointListSearchSchema,
  loaderDeps: ({ search }) => search,
  loader: async ({ deps, context }): Promise<void> => {
    await context.queryClient.ensureQueryData(
      orpc.endpoint.list.queryOptions({ input: deps }),
    );
  },
  component: EndpointsRoute,
  head: () => ({
    meta: [{ title: "Endpoints — Webhook Inspector" }],
  }),
});
