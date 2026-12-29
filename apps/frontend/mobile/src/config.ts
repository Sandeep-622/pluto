// Public, build-time values only: EXPO_PUBLIC_* values are inlined into the JavaScript bundle.
const apiBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL?.trim();
const googleWebClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim();

function required(name: string, value: string | undefined): string {
  if (!value) throw new Error(`${name} is not set. Add it to apps/frontend/mobile/.env and restart Expo.`);
  return value;
}

export const config = {
  apiBaseUrl: required("EXPO_PUBLIC_API_BASE_URL", apiBaseUrl),
  googleWebClientId: required("EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID", googleWebClientId)
} as const;
