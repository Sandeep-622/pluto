import { OAuth2Client } from "google-auth-library";
import { parseGoogleAudiences } from "./google-audiences";

export type AuthenticatedUser = {
  sub: string;
  email: string;
  name?: string;
  picture?: string;
};

const client = new OAuth2Client();

// `audiences` is a comma-separated list of the Web, Android, and iOS client IDs; a token for any of them is accepted.
export async function verifyGoogleToken(token: string, audiences: string): Promise<AuthenticatedUser> {
  const audience = parseGoogleAudiences(audiences);
  if (audience.length === 0) throw new Error("Google client IDs are not configured.");
  const ticket = await client.verifyIdToken({ idToken: token, audience });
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
