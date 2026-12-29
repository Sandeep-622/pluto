import { useSyncExternalStore } from "react";

let open = false;
const listeners = new Set<() => void>();

function setOpen(next: boolean): void {
  open = next;
  listeners.forEach((notify) => notify());
}

export const openCreateGroup = () => setOpen(true);
export const closeCreateGroup = () => setOpen(false);

export function useCreateGroupOpen(): boolean {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  }, () => open);
}
