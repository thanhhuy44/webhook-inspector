import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CopyButton } from "@/components/copy-button";
import { stubClipboard } from "@/test/clipboard";

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

describe("CopyButton component", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("copies its value and announces success", async () => {
    const user = userEvent.setup();
    const writeText = stubClipboard();
    render(
      <CopyButton value="https://example.com/hooks/abc" label="Ingest URL" />,
    );

    await user.click(screen.getByRole("button", { name: "Copy Ingest URL" }));

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith("https://example.com/hooks/abc");
      expect(toast.success).toHaveBeenCalledWith("Ingest URL copied.");
    });
  });

  it("shows an error toast when copying is unavailable", async () => {
    const user = userEvent.setup();
    stubClipboard().mockRejectedValue(new Error("Clipboard unavailable"));
    render(<CopyButton value="value" label="Secret" />);

    await user.click(screen.getByRole("button", { name: "Copy Secret" }));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("Could not copy Secret.");
    });
  });
});
