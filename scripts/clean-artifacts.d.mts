type Run = { workflow_id: number; run_number: number; status: string; event: string; pull_requests: { number: number }[] };

export function selectEarlierRuns<T extends Run>(runs: T[], current: Pick<Run, "workflow_id" | "run_number">, pullRequest: number): T[];

export function splitArtifacts<T extends { name: string }>(artifacts: T[], prefix: string): { temporary: T[]; replaced: Set<string> };

export function selectOldCaches<T extends { key: string; ref: string }>(caches: T[], current: { ref: string; key: string; openPullRequests: number[] }): T[];
