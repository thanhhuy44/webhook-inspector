import type { ComponentProps, ReactNode } from "react";

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { EndpointTable } from "@/features/endpoint/components/table";
import * as ContextModule from "@/features/endpoint/context";
import { stubClipboard } from "@/test/clipboard";
import {
  deliveryListResponseFixture,
  endpointContextFixture,
  endpointDetailFixture,
} from "@/test/ui-fixtures";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    params,
    children,
    ...props
  }: Omit<ComponentProps<"a">, "href"> & {
    to: string;
    params?: { endpointId?: string };
    children?: ReactNode;
  }): ReactNode => {
    const href = to.replace("$endpointId", params?.endpointId ?? "");
    return (
      <a href={href} {...props}>
        {children}
      </a>
    );
  },
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

describe("EndpointTable component", () => {
  const setAction = vi.fn();
  const setPage = vi.fn();
  const refetch = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(ContextModule, "useEndpointContext").mockReturnValue(
      endpointContextFixture({ setAction, setPage }),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("renders loading skeletons with an accessible loading status", () => {
    vi.mocked(ContextModule.useEndpointContext).mockReturnValue(
      endpointContextFixture({
        listQuery: {
          data: undefined,
          isLoading: true,
          isError: false,
          refetch,
        } as never,
      }),
    );

    render(<EndpointTable />);

    expect(
      screen.getByRole("status", { name: "Loading endpoints" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("No endpoints yet.")).not.toBeInTheDocument();
  });

  it("renders an error state and retries loading", async () => {
    const user = userEvent.setup();
    vi.mocked(ContextModule.useEndpointContext).mockReturnValue(
      endpointContextFixture({
        listQuery: {
          data: undefined,
          isLoading: false,
          isError: true,
          refetch,
        } as never,
      }),
    );

    render(<EndpointTable />);

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not load endpoints.",
    );
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(refetch).toHaveBeenCalledOnce();
  });

  it("renders an empty state that opens the create modal", async () => {
    const user = userEvent.setup();
    render(<EndpointTable />);

    expect(screen.getByText("No endpoints yet.")).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "Create your first endpoint" }),
    );
    expect(setAction).toHaveBeenCalledWith("create");
  });

  it("renders endpoint summaries, copies the ingest URL and links to detail", async () => {
    const user = userEvent.setup();
    const writeText = stubClipboard();
    const active = endpointDetailFixture();
    const inactive = endpointDetailFixture({
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      name: "Billing webhook",
      slug: "OtherSlugAbCdEfGhIjKlMnOp",
      forwardUrl: null,
      active: false,
      ingestPath: "/hooks/OtherSlugAbCdEfGhIjKlMnOp",
      createdAt: "2026-12-23T09:00:00.000Z",
      deliveryCount: 3,
    });
    const listResponse = deliveryListResponseFixture();
    expect(listResponse.data).toHaveLength(1);
    vi.mocked(ContextModule.useEndpointContext).mockReturnValue(
      endpointContextFixture({
        setAction,
        setPage,
        listQuery: {
          data: {
            data: [
              {
                id: active.id,
                name: active.name,
                slug: active.slug,
                forwardUrl: active.forwardUrl,
                active: true,
                createdAt: active.createdAt,
                updatedAt: active.updatedAt,
                deliveryCount: 4,
              },
              {
                id: inactive.id,
                name: inactive.name,
                slug: inactive.slug,
                forwardUrl: null,
                active: false,
                createdAt: inactive.createdAt,
                updatedAt: inactive.updatedAt,
                deliveryCount: 3,
              },
            ],
            pagination: { page: 1, limit: 20, total: 2 },
          },
          isLoading: false,
          isError: false,
          refetch,
        } as never,
      }),
    );

    render(<EndpointTable />);

    expect(
      screen.getByRole("link", { name: "Orders webhook" }),
    ).toHaveAttribute("href", `/endpoints/${active.id}`);
    expect(
      screen.getByRole("link", { name: "Open Orders webhook" }),
    ).toHaveAttribute("href", `/endpoints/${active.id}`);
    expect(screen.getByText(active.ingestPath)).toBeInTheDocument();
    expect(
      screen.getByText("https://receiver.example.com/hooks"),
    ).toBeInTheDocument();
    expect(screen.getByText("Not forwarding")).toBeInTheDocument();
    expect(screen.getByText("Active")).toBeInTheDocument();
    expect(screen.getByText("Disabled")).toBeInTheDocument();
    expect(screen.getByText("4")).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByText("2026-12-24 10:00:00 UTC")).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", {
        name: "Copy Ingest URL for Orders webhook",
      }),
    );
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(
        `${window.location.origin}${active.ingestPath}`,
      );
      expect(toast.success).toHaveBeenCalledWith(
        "Ingest URL for Orders webhook copied.",
      );
    });
  });

  it("changes pagination through the context page setter", async () => {
    const user = userEvent.setup();
    const item = endpointDetailFixture();
    vi.mocked(ContextModule.useEndpointContext).mockReturnValue(
      endpointContextFixture({
        setPage,
        listQuery: {
          data: {
            data: [
              {
                id: item.id,
                name: item.name,
                slug: item.slug,
                forwardUrl: item.forwardUrl,
                active: true,
                createdAt: item.createdAt,
                updatedAt: item.updatedAt,
                deliveryCount: 0,
              },
            ],
            pagination: { page: 1, limit: 20, total: 45 },
          },
          isLoading: false,
          isError: false,
          refetch,
        } as never,
      }),
    );

    render(<EndpointTable />);

    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(setPage).toHaveBeenCalledWith(2);
  });
});
