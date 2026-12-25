import { createContext, type ReactNode, useContext } from "react";

import { useMutation } from "@tanstack/react-query";
import { type RouterState, useRouterState } from "@tanstack/react-router";
import { toast } from "sonner";

import type { user } from "@/db/schema/user";
import { authClient } from "@/lib/auth/client";

export type ShellUser = Pick<typeof user.$inferSelect, "name" | "email">;

interface ShellContextType {
  user: ShellUser;
  isEndpointsActive: boolean;
  isSigningOut: boolean;
  signOut: () => void;
}

const ShellContext = createContext<ShellContextType | null>(null);

export const ShellContextProvider = ({
  children,
  user: currentUser,
}: {
  children: ReactNode;
  user: ShellUser;
}): ReactNode => {
  const pathname = useRouterState({
    select: (state: RouterState): string => state.location.pathname,
  });

  const isEndpointsActive =
    pathname === "/endpoints" || pathname.startsWith("/endpoints/");

  const signOutMutation = useMutation({
    mutationFn: async (): Promise<void> => {
      const { error } = await authClient.signOut();
      if (error) {
        throw new Error(error.message ?? "Could not sign out. Try again.");
      }
    },
    onSuccess: (): void => {
      // A full navigation also discards all private in-memory query data.
      window.location.assign("/login");
    },
    onError: (error: Error): void => {
      toast.error(error.message);
    },
  });

  const signOut = (): void => {
    signOutMutation.mutate();
  };

  return (
    <ShellContext.Provider
      value={{
        user: currentUser,
        isEndpointsActive,
        isSigningOut: signOutMutation.isPending,
        signOut,
      }}
    >
      {children}
    </ShellContext.Provider>
  );
};

export const useShellContext = (): ShellContextType => {
  const context = useContext(ShellContext);
  if (!context) {
    throw new Error("useShellContext requires ShellContextProvider");
  }
  return context;
};
