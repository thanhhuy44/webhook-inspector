import { createFileRoute } from "@tanstack/react-router";

import { EndpointPlaceholder } from "@/features/shell/components/endpoint-placeholder";

export const Route = createFileRoute("/_authenicated/endpoints/")({
  component: EndpointPlaceholder,
  head: () => ({
    meta: [{ title: "Endpoints — Webhook Inspector" }],
  }),
});
