import type { Ledger } from "./book-visual-pilot.mjs";
export function appEnvironment(manifest: unknown, state: unknown, env: unknown): void;
export function installNativeGuards(ledger: Ledger, manifest: unknown): () => void;
export function guardedFetch(ledger: Ledger, manifest: unknown, codec: { encode(text: string): number[] },
  delegate: typeof fetch): { fetch: typeof fetch; drain(): Promise<unknown[]> };
