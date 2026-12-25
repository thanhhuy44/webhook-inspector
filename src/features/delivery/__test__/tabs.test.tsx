import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DeliveryTabs } from "@/features/delivery/components/delivery-tabs";
import * as ContextModule from "@/features/delivery/context";
import {
  deliveryAttemptFixture,
  deliveryContextFixture,
  deliveryDetailFixture,
} from "@/test/ui-fixtures";

describe("DeliveryTabs component", () => {
  const refetch = vi.fn();
  const setContext = (
    overrides: Parameters<typeof deliveryContextFixture>[0] = {},
  ): void => {
    vi.spyOn(ContextModule, "useDeliveryContext").mockReturnValue(
      deliveryContextFixture({
        deliveryQuery: {
          data: deliveryDetailFixture(),
          isLoading: false,
          isError: false,
          refetch,
        } as never,
        ...overrides,
      }),
    );
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders loading state for the tabs", () => {
    setContext({
      deliveryQuery: {
        data: undefined,
        isLoading: true,
        isError: false,
        refetch,
      } as never,
    });
    render(<DeliveryTabs />);

    expect(
      screen.getByRole("status", { name: "Loading delivery details" }),
    ).toBeInTheDocument();
  });

  it("renders error state and retries", async () => {
    const user = userEvent.setup();
    setContext({
      deliveryQuery: {
        data: undefined,
        isLoading: false,
        isError: true,
        refetch,
      } as never,
    });
    render(<DeliveryTabs />);

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not load delivery details.",
    );
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(refetch).toHaveBeenCalledOnce();
  });

  it("switches between body, headers and attempts panels", async () => {
    const user = userEvent.setup();
    setContext({
      deliveryQuery: {
        data: deliveryDetailFixture({
          bodyText: '{"event":"ping"}',
          headers: { "x-trace-id": "trace-123" },
          attempts: [
            deliveryAttemptFixture({
              status: "failed",
              responseStatus: 404,
              error: "http_404",
              responseSnippet: null,
            }),
          ],
        }),
        isLoading: false,
        isError: false,
        refetch,
      } as never,
    });
    render(<DeliveryTabs />);

    expect(screen.getByRole("tab", { name: "Body" })).toBeInTheDocument();
    expect(screen.getByText("JSON")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /headers/i }));
    await waitFor(() => {
      expect(screen.getByText("x-trace-id")).toBeVisible();
      expect(screen.getByText("trace-123")).toBeVisible();
    });

    await user.click(screen.getByRole("tab", { name: /attempts/i }));
    await waitFor(() => {
      expect(screen.getByText("http_404")).toBeVisible();
      expect(screen.getByRole("heading", { name: "Attempt #1" })).toBeVisible();
    });
  });
});
