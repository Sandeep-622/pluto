export function selectOldReleases(
  releases: { tag_name: string; name: string | null; draft: boolean; published_at: string | null }[],
  published?: string
): { tag: string; deleteTag: boolean }[];
