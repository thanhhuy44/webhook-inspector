import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { HomePage } from "@/features/home";
import * as ContextModule from "@/features/home/context";

vi.mock("next-themes", () => ({
  useTheme: () => ({ resolvedTheme: "light", setTheme: vi.fn() }),
}));

describe("landing navbar", () => {
  beforeEach(() => {
    vi.spyOn(ContextModule, "useHomeContext").mockReturnValue({
      signInHref: "/login",
      registerHref: "/register",
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders an accessible brand link and real auth destinations", async () => {
    render(<HomePage />);

    const header = screen.getByRole("banner");
    expect(
      within(header).getByRole("link", { name: "Webhook Inspector" }),
    ).toHaveAttribute("href", "/");
    expect(
      within(header).getByRole("link", { name: "Sign in" }),
    ).toHaveAttribute("href", "/login");
    expect(
      within(header).getByRole("link", { name: "Create an account" }),
    ).toHaveAttribute("href", "/register");
    expect(
      await within(header).findByRole("button", {
        name: "Switch to dark theme",
      }),
    ).toBeInTheDocument();

    for (const label of ["Home", "Products", "About Us", "Contact Us"]) {
      expect(
        screen.queryByRole("link", { name: label }),
      ).not.toBeInTheDocument();
    }
  });

  it("exposes an accessible mobile menu trigger in the header", () => {
    render(<HomePage />);

    const header = screen.getByRole("banner");
    const trigger = within(header).getByRole("button", { name: /menu/i });
    expect(trigger).toBeEnabled();
  });
});
