import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseGoogleCredential, type AuthSession } from "@pluto/shared/auth";
import { createSessionController, type StoredSession } from "../src/session/session-controller";

const asha = "asha@example.com";
const rohan = "rohan@example.com";
let issued = 0;

// Every token differs, as Google's do.
function tokenFor(email: string, minutes = 60): string {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${encode({ alg: "none" })}.${encode({ email, exp: Math.floor(Date.now() / 1000) + minutes * 60, n: ++issued })}.sig`;
}
const sessionFor = (email: string, minutes = 60): AuthSession => parseGoogleCredential(tokenFor(email, minutes));

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

// A phone with one person's data on it. `log` holds the order of everything that touched the disk.
function setup({ stored = null, expired = null, owner = null }: { stored?: AuthSession | null; expired?: AuthSession | null; owner?: string | null } = {}) {
  const disk = { saved: (stored ?? expired) as AuthSession | null, owner, broken: false };
  const log: string[] = [];
  const credentials = {
    load: vi.fn(async (): Promise<StoredSession> => ({ session: stored, expired, signedOut: false })),
    save: vi.fn(async (session: AuthSession) => { disk.saved = session; log.push(`save ${session.email}`); }),
    clear: vi.fn(async () => { disk.saved = null; log.push("clear"); return true; })
  };
  const userData = {
    claim: vi.fn((next: string) => {
      log.push(`claim ${next}`);
      if (disk.broken) return false;
      disk.owner = next;
      return true;
    }),
    erase: vi.fn(() => { log.push("erase"); disk.owner = null; return !disk.broken; })
  };
  const identity = {
    signIn: vi.fn(async (): Promise<string | null> => tokenFor(asha)),
    renew: vi.fn(async (email: string): Promise<string | null> => tokenFor(email)),
    resume: vi.fn(async (): Promise<string | null> => null),
    signOut: vi.fn(async () => undefined)
  };
  const session = createSessionController({ identity, credentials, userData });
  return { disk, log, credentials, userData, identity, session };
}

const flush = () => vi.advanceTimersByTimeAsync(0);
const minutes = (count: number) => vi.advanceTimersByTimeAsync(count * 60_000);

beforeEach(() => { vi.useFakeTimers({ now: new Date("2026-12-30T00:00:00Z") }); });
afterEach(() => { vi.useRealTimers(); });

describe("signing out", () => {
  it("ends the session at once, before the stored one is deleted", async () => {
    const phone = setup({ stored: sessionFor(asha), owner: asha });
    await phone.session.restore();
    phone.credentials.clear.mockReturnValueOnce(new Promise(() => undefined));
    void phone.session.signOut();
    expect(phone.session.getState()).toMatchObject({ status: "signedOut", session: null });
    expect(phone.userData.erase).toHaveBeenCalled();
  });

  it("is not undone by a renewal that starts while the stored session is being deleted", async () => {
    const phone = setup({ stored: sessionFor(asha, 4), owner: asha });
    await phone.session.restore();
    const deletion = deferred<boolean>();
    phone.credentials.clear.mockReturnValueOnce(deletion.promise);
    const done = phone.session.signOut();
    await minutes(2);
    phone.session.opened();
    await flush();
    deletion.resolve(true);
    await done;
    await minutes(5);
    expect(phone.identity.renew).not.toHaveBeenCalled();
    expect(phone.credentials.save).not.toHaveBeenCalled();
    expect(phone.session.getState().status).toBe("signedOut");
  });

  it("is not undone by a renewal that was already running, and Google's sheet does not follow", async () => {
    const phone = setup({ stored: sessionFor(asha, 4), owner: asha });
    await phone.session.restore();
    const silent = deferred<string | null>();
    phone.identity.renew.mockReturnValue(silent.promise);
    await minutes(4);
    phone.session.opened();
    await phone.session.signOut();
    silent.resolve(null);
    await flush();
    expect(phone.identity.resume).not.toHaveBeenCalled();
    expect(phone.session.getState()).toEqual({ status: "signedOut", session: null, notice: null });
  });

  it("is not undone by a sign-in that started before it", async () => {
    const phone = setup({ stored: sessionFor(asha), owner: asha });
    await phone.session.restore();
    const picker = deferred<string | null>();
    const signingIn = phone.session.signIn(() => picker.promise);
    await phone.session.signOut();
    picker.resolve(tokenFor(asha));
    await signingIn;
    expect(phone.credentials.save).not.toHaveBeenCalled();
    expect(phone.session.getState().status).toBe("signedOut");
  });

  it("is not undone by a sign-in that is being saved", async () => {
    const phone = setup();
    await phone.session.restore();
    const write = deferred<void>();
    phone.credentials.save.mockReturnValueOnce(write.promise);
    const signingIn = phone.session.signIn();
    await flush();
    await phone.session.signOut();
    write.resolve();
    await signingIn;
    expect(phone.session.getState().status).toBe("signedOut");
  });
});

describe("restoring on launch", () => {
  it("does not replace a sign-in that finished first", async () => {
    const phone = setup({ stored: sessionFor(asha), owner: asha });
    const read = deferred<StoredSession>();
    phone.credentials.load.mockReturnValueOnce(read.promise);
    const restoring = phone.session.restore();
    await phone.session.signIn(async () => tokenFor(rohan));
    read.resolve({ session: sessionFor(asha), expired: null, signedOut: false });
    await restoring;
    expect(phone.session.getState().session?.email).toBe(rohan);
    expect(phone.disk.owner).toBe(rohan);
  });

  it("does not bring a session back after a sign-out", async () => {
    const phone = setup({ expired: sessionFor(asha), owner: asha });
    const silent = deferred<string | null>();
    phone.identity.renew.mockReturnValueOnce(silent.promise);
    const restoring = phone.session.restore();
    await flush();
    await phone.session.signOut();
    silent.resolve(tokenFor(asha));
    await restoring;
    expect(phone.session.getState().status).toBe("signedOut");
    expect(phone.disk.saved).toBeNull();
  });
});

describe("a sign-out that failed", () => {
  it("is finished on the next launch", async () => {
    const phone = setup({ owner: asha });
    phone.credentials.load.mockResolvedValueOnce({ session: null, expired: null, signedOut: true });
    await phone.session.restore();
    expect(phone.log).toEqual(["erase"]);
    expect(phone.session.getState()).toEqual({ status: "signedOut", session: null, notice: null });
  });

  it("is reported when the stored session could be neither deleted nor marked", async () => {
    const phone = setup({ stored: sessionFor(asha), owner: asha });
    await phone.session.restore();
    phone.credentials.clear.mockResolvedValueOnce(false);
    await phone.session.signOut();
    expect(phone.session.getState()).toMatchObject({ status: "signedOut", notice: expect.stringMatching(/could not finish signing you out/) });
  });
});

describe("whose data is on the phone", () => {
  it("claims the data before a sign-in is saved", async () => {
    const phone = setup({ owner: asha });
    await phone.session.restore();
    await phone.session.signIn(async () => tokenFor(rohan));
    expect(phone.log).toEqual([`claim ${rohan}`, `save ${rohan}`]);
  });

  it("claims the data before a restored session is shown", async () => {
    const phone = setup({ stored: sessionFor(rohan), owner: asha });
    phone.session.subscribe(() => phone.log.push(phone.session.getState().status));
    await phone.session.restore();
    expect(phone.log).toEqual([`claim ${rohan}`, "signedIn"]);
  });

  it("claims the data before a renewal is saved, on launch and later", async () => {
    const launch = setup({ expired: sessionFor(asha), owner: asha });
    await launch.session.restore();
    expect(launch.log).toEqual([`claim ${asha}`, `save ${asha}`]);
    launch.log.length = 0;
    await minutes(58);
    expect(launch.log).toEqual([`claim ${asha}`, `save ${asha}`]);
  });

  it("refuses the sign-in with a readable message when the data cannot be claimed", async () => {
    const phone = setup({ owner: asha });
    await phone.session.restore();
    phone.disk.broken = true;
    await expect(phone.session.signIn(async () => tokenFor(rohan))).rejects.toThrow(/could not open its storage/);
    expect(phone.credentials.save).not.toHaveBeenCalled();
    expect(phone.session.getState().status).toBe("signedOut");
  });

  it("stays signed out with a readable message when a restored session cannot claim the data", async () => {
    const phone = setup({ stored: sessionFor(rohan), owner: asha });
    phone.disk.broken = true;
    await phone.session.restore();
    expect(phone.session.getState()).toMatchObject({ status: "signedOut", session: null, notice: expect.stringMatching(/could not open its storage/) });
  });

  it("does not take a renewed token when the data cannot be claimed, and ends the session when it runs out", async () => {
    const phone = setup({ stored: sessionFor(asha, 4), owner: asha });
    await phone.session.restore();
    phone.disk.broken = true;
    await minutes(2);
    expect(phone.credentials.save).not.toHaveBeenCalled();
    expect(phone.session.getState().status).toBe("signedIn");
    await minutes(3);
    expect(phone.session.getState()).toMatchObject({ status: "signedOut", notice: expect.stringMatching(/could not open its storage/) });
  });

  it("leaves the loading screen when a sign-in overtakes the launch check and then fails", async () => {
    const phone = setup({ owner: asha });
    phone.disk.broken = true;
    const read = deferred<StoredSession>();
    phone.credentials.load.mockReturnValueOnce(read.promise);
    const restoring = phone.session.restore();
    await expect(phone.session.signIn()).rejects.toThrow();
    read.resolve({ session: null, expired: null, signedOut: false });
    await restoring;
    expect(phone.session.getState().status).toBe("signedOut");
  });

  it("says so when signing out could not erase everything", async () => {
    const phone = setup({ stored: sessionFor(asha), owner: asha });
    await phone.session.restore();
    phone.disk.broken = true;
    await phone.session.signOut();
    expect(phone.session.getState()).toMatchObject({ status: "signedOut", notice: expect.stringMatching(/could not be erased/) });
  });
});

describe("a rejected token", () => {
  async function returnsWithExpiredToken() {
    const phone = setup({ stored: sessionFor(asha, 10), owner: asha });
    await phone.session.restore();
    const token = phone.session.getState().session!.token;
    // The phone slept past the expiry without running any timer.
    vi.setSystemTime(Date.now() + 30 * 60_000);
    const silent = deferred<string | null>();
    phone.identity.renew.mockReturnValue(silent.promise);
    phone.session.opened();
    const rejected = phone.session.rejected(token);
    await flush();
    return { phone, silent, rejected };
  }

  it("waits for the renewal that is running, and keeps the session when it succeeds", async () => {
    const { phone, silent, rejected } = await returnsWithExpiredToken();
    expect(phone.session.getState().status).toBe("signedIn");
    const next = tokenFor(asha);
    silent.resolve(next);
    await rejected;
    expect(phone.session.getState().session?.token).toBe(next);
    expect(phone.credentials.clear).not.toHaveBeenCalled();
  });

  it("ends the session when that renewal fails", async () => {
    const { phone, silent, rejected } = await returnsWithExpiredToken();
    silent.resolve(null);
    await rejected;
    expect(phone.session.getState()).toMatchObject({ status: "signedOut", notice: "Your session ended. Sign in again." });
  });

  it("ends the session at once when the token should still work", async () => {
    const phone = setup({ stored: sessionFor(asha), owner: asha });
    await phone.session.restore();
    await phone.session.rejected(phone.session.getState().session!.token);
    expect(phone.session.getState().status).toBe("signedOut");
    expect(phone.identity.renew).not.toHaveBeenCalled();
  });

  it("ends the session once when several requests are refused together", async () => {
    const { phone, silent, rejected } = await returnsWithExpiredToken();
    const second = phone.session.rejected(phone.session.getState().session!.token);
    silent.resolve(null);
    await Promise.all([rejected, second]);
    expect(phone.credentials.clear).toHaveBeenCalledTimes(1);
  });

  it("does not end the session when the answer belongs to an older token", async () => {
    const phone = setup({ stored: sessionFor(asha), owner: asha });
    await phone.session.restore();
    await phone.session.rejected("older.token.sig");
    expect(phone.session.getState().status).toBe("signedIn");
  });
});

describe("renewing", () => {
  it("renews before the token ends, and keeps trying while offline", async () => {
    const phone = setup({ stored: sessionFor(asha, 10), owner: asha });
    await phone.session.restore();
    phone.identity.renew.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    await minutes(7);
    expect(phone.session.getState().status).toBe("signedIn");
    await minutes(1);
    expect(phone.identity.renew).toHaveBeenCalledTimes(3);
    expect(phone.disk.saved?.token).toBe(phone.session.getState().session?.token);
  });

  it("brings up Google's sheet only when the person opens the app after the session ended", async () => {
    const phone = setup({ stored: sessionFor(asha, 4), owner: asha });
    await phone.session.restore();
    phone.identity.renew.mockResolvedValue(null);
    await minutes(6);
    expect(phone.identity.resume).not.toHaveBeenCalled();
    expect(phone.session.getState().status).toBe("signedOut");

    const opened = setup({ stored: sessionFor(asha, 10), owner: asha });
    await opened.session.restore();
    opened.identity.renew.mockResolvedValue(null);
    opened.identity.resume.mockResolvedValue(tokenFor(asha, 90));
    vi.setSystemTime(Date.now() + 20 * 60_000);
    opened.session.opened();
    await flush();
    expect(opened.identity.resume).toHaveBeenCalledTimes(1);
    expect(opened.session.getState().status).toBe("signedIn");
  });

  it("renews the next person while an older renewal is still waiting", async () => {
    const phone = setup({ stored: sessionFor(asha, 4), owner: asha });
    await phone.session.restore();
    const silent = deferred<string | null>();
    phone.identity.renew.mockReturnValueOnce(silent.promise);
    await minutes(2);
    await phone.session.signOut();
    await phone.session.signIn(async () => tokenFor(rohan, 5));
    await minutes(3);
    silent.resolve(tokenFor(asha));
    await flush();
    expect(phone.session.getState().session?.email).toBe(rohan);
    expect(phone.identity.renew).toHaveBeenLastCalledWith(rohan);
  });
});
