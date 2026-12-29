import { trackingIdSchema } from "@pluto/shared/contract";
import { conversationStore } from "@/conversations";

// Links use the web's address, /chat/<id>. The chat is a screen state here, not a route, so a link to it opens the home
// route. This also runs before sign-in is known, when routes behind it cannot be opened yet.
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  const id = trackingIdSchema.safeParse(/(?:^|\/)chat\/([^/?#]+)/.exec(path)?.[1]).data;
  if (!id) return path;
  conversationStore.openConversation(id);
  return "/";
}
