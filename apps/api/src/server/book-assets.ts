import { createHash } from "node:crypto";
import { BlobServiceClient } from "@azure/storage-blob";
import { z } from "zod";
import { getConfig } from "./config";
import { searchSupplements, supplementFilter } from "./book-supplements";
import { configuredBookReleases } from "./book-releases";

export const bookAssetRequestSchema = z.object({
  id: z.string().regex(/^[a-f0-9]{64}$/),
  releaseId: z.string().regex(/^[a-f0-9]{64}$/),
  variant: z.enum(["thumbnail", "display"])
}).strict();
export type BookAssetRequest = z.infer<typeof bookAssetRequestSchema>;

export async function getBookAsset(request: BookAssetRequest): Promise<Buffer | undefined> {
  const config = getConfig();
  if (config.ENABLE_BOOK_VISUALS !== "true") return undefined;
  const release = configuredBookReleases(config).find((release) => release.release_id === request.releaseId);
  if (!release) return undefined;
  const signal = AbortSignal.timeout(15000);
  const records = await searchSupplements({
    search: "*", top: 1,
    filter: `${supplementFilter([release])} and id eq '${request.id}' and record_type eq 'visual' and review_status eq 'retrieval-approved'`
  }, signal);
  const record = records[0];
  if (!record) return undefined;
  if (record.id !== request.id || record.release_id !== request.releaseId || record.book_id !== release.book_id
    || record.record_type !== "visual" || record.review_status !== "retrieval-approved") throw new Error("Asset approval mismatch");
  const expectedBytes = request.variant === "thumbnail" ? record.thumbnail_bytes : record.display_bytes;
  const expectedHash = request.variant === "thumbnail" ? record.thumbnail_sha256 : record.display_sha256;
  if (!expectedBytes || !expectedHash) throw new Error("Asset manifest is incomplete");
  const blob = BlobServiceClient.fromConnectionString(config.BOOK_ASSET_CONNECTION_STRING!)
    .getContainerClient(config.BOOK_ASSET_CONTAINER!)
    .getBlockBlobClient(`${record.release_id}/${expectedHash}.jpg`);
  const response = await blob.download(0, expectedBytes + 1, { abortSignal: signal });
  if (response.contentLength !== expectedBytes || !response.readableStreamBody) {
    response.readableStreamBody?.destroy();
    throw new Error("Asset byte count mismatch");
  }
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of response.readableStreamBody) {
    const bytes = Buffer.from(chunk);
    length += bytes.length;
    if (length > expectedBytes) {
      response.readableStreamBody.destroy();
      throw new Error("Asset exceeds approved size");
    }
    chunks.push(bytes);
  }
  const content = Buffer.concat(chunks);
  if (content.length !== expectedBytes || createHash("sha256").update(content).digest("hex") !== expectedHash
    || content[0] !== 0xff || content[1] !== 0xd8 || content[2] !== 0xff
    || content[content.length - 2] !== 0xff || content[content.length - 1] !== 0xd9) throw new Error("Asset integrity or format mismatch");
  return content;
}
