import { OAuth2Client } from "google-auth-library";
import { parseGoogleAudiences } from "./google-audiences";

export type AuthenticatedUser = {
  sub: string;
  email: string;
  name?: string;
  picture?: string;
};

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);
const defaultClient = new OAuth2Client();
const overrideClients = new Map<string, OAuth2Client>();

// Test-only override: accepts only http:// loopback URLs so conformance tests can verify real
// RSA-signed JWTs against a local JWKS/PEM endpoint without calling Google's live cert servers.
export function resolveGoogleCertsUrl(raw = process.env.GOOGLE_CERTS_URL): string | undefined {
  const trimmed = raw?.trim();
  if (!trimmed) return undefined;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("GOOGLE_CERTS_URL must be a valid loopback HTTP URL.");
  }
  if (parsed.protocol !== "http:" || !LOOPBACK_HOSTS.has(parsed.hostname) || parsed.username || parsed.password) {
    throw new Error("GOOGLE_CERTS_URL must use http:// on a loopback host (127.0.0.1, localhost, or [::1]).");
  }
  return parsed.href;
}

function getOAuthClient(): OAuth2Client {
  const certsUrl = resolveGoogleCertsUrl();
  if (!certsUrl) return defaultClient;
  let client = overrideClients.get(certsUrl);
  if (!client) {
    client = new OAuth2Client({
      endpoints: {
        oauth2FederatedSignonPemCertsUrl: certsUrl,
        oauth2FederatedSignonJwkCertsUrl: certsUrl
      }
    });
    overrideClients.set(certsUrl, client);
  }
  return client;
}

// `audiences` is a comma-separated list of the Web, Android, and iOS client IDs; a token for any of them is accepted.
export async function verifyGoogleToken(token: string, audiences: string): Promise<AuthenticatedUser> {
  const audience = parseGoogleAudiences(audiences);
  if (audience.length === 0) throw new Error("Google client IDs are not configured.");
  const ticket = await getOAuthClient().verifyIdToken({ idToken: token, audience });
  const payload = ticket.getPayload();
  if (!payload?.sub || !payload.email || payload.email_verified !== true) {
    throw new Error("Invalid Google account token.");
  }
  return {
    sub: payload.sub,
    email: payload.email,
    name: payload.name,
    picture: payload.picture
  };
}
