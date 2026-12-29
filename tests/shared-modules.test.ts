import { afterEach, describe, expect, it, vi } from "vitest";
import { apiFetch, apiUrl, configureApi } from "@pluto/shared/api";
import { TOOL_INFO } from "@pluto/shared/calculators/info";
import { parseCalcHistory } from "@pluto/shared/calculators/history";
import { shortDetail } from "@pluto/shared/calculators/values";
import { caseApiPath, listCases } from "@pluto/shared/cases-api";
import { fetchCloudConversations } from "@pluto/shared/chats-api";
import { updateConversationRequestSchema } from "@pluto/shared/contract";
import { cleanConversationTitle, maxConversationTitleLength, restoreHistory } from "@pluto/shared/history";
import { fetchProfile, parseCachedProfile } from "@pluto/shared/profile";
import { negotiateRoomRealtime } from "@pluto/shared/realtime";

afterEach(() => {
  configureApi({});
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("configureApi", () => {
  it("uses the build-time address and global fetch when nothing is configured", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "https://web.example.com");
    const fetchMock = vi.fn(async () => new Response("ok"));
    vi.stubGlobal("fetch", fetchMock);
    expect(apiUrl("health")).toBe("https://web.example.com/api/health");
    await apiFetch(apiUrl("health"));
    expect(fetchMock).toHaveBeenCalledWith("https://web.example.com/api/health", undefined);
  });

  it("sends every shared API module through the configured address and fetch", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "https://web.example.com");
    const globalFetch = vi.fn();
    vi.stubGlobal("fetch", globalFetch);
    const urls: string[] = [];
    configureApi({
      baseUrl: "http://localhost:7071",
      fetch: async (url) => { urls.push(url); return Response.json({ available: true, conversations: [], cases: [], completed: true, enabled: false }); }
    });
    await fetchCloudConversations("token");
    await fetchProfile("token");
    await negotiateRoomRealtime("token", "room-12345678");
    await listCases("token", {});
    expect(urls).toEqual(["conversations", "profile", "realtime/negotiate", "cases"].map((path) => `http://localhost:7071/api/${path}`));
    expect(globalFetch).not.toHaveBeenCalled();
  });

  it("tells live updates that are switched off from a request that failed", async () => {
    const answer = (reply: () => Response) => {
      configureApi({ baseUrl: "http://localhost:7071", fetch: async () => reply() });
      return negotiateRoomRealtime("token", "room-12345678");
    };
    expect(await answer(() => Response.json({ enabled: false }))).toEqual({ enabled: false });
    expect(await answer(() => Response.json({ error: "Busy." }, { status: 503 }))).toEqual({ enabled: false, failed: true });
    expect(await answer(() => Response.json({ enabled: true }))).toEqual({ enabled: false, failed: true });
    expect(await answer(() => { throw new Error("offline"); })).toEqual({ enabled: false, failed: true });
  });

  it("rejects an unsafe address without losing the current one", () => {
    configureApi({ baseUrl: "https://api.example.com" });
    expect(() => configureApi({ baseUrl: "http://api.example.com" })).toThrow("HTTPS");
    expect(apiUrl("health")).toBe("https://api.example.com/api/health");
  });
});

describe("portable replacements", () => {
  it("builds case queries without URLSearchParams.size", () => {
    configureApi({ baseUrl: "https://api.example.com" });
    expect(caseApiPath("a b", "files/1")).toBe("https://api.example.com/api/cases/a%20b/files/1");
    expect(caseApiPath("", "", { groupId: "g 1", review: true })).toBe("https://api.example.com/api/cases?groupId=g+1&review=true");
  });

  it("shortens details exactly as the earlier lookbehind pattern did", () => {
    const previous = (text: string) => text.split(/(?<=[.!?])\s+(?=[A-Z(<>≥≤≈])/)[0];
    const samples = [
      "Low risk. Discharge is reasonable.", "Score 1.5 mg. then more. Next", "No sentence end", "First!  (Second)", "A?\n≥ 3 points", "e.g. This one", ". Leading",
      ...Object.values(TOOL_INFO).flatMap((info) => [info.about, info.how, info.when, info.cautions ?? "", ...info.ranges])
    ].filter(Boolean);
    expect(samples.length).toBeGreaterThan(1000);
    for (const text of samples) expect(shortDetail(text)).toBe(previous(text));
    expect(shortDetail(undefined)).toBe("");
  });
});

describe("chat titles", () => {
  const saved = (title: string) => JSON.stringify({ version: 1, conversations: [{ id: "chat-1", title, updatedAt: 0, messages: [] }] });

  it("caps a renamed title so the saved chats still restore and the server accepts it", () => {
    const typed = `  ${"a".repeat(99)} ${"b".repeat(20)}`;
    expect(() => restoreHistory(saved(typed.trim()))).toThrow();
    const title = cleanConversationTitle(typed);
    expect(title.length).toBeLessThanOrEqual(maxConversationTitleLength);
    expect(restoreHistory(saved(title))[0].title).toBe(title);
    expect(updateConversationRequestSchema.parse({ title }).title).toBe(title);
    expect(cleanConversationTitle("x".repeat(120))).toHaveLength(100);
  });
});

describe("stored values", () => {
  it("ignores missing or damaged data", () => {
    expect(parseCalcHistory(null)).toEqual({});
    expect(parseCalcHistory("[]")).toEqual({});
    expect(parseCalcHistory("{")).toEqual({});
    expect(parseCachedProfile(null)).toBeNull();
    expect(parseCachedProfile('{"role":"pilot"}')).toBeNull();
    expect(parseCachedProfile('{"role":"doctor","ageBand":"25_34"}')).toEqual({ role: "doctor", ageBand: "25_34" });
  });
});
