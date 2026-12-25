import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ForwardStatusBadge, SignatureBadge } from "@/components/status-badges";

describe("webhook status badges", () => {
  it.each([
    ["valid", "Valid"],
    ["invalid", "Invalid"],
    ["missing", "Missing"],
  ] as const)("labels the %s signature status as %s", (status, label) => {
    render(<SignatureBadge status={status} />);
    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it.each([
    ["succeeded", "Succeeded"],
    ["failed", "Failed"],
    ["running", "Running"],
    ["pending", "Pending"],
    ["not_forwarded", "Not forwarded"],
  ] as const)("labels the %s forwarding status as %s", (status, label) => {
    render(<ForwardStatusBadge status={status} />);
    expect(screen.getByText(label)).toBeInTheDocument();
  });
});
