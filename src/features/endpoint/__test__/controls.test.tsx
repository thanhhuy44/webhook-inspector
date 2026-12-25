import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { EndpointControls } from "@/features/endpoint/components/controls";
import * as ContextModule from "@/features/endpoint/context";
import {
  endpointDetailContextFixture,
  endpointDetailFixture,
} from "@/test/ui-fixtures";

describe("EndpointControls", () => {
  afterEach(() => vi.restoreAllMocks());

  it("opens edit, delete and rotation confirmation without performing destructive actions", async () => {
    const user = userEvent.setup();
    const context = endpointDetailContextFixture({
      setAction: vi.fn(),
      setSelectedEndpoint: vi.fn(),
      setRotationOpen: vi.fn(),
      deleteMutation: { mutate: vi.fn(), isPending: false } as never,
      rotateMutation: { mutate: vi.fn(), isPending: false } as never,
    });
    vi.spyOn(ContextModule, "useEndpointDetailContext").mockReturnValue(
      context,
    );
    render(<EndpointControls />);

    await user.click(screen.getByRole("button", { name: "Edit endpoint" }));
    expect(context.setAction).toHaveBeenCalledWith("update");
    expect(context.setSelectedEndpoint).toHaveBeenCalledWith(
      context.endpointQuery.data,
    );
    await user.click(screen.getByRole("button", { name: "Delete endpoint" }));
    expect(context.setAction).toHaveBeenCalledWith("delete");
    await user.click(screen.getByRole("button", { name: "Rotate secret" }));
    expect(context.setRotationOpen).toHaveBeenCalledWith(true);
    expect(context.deleteMutation.mutate).not.toHaveBeenCalled();
    expect(context.rotateMutation.mutate).not.toHaveBeenCalled();
  });

  it.each([true, false])(
    "toggles active=%s through the context mutation",
    async (active) => {
      const user = userEvent.setup();
      const mutate = vi.fn();
      const endpoint = endpointDetailFixture({ active });
      vi.spyOn(ContextModule, "useEndpointDetailContext").mockReturnValue(
        endpointDetailContextFixture({
          endpointQuery: { data: endpoint } as never,
          updateMutation: { mutate, isPending: false } as never,
        }),
      );
      render(<EndpointControls />);
      const toggle = screen.getByRole("switch", { name: "Endpoint active" });
      expect(toggle).toHaveAttribute("aria-checked", String(active));
      await user.click(toggle);
      expect(mutate).toHaveBeenCalledWith({ id: endpoint.id, active: !active });
    },
  );

  it("disables controls while a management mutation is pending", () => {
    vi.spyOn(ContextModule, "useEndpointDetailContext").mockReturnValue(
      endpointDetailContextFixture({
        updateMutation: { isPending: true } as never,
      }),
    );
    render(<EndpointControls />);
    expect(screen.getByRole("switch")).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Edit endpoint" }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Delete endpoint" }),
    ).toBeDisabled();
  });

  it("does not offer management controls without a successfully loaded endpoint", () => {
    vi.spyOn(ContextModule, "useEndpointDetailContext").mockReturnValue(
      endpointDetailContextFixture({
        endpointQuery: { data: undefined, isLoading: true } as never,
      }),
    );
    render(<EndpointControls />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
