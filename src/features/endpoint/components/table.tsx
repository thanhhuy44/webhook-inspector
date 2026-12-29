import type { ReactNode } from "react";

import { Link } from "@tanstack/react-router";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";

import { CopyButton } from "@/components/copy-button";
import { Badge } from "@/components/ui/badge";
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
  type EndpointListItem,
  useEndpointContext,
} from "@/features/endpoint/context";
import { formatTimestamp } from "@/lib/format";
import { cn } from "@/lib/utils";

const absoluteUrl = (path: string): string =>
  typeof window === "undefined" ? path : `${window.location.origin}${path}`;

const StatusBadge = ({ active }: { active: boolean }): ReactNode =>
  active ? (
    <Badge className="bg-emerald-600/15 text-emerald-800 dark:text-emerald-400">
      Active
    </Badge>
  ) : (
    <Badge variant="secondary">Disabled</Badge>
  );

export const EndpointTable = (): ReactNode => {
  const { listQuery, setAction, setPage } = useEndpointContext();
  const { data: response, isLoading, isError, refetch } = listQuery;
  const items: EndpointListItem[] = response?.data ?? [];
  const pagination = response?.pagination ?? {
    page: 1,
    limit: 20,
    total: 0,
  };
  const totalPages = Math.max(
    1,
    Math.ceil(pagination.total / Math.max(1, pagination.limit)),
  );

  if (isError) {
    return (
      <div
        role="alert"
        className="border-destructive/20 bg-destructive/10 flex flex-col items-start gap-3 rounded-xl border p-5 text-sm"
      >
        <div>
          <p className="text-red-700 dark:text-destructive font-medium">
            Could not load endpoints.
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
    );
  }

  const showInitialLoading = isLoading && !response;
  const showingFrom =
    pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.limit + 1;
  const showingTo = Math.min(
    pagination.page * pagination.limit,
    pagination.total,
  );

  return (
    <div className="space-y-3">
      <div className="bg-card overflow-hidden rounded-xl border">
        <Table aria-label="Endpoints">
          <TableHeader>
            <TableRow>
              <TableHead className="min-w-44">Name</TableHead>
              <TableHead className="min-w-64">Ingest URL</TableHead>
              <TableHead className="min-w-48">Forwarding</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Deliveries</TableHead>
              <TableHead className="min-w-44">Created</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {showInitialLoading ? (
              <TableRow>
                <TableCell colSpan={7} className="p-4">
                  <span
                    role="status"
                    aria-label="Loading endpoints"
                    className="sr-only"
                  >
                    Loading endpoints
                  </span>
                  <div className="space-y-3" aria-hidden="true">
                    {[0, 1, 2].map((row: number) => (
                      <div
                        key={row}
                        className="grid grid-cols-1 gap-3 sm:grid-cols-4"
                      >
                        <Skeleton className="h-6 w-40" />
                        <Skeleton className="h-6 w-56" />
                        <Skeleton className="h-6 w-32" />
                        <Skeleton className="h-6 w-24" />
                      </div>
                    ))}
                  </div>
                </TableCell>
              </TableRow>
            ) : items.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="p-6 text-center sm:p-8">
                  <div className="mx-auto max-w-sm space-y-3">
                    <p className="font-medium">No endpoints yet.</p>
                    <p className="text-muted-foreground text-sm leading-6">
                      Create your first endpoint to get an ingest URL and
                      signing secret.
                    </p>
                    <Button
                      type="button"
                      className="min-h-11 sm:min-h-9"
                      onClick={(): void => setAction("create")}
                    >
                      Create your first endpoint
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              items.map((item: EndpointListItem) => {
                const ingestPath = `/hooks/${item.slug}`;
                return (
                  <TableRow key={item.id}>
                    <TableCell className="font-medium">
                      <Link
                        to="/endpoints/$endpointId"
                        params={{ endpointId: item.id }}
                        className="focus-visible:ring-ring rounded-sm underline-offset-4 hover:underline focus-visible:ring-2"
                      >
                        {item.name}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1">
                        <code className="bg-muted rounded px-2 py-1 font-mono text-xs">
                          {ingestPath}
                        </code>
                        <CopyButton
                          value={absoluteUrl(ingestPath)}
                          label={`Ingest URL for ${item.name}`}
                        />
                      </div>
                    </TableCell>
                    <TableCell>
                      {item.forwardUrl ? (
                        <span
                          className="text-muted-foreground block max-w-56 truncate text-sm"
                          title={item.forwardUrl}
                        >
                          {item.forwardUrl}
                        </span>
                      ) : (
                        <span className="text-muted-foreground text-sm">
                          Not forwarding
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <StatusBadge active={item.active} />
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {item.deliveryCount}
                    </TableCell>
                    <TableCell className="text-muted-foreground text-sm">
                      {formatTimestamp(item.createdAt)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Link
                        to="/endpoints/$endpointId"
                        params={{ endpointId: item.id }}
                        aria-label={`Open ${item.name}`}
                        className={cn(
                          buttonVariants({ variant: "outline", size: "sm" }),
                          "min-h-9",
                        )}
                      >
                        Open
                      </Link>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      {!showInitialLoading && !isError ? (
        <div className="text-muted-foreground flex flex-col gap-2 px-1 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p>
            Showing{" "}
            <span className="text-foreground font-medium">{showingFrom}</span>{" "}
            to <span className="text-foreground font-medium">{showingTo}</span>{" "}
            of{" "}
            <span className="text-foreground font-medium">
              {pagination.total}
            </span>{" "}
            endpoints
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
    </div>
  );
};
