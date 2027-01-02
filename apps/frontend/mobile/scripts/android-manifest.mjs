const chunk = { resourceMap: 0x0180, startElement: 0x0102 };
const versionCodeId = 0x0101021b;
const integer = 0x10;

/** Returns a copy of a compiled AndroidManifest.xml with another android:versionCode. */
export function setVersionCode(manifest, versionCode) {
  if (!Number.isInteger(versionCode) || versionCode < 1 || versionCode > 2_100_000_000) throw new Error(`${versionCode} is not a valid version code.`);
  const result = Buffer.from(manifest);
  let ids = [];
  // The file is a list of chunks: type, header size and whole size. The first element is <manifest>.
  for (let at = result.readUInt16LE(2); at < result.length; at += result.readUInt32LE(at + 4)) {
    const type = result.readUInt16LE(at);
    const body = at + result.readUInt16LE(at + 2);
    if (type === chunk.resourceMap) ids = Array.from({ length: (at + result.readUInt32LE(at + 4) - body) / 4 }, (_, index) => result.readUInt32LE(body + index * 4));
    if (type !== chunk.startElement) continue;
    const first = body + result.readUInt16LE(body + 8);
    for (let index = 0; index < result.readUInt16LE(body + 12); index++) {
      const attribute = first + index * result.readUInt16LE(body + 10);
      if (ids[result.readUInt32LE(attribute + 4)] !== versionCodeId || result[attribute + 15] !== integer) continue;
      result.writeUInt32LE(versionCode, attribute + 16);
      return result;
    }
    break;
  }
  throw new Error("The manifest has no version code.");
}
