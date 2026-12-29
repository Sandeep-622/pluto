import { openBrowserAsync } from "expo-web-browser";
import { safeUrl } from "@pluto/shared/contract";

export function openSource(url: string): void {
  const safe = safeUrl(url);
  // A browser that fails to open leaves the answer where it is.
  if (safe) void openBrowserAsync(safe).catch(() => undefined);
}
