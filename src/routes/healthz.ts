import { createFileRoute } from "@tanstack/react-router";

import { getHealth } from "@/lib/health";

export const Route = createFileRoute("/healthz")({
  server: {
    handlers: {
      GET: getHealth,
    },
  },
});
