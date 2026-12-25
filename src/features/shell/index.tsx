import type { ReactNode } from "react";

import { ShellNav } from "./components/nav";
import { ShellContextProvider, type ShellUser } from "./context";

export const ShellFrame = ({
  children,
}: {
  children: ReactNode;
}): ReactNode => (
  <div className="min-h-svh">
    <ShellNav />
    <main id="main-content" className="mx-auto max-w-6xl px-6 py-8">
      {children}
    </main>
  </div>
);

export const AppShell = ({
  children,
  user,
}: {
  children: ReactNode;
  user: ShellUser;
}): ReactNode => (
  <ShellContextProvider user={user}>
    <ShellFrame>{children}</ShellFrame>
  </ShellContextProvider>
);
