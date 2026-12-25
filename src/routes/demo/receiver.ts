import { createFileRoute } from "@tanstack/react-router";

import { handleDemoReceiver } from "@/lib/demo/receiver";

export const Route = createFileRoute("/demo/receiver")({
  server: {
    handlers: {
      GET: async ({ request }) => handleDemoReceiver(request),
      POST: async ({ request }) => handleDemoReceiver(request),
    },
  },
});
