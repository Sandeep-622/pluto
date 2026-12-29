import { configureApi } from "@pluto/shared/api";
import { fetch as expoFetch } from "expo/fetch";
import { config } from "@/config";

export const unreachable = "Could not reach Medeula. Check your connection and try again.";

type UnauthorizedListener = (token: string) => void;
let onUnauthorized: UnauthorizedListener | null = null;

// The session listens here, so a rejected token ends the session whichever feature sent it.
export function setUnauthorizedListener(listener: UnauthorizedListener | null): void {
  onUnauthorized = listener;
}

// Every shared API module goes through this. expo/fetch is used because React Native's own fetch cannot read an answer
// while it is still arriving.
configureApi({
  baseUrl: config.apiBaseUrl,
  fetch: async (url, init) => {
    const { body, headers, method, signal } = init ?? {};
    let response: Response;
    try {
      response = await expoFetch(url, { body: body ?? undefined, headers, method, signal: signal ?? undefined });
    } catch (failure) {
      throw signal?.aborted ? failure : new Error(unreachable, { cause: failure });
    }
    const token = new Headers(headers).get("Authorization")?.replace("Bearer ", "");
    if (response.status === 401 && token) onUnauthorized?.(token);
    return response;
  }
});
