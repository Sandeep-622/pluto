import { useSyncExternalStore } from "react";
import { onUserStoreCleared, userStore } from "@/storage/local-store";
import { createPins } from "./pins";

const pins = createPins(userStore);
onUserStoreCleared(pins.reset);

export const togglePins = pins.toggle;

export function usePinnedIds(): string[] {
  return useSyncExternalStore(pins.subscribe, pins.read);
}
