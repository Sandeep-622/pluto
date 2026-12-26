import { createSign } from "node:crypto";
import { readFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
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

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function pngChunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  let crc = 0xffffffff;
  for (const byte of body) crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
  return Buffer.concat([length, body, checksum]);
}

/** A valid all-white RGB PNG. The case upload validator requires at least 50 x 50 pixels. */
export function whitePng(width = 64, height = 64): Uint8Array<ArrayBuffer> {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 2; // colour type: RGB
  const row = Buffer.alloc(1 + width * 3, 0xff);
  row[0] = 0; // filter: none
  const pixels = Buffer.concat(Array.from({ length: height }, () => row));
  return new Uint8Array(Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", header),
    pngChunk("IDAT", deflateSync(pixels)),
    pngChunk("IEND", Buffer.alloc(0))
  ]));
}
