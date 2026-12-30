import type { IdentityProvider } from "@/auth/identity-provider";
import { googleIdentity } from "@/auth/google-sign-in";
import { demo } from "@/demo/demo-variant";

export const identity: IdentityProvider = demo?.identity ?? googleIdentity;
export const isDemoApp = demo !== null;
