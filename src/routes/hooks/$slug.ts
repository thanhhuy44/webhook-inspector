import { createFileRoute } from "@tanstack/react-router";

import { handleIngest } from "@/lib/ingest/handler";

export const Route = createFileRoute("/hooks/$slug")({
  server: {
    handlers: {
      POST: async ({ request, params }) => handleIngest(request, params.slug),
    },
  },
});
