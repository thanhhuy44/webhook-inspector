import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  DeliveryContextProvider,
  type DeliveryDetail,
} from "@/features/delivery/context";
import { deliveryAttemptFixture } from "@/test/ui-fixtures";

const query = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-query", () => ({
  useQuery: (options: unknown) => query(options),
  useMutation: () => ({}),
  useQueryClient: () => ({}),
}));

describe("Delivery polling policy", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    query.mockReturnValue({});
  });

  it.each([
    { statuses: ["pending"], interval: 2000 },
    { statuses: ["succeeded", "running"], interval: 2000 },
    { statuses: ["succeeded", "failed"], interval: false },
    { statuses: [], interval: false },
  ] as const)(
    "polls only while work is unfinished: $statuses",
    ({ statuses, interval }) => {
      render(
        <DeliveryContextProvider deliveryId="delivery-1">
          <span />
        </DeliveryContextProvider>,
      );
      const options = query.mock.calls[0]?.[0] as {
        refetchInterval: (state: {
          state: { data?: Pick<DeliveryDetail, "attempts"> };
        }) => number | false;
      };
      const attempts = statuses.map((status) =>
        deliveryAttemptFixture({ status }),
      );
      expect(options.refetchInterval({ state: { data: { attempts } } })).toBe(
        interval,
      );
      expect(options.refetchInterval({ state: {} })).toBe(false);
    },
  );
});
