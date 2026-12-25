import { createFileRoute } from "@tanstack/react-router";

import { handleIngest } from "@/lib/ingest/handler";

export const Route = createFileRoute("/hooks/$slug")({
  server: {
    handlers: {
      ANY: async ({ request, params }): Promise<Response> =>
        handleIngest(request, params.slug),
    },
  },
});
