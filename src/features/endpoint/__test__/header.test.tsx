import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { EndpointHeader } from "@/features/endpoint/components/header";
import * as ContextModule from "@/features/endpoint/context";
import { endpointContextFixture } from "@/test/ui-fixtures";

describe("EndpointHeader component", () => {
  const setAction = vi.fn();

  beforeEach(() => {
    setAction.mockReset();
    vi.spyOn(ContextModule, "useEndpointContext").mockReturnValue(
      endpointContextFixture({ setAction }),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("opens the create endpoint modal from the primary action", async () => {
    const user = userEvent.setup();
    render(<EndpointHeader />);

    expect(
      screen.getByRole("heading", { name: "Endpoints", level: 1 }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "New endpoint" }));

    expect(setAction).toHaveBeenCalledWith("create");
  });
});
