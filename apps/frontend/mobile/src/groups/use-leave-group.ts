import { useCallback } from "react";
import { useConfirm } from "@/ui";
import { members } from "./runtime";

// Asks first, as on the web, then leaves the group and removes it from this phone.
export function useLeaveGroup(): (roomId: string) => Promise<void> {
  const confirm = useConfirm();
  return useCallback(async (roomId) => {
    if (await confirm({ title: "Leave this study group?", confirmLabel: "Leave group", danger: true })) await members.leave(roomId);
  }, [confirm]);
}
