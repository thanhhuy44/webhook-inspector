import type { ReactNode } from "react";

import { createFileRoute } from "@tanstack/react-router";

import { DeliveryDetailPage } from "@/features/delivery";
import { orpc } from "@/orpc/client";

const DeliveryDetailRoute = (): ReactNode => {
  const { deliveryId } = Route.useParams();
  return <DeliveryDetailPage deliveryId={deliveryId} />;
};

export const Route = createFileRoute(
  "/_authenicated/endpoints/$endpointId/deliveries/$deliveryId",
)({
  loader: async ({ params, context }): Promise<void> => {
    await context.queryClient.ensureQueryData(
      orpc.delivery.get.queryOptions({ input: { id: params.deliveryId } }),
    );
  },
  component: DeliveryDetailRoute,
  head: () => ({
    meta: [{ title: "Delivery — Webhook Inspector" }],
  }),
});
