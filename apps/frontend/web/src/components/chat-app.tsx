"use client";

import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { applyChatEventToSections, maxMentionsPerMessage, trackingIdSchema, type ChatEvent, type FeedbackReason, type FeedbackValue, type ProfileRequest, type RoomBlock, type RoomMember } from "@pluto/shared/contract";
import { activeMentionQuery, insertMention, mentionOptions, mentionedUserIds, type MentionOption } from "@/lib/mentions";
import { authStorageKey, googleClientId, isAuthSessionValid, msUntilSessionRefresh, parseGoogleCredential, restoreAuthSession, type AuthSession } from "@/lib/auth";
import { isNativeCapacitor, refreshNativeGoogleSilently, registerNativeBackButton, signOutNativeGoogle } from "@/lib/capacitor";
import { cleanConversationTitle, historyKey, maxConversationTitleLength, requestHistory, restoreHistory, type Conversation, type Message } from "@/lib/history";
import {
  createGroupRoom,
  createRoomInvite,
  deleteCloudConversation, renameCloudConversation,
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
  updateRoomCalc,
  deleteRoomCalc,
  toLocalMessage,
  unblockRoomMember
} from "@/lib/chats-api";
import { connectRoomRealtime, negotiateRoomRealtime } from "@/lib/realtime";
import { readChatStream } from "@pluto/shared/stream";
import { apiUrl } from "@pluto/shared/api";
import { cacheProfile, fetchProfile, readCachedProfile, submitProfile } from "@/lib/profile";
import { useSessionTracking } from "@/lib/tracking";
import { Answer } from "./answer";
import { CalculatorList } from "./calculators/calculator-list";
import { CalculatorView } from "./calculators/calculator-view";
import { SidebarCalculate } from "./calculators/sidebar-calculate";
import { ToolsMenu } from "./calculators/tools-menu";
import { CalcHistoryMenu } from "./calculators/calc-history-menu";
import { addCalcItem, loadCalcHistory, moveCalcItems, removeCalcItem, saveCalcHistory, updateCalcItem, type CalcHistory, type CalcItem } from "@/lib/calculators/history";
import { SPECIALTIES, findSpecialty, findTool, specialtyOf } from "@/lib/calculators/registry";
import { Icon, MedeulaMark } from "./icon";
import { ParticleField } from "./particle-field";
import { LandingPage } from "./landing-page";
import { Onboarding } from "./onboarding";
import { RoomMembersPanel, canRemoveMember } from "./room-members-panel";
import { RoomAvatar, RoomMessage, roomMessageKind } from "./room-message";
import { ThemeToggle } from "./theme-toggle";
import { DocumentMessage } from "./document-message";
import { caseApiPath, caseCapabilities, caseFetch, mutateCase } from "@/lib/cases-api";
import { caseLimits } from "@pluto/shared/cases-contract";

export function isNearBottom(
  el: Pick<HTMLElement, "scrollHeight" | "scrollTop" | "clientHeight">,
  threshold = 80
): boolean {
  return el.scrollHeight - el.scrollTop - el.clientHeight <= threshold;
}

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

function syncChatUrl(id: string | null, replace = false) {
  if (typeof window === "undefined") return;
  const target = id ? `/chat/${encodeURIComponent(id)}` : "/";
  if (window.location.pathname === target) return;
  try {
    if (replace) window.history.replaceState(null, "", target);
    else window.history.pushState(null, "", target);
  } catch { /* Ignore history API restrictions. */ }
}

const pendingJoinStorageKey = "pluto-pending-join-code";
const roomSeenStorageKey = "pluto-room-seen-v1";
const sidebarCollapsedStorageKey = "pluto-sidebar-collapsed-v1";
const pinnedStorageKey = "pluto-pinned-v1";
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

/** Event-time clock, outside the component so render stays pure. */
const clockNow = () => Date.now();

/** A viewer's own calculator save keeps the card's revision, so the open card is not remounted while they type. */
function keepOwnCalcRevision(current: Message, incoming: Message, viewerId: string | null): Message {
  if (!incoming.calc || !current.calc || incoming.calc.updatedBy !== viewerId) return incoming;
  return { ...incoming, calc: { ...incoming.calc, updatedAt: current.calc.updatedAt } };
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
  const [calcHistory, setCalcHistory] = useState<CalcHistory>({});
  const [ready, setReady] = useState(false);
  // layout.tsx marks a signed-in visitor before hydration so the landing stays hidden. Clear the mark in the
  // commit that shows the restored view, before the browser paints it.
  useLayoutEffect(() => {
    if (ready) document.documentElement.removeAttribute("data-session");
  }, [ready]);
  const [question, setQuestion] = useState("");
  const [documentFile, setDocumentFile] = useState<File | null>(null);
  const [documentEnabled, setDocumentEnabled] = useState(false);
  const [documentAvailability, setDocumentAvailability] = useState("Checking document processing availability.");
  const [uploadingDocumentId, setUploadingDocumentId] = useState<string>();
  const documentInput = useRef<HTMLInputElement>(null);
  const documentAttached = useRef(false);
  const [processingDocumentIds, setProcessingDocumentIds] = useState<string[]>([]);
  const [documentStatusRefresh, setDocumentStatusRefresh] = useState(0);
  const [stopping, setStopping] = useState(false);
  const handleDocumentProcessingChange = useCallback((id: string, processing: boolean) => {
    setProcessingDocumentIds((ids) => {
      if (processing) return ids.includes(id) ? ids : [...ids, id];
      return ids.includes(id) ? ids.filter((value) => value !== id) : ids;
    });
  }, []);
  // The @mention list in group rooms: the caret, the highlighted option, and the @ the user closed with Escape or a pick.
  const [caret, setCaret] = useState(0);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [mentionDismissedAt, setMentionDismissedAt] = useState<number | null>(null);
  // Members picked from the list. Only those whose @name is still in the message are sent as mentions.
  const pickedMentions = useRef<{ userId: string; label: string }[]>([]);
  // Where the caret goes once a pick has put its text into the composer.
  const pendingCaret = useRef<number | null>(null);
  const [includeWeb, setIncludeWeb] = useState(true);
  const [requestBusy, setBusy] = useState(false);
  const busy = requestBusy || processingDocumentIds.length > 0 || stopping;
  const [sidebarOpen, setSidebarOpen] = useState(false);
  /** null = chat; "@<specialty id>" = specialty list; otherwise an open calculator id. */
  const [calcView, setCalcView] = useState<string | null>(null);
  /** Department list state to return to from a calculator (filter + search). */
  const [calcReturn, setCalcReturn] = useState<{ view: string; query: string } | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [groupsCollapsed, setGroupsCollapsed] = useState(false);
  const [casesCollapsed, setCasesCollapsed] = useState(false);
  const [error, setError] = useState("");
  const [storageError, setStorageError] = useState("");
  const [webAvailable, setWebAvailable] = useState(true);
  const [auth, setAuth] = useState<AuthSession | null>(null);
  const [profileStatus, setProfileStatus] = useState<"checking" | "needed" | "done">("checking");
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState("");
  const [cloudAvailable, setCloudAvailable] = useState(false);
  const [viewerId, setViewerId] = useState<string | null>(readStoredViewerId);
  const viewerIdRef = useRef(viewerId);
  useEffect(() => { viewerIdRef.current = viewerId; }, [viewerId]);
  const [pendingImport, setPendingImport] = useState<Conversation[]>([]);
  const [importing, setImporting] = useState(false);
  const [groupPanelOpen, setGroupPanelOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [groupBusy, setGroupBusy] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const [sidebarGroupOpen, setSidebarGroupOpen] = useState(false);
  useEffect(() => registerNativeBackButton(), []);
  // Pinned cases and groups stay at the top of their list. Kept in this browser.
  const [pinnedIds, setPinnedIds] = useState<string[]>([]);
  useEffect(() => {
    void Promise.resolve().then(() => {
      try { const saved = JSON.parse(localStorage.getItem(pinnedStorageKey) ?? "[]"); if (Array.isArray(saved)) setPinnedIds(saved.filter((id): id is string => typeof id === "string")); } catch { /* ignore */ }
    });
  }, []);
  function togglePin(id: string) {
    setPinnedIds((prev) => {
      const next = prev.includes(id) ? prev.filter((entry) => entry !== id) : [id, ...prev];
      try { localStorage.setItem(pinnedStorageKey, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }
  // Phones: long-press a case to select it; then taps toggle selection and the top bar offers Pin / Delete.
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selectMenuOpen, setSelectMenuOpen] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  function commitRename() { const id = renamingId; setRenamingId(null); if (!id) return; const title = renameDraft.trim(); if (title && title !== conversations.find((c) => c.id === id)?.title) renameCase(id, title); }
  const [selectKind, setSelectKind] = useState<"group" | "case">("case");
  const selecting = selectedIds.length > 0;
  const pressTimer = useRef<number | undefined>(undefined);
  const pressFired = useRef(false);
  function toggleSelected(id: string, kind: "group" | "case") { if (kind !== selectKind) return; setSelectedIds((prev) => prev.includes(id) ? prev.filter((entry) => entry !== id) : [...prev, id]); }
  // Leaving keeps the marks mounted briefly so they can animate out.
  const [selectionLeaving, setSelectionLeaving] = useState(false);
  const leaveTimer = useRef<number | undefined>(undefined);
  function exitSelection() { setSelectMenuOpen(false); setSelectionLeaving(true); window.clearTimeout(leaveTimer.current); leaveTimer.current = window.setTimeout(() => { setSelectedIds([]); setSelectionLeaving(false); }, 200); }
  function cancelPress() { window.clearTimeout(pressTimer.current); }
  function longPressHandlers(id: string, kind: "group" | "case") {
    return {
      onTouchStart: () => { pressFired.current = false; cancelPress(); pressTimer.current = window.setTimeout(() => { if (selecting && !selectionLeaving && kind !== selectKind) return; if (selectionLeaving) { window.clearTimeout(leaveTimer.current); setSelectionLeaving(false); setSelectedIds([]); } pressFired.current = true; navigator.vibrate?.(10); setSelectKind(kind); setSelectedIds((prev) => prev.includes(id) ? prev : [...prev, id]); }, 500); },
      onTouchMove: cancelPress,
      onTouchEnd: cancelPress,
      onTouchCancel: cancelPress,
      onContextMenu: (event: React.MouseEvent) => { if (window.matchMedia("(max-width: 760px), (hover: none) and (pointer: coarse)").matches) event.preventDefault(); },
    };
  }
  useEffect(() => { if (!sidebarOpen) void Promise.resolve().then(exitSelection); }, [sidebarOpen]);
  // After a top-bar popup closes, its button drops focus and ignores hover until the pointer leaves it.
  const [hoverMuted, setHoverMuted] = useState<"group" | "members" | null>(null);
  const groupWasOpen = useRef(false);
  useEffect(() => {
    if (groupWasOpen.current && !groupPanelOpen) { blurActive(); void Promise.resolve().then(() => setHoverMuted("group")); }
    groupWasOpen.current = groupPanelOpen;
  }, [groupPanelOpen]);
  const membersWereOpen = useRef(false);
  useEffect(() => {
    if (membersWereOpen.current && !membersOpen) { blurActive(); void Promise.resolve().then(() => setHoverMuted("members")); }
    membersWereOpen.current = membersOpen;
  }, [membersOpen]);
  // Create Group popover: a tap/click anywhere outside it (or Escape) closes it.
  const groupPopoverWrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!groupPanelOpen) return;
    const onDown = (event: PointerEvent) => { if (!groupPopoverWrap.current?.contains(event.target as Node)) setGroupPanelOpen(false); };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setGroupPanelOpen(false); };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onDown); document.removeEventListener("keydown", onKey); };
  }, [groupPanelOpen]);
  // Publishes the composer's height so the Tools used panel can stop just above it.
  const composerArea = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = composerArea.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const root = document.documentElement;
    const update = () => root.style.setProperty("--composer-h", `${Math.ceil(window.innerHeight - el.getBoundingClientRect().top)}px`);
    const observer = new ResizeObserver(update);
    observer.observe(el);
    window.addEventListener("resize", update);
    update();
    return () => { observer.disconnect(); window.removeEventListener("resize", update); };
  }, [calcView]);
  // Keeps the members bar mounted briefly after it closes so it can animate out.
  const [membersClosing, setMembersClosing] = useState(false);
  const membersWasOpen = useRef(false);
  useEffect(() => {
    if (membersOpen) { membersWasOpen.current = true; return; }
    if (!membersWasOpen.current) return;
    membersWasOpen.current = false;
    let timer = 0;
    void Promise.resolve().then(() => { setMembersClosing(true); timer = window.setTimeout(() => setMembersClosing(false), 180); });
    return () => window.clearTimeout(timer);
  }, [membersOpen]);
  const [roomMembers, setRoomMembers] = useState<RoomMember[]>([]);
  // Removed members are kept per room, so a list from one room never shows up in another.
  const [roomBlockState, setRoomBlockState] = useState<{ roomId: string; blocks: RoomBlock[] } | null>(null);
  const [memberAction, setMemberAction] = useState<string | null>(null);
  const [memberNotice, setMemberNotice] = useState("");
  const [memberError, setMemberError] = useState("");
  const membersPanel = useRef<HTMLDivElement>(null);
  // A click or tap outside the members bar (and its Members button) closes it, as does Escape.
  useEffect(() => {
    if (!membersOpen) return;
    const onDown = (event: MouseEvent) => {
      const target = event.target as Element | null;
      if (membersPanel.current?.contains(target) || target?.closest?.(".peers-toggle")) return;
      setMembersOpen(false);
    };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setMembersOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [membersOpen]);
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
  }, [setError]);
  const [inviteCopied, setInviteCopied] = useState(false);
  // Stores the room whose ⋯ menu is open, so the menu closes on its own when the user switches rooms.
  const [pendingJoinCode, setPendingJoinCode] = useState<string | null>(null);
  const [seenRooms, setSeenRooms] = useState<Record<string, number>>({});
  const { sessionId, track, endSession } = useSessionTracking(auth?.token);
  const abort = useRef<AbortController | null>(null);
  const sending = useRef(false);
  const historyWritable = useRef(true);
  const cloudLoadedIds = useRef<Set<string>>(new Set());
  const deletedCaseIds = useRef(new Set<string>());
  const forgetDeletedCases = useCallback((ids: string[]) => {
    if (!ids.length) return;
    for (const id of ids) deletedCaseIds.current.add(id);
    setConversations((items) => items.map((item) => ({
      ...item, messages: item.messages.filter((message) => !message.caseReference || !deletedCaseIds.current.has(message.caseReference.id))
    })));
  }, []);
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const shouldAutoScrollRef = useRef(true);
  const [unseenBelowCount, setUnseenBelowCount] = useState(0);
  const prevActiveIdRef = useRef<string | null>(null);
  const prevMessageCountRef = useRef(0);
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
    setSeenRooms(readSeenRooms());
    setCalcHistory(loadCalcHistory());
    try {
      if (localStorage.getItem(sidebarCollapsedStorageKey) === "1") setSidebarCollapsed(true);
    } catch { /* Ignore storage failures. */ }
    let restoredAuth: AuthSession | null = null;
    let shouldTryNativeRestore = false;
    try {
      const savedAuth = localStorage.getItem(authStorageKey);
      if (savedAuth) {
        restoredAuth = restoreAuthSession(savedAuth);
        if (restoredAuth) setAuth(restoredAuth);
        else if (isNativeCapacitor()) shouldTryNativeRestore = true;
        else localStorage.removeItem(authStorageKey);
      }
    } catch { /* Ignore browser storage failures for auth state; user can sign in again. */ }
    const controller = new AbortController();
    if (shouldTryNativeRestore) {
      let clientId = "";
      try { clientId = googleClientId(); } catch { /* ignore */ }
      if (clientId) {
        void refreshNativeGoogleSilently(clientId).then((idToken) => {
          if (controller.signal.aborted) return;
          if (idToken) {
            try {
              const refreshed = parseGoogleCredential(idToken);
              setProfileStatus("checking");
              setAuth((prev) => prev ?? refreshed);
              try { localStorage.setItem(authStorageKey, JSON.stringify(refreshed)); } catch { /* ignore */ }
              return;
            } catch { /* fall through to clear stale session */ }
          }
          try { localStorage.removeItem(authStorageKey); } catch { /* ignore */ }
        });
      } else {
        try { localStorage.removeItem(authStorageKey); } catch { /* ignore */ }
      }
    }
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
      setActiveId(nextId);
      setSidebarOpen(false);
      setError("");
    };
    window.addEventListener("popstate", onPopState);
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
    setDocumentFile(null);
    if (documentAttached.current) { setQuestion(""); documentAttached.current = false; }
  }, [authToken, activeId]);
  useEffect(() => {
    setDocumentEnabled(false);
    if (!authToken) return;
    const controller = new AbortController();
    caseCapabilities(authToken, controller.signal).then((caps) => {
      if (!controller.signal.aborted) {
        setDocumentEnabled(caps.enabled);
        setDocumentAvailability(caps.enabled ? "" : "Document processing is currently paused.");
      }
    }).catch((failure: unknown) => {
      if (!controller.signal.aborted) setDocumentAvailability(failure instanceof Error ? failure.message : "Document upload availability could not be checked.");
    });
    return () => controller.abort();
  }, [authToken]);
  useEffect(() => {
    if (!authToken || !authEmail) return;
    if (readCachedProfile(authEmail)) { setProfileStatus("done"); return; }
    let cancelled = false;
    void fetchProfile(authToken).then((profile) => {
      if (cancelled) return;
      if (profile?.completed && profile.role && profile.ageBand) {
        cacheProfile(authEmail, { role: profile.role, ageBand: profile.ageBand });
        setProfileStatus("done");
      } else setProfileStatus(profile ? "needed" : "done");
    });
    return () => { cancelled = true; };
  }, [authToken, authEmail]);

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
      forgetDeletedCases(page.deletedCaseIds ?? []);
      const loaded = page.messages.map(toLocalMessage).filter((message) => !message.caseReference || !deletedCaseIds.current.has(message.caseReference.id));
      setConversations((items) => items.map((item) => item.id === activeId ? { ...item, messages: loaded } : item));
      setIncludeWeb(loaded.findLast((message) => message.role === "user")?.includeWeb ?? true);
    });
    return () => { controller.abort(); };
  }, [cloudAvailable, authToken, activeId, busy, endRoomAccess, forgetDeletedCases]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const conversation = conversations.find((item) => item.id === activeId);
  const isGroupRoom = conversation?.type === "group";
  const viewerIsOwner = conversation?.role === "owner";
  const messages = conversation?.messages ?? [];
  const hasCaseCards = messages.some((message) => Boolean(message.caseReference));
  const lastSeq = messages.findLast((message) => Boolean(message.seq))?.seq;
  const hasLoadingMessage = messages.some((message) => message.status === "loading");
  const lastSeqRef = useRef<string | undefined>(lastSeq);
  const hasLoadingMessageRef = useRef(hasLoadingMessage);
  useEffect(() => {
    lastSeqRef.current = lastSeq;
    hasLoadingMessageRef.current = hasLoadingMessage;
  }, [lastSeq, hasLoadingMessage]);

  const catchUpRoomMessages = useCallback(async (roomId: string, signal?: AbortSignal) => {
    if (!authToken) return;
    const options = hasLoadingMessageRef.current || !lastSeqRef.current
      ? { limit: 50 }
      : { after: lastSeqRef.current, limit: 50 };
    const page = await fetchConversationMessages(authToken, roomId, options, signal);
    if (signal?.aborted) return;
    if (!page) {
      // A failed catch-up is either a network blip or a removal. Only the room list can tell them apart.
      if (groupRoomIds.current.has(roomId)) {
        const revoked = await isRoomRevoked(authToken, roomId, signal);
        if (revoked && !signal?.aborted) endRoomAccess(roomId);
      }
      return;
    }
    forgetDeletedCases(page.deletedCaseIds ?? []);
    if (page.messages.length === 0) return;
    const incoming = page.messages.map(toLocalMessage).filter((message) => !message.caseReference || !deletedCaseIds.current.has(message.caseReference.id));
    setConversations((items) =>
      items.map((item) =>
        item.id === roomId ? { ...item, messages: mergeRoomMessages(item.messages, incoming) } : item
      )
    );
  }, [authToken, endRoomAccess, forgetDeletedCases]);

  // Web PubSub WebSocket push for active group room, with one-shot catch-up on reconnect.
  useEffect(() => {
    if (!cloudAvailable || !authToken || !activeId || !isGroupRoom) return;
    const controller = new AbortController();
    let disconnect: (() => void) | undefined;
    void negotiateRoomRealtime(authToken, activeId, controller.signal).then((negotiated) => {
      if (controller.signal.aborted || !negotiated.enabled) return;
      disconnect = connectRoomRealtime({
        url: negotiated.url,
        group: negotiated.group,
        onConnected: () => {
          if (lastSeqRef.current) void catchUpRoomMessages(activeId, controller.signal);
        },
        onEvent: (event) => {
          if (event.roomId !== activeId) return;
          if (event.type === "message.deleted") {
            setConversations((items) => items.map((item) => item.id === activeId ? { ...item, messages: item.messages.filter((message) => message.id !== event.messageId) } : item));
          } else if (event.type === "case.deleted") {
            forgetDeletedCases([event.caseId]);
          } else if (event.type === "message.updated") {
            const incoming = toLocalMessage(event.message);
            setConversations((items) => items.map((item) => item.id === activeId ? { ...item, messages: item.messages.map((message) => message.id === incoming.id ? keepOwnCalcRevision(message, incoming, viewerIdRef.current) : message) } : item));
          } else if (event.type === "message.created") {
            if (event.message.caseReference && deletedCaseIds.current.has(event.message.caseReference.id)) return;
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
    };
  }, [cloudAvailable, authToken, activeId, isGroupRoom, endRoomAccess, catchUpRoomMessages, forgetDeletedCases]);

  // One-shot catch-up for groups and direct case cards when returning to a visible tab.
  useEffect(() => {
    if (!cloudAvailable || !authToken || !activeId || (!isGroupRoom && !hasCaseCards) || busy) return;
    const controller = new AbortController();
    const onVisible = () => {
      if (document.visibilityState === "visible") void catchUpRoomMessages(activeId, controller.signal);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      controller.abort();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [cloudAvailable, authToken, activeId, isGroupRoom, hasCaseCards, busy, catchUpRoomMessages]);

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

  // Refresh conversation metadata when returning to a visible tab so unread dots & member counts stay fresh.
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
    const onVisible = () => {
      if (document.visibilityState === "visible") refreshList();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [cloudAvailable, authToken, busy, activeId, endRoomAccess]);

  // Schedule silent Google token refresh 3 minutes before the 60-minute ID token expires
  // (and on foreground resume in Capacitor, where background timers are suspended by Android).
  useEffect(() => {
    if (!auth) return;
    const delay = msUntilSessionRefresh(auth);
    if (delay === null) return;
    let cancelled = false;

    const triggerRefresh = () => {
      if (isNativeCapacitor()) {
        let clientId = "";
        try { clientId = googleClientId(); } catch { return; }
        void refreshNativeGoogleSilently(clientId).then((idToken) => {
          if (cancelled || !idToken) return;
          try {
            const refreshed = parseGoogleCredential(idToken);
            setAuth(refreshed);
            try { localStorage.setItem(authStorageKey, JSON.stringify(refreshed)); } catch { /* ignore */ }
          } catch { /* Keep current session until expiry. */ }
        });
        return;
      }
      const gsi = window.google?.accounts?.id;
      if (!gsi) return;
      try {
        gsi.initialize({
          client_id: googleClientId(),
          auto_select: true,
          callback: (response) => {
            if (cancelled || !response.credential) return;
            try {
              const refreshed = parseGoogleCredential(response.credential);
              setAuth(refreshed);
              try { localStorage.setItem(authStorageKey, JSON.stringify(refreshed)); } catch { /* ignore */ }
            } catch { /* Keep current session until expiry. */ }
          }
        });
        gsi.prompt?.();
      } catch { /* Silent refresh is best-effort. */ }
    };

    const timer = window.setTimeout(triggerRefresh, delay);
    const onVisibilityChange = () => {
      if (document.visibilityState !== "visible") return;
      const remaining = msUntilSessionRefresh(auth);
      if (remaining !== null && remaining <= 0) triggerRefresh();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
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
  const lastMessage = messages[messages.length - 1];
  const lastMessageScrollKey = lastMessage
    ? `${lastMessage.id}:${lastMessage.status}:${lastMessage.text.length}:${lastMessage.sections.map((s) => `${s.status}:${s.text.length}:${s.sources.length}:${s.images?.length ?? 0}`).join(",")}`
    : "";

  const scrollToBottom = useCallback(() => {
    const el = chatScrollRef.current;
    if (!el) return;
    if (typeof el.scrollTo === "function") el.scrollTo({ top: el.scrollHeight, behavior: "instant" });
    else el.scrollTop = el.scrollHeight;
  }, []);

  function handleChatScroll() {
    const el = chatScrollRef.current;
    if (!el) return;
    const nearBottom = isNearBottom(el);
    shouldAutoScrollRef.current = nearBottom;
    if (nearBottom) setUnseenBelowCount(0);
  }

  function handleScrollToBottomClick() {
    shouldAutoScrollRef.current = true;
    setUnseenBelowCount(0);
    scrollToBottom();
  }

  useEffect(() => {
    if (prevActiveIdRef.current !== activeId) {
      prevActiveIdRef.current = activeId;
      prevMessageCountRef.current = messages.length;
      shouldAutoScrollRef.current = true;
      queueMicrotask(() => setUnseenBelowCount(0));
      scrollToBottom();
      return;
    }

    const delta = messages.length - prevMessageCountRef.current;
    prevMessageCountRef.current = messages.length;

    if (shouldAutoScrollRef.current) {
      if (delta > 0) queueMicrotask(() => setUnseenBelowCount(0));
      scrollToBottom();
    } else if (delta > 0) {
      queueMicrotask(() => setUnseenBelowCount((count) => count + delta));
    }
  }, [activeId, messages.length, lastMessageScrollKey, scrollToBottom]);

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


  function newChat() {
    if (sending.current) return;
    track("new_chat");
    setActiveId(null); setQuestion(""); setIncludeWeb(true); setError(""); setSidebarOpen(false); setGroupPanelOpen(false); setCalcView(null);
    syncChatUrl(null);
    textarea.current?.focus();
  }

  // Opening any conversation leaves the calculator view.
  const [calcForId, setCalcForId] = useState(activeId);
  if (calcForId !== activeId) { setCalcForId(activeId); setCalcView(null); }

  // Calculators picked from the composer Tools menu become items in the chat, placed after the last message at that moment.
  // Several can be open; each keeps its inputs and counts as a finished calculation once it shows a result.
  const calcKey = activeId ?? "new";
  const [calcForChatId, setCalcForChatId] = useState(activeId);
  if (calcForChatId !== activeId) {
    setCalcForChatId(activeId);
    // The first message gives a new conversation its id: keep its calculators.
    if (calcForChatId === null && activeId !== null) setCalcHistory((h) => moveCalcItems(h, "new", activeId));
  }
  const calcItems = calcHistory[calcKey] ?? [];
  // One top-bar popover at a time: Calculations and Study group close each other.
  const [calcMenuOpen, setCalcMenuOpen] = useState(false);
  const scrollToCalc = useRef<string | null>(null);
  const showCalc = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  function changeCalcs(update: (h: CalcHistory) => CalcHistory) {
    setCalcHistory((h) => { const next = update(h); if (next !== h) saveCalcHistory(next); return next; });
  }
  function openChatCalc(toolId: string) {
    if (isGroupRoom) { void openRoomCalc(toolId); return; }
    const at = clockNow();
    const id = `calc-${at.toString(36)}`;
    changeCalcs((h) => addCalcItem(h, calcKey, { id, toolId, afterId: messages.at(-1)?.id ?? null, at }));
    scrollToCalc.current = id;
  }
  useEffect(() => { if (scrollToCalc.current) { showCalc(scrollToCalc.current); scrollToCalc.current = null; } });
  /** Study groups: the calculator is posted to the room, so every member sees it and can fill it in. */
  async function openRoomCalc(toolId: string) {
    const tool = findTool(toolId);
    if (!tool || !isAuthSessionValid(auth) || !activeId) return;
    const roomId = activeId;
    const sent = await sendRoomMessage(auth.token, roomId, { text: tool.name, includeWeb: false, clientMessageId: crypto.randomUUID(), calc: { toolId } });
    if ("error" in sent) { setError(sent.error); return; }
    setConversations((items) => items.map((c) => c.id === roomId ? { ...c, messages: mergeRoomMessages(c.messages, [toLocalMessage(sent.message)]) } : c));
    scrollToCalc.current = sent.message.id;
  }
  const roomCalcTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  /** Saves a group calculator a moment after its inputs stop changing. Unchanged inputs (such as a remount) send nothing. */
  function saveRoomCalc(message: Message, state: Record<string, string>, result: string | null) {
    const calc = message.calc;
    if (!calc || !message.seq || !activeId) return;
    if (JSON.stringify(state) === JSON.stringify(calc.state) && result === calc.result) return;
    const roomId = activeId, seq = message.seq, id = message.id;
    const timers = roomCalcTimers.current;
    clearTimeout(timers.get(id));
    timers.set(id, setTimeout(() => {
      timers.delete(id);
      if (!isAuthSessionValid(auth)) return;
      void updateRoomCalc(auth.token, roomId, id, { seq, state, result }).then((saved) => {
        if ("error" in saved) { setError(saved.error); return; }
        const incoming = toLocalMessage(saved.message);
        setConversations((items) => items.map((c) => c.id === roomId ? { ...c, messages: c.messages.map((m) => m.id === id ? keepOwnCalcRevision(m, incoming, viewerId) : m) } : c));
      });
    }, 700));
  }
  async function removeRoomCalc(message: Message) {
    if (!message.seq || !activeId || !isAuthSessionValid(auth)) return;
    const roomId = activeId, id = message.id;
    const result = await deleteRoomCalc(auth.token, roomId, id, message.seq);
    if ("error" in result) { setError(result.error); return; }
    clearTimeout(roomCalcTimers.current.get(id));
    setConversations((items) => items.map((c) => c.id === roomId ? { ...c, messages: c.messages.filter((m) => m.id !== id) } : c));
  }
  function renderRoomCalc(message: Message, byline: string) {
    const calc = message.calc;
    const tool = calc ? findTool(calc.toolId) : undefined;
    if (!calc || !tool) return null;
    // The card remounts only when someone else changed it, so a member's own typing is never reset.
    return <div className="chat-tool-card room-calc" id={message.id} key={message.id}>
      <div className="room-calc-by">{byline} · shared with the group</div>
      {(message.senderId === viewerId || viewerIsOwner) && <button type="button" className="room-calc-delete" aria-label={`Delete ${tool.name}`} title="Delete" onClick={() => void removeRoomCalc(message)}><Icon name="close" size={16}/></button>}
      <CalculatorView key={`${message.id}:${calc.updatedAt ?? 0}`} tool={tool} compact inChat initialState={calc.state}
        onStateChange={(state, result) => saveRoomCalc(message, state, result)}
        onInsert={(text) => insertToolText(text)}/>
    </div>;
  }
  // Tools used: in a study group, every calculator opened in the group.
  const roomCalcItems: CalcItem[] = isGroupRoom ? messages.flatMap((m) => m.calc ? [{ id: m.id, toolId: m.calc.toolId, state: m.calc.state, afterId: m.id, at: 0, result: m.calc.result }] : []) : [];
  function renderCalc(item: CalcItem) {
    const tool = findTool(item.toolId);
    if (!tool) return null;
    return <div className="chat-tool-card" id={item.id} key={item.id}>
      <CalculatorView tool={tool} compact inChat initialState={item.state}
        onStateChange={(state, result) => changeCalcs((h) => updateCalcItem(h, calcKey, item.id, { state, result }))}
        onClose={() => changeCalcs((h) => removeCalcItem(h, calcKey, item.id))}
        onInsert={(text) => insertToolText(text)}/>
    </div>;
  }
  const messageIds = new Set(messages.map((m) => m.id));
  // A newly opened calculator or list page starts at the top.
  const calcAreaRef = useRef<HTMLDivElement>(null);
  useEffect(() => { calcAreaRef.current?.scrollTo({ top: 0 }); window.scrollTo({ top: 0 }); }, [calcView]);

  function insertToolText(text: string) {
    setQuestion((current) => (current.trim() ? `${current.trimEnd()}\n${text}` : text).slice(0, 2000));
    requestAnimationFrame(() => textarea.current?.focus());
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

  function deleteCase(id: string) { track("conversation_deleted"); if (cloudAvailable && auth?.token) void deleteCloudConversation(auth.token, id); cloudLoadedIds.current.delete(id); setPendingImport((prev) => prev.filter((entry) => entry.id !== id)); setConversations((items) => items.filter((entry) => entry.id !== id)); if (activeId === id) { setActiveId(null); syncChatUrl(null); setIncludeWeb(true); } }

  function renameCase(id: string, title: string) {
    const next = cleanConversationTitle(title);
    if (!next) return;
    setConversations((items) => items.map((entry) => entry.id === id ? { ...entry, title: next } : entry));
    if (cloudAvailable && auth?.token) void renameCloudConversation(auth.token, id, next);
  }

  function clearHistory() { if (!window.confirm(cloudAvailable ? "Delete all saved chats from your account and this browser?" : "Delete all saved chats from this browser?")) return; track("history_cleared"); if (cloudAvailable && auth?.token) { for (const entry of conversations) void deleteCloudConversation(auth.token, entry.id); } cloudLoadedIds.current.clear(); setPendingImport([]); try { localStorage.removeItem(historyKey); historyWritable.current = true; setConversations([]); setActiveId(null); syncChatUrl(null); setIncludeWeb(true); setStorageError(""); } catch { setStorageError("This browser blocked clearing saved chats. Please clear site data in your browser settings."); } }

  function signOut() {
    if (sending.current) return;
    track("sign_out");
    endSession();
    try { localStorage.removeItem(authStorageKey); } catch { /* ignore */ }
    try { localStorage.removeItem(viewerIdStorageKey); } catch { /* ignore */ }
    window.google?.accounts?.id?.disableAutoSelect?.();
    let clientId: string | undefined;
    try { clientId = googleClientId(); } catch { /* ignore */ }
    signOutNativeGoogle(clientId);
    cloudLoadedIds.current.clear();
    deletedCaseIds.current.clear();
    setCloudAvailable(false);
    setViewerId(null);
    setPendingImport([]);
    setAuth(null);
    syncChatUrl(null, true);
    setError("");
    setSidebarOpen(false);
  }

  async function saveProfile(profile: ProfileRequest) {
    if (!isAuthSessionValid(auth) || profileSaving) return;
    setProfileSaving(true);
    setProfileError("");
    try {
      await submitProfile(auth.token, profile);
      cacheProfile(auth.email, profile);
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
    setActiveId(created.id);
    syncChatUrl(created.id);
    setNewGroupName("");
    setGroupPanelOpen(false);
    setSidebarGroupOpen(false);
    setMembersOpen(false);
    setSidebarOpen(false);
    textarea.current?.focus();
  }

  async function handleCopyInvite(roomId?: string): Promise<boolean> {
    const targetId = roomId ?? (isGroupRoom ? activeId : null);
    if (!isAuthSessionValid(auth) || !targetId) return false;
    const invite = await createRoomInvite(auth.token, targetId);
    if (!invite) { setError("Could not generate an invite link."); return false; }
    const link = `${window.location.origin}/join?code=${encodeURIComponent(invite.code)}`;
    try {
      await navigator.clipboard.writeText(link);
      setInviteCopied(true);
      window.setTimeout(() => setInviteCopied(false), 2500);
      return true;
    } catch {
      window.prompt("Copy this study group invite link:", link);
      return false;
    }
  }

  async function handleLeaveGroup(roomId?: string) {
    const targetId = roomId ?? (isGroupRoom ? activeId : null);
    if (!isAuthSessionValid(auth) || !targetId) return;
    if (!window.confirm("Leave this study group?")) return;
    const ok = await leaveRoom(auth.token, targetId);
    if (!ok) { setError("Could not leave this group."); return; }
    cloudLoadedIds.current.delete(targetId);
    setConversations((items) => items.filter((item) => item.id !== targetId));
    if (targetId === activeId) {
      setActiveId(null);
      syncChatUrl(null);
      setMembersOpen(false);
      setRoomMembers([]);
    }
  }

  function markGroupUnread(roomId: string) {
    setSeenRooms((prev) => {
      const next = { ...prev, [roomId]: 0 };
      try { localStorage.setItem(roomSeenStorageKey, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
    if (roomId === activeId) { setActiveId(null); syncChatUrl(null); setMembersOpen(false); setGroupPanelOpen(false); }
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

  async function sendDocument(text: string) {
    if (!documentFile || !documentEnabled || !cloudAvailable || isGroupRoom || !isAuthSessionValid(auth)) {
      setError("Attach a document in New case while document processing is available.");
      return;
    }
    const file = documentFile, token = auth.token;
    const id = activeId ?? crypto.randomUUID(), caseId = crypto.randomUUID();
    const controller = new AbortController();
    sending.current = true; abort.current = controller;
    setBusy(true); setError(""); setUploadingDocumentId(caseId);
    setQuestion(""); setDocumentFile(null); documentAttached.current = false;
    try {
      await mutateCase(token, "chat", "", {
        requestId: caseId, conversationId: id, question: text,
        processingConsent: true, lawfulUpload: true, includeWeb: useWeb
      }, controller.signal);
      if (controller.signal.aborted) return;
      const neutral: Message = { id: caseId, role: "user", text: "Document question", includeWeb: useWeb, sections: [], status: "complete", caseReference: { id: caseId, extractedTextOnly: true } };
      cloudLoadedIds.current.add(id);
      setConversations((items) => {
        const existing = items.find((item) => item.id === id);
        const updated: Conversation = { ...existing, id, type: "direct", title: existing?.title ?? "Document conversation", updatedAt: Date.now(), messages: [...(existing?.messages ?? []), neutral] };
        return [updated, ...items.filter((item) => item.id !== id)].slice(0, 30);
      });
      setActiveId(id); syncChatUrl(id);
      await caseFetch(token, caseApiPath(caseId, `extract/${crypto.randomUUID()}`), {
        method: "PUT", headers: { "Content-Type": "application/octet-stream" }, body: file, signal: controller.signal
      });
      if (!controller.signal.aborted) handleDocumentProcessingChange(caseId, true);
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Document processing could not start. Reload the saved status before authorizing a new attempt.");
    } finally {
      sending.current = false; abort.current = null;
      setBusy(false); setUploadingDocumentId(undefined);
      textarea.current?.focus();
    }
  }
  async function stopResponse() {
    if (stopping) return;
    const caseId = uploadingDocumentId ?? processingDocumentIds.at(-1);
    abort.current?.abort();
    if (caseId && auth?.token) {
      setStopping(true); setError("");
      try {
        await mutateCase(auth.token, caseId, "cancel", {});
        handleDocumentProcessingChange(caseId, false);
        setDocumentStatusRefresh((value) => value + 1);
      }
      catch (failure) { setError(failure instanceof Error ? failure.message : "The server could not confirm document cancellation. Check its saved status."); }
      finally { setStopping(false); }
    }
  }
  async function send(text = question) {
    const trimmed = text.trim();
    if (!trimmed || trimmed.length > 2000 || sending.current || busy || !ready) return;
    if (!isAuthSessionValid(auth)) {
      try { localStorage.removeItem(authStorageKey); } catch { /* ignore */ }
      setAuth(null);
      setError("Sign in with Google to ask a question.");
      return;
    }
    if ((conversation?.messages.length ?? 0) >= 98) { setError("This chat has reached the demo limit. Start a new chat to continue."); return; }
    if (documentFile) { await sendDocument(trimmed); return; }
    sending.current = true;
    shouldAutoScrollRef.current = true;
    setUnseenBelowCount(0);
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

  const pinFirst = (list: Conversation[]) => [...list.filter((item) => pinnedIds.includes(item.id)), ...list.filter((item) => !pinnedIds.includes(item.id))];
  const groupConversations = pinFirst(conversations.filter((item) => item.type === "group"));
  const directConversations = pinFirst(conversations.filter((item) => item.type !== "group"));
  const soleId = selectedIds.length === 1 ? selectedIds[0] : null;
  const soleGroup = soleId === null ? undefined : groupConversations.find((g) => g.id === soleId);
  const soleCase = soleId === null ? undefined : directConversations.find((c) => c.id === soleId);
  const soleUnread = !!soleGroup && soleGroup.id !== activeId && soleGroup.updatedAt > (seenRooms[soleGroup.id] ?? 0);

  function renderAnswer(message: Message) {
    return <Answer key={message.id} sections={message.sections} authToken={auth?.token} includeWeb={message.includeWeb} loading={message.status === "loading"} feedback={message.feedback} reason={message.feedbackReason} onFeedback={(value) => { if (activeId) void submitFeedback(activeId, message.id, message.includeWeb, value); }} onReason={(reason) => { if (activeId) void submitFeedback(activeId, message.id, message.includeWeb, "not_helpful", reason); }} onCitationClick={() => track("citation_clicked", message.includeWeb ? "web" : "books", message.includeWeb)}/>;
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
    {sidebarOpen && <button className="sidebar-overlay" aria-label="Close navigation" onClick={() => { if (selectMenuOpen) setSelectMenuOpen(false); else setSidebarOpen(false); }} />}
    <aside className={`sidebar ${sidebarOpen ? "open" : ""} ${sidebarCollapsed ? "collapsed" : ""}${selectMenuOpen ? " menu-locked" : ""}`}>
      {selectMenuOpen && <button type="button" className="select-menu-scrim" aria-label="Close menu" onClick={() => setSelectMenuOpen(false)}/>}
      {selecting ? <div className="sidebar-head select-bar">
        <strong>{selectedIds.length} selected</strong>
        <div className="select-bar-actions">
          <div className={`case-menu${selectMenuOpen ? " open" : ""}`}>
            <button type="button" className="select-bar-btn" aria-label="Options for selected chats" aria-expanded={selectMenuOpen} onClick={() => setSelectMenuOpen((v) => !v)}><Icon name="more" size={18}/></button>
            {selectMenuOpen && <div className="case-menu-pop">
              {soleId !== null ? (soleGroup ? <>
                <button type="button" onClick={() => { void handleCopyInvite(soleId); exitSelection(); }}><Icon name="link" size={14}/>Invite members</button>
                <button type="button" onClick={() => { togglePin(soleId); exitSelection(); }}><Icon name="pin" size={14}/>{pinnedIds.includes(soleId) ? "Unpin" : "Pin"}</button>
                <button type="button" disabled={soleUnread} onClick={() => { markGroupUnread(soleId); exitSelection(); }}><Icon name="chat" size={14}/>Mark as unread</button>
              </> : <>
                <button type="button" onClick={() => { togglePin(soleId); exitSelection(); }}><Icon name="pin" size={14}/>{pinnedIds.includes(soleId) ? "Unpin" : "Pin"}</button>
                <button type="button" onClick={() => { setRenameDraft(soleCase?.title ?? ""); setRenamingId(soleId); exitSelection(); }}><Icon name="edit" size={14}/>Rename</button>
                <button type="button" className="danger" onClick={() => { if (!window.confirm("Delete this chat?")) return; deleteCase(soleId); exitSelection(); }}><Icon name="trash" size={14}/>Delete</button>
              </>) : <>
              <button type="button" onClick={() => { const allPinned = selectedIds.every((id) => pinnedIds.includes(id)); for (const id of selectedIds) if (allPinned || !pinnedIds.includes(id)) togglePin(id); exitSelection(); }}><Icon name="pin" size={14}/>{selectedIds.every((id) => pinnedIds.includes(id)) ? "Unpin" : "Pin"}</button>
              {selectedIds.every((id) => groupConversations.some((g) => g.id === id)) && <>
                {selectedIds.length === 1 && <button type="button" onClick={() => { void handleCopyInvite(selectedIds[0]); exitSelection(); }}><Icon name="link" size={14}/>Copy invite link</button>}
                <button type="button" onClick={() => { for (const id of selectedIds) markGroupUnread(id); exitSelection(); }}><Icon name="chat" size={14}/>Mark as unread</button>
              </>}
              {selectedIds.every((id) => directConversations.some((c) => c.id === id)) && <button type="button" className="danger" onClick={() => { if (!window.confirm(`Delete ${selectedIds.length === 1 ? "this chat" : `${selectedIds.length} chats`}?`)) return; for (const id of selectedIds) deleteCase(id); exitSelection(); }}><Icon name="trash" size={14}/>Delete</button>}
              </>}
            </div>}
          </div>
          <button type="button" className="select-bar-btn done" aria-label="Done selecting" onClick={exitSelection}><Icon name="check" size={18}/></button>
        </div>
      </div> : <div className="sidebar-head"><button type="button" className="head-mark" aria-label="Expand sidebar" title="Expand sidebar (⌘B / Ctrl+B)" tabIndex={sidebarCollapsed ? 0 : -1} aria-hidden={!sidebarCollapsed || undefined} onClick={toggleSidebarCollapsed}><MedeulaMark /><Icon name="panelLeft" size={18}/></button><a className="brand" href="#" onClick={(event) => { event.preventDefault(); newChat(); }}><span>medeula<span className="brand-dot">.</span></span></a><button type="button" className="sidebar-toggle icon-button" aria-label="Collapse sidebar" aria-expanded="true" title="Collapse sidebar (⌘B / Ctrl+B)" onClick={toggleSidebarCollapsed}><Icon name="panelLeft" size={16}/></button></div>}
      <button className={`new-chat${activeId === null && calcView === null ? " active" : ""}`} aria-current={activeId === null && calcView === null ? "page" : undefined} onClick={newChat} disabled={busy}><Icon name="plus" size={17} /><span>New case</span></button>
      <SidebarCalculate active={calcView !== null && !isGroupRoom} onInsert={(text) => { insertToolText(text); setSidebarOpen(false); }}/>
      <button type="button" className="new-chat collapsed-cases" aria-label="Your cases" title="Your cases" tabIndex={sidebarCollapsed ? 0 : -1} aria-hidden={!sidebarCollapsed || undefined} onClick={() => { setCasesCollapsed(false); toggleSidebarCollapsed(); }}><Icon name="chat" size={17}/><span>Your cases</span></button>
      <div className="sidebar-scroll">
        {cloudAvailable && groupConversations.length > 0 && <div className="sidebar-section">
          <div className="history-heading"><button type="button" className="history-toggle" aria-expanded={!groupsCollapsed} onClick={() => setGroupsCollapsed((v) => !v)}>Your groups<Icon name="chevron" size={11}/></button><span className="history-heading-end"><button type="button" className="history-menu-trigger history-add" aria-label="Create group" title="Create group" disabled={busy} onClick={() => { setSidebarGroupOpen(true); setGroupsCollapsed(false); }}><Icon name="plus" size={15}/></button><GroupsSectionMenu disabled={busy} onNewGroup={() => { setSidebarGroupOpen(true); setGroupsCollapsed(false); }}/></span></div>
          {sidebarGroupOpen && <div className="sidebar-group-create" role="dialog" aria-label="Create study group from sidebar">
            <div className="group-popover-head">
              <strong>New study group</strong>
              <button type="button" className="icon-button" aria-label="Close" onClick={() => setSidebarGroupOpen(false)}><Icon name="close" size={13}/></button>
            </div>
            <form className="group-form" onSubmit={(event) => { event.preventDefault(); void handleCreateGroup(); }}>
              <input type="text" autoFocus placeholder="Study group name..." value={newGroupName} onChange={(event) => setNewGroupName(event.target.value)} maxLength={100} disabled={groupBusy} />
              <button type="submit" disabled={groupBusy || !newGroupName.trim()}>Create</button>
            </form>
          </div>}
          {!groupsCollapsed && <nav className={`history-list${selecting && selectKind === "group" && !selectionLeaving ? " is-selecting" : ""}`} aria-label="Study groups">
            {groupConversations.map((item) => {
              const hasUnread = item.id !== activeId && item.updatedAt > (seenRooms[item.id] ?? 0);
              return <div className={`history-item ${item.id === activeId && (calcView === null || isGroupRoom) ? "active" : ""}`} key={item.id}>
                <button disabled={busy} {...longPressHandlers(item.id, "group")} aria-pressed={selecting ? selectedIds.includes(item.id) : undefined} onClick={() => { if (pressFired.current) { pressFired.current = false; return; } if (selecting && !selectionLeaving) { toggleSelected(item.id, "group"); return; } track("conversation_opened"); setCalcView(null); setActiveId(item.id); syncChatUrl(item.id); setMembersOpen(false); setGroupPanelOpen(false); setIncludeWeb(item.messages.findLast((message) => message.role === "user")?.includeWeb ?? true); setSidebarOpen(false); setError(""); }} title={item.title}>{selecting && selectKind === "group" && <span className={`select-mark${selectedIds.includes(item.id) ? " on" : ""}${selectionLeaving ? " out" : ""}`} aria-hidden="true">{selectedIds.includes(item.id) && <svg viewBox="0 0 20 20" width="20" height="20" fill="none" aria-hidden="true"><path d="M6.1 10.2l2.7 2.7 5.2-5.6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>}</span>}<span>{item.title}</span>{pinnedIds.includes(item.id) && <span className="pin-mark" aria-label="Pinned"><Icon name="pin" size={12}/></span>}{hasUnread && <span className="group-unread-dot" aria-label="Unread messages"/>}</button>
                {!selecting && <GroupMenu title={item.title} disabled={busy} unread={hasUnread} onMarkUnread={() => markGroupUnread(item.id)} onCopyLink={() => handleCopyInvite(item.id)} pinned={pinnedIds.includes(item.id)} onTogglePin={() => togglePin(item.id)}/>}
              </div>;
            })}
          </nav>}
        </div>}
        <div className="sidebar-section">
          <div className="history-heading"><button type="button" className="history-toggle" aria-expanded={!casesCollapsed} onClick={() => setCasesCollapsed((v) => !v)}>Your cases<Icon name="chevron" size={11}/></button><span className="history-heading-end"><HistoryMenu disabled={busy || (!conversations.length && !storageError)} onClear={clearHistory} onNewCase={newChat}/></span></div>
          {!casesCollapsed && <nav className={`history-list${selecting && selectKind === "case" && !selectionLeaving ? " is-selecting" : ""}`} aria-label="Saved conversations">
            {directConversations.map((item) => <div className={`history-item ${item.id === activeId && calcView === null ? "active" : ""}`} key={item.id}>
              <button disabled={busy} {...longPressHandlers(item.id, "case")} aria-pressed={selecting ? selectedIds.includes(item.id) : undefined} onClick={() => { if (pressFired.current) { pressFired.current = false; return; } if (selecting && !selectionLeaving) { toggleSelected(item.id, "case"); return; } track("conversation_opened"); setCalcView(null); setActiveId(item.id); syncChatUrl(item.id); setMembersOpen(false); setGroupPanelOpen(false); setIncludeWeb(item.messages.findLast((message) => message.role === "user")?.includeWeb ?? true); setSidebarOpen(false); setError(""); }} title={item.title}>{selecting && selectKind === "case" && <span className={`select-mark${selectedIds.includes(item.id) ? " on" : ""}${selectionLeaving ? " out" : ""}`} aria-hidden="true">{selectedIds.includes(item.id) && <svg viewBox="0 0 20 20" width="20" height="20" fill="none" aria-hidden="true"><path d="M6.1 10.2l2.7 2.7 5.2-5.6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>}</span>}<span>{item.title}</span>{pinnedIds.includes(item.id) && <span className="pin-mark" aria-label="Pinned"><Icon name="pin" size={12}/></span>}</button>
              {renamingId === item.id && <form className="case-rename select-rename" onSubmit={(event) => { event.preventDefault(); commitRename(); }}>
                <input autoFocus aria-label="Case name" value={renameDraft} maxLength={maxConversationTitleLength} onChange={(event) => setRenameDraft(event.target.value)} onBlur={commitRename} onKeyDown={(event) => { if (event.key === "Escape") setRenamingId(null); }}/>
              </form>}
              {!selecting && <CaseMenu title={item.title} disabled={busy} onRename={(title) => renameCase(item.id, title)} onDelete={() => deleteCase(item.id)} pinned={pinnedIds.includes(item.id)} onTogglePin={() => togglePin(item.id)}/>}
            </div>)}
          </nav>}
        </div>
      </div>
      <div className="sidebar-bottom">
        {cloudAvailable && pendingImport.length > 0 && <button className="clear-history" disabled={busy || importing} onClick={async () => { if (!auth?.token || importing) return; setImporting(true); const result = await importLocalConversations(auth.token, pendingImport); setImporting(false); if (result) { for (const entry of pendingImport) cloudLoadedIds.current.add(entry.id); setPendingImport([]); } else setError("Could not sync local chats to cloud. Please retry."); }}><Icon name="check" size={14}/>{importing ? "Syncing local chats..." : `Sync ${pendingImport.length} local ${pendingImport.length === 1 ? "chat" : "chats"} to cloud`}</button>}
        {auth && <AccountMenu name={auth.name || "Signed in"} email={auth.email} disabled={busy} onSignOut={signOut}/>}
      </div>
    </aside>

    <main className={`main-panel${calcView === null && !messages.length && !calcItems.length ? " is-empty-chat" : ""}${isGroupRoom ? " is-group" : ""}`}>
      <ParticleField active={calcView === null && !messages.length && !calcItems.length}/>
      <header className={`topbar${isGroupRoom ? " topbar-room" : ""}`}>
        <div className="topbar-left">
          <button className="mobile-menu icon-button" aria-label="Open navigation" onClick={() => setSidebarOpen(true)}><Icon name="menu"/></button>
          
          {conversation && calcView === null && <div className="topbar-chat-title">
            <h1 className="topbar-title">{conversation.title || (isGroupRoom ? "Study group" : "New case")}</h1>
            {isGroupRoom
              ? <GroupMenu title={conversation.title} disabled={busy} unread={false} onMarkUnread={() => markGroupUnread(conversation.id)} onLeave={() => void handleLeaveGroup(conversation.id)} onCopyLink={() => handleCopyInvite(conversation.id)} pinned={pinnedIds.includes(conversation.id)} onTogglePin={() => togglePin(conversation.id)} label="Chat options"/>
              : <CaseMenu title={conversation.title} disabled={busy} onRename={(title) => renameCase(conversation.id, title)} onDelete={() => deleteCase(conversation.id)} label="Chat options" pinned={pinnedIds.includes(conversation.id)} onTogglePin={() => togglePin(conversation.id)}/>}
          </div>}
        </div>
        <div className="topbar-actions">
          {isGroupRoom && <>
            <button type="button" className={`room-action-btn room-action-desktop topbar-text-btn peers-toggle${hoverMuted === "members" ? " no-hover" : ""}`} onPointerLeave={() => setHoverMuted(null)} aria-label={`Members (${conversation?.memberCount ?? 1})`} title={`Members (${conversation?.memberCount ?? 1})`} aria-expanded={membersOpen} onClick={() => setMembersOpen((open) => !open)}><Icon name="users" size={17}/><span className="btn-label">Members</span></button>
          </>}
          {cloudAvailable && !isGroupRoom && <div className="group-popover-wrap" ref={groupPopoverWrap}>
            <button type="button" className={`room-action-btn group-trigger-btn topbar-text-btn ${groupPanelOpen ? "active" : ""}${hoverMuted === "group" ? " no-hover" : ""}`} onPointerLeave={() => setHoverMuted(null)} aria-label="Create Group" title="Create study group" aria-expanded={groupPanelOpen} onClick={() => { setGroupPanelOpen((open) => !open); setCalcMenuOpen(false); }} disabled={busy}><Icon name="users" size={17}/>Create Group</button>
            {groupPanelOpen && <div className="group-popover" role="dialog" aria-label="Create study group">
              <div className="group-popover-head">
                <strong>New study group</strong>
                <button type="button" className="icon-button" aria-label="Close" onClick={() => setGroupPanelOpen(false)}><Icon name="close" size={13}/></button>
              </div>
              <form className="group-form" onSubmit={(event) => { event.preventDefault(); void handleCreateGroup(); }}>
                <input type="text" placeholder="Study group name..." value={newGroupName} onChange={(event) => setNewGroupName(event.target.value)} maxLength={100} disabled={groupBusy} />
                <button type="submit" disabled={groupBusy || !newGroupName.trim()}>Create</button>
              </form>
              <p className="group-popover-hint">Share the invite link from the top bar so members open the group chat directly.</p>
            </div>}
          </div>}
          <ThemeToggle />
        </div>
      </header>
      {isGroupRoom && (membersOpen || membersClosing) && <RoomMembersPanel
        closing={!membersOpen}
        members={roomMembers}
        removed={roomBlockState && roomBlockState.roomId === activeId ? roomBlockState.blocks : []}
        viewerIsOwner={viewerIsOwner}
        busyUserId={memberAction}
        notice={memberNotice}
        error={memberError}
        panelRef={membersPanel}
        onCopyLink={() => void handleCopyInvite()}
        linkCopied={inviteCopied}
        onRemove={(member) => void handleRemoveMember(member)}
        onUnblock={(block) => void handleUnblockMember(block)}
        onLeave={() => void handleLeaveGroup()}
      />}

      {storageError && <div className="global-warning" role="alert">{storageError}</div>}
      {calcView !== null && <div className="calc-area" ref={calcAreaRef}>
        {(() => { const tool = findTool(calcView); if (tool) return <CalculatorView key={tool.id} tool={tool} backLabel="Back" onBack={() => setCalcView(calcReturn?.view ?? `@${specialtyOf(tool).id}`)} onInsert={(text) => { insertToolText(text); setCalcView(null); }}/>;
          const [specId, kindPart] = calcView.slice(1).split(":");
          const spec = findSpecialty(specId) ?? SPECIALTIES[0];
          const kind = kindPart === "calculator" || kindPart === "score" ? kindPart : "all";
          return <CalculatorList key={calcView} initialKind={kind} initialQuery={calcReturn?.view === calcView ? calcReturn.query : ""} specialty={spec.name} placeholder={spec.placeholder} onSpecialtyChange={(id, k) => { setCalcReturn(null); setCalcView(`@${id}${k === "all" ? "" : `:${k}`}`); }} onOpen={(id, from) => { setCalcReturn({ view: `@${spec.id}${from.kind === "all" ? "" : `:${from.kind}`}`, query: from.query }); setCalcView(id); }}/>; })()}
      </div>}
      {calcView === null && <><div className="chat-area">
        <div ref={chatScrollRef} className={`chat-scroll ${messages.length ? "has-messages" : ""}`} onScroll={handleChatScroll}>
          <div className="tools-used-row">{calcView === null && <CalcHistoryMenu items={isGroupRoom ? roomCalcItems : calcItems} onOpen={(item) => showCalc(item.id)} open={calcMenuOpen} setOpen={(open) => { setCalcMenuOpen(open); if (open) setGroupPanelOpen(false); }}/>}</div>
          {!messages.length && !calcItems.length ? (isGroupRoom ? <div className="welcome">
            <h1>{conversation?.title || "Study group"}</h1>
            <p className="welcome-description">Discuss cases and concepts together.<br/>Tag <strong>@medeula</strong> in any message whenever you want a grounded reference.</p>
            <p className="grounding-note">Share the invite link so members can join.<button type="button" className="inline-invite-link" onClick={() => void handleCopyInvite()}>{inviteCopied ? "Link copied!" : "Copy invite link"}</button></p>
          </div> : <div className="welcome greeting-container">
            <h1 className="greeting"><span className="greeting-first-line">Hey Doc,</span><br/><span className="greeting-second-line">What&apos;s on your clinical <em>radar?</em></span></h1>
          </div>) : <div className="message-list">{calcItems.filter((i) => i.afterId === null).map(renderCalc)}{messages.map((message) => <Fragment key={message.id}>{(() => {
            if (message.caseReference?.extractedTextOnly && !isGroupRoom && !message.caseReference.groupId) return <DocumentMessage
              key={message.id} token={auth.token} caseId={message.caseReference.id}
              includeWeb={message.includeWeb} uploading={uploadingDocumentId === message.caseReference.id} onDeleted={forgetDeletedCases}
              statusRefresh={documentStatusRefresh} onProcessingChange={handleDocumentProcessingChange} />;
            if (message.caseReference) return <div className="user-message" key={message.id}>
              <p>Case analysis. Current permission is required; deleted, expired or withdrawn cases are unavailable.</p>
              <a href={`/cases/?caseId=${encodeURIComponent(message.caseReference.id)}${message.caseReference.groupId ? `&groupId=${encodeURIComponent(message.caseReference.groupId)}` : ""}`}>Open case</a>
            </div>;
            if (isGroupRoom) {
              const kind = roomMessageKind(message, viewerId);
              // Medeula's answers keep their byline and sources. The wrapper only adds the group styling.
              if (kind === "medeula") return <div className="room-message-medeula" key={message.id}>{renderAnswer(message)}</div>;
              if (message.calc) return renderRoomCalc(message, kind === "mine" ? "You opened this" : `${message.senderName || "Member"} opened this`);
              const picture = roomMembers.find((member) => member.userId === message.senderId)?.picture;
              // Names come from the roster by ID, so a renamed member shows the current name. A member who has left is not highlighted.
              const mentionLabels = (message.mentions ?? []).flatMap((id) => roomMembers.find((member) => member.userId === id)?.displayName ?? []);
              return <RoomMessage key={message.id} kind={kind} name={message.senderName || "Member"} picture={kind === "member" ? picture : undefined} includeWeb={message.includeWeb} text={message.text} mentionLabels={mentionLabels} />;
            }
            return message.role === "user"
              ? <div className="user-message" key={message.id}><div className="user-label">YOU{!message.includeWeb && <span>Books</span>}</div><p>{message.text}</p></div>
              : renderAnswer(message);
          })()}{calcItems.filter((i) => i.afterId === message.id).map(renderCalc)}</Fragment>)}{calcItems.filter((i) => i.afterId !== null && !messageIds.has(i.afterId)).map(renderCalc)}</div>}
        </div>
        {unseenBelowCount > 0 && <div className="scroll-to-bottom-wrap">
          <button type="button" className="scroll-to-bottom-btn" onClick={handleScrollToBottomClick}>
            <Icon name="arrow" size={14} style={{ transform: "rotate(180deg)" }} />
            <span>{unseenBelowCount === 1 ? "New message" : `${unseenBelowCount} new messages`}</span>
          </button>
        </div>}
      </div>

      <div className="composer-area" ref={composerArea}>
        {error && <div className="request-error" role="alert">{error}<button aria-label="Dismiss message" onClick={() => setError("")}><Icon name="close" size={14}/></button></div>}
        {documentFile && !isGroupRoom && <div className="document-attachment">
          <div><Icon name="paperclip" size={14}/><span>{documentFile.name}</span><button type="button" aria-label="Remove document" onClick={() => { setDocumentFile(null); documentAttached.current = false; }}><Icon name="close" size={14}/></button></div>
        </div>}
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
          {!isGroupRoom && <input ref={documentInput} className="sr-only" type="file" aria-label="Attach PDF or image" accept="image/jpeg,image/png,application/pdf" disabled={busy || !documentEnabled || !cloudAvailable} onChange={(event) => {
            const file = event.target.files?.[0]; event.target.value = "";
            setDocumentFile(null); documentAttached.current = false;
            if (!file) return;
            if (file.size === 0 || file.size > caseLimits.bytes || !["image/jpeg", "image/png", "application/pdf"].includes(file.type)) {
              setError("Choose one non-empty PDF or JPEG/PNG up to 25 MB. Convert HEIC first."); return;
            }
            setError(""); setDocumentFile(file); documentAttached.current = true;
          }} />}
          <textarea ref={textarea} id="question" placeholder={isGroupRoom ? "Text the group... type @medeula to ask AI" : "What would you like to understand?"} value={question} onChange={handleComposerChange} onSelect={(event) => setCaret(event.currentTarget.selectionStart)} maxLength={2000} rows={1} disabled={busy} aria-autocomplete={isGroupRoom ? "list" : undefined} aria-controls={mentionOpen ? "mention-list" : undefined} aria-activedescendant={mentionOpen ? `mention-option-${activeMention}` : undefined} onKeyDown={handleComposerKeyDown}/>
          <div className="send-controls"><span className="character-count">{question.length > 1600 ? `${question.length}/2000` : ""}</span>{busy ? <button className="send-button stop-button" type="button" aria-label="Stop response" disabled={stopping} onClick={() => { track("query_stopped"); void stopResponse(); }}><svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><rect x="5.5" y="5.5" width="9" height="9" rx="2.25" fill="currentColor"/></svg></button> : question.trim() ? <button className="send-button send-appear" type="submit" disabled={!ready} aria-label="Send question"><Icon name="arrow" size={20}/></button> : null}</div>
        </form>
        <div className="composer-below"><div className="composer-tools">{!isGroupRoom && <><button type="button" className="tools-pill document-upload" aria-label="Attach document" title={documentEnabled && cloudAvailable ? "Attach one PDF or photo to your question" : documentAvailability || "Conversation storage is unavailable."} disabled={busy || !documentEnabled || !cloudAvailable} onClick={() => documentInput.current?.click()}><Icon name="paperclip" size={14}/>Attach</button><span className="tool-separator"/></>}<ToolsMenu disabled={busy} onOpenTool={openChatCalc}/><span className="tool-separator"/><label className={`web-toggle ${!useWeb ? "enabled" : ""}`} title={!webAvailable ? "Web search is disabled by the administrator." : useWeb ? "Books and web are included. Web search may cost extra and sends your question to a public-web service. Do not include patient details." : "Only indexed books are used."}><input type="checkbox" checked={!useWeb} disabled={busy || !webAvailable} onChange={(event) => { const web = !event.target.checked; track("web_toggled", web ? "on" : "off", web); setIncludeWeb(web); }}/><span className="toggle-track"/><span>Only books</span></label></div></div>
      </div></>}
    </main>
  </div>;
}

function AccountMenu({ name, disabled, onSignOut }: { name: string; email?: string; disabled: boolean; onSignOut: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => { if (!ref.current?.contains(event.target as Node)) setOpen(false); };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "?";
  return <div className="account-card" ref={ref}>
    {open && <div className="account-menu">
      <button className="sign-out" type="button" disabled={disabled} onClick={() => { setOpen(false); blurActive(); onSignOut(); }}><Icon name="logout" size={14}/>Sign out</button>
    </div>}
    <button className="account-trigger" type="button" aria-expanded={open} title={`Account menu for ${name}`} onClick={() => setOpen((value) => !value)}>
      <span className="account-avatar" aria-hidden="true">{initials}</span>
      <strong>{name}</strong>
    </button>
  </div>;
}

function HistoryMenu({ disabled, onClear, onNewCase }: { disabled: boolean; onClear: () => void; onNewCase: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => { if (!ref.current?.contains(event.target as Node)) setOpen(false); };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);
  return <span className={`history-menu${open ? " open" : ""}`} ref={ref}>
    <button type="button" className="history-menu-trigger" aria-label="Case options" aria-expanded={open} onClick={() => setOpen((value) => !value)}><Icon name="more" size={16}/></button>
    {open && <div className="history-menu-pop">
      <button className="clear-history" type="button" onClick={() => { setOpen(false); blurActive(); onNewCase(); }}><Icon name="plus" size={14}/>New case</button>
      <button className="clear-history" type="button" disabled={disabled} onClick={() => { setOpen(false); blurActive(); onClear(); }}><Icon name="trash" size={14}/>Clear history</button>
    </div>}
  </span>;
}

function CaseMenu({ title, disabled, onRename, onDelete, label, pinned, onTogglePin }: { title: string; disabled: boolean; onRename: (title: string) => void; onDelete: () => void; label?: string; pinned: boolean; onTogglePin: () => void }) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(title);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => { if (!ref.current?.contains(event.target as Node)) setOpen(false); };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);
  function commit() { setEditing(false); if (draft.trim() && draft.trim() !== title) onRename(draft); }
  return <>
    {editing && <form className="case-rename" onSubmit={(event) => { event.preventDefault(); commit(); }}>
      <input autoFocus aria-label="Case name" value={draft} maxLength={maxConversationTitleLength} onChange={(event) => setDraft(event.target.value)} onBlur={commit} onKeyDown={(event) => { if (event.key === "Escape") { setDraft(title); setEditing(false); } }}/>
    </form>}
    <div className={`case-menu${open ? " open" : ""}`} ref={ref}>
      <button type="button" className="case-menu-trigger" aria-label={label ?? `Options for ${title}`} aria-expanded={open} disabled={disabled} onClick={() => setOpen((value) => !value)}><Icon name="more" size={16}/></button>
      {open && <div className="case-menu-pop">
        <button type="button" onClick={() => { setOpen(false); blurActive(); onTogglePin(); }}><Icon name="pin" size={14}/>{pinned ? "Unpin" : "Pin"}</button>
        <button type="button" onClick={() => { setOpen(false); blurActive(); setDraft(title); setEditing(true); }}><Icon name="edit" size={14}/>Rename</button>
        <button type="button" className="danger" aria-label={label ? "Delete this case" : `Delete ${title}`} onClick={() => { setOpen(false); blurActive(); onDelete(); }}><Icon name="trash" size={14}/>Delete</button>
      </div>}
    </div>
  </>;
}

function GroupMenu({ title, disabled, unread, onMarkUnread, onLeave, onCopyLink, label, pinned, onTogglePin }: { title: string; disabled: boolean; unread: boolean; onMarkUnread: () => void; onLeave?: () => void; onCopyLink: () => Promise<boolean>; label?: string; pinned: boolean; onTogglePin: () => void }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => { if (!ref.current?.contains(event.target as Node)) setOpen(false); };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);
  return <div className={`case-menu${open ? " open" : ""}`} ref={ref}>
    <button type="button" className="case-menu-trigger" aria-label={label ?? `Options for ${title}`} aria-expanded={open} disabled={disabled} onClick={() => setOpen((value) => !value)}><Icon name="more" size={16}/></button>
    {open && <div className="case-menu-pop">
      <button type="button" onClick={async () => { if (await onCopyLink()) { setCopied(true); window.setTimeout(() => { setCopied(false); setOpen(false); }, 1500); } else { setOpen(false); blurActive(); } }}><Icon name={copied ? "check" : "link"} size={14}/>{copied ? "Link copied!" : "Invite members"}</button>
      <button type="button" onClick={() => { setOpen(false); blurActive(); onTogglePin(); }}><Icon name="pin" size={14}/>{pinned ? "Unpin" : "Pin"}</button>
      <button type="button" disabled={unread} onClick={() => { setOpen(false); blurActive(); onMarkUnread(); }}><Icon name="chat" size={14}/>Mark as unread</button>
      {onLeave && <button type="button" className="danger" onClick={() => { setOpen(false); blurActive(); onLeave(); }}><Icon name="logout" size={14}/>Leave group</button>}
    </div>}
  </div>;
}

function GroupsSectionMenu({ disabled, onNewGroup }: { disabled: boolean; onNewGroup: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => { if (!ref.current?.contains(event.target as Node)) setOpen(false); };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);
  return <span className={`history-menu${open ? " open" : ""}`} ref={ref}>
    <button type="button" className="history-menu-trigger" aria-label="Group options" aria-expanded={open} onClick={() => setOpen((value) => !value)}><Icon name="more" size={16}/></button>
    {open && <div className="history-menu-pop case-menu-pop">
      <button type="button" disabled={disabled} onClick={() => { setOpen(false); blurActive(); onNewGroup(); }}><Icon name="plus" size={14}/>New group</button>
    </div>}
  </span>;
}

/** Drops focus from the menu so its ⋯ trigger doesn't stay highlighted after an action. */
function blurActive() { (document.activeElement as HTMLElement | null)?.blur?.(); }
