import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  loadLocalSecrets,
  parseSecretValues,
  shouldRequireEnv
} from "../scripts/check-artifacts.mjs";

const tempDirs: string[] = [];

async function makeTempDir() {
  const dir = await mkdtemp(join(tmpdir(), "pluto-check-artifacts-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe("check-artifacts secret loading", () => {
  it("enables strict env mode via --require-env or REQUIRE_LOCAL_SECRETS=1", () => {
    expect(shouldRequireEnv([], {})).toBe(false);
    expect(shouldRequireEnv([], { REQUIRE_LOCAL_SECRETS: "0" })).toBe(false);
    expect(shouldRequireEnv(["--require-env"], {})).toBe(true);
    expect(shouldRequireEnv([], { REQUIRE_LOCAL_SECRETS: "1" })).toBe(true);
    expect(shouldRequireEnv([], { REQUIRE_LOCAL_SECRETS: "true" })).toBe(true);
  });

  it("extracts only secret-like keys with values of at least 16 characters", () => {
    const secrets = parseSecretValues([
      "AZURE_OPENAI_ENDPOINT=https://example.openai.azure.com",
      "AZURE_OPENAI_API_KEY='super-secret-openai-key-1234'",
      'STORAGE_CONNECTION_STRING="DefaultEndpointsProtocol=https;AccountName=demo"',
      "SHORT_SECRET=too-short",
      "API_TOKEN=0123456789abcdef"
    ].join("\n"));

    expect(secrets).toEqual([
      "super-secret-openai-key-1234",
      "DefaultEndpointsProtocol=https;AccountName=demo",
      "0123456789abcdef"
    ]);
  });

  it("allows missing .env by default and reports envFilePresent: false", async () => {
    const dir = await makeTempDir();
    const result = await loadLocalSecrets({ envPath: join(dir, ".env"), requireEnv: false });
    expect(result).toEqual({ envFilePresent: false, values: [] });
  });

  it("fails closed when --require-env is set and .env is missing", async () => {
    const dir = await makeTempDir();
    await expect(
      loadLocalSecrets({ envPath: join(dir, ".env"), requireEnv: true })
    ).rejects.toThrow(/missing/i);
  });

  it("fails closed when --require-env is set and .env yields 0 secrets", async () => {
    const dir = await makeTempDir();
    const envPath = join(dir, ".env");
    await writeFile(envPath, "AZURE_OPENAI_ENDPOINT=https://example.openai.azure.com\nSHORT_KEY=abc\n");

    await expect(
      loadLocalSecrets({ envPath, requireEnv: false })
    ).resolves.toEqual({ envFilePresent: true, values: [] });

    await expect(
      loadLocalSecrets({ envPath, requireEnv: true })
    ).rejects.toThrow(/No secret values/i);
  });

  it("returns parsed secrets and envFilePresent: true when present", async () => {
    const dir = await makeTempDir();
    const envPath = join(dir, ".env");
    await writeFile(envPath, "AZURE_OPENAI_API_KEY=valid-secret-value-123456\n");

    await expect(
      loadLocalSecrets({ envPath, requireEnv: true })
    ).resolves.toEqual({ envFilePresent: true, values: ["valid-secret-value-123456"] });
  });
});
