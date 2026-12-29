import type { ReactNode } from "react";

import { Link } from "@tanstack/react-router";
import { ArrowLeftIcon, RefreshCwIcon } from "lucide-react";

import {
  type ForwardBadgeStatus,
  ForwardStatusBadge,
  SignatureBadge,
} from "@/components/status-badges";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  type DeliveryAttempt,
  useDeliveryContext,
} from "@/features/delivery/context";
import { formatBytes, formatTimestamp } from "@/lib/format";
import { cn } from "@/lib/utils";

const latestAttemptOf = (
  attempts: DeliveryAttempt[],
): DeliveryAttempt | null => {
  let latest: DeliveryAttempt | null = null;
  for (const attempt of attempts) {
    if (!latest || attempt.attemptNumber > latest.attemptNumber) {
      latest = attempt;
    }
  }
  return latest;
};

export const DeliverySummary = (): ReactNode => {
  const { deliveryQuery, replayMutation } = useDeliveryContext();
  const { data: delivery, isLoading, isError, refetch } = deliveryQuery;

  if (isLoading && !delivery) {
    return (
      <div className="space-y-4" role="status" aria-label="Loading delivery">
        <Skeleton className="h-5 w-36" />
        <Skeleton className="h-9 w-56" />
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((card: number) => (
            <Skeleton key={card} className="h-24 w-full" />
          ))}
        </div>
      </div>
    );
  }

  if (isError || !delivery) {
    return (
      <div
        role="alert"
        className="border-destructive/20 bg-destructive/10 flex flex-col items-start gap-3 rounded-xl border p-5 text-sm"
      >
        <p className="text-red-700 dark:text-destructive font-medium">
          Could not load delivery.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11 sm:min-h-9"
            onClick={(): void => {
              void refetch();
            }}
          >
            Try again
          </Button>
          <Link
            to="/endpoints"
            className="focus-visible:ring-ring inline-flex min-h-11 items-center rounded-md px-3 underline underline-offset-4 focus-visible:ring-2 sm:min-h-9"
          >
            Back to endpoints
          </Link>
        </div>
      </div>
    );
  }

  const latestAttempt = latestAttemptOf(delivery.attempts);
  const forwardStatus: ForwardBadgeStatus =
    delivery.endpoint.forwardUrl === null
      ? "not_forwarded"
      : (latestAttempt?.status ?? "not_forwarded");
  const canReplay =
    delivery.endpoint.active && delivery.endpoint.forwardUrl !== null;
  const replayHint = !delivery.endpoint.active
    ? "Activate this endpoint before replaying deliveries."
    : delivery.endpoint.forwardUrl === null
      ? "Set a forward URL before replaying deliveries."
      : null;
  const isReplaying = replayMutation.isPending;

  return (
    <section className="space-y-4" aria-labelledby="delivery-heading">
      <div className="space-y-2.5">
        <Link
          to="/endpoints/$endpointId"
          params={{ endpointId: delivery.endpointId }}
          className="text-muted-foreground focus-visible:ring-ring inline-flex min-h-9 items-center gap-1 rounded-md text-sm underline-offset-4 hover:underline focus-visible:ring-2"
        >
          <ArrowLeftIcon className="size-4" aria-hidden="true" />
          Back to {delivery.endpoint.name}
        </Link>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-1">
            <h1
              id="delivery-heading"
              className="text-2xl font-semibold tracking-tight"
            >
              Delivery{" "}
              <span className="font-mono text-lg font-normal text-muted-foreground">
                {delivery.id.slice(0, 8)}
              </span>
            </h1>
            <p className="text-muted-foreground text-sm">
              {delivery.endpoint.name} ·{" "}
              <code className="font-mono">{delivery.endpoint.slug}</code>
            </p>
          </div>
          <div className="flex flex-col items-start gap-2 sm:items-end">
            <Button
              type="button"
              className="min-h-11 px-4"
              disabled={!canReplay || isReplaying}
              title={replayHint ?? "Send the stored body and headers again."}
              aria-describedby={replayHint ? "replay-hint" : undefined}
              onClick={(): void => {
                replayMutation.mutate({ deliveryId: delivery.id });
              }}
            >
              <RefreshCwIcon
                className={cn(
                  "size-4",
                  isReplaying && "motion-safe:animate-spin",
                )}
                aria-hidden="true"
              />
              {isReplaying ? "Queuing replay..." : "Replay delivery"}
            </Button>
            {replayHint ? (
              <p
                id="replay-hint"
                className="text-muted-foreground max-w-xs text-xs leading-5 sm:text-right"
              >
                {replayHint}
              </p>
            ) : null}
          </div>
        </div>
      </div>

      <dl className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        <div className="bg-card rounded-xl border p-3">
          <dt className="text-muted-foreground text-xs font-medium">
            Signature
          </dt>
          <dd className="mt-1.5 flex flex-wrap items-center gap-2">
            <SignatureBadge status={delivery.signatureStatus} />
            {delivery.signatureHeader ? (
              <span className="text-muted-foreground font-mono text-xs">
                {delivery.signatureHeader.slice(0, 19)}
                {delivery.signatureHeader.length > 19 ? "…" : ""}
              </span>
            ) : null}
          </dd>
        </div>
        <div className="bg-card rounded-xl border p-3">
          <dt className="text-muted-foreground text-xs font-medium">
            Forwarding
          </dt>
          <dd className="mt-1.5 flex flex-wrap items-center gap-2">
            <ForwardStatusBadge status={forwardStatus} />
            {latestAttempt?.responseStatus != null ? (
              <span className="text-muted-foreground text-xs tabular-nums">
                HTTP {latestAttempt.responseStatus}
              </span>
            ) : null}
            {latestAttempt ? (
              <span className="text-muted-foreground text-xs">
                Attempt #{latestAttempt.attemptNumber}
              </span>
            ) : null}
          </dd>
        </div>
        <div className="bg-card rounded-xl border p-3">
          <dt className="text-muted-foreground text-xs font-medium">
            Received
          </dt>
          <dd className="mt-1.5 text-sm">
            {formatTimestamp(delivery.receivedAt)}
          </dd>
        </div>
        <div className="bg-card rounded-xl border p-3">
          <dt className="text-muted-foreground text-xs font-medium">Method</dt>
          <dd className="mt-1.5 font-mono text-sm">{delivery.method}</dd>
        </div>
        <div className="bg-card rounded-xl border p-3">
          <dt className="text-muted-foreground text-xs font-medium">
            Body size
          </dt>
          <dd className="mt-1.5 text-sm">{formatBytes(delivery.bodySize)}</dd>
        </div>
        <div className="bg-card min-w-0 rounded-xl border p-3">
          <dt className="text-muted-foreground text-xs font-medium">
            Content type
          </dt>
          <dd className="mt-1.5 font-mono text-sm break-all">
            {delivery.contentType ?? "Not provided"}
          </dd>
        </div>
      </dl>
    </section>
  );
};
