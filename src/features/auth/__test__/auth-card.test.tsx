import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { AuthCard } from "@/features/auth/components/auth-card";

describe("AuthCard", () => {
  it("renders the shared card layout with brand, slots and data-slot markup", () => {
    const { container } = render(
      <AuthCard
        title="Card title"
        description="Card description"
        footer={<span>Footer content</span>}
      >
        <p>Form content</p>
      </AuthCard>,
    );

    expect(container.querySelector("[data-slot='card']")).not.toBeNull();
    expect(
      screen.getByText("Card title", { selector: "[data-slot='card-title']" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Card description", {
        selector: "[data-slot='card-description']",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Footer content", {
        selector: "[data-slot='card-footer'] span",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Form content")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Webhook Inspector" }),
    ).toHaveAttribute("href", "/");
  });
});
