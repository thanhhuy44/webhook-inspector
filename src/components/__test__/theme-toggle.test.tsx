import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ThemeToggle } from "@/components/theme-toggle";

const theme = vi.hoisted(() => ({
  resolvedTheme: "dark",
  setTheme: vi.fn(),
}));

vi.mock("next-themes", () => ({
  useTheme: () => ({
    resolvedTheme: theme.resolvedTheme,
    setTheme: theme.setTheme,
  }),
}));

describe("ThemeToggle", () => {
  beforeEach(() => {
    theme.resolvedTheme = "dark";
    theme.setTheme.mockReset();
  });

  it("switches from dark to light with an accessible label and title", async () => {
    const user = userEvent.setup();
    render(<ThemeToggle />);

    const toggle = await screen.findByRole("button", {
      name: "Switch to light theme",
    });
    expect(toggle).toHaveAttribute("title", "Switch to light theme");

    await user.click(toggle);

    expect(theme.setTheme).toHaveBeenCalledWith("light");
  });

  it("switches from light to dark with an accessible label and title", async () => {
    theme.resolvedTheme = "light";
    const user = userEvent.setup();
    render(<ThemeToggle />);

    const toggle = await screen.findByRole("button", {
      name: "Switch to dark theme",
    });
    expect(toggle).toHaveAttribute("title", "Switch to dark theme");

    await user.click(toggle);

    expect(theme.setTheme).toHaveBeenCalledWith("dark");
  });

  it("updates a mounted control when the resolved theme changes", async () => {
    theme.resolvedTheme = "dark";
    const { rerender } = render(<ThemeToggle />);
    await screen.findByRole("button", { name: "Switch to light theme" });

    theme.resolvedTheme = "light";
    rerender(<ThemeToggle />);

    const toggle = await screen.findByRole("button", {
      name: "Switch to dark theme",
    });
    expect(toggle).toHaveAttribute("title", "Switch to dark theme");
  });
});
