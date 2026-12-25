import type { ReactNode } from "react";

import { EndpointDeliveriesTable } from "./components/deliveries";
import { IngestSecretPanel } from "./components/ingest-secret";
import {
  EndpointDetailContextProvider,
  type EndpointDetailSearch,
} from "./context";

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
      <EndpointDeliveriesTable />
    </div>
  </EndpointDetailContextProvider>
);
