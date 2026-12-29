import { openBrowserAsync } from "expo-web-browser";

// Only https web sources open in the browser. Book sources are never links.
export function openWebSource(url: string): void {
  if (!url.startsWith("https://")) return;
  // A browser that fails to open leaves the answer where it is.
  void openBrowserAsync(url).catch(() => undefined);
}
