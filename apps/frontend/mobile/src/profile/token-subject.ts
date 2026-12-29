import { z } from "zod";

const claimsSchema = z.object({ sub: z.string().min(1) });
const base64UrlAlphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

// Reads the `sub` claim of a JWT (the Google ID token) so the profile check is keyed per account.
// The signature is not checked here: the API verifies the token on every request.
export function subjectFromToken(token: string): string | null {
  const json = decodeBase64Url(token.split(".")[1] ?? "");
  if (json === null) return null;
  try {
    const claims = claimsSchema.safeParse(JSON.parse(json));
    return claims.success ? claims.data.sub : null;
  } catch {
    return null;
  }
}

// Returns a binary string. UTF-8 bytes of non-ASCII claims stay as separate characters, which is harmless because only `sub` is read.
function decodeBase64Url(segment: string): string | null {
  let buffer = 0;
  let bits = 0;
  let output = "";
  for (const character of segment) {
    const value = base64UrlAlphabet.indexOf(character);
    if (value === -1) return null;
    buffer = ((buffer << 6) | value) & 0xffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      output += String.fromCharCode((buffer >> bits) & 0xff);
    }
  }
  return output;
}
