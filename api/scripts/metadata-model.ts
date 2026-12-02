import { z } from "zod";
import type { indexedMetadata } from "../src/server/book-catalog";

export type IndexedMetadata = ReturnType<typeof indexedMetadata>;
const collectionFields = new Set(["specialties", "keywords"]);
export const metadataFieldNames = ["book_id", "specialties", "keywords", "population_scope", "source_type", "metadata_version", "metadata_status"] as const;
const fieldSchema = z.object({ name: z.string(), type: z.string(), filterable: z.boolean().nullish(), searchable: z.boolean().nullish(), retrievable: z.boolean().nullish() }).passthrough();
const indexSchema = z.object({ name: z.string(), fields: z.array(fieldSchema), scoringProfiles: z.array(z.object({ name: z.string() }).passthrough()).nullish() }).passthrough();
const indexerSchema = z.object({ name: z.string(), fieldMappings: z.array(z.object({ sourceFieldName: z.string(), targetFieldName: z.string().nullish(), mappingFunction: z.object({ name: z.string() }).passthrough().nullish() }).passthrough()).nullish() }).passthrough();
const skillsetSchema = z.object({
  name: z.string(), skills: z.array(z.object({ name: z.string().nullish() }).passthrough()),
  indexProjections: z.object({ selectors: z.array(z.object({
    targetIndexName: z.string(), sourceContext: z.string(), parentKeyFieldName: z.string(),
    mappings: z.array(z.object({ name: z.string(), source: z.string().nullish() }).passthrough())
  }).passthrough()) }).passthrough()
}).passthrough();

export function blobMetadata(metadata: IndexedMetadata): Record<string, string> {
  return Object.fromEntries(Object.entries(metadata)
    .map(([key, value]) => [`pluto_${key}`, Array.isArray(value) ? JSON.stringify(value) : value]));
}

export function buildMetadataDefinitions(originalIndex: unknown, originalSkillset: unknown, entries: IndexedMetadata[], originalIndexer: unknown) {
  if (!entries.length || new Set(entries.map((entry) => entry.book_id)).size !== entries.length) throw new Error("Catalogue must contain unique book IDs.");
  const index = indexSchema.parse(originalIndex);
  const skillset = skillsetSchema.parse(originalSkillset);
  const indexer = indexerSchema.parse(originalIndexer);
  const fields = [...index.fields];
  for (const name of metadataFieldNames) {
    const collection = collectionFields.has(name);
    const expected = { name, type: collection ? "Collection(Edm.String)" : "Edm.String", filterable: true, searchable: collection, retrievable: true, facetable: true };
    const existing = fields.find((field) => field.name === name);
    if (existing && (existing.type !== expected.type || !existing.filterable || existing.retrievable === false || (collection && !existing.searchable))) throw new Error(`Incompatible existing metadata field: ${name}`);
    if (!existing) fields.push(expected);
  }
  const profile = {
    name: "medical-metadata", text: { weights: { chunk: 1, title: 2, specialties: 2, keywords: 3 } }, functionAggregation: "sum",
    functions: [
      ["specialties", "specialtyTags", 8], ["keywords", "keywordTags", 4], ["population_scope", "populationTags", 6],
      ["book_id", "bookTags", 10], ["source_type", "sourceTypeTags", 2]
    ].map(([fieldName, tagsParameter, boost]) => ({ type: "tag", fieldName, boost, interpolation: "constant", tag: { tagsParameter } }))
  };
  const matchingSelectors = skillset.indexProjections.selectors.filter((selector) => selector.targetIndexName === index.name);
  if (matchingSelectors.length !== 1 || matchingSelectors[0].sourceContext !== "/document/pages/*" || matchingSelectors[0].parentKeyFieldName !== "parent_id") throw new Error("Expected the existing pages-to-chunks index projection.");

  // Decode the parent fields BEFORE enrichment. Mapping functions belong on the
  // indexer, never inside index-projection mappings. Verified on this live service.
  const fieldMappings = [...(indexer.fieldMappings ?? [])];
  for (const name of metadataFieldNames) {
    const sourceFieldName = `pluto_${name}`;
    const mappingFunction = collectionFields.has(name) ? { name: "jsonArrayToStringCollection" } : undefined;
    const existing = fieldMappings.find((mapping) => mapping.targetFieldName === name);
    if (existing && (existing.sourceFieldName !== sourceFieldName || existing.mappingFunction?.name !== mappingFunction?.name)) throw new Error(`Conflicting indexer metadata mapping: ${name}`);
    if (!existing) fieldMappings.push({ sourceFieldName, targetFieldName: name, ...(mappingFunction ? { mappingFunction } : {}) });
  }
  const selectors = skillset.indexProjections.selectors.map((selector) => {
    if (selector.targetIndexName !== index.name) return selector;
    const mappings = [...selector.mappings];
    for (const name of metadataFieldNames) {
      const source = `/document/${name}`;
      const existing = mappings.find((mapping) => mapping.name === name);
      if (existing && existing.source !== source) throw new Error(`Conflicting projection mapping: ${name}`);
      if (!existing) mappings.push({ name, source });
    }
    return { ...selector, mappings };
  });
  return {
    index: { ...index, fields, scoringProfiles: [...(index.scoringProfiles ?? []).filter((profile) => profile.name !== "medical-metadata"), profile] },
    skillset: { ...skillset, indexProjections: { ...skillset.indexProjections, selectors } },
    indexer: { ...indexer, fieldMappings }
  };
}

export function metadataMerge(chunkId: string, metadata: Record<string, unknown>) {
  return { "@search.action": "merge", chunk_id: chunkId, ...Object.fromEntries(metadataFieldNames.map((name) => [name, metadata[name] ?? (collectionFields.has(name) ? [] : null)])) };
}

export function exactKeyBatches(keys: readonly string[]) {
  const batches: { keys: string[]; query: string }[] = [];
  let batch: string[] = [];
  let query = "";
  for (const key of keys) {
    const term = `"${key.replace(/["\\]/g, "\\$&")}"`;
    if (term.length > 90000) throw new Error("An exact chunk-key query exceeds the safe character limit.");
    if (batch.length && (batch.length === 500 || query.length + 4 + term.length > 90000)) {
      batches.push({ keys: batch, query }); batch = []; query = "";
    }
    batch.push(key); query += `${query ? " OR " : ""}${term}`;
  }
  if (batch.length) batches.push({ keys: batch, query });
  return batches;
}

export async function mergeMetadataBatches(documents: ReturnType<typeof metadataMerge>[], write: (batch: typeof documents) => Promise<unknown>) {
  for (let offset = 0; offset < documents.length; offset += 500) {
    const batch = documents.slice(offset, offset + 500);
    const result = z.object({ value: z.array(z.object({ key: z.string(), status: z.boolean(), statusCode: z.number().optional() })) }).parse(await write(batch));
    const expected = new Set(batch.map((document) => document.chunk_id));
    if (result.value.length !== batch.length || new Set(result.value.map((item) => item.key)).size !== expected.size || result.value.some((item) => !expected.has(item.key) || !item.status)) {
      throw new Error(`Metadata merge failed or omitted documents in batch ${offset / 500 + 1}; stop and resume or roll back using the saved backup.`);
    }
  }
}
