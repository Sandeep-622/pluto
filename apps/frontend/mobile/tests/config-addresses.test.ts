import { afterEach, describe, expect, it, vi } from "vitest";

const https = { EXPO_PUBLIC_API_BASE_URL: "https://api.example.com/", EXPO_PUBLIC_WEB_ORIGIN: "https://www.example.com/", EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: "web.apps.googleusercontent.com", APP_VARIANT: "" };
const plain = ["http://api.example.com", "http://localhost:7071", "HTTP://127.0.0.1:7071", "api.example.com"];

async function load<T>(module: () => Promise<T>, env: Record<string, string>): Promise<T> {
  vi.resetModules();
  for (const [name, value] of Object.entries({ ...https, ...env })) vi.stubEnv(name, value);
  return module();
}
const buildConfig = (env: Record<string, string>) => load(() => import("../app.config"), env);
const appConfig = (env: Record<string, string>) => load(() => import("../src/config"), env);

afterEach(() => { vi.unstubAllEnvs(); });

describe("addresses of the real app", () => {
  it("accepts HTTPS and drops the trailing slash", async () => {
    await expect(buildConfig({})).resolves.toBeDefined();
    expect((await appConfig({})).config).toMatchObject({ apiBaseUrl: "https://api.example.com", webOrigin: "https://www.example.com" });
  });

  it.each(plain)("refuses %s when the app is built and when it starts", async (address) => {
    for (const name of ["EXPO_PUBLIC_API_BASE_URL", "EXPO_PUBLIC_WEB_ORIGIN"]) {
      await expect(buildConfig({ [name]: address })).rejects.toThrow(`${name} must start with https://`);
      await expect(appConfig({ [name]: address })).rejects.toThrow(`${name} must start with https://`);
    }
  });

  it("leaves the demo app alone", async () => {
    await expect(buildConfig({ APP_VARIANT: "demo", EXPO_PUBLIC_API_BASE_URL: "http://localhost:7071" })).resolves.toBeDefined();
  });
});
