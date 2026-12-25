import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { DeliveryHeadersPanel } from "@/features/delivery/components/delivery-headers";

describe("DeliveryHeadersPanel component", () => {
  it("renders headers sorted by name in an accessible table", () => {
    render(
      <DeliveryHeadersPanel
        headers={{
          "x-webhook-signature": `sha256=${"a".repeat(64)}`,
          "content-type": "application/json",
          "x-custom": "first, second",
        }}
      />,
    );

    const table = screen.getByRole("table", { name: "Request headers" });
    const rows = within(table).getAllByRole("row");
    expect(rows).toHaveLength(4);
    expect(rows[1]).toHaveTextContent("content-type");
    expect(rows[1]).toHaveTextContent("application/json");
    expect(rows[2]).toHaveTextContent("x-custom");
    expect(rows[2]).toHaveTextContent("first, second");
    expect(rows[3]).toHaveTextContent("x-webhook-signature");
  });

  it("renders an empty state when no headers were captured", () => {
    render(<DeliveryHeadersPanel headers={{}} />);

    expect(screen.getByText("No headers were captured.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });
});
