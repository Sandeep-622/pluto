export const DEFAULT_ATTEMPTS: number;
export const DEFAULT_DELAY_MS: number;

export function originOf(value: string | undefined, name: string): string;

export function cspAllowsConnect(policy: string | null | undefined, origin: string): boolean;

export function robotsMatches(body: string, expected: string): boolean;

export type SmokeResult = {
  name: string;
  ok: boolean;
  attempts: number;
  detail: string;
};

export function runSmokeChecks(options: {
  siteUrl: string | undefined;
  apiUrl: string | undefined;
  robotsText: string;
  fetchImpl?: typeof fetch;
  attempts?: number;
  delayMs?: number;
  sleep?: (ms: number) => Promise<unknown>;
}): Promise<{ results: SmokeResult[]; passed: number; failed: number }>;

export function main(options?: {
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  log?: (line: string) => void;
  attempts?: number;
  delayMs?: number;
  sleep?: (ms: number) => Promise<unknown>;
}): Promise<number>;
