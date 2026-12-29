import { createContext, useContext } from "react";

export const DrawerOpenContext = createContext(false);

// The drawer's content stays mounted while it is closed. This tells it when to end what was going on.
export const useDrawerOpen = () => useContext(DrawerOpenContext);
