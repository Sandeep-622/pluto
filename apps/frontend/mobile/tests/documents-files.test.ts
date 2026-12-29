import { describe, expect, it } from "vitest";
import { caseLimits } from "@pluto/shared/cases-contract";
import { isSupportedFile } from "../src/documents/file-rules";

const bytes = (...values: number[]) => Uint8Array.from(values);
const pdf = new TextEncoder().encode("%PDF-1.7");
const jpeg = bytes(0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46);
const png = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
const heic = bytes(0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70);

describe("choosing a file", () => {
  it.each([["PDF", pdf], ["JPEG", jpeg], ["PNG", png]])("accepts a %s up to 25 MB", (_name, header) => {
    expect(isSupportedFile({ size: 1, header })).toBe(true);
    expect(isSupportedFile({ size: caseLimits.bytes, header })).toBe(true);
    expect(isSupportedFile({ size: caseLimits.bytes + 1, header })).toBe(false);
  });

  it("refuses empty files, HEIC photos and anything else, whatever the picker called them", () => {
    expect(isSupportedFile({ size: 0, header: pdf })).toBe(false);
    expect(isSupportedFile({ size: 10, header: heic })).toBe(false);
    expect(isSupportedFile({ size: 10, header: bytes(0x47, 0x49, 0x46) })).toBe(false);
    expect(isSupportedFile({ size: 2, header: jpeg.slice(0, 2) })).toBe(false);
  });
});
