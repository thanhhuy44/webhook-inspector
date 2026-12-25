import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import * as ContextModule from "@/features/endpoint/context";
import { EndpointDetailPage } from "@/features/endpoint/detail";
import { endpointDetailContextFixture } from "@/test/ui-fixtures";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children?: React.ReactNode }) => (
    <span>{children}</span>
  ),
}));

describe("EndpointDetailPage", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("assembles the ingest controls and deliveries table for one endpoint", () => {
    const context = endpointDetailContextFixture();
    vi.spyOn(ContextModule, "useEndpointDetailContext").mockReturnValue(
      context,
    );
    vi.spyOn(ContextModule, "EndpointDetailContextProvider").mockImplementation(
      ({ children }) => <>{children}</>,
    );

    render(
      <EndpointDetailPage
        endpointId={context.endpointId}
        searchParams={{ page: 1, limit: 20 }}
      />,
    );

    expect(
      screen.getByRole("heading", { name: "Orders webhook", level: 1 }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Deliveries", level: 2 }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("switch", { name: "Endpoint active" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Signature status")).toBeInTheDocument();
  });
});
