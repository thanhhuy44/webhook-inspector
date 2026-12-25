import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { DeliveryBodyPanel } from "@/features/delivery/components/delivery-body";
import { stubClipboard } from "@/test/clipboard";

describe("DeliveryBodyPanel component", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("pretty-prints valid JSON and copies the original raw body", async () => {
    const user = userEvent.setup();
    const writeText = stubClipboard();
    const raw = '{"event":"ping","nested":{"value":2}}';
    const { container } = render(
      <DeliveryBodyPanel bodyText={raw} isBinary={false} />,
    );

    expect(screen.getByText("JSON")).toBeInTheDocument();
    const expected = JSON.stringify(JSON.parse(raw), null, 2);
    expect(container.querySelector("pre code")?.textContent).toBe(expected);

    await user.click(screen.getByRole("button", { name: "Copy Body" }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(raw);
    });
  });

  it("preserves raw text and whitespace for non-JSON bodies", () => {
    const raw = "  plain text\r\n\tindented  \n";
    const { container } = render(
      <DeliveryBodyPanel bodyText={raw} isBinary={false} />,
    );

    expect(screen.getByText("Text")).toBeInTheDocument();
    expect(container.querySelector("pre code")?.textContent).toBe(raw);
    expect(screen.queryByText("JSON")).not.toBeInTheDocument();
  });

  it("labels an empty body", () => {
    const { container } = render(
      <DeliveryBodyPanel bodyText="" isBinary={false} />,
    );

    expect(container.querySelector("pre code")?.textContent).toBe(
      "(empty body)",
    );
  });

  it("shows base64 for binary payloads and copies it", async () => {
    const user = userEvent.setup();
    const writeText = stubClipboard();
    const base64 = "AP/DKAo=";
    render(<DeliveryBodyPanel bodyText={null} bodyBase64={base64} isBinary />);

    expect(screen.getByText(/binary payload/i)).toBeInTheDocument();
    expect(screen.getByText(base64)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Copy Base64 body" }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(base64);
    });
  });
});
