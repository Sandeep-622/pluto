import { toLocalMessage, updateRoomCalc } from "@pluto/shared/chats-api";
import type { Message } from "@pluto/shared/history";
import { createObservable } from "./observable";

export const saveDelayMs = 700;

export type CalcDraft = { state: Record<string, string>; result: string | null };
type Save = { roomId: string; seq: string; token: string; draft: CalcDraft; timer?: ReturnType<typeof setTimeout>; sending: boolean; waiting: boolean };

type CalcSavesOptions = {
  token: () => string | null;
  onSaved: (roomId: string, message: Message) => void;
  onError: (roomId: string, error: string) => void;
};

const same = (a: CalcDraft, b: CalcDraft) => a.result === b.result && JSON.stringify(a.state) === JSON.stringify(b.state);

/*
 * Saves shared calculators a moment after the last change. Until a change is saved, the card shows this person's own
 * inputs (`drafts`), so neither an echo of an earlier save nor another member's edit replaces what they are typing.
 */
export function createCalcSaves({ token, onSaved, onError }: CalcSavesOptions) {
  const drafts = createObservable<Record<string, CalcDraft>>({});
  const saves = new Map<string, Save>();

  function change(roomId: string, message: Message, draft: CalcDraft): void {
    const accessToken = token();
    const { id, seq, calc } = message;
    if (!calc || !seq || !accessToken || same(draft, drafts.get()[id] ?? calc)) return;
    const save: Save = saves.get(id) ?? { roomId, seq, token: accessToken, draft, sending: false, waiting: true };
    clearTimeout(save.timer);
    Object.assign(save, { draft, token: accessToken, waiting: true, timer: setTimeout(() => void send(id), saveDelayMs) });
    saves.set(id, save);
    drafts.set({ ...drafts.get(), [id]: draft });
  }

  // One request at a time per calculator, so an older one can never arrive last.
  async function send(id: string): Promise<void> {
    const save = saves.get(id);
    if (!save) return;
    clearTimeout(save.timer);
    save.timer = undefined;
    if (!save.waiting || save.sending) return;
    save.sending = true;
    save.waiting = false;
    const { roomId, seq, token: accessToken, draft } = save;
    const saved = await updateRoomCalc(accessToken, roomId, id, { seq, ...draft });
    save.sending = false;
    if (saves.get(id) !== save) return;
    if ("error" in saved) {
      onError(roomId, saved.error);
      if (saved.status === 404) return drop(id);
      // Kept on the card, and sent again with the next change or `flush`.
      save.waiting = true;
      return;
    }
    onSaved(roomId, toLocalMessage(saved.message));
    if (!save.waiting) drop(id);
    else if (!save.timer) void send(id);
  }

  function drop(id: string): void {
    clearTimeout(saves.get(id)?.timer);
    saves.delete(id);
    if (id in drafts.get()) drafts.set(Object.fromEntries(Object.entries(drafts.get()).filter(([key]) => key !== id)));
  }

  // Sends every waiting change now: before the group closes, the app goes to the background or the person signs out.
  function flush(): void {
    for (const id of [...saves.keys()]) void send(id);
  }

  function reset(): void {
    flush();
    saves.forEach((save) => clearTimeout(save.timer));
    saves.clear();
    drafts.set({});
  }

  return { drafts, change, drop, flush, reset };
}
