import { createContext, type ReactNode, useContext } from "react";

interface HomeContextType {
  signInHref: string;
  registerHref: string;
}

const homeLinks: HomeContextType = {
  signInHref: "/login",
  registerHref: "/register",
};

const HomeContext = createContext<HomeContextType | null>(null);

export const HomeContextProvider = ({
  children,
}: {
  children: ReactNode;
}): ReactNode => (
  <HomeContext.Provider value={homeLinks}>{children}</HomeContext.Provider>
);

export const useHomeContext = (): HomeContextType => {
  const context = useContext(HomeContext);
  if (!context) {
    throw new Error("useHomeContext requires HomeContextProvider");
  }
  return context;
};
