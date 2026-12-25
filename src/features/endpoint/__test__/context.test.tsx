import type { ReactNode } from "react";

import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  EndpointDetailContextProvider,
  type EndpointDetailContextType,
  type EndpointDetailSearch,
  useEndpointDetailContext,
} from "@/features/endpoint/context";
import { orpc } from "@/orpc/client";

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  invalidate: vi.fn(),
  query: vi.fn(),
  mutation: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => mocks.navigate,
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: (options: unknown) => mocks.query(options),
  useMutation: (options: unknown) => mocks.mutation(options),
  useQueryClient: () => ({ invalidateQueries: mocks.invalidate }),
}));
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

describe("EndpointDetail context URL and query wiring", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.query.mockReturnValue({});
    mocks.mutation.mockReturnValue({});
  });

  it("preserves filters when paging, resets page on filter changes, and clears filters explicitly", () => {
    const searchParams: EndpointDetailSearch = {
      page: 3,
      limit: 50,
      q: "order",
      signatureStatus: "valid",
      forwardStatus: "failed",
    };
    let context: EndpointDetailContextType | undefined;
    const Probe = (): ReactNode => {
      context = useEndpointDetailContext();
      return null;
    };
    render(
      <EndpointDetailContextProvider
        endpointId="endpoint-1"
        searchParams={searchParams}
      >
        <Probe />
      </EndpointDetailContextProvider>,
    );
    const lastSearch = (): EndpointDetailSearch => {
      const call = mocks.navigate.mock.lastCall?.[0] as {
        search:
          | EndpointDetailSearch
          | ((previous: EndpointDetailSearch) => EndpointDetailSearch);
      };
      return typeof call.search === "function"
        ? call.search(searchParams)
        : call.search;
    };
    context?.setPage(4);
    expect(lastSearch()).toEqual({ ...searchParams, page: 4 });
    context?.setFilters({ signatureStatus: "invalid" });
    expect(lastSearch()).toEqual({
      ...searchParams,
      signatureStatus: "invalid",
      page: 1,
    });
    context?.resetFilters();
    expect(lastSearch()).toEqual({ page: 1, limit: 50 });
  });

  it("uses every URL filter in the polling query key and invalidates management and delivery data", () => {
    const searchParams: EndpointDetailSearch = {
      page: 2,
      limit: 20,
      q: "event",
      signatureStatus: "invalid",
      forwardStatus: "pending",
    };
    render(
      <EndpointDetailContextProvider
        endpointId="endpoint-1"
        searchParams={searchParams}
      >
        <span />
      </EndpointDetailContextProvider>,
    );
    const options = mocks.query.mock.calls[1]?.[0] as {
      queryKey: unknown;
      refetchInterval: number;
      refetchIntervalInBackground?: boolean;
    };
    expect(options.queryKey).toEqual(
      orpc.delivery.list.queryOptions({
        input: { endpointId: "endpoint-1", ...searchParams },
      }).queryKey,
    );
    expect(options.refetchInterval).toBe(2000);
    const mutation = mocks.mutation.mock.calls[0]?.[0] as {
      onSuccess: () => void;
    };
    mutation.onSuccess();
    expect(
      mocks.invalidate.mock.calls.map(([value]) => value.queryKey),
    ).toEqual([
      orpc.endpoint.list.key(),
      orpc.endpoint.get.key(),
      orpc.delivery.list.key(),
      orpc.delivery.get.key(),
    ]);
  });
});
