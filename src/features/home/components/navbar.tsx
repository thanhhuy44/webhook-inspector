import type { ReactNode } from "react";

import { MenuIcon } from "lucide-react";

import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLinkItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useHomeContext } from "@/features/home/context";

export const LandingNavbar = (): ReactNode => {
  const { signInHref, registerHref } = useHomeContext();

  return (
    <header className="bg-background/95 supports-backdrop-filter:bg-background/80 sticky top-0 z-50 border-b backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <div className="grid flex-1 grid-cols-[1fr_auto_1fr] items-center gap-3 md:flex md:justify-center md:gap-8 lg:gap-16">
          <div className="hidden justify-end md:flex">
            <a
              href={signInHref}
              className="text-muted-foreground hover:text-primary focus-visible:ring-ring rounded-md px-1 py-2 text-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-2"
            >
              Sign in
            </a>
          </div>
          <a
            href="/"
            className="focus-visible:ring-ring inline-flex min-h-11 items-center justify-center rounded-md px-1 text-base font-bold tracking-tight outline-none focus-visible:ring-2"
          >
            Webhook Inspector
          </a>
          <div className="hidden justify-start md:flex">
            <a
              href={registerHref}
              className="text-muted-foreground hover:text-primary focus-visible:ring-ring rounded-md px-1 py-2 text-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-2"
            >
              Create an account
            </a>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <ThemeToggle />
          <DropdownMenu>
            <DropdownMenuTrigger
              className="md:hidden"
              render={
                <Button
                  variant="outline"
                  size="icon"
                  className="size-11 sm:size-9"
                />
              }
            >
              <MenuIcon className="size-4" aria-hidden="true" />
              <span className="sr-only">Menu</span>
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-56" align="end">
              <DropdownMenuGroup>
                <DropdownMenuLinkItem href={signInHref} closeOnClick>
                  Sign in
                </DropdownMenuLinkItem>
                <DropdownMenuLinkItem href={registerHref} closeOnClick>
                  Create an account
                </DropdownMenuLinkItem>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
};
