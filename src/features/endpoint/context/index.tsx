import {
  createContext,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
  useContext,
  useState,
} from "react";

import {
  useMutation,
  type UseMutationResult,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";

import type { client } from "@/orpc/client";
import { orpc } from "@/orpc/client";

export type EndpointListItem = Awaited<
  ReturnType<typeof client.endpoint.list>
>["data"][number];
export type EndpointListResponse = Awaited<
  ReturnType<typeof client.endpoint.list>
>;
export type EndpointDetail = Awaited<ReturnType<typeof client.endpoint.get>>;
export type DeliveryListItem = Awaited<
  ReturnType<typeof client.delivery.list>
>["data"][number];
export type DeliveryListResponse = Awaited<
  ReturnType<typeof client.delivery.list>
>;

export type Action = null | "create" | "update" | "delete";

export interface EndpointListSearch {
  page: number;
  limit: number;
  q?: string;
}

export interface EndpointDetailSearch {
  page: number;
  limit: number;
}

export interface EndpointContextType {
  action: Action;
  setAction: Dispatch<SetStateAction<Action>>;
  selectedEndpoint: EndpointDetail | null;
  setSelectedEndpoint: Dispatch<SetStateAction<EndpointDetail | null>>;
  listQuery: UseQueryResult<EndpointListResponse, Error>;
  createMutation: UseMutationResult<
    EndpointDetail,
    Error,
    { name: string; forwardUrl?: string }
  >;
  setPage: (page: number) => void;
}

export interface EndpointDetailContextType {
  endpointId: string;
  endpointQuery: UseQueryResult<EndpointDetail, Error>;
  deliveriesQuery: UseQueryResult<DeliveryListResponse, Error>;
  setPage: (page: number) => void;
}

const EndpointContext = createContext<EndpointContextType | null>(null);
const EndpointDetailContext = createContext<EndpointDetailContextType | null>(
  null,
);

export const EndpointContextProvider = ({
  children,
  searchParams,
}: {
  children: ReactNode;
  searchParams: EndpointListSearch;
}): ReactNode => {
  const [action, setAction] = useState<Action>(null);
  const [selectedEndpoint, setSelectedEndpoint] =
    useState<EndpointDetail | null>(null);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const listQuery = useQuery(
    orpc.endpoint.list.queryOptions({
      input: searchParams,
      refetchInterval: 2000,
    }),
  );

  const createMutation = useMutation(
    orpc.endpoint.create.mutationOptions({
      onSuccess: (created: EndpointDetail): void => {
        toast.success("Endpoint created.");
        setAction(null);
        setSelectedEndpoint(null);
        void queryClient.invalidateQueries({
          queryKey: orpc.endpoint.list.key(),
        });
        void navigate({
          to: "/endpoints/$endpointId",
          params: { endpointId: created.id },
        });
      },
      onError: (error: Error): void => {
        toast.error(error.message || "Could not create endpoint.");
      },
    }),
  );

  const setPage = (page: number): void => {
    void navigate({
      to: "/endpoints",
      search: {
        page,
        limit: searchParams.limit,
        ...(searchParams.q ? { q: searchParams.q } : {}),
      },
    });
  };

  return (
    <EndpointContext.Provider
      value={{
        action,
        setAction,
        selectedEndpoint,
        setSelectedEndpoint,
        listQuery,
        createMutation,
        setPage,
      }}
    >
      {children}
    </EndpointContext.Provider>
  );
};

export const useEndpointContext = (): EndpointContextType => {
  const context = useContext(EndpointContext);
  if (!context) {
    throw new Error("useEndpointContext requires EndpointContextProvider");
  }
  return context;
};

export const EndpointDetailContextProvider = ({
  endpointId,
  searchParams,
  children,
}: {
  endpointId: string;
  searchParams: EndpointDetailSearch;
  children: ReactNode;
}): ReactNode => {
  const navigate = useNavigate();

  const endpointQuery = useQuery(
    orpc.endpoint.get.queryOptions({ input: { id: endpointId } }),
  );
  const deliveriesQuery = useQuery(
    orpc.delivery.list.queryOptions({
      input: { endpointId, ...searchParams },
      refetchInterval: 2000,
    }),
  );

  const setPage = (page: number): void => {
    void navigate({
      to: "/endpoints/$endpointId",
      params: { endpointId },
      search: { page, limit: searchParams.limit },
    });
  };

  return (
    <EndpointDetailContext.Provider
      value={{ endpointId, endpointQuery, deliveriesQuery, setPage }}
    >
      {children}
    </EndpointDetailContext.Provider>
  );
};

export const useEndpointDetailContext = (): EndpointDetailContextType => {
  const context = useContext(EndpointDetailContext);
  if (!context) {
    throw new Error(
      "useEndpointDetailContext requires EndpointDetailContextProvider",
    );
  }
  return context;
};
