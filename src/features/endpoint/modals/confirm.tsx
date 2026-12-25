import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useEndpointDetailContext } from "@/features/endpoint/context";

export const EndpointConfirmModals = (): ReactNode => {
  const {
    action,
    selectedEndpoint,
    setAction,
    setSelectedEndpoint,
    rotationOpen,
    setRotationOpen,
    endpointQuery,
    deleteMutation,
    rotateMutation,
  } = useEndpointDetailContext();
  const deleting = action === "delete" && selectedEndpoint !== null;
  const endpoint = deleting ? selectedEndpoint : endpointQuery.data;
  const isPending = deleting
    ? deleteMutation.isPending
    : rotateMutation.isPending;
  const isOpen = (deleting || rotationOpen) && Boolean(endpoint);

  const close = (): void => {
    if (isPending) {
      return;
    }
    setAction(null);
    setSelectedEndpoint(null);
    setRotationOpen(false);
  };

  const confirm = (): void => {
    if (!endpoint) {
      return;
    }
    if (deleting) {
      deleteMutation.mutate({ id: endpoint.id });
    } else {
      rotateMutation.mutate({ id: endpoint.id });
    }
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open: boolean): void => {
        if (!open) close();
      }}
    >
      <DialogContent
        role="alertdialog"
        showCloseButton={false}
        className="sm:max-w-md"
      >
        <DialogHeader>
          <DialogTitle>
            {deleting ? "Delete endpoint?" : "Rotate signing secret?"}
          </DialogTitle>
          <DialogDescription>
            {deleting
              ? `Deleting "${endpoint?.name ?? ""}" permanently deletes its deliveries, attempts, and queued jobs. This cannot be undone.`
              : "The old secret will stop verifying new deliveries immediately. Update your sender with the new secret. Stored deliveries will not change."}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            autoFocus
            disabled={isPending}
            onClick={close}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant={deleting ? "destructive" : "default"}
            className="min-h-11"
            disabled={isPending}
            onClick={confirm}
          >
            {isPending
              ? deleting
                ? "Deleting endpoint..."
                : "Rotating secret..."
              : deleting
                ? "Delete endpoint"
                : "Rotate secret"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
