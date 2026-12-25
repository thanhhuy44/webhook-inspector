import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { EndpointsPage } from "@/features/endpoint";
import { EndpointHeader } from "@/features/endpoint/components/header";
import { EndpointTable } from "@/features/endpoint/components/table";
import * as ContextModule from "@/features/endpoint/context";
import { endpointContextFixture } from "@/test/ui-fixtures";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children?: React.ReactNode }) => (
    <span>{children}</span>
  ),
}));

describe("EndpointsPage", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("assembles the endpoint header, table and closed create modal", () => {
    expect(EndpointHeader).toBeDefined();
    expect(EndpointTable).toBeDefined();
    vi.spyOn(ContextModule, "useEndpointContext").mockReturnValue(
      endpointContextFixture(),
    );
    vi.spyOn(ContextModule, "EndpointContextProvider").mockImplementation(
      ({ children }) => <>{children}</>,
    );

    render(<EndpointsPage searchParams={{ page: 1, limit: 20 }} />);

    expect(
      screen.getByRole("heading", { name: "Endpoints", level: 1 }),
    ).toBeInTheDocument();
    expect(screen.getByText("No endpoints yet.")).toBeInTheDocument();
    expect(
      screen.getByRole("searchbox", { name: "Search endpoints" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
