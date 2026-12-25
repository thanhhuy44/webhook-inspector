import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { AttemptsTimeline } from "@/features/delivery/components/attempts-timeline";
import { deliveryAttemptFixture } from "@/test/ui-fixtures";

describe("AttemptsTimeline component", () => {
  it("renders an empty state when nothing was forwarded", () => {
    render(<AttemptsTimeline attempts={[]} />);

    expect(screen.getByText("No forwarding attempts yet.")).toBeInTheDocument();
  });

  it("renders attempt status, trigger, HTTP code, duration, error and snippet", () => {
    render(
      <AttemptsTimeline
        attempts={[
          deliveryAttemptFixture({
            id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
            attemptNumber: 2,
            retryCount: 1,
            trigger: "retry",
            status: "succeeded",
            responseStatus: 200,
            responseSnippet: '{"ok":true,"message":"accepted"}',
            durationMs: 42,
          }),
          deliveryAttemptFixture({
            id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
            attemptNumber: 1,
            retryCount: 0,
            trigger: "initial",
            status: "failed",
            responseStatus: 502,
            error: "http_502",
            responseSnippet: null,
            durationMs: 20,
            startedAt: "2026-12-24T12:00:01.000Z",
            finishedAt: "2026-12-24T12:00:01.020Z",
          }),
        ]}
      />,
    );

    const list = screen.getByRole("list", { name: "Forwarding attempts" });
    expect(list).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Attempt #1" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Attempt #2" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Initial")).toBeInTheDocument();
    expect(screen.getByText("Retry")).toBeInTheDocument();
    expect(screen.getByText("Retry #1")).toBeInTheDocument();
    expect(screen.getByText("Failed")).toBeInTheDocument();
    expect(screen.getByText("Succeeded")).toBeInTheDocument();
    expect(screen.getByText("502")).toBeInTheDocument();
    expect(screen.getByText("200")).toBeInTheDocument();
    expect(screen.getByText("20 ms")).toBeInTheDocument();
    expect(screen.getByText("42 ms")).toBeInTheDocument();
    expect(screen.getByText("http_502")).toBeInTheDocument();
    expect(screen.getByText("Response snippet")).toBeInTheDocument();
    expect(
      screen.getByText('{"ok":true,"message":"accepted"}'),
    ).toBeInTheDocument();
    const failedAttempt = screen.getByText("Failed").closest("li");
    expect(failedAttempt).not.toBeNull();
    expect(failedAttempt).toHaveTextContent("2026-12-24 12:00:01 UTC");
  });

  it("renders pending attempts with missing response values", () => {
    render(
      <AttemptsTimeline
        attempts={[
          deliveryAttemptFixture({
            trigger: "replay",
            status: "pending",
            responseStatus: null,
            responseSnippet: null,
            error: null,
            durationMs: null,
            startedAt: null,
            finishedAt: null,
            createdAt: "2026-12-24T12:00:00.000Z",
          }),
        ]}
      />,
    );

    expect(screen.getByText("Replay")).toBeInTheDocument();
    expect(screen.getByText("Pending")).toBeInTheDocument();
    expect(screen.getByText("Not recorded")).toBeInTheDocument();
    expect(screen.getByText("Not started")).toBeInTheDocument();
    expect(screen.getByText("Not finished")).toBeInTheDocument();
    expect(screen.getByText("—")).toBeInTheDocument();
    expect(screen.queryByText("Response snippet")).not.toBeInTheDocument();
  });
});
