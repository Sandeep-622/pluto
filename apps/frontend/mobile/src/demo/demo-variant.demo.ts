import type { DemoVariant } from "./types";
import { createDemoToken, demoPerson, newPerson, personFor } from "./demo-token.demo";

const apiBaseUrl = "http://localhost:7071";
const sampleImages = "https://images.medeula.test/";

export const demo: DemoVariant | null = {
  apiBaseUrl,
  webOrigin: "http://localhost:3201",
  identity: {
    label: "Continue as demo user",
    unavailableReason: null,
    signIn: async () => createDemoToken(demoPerson),
    renew: async (email) => createDemoToken(personFor(email)),
    resume: async () => null,
    signOut: async () => undefined,
    newUser: { label: "Start as a new user", signIn: async () => createDemoToken(newPerson()) }
  },
  imageUrl: (url) => (url.startsWith(sampleImages) ? `${apiBaseUrl}/api/demo-images/${url.slice(sampleImages.length)}` : url)
};
