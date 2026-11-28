"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  AUTH_TOKEN_STORAGE_KEY,
  GEMINI_KEY_STORAGE_KEY,
  fetchCourses,
  fetchHealth,
  fetchMe,
  fetchUserRecord,
  saveUserRecord,
} from "@/lib/api";
import { useLanguage } from "@/context/LanguageContext";
import { createEmptyStudentRecord, recalculateStudentRecord } from "@/lib/grading";
import type { AuthUser, CourseItem, HealthResponse, StudentRecord } from "@/lib/types";

const STORAGE_KEY = "smart_academic_advisor_student_v1";
const DEFAULT_ACADEMIC_YEAR = "2026/2027";

export type SyncStatus = "idle" | "saving" | "saved" | "error";

interface StudentContextValue {
  student: StudentRecord;
  setStudent: (next: StudentRecord) => void;
  updateProfile: (patch: Partial<StudentRecord>) => void;
  courses: CourseItem[];
  health: HealthResponse | null;
  apiError: string | null;
  loadingMeta: boolean;
  // Auth & persistence
  authToken: string | null;
  user: AuthUser | null;
  authLoading: boolean;
  syncStatus: SyncStatus;
  loginWithToken: (token: string) => Promise<void>;
  logout: () => void;
  // BYOK Gemini API key
  geminiApiKey: string;
  setGeminiApiKey: (key: string) => void;
}

const StudentContext = createContext<StudentContextValue | null>(null);

function normalizeStudentRecord(raw: Partial<StudentRecord>): StudentRecord {
  const base = createEmptyStudentRecord();
  const merged: StudentRecord = {
    ...base,
    ...raw,
    academic_year: raw.academic_year || DEFAULT_ACADEMIC_YEAR,
    completed_courses: Array.isArray(raw.completed_courses) ? raw.completed_courses : [],
    registered_courses: Array.isArray(raw.registered_courses) ? raw.registered_courses : [],
  };
  return recalculateStudentRecord(merged);
}

export function StudentProvider({ children }: { children: React.ReactNode }) {
  const { lang } = useLanguage();
  const [student, setStudentState] = useState<StudentRecord>(() =>
    normalizeStudentRecord(createEmptyStudentRecord())
  );
  const [hydrated, setHydrated] = useState(false);
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [loadingMeta, setLoadingMeta] = useState(true);

  const [authToken, setAuthToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("idle");
  const [geminiApiKey, setGeminiApiKeyState] = useState<string>("");

  const skipNextServerSyncRef = useRef(false);
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const hydrateFromServer = useCallback(async (token: string) => {
    setAuthLoading(true);
    try {
      const me = await fetchMe(token);
      setUser(me.user);

      let serverRecord: StudentRecord | null = null;
      try {
        serverRecord = await fetchUserRecord(token);
      } catch {
        serverRecord = me.student_record ?? null;
      }

      if (serverRecord) {
        let guestRecord: Partial<StudentRecord> | null = null;
        try {
          const rawGuest = window.localStorage.getItem(STORAGE_KEY);
          if (rawGuest) {
            guestRecord = JSON.parse(rawGuest) as Partial<StudentRecord>;
          }
        } catch {
          guestRecord = null;
        }

        const serverEmpty =
          serverRecord.completed_courses.length === 0 &&
          serverRecord.registered_courses.length === 0;
        const guestHasCourses =
          Boolean(guestRecord) &&
          ((guestRecord?.completed_courses?.length ?? 0) > 0 ||
            (guestRecord?.registered_courses?.length ?? 0) > 0);

        const mergedSource =
          serverEmpty && guestHasCourses && guestRecord
            ? {
                ...serverRecord,
                student_id: serverRecord.student_id || guestRecord.student_id || "",
                student_name:
                  serverRecord.student_name && serverRecord.student_name !== "Student"
                    ? serverRecord.student_name
                    : guestRecord.student_name || me.user.full_name || "طالب جديد",
                major: serverRecord.major || guestRecord.major || me.user.major || "Data Sciences & Analytics",
                academic_year:
                  serverRecord.academic_year || guestRecord.academic_year || me.user.academic_year || DEFAULT_ACADEMIC_YEAR,
                completed_courses: guestRecord.completed_courses ?? [],
                registered_courses: guestRecord.registered_courses ?? [],
              }
            : {
                ...serverRecord,
                student_name: serverRecord.student_name || me.user.full_name || "طالب جديد",
                academic_year:
                  serverRecord.academic_year || me.user.academic_year || DEFAULT_ACADEMIC_YEAR,
              };

        const normalized = normalizeStudentRecord(mergedSource);
        // Only skip server sync if we didn't just migrate guest courses onto an empty account
        skipNextServerSyncRef.current = !(serverEmpty && guestHasCourses);
        setStudentState(normalized);
        try {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
        } catch {
          // ignore storage quota errors
        }
      }
      setSyncStatus("saved");
    } catch {
      // Invalid or expired token
      setAuthToken(null);
      setUser(null);
      setSyncStatus("idle");
      try {
        window.localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
      } catch {
        // ignore storage errors
      }
    } finally {
      setAuthLoading(false);
    }
  }, []);

  // Initial localStorage hydration (guest record + API key + auth token)
  useEffect(() => {
    try {
      const rawStudent = window.localStorage.getItem(STORAGE_KEY);
      if (rawStudent) {
        const parsed = JSON.parse(rawStudent) as Partial<StudentRecord>;
        setStudentState(normalizeStudentRecord(parsed));
      }
    } catch {
      // ignore corrupt storage
    }

    try {
      const savedKey = window.localStorage.getItem(GEMINI_KEY_STORAGE_KEY);
      if (savedKey) {
        setGeminiApiKeyState(savedKey);
      }
    } catch {
      // ignore storage errors
    }

    let storedToken: string | null = null;
    try {
      storedToken = window.localStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
    } catch {
      storedToken = null;
    }

    setHydrated(true);

    if (storedToken) {
      setAuthToken(storedToken);
      void hydrateFromServer(storedToken);
    } else {
      setAuthLoading(false);
    }
  }, [hydrateFromServer]);

  // Persist student record to localStorage + auto-sync to PUT /api/user/record when authenticated
  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(student));
    } catch {
      // ignore storage quota errors
    }

    if (!authToken) return;
    if (skipNextServerSyncRef.current) {
      skipNextServerSyncRef.current = false;
      return;
    }

    if (syncTimerRef.current) {
      clearTimeout(syncTimerRef.current);
    }

    setSyncStatus("saving");
    syncTimerRef.current = setTimeout(() => {
      saveUserRecord({ ...student, preferred_language: lang }, authToken)
        .then(() => {
          setSyncStatus("saved");
        })
        .catch(() => {
          setSyncStatus("error");
        });
    }, 450);

    return () => {
      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current);
      }
    };
  }, [student, hydrated, authToken, lang]);

  // Fetch backend health and course catalog metadata
  useEffect(() => {
    let active = true;
    Promise.all([fetchHealth(), fetchCourses()])
      .then(([h, c]) => {
        if (!active) return;
        setHealth(h);
        setCourses(c.courses);
        setApiError(null);
      })
      .catch((err) => {
        if (!active) return;
        setApiError(err instanceof Error ? err.message : "Failed to connect to backend");
      })
      .finally(() => {
        if (active) setLoadingMeta(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const loginWithToken = useCallback(
    async (token: string) => {
      const cleaned = token.trim();
      if (!cleaned) return;
      try {
        window.localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, cleaned);
      } catch {
        // ignore storage errors
      }
      setAuthToken(cleaned);
      await hydrateFromServer(cleaned);
    },
    [hydrateFromServer]
  );

  const logout = useCallback(() => {
    if (syncTimerRef.current) {
      clearTimeout(syncTimerRef.current);
    }
    try {
      window.localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
    setAuthToken(null);
    setUser(null);
    setSyncStatus("idle");
  }, []);

  const setGeminiApiKey = useCallback((key: string) => {
    const trimmed = key.trim();
    setGeminiApiKeyState(trimmed);
    try {
      if (trimmed) {
        window.localStorage.setItem(GEMINI_KEY_STORAGE_KEY, trimmed);
      } else {
        window.localStorage.removeItem(GEMINI_KEY_STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const setStudent = useCallback((next: StudentRecord) => {
    setStudentState(normalizeStudentRecord(next));
  }, []);

  const updateProfile = useCallback((patch: Partial<StudentRecord>) => {
    setStudentState((prev) => normalizeStudentRecord({ ...prev, ...patch }));
  }, []);

  return (
    <StudentContext.Provider
      value={{
        student,
        setStudent,
        updateProfile,
        courses,
        health,
        apiError,
        loadingMeta,
        authToken,
        user,
        authLoading,
        syncStatus,
        loginWithToken,
        logout,
        geminiApiKey,
        setGeminiApiKey,
      }}
    >
      {children}
    </StudentContext.Provider>
  );
}

export function useStudent() {
  const ctx = useContext(StudentContext);
  if (!ctx) {
    throw new Error("useStudent must be used inside StudentProvider");
  }
  return ctx;
}
