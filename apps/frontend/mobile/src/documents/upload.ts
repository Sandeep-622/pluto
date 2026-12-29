import { File, UploadType } from "expo-file-system";
import { CaseApiError } from "@pluto/shared/cases-api";
import { unreachable } from "@/api/configure";
import { UploadUnanswered, type UploadRequest } from "./document-chat";

// The phone streams the file itself, so it never enters JavaScript memory. A foreground session is used because a
// background one repeats a failed request on its own, and each document may be sent only once.
export async function uploadDocument({ url, token, uri, signal }: UploadRequest): Promise<void> {
  let sent = false;
  const task = new File(uri).createUploadTask(url, {
    httpMethod: "PUT",
    uploadType: UploadType.BINARY_CONTENT,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/octet-stream" },
    sessionType: "foreground",
    signal,
    onProgress: ({ bytesSent, totalBytes }) => { sent ||= totalBytes > 0 && bytesSent >= totalBytes; }
  });
  const result = await task.uploadAsync().catch((failure: unknown) => {
    if (signal.aborted) throw failure;
    // The server replies only after it has read the document, which can take longer than the phone waits.
    throw sent ? new UploadUnanswered() : new Error(unreachable);
  });
  if (result.status < 200 || result.status >= 300) throw new CaseApiError(errorIn(result.body), result.status);
}

function errorIn(body: string): string {
  try {
    const data: unknown = JSON.parse(body);
    if (typeof data === "object" && data && "error" in data && typeof data.error === "string") return data.error;
  } catch {
    // Not from the API itself, for example a gateway's error page.
  }
  return "Case request failed. Refresh to reconcile saved state before retrying.";
}
