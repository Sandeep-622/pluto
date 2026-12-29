import { getDocumentAsync } from "expo-document-picker";
import { File } from "expo-file-system";
import {
  launchCameraAsync, launchImageLibraryAsync, requestCameraPermissionsAsync, UIImagePickerPreferredAssetRepresentationMode, type ImagePickerResult
} from "expo-image-picker";
import { Platform } from "react-native";
import type { PickSource } from "./document-chat";
import { headerLength, type PickedFile } from "./file-rules";
import { temporaryFiles } from "./temporary-files";

const ios = Platform.OS === "ios";

export async function pickDocument(source: PickSource): Promise<PickedFile | null> {
  if (source === "files") return pickFromFiles();
  return source === "camera" ? takePhoto() : pickPhoto();
}

async function pickFromFiles(): Promise<PickedFile | null> {
  // iPhone already hands over a copy. Asking for another would leave the first one behind.
  const result = await getDocumentAsync({ type: ["application/pdf", "image/jpeg", "image/png"], copyToCacheDirectory: !ios });
  const asset = result.assets?.[0];
  return asset ? describe(asset.uri, asset.name) : null;
}

// Neither phone asks for permission here: the system picker shares only the chosen photo.
async function pickPhoto(): Promise<PickedFile | null> {
  return photoFrom(await launchImageLibraryAsync({
    mediaTypes: "images",
    // iPhone converts HEIC to JPEG in this mode. Android converts it when it compresses, and copies it unchanged at quality 1.
    preferredAssetRepresentationMode: UIImagePickerPreferredAssetRepresentationMode.Compatible,
    quality: ios ? 1 : 0.9
  }));
}

async function takePhoto(): Promise<PickedFile | null> {
  const { granted } = await requestCameraPermissionsAsync();
  if (!granted) throw new Error("Medeula cannot use the camera. Allow it in your phone's settings, or choose a photo instead.");
  try {
    return await photoFrom(await launchCameraAsync({ mediaTypes: "images", quality: 0.9 }));
  } catch {
    throw new Error("The camera could not be opened. Choose a photo or a file instead.");
  }
}

async function photoFrom(result: ImagePickerResult): Promise<PickedFile | null> {
  const asset = result.assets?.[0];
  return asset ? describe(asset.uri, asset.fileName ?? "Photo") : null;
}

async function describe(uri: string, name: string): Promise<PickedFile> {
  try {
    const file = new File(uri);
    const handle = file.open();
    try {
      return { uri, name, size: file.size, header: await handle.readBytes(headerLength) };
    } finally {
      handle.close();
    }
  } catch (failure) {
    temporaryFiles.remove(uri);
    throw failure;
  }
}
