import type { ReactNode } from "react";

import { Link } from "@tanstack/react-router";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";

import { CopyButton } from "@/components/copy-button";
import { ForwardStatusBadge, SignatureBadge } from "@/components/status-badges";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  type DeliveryListItem,
  useEndpointDetailContext,
} from "@/features/endpoint/context";
import { formatBytes, formatTimestamp } from "@/lib/format";
import { cn } from "@/lib/utils";

export const EndpointDeliveriesTable = (): ReactNode => {
  const { endpointId, endpointQuery, deliveriesQuery, setPage, searchParams } =
    useEndpointDetailContext();
  const { data: response, isLoading, isError, refetch } = deliveriesQuery;
  const items = response?.data ?? [];
  const pagination = response?.pagination ?? {
    page: 1,
    limit: 20,
    total: 0,
  };
  const totalPages = Math.max(
    1,
    Math.ceil(pagination.total / Math.max(1, pagination.limit)),
  );
  const showInitialLoading = isLoading && !response;
  const showingFrom =
    pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.limit + 1;
  const showingTo = Math.min(
    pagination.page * pagination.limit,
    pagination.total,
  );
  const filtered = Boolean(
    searchParams.q ||
    searchParams.signatureStatus ||
    searchParams.forwardStatus,
  );
  const ingestPath = endpointQuery.data?.ingestPath;
  const ingestUrl =
    typeof window === "undefined"
      ? ingestPath
      : `${window.location.origin}${ingestPath ?? ""}`;
  const curl = `curl -X POST '${ingestUrl ?? ""}' -H 'Content-Type: application/json' -d '{"hello":"world"}'`;

  return (
    <section className="space-y-3" aria-labelledby="deliveries-heading">
      <div>
        <h2
          id="deliveries-heading"
          className="text-lg font-semibold tracking-tight"
        >
          Deliveries
        </h2>
        <p className="text-muted-foreground mt-0.5 text-sm">
          Captured requests appear here automatically.
        </p>
      </div>

      {isError ? (
        <div
          role="alert"
          className="border-destructive/20 bg-destructive/10 flex flex-col items-start gap-3 rounded-xl border p-5 text-sm"
        >
          <div>
            <p className="text-red-700 dark:text-destructive font-medium">
              Could not load deliveries.
            </p>
            <p className="text-foreground mt-1">
              Check your connection and try again.
            </p>
          </div>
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
        </div>
      ) : (
        <>
          <div className="bg-card overflow-hidden rounded-xl border">
            {!showInitialLoading && items.length === 0 ? (
              <div className="mx-auto max-w-xl space-y-3 p-5 text-center sm:p-6">
                <p className="font-medium">
                  {filtered
                    ? "No deliveries match these filters."
                    : "No deliveries yet."}
                </p>
                <p className="text-muted-foreground text-sm leading-6">
                  {filtered
                    ? "Try different filters or clear your search."
                    : "Send a POST request to the ingest URL above to capture your first webhook."}
                </p>
                {!filtered && ingestPath ? (
                  <>
                    <pre className="bg-muted rounded-lg p-3 text-left font-mono text-xs break-all whitespace-pre-wrap">
                      {curl}
                    </pre>
                    <div className="flex items-center justify-center gap-2">
                      <CopyButton
                        value={curl}
                        label="curl example"
                        variant="outline"
                      />
                      <span className="text-muted-foreground text-xs">
                        Unsigned requests show a Missing signature.
                      </span>
                    </div>
                  </>
                ) : null}
              </div>
            ) : (
              <Table aria-label="Deliveries">
                <TableHeader>
                  <TableRow>
                    <TableHead className="min-w-44">Received</TableHead>
                    <TableHead>Signature</TableHead>
                    <TableHead>Forwarding</TableHead>
                    <TableHead className="text-right">Size</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {showInitialLoading ? (
                    <TableRow>
                      <TableCell colSpan={5} className="p-4">
                        <span
                          role="status"
                          aria-label="Loading deliveries"
                          className="sr-only"
                        >
                          Loading deliveries
                        </span>
                        <div className="space-y-3" aria-hidden="true">
                          {[0, 1, 2].map((row: number) => (
                            <div
                              key={row}
                              className="grid grid-cols-1 gap-3 sm:grid-cols-4"
                            >
                              <Skeleton className="h-6 w-40" />
                              <Skeleton className="h-6 w-24" />
                              <Skeleton className="h-6 w-32" />
                              <Skeleton className="h-6 w-16" />
                            </div>
                          ))}
                        </div>
                      </TableCell>
                    </TableRow>
                  ) : (
                    items.map((item: DeliveryListItem) => (
                      <TableRow key={item.id}>
                        <TableCell className="text-sm">
                          {formatTimestamp(item.receivedAt)}
                        </TableCell>
                        <TableCell>
                          <SignatureBadge status={item.signatureStatus} />
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap items-center gap-2">
                            <ForwardStatusBadge status={item.forwardStatus} />
                            {item.latestResponseStatus !== null ? (
                              <span className="text-muted-foreground text-xs tabular-nums">
                                HTTP {item.latestResponseStatus}
                              </span>
                            ) : null}
                          </div>
                        </TableCell>
                        <TableCell className="text-right text-sm tabular-nums">
                          {formatBytes(item.bodySize)}
                        </TableCell>
                        <TableCell className="text-right">
                          <Link
                            to="/endpoints/$endpointId/deliveries/$deliveryId"
                            params={{ endpointId, deliveryId: item.id }}
                            aria-label={`Open delivery ${item.id.slice(0, 8)}`}
                            className={cn(
                              buttonVariants({
                                variant: "outline",
                                size: "sm",
                              }),
                              "min-h-9",
                            )}
                          >
                            Inspect
                          </Link>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            )}
          </div>

          {!showInitialLoading ? (
            <div className="text-muted-foreground flex flex-col gap-2 px-1 text-sm sm:flex-row sm:items-center sm:justify-between">
              <p>
                Showing{" "}
                <span className="text-foreground font-medium">
                  {showingFrom}
                </span>{" "}
                to{" "}
                <span className="text-foreground font-medium">{showingTo}</span>{" "}
                of{" "}
                <span className="text-foreground font-medium">
                  {pagination.total}
                </span>{" "}
                deliveries
              </p>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 sm:min-h-9"
                  disabled={pagination.page <= 1 || isLoading}
                  onClick={(): void => setPage(pagination.page - 1)}
                >
                  <ChevronLeftIcon className="size-4" aria-hidden="true" />
                  Previous
                </Button>
                <span className="px-2 text-sm">
                  Page {pagination.page} of {totalPages}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 sm:min-h-9"
                  disabled={pagination.page >= totalPages || isLoading}
                  onClick={(): void => setPage(pagination.page + 1)}
                >
                  Next
                  <ChevronRightIcon className="size-4" aria-hidden="true" />
                </Button>
              </div>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
};
