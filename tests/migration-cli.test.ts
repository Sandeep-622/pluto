import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bookCatalog, indexedMetadata } from "@api/server/book-catalog";

const storage = vi.hoisted(() => ({ list: vi.fn(), properties: vi.fn(), set: vi.fn() }));
vi.mock("@azure/storage-blob", () => ({
  StorageSharedKeyCredential: class {},
  BlobServiceClient: class {
    getContainerClient() {
      return { listBlobsFlat: () => storage.list(), getBlobClient: (name: string) => ({ getProperties: () => storage.properties(name), setMetadata: (metadata: unknown, options: unknown) => storage.set(name, metadata, options) }) };
    }
  }
}));
vi.mock("node:timers/promises", () => ({ setTimeout: async () => undefined }));

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("persistent migration CLI without live Azure traffic", () => {
  it("dry-runs, survives a partial write, resumes idempotently, verifies and rolls back without touching vectors/content/ACLs", async () => {
    const directory = await mkdtemp(join(tmpdir(), "pluto-metadata-test-"));
    const backup = join(directory, "backup.json");
    const originalArgv = process.argv;
    const originalExitCode = process.exitCode;
    const logs = vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const [key, value] of Object.entries({ AZURE_SEARCH_ENDPOINT: "https://offline.search.windows.net", AZURE_SEARCH_API_KEY: "offline-search-key", AZURE_SEARCH_INDEX: "books", AZURE_SEARCH_API_VERSION: "offline", AZURE_OPENAI_ENDPOINT: "https://offline.openai.azure.com/", AZURE_OPENAI_API_KEY: "offline-openai-key", AZURE_STORAGE_ACCOUNT_KEY: "offline-storage-key" })) vi.stubEnv(key, value);
    let revision = 1;
    let failMerge = true;
    let indexer = { name: "indexer", "@odata.etag": "indexer-1", targetIndexName: "books", dataSourceName: "source", skillsetName: "skills", schedule: null, cache: null, fieldMappings: [] };
    let index = { name: "books", "@odata.etag": "index-1", fields: ["chunk_id", "parent_id", "title", "chunk", "text_vector", "RbacScope"].map((name) => ({ name, type: name === "text_vector" ? "Collection(Edm.Single)" : "Edm.String", ...(name === "chunk_id" ? { searchable: true, analyzer: "keyword" } : {}) })), vectorSearch: { vectorizers: [{ name: "existing", kind: "azureOpenAI", azureOpenAIParameters: { resourceUri: "https://offline.openai.azure.com", apiKey: "<redacted>" } }] }, permissionFilterOption: "disabled" };
    let skillset = { name: "skills", "@odata.etag": "skill-1", skills: [{ name: "embedding", "@odata.type": "#Microsoft.Skills.Text.AzureOpenAIEmbeddingSkill", resourceUri: "https://offline.openai.azure.com", apiKey: "<redacted>" }], indexProjections: { selectors: [{ targetIndexName: "books", sourceContext: "/document/pages/*", parentKeyFieldName: "parent_id", mappings: [{ name: "RbacScope", source: "/document/metadata_rbac_scope" }, { name: "text_vector", source: "/document/pages/*/text_vector" }] }], parameters: { projectionMode: "skipIndexingParentDocuments" } } };
    const document: Record<string, unknown> = { chunk_id: "existing-chunk", parent_id: "existing-parent", title: bookCatalog[0].filename, chunk: "Synthetic text, never change.", text_vector: Array(1536).fill(0.01), RbacScope: "keep-acl" };
    const originalDocument = structuredClone(document);
    const properties = new Map(bookCatalog.map((book) => [book.filename, { metadata: { unrelated: "preserve" } as Record<string, string>, etag: `blob-${book.bookId}`, contentLength: 100, contentMD5: new Uint8Array([1, 2, 3]) }]));
    storage.list.mockImplementation(async function* () { for (const book of bookCatalog) yield { name: book.filename }; });
    storage.properties.mockImplementation(async (name: string) => structuredClone(properties.get(name)));
    storage.set.mockImplementation(async (name: string, metadata: Record<string, string>, options: { conditions: { ifMatch: string } }) => {
      const current = properties.get(name)!;
      expect(options.conditions.ifMatch).toBe(current.etag);
      current.metadata = metadata; current.etag = `blob-revision-${++revision}`;
      return { etag: current.etag };
    });
    const fetcher = vi.fn<typeof fetch>(async (input, init) => {
      const url = new URL(String(input));
      expect(url.hostname).toBe("offline.search.windows.net");
      const path = url.pathname;
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      if (init?.method === "PUT" && path === "/indexes/books") {
        expect(new Headers(init.headers).get("If-Match")).toBe(index["@odata.etag"]);
        expect(body.vectorSearch.vectorizers[0].azureOpenAIParameters.apiKey).toBe("offline-openai-key");
        index = { ...body, "@odata.etag": `index-${++revision}` };
        index.vectorSearch.vectorizers[0].azureOpenAIParameters.apiKey = "<redacted>";
        return Response.json(index);
      }
      if (init?.method === "PUT" && path === "/skillsets/skills") {
        expect(new Headers(init.headers).get("If-Match")).toBe(skillset["@odata.etag"]);
        expect(body.skills.every((skill: Record<string, unknown>) => typeof skill["@odata.type"] === "string")).toBe(true);
        skillset = { ...body, "@odata.etag": `skill-${++revision}` };
        indexer["@odata.etag"] = `indexer-dependent-${++revision}`;
        skillset.skills[0].apiKey = "<redacted>";
        return Response.json(skillset);
      }
      if (path === "/indexers/indexer") {
        if (init?.method === "PUT") {
          expect(new Headers(init.headers).get("If-Match")).toBe(indexer["@odata.etag"]);
          indexer = { ...body, "@odata.etag": `indexer-${++revision}` };
        }
        return Response.json(indexer);
      }
      if (path === "/indexers/indexer/status") return Response.json({ lastResult: { status: "success", endTime: "2026-11-24T10:14:57.016Z" } });
      if (path === "/datasources/source") return Response.json({ type: "azureblob", container: { name: "medicinebooks" } });
      if (path === "/indexes/books") return Response.json(index);
      if (path === "/skillsets/skills") return Response.json(skillset);
      if (path === "/indexes/books/docs/search") {
        if (body.queryType === "full") expect(body).toMatchObject({ search: '"existing-chunk"', searchFields: "chunk_id", top: 1 });
        else expect(body.search).toBe("*");
        expect(body.vectorQueries).toBeUndefined();
        if (body.top === 0) return Response.json({ "@odata.count": 1, value: [] });
        return Response.json({ "@odata.count": 1, value: [Object.fromEntries(body.select.split(",").map((name: string) => [name, document[name] ?? null]))] });
      }
      if (path === "/indexes/books/docs/existing-chunk") return Response.json(Object.fromEntries(url.searchParams.get("$select")!.split(",").map((name) => [name, document[name]])));
      if (path === "/indexes/books/docs/index") {
        const update = body.value[0];
        for (const field of ["text_vector", "chunk", "RbacScope", "title", "parent_id"]) expect(update).not.toHaveProperty(field);
        if (!failMerge) Object.assign(document, Object.fromEntries(Object.entries(update).filter(([key]) => key !== "@search.action")));
        return Response.json({ value: [{ key: "existing-chunk", status: !failMerge, statusCode: failMerge ? 503 : 200 }] });
      }
      throw new Error(`Unexpected operation in offline migration test: ${path}`);
    });
    vi.stubGlobal("fetch", fetcher);
    const run = async (mode: string) => {
      process.exitCode = 0;
      process.argv = ["node", "search-metadata.mjs", `--${mode}`, "--indexer", "indexer", "--account", "offlineaccount", "--container", "medicinebooks", "--backup", backup];
      vi.resetModules();
      const modulePath = "../apps/api/scripts/search-metadata.mjs";
      await import(modulePath);
      return process.exitCode;
    };
    try {
      expect(await run("dry-run")).toBe(0);
      expect(storage.set).not.toHaveBeenCalled();
      expect(fetcher.mock.calls.some(([, init]) => init?.method === "PUT")).toBe(false);
      expect(await run("apply")).toBe(1);
      expect(JSON.parse(await readFile(`${backup}.state.json`, "utf8")).phase).toBe("blobs-updated");
      expect(await readFile(backup, "utf8")).not.toContain("offline-openai-key");
      failMerge = false;
      expect(await run("resume")).toBe(0);
      expect(storage.set).toHaveBeenCalledTimes(24);
      expect(document).toMatchObject(indexedMetadata(bookCatalog[0]));
      expect(await run("verify")).toBe(0);
      expect(await run("rollback")).toBe(0);
      for (const [key, value] of Object.entries(originalDocument)) expect(document[key]).toEqual(value);
      for (const item of properties.values()) expect(item.metadata).toEqual({ unrelated: "preserve" });
      expect(skillset.skills).toHaveLength(1);
      expect(skillset.skills[0]["@odata.type"]).toBe("#Microsoft.Skills.Text.AzureOpenAIEmbeddingSkill");
      expect(index.fields.some((field) => field.name === "metadata_version")).toBe(true);
      expect(JSON.stringify(logs.mock.calls)).not.toContain("offline-openai-key");
    } finally { process.argv = originalArgv; process.exitCode = originalExitCode; await rm(directory, { recursive: true }); }
  }, 30000);
});
