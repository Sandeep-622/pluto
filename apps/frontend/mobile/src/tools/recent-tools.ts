export const recentToolsKey = "medeula.recentTools.v1";
const maxRecent = 3;

export function parseRecentTools(raw: string | null): string[] {
  try {
    const list: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(list) ? list.filter((id): id is string => typeof id === "string").slice(0, maxRecent) : [];
  } catch {
    return [];
  }
}

export function pushRecentTool(list: string[], id: string): string[] {
  return [id, ...list.filter((other) => other !== id)].slice(0, maxRecent);
}
