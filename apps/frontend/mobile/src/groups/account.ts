export type Person = { email: string; token: string; name?: string };
export type Account = ReturnType<typeof createAccount>;

// Who is signed in. Anything that waits for the server takes `stay()` first and checks it afterwards.
export function createAccount() {
  let person: Person | null = null;
  // Goes up at every sign-in and sign-out. A renewed sign-in has a new token but is the same visit.
  let visit = 0;
  return {
    person: () => person,
    token: () => person?.token ?? null,
    set(next: Person | null): void {
      if (next?.email !== person?.email) visit += 1;
      person = next;
    },
    // The function it returns tells whether the same visit still lasts.
    stay(): () => boolean {
      const started = visit;
      return () => person !== null && visit === started;
    }
  };
}
