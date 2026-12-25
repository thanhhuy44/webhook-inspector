import type { ReactNode } from "react";

import { HomeContent } from "./components/content";
import { HomeContextProvider } from "./context";

export const HomePage = (): ReactNode => (
  <HomeContextProvider>
    <HomeContent />
  </HomeContextProvider>
);
