"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  MessageSquare,
  PanelLeft,
  Plus,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import { useStudent } from "@/context/StudentContext";
import {
  deleteChatSession,
  fetchChatSession,
  listChatSessions,
  sendChatMessage,
} from "@/lib/api";
import type { ChatMessage, ChatSessionSummary } from "@/lib/types";

const GUEST_SESSIONS_KEY = "smart_academic_advisor_guest_sessions_v1";

interface GuestChatSession extends ChatSessionSummary {
  messages: ChatMessage[];
}

function makeGuestId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `guest_${crypto.randomUUID()}`;
  }
  return `guest_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function deriveTitle(text: string): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (cleaned.length <= 52) return cleaned;
  return `${cleaned.slice(0, 52)}...`;
}

function readGuestSessions(): GuestChatSession[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(GUEST_SESSIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as GuestChatSession[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeGuestSessions(sessions: GuestChatSession[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(GUEST_SESSIONS_KEY, JSON.stringify(sessions.slice(0, 30)));
  } catch {
    // ignore storage quota errors
  }
}

export default function AdvisorPage() {
  const { lang, dir, t } = useLanguage();
  const { student, health, authToken, user, authLoading, geminiApiKey, setGeminiApiKey } =
    useStudent();

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  // Chat sessions & active conversation
  const [sessions, setSessions] = useState<ChatSessionSummary[]>([]);
  const [guestSessions, setGuestSessions] = useState<GuestChatSession[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionDetailLoading, setSessionDetailLoading] = useState(false);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  // Composer state
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Gemini API Key panel state
  const [keyPanelOpen, setKeyPanelOpen] = useState(false);
  const [keyDraft, setKeyDraft] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [keyFeedback, setKeyFeedback] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const isAr = lang === "ar";
  const PromptArrow = dir === "rtl" ? ArrowLeft : ArrowRight;

  // Keep API key draft synced when context loads
  useEffect(() => {
    setKeyDraft(geminiApiKey);
  }, [geminiApiKey]);

  // Load sessions from DB (when logged in) or localStorage (when guest)
  const refreshSessions = useCallback(async () => {
    if (authToken) {
      setSessionsLoading(true);
      try {
        const list = await listChatSessions(authToken);
        setSessions(list);
      } catch {
        // Keep current sessions list on transient error
      } finally {
        setSessionsLoading(false);
      }
    } else {
      const local = readGuestSessions();
      setGuestSessions(local);
      setSessions(
        local.map(({ id, title, created_at, updated_at, messages: msgs }) => ({
          id,
          title,
          created_at,
          updated_at,
          message_count: msgs.length,
        }))
      );
    }
  }, [authToken]);

  useEffect(() => {
    if (authLoading) return;
    void refreshSessions();
  }, [authLoading, refreshSessions]);

  // Auto-scroll stream to latest message
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  // Auto-resize textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [input]);

  const handleNewChat = () => {
    setActiveSessionId(null);
    setMessages([]);
    setError(null);
    setMobileSidebarOpen(false);
    textareaRef.current?.focus();
  };

  const handleSelectSession = async (sessionId: string) => {
    if (sessionId === activeSessionId && messages.length > 0) {
      setMobileSidebarOpen(false);
      return;
    }
    setError(null);
    setMobileSidebarOpen(false);

    if (authToken) {
      setSessionDetailLoading(true);
      try {
        const detail = await fetchChatSession(sessionId, authToken);
        setActiveSessionId(detail.session.id);
        setMessages(
          detail.messages.map((m) => ({
            role: m.role,
            content: m.content,
            modelUsed: m.model_used ?? undefined,
          }))
        );
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : isAr
              ? "تعذّر تحميل المحادثة."
              : "Failed to load conversation."
        );
      } finally {
        setSessionDetailLoading(false);
      }
    } else {
      const found = guestSessions.find((s) => s.id === sessionId);
      if (found) {
        setActiveSessionId(found.id);
        setMessages(found.messages);
      }
    }
  };

  const handleDeleteSession = async (
    e: React.MouseEvent,
    sessionId: string
  ) => {
    e.stopPropagation();
    setError(null);

    if (authToken) {
      try {
        await deleteChatSession(sessionId, authToken);
        setSessions((prev) => prev.filter((s) => s.id !== sessionId));
        if (activeSessionId === sessionId) {
          setActiveSessionId(null);
          setMessages([]);
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : isAr
              ? "تعذّر حذف المحادثة."
              : "Failed to delete conversation."
        );
      }
    } else {
      const updated = guestSessions.filter((s) => s.id !== sessionId);
      setGuestSessions(updated);
      writeGuestSessions(updated);
      setSessions(
        updated.map(({ id, title, created_at, updated_at, messages: msgs }) => ({
          id,
          title,
          created_at,
          updated_at,
          message_count: msgs.length,
        }))
      );
      if (activeSessionId === sessionId) {
        setActiveSessionId(null);
        setMessages([]);
      }
    }
  };

  const persistGuestTurn = (
    currentSessionId: string | null,
    nextMessages: ChatMessage[],
    firstPrompt: string
  ): string => {
    const now = new Date().toISOString();
    const existingList = readGuestSessions();
    let targetId = currentSessionId;
    let updatedList: GuestChatSession[];

    if (targetId && existingList.some((s) => s.id === targetId)) {
      updatedList = existingList.map((s) =>
        s.id === targetId
          ? {
              ...s,
              updated_at: now,
              message_count: nextMessages.length,
              messages: nextMessages,
            }
          : s
      );
      // Move updated session to top
      const target = updatedList.find((s) => s.id === targetId);
      if (target) {
        updatedList = [target, ...updatedList.filter((s) => s.id !== targetId)];
      }
    } else {
      targetId = makeGuestId();
      const created: GuestChatSession = {
        id: targetId,
        title: deriveTitle(firstPrompt),
        created_at: now,
        updated_at: now,
        message_count: nextMessages.length,
        messages: nextMessages,
      };
      updatedList = [created, ...existingList];
    }

    setGuestSessions(updatedList);
    writeGuestSessions(updatedList);
    setSessions(
      updatedList.map(({ id, title, created_at, updated_at, messages: msgs }) => ({
        id,
        title,
        created_at,
        updated_at,
        message_count: msgs.length,
      }))
    );
    return targetId;
  };

  const handleSend = async (override?: string) => {
    const query = (override ?? input).trim();
    if (!query || sending) return;

    const historySnapshot = messages.slice(-12);
    const userTurn: ChatMessage = { role: "user", content: query };
    const optimisticMessages = [...messages, userTurn];

    setMessages(optimisticMessages);
    setInput("");
    setError(null);
    setSending(true);

    try {
      const res = await sendChatMessage({
        message: query,
        student_record: student,
        history: historySnapshot,
        session_id: authToken ? activeSessionId : undefined,
        apiKey: geminiApiKey || undefined,
        token: authToken,
      });

      const assistantTurn: ChatMessage = {
        role: "assistant",
        content: res.response,
        modelUsed: res.model_used,
      };
      const completedMessages = [...optimisticMessages, assistantTurn];
      setMessages(completedMessages);

      if (authToken) {
        if (res.session_id) {
          setActiveSessionId(res.session_id);
        }
        void refreshSessions();
      } else {
        const guestId = persistGuestTurn(activeSessionId, completedMessages, query);
        setActiveSessionId(guestId);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.advisor.errorGeneric;
      setError(msg);
      const errorTurn: ChatMessage = {
        role: "assistant",
        content: isAr ? `تعذّر إتمام الطلب حالياً: ${msg}` : `Request could not be completed: ${msg}`,
      };
      setMessages((prev) => [...prev, errorTurn]);
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  const handleSaveApiKey = (e: React.FormEvent) => {
    e.preventDefault();
    setGeminiApiKey(keyDraft);
    setKeyFeedback(
      keyDraft.trim()
        ? isAr
          ? "تم حفظ مفتاح Gemini API في متصفحك."
          : "Gemini API key saved in your browser."
        : isAr
          ? "تم مسح المفتاح الشخصي. سيتم استخدام مفتاح الخادم."
          : "Personal key cleared. Falling back to server key."
    );
  };

  const handleClearApiKey = () => {
    setKeyDraft("");
    setGeminiApiKey("");
    setKeyFeedback(
      isAr
        ? "تم مسح المفتاح الشخصي. سيتم استخدام مفتاح الخادم."
        : "Personal key cleared. Falling back to server key."
    );
  };

  const regHours = student.registered_courses.reduce((s, r) => s + r.credit_hours, 0);
  const usingPersonalKey = Boolean(geminiApiKey.trim());
  const keyStatusText = usingPersonalKey
    ? isAr
      ? "يستخدم مفتاحك الشخصي"
      : "Using your API key"
    : isAr
      ? "يستخدم مفتاح الخادم"
      : "Using server key";

  const sidebarContent = (
    <div className="flex h-full flex-col bg-paper">
      {/* Sidebar Top: New Chat */}
      <div className="flex items-center justify-between gap-2 border-b border-rule px-3 py-3">
        <button
          type="button"
          onClick={handleNewChat}
          className="flex flex-1 items-center justify-center gap-2 border border-rule bg-surface px-3 py-2 text-xs font-semibold text-ink transition-colors hover:border-ink"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{t.advisor.newChat}</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileSidebarOpen(false)}
          className="p-2 text-muted hover:text-ink lg:hidden"
          aria-label={t.common.close}
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Section Label */}
      <div className="flex items-center justify-between border-b border-rule px-4 py-2.5">
        <span className="text-[11px] font-bold text-muted">{t.advisor.historyTitle}</span>
        {sessionsLoading && <Loader2 className="h-3 w-3 animate-spin text-muted" />}
      </div>

      {/* Sessions List */}
      <div className="flex-1 overflow-y-auto">
        {sessions.length === 0 ? (
          <div className="px-4 py-8 text-xs leading-6 text-muted">
            {t.advisor.noSessions}
          </div>
        ) : (
          <ul className="divide-y divide-rule">
            {sessions.map((session) => {
              const active = session.id === activeSessionId;
              return (
                <li key={session.id}>
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => void handleSelectSession(session.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        void handleSelectSession(session.id);
                      }
                    }}
                    className={`group flex cursor-pointer items-start justify-between gap-2 px-4 py-3 text-start transition-colors ${
                      active
                        ? "border-s-2 border-s-ink bg-surface text-ink"
                        : "text-muted hover:bg-surface/70 hover:text-ink"
                    }`}
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-2">
                      <MessageSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted" />
                      <div className="min-w-0 flex-1">
                        <p
                          className={`truncate text-xs ${
                            active ? "font-bold text-ink" : "font-medium"
                          }`}
                          title={session.title}
                        >
                          {session.title}
                        </p>
                        {typeof session.message_count === "number" && (
                          <p className="mt-0.5 font-mono text-[10px] text-muted">
                            {session.message_count}{" "}
                            {isAr ? "رسالة" : session.message_count === 1 ? "msg" : "msgs"}
                          </p>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => void handleDeleteSession(e, session.id)}
                      className="shrink-0 p-1 text-muted opacity-70 transition-colors hover:text-danger group-hover:opacity-100"
                      aria-label={t.advisor.deleteSession}
                      title={t.advisor.deleteSession}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Sidebar Footer: Guest Sign-in Note or Account Info */}
      <div className="border-t border-rule px-4 py-3 text-xs">
        {user ? (
          <div className="flex items-center justify-between gap-2">
            <span className="truncate font-medium text-ink" title={user.email}>
              {user.full_name || user.email}
            </span>
            <span className="shrink-0 font-mono text-[10px] text-muted">
              {isAr ? "محفوظ بالسحابة" : "Synced"}
            </span>
          </div>
        ) : (
          <p className="leading-5 text-muted">
            {isAr
              ? "محادثات الضيف محفوظة محلياً فقط. "
              : "Guest chats are stored locally only. "}
            <Link
              href="/login"
              className="font-semibold text-cobalt underline underline-offset-4 hover:text-ink"
            >
              {t.advisor.signInLink}
            </Link>{" "}
            {isAr
              ? "لحفظ محادثاتك بشكل دائم عبر الأجهزة."
              : "to save chats permanently across devices."}
          </p>
        )}
      </div>
    </div>
  );

  return (
    <main className="relative flex h-[calc(100vh-4.0625rem)] min-h-[560px] w-full overflow-hidden bg-surface text-ink">
      {/* Desktop Collapsible Sidebar */}
      {sidebarOpen && (
        <aside className="hidden h-full w-72 shrink-0 border-e border-rule lg:block">
          {sidebarContent}
        </aside>
      )}

      {/* Mobile Slide-Over Sidebar */}
      {mobileSidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <aside className="h-full w-72 max-w-[85vw] border-e border-rule bg-paper">
            {sidebarContent}
          </aside>
          <button
            type="button"
            aria-label={t.common.close}
            onClick={() => setMobileSidebarOpen(false)}
            className="flex-1 bg-ink/20"
          />
        </div>
      )}

      {/* Main Chat Workspace */}
      <section className="flex min-w-0 flex-1 flex-col bg-surface">
        {/* Top Thin Utility Bar */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-rule bg-surface px-4 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            {/* Desktop Sidebar Toggle */}
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              className="hidden items-center gap-1.5 border border-rule bg-surface px-2.5 py-1.5 text-xs font-medium text-ink transition-colors hover:border-ink lg:inline-flex"
              aria-label={t.advisor.toggleSidebar}
              title={t.advisor.toggleSidebar}
            >
              <PanelLeft className="h-3.5 w-3.5" />
            </button>

            {/* Mobile Sidebar Toggle */}
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              className="inline-flex items-center gap-1.5 border border-rule bg-surface px-2.5 py-1.5 text-xs font-medium text-ink transition-colors hover:border-ink lg:hidden"
              aria-label={t.advisor.toggleSidebar}
            >
              <PanelLeft className="h-3.5 w-3.5" />
              <span>{t.advisor.toggleSidebar}</span>
            </button>

            {/* Student Summary */}
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-muted">
              <span className="font-mono text-ink tabular-nums">
                {student.total_completed_credits} {t.common.credits}
              </span>
              <span className="text-rule">/</span>
              <span className="font-mono text-ink tabular-nums">
                {student.completed_courses.length > 0
                  ? `${t.advisor.gpaLabel} ${student.current_gpa.toFixed(4)}`
                  : isAr
                    ? "دون درجات"
                    : "No GPA yet"}
              </span>
              {regHours > 0 && (
                <>
                  <span className="hidden text-rule sm:inline">/</span>
                  <span className="hidden font-mono text-ink tabular-nums sm:inline">
                    {regHours} {isAr ? "مسجلة" : "reg"}
                  </span>
                </>
              )}
              <Link
                href="/transcript"
                className="font-semibold text-cobalt hover:underline"
              >
                {isAr ? "تعديل السجل" : "Edit transcript"}
              </Link>
            </div>
          </div>

          {/* Gemini API Key Toggle */}
          <div className="flex items-center gap-3">
            <span
              className={`hidden text-[11px] sm:inline ${
                usingPersonalKey ? "font-semibold text-cobalt" : "text-muted"
              }`}
            >
              {keyStatusText}
            </span>
            <button
              type="button"
              onClick={() => {
                setKeyPanelOpen((v) => !v);
                setKeyFeedback(null);
              }}
              className={`inline-flex items-center gap-1.5 border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                keyPanelOpen || usingPersonalKey
                  ? "border-cobalt bg-surface text-cobalt"
                  : "border-rule bg-surface text-ink hover:border-ink"
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>{t.advisor.apiKeyLabel}</span>
            </button>
          </div>
        </div>

        {/* Collapsible BYOK Gemini API Key Drawer */}
        {keyPanelOpen && (
          <div className="shrink-0 border-b border-rule bg-paper px-4 py-3.5 sm:px-6">
            <form
              onSubmit={handleSaveApiKey}
              className="mx-auto flex max-w-3xl flex-col gap-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-ink">{t.advisor.apiKeyLabel}</span>
                  <span className="text-rule">|</span>
                  <span
                    className={
                      usingPersonalKey ? "font-semibold text-cobalt" : "text-muted"
                    }
                  >
                    {keyStatusText}
                  </span>
                </div>
                <a
                  href="https://aistudio.google.com/apikey"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-cobalt hover:underline"
                >
                  <span>
                    {isAr
                      ? "احصل على مفتاح من aistudio.google.com"
                      : "Get a key at aistudio.google.com"}
                  </span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                <div className="relative flex-1">
                  <input
                    type={showKey ? "text" : "password"}
                    value={keyDraft}
                    onChange={(e) => setKeyDraft(e.target.value)}
                    placeholder={t.advisor.apiKeyPlaceholder}
                    dir="ltr"
                    className="w-full border border-rule bg-surface px-3 py-2 pe-9 font-mono text-xs text-ink placeholder:text-muted focus:border-ink focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((v) => !v)}
                    className="absolute inset-y-0 end-0 flex items-center px-2.5 text-muted hover:text-ink"
                    aria-label={showKey ? (isAr ? "إخفاء" : "Hide") : isAr ? "إظهار" : "Show"}
                  >
                    {showKey ? (
                      <EyeOff className="h-3.5 w-3.5" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    className="bg-ink px-4 py-2 text-xs font-semibold text-on-ink transition-colors hover:bg-ink/90"
                  >
                    {t.advisor.apiKeySave}
                  </button>
                  {usingPersonalKey && (
                    <button
                      type="button"
                      onClick={handleClearApiKey}
                      className="border border-rule bg-surface px-3 py-2 text-xs font-semibold text-ink transition-colors hover:border-ink"
                    >
                      {t.advisor.apiKeyClear}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setKeyPanelOpen(false)}
                    className="border border-rule bg-surface px-3 py-2 text-xs font-medium text-muted transition-colors hover:border-ink hover:text-ink"
                  >
                    {t.common.close}
                  </button>
                </div>
              </div>

              <p className="text-[11px] leading-5 text-muted">
                {keyFeedback ||
                  (isAr
                    ? "يُحفظ المفتاح محلياً في متصفحك فقط ويُرسل مباشرة عبر الترويسة X-Gemini-Api-Key دون تخزينه على الخادم."
                    : "Stored only in your browser and sent directly via the X-Gemini-Api-Key header without server storage.")}
              </p>
            </form>
          </div>
        )}

        {/* Centered Chat Message Stream */}
        <div className="flex-1 overflow-y-auto">
          <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col px-4 sm:px-6">
            {sessionDetailLoading ? (
              <div className="flex flex-1 items-center justify-center gap-2 text-sm text-muted">
                <Loader2 className="h-4 w-4 animate-spin text-ink" />
                <span>{t.common.loading}</span>
              </div>
            ) : messages.length === 0 ? (
              /* Clean Centered Empty State */
              <div className="flex flex-1 flex-col justify-center py-10">
                <div className="mb-8">
                  <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
                    {t.advisor.welcomeTitle}
                  </h1>
                  <p className="mt-2.5 max-w-2xl text-sm leading-7 text-muted">
                    {t.advisor.welcomeSubtitle}
                  </p>
                </div>

                {/* 4 Clean Clickable Prompt Rows (ZERO pills/chips) */}
                <div className="divide-y divide-rule border-y border-rule">
                  {t.advisor.starterPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      disabled={sending}
                      onClick={() => void handleSend(prompt)}
                      className="flex w-full items-center justify-between gap-4 py-3.5 text-start text-sm text-ink transition-colors hover:bg-paper hover:px-2 disabled:opacity-50"
                    >
                      <span className="leading-6">{prompt}</span>
                      <PromptArrow className="h-4 w-4 shrink-0 text-muted" />
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              /* Active Message Thread */
              <div className="flex flex-1 flex-col gap-6 py-6 sm:py-8">
                {messages.map((msg, idx) =>
                  msg.role === "user" ? (
                    <div key={idx} className="flex justify-end">
                      <article className="max-w-[85%] rounded-xl border border-rule bg-paper px-4 py-3 text-ink sm:max-w-[78%]">
                        <div className="mb-1 text-[11px] font-bold text-muted">
                          {user?.full_name || student.student_name || (isAr ? "الطالب" : "Student")}
                        </div>
                        <p className="whitespace-pre-wrap text-sm leading-7 text-ink">
                          {msg.content}
                        </p>
                      </article>
                    </div>
                  ) : (
                    <article
                      key={idx}
                      className="border-t border-rule pt-5 first:border-t-0 first:pt-0"
                    >
                      <div className="mb-2 flex items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-ink">{t.common.brand}</span>
                        {msg.modelUsed && (
                          <span className="font-mono text-[11px] text-muted">
                            {msg.modelUsed}
                          </span>
                        )}
                      </div>
                      <div className="space-y-3 text-sm leading-7 text-ink/90 [&_strong]:font-bold [&_strong]:text-ink [&_ul]:list-disc [&_ul]:ps-5 [&_ol]:list-decimal [&_ol]:ps-5 [&_li]:my-1 [&_h1]:text-lg [&_h1]:font-bold [&_h1]:text-ink [&_h2]:text-base [&_h2]:font-bold [&_h2]:text-ink [&_h3]:text-sm [&_h3]:font-bold [&_h3]:text-ink [&_blockquote]:border-s-2 [&_blockquote]:border-rule [&_blockquote]:ps-3 [&_blockquote]:text-muted [&_a]:text-cobalt [&_a]:underline [&_code]:bg-paper [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-xs [&_code]:text-ink [&_pre]:overflow-x-auto [&_pre]:border [&_pre]:border-rule [&_pre]:bg-paper [&_pre]:p-3 [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_table]:my-3 [&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:border-rule [&_th]:bg-paper [&_th]:px-3 [&_th]:py-2 [&_th]:text-start [&_th]:text-xs [&_th]:font-bold [&_td]:border [&_td]:border-rule [&_td]:px-3 [&_td]:py-2 [&_td]:text-start [&_td]:text-xs">
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>
                          {msg.content}
                        </ReactMarkdown>
                      </div>
                    </article>
                  )
                )}

                {sending && (
                  <div role="status" aria-live="polite" className="flex items-center gap-2.5 border-t border-rule pt-5 text-sm text-muted">
                    <Loader2 className="h-4 w-4 animate-spin text-ink" />
                    <span>{t.advisor.sending}</span>
                  </div>
                )}

                <div ref={bottomRef} />
              </div>
            )}
          </div>
        </div>

        {/* Pinned Bottom Gemini-Style Composer */}
        <div className="shrink-0 border-t border-rule bg-surface px-4 py-3 sm:px-6 sm:py-4">
          <div className="mx-auto w-full max-w-3xl">
            {error && (
              <p role="alert" aria-live="assertive" className="mb-2 text-xs text-danger">
                {error}
              </p>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSend();
              }}
              aria-busy={sending}
              className="flex items-end gap-2 rounded-xl border border-rule bg-paper p-2 transition-colors focus-within:border-ink focus-within:bg-surface"
            >
              <textarea
                ref={textareaRef}
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={t.advisor.inputPlaceholder}
                disabled={sending}
                className="max-h-44 min-h-[40px] flex-1 resize-none bg-transparent px-2.5 py-2 text-sm leading-6 text-ink placeholder:text-muted focus:outline-none disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={sending || !input.trim()}
                aria-busy={sending}
                className="inline-flex h-10 shrink-0 items-center gap-1.5 bg-ink px-4 text-xs font-semibold text-on-ink transition-colors hover:bg-ink/90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {sending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                <span>{t.advisor.send}</span>
              </button>
            </form>

            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
              <span>
                {isAr
                  ? "الحسابات الأكاديمية تُنفَّذ بأدوات برمجية حتمية وفق لائحة الساعات المعتمدة."
                  : "Academic calculations run through deterministic tools grounded in the official bylaws."}
              </span>
              <span className="font-mono">
                {usingPersonalKey
                  ? isAr
                    ? "مفتاحك الشخصي"
                    : "Personal key"
                  : health?.default_chat_model || (isAr ? "مفتاح الخادم" : "Server key")}
              </span>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
