"use client";

import { useEffect, useState } from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import { useStudent } from "@/context/StudentContext";
import { simulateGpa } from "@/lib/api";
import { GRADE_OPTIONS, PASSING_GRADE_OPTIONS, getActiveFailedCodes } from "@/lib/grading";
import type { ExpectedCourseInput, RepeatCourseInput, SimulateGPAResponse } from "@/lib/types";

interface SimRow {
  course_code: string;
  label: string;
  credit_hours: number;
  expected_grade: string;
  isCustom?: boolean;
}

export default function SimulatorPage() {
  const { lang, t } = useLanguage();
  const { student, courses } = useStudent();
  const failedCodes = getActiveFailedCodes(student);

  const [selectedRepeats, setSelectedRepeats] = useState<Record<string, boolean>>({});
  const [repeatGrades, setRepeatGrades] = useState<Record<string, string>>({});
  const [simCourses, setSimCourses] = useState<SimRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SimulateGPAResponse | null>(null);

  useEffect(() => {
    if (student.registered_courses.length > 0) {
      setSimCourses(
        student.registered_courses.map((r) => ({
          course_code: r.course_code,
          label: `${r.course_code} — ${r.course_title}`,
          credit_hours: r.credit_hours,
          expected_grade: "B",
          isCustom: false,
        }))
      );
    } else if (simCourses.length === 0) {
      const prefix = lang === "ar" ? "مقرر" : "Course";
      setSimCourses([
        { course_code: "Course 1", label: `${prefix} 1`, credit_hours: 3, expected_grade: "A", isCustom: true },
        { course_code: "Course 2", label: `${prefix} 2`, credit_hours: 3, expected_grade: "B+", isCustom: true },
        { course_code: "Course 3", label: `${prefix} 3`, credit_hours: 3, expected_grade: "B", isCustom: true },
        { course_code: "Course 4", label: `${prefix} 4`, credit_hours: 3, expected_grade: "B+", isCustom: true },
      ]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [student.registered_courses]);

  const handleAddRow = () => {
    const prefix = lang === "ar" ? "مقرر" : "Course";
    setSimCourses((prev) => [
      ...prev,
      {
        course_code: `Course ${prev.length + 1}`,
        label: `${prefix} ${prev.length + 1}`,
        credit_hours: 3,
        expected_grade: "B",
        isCustom: true,
      },
    ]);
  };

  const handleCalculate = async () => {
    setLoading(true);
    setError(null);
    try {
      const repeats: RepeatCourseInput[] = failedCodes
        .filter((code) => selectedRepeats[code])
        .map((code) => {
          const match = courses.find((c) => c.code.toUpperCase() === code.toUpperCase());
          return {
            course_code: code,
            credit_hours: match && match.credit_hours > 0 ? match.credit_hours : 3,
            old_grade: "F",
            new_grade: repeatGrades[code] || "A",
          };
        });

      const payloadNew: ExpectedCourseInput[] = simCourses.map((c) => ({
        course_code: c.course_code.trim() || c.label.trim(),
        credit_hours: c.credit_hours,
        expected_grade: c.expected_grade,
      }));

      const res = await simulateGpa({
        student_record: student,
        new_courses: payloadNew,
        repeat_courses: repeats,
      });
      setResult(res);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : lang === "ar"
          ? "تعذر حساب المعدل المتوقع."
          : "Unable to calculate projected GPA."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="bg-surface text-ink">
      {/* Header Band */}
      <section className="border-b border-rule bg-paper">
        <div className="mx-auto max-w-6xl px-6 py-12">
          <h1 className="text-3xl font-extrabold tracking-tight text-ink">{t.simulator.title}</h1>
          <p className="mt-2 max-w-2xl text-sm leading-7 text-muted">{t.simulator.subtitle}</p>
        </div>
      </section>

      {/* Two-Column Editorial Workspace */}
      <section className="mx-auto max-w-6xl px-6 py-12">
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
          {/* Inputs Column */}
          <form
            className="space-y-10 lg:col-span-7"
            aria-busy={loading}
            onSubmit={(event) => {
              event.preventDefault();
              void handleCalculate();
            }}
          >
            {/* Repeats */}
            <div>
              <div className="border-b border-ink pb-3">
                <h2 className="text-base font-bold text-ink">
                  1. {t.simulator.repeatCoursesTitle}
                </h2>
              </div>
              {failedCodes.length === 0 ? (
                <p className="py-5 text-sm text-muted">
                  {lang === "ar"
                    ? "لا توجد مقررات راسبة نشطة في سجلك الحالي."
                    : "There are no active failed courses in your current transcript."}
                </p>
              ) : (
                <div className="divide-y divide-rule border-b border-rule">
                  {failedCodes.map((code) => {
                    const cat = courses.find((c) => c.code.toUpperCase() === code.toUpperCase());
                    const checked = Boolean(selectedRepeats[code]);
                    return (
                      <div
                        key={code}
                        className="flex flex-wrap items-center justify-between gap-3 py-3.5 text-sm"
                      >
                        <label className="flex cursor-pointer items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setSelectedRepeats((prev) => ({ ...prev, [code]: e.target.checked }))
                            }
                            className="h-4 w-4 accent-ink"
                          />
                          <span className="font-mono text-xs text-muted">{code}</span>
                          <span className="font-medium text-ink">{cat ? cat.name : code}</span>
                        </label>
                        {checked && (
                          <select
                            value={repeatGrades[code] || "A"}
                            onChange={(e) =>
                              setRepeatGrades((prev) => ({ ...prev, [code]: e.target.value }))
                            }
                            className="border border-rule bg-surface px-2.5 py-1 font-mono text-xs font-semibold text-ink"
                          >
                            {PASSING_GRADE_OPTIONS.map((g) => (
                              <option key={g} value={g}>
                                {g}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* New / Registered Courses */}
            <div>
              <div className="flex items-baseline justify-between border-b border-ink pb-3">
                <h2 className="text-base font-bold text-ink">
                  2. {t.simulator.newCoursesTitle} ({simCourses.length})
                </h2>
                <button
                  type="button"
                  onClick={handleAddRow}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-cobalt hover:underline"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {t.simulator.addNewCourse}
                </button>
              </div>

              {simCourses.length === 0 ? (
                <p className="border-b border-rule py-5 text-sm text-muted">
                  {t.simulator.emptyNew}
                </p>
              ) : (
                <div className="divide-y divide-rule border-b border-rule">
                  {simCourses.map((item, idx) => (
                    <div key={idx} className="grid grid-cols-12 items-center gap-3 py-3">
                      <input
                        type="text"
                        value={item.label}
                        onChange={(e) =>
                          setSimCourses((prev) =>
                            prev.map((c, i) =>
                              i === idx
                                ? {
                                    ...c,
                                    label: e.target.value,
                                    course_code: c.isCustom ? e.target.value : c.course_code,
                                  }
                                : c
                            )
                          )
                        }
                        className="col-span-6 border border-rule bg-surface px-3 py-2 text-sm text-ink focus:border-ink focus:outline-none"
                      />
                      <input
                        type="number"
                        min={1}
                        max={6}
                        value={item.credit_hours}
                        onChange={(e) =>
                          setSimCourses((prev) =>
                            prev.map((c, i) =>
                              i === idx
                                ? {
                                    ...c,
                                    credit_hours: Math.max(1, Math.min(6, Number(e.target.value))),
                                  }
                                : c
                            )
                          )
                        }
                        className="col-span-2 border border-rule bg-surface px-2 py-2 text-center font-mono text-sm tabular-nums text-ink focus:border-ink focus:outline-none"
                      />
                      <select
                        value={item.expected_grade}
                        onChange={(e) =>
                          setSimCourses((prev) =>
                            prev.map((c, i) =>
                              i === idx ? { ...c, expected_grade: e.target.value } : c
                            )
                          )
                        }
                        className="col-span-3 border border-rule bg-surface px-2.5 py-2 font-mono text-sm font-semibold text-ink focus:border-ink focus:outline-none"
                      >
                        {GRADE_OPTIONS.map((g) => (
                          <option key={g} value={g}>
                            {g}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => setSimCourses((prev) => prev.filter((_, i) => i !== idx))}
                        className="col-span-1 flex justify-end p-1 text-muted hover:text-danger"
                        aria-label={t.common.delete}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {error && (
                <p role="alert" aria-live="assertive" className="mt-4 text-sm text-danger">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={loading || simCourses.length === 0}
                aria-busy={loading}
                className="mt-6 inline-flex w-full items-center justify-center gap-2 bg-ink px-6 py-3 text-sm font-semibold text-on-ink transition-colors hover:bg-ink/90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                {loading ? t.simulator.simulating : t.simulator.runSimulation}
              </button>
            </div>
          </form>

          {/* Results Ledger Column */}
          <div className="lg:col-span-5">
            <div className="rounded-xl border border-rule bg-paper p-7">
              <div className="flex items-center justify-between border-b border-rule pb-4">
                <h2 className="text-sm font-bold text-ink">{t.simulator.projectedSummary}</h2>
                <span className="font-mono text-xs text-muted">DETERMINISTIC</span>
              </div>

              {!result ? (
                <p className="py-10 text-sm leading-7 text-muted">
                  {lang === "ar"
                    ? "اختر التقديرات المتوقعة لمقرراتك واضغط على «تشغيل المحاكاة» لعرض المعدل الفصلي والتراكمي والعبء الدراسي المسموح بعد الفصل."
                    : "Select expected grades for your courses and run the simulation to view exact semester GPA, cumulative GPA, and allowed credit load."}
                </p>
              ) : (
                <div className="mt-4 space-y-6">
                  <div>
                    <div className="text-xs text-muted">{t.simulator.projectedGpa}</div>
                    <div className="mt-1 flex items-baseline gap-3">
                      <span className="font-mono text-4xl font-semibold tabular-nums text-ink">
                        {result.gpa_projection.projected_gpa.toFixed(4)}
                      </span>
                      <span
                        className={`font-mono text-sm font-semibold tabular-nums ${
                          result.gpa_projection.gpa_difference >= 0
                            ? "text-success"
                            : "text-danger"
                        }`}
                      >
                        {result.gpa_projection.gpa_difference >= 0 ? "+" : ""}
                        {result.gpa_projection.gpa_difference.toFixed(4)}
                      </span>
                    </div>
                  </div>

                  <dl className="divide-y divide-rule border-t border-rule text-sm">
                    <div className="flex items-center justify-between py-3">
                      <dt className="text-muted">{t.simulator.currentGpa}</dt>
                      <dd className="font-mono tabular-nums text-ink">
                        {result.gpa_projection.current_gpa.toFixed(4)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between py-3">
                      <dt className="text-muted">{t.simulator.semesterGpa}</dt>
                      <dd className="font-mono tabular-nums text-cobalt">
                        {result.gpa_projection.semester_gpa.toFixed(4)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between py-3">
                      <dt className="text-muted">{t.simulator.allowedCredits}</dt>
                      <dd className="font-mono tabular-nums text-ink">
                        {result.projected_academic_standing.allowed_max_credits} {t.common.credits}
                      </dd>
                    </div>
                    <div className="py-3">
                      <dt className="text-xs text-muted">{t.simulator.projectedStanding}</dt>
                      <dd className="mt-1 font-medium text-ink">
                        {result.projected_academic_standing.academic_standing}
                      </dd>
                    </div>
                    <div className="pt-3">
                      <dt className="text-xs text-muted">{t.simulator.honorsEligible}</dt>
                      <dd className="mt-1 text-xs leading-6 text-muted">
                        {result.projected_academic_standing.honors_note}
                      </dd>
                    </div>
                  </dl>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
