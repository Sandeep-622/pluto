import type { DemoVariant } from "./types";
import { createDemoToken } from "./demo-token.demo";

export const demo: DemoVariant | null = {
  apiBaseUrl: "http://localhost:7071",
  identity: {
    label: "Continue as demo user",
    unavailableReason: null,
    signIn: async () => createDemoToken(),
    renew: async () => createDemoToken(),
    signOut: async () => undefined
  }
};
