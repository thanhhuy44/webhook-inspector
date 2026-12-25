import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DeliveryDetailPage } from "@/features/delivery";
import * as ContextModule from "@/features/delivery/context";
import {
  deliveryContextFixture,
  deliveryDetailFixture,
} from "@/test/ui-fixtures";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children?: React.ReactNode }) => (
    <span>{children}</span>
  ),
}));

describe("DeliveryDetailPage", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("assembles the summary and tabs for a loaded delivery", () => {
    const delivery = deliveryDetailFixture();
    vi.spyOn(ContextModule, "useDeliveryContext").mockReturnValue(
      deliveryContextFixture({
        deliveryId: delivery.id,
        deliveryQuery: {
          data: delivery,
          isLoading: false,
          isError: false,
          refetch: async () => undefined,
        } as never,
      }),
    );
    vi.spyOn(ContextModule, "DeliveryContextProvider").mockImplementation(
      ({ children }) => <>{children}</>,
    );

    render(<DeliveryDetailPage deliveryId={delivery.id} />);

    expect(
      screen.getByRole("heading", { name: /delivery 44444444/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Body" })).toBeInTheDocument();
    expect(screen.getByText("JSON")).toBeInTheDocument();
  });
});
