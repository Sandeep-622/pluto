import { createObservable, useObservable } from "./observable";

const open = createObservable(false);

export const openCreateGroup = () => open.set(true);
export const closeCreateGroup = () => open.set(false);
export const useCreateGroupOpen = () => useObservable(open, (value) => value);
