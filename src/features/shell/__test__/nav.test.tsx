import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ShellFrame } from "@/features/shell";
import * as ContextModule from "@/features/shell/context";

vi.mock("next-themes", () => ({
  useTheme: () => ({ resolvedTheme: "light", setTheme: vi.fn() }),
}));

const signOut = vi.fn();

describe("authenticated shell", () => {
  beforeEach(() => {
    signOut.mockReset();
    vi.spyOn(ContextModule, "useShellContext").mockReturnValue({
      user: { name: "Taylor Operator", email: "taylor@example.com" },
      isEndpointsActive: true,
      isSigningOut: false,
      signOut,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows the current user and active Endpoints link, without a workspace switcher", () => {
    render(
      <ShellFrame>
        <p>Page content</p>
      </ShellFrame>,
    );

    const endpoints = screen.getByRole("link", { name: "Endpoints" });
    expect(endpoints).toHaveAttribute("href", "/endpoints");
    expect(endpoints).toHaveAttribute("aria-current", "page");
    expect(screen.getByText("Taylor Operator")).toBeInTheDocument();
    expect(screen.getByText("taylor@example.com")).toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveTextContent("Page content");
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("renders the theme toggle inside the authenticated header", async () => {
    render(<ShellFrame>Page content</ShellFrame>);

    const header = screen.getByRole("banner");
    expect(
      await within(header).findByRole("button", {
        name: "Switch to dark theme",
      }),
    ).toBeInTheDocument();
  });

  it("invokes the context sign-out action", async () => {
    const operator = userEvent.setup();
    render(<ShellFrame>Page content</ShellFrame>);

    await operator.click(screen.getByRole("button", { name: "Sign out" }));

    expect(signOut).toHaveBeenCalledOnce();
  });

  it("prevents duplicate sign-out submissions while pending", async () => {
    vi.mocked(ContextModule.useShellContext).mockReturnValue({
      user: { name: "Taylor Operator", email: "taylor@example.com" },
      isEndpointsActive: true,
      isSigningOut: true,
      signOut,
    });
    render(<ShellFrame>Page content</ShellFrame>);

    expect(screen.getByRole("button", { name: "Signing out…" })).toBeDisabled();
  });

  it("does not mark an inactive link as the current page", () => {
    vi.mocked(ContextModule.useShellContext).mockReturnValue({
      user: { name: "Taylor Operator", email: "taylor@example.com" },
      isEndpointsActive: false,
      isSigningOut: false,
      signOut,
    });
    render(<ShellFrame>Page content</ShellFrame>);

    expect(screen.getByRole("link", { name: "Endpoints" })).not.toHaveAttribute(
      "aria-current",
    );
  });
});
