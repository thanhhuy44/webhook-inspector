import type { ReactNode } from "react";

import { ForwardStatusBadge } from "@/components/status-badges";
import { Badge } from "@/components/ui/badge";
import type { DeliveryAttempt } from "@/features/delivery/context";
import { formatDuration, formatTimestamp } from "@/lib/format";

const triggerLabels: Record<DeliveryAttempt["trigger"], string> = {
  initial: "Initial",
  replay: "Replay",
  retry: "Retry",
};

export interface AttemptsTimelineProps {
  attempts: DeliveryAttempt[];
}

export const AttemptsTimeline = ({
  attempts,
}: AttemptsTimelineProps): ReactNode => {
  if (attempts.length === 0) {
    return (
      <div className="rounded-xl border border-dashed p-6 text-center">
        <p className="font-medium">No forwarding attempts yet.</p>
        <p className="text-muted-foreground mt-1 text-sm leading-6">
          Attempts appear here when this endpoint starts forwarding or a replay
          is queued.
        </p>
      </div>
    );
  }

  return (
    <ol aria-label="Forwarding attempts" className="space-y-2">
      {attempts.map((attempt: DeliveryAttempt) => (
        <li key={attempt.id} className="bg-card rounded-xl border p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-semibold">
                Attempt #{attempt.attemptNumber}
              </h3>
              <Badge variant="outline">{triggerLabels[attempt.trigger]}</Badge>
              <ForwardStatusBadge status={attempt.status} />
              {attempt.retryCount > 0 ? (
                <span className="text-muted-foreground text-xs">
                  Retry #{attempt.retryCount}
                </span>
              ) : null}
            </div>
            <span className="text-muted-foreground text-xs">
              {formatTimestamp(
                attempt.finishedAt ?? attempt.startedAt ?? attempt.createdAt,
              )}
            </span>
          </div>

          <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-muted-foreground text-xs">HTTP status</dt>
              <dd className="mt-1 font-mono tabular-nums">
                {attempt.responseStatus ?? "—"}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground text-xs">Duration</dt>
              <dd className="mt-1 tabular-nums">
                {formatDuration(attempt.durationMs)}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground text-xs">Started</dt>
              <dd className="mt-1 text-xs">
                {attempt.startedAt
                  ? formatTimestamp(attempt.startedAt)
                  : "Not started"}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground text-xs">Finished</dt>
              <dd className="mt-1 text-xs">
                {attempt.finishedAt
                  ? formatTimestamp(attempt.finishedAt)
                  : "Not finished"}
              </dd>
            </div>
          </dl>

          {attempt.error ? (
            <p className="text-destructive mt-3 text-sm">
              Error: <code className="font-mono">{attempt.error}</code>
            </p>
          ) : null}

          {attempt.responseSnippet !== null ? (
            <details className="mt-3 text-sm">
              <summary className="focus-visible:ring-ring cursor-pointer rounded-sm font-medium focus-visible:ring-2">
                Response snippet
              </summary>
              <pre className="bg-muted/40 mt-2 overflow-x-auto rounded-lg border p-3 font-mono text-xs leading-6 break-words whitespace-pre-wrap">
                <code>{attempt.responseSnippet || "(empty response)"}</code>
              </pre>
            </details>
          ) : null}
        </li>
      ))}
    </ol>
  );
};
