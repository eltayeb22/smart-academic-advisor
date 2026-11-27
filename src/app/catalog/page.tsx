"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import { useStudent } from "@/context/StudentContext";
import { isPassingGrade } from "@/lib/grading";

export default function CatalogPage() {
  const { t } = useLanguage();
  const { courses, student, loadingMeta } = useStudent();
  const [search, setSearch] = useState("");
  const [levelFilter, setLevelFilter] = useState<number | "ALL">("ALL");

  const passedSet = useMemo(() => {
    const s = new Set<string>();
    for (const c of student.completed_courses) {
      if (isPassingGrade(c.grade)) s.add(c.course_code.toUpperCase());
    }
    return s;
  }, [student.completed_courses]);

  const registeredSet = useMemo(
    () => new Set(student.registered_courses.map((r) => r.course_code.toUpperCase())),
    [student.registered_courses]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return courses.filter((c) => {
      if (levelFilter !== "ALL" && c.level !== levelFilter) return false;
      if (
        q &&
        !c.code.toLowerCase().includes(q) &&
        !c.name.toLowerCase().includes(q) &&
        !c.prerequisite_names.some((p) => p.toLowerCase().includes(q))
      ) {
        return false;
      }
      return true;
    });
  }, [courses, search, levelFilter]);

  return (
    <main className="bg-white text-ink">
      {/* Header Band */}
      <section className="border-b border-rule bg-paper">
        <div className="mx-auto max-w-6xl px-6 py-12">
          <h1 className="text-3xl font-extrabold tracking-tight text-ink">{t.catalog.title}</h1>
          <p className="mt-2 max-w-2xl text-sm leading-7 text-muted">{t.catalog.subtitle}</p>
        </div>
      </section>

      {/* Controls */}
      <section className="mx-auto max-w-6xl px-6 py-10">
        <div className="flex flex-col gap-6 border-b border-rule pb-5 md:flex-row md:items-end md:justify-between">
          <div className="relative w-full md:max-w-md">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.catalog.searchPlaceholder}
              className="w-full border border-rule bg-white py-2.5 ps-10 pe-3 text-sm text-ink placeholder:text-muted focus:border-ink focus:outline-none"
            />
          </div>

          {/* Underline Level Filter (zero pills/chips) */}
          <div className="flex flex-wrap gap-6 text-sm">
            {(["ALL", 1, 2, 3, 4] as const).map((lvl) => (
              <button
                key={String(lvl)}
                type="button"
                onClick={() => setLevelFilter(lvl)}
                className={`pb-1 transition-colors ${
                  levelFilter === lvl
                    ? "border-b-2 border-ink font-bold text-ink"
                    : "font-medium text-muted hover:text-ink"
                }`}
              >
                {lvl === "ALL"
                  ? `${t.catalog.allLevels} (${courses.length})`
                  : `${t.catalog.levelPrefix} ${lvl}`}
              </button>
            ))}
          </div>
        </div>

        {/* Architectural Table */}
        {loadingMeta ? (
          <div className="py-16 text-center text-sm text-muted">{t.common.loading}</div>
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center text-sm text-muted">{t.catalog.emptyResults}</div>
        ) : (
          <div className="mt-2 overflow-x-auto">
            <table className="w-full border-collapse text-start text-sm">
              <thead>
                <tr className="border-b border-ink text-xs text-muted">
                  <th className="py-3.5 pe-4 text-start font-semibold">{t.transcript.courseCode}</th>
                  <th className="px-4 py-3.5 text-start font-semibold">
                    {t.transcript.courseTitle}
                  </th>
                  <th className="px-4 py-3.5 text-start font-semibold">
                    {t.transcript.creditHours}
                  </th>
                  <th className="px-4 py-3.5 text-start font-semibold">{t.catalog.levelLabel}</th>
                  <th className="px-4 py-3.5 text-start font-semibold">
                    {t.catalog.prerequisitesLabel}
                  </th>
                  <th className="py-3.5 ps-4 text-end font-semibold">{t.common.status}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rule">
                {filtered.map((course) => {
                  const codeUp = course.code.toUpperCase();
                  const isPassed = passedSet.has(codeUp);
                  const isRegistered = registeredSet.has(codeUp);
                  const missing = course.prerequisites_details.filter(
                    (p) => !passedSet.has(p.code.toUpperCase())
                  );
                  const isEligible = !isPassed && !isRegistered && missing.length === 0;

                  let statusText: string = t.catalog.statusLocked;
                  let statusClass = "text-amber-800";
                  if (isPassed) {
                    statusText = t.catalog.statusPassed;
                    statusClass = "text-emerald-700";
                  } else if (isRegistered) {
                    statusText = t.catalog.statusRegistered;
                    statusClass = "text-cobalt";
                  } else if (isEligible) {
                    statusText = t.catalog.statusUnlocked;
                    statusClass = "text-ink";
                  }

                  return (
                    <tr key={course.code} className="align-top">
                      <td className="py-4 pe-4 font-mono text-xs text-muted">{course.code}</td>
                      <td className="px-4 py-4">
                        <div className="font-semibold text-ink">{course.name}</div>
                        <div className="mt-0.5 text-xs text-muted">{course.category}</div>
                      </td>
                      <td className="px-4 py-4 font-mono text-xs tabular-nums text-ink">
                        {course.credit_hours}
                      </td>
                      <td className="px-4 py-4 font-mono text-xs tabular-nums text-muted">
                        {course.level}
                      </td>
                      <td className="px-4 py-4 text-xs leading-6">
                        {course.prerequisites_details.length === 0 ? (
                          <span className="text-muted">{t.catalog.noPrerequisites}</span>
                        ) : (
                          <ul className="space-y-1">
                            {course.prerequisites_details.map((p) => {
                              const done = passedSet.has(p.code.toUpperCase());
                              return (
                                <li
                                  key={p.code}
                                  className={done ? "text-emerald-700" : "text-ink"}
                                >
                                  {p.name}
                                  <span className="ms-1.5 font-mono text-[11px] text-muted">
                                    ({p.code})
                                  </span>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </td>
                      <td className={`py-4 ps-4 text-end text-xs font-bold ${statusClass}`}>
                        {statusText}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
