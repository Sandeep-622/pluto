import { Ledger } from "./book-visual-pilot.mjs";
import type { BookReleaseRegistry } from "../src/server/book-releases";
type JsonRecord = Record<string, unknown>;
export type LibraryManifest = {
  package_id: string; registry: BookReleaseRegistry; documents: JsonRecord[];
  embedding_inputs: { id: string; text: string; sha256: string }[];
  assets: { path: string; bytes: number; sha256: string }[];
  schema: { name: string; fields: JsonRecord[] }; index_name: string; container: string;
};
export type LibraryMeasurements = {
  package_id: string; document_tokens: number; query_tokens: number; network_requests: number;
  operation_limits: Record<string, number>;
};
export function loadLibraryPackage(folder: string, container?: string, options?: { verifyAssets: boolean }): Promise<LibraryManifest>;
export function validateBenchmark(benchmark: unknown, manifest: unknown): void;
export function measureLibrary(manifest: unknown, benchmark: unknown, codec: { encode(text: string): unknown[] }, method?: string): LibraryMeasurements;
export function validateLibraryApproval(approval: unknown, manifest: unknown, measurements: unknown, cleanup?: boolean): void;
export class LibraryLedger extends Ledger {
  constructor(folder: string, manifest: unknown, measurements: unknown, approval: unknown);
}
export class LibraryCloud {
  constructor(manifest: unknown, ledger: LibraryLedger, env?: Record<string, string>, fetcher?: typeof fetch);
  relevance(prompt: { id: string; question: string }, records: unknown[]): Promise<unknown[]>;
}
export function publishLibrary(packageFolder: string, runFolder: string, manifest: unknown, ledger: LibraryLedger, cloud: unknown): Promise<void>;
export function verifyLibrary(runFolder: string, manifest: unknown, ledger: LibraryLedger, cloud: unknown, sleep?: (ms: number) => Promise<void>): Promise<void>;
export function calibrateLibrary(manifest: unknown, rows: unknown[]): Record<string, number>;
export function evaluateLibrary(runFolder: string, manifest: unknown, benchmark: unknown, ledger: LibraryLedger, cloud: unknown):
  Promise<{ fixed_checks_passed: boolean; rows: JsonRecord[]; cutoffs: Record<string, number> }>;
export function prepareLibraryActivation(runFolder: string, manifest: unknown, benchmark: unknown, ledger: LibraryLedger):
  Promise<{ registry: BookReleaseRegistry; settings: Record<string, string>; remaining_gates: string[] }>;
