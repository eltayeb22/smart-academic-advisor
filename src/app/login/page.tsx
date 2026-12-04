"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, ArrowLeft, ArrowRight, Loader2, LogOut } from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import { useStudent } from "@/context/StudentContext";
import {
  fetchAuthProviders,
  getOAuthStartUrl,
  loginUser,
  registerUser,
} from "@/lib/api";
import type { AuthProvidersStatus } from "@/lib/types";

type AuthMode = "signin" | "signup";
type AuthField = "fullName" | "email" | "password";

function GoogleIcon() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

function GitHubIcon() {
  return (
    <svg className="h-4 w-4 shrink-0 fill-current" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 0.297C5.373 0.297 0 5.67 0 12.297c0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297 24 5.67 18.627 0.297 12 0.297z" />
    </svg>
  );
}

function LoginPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { lang, dir, t } = useLanguage();
  const { user, student, authLoading, loginWithToken, logout } = useStudent();

  const [mode, setMode] = useState<AuthMode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [academicYear, setAcademicYear] = useState("2026/2027");
  const [major, setMajor] = useState("Data Sciences & Analytics");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<AuthField, string>>>({});
  const [oauthNotice, setOauthNotice] = useState<string | null>(null);
  const [providers, setProviders] = useState<AuthProvidersStatus | null>(null);
  const [processingCallback, setProcessingCallback] = useState(false);

  // Fetch configured OAuth providers from backend
  useEffect(() => {
    let active = true;
    fetchAuthProviders()
      .then((status) => {
        if (active) setProviders(status);
      })
      .catch(() => {
        if (active) setProviders({ google: false, github: false });
      });
    return () => {
      active = false;
    };
  }, []);

  // Handle OAuth callback query params (?token=... or ?error=...)
  useEffect(() => {
    const tokenParam = searchParams.get("token");
    const errorParam = searchParams.get("error");

    if (tokenParam) {
      setProcessingCallback(true);
      setError(null);
      loginWithToken(tokenParam)
        .then(() => {
          router.replace("/transcript");
        })
        .catch(() => {
          setError(t.login.oauthError);
          setProcessingCallback(false);
        });
      return;
    }

    if (errorParam) {
      setError(`${t.login.oauthError} (${errorParam})`);
    }
  }, [searchParams, loginWithToken, router, t.login.oauthError]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setOauthNotice(null);
    setFieldErrors({});

    const trimmedEmail = email.trim();
    const nextErrors: Partial<Record<AuthField, string>> = {};
    if (mode === "signup" && !fullName.trim()) {
      nextErrors.fullName = t.login.errors.fullNameRequired;
    }
    if (!trimmedEmail) {
      nextErrors.email = t.login.errors.emailRequired;
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      nextErrors.email = t.login.errors.emailInvalid;
    }
    if (!password) {
      nextErrors.password = t.login.errors.passwordRequired;
    } else if (mode === "signup" && password.length < 6) {
      nextErrors.password = t.login.errors.passwordShort;
    }
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    try {
      const response =
        mode === "signin"
          ? await loginUser({ email: trimmedEmail, password })
          : await registerUser({
            email: trimmedEmail,
            password,
            full_name: fullName.trim() || trimmedEmail.split("@")[0],
            academic_year: academicYear.trim() || "2026/2027",
            major: major.trim() || "Data Sciences & Analytics",
          });

      await loginWithToken(response.token);
      router.push("/transcript");
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.error);
    } finally {
      setSubmitting(false);
    }
  };

  const handleOAuthClick = (provider: "google" | "github") => {
    setError(null);
    setOauthNotice(null);
    if (providers && !providers[provider]) {
      const label = provider === "google" ? "Google" : "GitHub";
      setOauthNotice(`${t.login.oauthNotConfigured} (${label})`);
      return;
    }
    window.location.href = getOAuthStartUrl(provider);
  };

  const clearFieldError = (field: AuthField) => {
    setFieldErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
    setError(null);
  };

  const DirectionArrow = dir === "rtl" ? ArrowLeft : ArrowRight;

  if (processingCallback || authLoading) {
    return (
      <main className="bg-surface text-ink">
        <section className="mx-auto flex max-w-6xl items-center justify-center px-6 py-28">
          <div className="flex items-center gap-3 text-sm text-muted">
            <Loader2 className="h-4 w-4 animate-spin text-ink" />
            <span>{t.common.loading}</span>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="bg-surface text-ink">
      {/* Header Band */}
      <section className="border-b border-rule bg-paper">
        <div className="mx-auto max-w-6xl px-6 py-12">
          <h1 className="text-3xl font-extrabold tracking-tight text-ink">{t.login.title}</h1>
          <p className="mt-2 max-w-2xl text-sm leading-7 text-muted">{t.login.subtitle}</p>
        </div>
      </section>

      {/* Main Content */}
      <section className="mx-auto max-w-6xl px-6 py-14">
        {user ? (
          <div className="mx-auto max-w-2xl rounded-xl border border-rule bg-paper p-8">
            <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-ink pb-4">
              <div>
                <h2 className="text-lg font-bold text-ink">{t.login.alreadySignedIn}</h2>
                <p className="mt-1 text-xs text-muted">{t.login.signedInAs}</p>
              </div>
              <button
                type="button"
                onClick={logout}
                className="inline-flex items-center gap-2 border border-rule bg-surface px-4 py-2 text-xs font-semibold text-ink transition-colors hover:border-ink"
              >
                <LogOut className="h-3.5 w-3.5" />
                {t.login.signOutButton}
              </button>
            </div>

            <dl className="mt-4 divide-y divide-rule text-sm">
              <div className="flex items-center justify-between py-3">
                <dt className="text-muted">{t.login.fullNameLabel}</dt>
                <dd className="font-semibold text-ink">{user.full_name || student.student_name}</dd>
              </div>
              <div className="flex items-center justify-between py-3">
                <dt className="text-muted">{t.login.emailLabel}</dt>
                <dd className="font-mono text-xs text-ink">{user.email}</dd>
              </div>
              <div className="flex items-center justify-between py-3">
                <dt className="text-muted">{t.login.academicYearLabel}</dt>
                <dd className="font-mono text-xs text-ink">
                  {student.academic_year || user.academic_year || "2026/2027"}
                </dd>
              </div>
              <div className="flex items-center justify-between py-3">
                <dt className="text-muted">{t.login.majorLabel}</dt>
                <dd className="text-ink">{student.major || user.major || "Data Sciences & Analytics"}</dd>
              </div>
              <div className="flex items-center justify-between py-3">
                <dt className="text-muted">{t.transcript.completedCredits}</dt>
                <dd className="font-mono tabular-nums text-ink">
                  {student.total_completed_credits} {t.common.credits} · GPA{" "}
                  {student.completed_courses.length > 0 ? student.current_gpa.toFixed(4) : "—"}
                </dd>
              </div>
            </dl>

            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href="/transcript"
                className="inline-flex items-center gap-2 bg-ink px-5 py-2.5 text-sm font-semibold text-on-ink transition-colors hover:bg-ink/90"
              >
                {t.login.goToTranscript}
                <DirectionArrow className="h-4 w-4" />
              </Link>
              <Link
                href="/advisor"
                className="inline-flex items-center gap-2 border border-ink bg-surface px-5 py-2.5 text-sm font-semibold text-ink transition-colors hover:bg-paper"
              >
                {t.login.goToAdvisor}
                <DirectionArrow className="h-4 w-4" />
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
            {/* Auth Form Column */}
            <div className="lg:col-span-7">
              {/* Underline Switcher */}
              <div className="flex gap-8 border-b border-rule">
                {(
                  [
                    { id: "signin", label: t.login.signInTab },
                    { id: "signup", label: t.login.createAccountTab },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setMode(tab.id);
                      setError(null);
                      setFieldErrors({});
                      setOauthNotice(null);
                    }}
                    className={`relative pb-3 text-sm transition-colors ${mode === tab.id
                        ? "font-bold text-ink after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:bg-ink"
                        : "font-medium text-muted hover:text-ink"
                      }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <form
                onSubmit={handleSubmit}
                className="mt-8 space-y-5"
                noValidate
                aria-busy={submitting}
              >
                {mode === "signup" && (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <label htmlFor="full-name" className="mb-1.5 block text-xs font-semibold text-muted">
                        {t.login.fullNameLabel}
                      </label>
                      <input
                        id="full-name"
                        type="text"
                        required
                        value={fullName}
                        disabled={submitting}
                        onChange={(e) => {
                          setFullName(e.target.value);
                          clearFieldError("fullName");
                        }}
                        placeholder={t.login.fullNamePlaceholder}
                        aria-invalid={Boolean(fieldErrors.fullName)}
                        aria-describedby={fieldErrors.fullName ? "full-name-error" : undefined}
                        className={`w-full border ${fieldErrors.fullName ? "border-danger" : "border-rule"} bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-muted focus:border-ink focus:outline-none disabled:cursor-not-allowed disabled:opacity-60`}
                      />
                      {fieldErrors.fullName && (
                        <p id="full-name-error" role="alert" className="mt-1.5 text-xs text-danger">
                          {fieldErrors.fullName}
                        </p>
                      )}
                    </div>
                    <div>
                      <label htmlFor="academic-year" className="mb-1.5 block text-xs font-semibold text-muted">
                        {t.login.academicYearLabel}
                      </label>
                      <input
                        id="academic-year"
                        type="text"
                        value={academicYear}
                        disabled={submitting}
                        onChange={(e) => setAcademicYear(e.target.value)}
                        placeholder={t.login.academicYearPlaceholder}
                        className="w-full border border-rule bg-surface px-3.5 py-2.5 font-mono text-sm text-ink placeholder:text-muted focus:border-ink focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
                      />
                    </div>
                    <div>
                      <label htmlFor="major" className="mb-1.5 block text-xs font-semibold text-muted">
                        {t.login.majorLabel}
                      </label>
                      <input
                        id="major"
                        type="text"
                        value={major}
                        disabled={submitting}
                        onChange={(e) => setMajor(e.target.value)}
                        placeholder={t.login.majorPlaceholder}
                        className="w-full border border-rule bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-muted focus:border-ink focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label htmlFor="email" className="mb-1.5 block text-xs font-semibold text-muted">
                    {t.login.emailLabel}
                  </label>
                  <input
                    id="email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    disabled={submitting}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      clearFieldError("email");
                    }}
                    placeholder={t.login.emailPlaceholder}
                    aria-invalid={Boolean(fieldErrors.email)}
                    aria-describedby={fieldErrors.email ? "email-error" : undefined}
                    className={`w-full border ${fieldErrors.email ? "border-danger" : "border-rule"} bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-muted focus:border-ink focus:outline-none disabled:cursor-not-allowed disabled:opacity-60`}
                  />
                  {fieldErrors.email && (
                    <p id="email-error" role="alert" className="mt-1.5 text-xs text-danger">
                      {fieldErrors.email}
                    </p>
                  )}
                </div>

                <div>
                  <div className="mb-1.5 flex items-baseline justify-between">
                    <label htmlFor="password" className="block text-xs font-semibold text-muted">
                      {t.login.passwordLabel}
                    </label>
                    {mode === "signup" && (
                      <span className="text-xs text-muted">{t.login.passwordHint}</span>
                    )}
                  </div>
                  <input
                    id="password"
                    type="password"
                    required
                    minLength={mode === "signup" ? 6 : 1}
                    autoComplete={mode === "signin" ? "current-password" : "new-password"}
                    value={password}
                    disabled={submitting}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      clearFieldError("password");
                    }}
                    placeholder={t.login.passwordPlaceholder}
                    aria-invalid={Boolean(fieldErrors.password)}
                    aria-describedby={fieldErrors.password ? "password-error" : undefined}
                    className={`w-full border ${fieldErrors.password ? "border-danger" : "border-rule"} bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-muted focus:border-ink focus:outline-none disabled:cursor-not-allowed disabled:opacity-60`}
                  />
                  {fieldErrors.password && (
                    <p id="password-error" role="alert" className="mt-1.5 text-xs text-danger">
                      {fieldErrors.password}
                    </p>
                  )}
                </div>

                {error && (
                  <div
                    role="alert"
                    aria-live="assertive"
                    className="flex items-start gap-2 border-s-2 border-danger bg-danger-soft px-3 py-2.5 text-sm text-danger"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  aria-busy={submitting}
                  className="inline-flex w-full items-center justify-center gap-2 bg-ink px-6 py-3 text-sm font-semibold text-on-ink transition-colors hover:bg-ink/90 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  {submitting
                    ? t.login.submitting
                    : mode === "signin"
                      ? t.login.signInButton
                      : t.login.createAccountButton}
                </button>
              </form>

              {/* OAuth Section */}
              <div className="mt-8 border-t border-rule pt-7">
                <p className="text-xs font-semibold text-muted">{t.login.orContinueWith}</p>

                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => handleOAuthClick("google")}
                    className="inline-flex items-center justify-center gap-2.5 border border-rule bg-surface px-4 py-2.5 text-sm font-medium text-ink transition-colors hover:border-ink"
                  >
                    <GoogleIcon />
                    <span>{t.login.continueGoogle}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleOAuthClick("github")}
                    className="inline-flex items-center justify-center gap-2.5 border border-rule bg-surface px-4 py-2.5 text-sm font-medium text-ink transition-colors hover:border-ink"
                  >
                    <GitHubIcon />
                    <span>{t.login.continueGithub}</span>
                  </button>
                </div>

                {oauthNotice && (
                  <p className="mt-3 border-s-2 border-cobalt ps-3 text-xs leading-6 text-muted">
                    {oauthNotice}
                  </p>
                )}

                {providers && (!providers.google || !providers.github) && !oauthNotice && (
                  <p className="mt-3 text-xs leading-6 text-muted">
                    {lang === "ar"
                      ? `ملاحظة: تسجيل الدخول عبر ${[
                        !providers.google ? "Google" : null,
                        !providers.github ? "GitHub" : null,
                      ]
                        .filter(Boolean)
                        .join(" و ")} يتطلب ضبط مفاتيح OAuth في إعدادات الخادم.`
                      : `Note: ${[
                        !providers.google ? "Google" : null,
                        !providers.github ? "GitHub" : null,
                      ]
                        .filter(Boolean)
                        .join(" and ")} OAuth requires client environment variables on the server.`}
                  </p>
                )}
              </div>
            </div>

            {/* Editorial Info Column */}
            <div className="lg:col-span-5">
              <div className="rounded-xl border border-rule bg-paper p-7">
                <h2 className="border-b border-rule pb-3 text-sm font-bold text-ink">
                  {lang === "ar" ? "مزايا حساب الطالب" : "Why sign in"}
                </h2>
                <ul className="mt-4 divide-y divide-rule text-sm leading-7 text-muted">
                  <li className="py-3">
                    {lang === "ar"
                      ? "حفظ تلقائي لسجلك الأكاديمي وسنتك الدراسية وتقديراتك في قاعدة البيانات."
                      : "Automatic database persistence for your transcript, academic year, and GPA."}
                  </li>
                  <li className="py-3">
                    {lang === "ar"
                      ? "الاحتفاظ بسجل محادثاتك مع المرشد الذكي والعودة إليها من أي جهاز."
                      : "Saved AI Advisor conversation history accessible across sessions and devices."}
                  </li>
                  <li className="py-3">
                    {lang === "ar"
                      ? "مزامنة فورية بين السجل الأكاديمي، محاكي المعدل، ودليل المقررات."
                      : "Seamless sync across Transcript, GPA Simulator, and Course Catalog."}
                  </li>
                </ul>
                <p className="mt-5 border-t border-rule pt-4 text-xs leading-6 text-muted">
                  {t.login.guestNotice}
                </p>
                <div className="mt-4">
                  <Link
                    href="/transcript"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-cobalt hover:underline"
                  >
                    {t.login.goToTranscript}
                    <DirectionArrow className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <main className="bg-surface text-ink">
          <section className="mx-auto flex max-w-6xl items-center justify-center px-6 py-28">
            <Loader2 className="h-4 w-4 animate-spin text-ink" />
          </section>
        </main>
      }
    >
      <LoginPageContent />
    </Suspense>
  );
}
