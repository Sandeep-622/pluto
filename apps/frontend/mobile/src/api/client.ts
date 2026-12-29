import { apiUrlFor, type ApiPath } from "@pluto/shared/api";
import { config } from "@/config";

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function isUnauthorizedError(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}

export type ApiRequest = {
  path: ApiPath;
  subpath?: string;
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  token?: string | null;
  signal?: AbortSignal;
};

async function readErrorMessage(response: Response): Promise<string> {
  try {
    const data: unknown = await response.json();
    if (typeof data === "object" && data !== null && "error" in data && typeof data.error === "string") return data.error;
  } catch {
    // Non-JSON error bodies fall through to the generic message; internals are never shown.
  }
  return "The server could not complete this request.";
}

// Returns the parsed JSON body as unknown. Callers must validate it with a schema before use.
export async function apiRequest({ path, subpath, method = "GET", body, token, signal }: ApiRequest): Promise<unknown> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(apiUrlFor(config.apiBaseUrl, path, subpath), {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal
  });
  if (!response.ok) throw new ApiError(response.status, await readErrorMessage(response));
  if (response.status === 204) return null;
  return response.json();
}
