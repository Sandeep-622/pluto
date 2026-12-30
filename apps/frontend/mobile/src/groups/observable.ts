import { useSyncExternalStore } from "react";

export type Observable<T> = { get: () => T; set: (next: T) => void; subscribe: (listener: () => void) => () => void };

// A value outside React that components can follow with useObservable.
export function createObservable<T>(initial: T): Observable<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next) {
      if (next === value) return;
      value = next;
      listeners.forEach((notify) => notify());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    }
  };
}

// `select` must return something kept in the value, not a new object, or the component renders forever.
export function useObservable<T, S>(source: Observable<T>, select: (value: T) => S): S {
  return useSyncExternalStore(source.subscribe, () => select(source.get()));
}
