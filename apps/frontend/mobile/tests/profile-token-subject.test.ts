import { describe, expect, it } from "vitest";
import { subjectFromToken } from "../src/profile/token-subject";

// Builds an unsigned JWT-shaped token. subjectFromToken does not verify signatures.
function tokenWithClaims(claims: unknown): string {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${encode({ alg: "RS256", typ: "JWT" })}.${encode(claims)}.signature`;
}

describe("subjectFromToken", () => {
  it("reads the sub claim", () => {
    expect(subjectFromToken(tokenWithClaims({ sub: "109876543210", email: "reader@example.test" }))).toBe("109876543210");
  });

  it("reads claims that contain non-ASCII text", () => {
    expect(subjectFromToken(tokenWithClaims({ sub: "42", name: "José Müller" }))).toBe("42");
  });

  it("returns null when the token is malformed", () => {
    expect(subjectFromToken("not-a-jwt")).toBeNull();
    expect(subjectFromToken("header.pay!load.signature")).toBeNull();
    expect(subjectFromToken(`header.${Buffer.from("{not json").toString("base64url")}.signature`)).toBeNull();
  });

  it("returns null when sub is missing or empty", () => {
    expect(subjectFromToken(tokenWithClaims({ email: "reader@example.test" }))).toBeNull();
    expect(subjectFromToken(tokenWithClaims({ sub: "" }))).toBeNull();
    expect(subjectFromToken(tokenWithClaims({ sub: 42 }))).toBeNull();
  });
});
