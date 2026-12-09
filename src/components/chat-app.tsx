"use client";

import { useEffect, useRef, useState } from "react";
import { applyChatEventToSections, trackingIdSchema, type ChatEvent, type FeedbackReason, type FeedbackValue, type ProfileRequest } from "@/lib/contract";
import { authStorageKey, isAuthSessionValid, parseGoogleCredential, restoreAuthSession, type AuthSession } from "@/lib/auth";
import { historyKey, requestHistory, restoreHistory, type Conversation, type Message } from "@/lib/history";
import {
  deleteCloudConversation,
  fetchCloudConversations,
  fetchConversationMessages,
  importLocalConversations,
  toLocalMessage
} from "@/lib/chats-api";
import { readChatStream } from "@/lib/stream";
import { apiUrl } from "@/lib/api";
import { cacheProfile, fetchProfile, readCachedProfile, submitProfile } from "@/lib/profile";
import { useSessionTracking } from "@/lib/tracking";
import { Answer } from "./answer";
import { Icon, MedeulaMark } from "./icon";
import { LandingPage } from "./landing-page";
import { Onboarding } from "./onboarding";
import { ThemeToggle } from "./theme-toggle";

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

function syncChatUrl(id: string | null, replace = false) {
  if (typeof window === "undefined") return;
  const target = id ? `/chat/${encodeURIComponent(id)}` : "/";
  if (window.location.pathname === target) return;
  try {
    if (replace) window.history.replaceState(null, "", target);
    else window.history.pushState(null, "", target);
  } catch { /* Ignore history API restrictions. */ }
}

export function ChatApp() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [question, setQuestion] = useState("");
  const [includeWeb, setIncludeWeb] = useState(true);
  const [busy, setBusy] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [error, setError] = useState("");
  const [storageError, setStorageError] = useState("");
  const [webAvailable, setWebAvailable] = useState(true);
  const [auth, setAuth] = useState<AuthSession | null>(null);
  const [profileStatus, setProfileStatus] = useState<"checking" | "needed" | "done">("checking");
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState("");
  const [cloudAvailable, setCloudAvailable] = useState(false);
  const [pendingImport, setPendingImport] = useState<Conversation[]>([]);
  const [importing, setImporting] = useState(false);
  const { sessionId, track, endSession } = useSessionTracking(auth?.token);
  const abort = useRef<AbortController | null>(null);
  const sending = useRef(false);
  const historyWritable = useRef(true);
  const cloudLoadedIds = useRef<Set<string>>(new Set());
  const bottom = useRef<HTMLDivElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const useWeb = includeWeb && webAvailable;

  /* eslint-disable react-hooks/set-state-in-effect -- Restore browser-only state after hydration and report storage failures. */
  useEffect(() => {
    // Browser persistence is restored after hydration, never during server rendering.
    const urlChatId = readChatIdFromPath(window.location.pathname);
    try {
      const saved = localStorage.getItem(historyKey);
      if (saved) {
        const restored = restoreHistory(saved);
        setConversations(restored);
        const initialId = urlChatId ?? restored[0]?.id ?? null;
        setActiveId(initialId);
        const initialConv = restored.find((item) => item.id === initialId);
        setIncludeWeb(initialConv?.messages.findLast((message) => message.role === "user")?.includeWeb ?? true);
        if (initialId && !urlChatId) syncChatUrl(initialId, true);
      } else if (urlChatId) {
        setActiveId(urlChatId);
      }
    } catch {
      historyWritable.current = false;
      setStorageError("Saved chats could not be loaded. You can continue, or clear this browser's saved chats.");
      if (urlChatId) setActiveId(urlChatId);
    }
    try {
      const savedAuth = localStorage.getItem(authStorageKey);
      if (savedAuth) {
        const restoredAuth = restoreAuthSession(savedAuth);
        if (restoredAuth) setAuth(restoredAuth);
        else localStorage.removeItem(authStorageKey);
      }
    } catch { /* Ignore browser storage failures for auth state; user can sign in again. */ }
    setReady(true);
    const onPopState = () => {
      const nextId = readChatIdFromPath(window.location.pathname);
      setActiveId(nextId);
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

  // Sync conversation list from cloud storage once signed in.
  useEffect(() => {
    if (!ready || !authToken) return;
    const controller = new AbortController();
    void fetchCloudConversations(authToken, controller.signal).then((result) => {
      if (controller.signal.aborted || !result) return;
      setCloudAvailable(result.available);
      if (!result.available) return;
      const cloudIds = new Set(result.conversations.map((item) => item.id));
      setConversations((localItems) => {
        const localById = new Map(localItems.map((item) => [item.id, item]));
        const localOnly = localItems.filter((item) => !cloudIds.has(item.id) && item.messages.length > 0);
        setPendingImport(localOnly);
        const merged: Conversation[] = result.conversations.map((summary) => {
          const cached = localById.get(summary.id);
          return {
            id: summary.id,
            title: summary.title,
            updatedAt: summary.updatedAt,
            messages: cached?.messages ?? []
          };
        });
        for (const item of localOnly) merged.push(item);
        merged.sort((a, b) => b.updatedAt - a.updatedAt);
        return merged.slice(0, 30);
      });
      setActiveId((current) => {
        const next = current ?? result.conversations[0]?.id ?? null;
        if (next) syncChatUrl(next, true);
        return next;
      });
    });
    return () => { controller.abort(); };
  }, [ready, authToken]);

  // Lazy-load messages for the active cloud conversation.
  useEffect(() => {
    if (!cloudAvailable || !authToken || !activeId || busy) return;
    if (cloudLoadedIds.current.has(activeId)) return;
    const controller = new AbortController();
    void fetchConversationMessages(authToken, activeId, { limit: 100 }, controller.signal).then((page) => {
      if (controller.signal.aborted || !page) return;
      cloudLoadedIds.current.add(activeId);
      const loaded = page.messages.map(toLocalMessage);
      setConversations((items) => items.map((item) => item.id === activeId ? { ...item, messages: loaded } : item));
      setIncludeWeb(loaded.findLast((message) => message.role === "user")?.includeWeb ?? true);
    });
    return () => { controller.abort(); };
  }, [cloudAvailable, authToken, activeId, busy]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const conversation = conversations.find((item) => item.id === activeId);
  const messages = conversation?.messages ?? [];
  useEffect(() => { bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [conversations, busy]);

  function newChat() {
    if (sending.current) return;
    track("new_chat");
    setActiveId(null); setQuestion(""); setIncludeWeb(true); setError(""); setSidebarOpen(false);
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
    window.google?.accounts?.id?.disableAutoSelect?.();
    cloudLoadedIds.current.clear();
    setCloudAvailable(false);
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
        body: JSON.stringify({ question: trimmed, includeWeb: useWeb, history, userMessageId, messageId, sessionId: sessionId(), conversationId: id }),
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
        sections: answer.sections.length ? answer.sections.map((section) => section.status === "loading" ? { ...section, status: stopped ? "stopped" : "error", notice: message } : section)
          : [{ kind: "books", text: "", sources: [], status: stopped ? "stopped" : "error", notice: message }]
      }));
    } finally { sending.current = false; abort.current = null; setBusy(false); textarea.current?.focus(); }
  }

  if (!ready) {
    return <div className="landing-shell landing-loading" aria-busy="true">
      <div className="brand"><MedeulaMark /><span>medeula<span className="brand-dot">.</span></span></div>
    </div>;
  }

  if (!auth) {
    return <LandingPage
      error={error}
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

  return <div className="app-shell">
    {sidebarOpen && <button className="sidebar-overlay" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />}
    <aside className={`sidebar ${sidebarOpen ? "open" : ""}`}>
      <a className="brand" href="#" onClick={(event) => { event.preventDefault(); newChat(); }}><MedeulaMark /><span>medeula<span className="brand-dot">.</span></span></a>
      <div className="brand-caption">A LITTLE CURIOSITY. A LOT OF KNOWLEDGE.</div>
      <button className="new-chat" onClick={newChat} disabled={busy}><Icon name="plus" size={18} />New conversation<span className="key-hint">+</span></button>
      <div className="history-heading">YOUR CONVERSATIONS<span>{conversations.length.toString().padStart(2, "0")}</span></div>
      <nav className="history-list" aria-label="Saved conversations">
        {conversations.length === 0 && <p className="no-history">A fresh page.<br/>Your conversations will live here.</p>}
        {conversations.map((item) => <div className={`history-item ${item.id === activeId ? "active" : ""}`} key={item.id}>
          <button disabled={busy} onClick={() => { track("conversation_opened"); setActiveId(item.id); syncChatUrl(item.id); setIncludeWeb(item.messages.findLast((message) => message.role === "user")?.includeWeb ?? true); setSidebarOpen(false); setError(""); }} title={item.title}><Icon name="chat" size={16}/><span>{item.title}</span></button>
          <button className="delete-chat" aria-label={`Delete ${item.title}`} disabled={busy} onClick={() => { track("conversation_deleted"); if (cloudAvailable && auth?.token) void deleteCloudConversation(auth.token, item.id); cloudLoadedIds.current.delete(item.id); setPendingImport((prev) => prev.filter((entry) => entry.id !== item.id)); setConversations((items) => items.filter((entry) => entry.id !== item.id)); if (activeId === item.id) { setActiveId(null); syncChatUrl(null); setIncludeWeb(true); } }}><Icon name="trash" size={14}/></button>
        </div>)}
      </nav>
      <div className="sidebar-bottom">
        {cloudAvailable && pendingImport.length > 0 && <button className="clear-history" disabled={busy || importing} onClick={async () => { if (!auth?.token || importing) return; setImporting(true); const result = await importLocalConversations(auth.token, pendingImport); setImporting(false); if (result) { for (const entry of pendingImport) cloudLoadedIds.current.add(entry.id); setPendingImport([]); } else setError("Could not sync local chats to cloud. Please retry."); }}><Icon name="check" size={14}/>{importing ? "Syncing local chats..." : `Sync ${pendingImport.length} local ${pendingImport.length === 1 ? "chat" : "chats"} to cloud`}</button>}
        <div className="local-note"><Icon name="shield" size={16}/>{cloudAvailable ? <span>Synced to your account.<br/><small>Your chat history stays available across devices.</small></span> : <span>Just this browser.<br/><small>Your chat history stays on this device.</small></span>}</div>
        <button className="clear-history" disabled={busy || (!conversations.length && !storageError)} onClick={() => { if (!window.confirm(cloudAvailable ? "Delete all saved chats from your account and this browser?" : "Delete all saved chats from this browser?")) return; track("history_cleared"); if (cloudAvailable && auth?.token) { for (const entry of conversations) void deleteCloudConversation(auth.token, entry.id); } cloudLoadedIds.current.clear(); setPendingImport([]); try { localStorage.removeItem(historyKey); historyWritable.current = true; setConversations([]); setActiveId(null); syncChatUrl(null); setIncludeWeb(true); setStorageError(""); } catch { setStorageError("This browser blocked clearing saved chats. Please clear site data in your browser settings."); } }}><Icon name="trash" size={14}/>Clear history</button>
        {auth && <div className="account-card">
          <div className="account-meta">
            <Icon name="user" size={15}/>
            <div><strong>{auth.name || "Signed in"}</strong><small>{auth.email}</small></div>
          </div>
          <button className="sign-out" type="button" disabled={busy} onClick={signOut}><Icon name="logout" size={14}/>Sign out</button>
        </div>}
        <div className="demo-label"><span/>EXPLORATION MODE <b>POC</b></div>
      </div>
    </aside>

    <main className="main-panel">
      <header className="topbar"><div className="topbar-left"><button className="mobile-menu icon-button" aria-label="Open navigation" onClick={() => setSidebarOpen(true)}><Icon name="menu"/></button><span className="workspace-icon"><Icon name="book" size={16}/></span><span>Medical reading room</span><span className="topbar-divider">/</span><span className="muted">{messages.length ? "Conversation" : "New conversation"}</span></div><div className="topbar-actions"><ThemeToggle /><div className="model-pill"><span/>GPT-6 Luna</div></div></header>

      {storageError && <div className="global-warning" role="alert">{storageError}</div>}
      <div className={`chat-scroll ${messages.length ? "has-messages" : ""}`}>
        {!messages.length ? <div className="welcome">
          <div className="eyebrow"><span/>GROUNDED IN YOUR BOOKS</div>
          <h1>A question is a<br/>good place to <em>start.</em></h1>
          <p className="welcome-description">Make sense of the medicine you read.<br/>Explore concepts, connect ideas, and trace every answer<br className="desktop-break"/> back to its source.</p>
          <div className="welcome-rule"/>
          <div className="suggestion-heading">FOLLOW YOUR CURIOSITY</div>
          <div className="suggestions">{suggestions.map((item) => <button key={item.label} disabled={!ready || busy} onClick={() => { track("suggestion_clicked", item.label); setQuestion(item.question); textarea.current?.focus(); }}><span className="suggestion-icon"><Icon name={item.icon} size={20}/></span><strong>{item.label}</strong><span>{item.question}</span><Icon name="chevron" size={15}/></button>)}</div>
          <p className="grounding-note"><Icon name="check" size={14}/>Book-level citations. No guesswork disguised as a source.</p>
        </div> : <div className="message-list">{messages.map((message) => message.role === "user"
          ? <div className="user-message" key={message.id}><div className="user-label">YOU<span>{message.includeWeb ? "Books + web" : "Book only"}</span></div><p>{message.text}</p></div>
          : <Answer key={message.id} sections={message.sections} includeWeb={message.includeWeb} loading={message.status === "loading"} feedback={message.feedback} reason={message.feedbackReason} onFeedback={(value) => { if (activeId) void submitFeedback(activeId, message.id, message.includeWeb, value); }} onReason={(reason) => { if (activeId) void submitFeedback(activeId, message.id, message.includeWeb, "not_helpful", reason); }} onCitationClick={() => track("citation_clicked", message.includeWeb ? "web" : "books", message.includeWeb)}/>)}<div ref={bottom}/></div>}
      </div>

      <div className="composer-area">
        {error && <div className="request-error" role="alert">{error}<button aria-label="Dismiss message" onClick={() => setError("")}><Icon name="close" size={14}/></button></div>}
        <form className="composer" onSubmit={(event) => { event.preventDefault(); void send(); }}>
          <label className="sr-only" htmlFor="question">Your medical book question</label>
          <textarea ref={textarea} id="question" placeholder="What would you like to understand?" value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={2000} rows={2} disabled={busy} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void send(); } }}/>
          <div className="composer-toolbar"><div className="composer-tools"><span className="book-tool"><Icon name="book" size={15}/>Your books</span><span className="tool-separator"/><label className={`web-toggle ${useWeb ? "enabled" : ""}`}><input type="checkbox" checked={useWeb} disabled={busy || !webAvailable} onChange={(event) => { track("web_toggled", event.target.checked ? "on" : "off", event.target.checked); setIncludeWeb(event.target.checked); }}/><span className="toggle-track"/><Icon name="globe" size={15}/><span>Include web</span></label></div><div className="send-controls"><span className="character-count">{question.length > 1600 ? `${question.length}/2000` : ""}</span>{busy ? <button className="send-button stop-button" type="button" aria-label="Stop response" onClick={() => { track("query_stopped"); abort.current?.abort(); }}><Icon name="stop" size={17}/></button> : <button className="send-button" type="submit" disabled={!question.trim() || !ready} aria-label="Send question"><Icon name="arrow" size={20}/></button>}</div></div>
        </form>
        <p className="mode-help">{useWeb ? "Books + web is on. Switch off Include web for Book only. Web search costs extra and sends your question to a public-web service outside the Azure compliance boundary. Do not include patient details." : webAvailable ? "Book-only answers. Switch on Include web to add website findings before your book sources." : "Book-only answers. Web search is currently disabled by the administrator."}</p>
        <p className="disclaimer">For learning, not medical decisions. Sources may be incomplete or outdated. Don&apos;t enter identifiable patient information.</p>
      </div>
    </main>
  </div>;
}
