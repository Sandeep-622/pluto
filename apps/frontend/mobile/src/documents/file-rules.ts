import { caseLimits } from "@pluto/shared/cases-contract";

export type PickedFile = {
  uri: string;
  name: string;
  size: number;
  // The first bytes of the file. Pickers can report a HEIC photo as a JPEG, so the type is read from here.
  header: Uint8Array;
};

export const headerLength = 8;
export const unsupportedFile = "Choose one non-empty PDF or JPEG/PNG up to 25 MB. Convert HEIC first.";

const signatures = [
  [0x25, 0x50, 0x44, 0x46, 0x2d], // %PDF-
  [0xff, 0xd8, 0xff], // JPEG
  [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] // PNG
];

// The web's check. The server also counts pages and refuses more than ten.
export function isSupportedFile({ size, header }: Pick<PickedFile, "size" | "header">): boolean {
  if (size === 0 || size > caseLimits.bytes) return false;
  return signatures.some((signature) => signature.every((byte, index) => header[index] === byte));
}
