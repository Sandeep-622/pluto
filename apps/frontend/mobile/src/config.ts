import { demo } from "@/demo/demo-variant";

// Public, build-time values only: EXPO_PUBLIC_* values are inlined into the JavaScript bundle. The demo app sets its own.
const apiBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL?.trim();
const webOrigin = process.env.EXPO_PUBLIC_WEB_ORIGIN?.trim().replace(/\/$/, "");
const googleWebClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim();
const googleIosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim();

function required(name: string, value: string | undefined): string {
  if (!value) throw new Error(`${name} is not set. Add it to apps/frontend/mobile/.env and rebuild.`);
  return value;
}

export const config = {
  apiBaseUrl: demo ? demo.apiBaseUrl : required("EXPO_PUBLIC_API_BASE_URL", apiBaseUrl),
  // Where study group invite links point. Without it the app works, but cannot make invite links.
  webOrigin: demo ? demo.webOrigin : webOrigin || undefined,
  googleWebClientId: demo ? "" : required("EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID", googleWebClientId),
  googleIosClientId: googleIosClientId || undefined
} as const;
