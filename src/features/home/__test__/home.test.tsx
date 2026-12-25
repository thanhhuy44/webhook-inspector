import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { HomePage } from "@/features/home";
import * as ContextModule from "@/features/home/context";

describe("home page", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("explains inspection with accessible sign-in and registration links", () => {
    vi.spyOn(ContextModule, "useHomeContext").mockReturnValue({
      signInHref: "/login",
      registerHref: "/register",
    });
    render(<HomePage />);

    expect(
      screen.getByRole("heading", { name: "See exactly what arrived." }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/login",
    );
    expect(
      screen.getByRole("link", { name: "Create an account" }),
    ).toHaveAttribute("href", "/register");
    expect(screen.getByText("Example delivery")).toBeInTheDocument();
  });
});
