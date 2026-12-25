import type { ReactNode } from "react";

import { EndpointControls } from "./components/controls";
import { EndpointDeliveriesTable } from "./components/deliveries";
import { DeliveryFilters } from "./components/filter";
import { IngestSecretPanel } from "./components/ingest-secret";
import {
  EndpointDetailContextProvider,
  type EndpointDetailSearch,
} from "./context";
import { EndpointConfirmModals } from "./modals/confirm";
import { EditEndpointModal } from "./modals/upsert-endpoint";

export const EndpointDetailPage = ({
  endpointId,
  searchParams,
}: {
  endpointId: string;
  searchParams: EndpointDetailSearch;
}): ReactNode => (
  <EndpointDetailContextProvider
    endpointId={endpointId}
    searchParams={searchParams}
  >
    <div className="space-y-8">
      <IngestSecretPanel />
      <EndpointControls />
      <DeliveryFilters />
      <EndpointDeliveriesTable />
      <EditEndpointModal />
      <EndpointConfirmModals />
    </div>
  </EndpointDetailContextProvider>
);
