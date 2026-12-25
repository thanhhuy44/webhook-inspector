import type { ReactNode } from "react";

import { EndpointHeader } from "./components/header";
import { EndpointTable } from "./components/table";
import { EndpointContextProvider, type EndpointListSearch } from "./context";
import { UpsertEndpointModal } from "./modals/upsert-endpoint";

export const EndpointsPage = ({
  searchParams,
}: {
  searchParams: EndpointListSearch;
}): ReactNode => (
  <EndpointContextProvider searchParams={searchParams}>
    <div className="space-y-6">
      <EndpointHeader />
      <EndpointTable />
      <UpsertEndpointModal />
    </div>
  </EndpointContextProvider>
);
