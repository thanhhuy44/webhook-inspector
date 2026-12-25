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

type EndpointListInput = Parameters<typeof client.endpoint.list>[0];
type DeliveryListInput = Parameters<typeof client.delivery.list>[0];
export type EndpointUpdateInput = Parameters<typeof client.endpoint.update>[0];

export type EndpointListSearch = Required<
  Pick<EndpointListInput, "page" | "limit">
> &
  Pick<EndpointListInput, "q">;

export type EndpointDetailSearch = Required<
  Pick<DeliveryListInput, "page" | "limit">
> &
  Pick<DeliveryListInput, "signatureStatus" | "forwardStatus" | "q">;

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
  searchParams: EndpointListSearch;
  setFilters: (filters: Partial<Omit<EndpointListSearch, "page">>) => void;
}

export interface EndpointDetailContextType {
  action: Action;
  setAction: Dispatch<SetStateAction<Action>>;
  selectedEndpoint: EndpointDetail | null;
  setSelectedEndpoint: Dispatch<SetStateAction<EndpointDetail | null>>;
  rotationOpen: boolean;
  setRotationOpen: Dispatch<SetStateAction<boolean>>;
  endpointId: string;
  endpointQuery: UseQueryResult<EndpointDetail, Error>;
  deliveriesQuery: UseQueryResult<DeliveryListResponse, Error>;
  updateMutation: UseMutationResult<EndpointDetail, Error, EndpointUpdateInput>;
  deleteMutation: UseMutationResult<
    Awaited<ReturnType<typeof client.endpoint.delete>>,
    Error,
    { id: string }
  >;
  rotateMutation: UseMutationResult<EndpointDetail, Error, { id: string }>;
  setPage: (page: number) => void;
  searchParams: EndpointDetailSearch;
  setFilters: (filters: Partial<Omit<EndpointDetailSearch, "page">>) => void;
  resetFilters: () => void;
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
      search: (previous) => ({ ...previous, page }),
    });
  };

  const setFilters = (
    filters: Partial<Omit<EndpointListSearch, "page">>,
  ): void => {
    void navigate({
      to: "/endpoints",
      search: (previous) => ({ ...previous, ...filters, page: 1 }),
      replace: true,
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
        searchParams,
        setFilters,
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
  // Non-derivable interaction state: the open management dialog and its target.
  const [action, setAction] = useState<Action>(null);
  const [selectedEndpoint, setSelectedEndpoint] =
    useState<EndpointDetail | null>(null);
  const [rotationOpen, setRotationOpen] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const endpointQuery = useQuery(
    orpc.endpoint.get.queryOptions({ input: { id: endpointId } }),
  );
  const deliveriesQuery = useQuery(
    orpc.delivery.list.queryOptions({
      input: { endpointId, ...searchParams },
      refetchInterval: 2000,
    }),
  );

  const updateMutation = useMutation(
    orpc.endpoint.update.mutationOptions({
      onSuccess: (): void => {
        toast.success("Endpoint updated.");
        resetManagement();
      },
      onError: (error: Error): void => {
        toast.error(error.message || "Could not update endpoint.");
      },
    }),
  );
  const rotateMutation = useMutation(
    orpc.endpoint.rotateSecret.mutationOptions({
      onSuccess: (): void => {
        toast.success("Signing secret rotated. Update your sender.");
        resetManagement();
      },
      onError: (error: Error): void => {
        toast.error(error.message || "Could not rotate signing secret.");
      },
    }),
  );
  const deleteMutation = useMutation(
    orpc.endpoint.delete.mutationOptions({
      onSuccess: (): void => {
        toast.success("Endpoint deleted.");
        resetManagement();
        void navigate({ to: "/endpoints" });
      },
      onError: (error: Error): void => {
        toast.error(error.message || "Could not delete endpoint.");
      },
    }),
  );

  const resetManagement = (): void => {
    setAction(null);
    setSelectedEndpoint(null);
    setRotationOpen(false);
    void queryClient.invalidateQueries({ queryKey: orpc.endpoint.list.key() });
    void queryClient.invalidateQueries({ queryKey: orpc.endpoint.get.key() });
    void queryClient.invalidateQueries({ queryKey: orpc.delivery.list.key() });
    void queryClient.invalidateQueries({ queryKey: orpc.delivery.get.key() });
  };

  const setPage = (page: number): void => {
    void navigate({
      to: "/endpoints/$endpointId",
      params: { endpointId },
      search: (previous) => ({ ...previous, page }),
    });
  };

  const setFilters = (
    filters: Partial<Omit<EndpointDetailSearch, "page">>,
  ): void => {
    void navigate({
      to: "/endpoints/$endpointId",
      params: { endpointId },
      search: (previous) => ({ ...previous, ...filters, page: 1 }),
      replace: true,
    });
  };

  const resetFilters = (): void => {
    void navigate({
      to: "/endpoints/$endpointId",
      params: { endpointId },
      search: { page: 1, limit: searchParams.limit },
    });
  };

  return (
    <EndpointDetailContext.Provider
      value={{
        endpointId,
        endpointQuery,
        deliveriesQuery,
        setPage,
        action,
        setAction,
        selectedEndpoint,
        setSelectedEndpoint,
        rotationOpen,
        setRotationOpen,
        updateMutation,
        deleteMutation,
        rotateMutation,
        searchParams,
        setFilters,
        resetFilters,
      }}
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
