import { createContext, useContext } from "react";
import type { Source } from "@pluto/shared/contract";

type AnswerSources = {
  byId: Map<string, Source>;
  // Links open only when they lead to one of the section's own web sources, as on the web.
  links: Set<string>;
};

export const AnswerSourcesContext = createContext<AnswerSources>({ byId: new Map(), links: new Set() });
export const useAnswerSources = () => useContext(AnswerSourcesContext);
