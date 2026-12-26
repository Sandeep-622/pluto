export type JsonRecord = Record<string, unknown>;
export const limits: Readonly<Record<string, number>>;
export const targets: Readonly<Record<string, string>>;
export const visualRelevanceMethod: string;
export function canonical(value: unknown): string;
export function sha(value: string | Uint8Array): string;
export function digest(value: unknown): string;
export function boundedAsset(folder: string, asset: unknown): Buffer;
export function runtimeContracts(): Promise<
  Pick<typeof import("../src/server/book-supplements"), "supplementSchema" | "supplementSearchBody" | "visualCosineSimilarity" | "selectRelevantVisuals">
  & Pick<typeof import("../src/server/book-visual-relevance"), "captionRelevanceMethod" | "relevanceLimits" | "judgeVisualRelevance" | "visualRelevanceRequest" | "visualRelevanceMetadata" | "relevanceCandidates">
  & Pick<typeof import("../src/server/book-catalog"), "bookCatalog" | "indexedMetadata">
  & Pick<typeof import("../src/server/book-releases"), "bookReleaseRegistrySchema">
>;
export function loadPackage(folder: string, options?: { verifyAssets: boolean }): Promise<JsonRecord>;
export function tokenizer(root: string): { encode(text: string): number[] };
export type Measurements = {
  package_id: string; document_tokens: number; frozen_query_tokens: number; network_requests: number;
  app_embedding_token_reservation: number; native_vectorizer_token_reservation: number;
  search_compute_cu_hour_allowance: number; [key: string]: unknown;
};
export function measure(manifest: unknown, codec: { encode(text: string): unknown[] }): Measurements;
export function validateApproval(approval: unknown, manifest: unknown, measurements: Measurements, now?: number):
  { estimate_inr: number; excludes_existing_resource_charges: boolean; invoice_hard_stop: boolean };
export class Ledger {
  constructor(folder: string, manifest: unknown, measurements: Measurements, approval: unknown);
  path: string;
  state: { phase: string; operations: JsonRecord[]; [key: string]: unknown };
  reserve(kind: string, detail?: JsonRecord): JsonRecord;
  save(): void;
  searchUsage(response: Response): void;
  request<T>(kind: string, detail: JsonRecord, operation: () => Promise<T>): Promise<T>;
}
export function publish(folder: string, manifest: unknown, ledger: Ledger, cloud: unknown): Promise<void>;
export function verify(folder: string, manifest: unknown, ledger: Ledger, cloud: unknown, sleep?: (ms: number) => Promise<void>): Promise<void>;
export function cleanup(folder: string, manifest: unknown, ledger: Ledger, cloud: unknown): Promise<{ index: string; container: string }>;
export function selectThreshold(calibration: unknown[]): number;
export function evaluate(folder: string, manifest: unknown, ledger: Ledger, cloud: unknown):
  Promise<{ fixed_checks_passed: boolean; visual_relevance_method: string; min_cosine_similarity: number; rows: JsonRecord[] }>;
