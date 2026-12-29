export type ApiPath = "chat" | "health" | "feedback" | "profile" | "track" | "conversations" | "rooms" | "realtime" | "book-assets" | "cases";

export type ApiFetch = (url: string, init?: RequestInit) => Promise<Response>;
export type ApiOptions = { baseUrl?: string; fetch?: ApiFetch };

let options: ApiOptions = {};

/** Native clients call this once at startup. Each call replaces the previous options; the web app never calls it. */
export function configureApi(next: ApiOptions): void {
  if (next.baseUrl !== undefined) apiUrlFor(next.baseUrl, "health");
  options = { ...next };
}

export function apiFetch(url: string, init?: RequestInit): Promise<Response> {
  return (options.fetch ?? fetch)(url, init);
}

export function apiUrl(path: ApiPath, subpath?: string): string {
  // Next only inlines the literal process.env.NEXT_PUBLIC_API_BASE_URL expression, so it cannot be read indirectly.
  const value = options.baseUrl ?? process.env.NEXT_PUBLIC_API_BASE_URL;
  if (!value) throw new Error("The API address is not configured. Set NEXT_PUBLIC_API_BASE_URL and rebuild the website.");
  return apiUrlFor(value, path, subpath);
}

export function apiUrlFor(value: string, path: ApiPath, subpath?: string): string {
  let base: URL;
  try { base = new URL(value); } catch { throw new Error("The configured API address is invalid."); }
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname);
  if (base.username || base.password || base.search || base.hash || (base.pathname !== "/" && base.pathname !== "") || (base.protocol !== "https:" && !(loopback && base.protocol === "http:"))) {
    throw new Error("Use an HTTPS API origin without credentials or a path, or a loopback HTTP origin for local testing.");
  }
  if (!subpath) return `${base.origin}/api/${path}`;
  const clean = subpath.replace(/^\/+/, "");
  if (!clean || clean.includes("..")) throw new Error("Invalid API subpath.");
  return `${base.origin}/api/${path}/${clean}`;
}
