import { createSign } from "node:crypto";
import { readFileSync } from "node:fs";
import { readChatStream } from "../../packages/shared/src/stream";
import type { ChatEvent } from "../../packages/shared/src/contract";

export const BASE_URL = (process.env.BASE_URL ?? "http://127.0.0.1:7071").replace(/\/+$/, "");
export const API_URL = `${BASE_URL}/api`;
export const ALLOWED_ORIGIN = process.env.CONFORMANCE_ORIGIN ?? "http://127.0.0.1:3201";
export const WEB_CLIENT_ID = process.env.CONFORMANCE_WEB_CLIENT_ID ?? "1111111111-web.apps.googleusercontent.com";
export const MOBILE_CLIENT_ID = process.env.CONFORMANCE_MOBILE_CLIENT_ID ?? "2222222222-mobile.apps.googleusercontent.com";
export const KEY_ID = process.env.CONFORMANCE_KID ?? "conformance-key-1";

let cachedPrivateKey: string | undefined;

function getPrivateKey(): string {
  if (cachedPrivateKey) return cachedPrivateKey;
  const keyPath = process.env.CONFORMANCE_PRIVATE_KEY_PATH;
  if (!keyPath) {
    throw new Error("CONFORMANCE_PRIVATE_KEY_PATH is required to mint conformance tokens.");
  }
  cachedPrivateKey = readFileSync(keyPath, "utf8");
  return cachedPrivateKey;
}

function base64Url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

export type TokenClaims = {
  sub: string;
  email: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
  aud?: string;
  iss?: string;
  iat?: number;
  exp?: number;
};

export function mintGoogleIdToken(claims: TokenClaims, options?: { kid?: string; privateKey?: string }): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: "RS256", typ: "JWT", kid: options?.kid ?? KEY_ID }));
  const payload = base64Url(JSON.stringify({
    iss: claims.iss ?? "https://accounts.google.com",
    aud: claims.aud ?? WEB_CLIENT_ID,
    sub: claims.sub,
    email: claims.email,
    email_verified: claims.email_verified ?? true,
    ...(claims.name ? { name: claims.name } : {}),
    ...(claims.picture ? { picture: claims.picture } : {}),
    iat: claims.iat ?? now - 10,
    exp: claims.exp ?? now + 3600
  }));
  const signingInput = `${header}.${payload}`;
  const signer = createSign("RSA-SHA256");
  signer.update(signingInput);
  signer.end();
  const signature = base64Url(signer.sign(options?.privateKey ?? getPrivateKey()));
  return `${signingInput}.${signature}`;
}

export function authHeaders(token: string, options?: { origin?: string | null; json?: boolean }): Record<string, string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`
  };
  if (options?.origin !== null) {
    headers.Origin = options?.origin ?? ALLOWED_ORIGIN;
  }
  if (options?.json !== false) {
    headers["Content-Type"] = "application/json";
  }
  return headers;
}

export async function collectNdjson(response: Response): Promise<ChatEvent[]> {
  const events: ChatEvent[] = [];
  await readChatStream(response, (event) => {
    events.push(event);
  });
  return events;
}
