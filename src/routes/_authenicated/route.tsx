import type { ReactNode } from "react";

import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

import { AppShell } from "@/features/shell";
import { getSession } from "@/lib/auth/functions";

const AuthenticatedLayout = (): ReactNode => {
  const { user } = Route.useRouteContext();

  return (
    <AppShell user={user}>
      <Outlet />
    </AppShell>
  );
};

export const Route = createFileRoute("/_authenicated")({
  beforeLoad: async () => {
    const session = await getSession();
    if (!session) {
      throw redirect({ to: "/login" });
    }
    return { user: session.user };
  },
  component: AuthenticatedLayout,
});
