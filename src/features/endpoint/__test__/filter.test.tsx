import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  DeliveryFilters,
  EndpointFilter,
} from "@/features/endpoint/components/filter";
import * as ContextModule from "@/features/endpoint/context";
import {
  endpointContextFixture,
  endpointDetailContextFixture,
} from "@/test/ui-fixtures";

describe("Endpoint filters", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("reads URL filters and updates signature, forwarding and page size", async () => {
    const user = userEvent.setup();
    const setFilters = vi.fn();
    vi.spyOn(ContextModule, "useEndpointDetailContext").mockReturnValue(
      endpointDetailContextFixture({
        searchParams: {
          page: 3,
          limit: 20,
          signatureStatus: "valid",
          forwardStatus: "failed",
          q: "order",
        },
        setFilters,
      }),
    );
    render(<DeliveryFilters />);
    expect(
      screen.getByRole("searchbox", { name: "Search deliveries" }),
    ).toHaveValue("order");
    expect(screen.getByLabelText("Signature status")).toHaveValue("valid");
    expect(screen.getByLabelText("Forward status")).toHaveValue("failed");
    await user.selectOptions(
      screen.getByLabelText("Signature status"),
      "invalid",
    );
    expect(setFilters).toHaveBeenCalledWith({ signatureStatus: "invalid" });
    await user.selectOptions(
      screen.getByLabelText("Forward status"),
      "not_forwarded",
    );
    expect(setFilters).toHaveBeenCalledWith({ forwardStatus: "not_forwarded" });
    await user.selectOptions(screen.getByLabelText("Per page"), "50");
    expect(setFilters).toHaveBeenCalledWith({ limit: 50 });
  });

  it("debounces delivery search by 500ms and cancels a pending search on reset", async () => {
    vi.useFakeTimers();
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const setFilters = vi.fn();
    const resetFilters = vi.fn();
    vi.spyOn(ContextModule, "useEndpointDetailContext").mockReturnValue(
      endpointDetailContextFixture({ setFilters, resetFilters }),
    );
    render(<DeliveryFilters />);
    const input = screen.getByRole("searchbox", { name: "Search deliveries" });
    // RTL 16's async wrapper drains a zero-ms timer automatically only in Jest.
    const typing = user.type(input, "order");
    await act(() => vi.advanceTimersByTimeAsync(0));
    await typing;
    await act(() => vi.advanceTimersByTimeAsync(499));
    expect(setFilters).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(setFilters).toHaveBeenCalledWith({ q: "order" });
    setFilters.mockClear();
    const nextTyping = user.type(input, " pending");
    await act(() => vi.advanceTimersByTimeAsync(0));
    await nextTyping;
    const resetting = user.click(
      screen.getByRole("button", { name: "Reset filters" }),
    );
    await act(() => vi.advanceTimersByTimeAsync(0));
    await resetting;
    expect(input).toHaveValue("");
    expect(resetFilters).toHaveBeenCalledOnce();
    await act(() => vi.advanceTimersByTimeAsync(600));
    expect(setFilters).not.toHaveBeenCalled();
  });

  it("keeps the input in sync with browser history without losing focus while typing", async () => {
    const user = userEvent.setup();
    const setFilters = vi.fn();
    const context = endpointDetailContextFixture({
      searchParams: { page: 1, limit: 20, q: "first" },
      setFilters,
    });
    vi.spyOn(ContextModule, "useEndpointDetailContext").mockReturnValue(
      context,
    );
    const { rerender } = render(<DeliveryFilters />);
    const input = screen.getByRole("searchbox", { name: "Search deliveries" });
    await user.click(input);
    vi.mocked(ContextModule.useEndpointDetailContext).mockReturnValue({
      ...context,
      searchParams: { page: 1, limit: 20, q: "back" },
    });
    rerender(<DeliveryFilters />);
    expect(input).toHaveValue("back");
    expect(input).toHaveFocus();
  });

  it("debounces endpoint name/slug search through the context", async () => {
    const user = userEvent.setup();
    const setFilters = vi.fn();
    vi.spyOn(ContextModule, "useEndpointContext").mockReturnValue(
      endpointContextFixture({ setFilters }),
    );
    render(<EndpointFilter />);
    await user.type(
      screen.getByRole("searchbox", { name: "Search endpoints" }),
      "orders",
    );
    expect(setFilters).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(setFilters).toHaveBeenCalledWith({ q: "orders" }),
    );
  });
});
