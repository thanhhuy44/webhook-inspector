import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import * as ContextModule from "@/features/endpoint/context";
import { EndpointConfirmModals } from "@/features/endpoint/modals/confirm";
import {
  endpointDetailContextFixture,
  endpointDetailFixture,
} from "@/test/ui-fixtures";

describe("EndpointConfirmModals", () => {
  afterEach(() => vi.restoreAllMocks());

  it("names the endpoint and warns about cascaded data before deleting", async () => {
    const user = userEvent.setup();
    const mutate = vi.fn();
    vi.spyOn(ContextModule, "useEndpointDetailContext").mockReturnValue(
      endpointDetailContextFixture({
        action: "delete",
        selectedEndpoint: endpointDetailFixture(),
        deleteMutation: { mutate, isPending: false } as never,
      }),
    );
    render(<EndpointConfirmModals />);
    const dialog = screen.getByRole("alertdialog", {
      name: "Delete endpoint?",
    });
    expect(dialog).toHaveTextContent("Orders webhook");
    expect(dialog).toHaveTextContent(/deliveries, attempts, and queued jobs/i);
    expect(mutate).not.toHaveBeenCalled();
    await user.click(
      within(dialog).getByRole("button", { name: "Delete endpoint" }),
    );
    expect(mutate).toHaveBeenCalledWith({ id: endpointDetailFixture().id });
  });

  it("explains that rotation invalidates the old secret and confirms explicitly", async () => {
    const user = userEvent.setup();
    const mutate = vi.fn();
    vi.spyOn(ContextModule, "useEndpointDetailContext").mockReturnValue(
      endpointDetailContextFixture({
        rotationOpen: true,
        rotateMutation: { mutate, isPending: false } as never,
      }),
    );
    render(<EndpointConfirmModals />);
    const dialog = screen.getByRole("alertdialog", {
      name: "Rotate signing secret?",
    });
    expect(dialog).toHaveTextContent(/old secret/i);
    expect(dialog).toHaveTextContent(/new deliveries/i);
    expect(dialog).not.toHaveTextContent(endpointDetailFixture().secret);
    expect(mutate).not.toHaveBeenCalled();
    await user.click(
      within(dialog).getByRole("button", { name: "Rotate secret" }),
    );
    expect(mutate).toHaveBeenCalledWith({ id: endpointDetailFixture().id });
  });

  it("cancels without mutation and disables actions during deletion", async () => {
    const user = userEvent.setup();
    const setAction = vi.fn();
    const setSelectedEndpoint = vi.fn();
    const context = endpointDetailContextFixture({
      action: "delete",
      selectedEndpoint: endpointDetailFixture(),
      setAction,
      setSelectedEndpoint,
    });
    vi.spyOn(ContextModule, "useEndpointDetailContext").mockReturnValue(
      context,
    );
    const { rerender } = render(<EndpointConfirmModals />);
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(setAction).toHaveBeenCalledWith(null);
    expect(setSelectedEndpoint).toHaveBeenCalledWith(null);

    vi.mocked(ContextModule.useEndpointDetailContext).mockReturnValue({
      ...context,
      deleteMutation: { isPending: true } as never,
    });
    rerender(<EndpointConfirmModals />);
    expect(
      screen.getByRole("button", { name: "Deleting endpoint..." }),
    ).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
  });

  it("renders no dialogs when closed", () => {
    vi.spyOn(ContextModule, "useEndpointDetailContext").mockReturnValue(
      endpointDetailContextFixture(),
    );
    render(<EndpointConfirmModals />);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });
});
