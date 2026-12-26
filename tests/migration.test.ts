import { describe, expect, it, vi } from "vitest";
import { bookCatalog, indexedMetadata } from "@api/server/book-catalog";
import { blobMetadata, buildMetadataDefinitions, exactKeyBatches, metadataMerge, mergeMetadataBatches } from "../apps/api/scripts/metadata-model";

const catalogue = bookCatalog.map(indexedMetadata);
const index = { name: "books", fields: [{ name: "chunk_id", type: "Edm.String", key: true }, { name: "text_vector", type: "Collection(Edm.Single)", dimensions: 1536 }, { name: "RbacScope", type: "Edm.String", filterable: true }], vectorSearch: { profiles: [{ name: "existing-vector-profile" }] }, permissionFilterOption: "disabled" };
const skillset = { name: "skills", skills: [{ name: "existing-embedding", "@odata.type": "#Microsoft.Skills.Text.AzureOpenAIEmbeddingSkill", resourceUri: "https://example.test", apiKey: "<redacted>" }], indexProjections: { selectors: [{ targetIndexName: "books", sourceContext: "/document/pages/*", parentKeyFieldName: "parent_id", mappings: [{ name: "text_vector", source: "/document/pages/*/text_vector" }, { name: "RbacScope", source: "/document/metadata_rbac_scope" }] }], parameters: { projectionMode: "skipIndexingParentDocuments" } } };
const indexer = { name: "indexer", fieldMappings: [{ sourceFieldName: "metadata_storage_name", targetFieldName: "title" }], schedule: null };

describe("safe metadata migration and future ingestion", () => {
  it("bounds exact-key reads by both Azure's character and clause limits, including long escaped keys", () => {
    const keys = Array.from({ length: 501 }, (_, index) => `${index}-${"x".repeat(900)}`);
    const batches = exactKeyBatches(keys);
    expect(batches.flatMap((batch) => batch.keys)).toEqual(keys);
    expect(batches.every((batch) => batch.query.length <= 90000 && batch.keys.length <= 500)).toBe(true);
    expect(batches.length).toBeGreaterThan(2);
    expect(exactKeyBatches(['key"with\\quotes'])[0].query).toBe('"key\\"with\\\\quotes"');
  });
  it("adds typed fields/boosts and child projections without modifying embeddings or permissions, idempotently", () => {
    const definitions = buildMetadataDefinitions(index, skillset, catalogue, indexer);
    expect(definitions.index.fields.slice(0, 3)).toEqual(index.fields);
    expect(definitions.index).toMatchObject({ vectorSearch: index.vectorSearch, permissionFilterOption: "disabled" });
    expect(definitions.skillset.skills[0]).toEqual(skillset.skills[0]);
    expect(definitions.skillset.indexProjections.selectors[0].mappings.slice(0, 2)).toEqual(skillset.indexProjections.selectors[0].mappings);
    expect(definitions.skillset.indexProjections).toMatchObject({ parameters: skillset.indexProjections.parameters });
    expect(definitions.indexer.fieldMappings[0]).toEqual(indexer.fieldMappings[0]);
    expect(buildMetadataDefinitions(definitions.index, definitions.skillset, catalogue, definitions.indexer)).toEqual(definitions);
    expect(index.fields).toHaveLength(3);
  });

  it("stores canonical JSON lists and decodes parent fields before projecting all metadata into child chunks", () => {
    const definitions = buildMetadataDefinitions(index, skillset, catalogue, indexer);
    for (const entry of catalogue) {
      const raw = blobMetadata(entry);
      expect(typeof raw.pluto_specialties).toBe("string");
      expect(JSON.parse(raw.pluto_specialties)).toEqual(entry.specialties);
      expect(JSON.parse(raw.pluto_keywords)).toEqual(entry.keywords);
    }
    for (const name of Object.keys(catalogue[0])) {
      expect(definitions.indexer.fieldMappings).toContainEqual({ sourceFieldName: `pluto_${name}`, targetFieldName: name, ...(["specialties", "keywords"].includes(name) ? { mappingFunction: { name: "jsonArrayToStringCollection" } } : {}) });
      expect(definitions.skillset.indexProjections.selectors[0].mappings).toContainEqual({ name, source: `/document/${name}` });
    }
    expect(definitions.skillset.skills).toEqual(skillset.skills);
  });

  it("refuses immutable-field and pre-existing projection conflicts", () => {
    expect(() => buildMetadataDefinitions({ ...index, fields: [...index.fields, { name: "specialties", type: "Edm.String" }] }, skillset, catalogue, indexer)).toThrow("Incompatible");
    const altered = structuredClone(skillset);
    altered.indexProjections.selectors[0].mappings.push({ name: "keywords", source: "/document/other" });
    expect(() => buildMetadataDefinitions(index, altered, catalogue, indexer)).toThrow("Conflicting projection");
  });

  it("merges only metadata into exact existing keys, never sending text, vectors or ACLs", async () => {
    const documents = Array.from({ length: 501 }, (_, id) => metadataMerge(`chunk-${id}`, { ...catalogue[0], text_vector: [], chunk: "Do not overwrite", RbacScope: "Do not overwrite" }));
    const write = vi.fn(async (batch: typeof documents) => ({ value: batch.map((item) => ({ key: item.chunk_id, status: true })) }));
    await mergeMetadataBatches(documents, write);
    expect(write.mock.calls.map(([batch]) => batch.length)).toEqual([500, 1]);
    expect(documents[0]).toMatchObject({ "@search.action": "merge", chunk_id: "chunk-0", book_id: catalogue[0].book_id });
    expect(documents[0]).not.toHaveProperty("text_vector");
    expect(documents[0]).not.toHaveProperty("chunk");
    expect(documents[0]).not.toHaveProperty("RbacScope");
  });

  it.each([[], [{ key: "a", status: false, statusCode: 503 }], [{ key: "wrong", status: true }]].map((value) => ({ value })))("stops on partial/missing/unexpected batch results $value", async ({ value }) => {
    const write = vi.fn().mockResolvedValue({ value });
    await expect(mergeMetadataBatches([metadataMerge("a", catalogue[0])], write)).rejects.toThrow("Metadata merge failed");
    expect(write).toHaveBeenCalledTimes(1);
  });
});
