import type { DemoVariant } from "./types";
import { createDemoToken } from "./demo-token.demo";

const apiBaseUrl = "http://localhost:7071";
const sampleImages = "https://images.medeula.test/";

export const demo: DemoVariant | null = {
  apiBaseUrl,
  webOrigin: "http://localhost:3201",
  identity: {
    label: "Continue as demo user",
    unavailableReason: null,
    signIn: async () => createDemoToken(),
    renew: async () => createDemoToken(),
    signOut: async () => undefined
  },
  imageUrl: (url) => (url.startsWith(sampleImages) ? `${apiBaseUrl}/api/demo-images/${url.slice(sampleImages.length)}` : url)
};
