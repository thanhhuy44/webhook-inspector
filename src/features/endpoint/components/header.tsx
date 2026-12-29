import type { ReactNode } from "react";

import { PlusIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useEndpointContext } from "@/features/endpoint/context";

export const EndpointHeader = (): ReactNode => {
  const { setAction } = useEndpointContext();

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Endpoints</h1>
        <p className="text-muted-foreground max-w-2xl text-sm leading-6">
          Receive webhooks at a unique URL, check their signatures, and forward
          them to your own receiver.
        </p>
      </div>
      <Button
        type="button"
        className="min-h-11 shrink-0 px-4 sm:min-h-9"
        onClick={(): void => setAction("create")}
      >
        <PlusIcon className="size-4" aria-hidden="true" />
        New endpoint
      </Button>
    </div>
  );
};
