import type {
  DeliveryAttempt,
  DeliveryContextType,
  DeliveryDetail,
} from "@/features/delivery/context";
import type {
  DeliveryListResponse,
  EndpointContextType,
  EndpointDetail,
  EndpointDetailContextType,
} from "@/features/endpoint/context";

export const endpointDetailFixture = (
  overrides: Partial<EndpointDetail> = {},
): EndpointDetail => ({
  id: "11111111-1111-4111-8111-111111111111",
  name: "Orders webhook",
  slug: "SlugAbCdEfGhIjKlMnOpQrSt",
  secret: `whsec_${"a".repeat(43)}`,
  forwardUrl: "https://receiver.example.com/hooks",
  active: true,
  createdAt: "2026-12-24T10:00:00.000Z",
  updatedAt: "2026-12-24T10:00:00.000Z",
  ingestPath: "/hooks/SlugAbCdEfGhIjKlMnOpQrSt",
  deliveryCount: 0,
  attemptCount: 0,
  ...overrides,
});

export const deliveryListResponseFixture = (
  overrides: Partial<DeliveryListResponse> = {},
): DeliveryListResponse => ({
  data: [
    {
      id: "22222222-2222-4222-8222-222222222222",
      method: "POST",
      contentType: "application/json",
      bodySize: 1536,
      signatureStatus: "valid",
      receivedAt: "2026-12-24T12:00:00.000Z",
      forwardStatus: "succeeded",
      latestAttemptNumber: 2,
      latestResponseStatus: 200,
    },
  ],
  pagination: { page: 1, limit: 20, total: 1 },
  ...overrides,
});

export const endpointContextFixture = (
  overrides: Partial<EndpointContextType> = {},
): EndpointContextType => ({
  action: null,
  setAction: () => undefined,
  selectedEndpoint: null,
  setSelectedEndpoint: () => undefined,
  listQuery: {
    data: { data: [], pagination: { page: 1, limit: 20, total: 0 } },
    isLoading: false,
    isError: false,
    refetch: async () => undefined,
  } as never,
  createMutation: {
    mutate: () => undefined,
    isPending: false,
  } as never,
  setPage: () => undefined,
  searchParams: { page: 1, limit: 20 },
  setFilters: () => undefined,
  ...overrides,
});

export const endpointDetailContextFixture = (
  overrides: Partial<EndpointDetailContextType> = {},
): EndpointDetailContextType => ({
  endpointId: endpointDetailFixture().id,
  action: null,
  setAction: () => undefined,
  selectedEndpoint: null,
  setSelectedEndpoint: () => undefined,
  rotationOpen: false,
  setRotationOpen: () => undefined,
  updateMutation: { mutate: () => undefined, isPending: false } as never,
  deleteMutation: { mutate: () => undefined, isPending: false } as never,
  rotateMutation: { mutate: () => undefined, isPending: false } as never,
  searchParams: { page: 1, limit: 20 },
  setFilters: () => undefined,
  resetFilters: () => undefined,
  endpointQuery: {
    data: endpointDetailFixture(),
    isLoading: false,
    isError: false,
    refetch: async () => undefined,
  } as never,
  deliveriesQuery: {
    data: deliveryListResponseFixture(),
    isLoading: false,
    isError: false,
    refetch: async () => undefined,
  } as never,
  setPage: () => undefined,
  ...overrides,
});

export const deliveryAttemptFixture = (
  overrides: Partial<DeliveryAttempt> = {},
): DeliveryAttempt => ({
  id: "33333333-3333-4333-8333-333333333333",
  attemptNumber: 1,
  retryCount: 0,
  trigger: "initial",
  status: "succeeded",
  responseStatus: 200,
  responseSnippet: '{"ok":true}',
  error: null,
  durationMs: 42,
  createdAt: "2026-12-24T12:00:00.000Z",
  startedAt: "2026-12-24T12:00:01.000Z",
  finishedAt: "2026-12-24T12:00:01.042Z",
  ...overrides,
});

export const deliveryDetailFixture = (
  overrides: Partial<DeliveryDetail> = {},
): DeliveryDetail => ({
  id: "44444444-4444-4444-8444-444444444444",
  endpointId: endpointDetailFixture().id,
  method: "POST",
  headers: {
    "content-type": "application/json",
    "x-webhook-signature": `sha256=${"b".repeat(64)}`,
  },
  bodyText: '{"event":"ping"}',
  isBinary: false,
  contentType: "application/json",
  bodySize: 16,
  signatureStatus: "valid",
  signatureHeader: `sha256=${"b".repeat(64)}`,
  receivedAt: "2026-12-24T12:00:00.000Z",
  createdAt: "2026-12-24T12:00:00.000Z",
  endpoint: {
    id: endpointDetailFixture().id,
    name: "Orders webhook",
    slug: "SlugAbCdEfGhIjKlMnOpQrSt",
    forwardUrl: "https://receiver.example.com/hooks",
    active: true,
  },
  attempts: [deliveryAttemptFixture()],
  ...overrides,
});

export const deliveryContextFixture = (
  overrides: Partial<DeliveryContextType> = {},
): DeliveryContextType => ({
  deliveryId: deliveryDetailFixture().id,
  deliveryQuery: {
    data: deliveryDetailFixture(),
    isLoading: false,
    isError: false,
    refetch: async () => undefined,
  } as never,
  replayMutation: {
    mutate: () => undefined,
    isPending: false,
  } as never,
  ...overrides,
});
