import { Directory, File, Paths } from "expo-file-system";
import { Platform } from "react-native";

// The pickers' own folders in the app's cache.
const pickerFolders = ["ImagePicker", "DocumentPicker"];

function quietly(work: () => void): void {
  try {
    work();
  } catch {
    // Already gone. Nothing may be logged here, because a file name can identify a patient.
  }
}

function removeFile(uri: string): void {
  quietly(() => new File(uri).delete());
}

// iPhone puts files chosen in Files into "tmp/<app ID>-Inbox".
function inboxes(): Directory[] {
  if (Platform.OS !== "ios") return [];
  const temporary = new Directory(Paths.cache, "..", "..", "tmp");
  if (!temporary.exists) return [];
  return temporary.list().filter((item): item is Directory => item instanceof Directory && item.name.endsWith("-Inbox"));
}

function clearFiles(): void {
  for (const name of pickerFolders) quietly(() => new Directory(Paths.cache, name).delete());
  quietly(() => inboxes().forEach((folder) => folder.delete()));
}

export const temporaryFiles = { remove: removeFile, clear: clearFiles };
