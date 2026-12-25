import { createContext, type ReactNode, useContext } from "react";

import {
  useMutation,
  type UseMutationResult,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from "@tanstack/react-query";
import { toast } from "sonner";

import type { client } from "@/orpc/client";
import { orpc } from "@/orpc/client";

export type DeliveryDetail = Awaited<ReturnType<typeof client.delivery.get>>;
export type DeliveryAttempt = DeliveryDetail["attempts"][number];

export interface DeliveryContextType {
  deliveryId: string;
  deliveryQuery: UseQueryResult<DeliveryDetail, Error>;
  replayMutation: UseMutationResult<
    { attemptId: string; attemptNumber: number },
    Error,
    { deliveryId: string }
  >;
}

const DeliveryContext = createContext<DeliveryContextType | null>(null);

export const DeliveryContextProvider = ({
  deliveryId,
  children,
}: {
  deliveryId: string;
  children: ReactNode;
}): ReactNode => {
  const queryClient = useQueryClient();

  const deliveryQuery = useQuery(
    orpc.delivery.get.queryOptions({
      input: { id: deliveryId },
      refetchInterval: (query): number | false => {
        const attempts = query.state.data?.attempts;
        return attempts?.some(
          (attempt): boolean =>
            attempt.status === "pending" || attempt.status === "running",
        )
          ? 2000
          : false;
      },
    }),
  );

  const replayMutation = useMutation(
    orpc.delivery.replay.mutationOptions({
      onSuccess: (): void => {
        toast.success("Replay queued.");
        void queryClient.invalidateQueries({
          queryKey: orpc.delivery.get.key({ input: { id: deliveryId } }),
        });
        void queryClient.invalidateQueries({
          queryKey: orpc.delivery.list.key(),
        });
      },
      onError: (error: Error): void => {
        toast.error(error.message || "Could not queue replay.");
      },
    }),
  );

  return (
    <DeliveryContext.Provider
      value={{ deliveryId, deliveryQuery, replayMutation }}
    >
      {children}
    </DeliveryContext.Provider>
  );
};

export const useDeliveryContext = (): DeliveryContextType => {
  const context = useContext(DeliveryContext);
  if (!context) {
    throw new Error("useDeliveryContext requires DeliveryContextProvider");
  }
  return context;
};
