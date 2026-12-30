import { useEffect, useState } from "react";
import type { ToolInfo } from "@pluto/shared/calculators/info";
import { createCatalog, type Catalog } from "./catalog-index";

type Loader<T> = { current: () => T | null; load: () => Promise<T> };

// Keeps the loaded value for the life of the app. A failed load is tried again next time.
function createLoader<T>(read: () => Promise<T>): Loader<T> {
  let value: T | null = null;
  let pending: Promise<T> | null = null;
  return {
    current: () => value,
    load: () =>
      (pending ??= read().then(
        (loaded) => (value = loaded),
        (error: unknown) => {
          pending = null;
          throw error;
        }
      ))
  };
}

// The registry holds 3,612 tools, so it runs only when something first needs it and never at app start.
const catalogLoader = createLoader(async () => createCatalog(await import("@pluto/shared/calculators/registry")));
const infoLoader = createLoader(async () => (await import("@pluto/shared/calculators/info")).TOOL_INFO);

function useLoaded<T>(loader: Loader<T>, enabled: boolean): T | null {
  const [value, setValue] = useState<T | null>(loader.current);
  const waiting = enabled && value === null;
  useEffect(() => {
    if (!waiting) return;
    let active = true;
    // Loading blocks the JS thread, so the placeholder is painted first.
    const timer = setTimeout(() => {
      loader.load().then((loaded) => active && setValue(() => loaded), () => undefined);
    }, 32);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [loader, waiting]);
  return value;
}

// Null until the tools are loaded. The descriptions follow, so that a card opened next has its full height at once. With `enabled` false nothing is loaded.
export function useCatalog(enabled = true): Catalog | null {
  const catalog = useLoaded(catalogLoader, enabled);
  useLoaded(infoLoader, catalog !== null);
  return catalog;
}

export function useToolInfo(toolId: string): ToolInfo | undefined {
  return useLoaded(infoLoader, true)?.[toolId];
}

// Optional: call when the app is idle, so that the first tap on Tools opens at once.
export async function preloadTools(): Promise<void> {
  await catalogLoader.load();
}
