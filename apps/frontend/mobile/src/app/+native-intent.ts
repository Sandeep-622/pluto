import { trackingIdSchema } from "@pluto/shared/contract";
import { conversationStore } from "@/conversations";
import { joinCodeFrom, keepJoinCode } from "@/groups";

// Links use the web's addresses, /chat/<id> and /join?code=<code>. Both are screen states here, not routes, so they open
// the home route. This also runs before sign-in is known, when routes behind it cannot be opened yet.
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  const code = joinCodeFrom(path);
  if (code) {
    keepJoinCode(code);
    return "/";
  }
  const id = trackingIdSchema.safeParse(/(?:^|\/)chat\/([^/?#]+)/.exec(path)?.[1]).data;
  if (!id) return path;
  conversationStore.openConversation(id);
  return "/";
}
