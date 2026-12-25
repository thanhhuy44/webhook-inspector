import { createFileRoute, redirect } from "@tanstack/react-router";

import { HomePage } from "@/features/home";
import { getSession } from "@/lib/auth/functions";

export const Route = createFileRoute("/")({
  beforeLoad: async () => {
    const session = await getSession();
    if (session) {
      throw redirect({ to: "/endpoints" });
    }
  },
  component: HomePage,
  head: () => ({
    meta: [{ title: "Webhook Inspector — capture, inspect, replay" }],
  }),
});
