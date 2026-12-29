import { useState } from "react";
import type { ReactNode } from "react";

import { Link } from "@tanstack/react-router";
import { ArrowLeftIcon, EyeIcon, EyeOffIcon } from "lucide-react";

import { CopyButton } from "@/components/copy-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useEndpointDetailContext } from "@/features/endpoint/context";

const absoluteUrl = (path: string): string =>
  typeof window === "undefined" ? path : `${window.location.origin}${path}`;

const SecretField = ({ secret }: { secret: string }): ReactNode => {
  const [revealed, setRevealed] = useState(false);

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <code className="bg-muted min-w-0 flex-1 rounded-md px-3 py-2 font-mono text-sm break-all">
          {revealed ? secret : "••••••••"}
        </code>
        <Button
          type="button"
          variant="outline"
          className="min-h-11 px-3 sm:min-h-9"
          aria-pressed={revealed}
          onClick={(): void => setRevealed((value: boolean): boolean => !value)}
        >
          {revealed ? (
            <EyeOffIcon className="size-4" aria-hidden="true" />
          ) : (
            <EyeIcon className="size-4" aria-hidden="true" />
          )}
          {revealed ? "Hide secret" : "Reveal secret"}
        </Button>
        <CopyButton value={secret} label="Signing secret" variant="outline" />
      </div>
      <p className="text-muted-foreground text-xs leading-5">
        Use this secret for HMAC-SHA256 verification of{" "}
        <code className="font-mono">X-Webhook-Signature</code>.
      </p>
    </div>
  );
};

export const IngestSecretPanel = (): ReactNode => {
  const { endpointQuery } = useEndpointDetailContext();
  const { data: endpoint, isLoading, isError, refetch } = endpointQuery;

  if (isLoading && !endpoint) {
    return (
      <div className="space-y-4" role="status" aria-label="Loading endpoint">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-9 w-64" />
        <Skeleton className="h-28 w-full" />
      </div>
    );
  }

  if (isError || !endpoint) {
    return (
      <div
        role="alert"
        className="border-destructive/20 bg-destructive/10 flex flex-col items-start gap-3 rounded-xl border p-5 text-sm"
      >
        <p className="text-red-700 dark:text-destructive font-medium">
          Could not load endpoint.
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
            className="focus-visible:ring-ring inline-flex min-h-11 items-center rounded-md px-3 text-sm underline underline-offset-4 focus-visible:ring-2 sm:min-h-9"
          >
            Back to endpoints
          </Link>
        </div>
      </div>
    );
  }

  return (
    <section className="space-y-4">
      <div className="space-y-2.5">
        <Link
          to="/endpoints"
          className="text-muted-foreground focus-visible:ring-ring inline-flex min-h-9 items-center gap-1 rounded-md text-sm underline-offset-4 hover:underline focus-visible:ring-2"
        >
          <ArrowLeftIcon className="size-4" aria-hidden="true" />
          Endpoints
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="min-w-0 text-2xl font-semibold tracking-tight [overflow-wrap:anywhere]">
            {endpoint.name}
          </h1>
          {endpoint.active ? (
            <Badge className="bg-emerald-600/15 text-emerald-800 dark:text-emerald-400">
              Active
            </Badge>
          ) : (
            <Badge variant="secondary">Disabled</Badge>
          )}
        </div>
        <p className="text-muted-foreground text-sm [overflow-wrap:anywhere]">
          {endpoint.forwardUrl
            ? `Forwards to ${endpoint.forwardUrl}`
            : "Not forwarding to a downstream URL."}
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Ingest &amp; signing</CardTitle>
          <CardDescription>
            Send POST requests to this URL. Every delivery is stored before any
            forwarding begins.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <h2 className="text-sm font-medium">Ingest URL</h2>
            <div className="flex flex-wrap items-center gap-2">
              <code className="bg-muted min-w-0 flex-1 rounded-md px-3 py-2 font-mono text-sm break-all">
                {endpoint.ingestPath}
              </code>
              <CopyButton
                value={absoluteUrl(endpoint.ingestPath)}
                label="Ingest URL"
                variant="outline"
              />
            </div>
            <p className="text-muted-foreground text-xs leading-5">
              Copy uses the current site address as the origin.
            </p>
          </div>
          <div className="space-y-1.5">
            <h2 className="text-sm font-medium">Signing secret</h2>
            <SecretField key={endpoint.secret} secret={endpoint.secret} />
          </div>
        </CardContent>
      </Card>
    </section>
  );
};
