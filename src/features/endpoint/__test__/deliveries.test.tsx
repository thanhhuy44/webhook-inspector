import type { ComponentProps, ReactNode } from "react";

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { EndpointDeliveriesTable } from "@/features/endpoint/components/deliveries";
import * as ContextModule from "@/features/endpoint/context";
import {
  deliveryListResponseFixture,
  endpointDetailContextFixture,
} from "@/test/ui-fixtures";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    params,
    children,
    ...props
  }: Omit<ComponentProps<"a">, "href"> & {
    to: string;
    params?: { endpointId?: string; deliveryId?: string };
    children?: ReactNode;
  }): ReactNode => {
    const href = to
      .replace("$endpointId", params?.endpointId ?? "")
      .replace("$deliveryId", params?.deliveryId ?? "");
    return (
      <a href={href} {...props}>
        {children}
      </a>
    );
  },
}));

describe("EndpointDeliveriesTable component", () => {
  const refetch = vi.fn();
  const setPage = vi.fn();
  const context = (
    overrides: Parameters<typeof endpointDetailContextFixture>[0] = {},
  ) => endpointDetailContextFixture({ setPage, ...overrides });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders loading state for deliveries", () => {
    vi.spyOn(ContextModule, "useEndpointDetailContext").mockReturnValue(
      context({
        deliveriesQuery: {
          data: undefined,
          isLoading: true,
          isError: false,
          refetch,
        } as never,
      }),
    );

    render(<EndpointDeliveriesTable />);
    expect(
      screen.getByRole("status", { name: "Loading deliveries" }),
    ).toBeInTheDocument();
  });

  it("renders error state and retries", async () => {
    const user = userEvent.setup();
    vi.spyOn(ContextModule, "useEndpointDetailContext").mockReturnValue(
      context({
        deliveriesQuery: {
          data: undefined,
          isLoading: false,
          isError: true,
          refetch,
        } as never,
      }),
    );

    render(<EndpointDeliveriesTable />);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not load deliveries.",
    );
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(refetch).toHaveBeenCalledOnce();
  });

  it("renders an empty deliveries state", () => {
    vi.spyOn(ContextModule, "useEndpointDetailContext").mockReturnValue(
      context({
        deliveriesQuery: {
          data: deliveryListResponseFixture({
            data: [],
            pagination: { page: 1, limit: 20, total: 0 },
          }),
          isLoading: false,
          isError: false,
          refetch,
        } as never,
      }),
    );

    render(<EndpointDeliveriesTable />);
    expect(screen.getByText("No deliveries yet.")).toBeInTheDocument();
    expect(screen.getByText(/curl -X POST/)).toHaveTextContent(
      "-H 'Content-Type: application/json'",
    );
    expect(
      screen.getByRole("button", { name: "Copy curl example" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/whsec_/)).not.toBeInTheDocument();
  });

  it("distinguishes an empty filtered result from an endpoint with no captures", () => {
    vi.spyOn(ContextModule, "useEndpointDetailContext").mockReturnValue(
      context({
        searchParams: { page: 1, limit: 20, signatureStatus: "valid" },
        deliveriesQuery: {
          data: deliveryListResponseFixture({
            data: [],
            pagination: { page: 1, limit: 20, total: 0 },
          }),
        } as never,
      }),
    );
    render(<EndpointDeliveriesTable />);
    expect(
      screen.getByText("No deliveries match these filters."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/curl -X POST/)).not.toBeInTheDocument();
  });

  it("renders delivery rows with signature and forward badges and inspect links", async () => {
    const user = userEvent.setup();
    const endpointId = endpointDetailContextFixture().endpointId;
    const first = deliveryListResponseFixture().data[0];
    if (!first) {
      throw new Error("Expected a delivery fixture");
    }
    const second = {
      ...first,
      id: "55555555-5555-4555-8555-555555555555",
      signatureStatus: "invalid" as const,
      forwardStatus: "failed" as const,
      latestResponseStatus: 404,
      bodySize: 64,
      receivedAt: "2026-12-24T11:00:00.000Z",
    };
    const third = {
      ...first,
      id: "66666666-6666-4666-8666-666666666666",
      signatureStatus: "missing" as const,
      forwardStatus: "not_forwarded" as const,
      latestAttemptNumber: null,
      latestResponseStatus: null,
      bodySize: 8,
      receivedAt: "2026-12-23T12:00:00.000Z",
    };
    vi.spyOn(ContextModule, "useEndpointDetailContext").mockReturnValue(
      context({
        deliveriesQuery: {
          data: {
            data: [first, second, third],
            pagination: { page: 1, limit: 20, total: 45 },
          },
          isLoading: false,
          isError: false,
          refetch,
        } as never,
      }),
    );

    render(<EndpointDeliveriesTable />);

    expect(screen.getByText("Valid")).toBeInTheDocument();
    expect(screen.getByText("Invalid")).toBeInTheDocument();
    expect(screen.getByText("Missing")).toBeInTheDocument();
    expect(screen.getByText("Succeeded")).toBeInTheDocument();
    expect(screen.getByText("Failed")).toBeInTheDocument();
    expect(screen.getByText("Not forwarded")).toBeInTheDocument();
    expect(screen.getByText("HTTP 200")).toBeInTheDocument();
    expect(screen.getByText("HTTP 404")).toBeInTheDocument();
    expect(screen.getByText("1.5 KB")).toBeInTheDocument();
    expect(screen.getByText("8 B")).toBeInTheDocument();
    expect(screen.getByText("2026-12-24 12:00:00 UTC")).toBeInTheDocument();
    expect(screen.getByText("2026-12-23 12:00:00 UTC")).toBeInTheDocument();

    const inspectLinks = screen.getAllByRole("link", {
      name: /open delivery/i,
    });
    expect(inspectLinks).toHaveLength(3);
    expect(inspectLinks[0]).toHaveAttribute(
      "href",
      `/endpoints/${endpointId}/deliveries/${first.id}`,
    );

    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(setPage).toHaveBeenCalledWith(2);
  });
});
