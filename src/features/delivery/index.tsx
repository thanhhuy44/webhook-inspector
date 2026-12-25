import type { ReactNode } from "react";

import { DeliverySummary } from "./components/delivery-summary";
import { DeliveryTabs } from "./components/delivery-tabs";
import { DeliveryContextProvider, useDeliveryContext } from "./context";

const DeliveryPageContent = (): ReactNode => {
  const { deliveryQuery } = useDeliveryContext();
  const hasDelivery = Boolean(deliveryQuery.data) && !deliveryQuery.isError;

  return (
    <div className="space-y-8">
      <DeliverySummary />
      {hasDelivery ? <DeliveryTabs /> : null}
    </div>
  );
};

export const DeliveryDetailPage = ({
  deliveryId,
}: {
  deliveryId: string;
}): ReactNode => (
  <DeliveryContextProvider deliveryId={deliveryId}>
    <DeliveryPageContent />
  </DeliveryContextProvider>
);
