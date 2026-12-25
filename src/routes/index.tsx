import { createFileRoute } from "@tanstack/react-router";

import { HomePage } from "@/features/home";

export const Route = createFileRoute("/")({
  component: HomePage,
  head: () => ({
    meta: [{ title: "Webhook Inspector — capture, inspect, replay" }],
  }),
});
