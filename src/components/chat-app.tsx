"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { applyChatEventToSections, maxMentionsPerMessage, trackingIdSchema, type ChatEvent, type DoctorVerificationResponse, type FeedbackReason, type FeedbackValue, type ProfileRequest, type RoomBlock, type RoomMember } from "@/lib/contract";
import { activeMentionQuery, insertMention, mentionOptions, mentionedUserIds, type MentionOption } from "@/lib/mentions";
import { authStorageKey, googleClientId, isAuthSessionValid, msUntilSessionRefresh, parseGoogleCredential, restoreAuthSession, type AuthSession } from "@/lib/auth";
import { historyKey, requestHistory, restoreHistory, type Conversation, type Message } from "@/lib/history";
import {
  createGroupRoom,
  createRoomInvite,
  deleteCloudConversation,
  fetchCloudConversations,
  fetchConversationMessages,
  fetchRoomBlocks,
  fetchRoomMembers,
  importLocalConversations,
  isRoomRevoked,
  joinRoomByCode,
  leaveRoom,
  removeRoomMember,
  sendRoomMessage,
  toLocalMessage,
  unblockRoomMember
} from "@/lib/chats-api";
import { connectRoomRealtime, negotiateRoomRealtime } from "@/lib/realtime";
import { readChatStream } from "@/lib/stream";
import { apiUrl } from "@/lib/api";
import { cacheProfile, fetchProfile, readCachedProfile, submitProfile } from "@/lib/profile";
import { useSessionTracking } from "@/lib/tracking";
import { fetchVerification } from "@/lib/verification";
import { Answer } from "./answer";
import { Icon, MedeulaMark } from "./icon";
import { LandingPage } from "./landing-page";
import { Onboarding } from "./onboarding";
import { DisplayName, DoctorVerificationForm, ProfileOverview, type ProfileView } from "./profile-page";
import { RoomMembersPanel, canRemoveMember } from "./room-members-panel";
import { RoomAvatar, RoomMessage, roomMessageKind } from "./room-message";
import { ThemeToggle } from "./theme-toggle";
import { VerificationReview } from "./verification-review";

const suggestions = [
  { label: "Understand a symptom", question: "What do the indexed books explain about the causes of headache?", icon: "chat" as const },
  { label: "Explore a mechanism", question: "Explain the mechanism of insulin action using the indexed books.", icon: "book" as const },
  { label: "Connect the concepts", question: "How do the indexed books distinguish migraine from tension-type headache?", icon: "globe" as const }
];

function applyEvent(message: Message, event: ChatEvent): Message {
  if (event.type === "done") return { ...message, status: message.sections.some((section) => section.status === "error") ? "error" : "complete" };
  return { ...message, sections: applyChatEventToSections(message.sections, event) };
}

function readChatIdFromPath(pathname: string): string | null {
  const match = pathname.match(/^\/chat\/([^/?#]+)\/?$/);
  if (!match?.[1]) return null;
  const decoded = decodeURIComponent(match[1]);
  return trackingIdSchema.safeParse(decoded).success ? decoded : null;
}

type AppView = "chat" | ProfileView;
const profilePaths: Record<ProfileView, string> = { profile: "/profile", verify: "/profile/verification", review: "/profile/review" };

function readViewFromPath(pathname: string): AppView {
  const path = pathname.replace(/\/+$/, "") || "/";
  const match = (Object.entries(profilePaths) as [ProfileView, string][]).find(([, target]) => target === path);
  return match?.[0] ?? "chat";
}

function isProfilePath(pathname: string): boolean {
  return readViewFromPath(pathname) !== "chat";
}

function setUrl(target: string, replace: boolean) {
  if (typeof window === "undefined" || window.location.pathname === target) return;
  try {
    if (replace) window.history.replaceState(null, "", target);
    else window.history.pushState(null, "", target);
  } catch { /* Ignore history API restrictions. */ }
}

function syncChatUrl(id: string | null, replace = false) {
  if (typeof window === "undefined") return;
  // Background syncs replace the URL and must not pull the reader off their profile. Explicit navigation pushes and does.
  if (replace && isProfilePath(window.location.pathname)) return;
  setUrl(id ? `/chat/${encodeURIComponent(id)}` : "/", replace);
}

const pendingJoinStorageKey = "pluto-pending-join-code";
const roomSeenStorageKey = "pluto-room-seen-v1";
const sidebarCollapsedStorageKey = "pluto-sidebar-collapsed-v1";
const viewerIdStorageKey = "pluto-viewer-id-v1";

// The viewer's own room user ID. Remembered so a reload can tell this viewer's group messages apart before the list loads.
function readStoredViewerId(): string | null {
  if (typeof window === "undefined") return null;
  try { return localStorage.getItem(viewerIdStorageKey); } catch { return null; }
}

function readJoinCodeFromLocation(): string | null {
  if (typeof window === "undefined") return null;
  if (!window.location.pathname.startsWith("/join")) return null;
  const code = new URLSearchParams(window.location.search).get("code")?.trim();
  return code && code.length >= 8 ? code : null;
}

function readSeenRooms(): Record<string, number> {
  try {
    const raw = localStorage.getItem(roomSeenStorageKey);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    const result: Record<string, number> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === "number" && Number.isFinite(value)) result[key] = value;
    }
    return result;
  } catch {
    return {};
  }
}

function mergeRoomMessages(existing: Message[], incoming: Message[]): Message[] {
  const byId = new Map<string, Message>();
  for (const item of existing) byId.set(item.id, item);
  for (const item of incoming) byId.set(item.id, item);
  const merged = [...byId.values()];
  merged.sort((a, b) => {
    if (a.seq && b.seq) return a.seq.localeCompare(b.seq);
    return 0;
  });
  return merged;
}

export function ChatApp() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  // layout.tsx marks a signed-in visitor before hydration so the landing stays hidden. Clear the mark in the
  // commit that shows the restored view, before the browser paints it.
  useLayoutEffect(() => {
    if (ready) document.documentElement.removeAttribute("data-session");
  }, [ready]);
  const [question, setQuestion] = useState("");
  // The @mention list in group rooms: the caret, the highlighted option, and the @ the user closed with Escape or a pick.
  const [caret, setCaret] = useState(0);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [mentionDismissedAt, setMentionDismissedAt] = useState<number | null>(null);
  // Members picked from the list. Only those whose @name is still in the message are sent as mentions.
  const pickedMentions = useRef<{ userId: string; label: string }[]>([]);
  // Where the caret goes once a pick has put its text into the composer.
  const pendingCaret = useRef<number | null>(null);
  const [includeWeb, setIncludeWeb] = useState(true);
  const [busy, setBusy] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [error, setError] = useState("");
  const [storageError, setStorageError] = useState("");
  const [webAvailable, setWebAvailable] = useState(true);
  const [auth, setAuth] = useState<AuthSession | null>(null);
  const [profileStatus, setProfileStatus] = useState<"checking" | "needed" | "done">("checking");
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState("");
  const [profileInfo, setProfileInfo] = useState<ProfileRequest | null>(null);
  const [view, setView] = useState<AppView>("chat");
  const [verification, setVerification] = useState<DoctorVerificationResponse | null>(null);
  const [verificationState, setVerificationState] = useState<"loading" | "ready" | "failed">("loading");
  const [verificationReload, setVerificationReload] = useState(0);
  const [cloudAvailable, setCloudAvailable] = useState(false);
  const [viewerId, setViewerId] = useState<string | null>(readStoredViewerId);
  const [pendingImport, setPendingImport] = useState<Conversation[]>([]);
  const [importing, setImporting] = useState(false);
  const [groupPanelOpen, setGroupPanelOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [groupBusy, setGroupBusy] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const [roomMembers, setRoomMembers] = useState<RoomMember[]>([]);
  // Removed members are kept per room, so a list from one room never shows up in another.
  const [roomBlockState, setRoomBlockState] = useState<{ roomId: string; blocks: RoomBlock[] } | null>(null);
  const [memberAction, setMemberAction] = useState<string | null>(null);
  const [memberNotice, setMemberNotice] = useState("");
  const [memberError, setMemberError] = useState("");
  const membersPanel = useRef<HTMLDivElement>(null);
  // Ends this viewer's access to a study group after the server confirms they were removed. Callers check first, so a
  // network blip never closes the room.
  const endRoomAccess = useCallback((roomId: string) => {
    cloudLoadedIds.current.delete(roomId);
    setConversations((items) => items.filter((item) => item.id !== roomId));
    setActiveId(null);
    syncChatUrl(null, true);
    setMembersOpen(false);
    setRoomMembers([]);
    setRoomBlockState(null);
    setMemberAction(null);
    setMemberNotice("");
    setMemberError("");
    setError("You no longer have access to this study group.");
  }, []);
  const [inviteCopied, setInviteCopied] = useState(false);
  // Stores the room whose ⋯ menu is open, so the menu closes on its own when the user switches rooms.
  const [roomMenuOpenFor, setRoomMenuOpenFor] = useState<string | null>(null);
  const roomMenu = useRef<HTMLDivElement>(null);
  const roomMenuButton = useRef<HTMLButtonElement>(null);
  const [pendingJoinCode, setPendingJoinCode] = useState<string | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [seenRooms, setSeenRooms] = useState<Record<string, number>>({});
  const { sessionId, track, endSession } = useSessionTracking(auth?.token);
  const abort = useRef<AbortController | null>(null);
  const sending = useRef(false);
  const historyWritable = useRef(true);
  const cloudLoadedIds = useRef<Set<string>>(new Set());
  const bottom = useRef<HTMLDivElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const useWeb = includeWeb && webAvailable;

  // After a pick, moves the caret to just after the inserted name once the textarea holds the new text.
  useLayoutEffect(() => {
    if (pendingCaret.current === null || !textarea.current) return;
    textarea.current.setSelectionRange(pendingCaret.current, pendingCaret.current);
    pendingCaret.current = null;
  }, [question]);

  /* eslint-disable react-hooks/set-state-in-effect -- Restore browser-only state after hydration and report storage failures. */
  useEffect(() => {
    // Browser persistence is restored after hydration, never during server rendering.
    const urlChatId = readChatIdFromPath(window.location.pathname);
    const urlJoinCode = readJoinCodeFromLocation();
    let effectiveJoinCode = urlJoinCode;
    try {
      if (urlJoinCode) sessionStorage.setItem(pendingJoinStorageKey, urlJoinCode);
      else effectiveJoinCode = sessionStorage.getItem(pendingJoinStorageKey);
    } catch { /* Ignore sessionStorage failures. */ }
    if (effectiveJoinCode) setPendingJoinCode(effectiveJoinCode);
    else setView(readViewFromPath(window.location.pathname));
    setSeenRooms(readSeenRooms());
    try {
      if (localStorage.getItem(sidebarCollapsedStorageKey) === "1") setSidebarCollapsed(true);
    } catch { /* Ignore storage failures. */ }
    let restoredAuth: AuthSession | null = null;
    try {
      const savedAuth = localStorage.getItem(authStorageKey);
      if (savedAuth) {
        restoredAuth = restoreAuthSession(savedAuth);
        if (restoredAuth) setAuth(restoredAuth);
        else localStorage.removeItem(authStorageKey);
      }
    } catch { /* Ignore browser storage failures for auth state; user can sign in again. */ }
    if (!restoredAuth && urlChatId && !effectiveJoinCode) syncChatUrl(null, true);
    try {
      const saved = localStorage.getItem(historyKey);
      if (saved) {
        const restored = restoreHistory(saved);
        setConversations(restored);
        const initialId = urlChatId ?? restored[0]?.id ?? null;
        setActiveId(initialId);
        const initialConv = restored.find((item) => item.id === initialId);
        setIncludeWeb(initialConv?.messages.findLast((message) => message.role === "user")?.includeWeb ?? true);
        if (restoredAuth && initialId && !urlChatId && !effectiveJoinCode) syncChatUrl(initialId, true);
      } else if (urlChatId) {
        setActiveId(urlChatId);
      }
    } catch {
      historyWritable.current = false;
      setStorageError("Saved chats could not be loaded. You can continue, or clear this browser's saved chats.");
      if (urlChatId) setActiveId(urlChatId);
    }
    setReady(true);
    const onPopState = () => {
      const nextId = readChatIdFromPath(window.location.pathname);
      const nextView = readViewFromPath(window.location.pathname);
      setView(nextView);
      // Going back to the profile keeps the open conversation, so the sidebar still shows where the reader was.
      if (nextView === "chat") setActiveId(nextId);
      setSidebarOpen(false);
      setError("");
    };
    window.addEventListener("popstate", onPopState);
    const controller = new AbortController();
    Promise.resolve().then(() => fetch(apiUrl("health"), { signal: controller.signal })).then(async (response) => {
      if (!response.ok) throw new Error("The demo server is not ready.");
      const health: unknown = await response.json();
      if (typeof health === "object" && health && "webAvailable" in health) setWebAvailable(health.webAvailable === true);
    }).catch((failure: unknown) => {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Unable to check demo availability.");
    });
    return () => { window.removeEventListener("popstate", onPopState); controller.abort(); abort.current?.abort(); };
  }, []);

  useEffect(() => {
    if (!ready || busy || !historyWritable.current) return;
    try { localStorage.setItem(historyKey, JSON.stringify({ version: 1, conversations })); }
    catch { setStorageError("This browser couldn't save your chats. Your current answer still works, but history may not survive a refresh."); }
  }, [conversations, ready, busy]);

  // First sign-in only: decide whether the one-time profile cards are needed. Any failure fails open.
  const authToken = auth?.token;
  const authEmail = auth?.email;
  useEffect(() => {
    if (!authToken || !authEmail) return;
    const cached = readCachedProfile(authEmail);
    if (cached) { setProfileInfo(cached); setProfileStatus("done"); return; }
    let cancelled = false;
    void fetchProfile(authToken).then((profile) => {
      if (cancelled) return;
      if (profile?.completed && profile.role && profile.ageBand) {
        cacheProfile(authEmail, { role: profile.role, ageBand: profile.ageBand });
        setProfileInfo({ role: profile.role, ageBand: profile.ageBand });
        setProfileStatus("done");
      } else setProfileStatus(profile ? "needed" : "done");
    });
    return () => { cancelled = true; };
  }, [authToken, authEmail]);

  // Doctor verification status: drives the sidebar badge and the profile card. A failure only affects the profile.
  useEffect(() => {
    if (!authToken) return;
    const controller = new AbortController();
    setVerificationState((state) => state === "ready" ? state : "loading");
    void fetchVerification(authToken, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      if (result) { setVerification(result); setVerificationState("ready"); }
      else setVerificationState((state) => state === "ready" ? state : "failed");
    });
    return () => { controller.abort(); };
  }, [authToken, verificationReload]);

  // A deep link to the form or the review queue that this account cannot use falls back to the profile once the status is known.
  useEffect(() => {
    if (verificationState !== "ready") return;
    const blocked = (view === "verify" && verification?.status !== "none" && verification?.status !== "declined")
      || (view === "review" && !verification?.isReviewer);
    if (!blocked) return;
    setView("profile");
    setUrl(profilePaths.profile, true);
  }, [view, verification, verificationState]);

  // Mirrors the group rooms in state so the cloud sync can tell a removed group from a direct chat kept on this device.
  const groupRoomIds = useRef<Set<string>>(new Set());
  useEffect(() => {
    groupRoomIds.current = new Set(conversations.filter((item) => item.type === "group").map((item) => item.id));
  }, [conversations]);

  // Sync conversation list from cloud storage once signed in.
  useEffect(() => {
    if (!ready || !authToken) return;
    const controller = new AbortController();
    void fetchCloudConversations(authToken, controller.signal).then((result) => {
      if (controller.signal.aborted || !result) return;
      setCloudAvailable(result.available);
      if (!result.available) return;
      if (result.viewerId) {
        setViewerId(result.viewerId);
        try { localStorage.setItem(viewerIdStorageKey, result.viewerId); } catch { /* Ignore storage failures. */ }
      }
      const cloudIds = new Set(result.conversations.map((item) => item.id));
      setConversations((localItems) => {
        const localById = new Map(localItems.map((item) => [item.id, item]));
        // Group rooms only live in the cloud. One missing from the list means this viewer was removed, so drop the local copy
        // instead of keeping it or offering it for import as a direct chat.
        const localOnly = localItems.filter((item) => item.type !== "group" && !cloudIds.has(item.id) && item.messages.length > 0);
        queueMicrotask(() => setPendingImport(localOnly));
        const merged: Conversation[] = result.conversations.map((summary) => {
          const cached = localById.get(summary.id);
          return {
            id: summary.id,
            title: summary.title,
            updatedAt: summary.updatedAt,
            type: summary.type,
            role: summary.role,
            memberCount: summary.memberCount,
            messages: cached?.messages ?? []
          };
        });
        for (const item of localOnly) merged.push(item);
        merged.sort((a, b) => b.updatedAt - a.updatedAt);
        return merged.slice(0, 30);
      });
      setActiveId((current) => {
        if (pendingJoinCode) return current;
        // If the open study group is no longer in the list, move on to the newest conversation rather than a room that cannot open.
        const openRoomGone = current !== null && groupRoomIds.current.has(current) && !cloudIds.has(current);
        const next = openRoomGone || current === null ? result.conversations[0]?.id ?? null : current;
        if (next) queueMicrotask(() => syncChatUrl(next, true));
        else if (current) queueMicrotask(() => syncChatUrl(null, true));
        return next;
      });
    });
    return () => { controller.abort(); };
  }, [ready, authToken, pendingJoinCode]);

  // Auto-join group room when landing on /join?code=...
  useEffect(() => {
    if (!cloudAvailable || !authToken || !pendingJoinCode) return;
    let cancelled = false;
    void joinRoomByCode(authToken, pendingJoinCode).then((result) => {
      if (cancelled) return;
      try { sessionStorage.removeItem(pendingJoinStorageKey); } catch { /* ignore */ }
      setPendingJoinCode(null);
      if ("error" in result) {
        setError(result.error);
        syncChatUrl(null, true);
        return;
      }
      const joined: Conversation = {
        id: result.conversation.id,
        title: result.conversation.title,
        updatedAt: result.conversation.updatedAt,
        type: "group",
        role: result.conversation.role,
        memberCount: result.conversation.memberCount,
        messages: []
      };
      cloudLoadedIds.current.delete(joined.id);
      setConversations((items) => [joined, ...items.filter((item) => item.id !== joined.id)].slice(0, 30));
      setActiveId(joined.id);
      setView("chat");
      syncChatUrl(joined.id, true);
    });
    return () => { cancelled = true; };
  }, [cloudAvailable, authToken, pendingJoinCode]);

  // Lazy-load messages for the active cloud conversation.
  useEffect(() => {
    if (!cloudAvailable || !authToken || !activeId || busy) return;
    if (cloudLoadedIds.current.has(activeId)) return;
    const controller = new AbortController();
    void fetchConversationMessages(authToken, activeId, { limit: 100 }, controller.signal).then((page) => {
      if (controller.signal.aborted) return;
      if (!page) {
        // A removed member gets no messages back. Check the room list so an old study group closes instead of sitting empty.
        if (groupRoomIds.current.has(activeId)) {
          void isRoomRevoked(authToken, activeId, controller.signal).then((revoked) => {
            if (revoked && !controller.signal.aborted) endRoomAccess(activeId);
          });
        }
        return;
      }
      cloudLoadedIds.current.add(activeId);
      const loaded = page.messages.map(toLocalMessage);
      setConversations((items) => items.map((item) => item.id === activeId ? { ...item, messages: loaded } : item));
      setIncludeWeb(loaded.findLast((message) => message.role === "user")?.includeWeb ?? true);
    });
    return () => { controller.abort(); };
  }, [cloudAvailable, authToken, activeId, busy, endRoomAccess]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const conversation = conversations.find((item) => item.id === activeId);
  const isGroupRoom = conversation?.type === "group";
  const viewerIsOwner = conversation?.role === "owner";
  const roomMenuOpen = isGroupRoom && activeId !== null && roomMenuOpenFor === activeId;
  const messages = conversation?.messages ?? [];
  const lastSeq = messages.findLast((message) => Boolean(message.seq))?.seq;
  const hasLoadingMessage = messages.some((message) => message.status === "loading");

  // Optional Phase 4 Web PubSub WebSocket push for active group room (falls back to cursor polling when disabled).
  useEffect(() => {
    if (!cloudAvailable || !authToken || !activeId || !isGroupRoom) return;
    const controller = new AbortController();
    let disconnect: (() => void) | undefined;
    void negotiateRoomRealtime(authToken, activeId, controller.signal).then((negotiated) => {
      if (controller.signal.aborted || !negotiated.enabled) {
        setWsConnected(false);
        return;
      }
      disconnect = connectRoomRealtime({
        url: negotiated.url,
        group: negotiated.group,
        onConnected: () => setWsConnected(true),
        onDisconnected: () => setWsConnected(false),
        onEvent: (event) => {
          if (event.roomId !== activeId) return;
          if (event.type === "message.created") {
            const incoming = toLocalMessage(event.message);
            setConversations((items) =>
              items.map((item) =>
                item.id === activeId
                  ? { ...item, updatedAt: Math.max(item.updatedAt, event.message.createdAt), messages: mergeRoomMessages(item.messages, [incoming]) }
                  : item
              )
            );
          } else if (event.type === "bot.delta") {
            setConversations((items) =>
              items.map((item) =>
                item.id === activeId
                  ? {
                    ...item,
                    messages: item.messages.map((message) =>
                      message.id === event.messageId ? { ...message, sections: event.sections } : message
                    )
                  }
                  : item
              )
            );
          } else if (event.type === "bot.done") {
            setConversations((items) =>
              items.map((item) =>
                item.id === activeId
                  ? {
                    ...item,
                    messages: item.messages.map((message) =>
                      message.id === event.messageId ? { ...message, sections: event.sections, status: event.status } : message
                    )
                  }
                  : item
              )
            );
          } else if (event.type === "members.changed") {
            void fetchRoomMembers(authToken, activeId, controller.signal).then((list) => {
              if (controller.signal.aborted) return;
              if (!list) {
                // The server answers 404 once this viewer is no longer a member. Confirm with the list before closing the room.
                void isRoomRevoked(authToken, activeId, controller.signal).then((revoked) => {
                  if (revoked && !controller.signal.aborted) endRoomAccess(activeId);
                });
                return;
              }
              setRoomMembers(list);
              setConversations((items) => items.map((item) => item.id === activeId ? { ...item, memberCount: list.length } : item));
            });
          }
        }
      });
    });
    return () => {
      controller.abort();
      disconnect?.();
      setWsConnected(false);
    };
  }, [cloudAvailable, authToken, activeId, isGroupRoom, endRoomAccess]);

  // Active-tab incremental sync for group rooms (paused when tab is hidden or live WebSocket is connected).
  useEffect(() => {
    if (!cloudAvailable || !authToken || !activeId || !isGroupRoom || busy || wsConnected) return;
    let active = true;
    const poll = () => {
      if (!active || document.visibilityState !== "visible") return;
      const options = hasLoadingMessage || !lastSeq ? { limit: 50 } : { after: lastSeq, limit: 50 };
      void fetchConversationMessages(authToken, activeId, options).then((page) => {
        if (!active) return;
        if (!page) {
          // A failed poll is either a network blip or a removal. Only the room list can tell them apart.
          void isRoomRevoked(authToken, activeId).then((revoked) => {
            if (revoked && active) endRoomAccess(activeId);
          });
          return;
        }
        if (page.messages.length === 0) return;
        const incoming = page.messages.map(toLocalMessage);
        setConversations((items) =>
          items.map((item) =>
            item.id === activeId ? { ...item, messages: mergeRoomMessages(item.messages, incoming) } : item
          )
        );
      });
    };
    const timer = window.setInterval(poll, 2500);
    const onVisible = () => { if (document.visibilityState === "visible") poll(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [cloudAvailable, authToken, activeId, isGroupRoom, busy, wsConnected, lastSeq, hasLoadingMessage, endRoomAccess]);

  // Mark active study group as read and persist seen timestamps for unread indicators.
  const activeUpdatedAt = conversation?.updatedAt;
  useEffect(() => {
    if (!activeId || !isGroupRoom) return;
    let cancelled = false;
    const timestamp = Math.max(activeUpdatedAt ?? 0, Date.now());
    void Promise.resolve().then(() => {
      if (cancelled) return;
      setSeenRooms((prev) => {
        if ((prev[activeId] ?? 0) >= timestamp) return prev;
        const next = { ...prev, [activeId]: timestamp };
        try { localStorage.setItem(roomSeenStorageKey, JSON.stringify(next)); } catch { /* ignore */ }
        return next;
      });
    });
    return () => { cancelled = true; };
  }, [activeId, isGroupRoom, activeUpdatedAt, messages.length]);

  // Periodically refresh conversation metadata when visible so unread dots & member counts stay fresh.
  useEffect(() => {
    if (!cloudAvailable || !authToken || busy) return;
    let active = true;
    const refreshList = () => {
      if (!active || document.visibilityState !== "visible") return;
      void fetchCloudConversations(authToken).then((result) => {
        if (!active || !result?.available) return;
        const cloudIds = new Set(result.conversations.map((summary) => summary.id));
        if (activeId && groupRoomIds.current.has(activeId) && !cloudIds.has(activeId)) {
          // The open group is missing from this list. Confirm with a fresh list before closing it, since a join can finish after this request starts.
          void isRoomRevoked(authToken, activeId).then((revoked) => {
            if (revoked && active) endRoomAccess(activeId);
          });
        }
        setConversations((items) => {
          const byId = new Map(items.map((item) => [item.id, item]));
          const merged: Conversation[] = result.conversations.map((summary) => {
            const cached = byId.get(summary.id);
            return {
              id: summary.id,
              title: summary.title,
              updatedAt: summary.updatedAt,
              type: summary.type,
              role: summary.role,
              memberCount: summary.memberCount,
              messages: cached?.messages ?? []
            };
          });
          // Study groups only live in the cloud, so one missing from a successful list was removed. Keep only direct chats.
          for (const local of items) {
            if (!cloudIds.has(local.id) && local.type !== "group" && local.messages.length > 0) merged.push(local);
          }
          merged.sort((a, b) => b.updatedAt - a.updatedAt);
          return merged.slice(0, 30);
        });
      });
    };
    const timer = window.setInterval(refreshList, 15000);
    return () => { active = false; window.clearInterval(timer); };
  }, [cloudAvailable, authToken, busy, activeId, endRoomAccess]);

  // Schedule silent Google One Tap token refresh 3 minutes before the 60-minute ID token expires.
  useEffect(() => {
    if (!auth) return;
    const delay = msUntilSessionRefresh(auth);
    if (delay === null) return;
    const timer = window.setTimeout(() => {
      const gsi = window.google?.accounts?.id;
      if (!gsi) return;
      try {
        gsi.initialize({
          client_id: googleClientId(),
          auto_select: true,
          callback: (response) => {
            if (!response.credential) return;
            try {
              const refreshed = parseGoogleCredential(response.credential);
              setAuth(refreshed);
              try { localStorage.setItem(authStorageKey, JSON.stringify(refreshed)); } catch { /* ignore */ }
            } catch { /* Keep current session until expiry. */ }
          }
        });
        gsi.prompt?.();
      } catch { /* Silent refresh is best-effort. */ }
    }, delay);
    return () => window.clearTimeout(timer);
  }, [auth]);

  // Roster for the open study group: names and pictures for the message avatars, and the members panel. Also syncs memberCount.
  useEffect(() => {
    if (!cloudAvailable || !authToken || !activeId || !isGroupRoom) return;
    const controller = new AbortController();
    void fetchRoomMembers(authToken, activeId, controller.signal).then((list) => {
      if (controller.signal.aborted || !list) return;
      setRoomMembers(list);
      setConversations((items) => items.map((item) => item.id === activeId ? { ...item, memberCount: list.length } : item));
    });
    return () => { controller.abort(); };
  }, [membersOpen, cloudAvailable, authToken, activeId, isGroupRoom]);

  // Owners also load the removed list while the members panel is open.
  useEffect(() => {
    if (!membersOpen || !cloudAvailable || !authToken || !activeId || !isGroupRoom || !viewerIsOwner) return;
    const controller = new AbortController();
    void fetchRoomBlocks(authToken, activeId, controller.signal).then((blocks) => {
      if (controller.signal.aborted || !blocks) return;
      setRoomBlockState({ roomId: activeId, blocks });
    });
    return () => { controller.abort(); };
  }, [membersOpen, cloudAvailable, authToken, activeId, isGroupRoom, viewerIsOwner]);
  useEffect(() => { bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [conversations, busy]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "b") {
        event.preventDefault();
        setSidebarCollapsed((prev) => {
          const next = !prev;
          try { localStorage.setItem(sidebarCollapsedStorageKey, next ? "1" : "0"); } catch { /* ignore */ }
          return next;
        });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  function toggleSidebarCollapsed() {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try { localStorage.setItem(sidebarCollapsedStorageKey, next ? "1" : "0"); } catch { /* ignore */ }
      return next;
    });
  }

  // While the room ⋯ menu is open, a tap outside it or Escape closes it.
  useEffect(() => {
    if (!roomMenuOpen) return;
    const close = () => setRoomMenuOpenFor(null);
    const onPointerDown = (event: PointerEvent) => {
      if (!roomMenu.current?.contains(event.target as Node)) close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      close();
      roomMenuButton.current?.focus();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [roomMenuOpen]);

  function newChat() {
    if (sending.current) return;
    track("new_chat");
    setView("chat"); setActiveId(null); setQuestion(""); setIncludeWeb(true); setError(""); setSidebarOpen(false); setGroupPanelOpen(false);
    syncChatUrl(null);
    textarea.current?.focus();
  }

  function updateAnswer(id: string, messageId: string, update: (message: Message) => Message) {
    setConversations((items) => items.map((item) => item.id === id ? {
      ...item, messages: item.messages.map((message) => message.id === messageId ? update(message) : message)
    } : item));
  }

  async function submitFeedback(conversationId: string, messageId: string, messageIncludeWeb: boolean, value: FeedbackValue, reason?: FeedbackReason) {
    if (!isAuthSessionValid(auth)) {
      try { localStorage.removeItem(authStorageKey); } catch { /* ignore */ }
      setAuth(null);
      setError("Sign in with Google to share feedback.");
      return;
    }
    const target = conversations.find((c) => c.id === conversationId)?.messages.find((m) => m.id === messageId);
    const previous = target?.feedback;
    const previousReason = target?.feedbackReason;
    updateAnswer(conversationId, messageId, (message) => ({ ...message, feedback: value, feedbackReason: value === message.feedback ? reason ?? message.feedbackReason : reason }));
    if (value === "not_helpful" && !reason && previous !== value) track("feedback_reason_shown");
    try {
      const response = await fetch(apiUrl("feedback"), {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${auth.token}` },
        body: JSON.stringify({ messageId, feedback: value, includeWeb: messageIncludeWeb, reason, sessionId: sessionId(), conversationId })
      });
      if (response.status === 401) {
        try { localStorage.removeItem(authStorageKey); } catch { /* ignore */ }
        setAuth(null);
      }
      if (!response.ok) {
        const data: unknown = await response.json().catch(() => null);
        const msg = typeof data === "object" && data && "error" in data && typeof data.error === "string" ? data.error : "Could not save feedback.";
        throw new Error(msg);
      }
    } catch (failure) {
      updateAnswer(conversationId, messageId, (message) => ({ ...message, feedback: previous, feedbackReason: previousReason }));
      setError(failure instanceof Error ? failure.message : "Could not save feedback.");
    }
  }

  function handleCredential(credential: string) {
    try {
      const session = parseGoogleCredential(credential);
      setProfileStatus("checking");
      setProfileError("");
      setAuth(session);
      setError("");
      try { localStorage.setItem(authStorageKey, JSON.stringify(session)); }
      catch { /* Keep session in memory for this tab if storage is blocked. */ }
      textarea.current?.focus();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not complete Google sign-in.");
    }
  }

  function signOut() {
    if (sending.current) return;
    track("sign_out");
    endSession();
    try { localStorage.removeItem(authStorageKey); } catch { /* ignore */ }
    try { localStorage.removeItem(viewerIdStorageKey); } catch { /* ignore */ }
    window.google?.accounts?.id?.disableAutoSelect?.();
    cloudLoadedIds.current.clear();
    setCloudAvailable(false);
    setViewerId(null);
    setPendingImport([]);
    setAuth(null);
    setProfileInfo(null);
    setVerification(null);
    setVerificationState("loading");
    setView("chat");
    setUrl("/", true);
    setError("");
    setSidebarOpen(false);
  }

  function openView(next: ProfileView) {
    if (sending.current) return;
    setView(next);
    setUrl(profilePaths[next], false);
    setSidebarOpen(false);
    setGroupPanelOpen(false);
    setMembersOpen(false);
    setRoomMenuOpenFor(null);
    setError("");
  }

  function openConversation(item: Conversation) {
    track("conversation_opened");
    setView("chat");
    setActiveId(item.id);
    syncChatUrl(item.id);
    setMembersOpen(false);
    setGroupPanelOpen(false);
    setIncludeWeb(item.messages.findLast((message) => message.role === "user")?.includeWeb ?? true);
    setSidebarOpen(false);
    setError("");
  }

  async function saveProfile(profile: ProfileRequest) {
    if (!isAuthSessionValid(auth) || profileSaving) return;
    setProfileSaving(true);
    setProfileError("");
    try {
      await submitProfile(auth.token, profile);
      cacheProfile(auth.email, profile);
      setProfileInfo(profile);
      setProfileStatus("done");
    } catch (failure) {
      setProfileError(failure instanceof Error ? failure.message : "Your profile could not be saved.");
    } finally { setProfileSaving(false); }
  }

  async function handleCreateGroup() {
    const title = newGroupName.trim();
    if (!title || !isAuthSessionValid(auth) || groupBusy) return;
    setGroupBusy(true);
    setError("");
    const created = await createGroupRoom(auth.token, title);
    setGroupBusy(false);
    if (!created) { setError("Could not create study group. Please retry."); return; }
    const nextConv: Conversation = {
      id: created.id,
      title: created.title,
      updatedAt: created.updatedAt,
      type: "group",
      role: created.role,
      memberCount: created.memberCount,
      messages: []
    };
    cloudLoadedIds.current.add(created.id);
    setConversations((items) => [nextConv, ...items.filter((item) => item.id !== created.id)].slice(0, 30));
    setView("chat");
    setActiveId(created.id);
    syncChatUrl(created.id);
    setNewGroupName("");
    setGroupPanelOpen(false);
    setMembersOpen(false);
    setSidebarOpen(false);
    textarea.current?.focus();
  }

  async function handleCopyInvite() {
    if (!isAuthSessionValid(auth) || !activeId || !isGroupRoom) return;
    const invite = await createRoomInvite(auth.token, activeId);
    if (!invite) { setError("Could not generate an invite link."); return; }
    const link = `${window.location.origin}/join?code=${encodeURIComponent(invite.code)}`;
    try {
      await navigator.clipboard.writeText(link);
      setInviteCopied(true);
      window.setTimeout(() => setInviteCopied(false), 2500);
    } catch {
      window.prompt("Copy this study group invite link:", link);
    }
  }

  async function handleLeaveGroup() {
    if (!isAuthSessionValid(auth) || !activeId || !isGroupRoom) return;
    if (!window.confirm("Leave this study group?")) return;
    const ok = await leaveRoom(auth.token, activeId);
    if (!ok) { setError("Could not leave this group."); return; }
    cloudLoadedIds.current.delete(activeId);
    setConversations((items) => items.filter((item) => item.id !== activeId));
    setActiveId(null);
    syncChatUrl(null);
    setMembersOpen(false);
    setRoomMembers([]);
  }

  async function handleRemoveMember(member: RoomMember) {
    if (!isAuthSessionValid(auth) || !activeId || memberAction || !canRemoveMember(viewerIsOwner, member)) return;
    if (!window.confirm(`Remove ${member.displayName} from this study group? They lose access now and can rejoin only after you unblock them.`)) return;
    const roomId = activeId;
    setMemberAction(member.userId);
    setMemberNotice("");
    setMemberError("");
    const result = await removeRoomMember(auth.token, roomId, member.userId);
    setMemberAction(null);
    if (!result.ok) {
      setMemberError(result.error);
      // The list may be stale (for example, the person already left), so reload it.
      const list = await fetchRoomMembers(auth.token, roomId);
      if (list) setRoomMembers(list);
      return;
    }
    const remaining = roomMembers.filter((item) => item.userId !== member.userId);
    setRoomMembers(remaining);
    setConversations((items) => items.map((item) => item.id === roomId ? { ...item, memberCount: remaining.length } : item));
    setRoomBlockState((state) => ({
      roomId,
      blocks: [
        { userId: member.userId, displayName: member.displayName, blockedAt: Date.now() },
        ...(state?.roomId === roomId ? state.blocks.filter((block) => block.userId !== member.userId) : [])
      ]
    }));
    const blocks = await fetchRoomBlocks(auth.token, roomId);
    if (blocks) setRoomBlockState({ roomId, blocks });
    setMemberNotice(`Removed ${member.displayName}.`);
    membersPanel.current?.focus();
  }

  async function handleUnblockMember(block: RoomBlock) {
    if (!isAuthSessionValid(auth) || !activeId || !viewerIsOwner || memberAction) return;
    const roomId = activeId;
    setMemberAction(block.userId);
    setMemberNotice("");
    setMemberError("");
    const result = await unblockRoomMember(auth.token, roomId, block.userId);
    setMemberAction(null);
    if (!result.ok) { setMemberError(result.error); return; }
    setRoomBlockState((state) => state?.roomId === roomId ? { roomId, blocks: state.blocks.filter((item) => item.userId !== block.userId) } : state);
    setMemberNotice(`${block.displayName} can join with an invite link again.`);
    membersPanel.current?.focus();
  }

  async function send(text = question) {
    const trimmed = text.trim();
    if (!trimmed || trimmed.length > 2000 || sending.current || !ready) return;
    if (!isAuthSessionValid(auth)) {
      try { localStorage.removeItem(authStorageKey); } catch { /* ignore */ }
      setAuth(null);
      setError("Sign in with Google to ask a question.");
      return;
    }
    if ((conversation?.messages.length ?? 0) >= 98) { setError("This chat has reached the demo limit. Start a new chat to continue."); return; }
    sending.current = true;
    const id = activeId ?? crypto.randomUUID();
    const userMessageId = crypto.randomUUID();
    const messageId = crypto.randomUUID();

    if (isGroupRoom && activeId) {
      const mentions = mentionedUserIds(trimmed, pickedMentions.current).slice(0, maxMentionsPerMessage);
      const userMsg: Message = {
        id: userMessageId,
        role: "user",
        senderId: viewerId ?? undefined,
        senderName: auth.name || "You",
        text: trimmed,
        includeWeb: useWeb,
        sections: [],
        status: "complete",
        mentions: mentions.length > 0 ? mentions : undefined
      };
      cloudLoadedIds.current.add(id);
      setConversations((items) =>
        items.map((item) =>
          item.id === id ? { ...item, updatedAt: Date.now(), messages: [...item.messages, userMsg] } : item
        )
      );
      setQuestion("");
      setBusy(true);
      setError("");
      try {
        const sent = await sendRoomMessage(auth.token, id, { text: trimmed, includeWeb: useWeb, clientMessageId: userMessageId, mentions: mentions.length > 0 ? mentions : undefined });
        if ("error" in sent) {
          if (sent.status === 401) {
            try { localStorage.removeItem(authStorageKey); } catch { /* ignore */ }
            setAuth(null);
          }
          setError(sent.error);
          return;
        }
        pickedMentions.current = [];
        setConversations((items) =>
          items.map((item) =>
            item.id === id
              ? { ...item, messages: mergeRoomMessages(item.messages, [toLocalMessage(sent.message)]) }
              : item
          )
        );
        if (sent.shouldInvokeBot) {
          const assistant: Message = {
            id: messageId,
            role: "assistant",
            senderName: "Medeula",
            text: "",
            includeWeb: useWeb,
            sections: [],
            status: "loading"
          };
          setConversations((items) =>
            items.map((item) =>
              item.id === id ? { ...item, updatedAt: Date.now(), messages: [...item.messages, assistant] } : item
            )
          );
          const controller = new AbortController();
          abort.current = controller;
          try {
            const response = await fetch(apiUrl("rooms", `${encodeURIComponent(id)}/ask`), {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${auth.token}` },
              body: JSON.stringify({ question: trimmed, includeWeb: useWeb, answerFormat: "combined", messageId, sessionId: sessionId() }),
              signal: controller.signal
            });
            await readChatStream(response, (event) => updateAnswer(id, messageId, (message) => applyEvent(message, event)));
          } catch (failure) {
            const stopped = controller.signal.aborted;
            const msg = stopped ? "Response stopped in this browser." : failure instanceof Error ? failure.message : "Medeula could not answer right now.";
            if (!stopped) setError(msg);
            updateAnswer(id, messageId, (answer) => ({
              ...answer,
              status: stopped ? "stopped" : "error",
              sections: answer.sections.length
                ? answer.sections.map((section) => section.status === "loading" ? { ...section, status: stopped ? "stopped" : "error", notice: [section.notice, msg].filter(Boolean).join("\n") } : section)
                : [{ kind: useWeb ? "combined" : "books", text: "", sources: [], status: stopped ? "stopped" : "error", notice: msg }]
            }));
          }
        }
      } finally {
        sending.current = false;
        abort.current = null;
        setBusy(false);
        textarea.current?.focus();
      }
      return;
    }

    const user: Message = { id: userMessageId, role: "user", text: trimmed, includeWeb: useWeb, sections: [], status: "complete" };
    const assistant: Message = { id: messageId, role: "assistant", text: "", includeWeb: useWeb, sections: [], status: "loading" };
    const history = requestHistory(messages);
    cloudLoadedIds.current.add(id);
    setConversations((items) => {
      const existing = items.find((item) => item.id === id);
      const updated: Conversation = { id, title: existing?.title ?? trimmed.slice(0, 60), updatedAt: Date.now(), messages: [...(existing?.messages ?? []), user, assistant] };
      return [updated, ...items.filter((item) => item.id !== id)].slice(0, 30);
    });
    setActiveId(id); syncChatUrl(id); setQuestion(""); setBusy(true); setError("");
    const controller = new AbortController();
    abort.current = controller;
    try {
      const response = await fetch(apiUrl("chat"), {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${auth.token}` },
        body: JSON.stringify({ question: trimmed, includeWeb: useWeb, answerFormat: "combined", history, userMessageId, messageId, sessionId: sessionId(), conversationId: id }),
        signal: controller.signal
      });
      if (response.status === 401) {
        try { localStorage.removeItem(authStorageKey); } catch { /* ignore */ }
        setAuth(null);
        setQuestion(trimmed);
      }
      await readChatStream(response, (event) => updateAnswer(id, messageId, (message) => applyEvent(message, event)));
    } catch (failure) {
      const stopped = controller.signal.aborted;
      const message = stopped ? "Response stopped in this browser. The server may continue processing until its deadline." : failure instanceof Error ? failure.message : "The answer could not be completed. Please retry.";
      if (!stopped) setError(message);
      updateAnswer(id, messageId, (answer) => ({
        ...answer, status: stopped ? "stopped" : "error",
        sections: answer.sections.length ? answer.sections.map((section) => section.status === "loading" ? { ...section, status: stopped ? "stopped" : "error", notice: [section.notice, message].filter(Boolean).join("\n") } : section)
          : [{ kind: useWeb ? "combined" : "books", text: "", sources: [], status: stopped ? "stopped" : "error", notice: message }]
      }));
    } finally { sending.current = false; abort.current = null; setBusy(false); textarea.current?.focus(); }
  }

  if (!ready) {
    // Same markup as the prerendered HTML, so the landing heading is visible before any script runs.
    return <LandingPage
      showSignIn={false}
      error={error}
      hasPendingInvite={Boolean(pendingJoinCode)}
      onDismissError={() => setError("")}
      onCredential={handleCredential}
      onError={(message) => setError(message)}
    />;
  }

  if (!auth) {
    return <LandingPage
      error={error}
      hasPendingInvite={Boolean(pendingJoinCode)}
      onDismissError={() => setError("")}
      onCredential={handleCredential}
      onError={(message) => setError(message)}
    />;
  }

  if (profileStatus === "checking") {
    return <div className="landing-shell landing-loading" aria-busy="true">
      <div className="brand"><MedeulaMark /><span>medeula<span className="brand-dot">.</span></span></div>
    </div>;
  }

  if (profileStatus === "needed") {
    return <Onboarding name={auth.name} saving={profileSaving} error={profileError} onSubmit={(profile) => void saveProfile(profile)} />;
  }

  const chatView = view === "chat";
  const canApplyForVerification = verificationState === "ready" && (verification?.status === "none" || verification?.status === "declined");
  const profileOverview = <ProfileOverview
    name={auth.name || "Signed in"}
    email={auth.email}
    profile={profileInfo}
    verification={verification}
    verificationState={verificationState}
    onVerify={() => openView("verify")}
    onReview={() => openView("review")}
    onRetry={() => setVerificationReload((value) => value + 1)}
  />;
  const groupConversations = conversations.filter((item) => item.type === "group");
  const directConversations = conversations.filter((item) => item.type !== "group");

  function renderAnswer(message: Message) {
    return <Answer key={message.id} sections={message.sections} includeWeb={message.includeWeb} loading={message.status === "loading"} feedback={message.feedback} reason={message.feedbackReason} onFeedback={(value) => { if (activeId) void submitFeedback(activeId, message.id, message.includeWeb, value); }} onReason={(reason) => { if (activeId) void submitFeedback(activeId, message.id, message.includeWeb, "not_helpful", reason); }} onCitationClick={() => track("citation_clicked", message.includeWeb ? "web" : "books", message.includeWeb)}/>;
  }

  // In a group room the @ list opens while the caret is in an @word that matches a member or Medeula.
  const mentionQuery = isGroupRoom ? activeMentionQuery(question, caret) : null;
  const mentionCandidates = mentionQuery ? mentionOptions(roomMembers.filter((member) => member.userId !== viewerId), mentionQuery.query) : [];
  const mentionOpen = mentionQuery !== null && mentionQuery.start !== mentionDismissedAt && mentionCandidates.length > 0;
  const activeMention = Math.min(mentionIndex, Math.max(0, mentionCandidates.length - 1));

  function pickMention(option: MentionOption) {
    if (!mentionQuery) return;
    const next = insertMention(question, mentionQuery, caret, option.label);
    if (option.kind === "member") pickedMentions.current.push({ userId: option.userId, label: option.label });
    pendingCaret.current = next.caret;
    setQuestion(next.text);
    setCaret(next.caret);
    setMentionIndex(0);
    // Closes the list for this @ only. The next @ opens it again.
    setMentionDismissedAt(mentionQuery.start);
    textarea.current?.focus();
  }

  // The @medeula pill adds the mention at the start unless the message already has it. The list stays closed for that
  // @, so the pill does not open it on an empty composer.
  function addMedeulaMention() {
    if (!question.toLowerCase().includes("@medeula")) {
      const next = `@medeula ${question}`;
      pendingCaret.current = next.length;
      setQuestion(next);
      setCaret(next.length);
      setMentionDismissedAt(0);
    }
    textarea.current?.focus();
  }

  function handleComposerChange(event: ChangeEvent<HTMLTextAreaElement>) {
    const value = event.target.value;
    setQuestion(value);
    setCaret(event.target.selectionStart);
    setMentionIndex(0);
    // Once the @ the user closed is gone, the next @ opens the list again.
    if (mentionDismissedAt !== null && value.charAt(mentionDismissedAt) !== "@") setMentionDismissedAt(null);
  }

  function handleComposerKeyDown(event: ReactKeyboardEvent<HTMLTextAreaElement>) {
    if (mentionOpen && mentionQuery) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const step = event.key === "ArrowDown" ? 1 : -1;
        setMentionIndex((activeMention + step + mentionCandidates.length) % mentionCandidates.length);
        return;
      }
      if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
        event.preventDefault();
        pickMention(mentionCandidates[activeMention]);
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        setMentionDismissedAt(mentionQuery.start);
        return;
      }
    }
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void send(); }
  }

  return <div className="app-shell">
    {sidebarOpen && <button className="sidebar-overlay" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />}
    <aside className={`sidebar ${sidebarOpen ? "open" : ""} ${sidebarCollapsed ? "collapsed" : ""}`} aria-hidden={sidebarCollapsed || undefined}>
      <a className="brand" href="#" onClick={(event) => { event.preventDefault(); newChat(); }}><MedeulaMark /><span>medeula<span className="brand-dot">.</span></span></a>
      <div className="brand-caption">A LITTLE CURIOSITY. A LOT OF KNOWLEDGE.</div>
      <button className="new-chat" onClick={newChat} disabled={busy}><Icon name="plus" size={18} />New conversation<span className="key-hint">+</span></button>
      <div className="sidebar-scroll">
        {cloudAvailable && groupConversations.length > 0 && <div className="sidebar-section">
          <div className="history-heading">STUDY GROUPS<span>{groupConversations.length.toString().padStart(2, "0")}</span></div>
          <nav className="history-list" aria-label="Study groups">
            {groupConversations.map((item) => {
              const hasUnread = item.id !== activeId && item.updatedAt > (seenRooms[item.id] ?? 0);
              return <div className={`history-item ${view === "chat" && item.id === activeId ? "active" : ""}`} key={item.id}>
                <button disabled={busy} onClick={() => openConversation(item)} title={item.title}><Icon name="user" size={15}/><span>{item.title}</span>{hasUnread && <span className="group-unread-dot" aria-label="Unread messages"/>}<small className="group-count">{item.memberCount ?? 1}</small></button>
              </div>;
            })}
          </nav>
        </div>}
        <div className="sidebar-section">
          <div className="history-heading">YOUR CONVERSATIONS<span>{directConversations.length.toString().padStart(2, "0")}</span></div>
          <nav className="history-list" aria-label="Saved conversations">
            {directConversations.length === 0 && <p className="no-history">A fresh page.<br/>Your conversations will live here.</p>}
            {directConversations.map((item) => <div className={`history-item ${view === "chat" && item.id === activeId ? "active" : ""}`} key={item.id}>
              <button disabled={busy} onClick={() => openConversation(item)} title={item.title}><Icon name="chat" size={16}/><span>{item.title}</span></button>
              <button className="delete-chat" aria-label={`Delete ${item.title}`} disabled={busy} onClick={() => { track("conversation_deleted"); if (cloudAvailable && auth?.token) void deleteCloudConversation(auth.token, item.id); cloudLoadedIds.current.delete(item.id); setPendingImport((prev) => prev.filter((entry) => entry.id !== item.id)); setConversations((items) => items.filter((entry) => entry.id !== item.id)); if (activeId === item.id) { setActiveId(null); if (view === "chat") syncChatUrl(null); setIncludeWeb(true); } }}><Icon name="trash" size={14}/></button>
            </div>)}
          </nav>
        </div>
      </div>
      <div className="sidebar-bottom">
        {cloudAvailable && pendingImport.length > 0 && <button className="clear-history" disabled={busy || importing} onClick={async () => { if (!auth?.token || importing) return; setImporting(true); const result = await importLocalConversations(auth.token, pendingImport); setImporting(false); if (result) { for (const entry of pendingImport) cloudLoadedIds.current.add(entry.id); setPendingImport([]); } else setError("Could not sync local chats to cloud. Please retry."); }}><Icon name="check" size={14}/>{importing ? "Syncing local chats..." : `Sync ${pendingImport.length} local ${pendingImport.length === 1 ? "chat" : "chats"} to cloud`}</button>}
        <button className="clear-history" disabled={busy || (!conversations.length && !storageError)} onClick={() => { if (!window.confirm(cloudAvailable ? "Delete all saved chats from your account and this browser?" : "Delete all saved chats from this browser?")) return; track("history_cleared"); if (cloudAvailable && auth?.token) { for (const entry of conversations) void deleteCloudConversation(auth.token, entry.id); } cloudLoadedIds.current.clear(); setPendingImport([]); try { localStorage.removeItem(historyKey); historyWritable.current = true; setConversations([]); setActiveId(null); if (view === "chat") syncChatUrl(null); setIncludeWeb(true); setStorageError(""); } catch { setStorageError("This browser blocked clearing saved chats. Please clear site data in your browser settings."); } }}><Icon name="trash" size={14}/>Clear history</button>
        {auth && <div className="account-card">
          <button type="button" className={`account-meta account-link ${view !== "chat" ? "active" : ""} ${verification?.status === "approved" ? "verified" : ""}`} title="Open your profile" aria-current={view === "profile" ? "page" : undefined} disabled={busy} onClick={() => openView("profile")}>
            <Icon name="user" size={15}/>
            <div>
              <strong className="display-name"><DisplayName name={auth.name || "Signed in"} verified={verification?.status === "approved"} /></strong>
              <small>{auth.email}</small>
            </div>
            <Icon name="chevron" size={14}/>
          </button>
          <button className="sign-out" type="button" disabled={busy} onClick={signOut}><Icon name="logout" size={14}/>Sign out</button>
        </div>}
        <div className="demo-label"><span/>EXPLORATION MODE <b>POC</b></div>
      </div>
    </aside>

    <main className="main-panel">
      <header className={`topbar${chatView && isGroupRoom ? " topbar-room" : ""}`}>
        <div className="topbar-left">
          <button className="mobile-menu icon-button" aria-label="Open navigation" onClick={() => setSidebarOpen(true)}><Icon name="menu"/></button>
          <button type="button" className="sidebar-toggle icon-button" aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"} aria-expanded={!sidebarCollapsed} title="Toggle sidebar (⌘B / Ctrl+B)" onClick={toggleSidebarCollapsed}><Icon name="panelLeft" size={16}/></button>
          {chatView ? <>
            <span className="workspace-icon"><Icon name={isGroupRoom ? "user" : "book"} size={16}/></span>
            <h1 className="topbar-title">{isGroupRoom ? (conversation?.title || "Study group") : "Medical reading room"}</h1>
            <span className="topbar-divider">/</span>
            <span className="muted">{isGroupRoom ? "Study group" : messages.length ? "Conversation" : "New conversation"}</span>
          </> : <>
            <span className="workspace-icon"><Icon name="book" size={16}/></span>
            {view === "profile"
              ? <h1 className="topbar-title">Profile</h1>
              : <>
                <h1 className="topbar-title"><button type="button" className="topbar-crumb" onClick={() => openView("profile")}>Profile</button></h1>
                <span className="topbar-divider">/</span>
                <span className="muted">{view === "verify" ? "Doctor verification" : "Verification requests"}</span>
              </>}
          </>}
        </div>
        <div className="topbar-actions">
          {chatView && isGroupRoom && <>
            <div className="room-menu-wrap" ref={roomMenu}>
              <button ref={roomMenuButton} type="button" className="room-action-btn room-menu-btn" aria-label="Group actions" aria-expanded={roomMenuOpen} aria-controls="room-actions-panel" onClick={() => setRoomMenuOpenFor((current) => (current === activeId ? null : activeId))}>⋯</button>
              <div className="room-menu-panel" id="room-actions-panel" hidden={!roomMenuOpen}>
                <button type="button" className="room-menu-item" onClick={() => { setRoomMenuOpenFor(null); void handleCopyInvite(); }}>{inviteCopied ? "Link copied!" : "Copy invite link"}</button>
                <button type="button" className="room-menu-item" onClick={() => { setRoomMenuOpenFor(null); setMembersOpen((open) => !open); }}>Members ({conversation?.memberCount ?? 1})</button>
              </div>
            </div>
            <button type="button" className="room-action-btn room-action-desktop" onClick={() => void handleCopyInvite()}>{inviteCopied ? "Link copied!" : "Copy invite link"}</button>
            <button type="button" className="room-action-btn room-action-desktop" onClick={() => setMembersOpen((open) => !open)}>Members ({conversation?.memberCount ?? 1})</button>
          </>}
          {chatView && cloudAvailable && !isGroupRoom && <div className="group-popover-wrap">
            <button type="button" className={`room-action-btn group-trigger-btn room-action-icon ${groupPanelOpen ? "active" : ""}`} aria-label="Study group" aria-expanded={groupPanelOpen} onClick={() => setGroupPanelOpen((open) => !open)} disabled={busy}><Icon name="plus" size={13}/><span className="btn-label">Study group</span></button>
            {groupPanelOpen && <div className="group-popover" role="dialog" aria-label="Create study group">
              <div className="group-popover-head">
                <strong>New study group</strong>
                <button type="button" className="icon-button" aria-label="Close" onClick={() => setGroupPanelOpen(false)}><Icon name="close" size={13}/></button>
              </div>
              <form className="group-form" onSubmit={(event) => { event.preventDefault(); void handleCreateGroup(); }}>
                <input type="text" placeholder="Study group name..." value={newGroupName} onChange={(event) => setNewGroupName(event.target.value)} maxLength={100} disabled={groupBusy} />
                <button type="submit" disabled={groupBusy || !newGroupName.trim()}>Create</button>
              </form>
              <p className="group-popover-hint">Share the invite link from the top bar so peers open the group chat directly.</p>
            </div>}
          </div>}
          <ThemeToggle />
          <div className="model-pill"><span/>GPT-6 Luna</div>
        </div>
      </header>
      {chatView && isGroupRoom && membersOpen && <RoomMembersPanel
        members={roomMembers}
        removed={roomBlockState && roomBlockState.roomId === activeId ? roomBlockState.blocks : []}
        viewerIsOwner={viewerIsOwner}
        busyUserId={memberAction}
        notice={memberNotice}
        error={memberError}
        panelRef={membersPanel}
        onRemove={(member) => void handleRemoveMember(member)}
        onUnblock={(block) => void handleUnblockMember(block)}
        onLeave={() => void handleLeaveGroup()}
      />}

      {storageError && <div className="global-warning" role="alert">{storageError}</div>}
      {view === "profile" && profileOverview}
      {view === "verify" && (canApplyForVerification
        ? <DoctorVerificationForm
          key={auth.email}
          token={auth.token}
          defaultName={auth.name ?? ""}
          previous={verification?.status === "declined" ? verification.details : undefined}
          onCancel={() => openView("profile")}
          onSubmitted={(response) => { setVerification((current) => ({ ...response, isReviewer: current?.isReviewer })); setVerificationState("ready"); openView("profile"); }}
        />
        : profileOverview)}
      {view === "review" && (verification?.isReviewer
        ? <VerificationReview token={auth.token} onBack={() => openView("profile")} onDecided={() => setVerificationReload((value) => value + 1)} />
        : profileOverview)}
      {chatView && <><div className={`chat-scroll ${messages.length ? "has-messages" : ""}`}>
        {!messages.length ? (isGroupRoom ? <div className="welcome">
          <div className="eyebrow"><span/>STUDY GROUP ROOM</div>
          <h1>{conversation?.title || "Study group"}</h1>
          <p className="welcome-description">Discuss cases and concepts together.<br/>Tag <strong>@medeula</strong> in any message whenever you want a grounded textbook &amp; web answer.</p>
          <div className="welcome-rule"/>
          <p className="grounding-note"><Icon name="check" size={14}/>Share the invite link from the top bar so peers can join.</p>
        </div> : <div className="welcome">
          <div className="eyebrow"><span/>GROUNDED IN YOUR BOOKS</div>
          <h1>A question is a<br/>good place to <em>start.</em></h1>
          <p className="welcome-description">Make sense of the medicine you read.<br/>Explore concepts, connect ideas, and trace every answer<br className="desktop-break"/> back to its source.</p>
          <div className="welcome-rule"/>
          <div className="suggestion-heading">FOLLOW YOUR CURIOSITY</div>
          <div className="suggestions">{suggestions.map((item) => <button key={item.label} disabled={!ready || busy} onClick={() => { track("suggestion_clicked", item.label); setQuestion(item.question); textarea.current?.focus(); }}><span className="suggestion-icon"><Icon name={item.icon} size={20}/></span><strong>{item.label}</strong><span>{item.question}</span><Icon name="chevron" size={15}/></button>)}</div>
          <p className="grounding-note"><Icon name="check" size={14}/>Book-level citations. No guesswork disguised as a source.</p>
        </div>) : <div className="message-list">{messages.map((message) => {
          if (isGroupRoom) {
            const kind = roomMessageKind(message, viewerId);
            // Medeula's answers keep their byline and sources. The wrapper only adds the group styling.
            if (kind === "medeula") return <div className="room-message-medeula" key={message.id}>{renderAnswer(message)}</div>;
            const picture = roomMembers.find((member) => member.userId === message.senderId)?.picture;
            // Names come from the roster by ID, so a renamed member shows the current name. A member who has left is not highlighted.
            const mentionLabels = (message.mentions ?? []).flatMap((id) => roomMembers.find((member) => member.userId === id)?.displayName ?? []);
            return <RoomMessage key={message.id} kind={kind} name={message.senderName || "Member"} picture={kind === "member" ? picture : undefined} includeWeb={message.includeWeb} text={message.text} mentionLabels={mentionLabels} />;
          }
          return message.role === "user"
            ? <div className="user-message" key={message.id}><div className="user-label">YOU<span>{message.includeWeb ? "Books + web" : "Book only"}</span></div><p>{message.text}</p></div>
            : renderAnswer(message);
        })}<div ref={bottom}/></div>}
      </div>

      <div className="composer-area">
        {error && <div className="request-error" role="alert">{error}<button aria-label="Dismiss message" onClick={() => setError("")}><Icon name="close" size={14}/></button></div>}
        <form className="composer" onSubmit={(event) => { event.preventDefault(); void send(); }}>
          {mentionOpen && <ul className="mention-list" id="mention-list" role="listbox" aria-label="Mention a member">
            {mentionCandidates.map((option, index) => <li key={option.kind === "medeula" ? "medeula" : option.userId} id={`mention-option-${index}`} role="option" aria-selected={index === activeMention} className={`mention-option ${index === activeMention ? "active" : ""}`} onMouseDown={(event) => event.preventDefault()} onClick={() => pickMention(option)}>
              {option.kind === "medeula"
                ? <span className="room-avatar" aria-hidden="true"><MedeulaMark small /></span>
                : <RoomAvatar name={option.label} picture={option.picture} />}
              <span className="mention-option-name">{option.kind === "medeula" ? "Medeula" : option.label}</span>
              {option.kind === "medeula" && <small>Ask the AI</small>}
            </li>)}
          </ul>}
          <label className="sr-only" htmlFor="question">Your medical book question</label>
          <textarea ref={textarea} id="question" placeholder={isGroupRoom ? "Message the group... type @medeula to ask the AI" : "What would you like to understand?"} value={question} onChange={handleComposerChange} onSelect={(event) => setCaret(event.currentTarget.selectionStart)} maxLength={2000} rows={2} disabled={busy} aria-autocomplete={isGroupRoom ? "list" : undefined} aria-controls={mentionOpen ? "mention-list" : undefined} aria-activedescendant={mentionOpen ? `mention-option-${activeMention}` : undefined} onKeyDown={handleComposerKeyDown}/>
          <div className="composer-toolbar"><div className="composer-tools">{isGroupRoom && <><button type="button" className="mention-pill" disabled={busy} onClick={addMedeulaMention}>@medeula</button><span className="tool-separator"/></>}<span className="book-tool"><Icon name="book" size={15}/>Your books</span><span className="tool-separator"/><label className={`web-toggle ${useWeb ? "enabled" : ""}`}><input type="checkbox" checked={useWeb} disabled={busy || !webAvailable} onChange={(event) => { track("web_toggled", event.target.checked ? "on" : "off", event.target.checked); setIncludeWeb(event.target.checked); }}/><span className="toggle-track"/><Icon name="globe" size={15}/><span>Include web</span></label></div><div className="send-controls"><span className="character-count">{question.length > 1600 ? `${question.length}/2000` : ""}</span>{busy ? <button className="send-button stop-button" type="button" aria-label="Stop response" onClick={() => { track("query_stopped"); abort.current?.abort(); }}><Icon name="stop" size={17}/></button> : <button className="send-button" type="submit" disabled={!question.trim() || !ready} aria-label="Send question"><Icon name="arrow" size={20}/></button>}</div></div>
        </form>
        <p className="mode-help">{useWeb ? "Books + web is on. Switch off Include web for Book only. Web search costs extra and sends your question to a public-web service outside the Azure compliance boundary. Do not include patient details." : webAvailable ? "Book-only answers. Switch on Include web to add website findings before your book sources." : "Book-only answers. Web search is currently disabled by the administrator."}</p>
        <p className="disclaimer">For learning, not medical decisions. Sources may be incomplete or outdated. Don&apos;t enter identifiable patient information.</p>
      </div></>}
    </main>
  </div>;
}
