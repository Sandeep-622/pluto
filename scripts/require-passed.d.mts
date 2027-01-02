export function findBlockers(
  needs: Record<string, { result?: string; outputs?: Record<string, string> }>,
  jobs: string[],
  options?: { confirmed?: boolean; skipped?: string[] }
): string[];
