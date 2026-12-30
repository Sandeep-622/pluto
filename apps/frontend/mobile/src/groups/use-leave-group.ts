import { useCallback } from "react";
import { useConfirm } from "@/ui";
import { members, stay } from "./runtime";

// Asks first, as on the web, then leaves the group and removes it from this phone.
export function useLeaveGroup(): (roomId: string) => Promise<void> {
  const confirm = useConfirm();
  return useCallback(async (roomId) => {
    const here = stay();
    const agreed = await confirm({ title: "Leave this study group?", confirmLabel: "Leave group", danger: true });
    if (agreed && here()) await members.leave(roomId);
  }, [confirm]);
}
