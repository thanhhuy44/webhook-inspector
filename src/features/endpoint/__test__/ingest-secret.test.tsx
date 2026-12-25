import type { ComponentProps, ReactNode } from "react";

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { IngestSecretPanel } from "@/features/endpoint/components/ingest-secret";
import * as ContextModule from "@/features/endpoint/context";
import { stubClipboard } from "@/test/clipboard";
import {
  endpointDetailContextFixture,
  endpointDetailFixture,
} from "@/test/ui-fixtures";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    children,
    ...props
  }: Omit<ComponentProps<"a">, "href"> & {
    to: string;
    children?: ReactNode;
  }): ReactNode => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

describe("IngestSecretPanel component", () => {
  const refetch = vi.fn();
  const context = (
    overrides: Parameters<typeof endpointDetailContextFixture>[0] = {},
  ) => endpointDetailContextFixture(overrides);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders a loading state for the endpoint query", () => {
    vi.spyOn(ContextModule, "useEndpointDetailContext").mockReturnValue(
      context({
        endpointQuery: {
          data: undefined,
          isLoading: true,
          isError: false,
          refetch,
        } as never,
      }),
    );

    render(<IngestSecretPanel />);
    expect(
      screen.getByRole("status", { name: "Loading endpoint" }),
    ).toBeInTheDocument();
  });

  it("renders an error state with a retry action", async () => {
    const user = userEvent.setup();
    vi.spyOn(ContextModule, "useEndpointDetailContext").mockReturnValue(
      context({
        endpointQuery: {
          data: undefined,
          isLoading: false,
          isError: true,
          refetch,
        } as never,
      }),
    );

    render(<IngestSecretPanel />);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not load endpoint.",
    );
    expect(
      screen.getByRole("link", { name: "Back to endpoints" }),
    ).toHaveAttribute("href", "/endpoints");
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(refetch).toHaveBeenCalledOnce();
  });

  it("masks the secret by default, reveals on request and copies values", async () => {
    const user = userEvent.setup();
    const writeText = stubClipboard();
    const endpoint = endpointDetailFixture();
    vi.spyOn(ContextModule, "useEndpointDetailContext").mockReturnValue(
      context({
        endpointQuery: {
          data: endpoint,
          isLoading: false,
          isError: false,
          refetch,
        } as never,
      }),
    );

    render(<IngestSecretPanel />);

    expect(
      screen.getByRole("heading", { name: endpoint.name, level: 1 }),
    ).toBeInTheDocument();
    expect(screen.getByText("Active")).toBeInTheDocument();
    expect(screen.getByText(endpoint.ingestPath)).toBeInTheDocument();
    expect(
      screen.getByText("Forwards to https://receiver.example.com/hooks"),
    ).toBeInTheDocument();
    expect(screen.getByText("••••••••")).toBeInTheDocument();
    expect(screen.queryByText(endpoint.secret)).not.toBeInTheDocument();

    const toggle = screen.getByRole("button", { name: "Reveal secret" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    await user.click(toggle);

    expect(screen.getByText(endpoint.secret)).toBeInTheDocument();
    expect(toggle).toHaveTextContent("Hide secret");
    expect(toggle).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button", { name: "Hide secret" }));
    expect(screen.queryByText(endpoint.secret)).not.toBeInTheDocument();
    expect(screen.getByText("••••••••")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Copy Ingest URL" }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(
        `${window.location.origin}${endpoint.ingestPath}`,
      );
      expect(toast.success).toHaveBeenCalledWith("Ingest URL copied.");
    });

    await user.click(
      screen.getByRole("button", { name: "Copy Signing secret" }),
    );
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(endpoint.secret);
      expect(toast.success).toHaveBeenCalledWith("Signing secret copied.");
    });
  });

  it("shows disabled and non-forwarding status when inactive", () => {
    const endpoint = endpointDetailFixture({
      active: false,
      forwardUrl: null,
    });
    vi.spyOn(ContextModule, "useEndpointDetailContext").mockReturnValue(
      context({
        endpointQuery: {
          data: endpoint,
          isLoading: false,
          isError: false,
          refetch,
        } as never,
      }),
    );

    render(<IngestSecretPanel />);

    expect(screen.getByText("Disabled")).toBeInTheDocument();
    expect(
      screen.getByText("Not forwarding to a downstream URL."),
    ).toBeInTheDocument();
  });

  it("masks a newly rotated secret even when the old secret was revealed", async () => {
    const user = userEvent.setup();
    const endpoint = endpointDetailFixture();
    const contextValue = endpointDetailContextFixture();
    vi.spyOn(ContextModule, "useEndpointDetailContext").mockReturnValue(
      contextValue,
    );
    const { rerender } = render(<IngestSecretPanel />);
    await user.click(screen.getByRole("button", { name: "Reveal secret" }));
    const secret = `whsec_${"z".repeat(43)}`;
    vi.mocked(ContextModule.useEndpointDetailContext).mockReturnValue({
      ...contextValue,
      endpointQuery: { data: { ...endpoint, secret } } as never,
    });
    rerender(<IngestSecretPanel />);
    expect(screen.queryByText(secret)).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Reveal secret" }),
    ).toHaveAttribute("aria-pressed", "false");
  });
});
