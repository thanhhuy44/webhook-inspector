import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import * as ContextModule from "@/features/endpoint/context";
import {
  EditEndpointModal,
  UpsertEndpointModal,
} from "@/features/endpoint/modals/upsert-endpoint";
import {
  endpointContextFixture,
  endpointDetailContextFixture,
  endpointDetailFixture,
} from "@/test/ui-fixtures";

describe("UpsertEndpointModal component", () => {
  const setAction = vi.fn();
  const setSelectedEndpoint = vi.fn();
  const mutate = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(ContextModule, "useEndpointContext").mockReturnValue(
      endpointContextFixture({
        action: "create",
        setAction,
        setSelectedEndpoint,
        createMutation: { mutate, isPending: false } as never,
      }),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders nothing when the create action is closed", () => {
    vi.mocked(ContextModule.useEndpointContext).mockReturnValue(
      endpointContextFixture({ action: null }),
    );

    render(<UpsertEndpointModal />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("validates the name and forward URL before submitting", async () => {
    const user = userEvent.setup();
    render(<UpsertEndpointModal />);

    expect(
      screen.getByRole("heading", { name: "New endpoint" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Create endpoint" }));

    expect(
      await screen.findByText("Endpoint name is required."),
    ).toBeInTheDocument();
    expect(mutate).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText("Name"), "Bad URL");
    await user.type(
      screen.getByLabelText("Forward URL (optional)"),
      "ftp://bad",
    );
    await user.click(screen.getByRole("button", { name: "Create endpoint" }));

    expect(
      await screen.findByText("Enter a valid http or https URL."),
    ).toBeInTheDocument();
    expect(mutate).not.toHaveBeenCalled();
  });

  it("submits a trimmed name and optional forward URL", async () => {
    const user = userEvent.setup();
    render(<UpsertEndpointModal />);

    await user.type(screen.getByLabelText("Name"), "  Orders webhook  ");
    await user.type(
      screen.getByLabelText("Forward URL (optional)"),
      "https://receiver.example.com/orders",
    );
    await user.click(screen.getByRole("button", { name: "Create endpoint" }));

    await waitFor(() => {
      expect(mutate).toHaveBeenCalledWith({
        name: "Orders webhook",
        forwardUrl: "https://receiver.example.com/orders",
      });
    });
  });

  it("omits an empty forward URL from the create payload", async () => {
    const user = userEvent.setup();
    render(<UpsertEndpointModal />);

    await user.type(screen.getByLabelText("Name"), "Capture only");
    await user.click(screen.getByRole("button", { name: "Create endpoint" }));

    await waitFor(() => {
      expect(mutate).toHaveBeenCalledWith({ name: "Capture only" });
    });
  });

  it("cancels and resets selection", async () => {
    const user = userEvent.setup();
    render(<UpsertEndpointModal />);

    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(setAction).toHaveBeenCalledWith(null);
    expect(setSelectedEndpoint).toHaveBeenCalledWith(null);
  });

  it("disables actions while creating", async () => {
    const user = userEvent.setup();
    vi.mocked(ContextModule.useEndpointContext).mockReturnValue(
      endpointContextFixture({
        action: "create",
        setAction,
        setSelectedEndpoint,
        createMutation: { mutate, isPending: true } as never,
      }),
    );
    render(<UpsertEndpointModal />);

    expect(
      screen.getByRole("button", { name: "Creating endpoint..." }),
    ).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(setAction).not.toHaveBeenCalled();
  });

  it("uses the same form for editing and clears an empty forward URL with null", async () => {
    const user = userEvent.setup();
    const update = vi.fn();
    const endpoint = endpointDetailFixture();
    vi.spyOn(ContextModule, "useEndpointDetailContext").mockReturnValue(
      endpointDetailContextFixture({
        action: "update",
        selectedEndpoint: endpoint,
        updateMutation: { mutate: update, isPending: false } as never,
      }),
    );
    render(<EditEndpointModal />);
    expect(
      screen.getByRole("heading", { name: "Edit endpoint" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue(endpoint.name);
    await user.clear(screen.getByLabelText("Name"));
    await user.type(screen.getByLabelText("Name"), "Renamed");
    await user.clear(screen.getByLabelText("Forward URL (optional)"));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith({
        id: endpoint.id,
        name: "Renamed",
        forwardUrl: null,
      }),
    );
  });
});
