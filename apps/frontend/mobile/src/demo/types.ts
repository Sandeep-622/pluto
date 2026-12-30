import type { IdentityProvider } from "@/auth/identity-provider";

export type DemoVariant = {
  apiBaseUrl: string;
  webOrigin: string;
  identity: IdentityProvider;
  // Sample answers use a made-up image address, which this turns into one the demo server has.
  imageUrl: (url: string) => string;
};
