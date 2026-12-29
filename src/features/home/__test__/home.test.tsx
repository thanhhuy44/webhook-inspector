import { render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { HomePage } from "@/features/home";
import * as ContextModule from "@/features/home/context";

vi.mock("next-themes", () => ({
  useTheme: () => ({ resolvedTheme: "light", setTheme: vi.fn() }),
}));

describe("home page", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("explains inspection with accessible sign-in and registration links", async () => {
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
    expect(
      screen.getByRole("link", { name: "Webhook Inspector" }),
    ).toHaveAttribute("href", "/");
    expect(
      screen.getByText(
        "Capture webhook requests, check their signatures, and follow every forwarding attempt. Replay the original payload when you need to try again.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("POST /hooks/your-endpoint")).toBeInTheDocument();
    expect(screen.getByText("Raw request body")).toBeInTheDocument();
    expect(
      screen.getByText(
        /"event": "order\.created"[\s\S]*"id": "ord_1001"[\s\S]*"amount": 4200/,
        { selector: "code" },
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Inspect the body, headers, signature, and attempt history in one place.",
      ),
    ).toBeInTheDocument();

    const main = screen.getByRole("main");
    expect(
      within(main).getByRole("heading", { name: "See exactly what arrived." }),
    ).toBeInTheDocument();
    expect(within(main).getByRole("figure")).toBeInTheDocument();

    const header = screen.getByRole("banner");
    expect(
      await within(header).findByRole("button", {
        name: "Switch to dark theme",
      }),
    ).toBeInTheDocument();
  });
});
