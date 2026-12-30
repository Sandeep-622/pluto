import type { ChatEvent } from "@pluto/shared/contract";

// An answer arrives in many small pieces. Applying them together about ten times a second keeps slow phones smooth.
export const batchMs = 90;

export function createEventBatcher(apply: (events: ChatEvent[]) => void) {
  let pending: ChatEvent[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;

  function flush(): void {
    clearTimeout(timer);
    timer = undefined;
    if (!pending.length) return;
    const events = pending;
    pending = [];
    apply(events);
  }

  function push(event: ChatEvent): void {
    const last = pending.at(-1);
    if (event.type === "delta" && last?.type === "delta" && last.section === event.section) {
      pending[pending.length - 1] = { ...last, text: last.text + event.text };
    } else pending.push(event);
    timer ??= setTimeout(flush, batchMs);
  }

  return { push, flush };
}
