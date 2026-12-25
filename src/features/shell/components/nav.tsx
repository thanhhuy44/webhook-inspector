import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { useShellContext } from "@/features/shell/context";
import { cn } from "@/lib/utils";

export const ShellNav = (): ReactNode => {
  const { user, isEndpointsActive, isSigningOut, signOut } = useShellContext();

  return (
    <header className="bg-background border-b">
      <a
        href="#main-content"
        className="bg-background focus:ring-ring sr-only rounded-md px-4 py-3 focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:ring-2"
      >
        Skip to content
      </a>
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-4">
        <div className="flex flex-wrap items-center gap-4 sm:gap-8">
          <a
            href="/"
            className="focus-visible:ring-ring inline-flex min-h-11 items-center rounded-md font-semibold tracking-tight outline-none focus-visible:ring-2"
          >
            Webhook Inspector
          </a>
          <nav aria-label="Main navigation">
            <a
              href="/endpoints"
              aria-current={isEndpointsActive ? "page" : undefined}
              className={cn(
                "hover:bg-muted focus-visible:ring-ring inline-flex min-h-11 items-center rounded-lg px-4 text-sm font-medium outline-none focus-visible:ring-2",
                isEndpointsActive && "bg-muted",
              )}
            >
              Endpoints
            </a>
          </nav>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-4">
          <div className="min-w-0 text-sm">
            <p className="font-medium">{user.name || user.email}</p>
            <p className="text-muted-foreground break-all">{user.email}</p>
          </div>
          <Button
            variant="outline"
            className="min-h-11 px-4"
            onClick={signOut}
            disabled={isSigningOut}
          >
            {isSigningOut ? "Signing out…" : "Sign out"}
          </Button>
        </div>
      </div>
    </header>
  );
};
