import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AttemptsTimeline } from "@/features/delivery/components/attempts-timeline";
import { DeliveryBodyPanel } from "@/features/delivery/components/delivery-body";
import { DeliveryHeadersPanel } from "@/features/delivery/components/delivery-headers";
import { useDeliveryContext } from "@/features/delivery/context";

export const DeliveryTabs = (): ReactNode => {
  const { deliveryQuery } = useDeliveryContext();
  const { data: delivery, isLoading, isError, refetch } = deliveryQuery;

  if (isLoading && !delivery) {
    return (
      <div
        className="space-y-3"
        role="status"
        aria-label="Loading delivery details"
      >
        <Skeleton className="h-11 w-64" />
        <Skeleton className="h-48 w-full" />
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
          Could not load delivery details.
        </p>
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

  return (
    <Tabs defaultValue="body" className="gap-3">
      <TabsList
        variant="line"
        className="h-auto w-full justify-start gap-1 overflow-x-auto border-b bg-transparent p-0"
      >
        <TabsTrigger
          value="body"
          className="min-h-11 shrink-0 px-3 sm:min-h-9 sm:px-4"
        >
          Body
        </TabsTrigger>
        <TabsTrigger
          value="headers"
          className="min-h-11 shrink-0 px-3 sm:min-h-9 sm:px-4"
        >
          Headers
        </TabsTrigger>
        <TabsTrigger
          value="attempts"
          className="min-h-11 shrink-0 px-3 sm:min-h-9 sm:px-4"
        >
          Attempts
          <span className="bg-muted text-muted-foreground rounded px-1.5 py-0.5 text-xs tabular-nums">
            {delivery.attempts.length}
          </span>
        </TabsTrigger>
      </TabsList>
      <TabsContent value="body">
        <DeliveryBodyPanel
          bodyText={delivery.bodyText}
          bodyBase64={delivery.bodyBase64}
          isBinary={delivery.isBinary}
        />
      </TabsContent>
      <TabsContent value="headers">
        <DeliveryHeadersPanel headers={delivery.headers} />
      </TabsContent>
      <TabsContent value="attempts">
        <AttemptsTimeline attempts={delivery.attempts} />
      </TabsContent>
    </Tabs>
  );
};
