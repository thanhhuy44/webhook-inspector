import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
  type Action,
  useEndpointDetailContext,
} from "@/features/endpoint/context";

export const EndpointControls = (): ReactNode => {
  const {
    endpointQuery,
    updateMutation,
    deleteMutation,
    rotateMutation,
    setAction,
    setSelectedEndpoint,
    setRotationOpen,
  } = useEndpointDetailContext();
  const endpoint = endpointQuery.data;
  const isPending =
    updateMutation.isPending ||
    deleteMutation.isPending ||
    rotateMutation.isPending;

  const open = (action: Action): void => {
    if (endpoint) {
      setSelectedEndpoint(endpoint);
      setAction(action);
    }
  };

  if (!endpoint || endpointQuery.isError) {
    return null;
  }
  return (
    <div
      className="flex flex-wrap items-center gap-2"
      aria-label="Endpoint controls"
    >
      <Button
        type="button"
        role="switch"
        aria-label="Endpoint active"
        aria-checked={endpoint.active}
        variant="outline"
        className="min-h-11 sm:min-h-9"
        disabled={isPending}
        onClick={(): void =>
          updateMutation.mutate({ id: endpoint.id, active: !endpoint.active })
        }
      >
        {endpoint.active ? "Enabled" : "Disabled"}
      </Button>
      <Button
        type="button"
        variant="outline"
        className="min-h-11 sm:min-h-9"
        disabled={isPending}
        onClick={(): void => open("update")}
      >
        Edit endpoint
      </Button>
      <Button
        type="button"
        variant="outline"
        className="min-h-11 sm:min-h-9"
        disabled={isPending}
        onClick={(): void => setRotationOpen(true)}
      >
        Rotate secret
      </Button>
      <Button
        type="button"
        variant="destructive"
        className="min-h-11 sm:min-h-9"
        disabled={isPending}
        onClick={(): void => open("delete")}
      >
        Delete endpoint
      </Button>
    </div>
  );
};
