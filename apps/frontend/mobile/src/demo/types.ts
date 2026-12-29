import type { IdentityProvider } from "@/auth/identity-provider";

export type DemoVariant = {
  apiBaseUrl: string;
  identity: IdentityProvider;
};
