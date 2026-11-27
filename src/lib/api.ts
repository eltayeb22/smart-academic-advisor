import type {
  AuthMeResponse,
  AuthProvidersStatus,
  AuthResponse,
  ChatMessage,
  ChatResponse,
  ChatSessionDetail,
  ChatSessionSummary,
  CoursesListResponse,
  ExpectedCourseInput,
  HealthResponse,
  PortalPasteResponse,
  RepeatCourseInput,
  SimulateGPAResponse,
  StudentRecord,
} from "./types";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? "";

export const AUTH_TOKEN_STORAGE_KEY = "smart_academic_advisor_auth_token_v1";
export const GEMINI_KEY_STORAGE_KEY = "smart_academic_advisor_gemini_key_v1";

export function getStoredAuthToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function getStoredGeminiApiKey(): string {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(GEMINI_KEY_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

function buildHeaders(opts?: {
  json?: boolean;
  token?: string | null;
  includeAuth?: boolean;
  apiKey?: string | null;
  includeGeminiKey?: boolean;
}): Record<string, string> {
  const headers: Record<string, string> = {};
  if (opts?.json) {
    headers["Content-Type"] = "application/json";
  }
  if (opts?.includeAuth) {
    const resolvedToken = opts.token !== undefined ? opts.token : getStoredAuthToken();
    if (resolvedToken) {
      headers["Authorization"] = `Bearer ${resolvedToken}`;
    }
  }
  if (opts?.includeGeminiKey) {
    const resolvedKey = (opts.apiKey !== undefined ? opts.apiKey : getStoredGeminiApiKey())?.trim();
    if (resolvedKey) {
      headers["X-Gemini-Api-Key"] = resolvedKey;
    }
  }
  return headers;
}

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const errBody = await res.json();
      if (typeof errBody?.detail === "string") {
        message = errBody.detail;
      } else if (Array.isArray(errBody?.detail) && errBody.detail[0]?.msg) {
        message = errBody.detail[0].msg;
      }
    } catch {
      // ignore non-JSON body
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

// ── Health & Catalog ───────────────────────────────────────────────

export async function fetchHealth(): Promise<HealthResponse> {
  const res = await fetch(`${API_BASE}/api/health`, { cache: "no-store" });
  return handleResponse<HealthResponse>(res);
}

export async function fetchCourses(params?: {
  level?: number;
  search?: string;
  category?: string;
}): Promise<CoursesListResponse> {
  const qs = new URLSearchParams();
  if (params?.level) qs.set("level", String(params.level));
  if (params?.search) qs.set("search", params.search);
  if (params?.category) qs.set("category", params.category);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  const res = await fetch(`${API_BASE}/api/courses${suffix}`);
  return handleResponse<CoursesListResponse>(res);
}

// ── Authentication & OAuth ─────────────────────────────────────────

export function getOAuthStartUrl(provider: "google" | "github"): string {
  return `${API_BASE}/api/auth/oauth/${provider}/start`;
}

export async function registerUser(payload: {
  email: string;
  password: string;
  full_name: string;
  academic_year?: string;
  major?: string;
}): Promise<AuthResponse> {
  const res = await fetch(`${API_BASE}/api/auth/register`, {
    method: "POST",
    headers: buildHeaders({ json: true }),
    body: JSON.stringify(payload),
  });
  return handleResponse<AuthResponse>(res);
}

export async function loginUser(payload: {
  email: string;
  password: string;
}): Promise<AuthResponse> {
  const res = await fetch(`${API_BASE}/api/auth/login`, {
    method: "POST",
    headers: buildHeaders({ json: true }),
    body: JSON.stringify(payload),
  });
  return handleResponse<AuthResponse>(res);
}

export async function fetchMe(token?: string): Promise<AuthMeResponse> {
  const res = await fetch(`${API_BASE}/api/auth/me`, {
    cache: "no-store",
    headers: buildHeaders({ includeAuth: true, token }),
  });
  return handleResponse<AuthMeResponse>(res);
}

export async function fetchAuthProviders(): Promise<AuthProvidersStatus> {
  const res = await fetch(`${API_BASE}/api/auth/providers`, { cache: "no-store" });
  return handleResponse<AuthProvidersStatus>(res);
}

// ── Persisted Student Record ───────────────────────────────────────

export async function fetchUserRecord(token?: string): Promise<StudentRecord> {
  const res = await fetch(`${API_BASE}/api/user/record`, {
    cache: "no-store",
    headers: buildHeaders({ includeAuth: true, token }),
  });
  return handleResponse<StudentRecord>(res);
}

export async function saveUserRecord(
  record: StudentRecord,
  token?: string
): Promise<StudentRecord> {
  const res = await fetch(`${API_BASE}/api/user/record`, {
    method: "PUT",
    headers: buildHeaders({ json: true, includeAuth: true, token }),
    body: JSON.stringify(record),
  });
  return handleResponse<StudentRecord>(res);
}

// ── Chat Sessions ──────────────────────────────────────────────────

export async function listChatSessions(token?: string): Promise<ChatSessionSummary[]> {
  const res = await fetch(`${API_BASE}/api/chats`, {
    cache: "no-store",
    headers: buildHeaders({ includeAuth: true, token }),
  });
  const data = await handleResponse<ChatSessionSummary[] | { sessions: ChatSessionSummary[] }>(res);
  return Array.isArray(data) ? data : data.sessions ?? [];
}

export async function createChatSession(
  title?: string,
  token?: string
): Promise<ChatSessionSummary> {
  const res = await fetch(`${API_BASE}/api/chats`, {
    method: "POST",
    headers: buildHeaders({ json: true, includeAuth: true, token }),
    body: JSON.stringify(title ? { title } : {}),
  });
  return handleResponse<ChatSessionSummary>(res);
}

export async function fetchChatSession(
  sessionId: string,
  token?: string
): Promise<ChatSessionDetail> {
  const res = await fetch(`${API_BASE}/api/chats/${encodeURIComponent(sessionId)}`, {
    cache: "no-store",
    headers: buildHeaders({ includeAuth: true, token }),
  });
  return handleResponse<ChatSessionDetail>(res);
}

export async function deleteChatSession(
  sessionId: string,
  token?: string
): Promise<{ deleted?: boolean; status?: string }> {
  const res = await fetch(`${API_BASE}/api/chats/${encodeURIComponent(sessionId)}`, {
    method: "DELETE",
    headers: buildHeaders({ includeAuth: true, token }),
  });
  return handleResponse<{ deleted?: boolean; status?: string }>(res);
}

// ── Academic Tools & AI ────────────────────────────────────────────

export async function simulateGpa(payload: {
  student_record: StudentRecord;
  new_courses: ExpectedCourseInput[];
  repeat_courses: RepeatCourseInput[];
}): Promise<SimulateGPAResponse> {
  const res = await fetch(`${API_BASE}/api/simulate-gpa`, {
    method: "POST",
    headers: buildHeaders({ json: true }),
    body: JSON.stringify(payload),
  });
  return handleResponse<SimulateGPAResponse>(res);
}

export async function parsePortalText(rawText: string): Promise<PortalPasteResponse> {
  const res = await fetch(`${API_BASE}/api/parse-portal-text`, {
    method: "POST",
    headers: buildHeaders({ json: true }),
    body: JSON.stringify({ raw_text: rawText }),
  });
  return handleResponse<PortalPasteResponse>(res);
}

export async function parseTranscriptFile(
  file: File,
  apiKey?: string
): Promise<StudentRecord> {
  const formData = new FormData();
  formData.append("file", file);
  const res = await fetch(`${API_BASE}/api/parse-transcript`, {
    method: "POST",
    headers: buildHeaders({
      includeAuth: true,
      includeGeminiKey: true,
      apiKey,
    }),
    body: formData,
  });
  return handleResponse<StudentRecord>(res);
}

export async function sendChatMessage(payload: {
  message: string;
  student_record: StudentRecord;
  history: ChatMessage[];
  session_id?: string | null;
  apiKey?: string;
  token?: string | null;
}): Promise<ChatResponse> {
  const body: Record<string, unknown> = {
    message: payload.message,
    student_record: payload.student_record,
    history: payload.history.map((m) => ({ role: m.role, content: m.content })),
  };
  if (payload.session_id) {
    body.session_id = payload.session_id;
  }

  const res = await fetch(`${API_BASE}/api/chat`, {
    method: "POST",
    headers: buildHeaders({
      json: true,
      includeAuth: true,
      token: payload.token,
      includeGeminiKey: true,
      apiKey: payload.apiKey,
    }),
    body: JSON.stringify(body),
  });
  return handleResponse<ChatResponse>(res);
}
