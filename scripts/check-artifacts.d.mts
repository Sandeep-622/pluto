export function shouldRequireEnv(
  argv?: string[],
  env?: Record<string, string | undefined>
): boolean;

export function parseSecretValues(content: string): string[];

export function loadLocalSecrets(options?: {
  envPath?: string;
  requireEnv?: boolean;
}): Promise<{ envFilePresent: boolean; values: string[] }>;

export function runArtifactCheck(options?: {
  argv?: string[];
  env?: Record<string, string | undefined>;
}): Promise<{
  checkedFiles: number;
  publicFiles: number;
  backendFiles: number;
  envFilePresent: boolean;
  knownSecretsChecked: number;
  secretLeaks: number;
  productionMocks: number;
}>;
