import { beforeEach, expect, it, vi } from "vitest";
import { pickDocument } from "../src/documents/picker";

const { deleted, readBytes } = vi.hoisted(() => ({ deleted: [] as string[], readBytes: vi.fn() }));

vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("expo-image-picker", () => ({ UIImagePickerPreferredAssetRepresentationMode: {} }));
vi.mock("expo-document-picker", () => ({ getDocumentAsync: async () => ({ canceled: false, assets: [{ uri: "file:///inbox/a.pdf", name: "a.pdf" }] }) }));
vi.mock("expo-file-system", () => ({
  Directory: class {}, Paths: {},
  File: class {
    size = 10;
    constructor(readonly uri: string) {}
    open() { return { readBytes, close: () => undefined }; }
    delete() { deleted.push(this.uri); }
  }
}));

beforeEach(() => { deleted.length = 0; });

it("keeps the copy of a file it could read", async () => {
  readBytes.mockResolvedValue(new Uint8Array(8));
  expect(await pickDocument("files")).toMatchObject({ uri: "file:///inbox/a.pdf", size: 10 });
  expect(deleted).toEqual([]);
});

it("deletes the copy of a file it could not read", async () => {
  readBytes.mockRejectedValue(new Error("unreadable"));
  await expect(pickDocument("files")).rejects.toThrow("unreadable");
  expect(deleted).toEqual(["file:///inbox/a.pdf"]);
});
