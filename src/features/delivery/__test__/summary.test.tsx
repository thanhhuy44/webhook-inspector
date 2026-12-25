import type { ComponentProps, ReactNode } from "react";

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DeliverySummary } from "@/features/delivery/components/delivery-summary";
import * as ContextModule from "@/features/delivery/context";
import {
  deliveryAttemptFixture,
  deliveryContextFixture,
  deliveryDetailFixture,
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
  }): ReactNode => (
    <a href={to.replace("$endpointId", params?.endpointId ?? "")} {...props}>
      {children}
    </a>
  ),
}));

describe("DeliverySummary component", () => {
  const refetch = vi.fn();
  const mutate = vi.fn();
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
        replayMutation: { mutate, isPending: false } as never,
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

  it("renders a loading state", () => {
    setContext({
      deliveryQuery: {
        data: undefined,
        isLoading: true,
        isError: false,
        refetch,
      } as never,
    });
    render(<DeliverySummary />);

    expect(
      screen.getByRole("status", { name: "Loading delivery" }),
    ).toBeInTheDocument();
  });

  it("renders an error state with retry and a way back", async () => {
    const user = userEvent.setup();
    setContext({
      deliveryQuery: {
        data: undefined,
        isLoading: false,
        isError: true,
        refetch,
      } as never,
    });
    render(<DeliverySummary />);

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not load delivery.",
    );
    expect(
      screen.getByRole("link", { name: "Back to endpoints" }),
    ).toHaveAttribute("href", "/endpoints");
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(refetch).toHaveBeenCalledOnce();
  });

  it("renders summary data and queues a replay", async () => {
    const user = userEvent.setup();
    const delivery = deliveryDetailFixture();
    setContext({
      deliveryQuery: {
        data: delivery,
        isLoading: false,
        isError: false,
        refetch,
      } as never,
    });
    render(<DeliverySummary />);

    expect(
      screen.getByRole("heading", { name: /delivery 44444444/i, level: 1 }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to Orders webhook" }),
    ).toHaveAttribute("href", `/endpoints/${delivery.endpointId}`);
    expect(screen.getByText("Valid")).toBeInTheDocument();
    expect(screen.getByText("Succeeded")).toBeInTheDocument();
    expect(screen.getByText("HTTP 200")).toBeInTheDocument();
    expect(screen.getByText("Attempt #1")).toBeInTheDocument();
    expect(screen.getByText("2026-12-24 12:00:00 UTC")).toBeInTheDocument();
    expect(screen.getByText("POST")).toBeInTheDocument();
    expect(screen.getByText("16 B")).toBeInTheDocument();
    expect(screen.getByText("application/json")).toBeInTheDocument();

    const replay = screen.getByRole("button", { name: "Replay delivery" });
    expect(replay).toBeEnabled();
    await user.click(replay);
    expect(mutate).toHaveBeenCalledWith({ deliveryId: delivery.id });
  });

  it("shows a pending replay state", () => {
    setContext({
      replayMutation: { mutate, isPending: true } as never,
    });
    render(<DeliverySummary />);

    expect(
      screen.getByRole("button", { name: "Queuing replay..." }),
    ).toBeDisabled();
  });

  it.each([
    {
      label: "missing forward URL",
      endpoint: {
        forwardUrl: null,
        active: true,
      },
      hint: "Set a forward URL before replaying deliveries.",
    },
    {
      label: "inactive endpoint",
      endpoint: {
        forwardUrl: "https://receiver.example.com/hooks",
        active: false,
      },
      hint: "Activate this endpoint before replaying deliveries.",
    },
  ])(
    "disables replay for $label with a visible hint",
    async ({ endpoint, hint }) => {
      const user = userEvent.setup();
      const delivery = deliveryDetailFixture({
        endpoint: {
          ...deliveryDetailFixture().endpoint,
          ...endpoint,
        },
        attempts: [],
      });
      setContext({
        deliveryQuery: {
          data: delivery,
          isLoading: false,
          isError: false,
          refetch,
        } as never,
      });
      render(<DeliverySummary />);

      const replay = screen.getByRole("button", { name: "Replay delivery" });
      expect(replay).toBeDisabled();
      expect(replay).toHaveAttribute("title", hint);
      expect(screen.getByText(hint)).toBeInTheDocument();
      expect(screen.getByText("Not forwarded")).toBeInTheDocument();
      await user.click(replay);
      expect(mutate).not.toHaveBeenCalled();
    },
  );

  it("derives forwarding status from the highest attempt number", () => {
    const delivery = deliveryDetailFixture({
      attempts: [
        deliveryAttemptFixture({
          id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          attemptNumber: 2,
          trigger: "retry",
          status: "failed",
          responseStatus: 502,
          error: "http_502",
          responseSnippet: null,
        }),
        deliveryAttemptFixture({
          id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
          attemptNumber: 1,
          trigger: "initial",
          status: "succeeded",
          responseStatus: 200,
        }),
      ],
    });
    setContext({
      deliveryQuery: {
        data: delivery,
        isLoading: false,
        isError: false,
        refetch,
      } as never,
    });
    render(<DeliverySummary />);

    expect(screen.getByText("Failed")).toBeInTheDocument();
    expect(screen.getByText("HTTP 502")).toBeInTheDocument();
    expect(screen.getByText("Attempt #2")).toBeInTheDocument();
  });
});
