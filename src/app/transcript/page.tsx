"use client";

import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { Download, Eye, EyeOff, KeyRound, Loader2, Plus, Search, Trash2, Upload } from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import { useStudent } from "@/context/StudentContext";
import { parsePortalText, parseTranscriptFile } from "@/lib/api";
import {
  GRADE_OPTIONS,
  calculateCoursePoints,
  createEmptyStudentRecord,
  getActiveFailedCodes,
  isPassingGrade,
  recalculateStudentRecord,
} from "@/lib/grading";
import type { CourseRecord, RegisteredCourseRecord, StudentRecord } from "@/lib/types";

type ToolPanel = "add" | "import" | "profile";
type ImportMode = "ai" | "paste" | "backup";
type AddCourseField =
  | "course"
  | "customCode"
  | "customTitle"
  | "customCredits"
  | "status"
  | "semester"
  | "grade";
type AddCourseErrors = Partial<Record<AddCourseField, string>>;

export default function TranscriptPage() {
  const { lang, dir, t } = useLanguage();
  const {
    student,
    setStudent,
    updateProfile,
    courses,
    health,
    user,
    syncStatus,
    geminiApiKey,
    setGeminiApiKey,
  } = useStudent();

  const [activePanel, setActivePanel] = useState<ToolPanel>("add");
  const [importMode, setImportMode] = useState<ImportMode>("ai");

  // Searchable course picker
  const [courseSearch, setCourseSearch] = useState("");
  const [selectedCode, setSelectedCode] = useState<string>(courses[0]?.code ?? "");
  const [customCode, setCustomCode] = useState("");
  const [customTitle, setCustomTitle] = useState("");
  const [customCredits, setCustomCredits] = useState("3");
  const [addStatus, setAddStatus] = useState<"Complete" | "Registered">("Complete");
  const [addSemester, setAddSemester] = useState("Fall 2026/2027");
  const [addGrade, setAddGrade] = useState("B+");
  const [addErrors, setAddErrors] = useState<AddCourseErrors>({});

  // Profile fields
  const [profName, setProfName] = useState(student.student_name);
  const [profId, setProfId] = useState(student.student_id);
  const [profMajor, setProfMajor] = useState(student.major);
  const [profYear, setProfYear] = useState(student.academic_year || "2026/2027");
  const [profSaved, setProfSaved] = useState(false);

  // BYOK Gemini API key input
  const [keyDraft, setKeyDraft] = useState(geminiApiKey);
  const [showKey, setShowKey] = useState(false);
  const [keySavedFlash, setKeySavedFlash] = useState(false);

  // Import state
  const [uploading, setUploading] = useState(false);
  const [portalText, setPortalText] = useState("");
  const [parsingPaste, setParsingPaste] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Reset confirmation
  const [confirmReset, setConfirmReset] = useState(false);

  // Finalize semester
  const [finalizeOpen, setFinalizeOpen] = useState(false);
  const [finalGrades, setFinalGrades] = useState<Record<number, string>>({});

  useEffect(() => {
    setProfName(student.student_name);
    setProfId(student.student_id);
    setProfMajor(student.major);
    setProfYear(student.academic_year || "2026/2027");
  }, [student.student_name, student.student_id, student.major, student.academic_year]);

  useEffect(() => {
    setKeyDraft(geminiApiKey);
  }, [geminiApiKey]);

  const filteredCatalog = useMemo(() => {
    const q = courseSearch.trim().toLowerCase();
    if (!q) return courses;
    return courses.filter(
      (c) => c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q)
    );
  }, [courses, courseSearch]);

  useEffect(() => {
    if (courses.length > 0 && !selectedCode && !customCode) {
      setSelectedCode(courses[0].code);
    }
  }, [courses, selectedCode, customCode]);

  useEffect(() => {
    if (
      courseSearch.trim() &&
      filteredCatalog.length > 0 &&
      !filteredCatalog.some((c) => c.code === selectedCode)
    ) {
      setSelectedCode(filteredCatalog[0].code);
    }
  }, [courseSearch, filteredCatalog, selectedCode]);

  const totalGradCredits = health?.total_graduation_credits ?? 140;
  const hasCompleted = student.completed_courses.length > 0;
  const failedCodes = getActiveFailedCodes(student);
  const regCredits = student.registered_courses.reduce((s, r) => s + r.credit_hours, 0);

  const clearAddError = (field: AddCourseField) => {
    setAddErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  };

  const handleAddCourse = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const isCustom = selectedCode === "CUSTOM" || !courses.length;
    const errors: AddCourseErrors = {};
    let code = "";
    let title = "";
    let creditHours = 0;

    if (isCustom) {
      code = customCode.trim();
      title = customTitle.trim();
      creditHours = Number(customCredits);
      if (!code) errors.customCode = t.transcript.addCourseErrors.codeRequired;
      if (!title) errors.customTitle = t.transcript.addCourseErrors.titleRequired;
      if (!customCredits.trim()) {
        errors.customCredits = t.transcript.addCourseErrors.creditsRequired;
      } else if (!Number.isInteger(creditHours) || creditHours < 1 || creditHours > 6) {
        errors.customCredits = t.transcript.addCourseErrors.creditsInvalid;
      }
    } else {
      const found = filteredCatalog.find((course) => course.code === selectedCode);
      if (!found) {
        errors.course = t.transcript.addCourseErrors.courseRequired;
      } else {
        code = found.code;
        title = found.name;
        creditHours = found.credit_hours;
      }
    }

    if (!addSemester.trim()) errors.semester = t.transcript.addCourseErrors.semesterRequired;
    if (addStatus !== "Complete" && addStatus !== "Registered") {
      errors.status = t.transcript.addCourseErrors.statusInvalid;
    }
    if (
      addStatus === "Complete" &&
      !(GRADE_OPTIONS as readonly string[]).includes(addGrade)
    ) {
      errors.grade = t.transcript.addCourseErrors.gradeInvalid;
    }

    setAddErrors(errors);
    if (Object.keys(errors).length > 0) return;

    if (addStatus === "Registered") {
      const nextReg: RegisteredCourseRecord = {
        course_code: code,
        course_title: title,
        credit_hours: creditHours,
        semester: addSemester.trim(),
        status: "Registered",
      };
      setStudent({
        ...student,
        registered_courses: [...student.registered_courses, nextReg],
      });
    } else {
      const nextComp: CourseRecord = {
        course_code: code,
        course_title: title,
        credit_hours: creditHours,
        grade: addGrade,
        semester: addSemester.trim(),
      };
      setStudent(
        recalculateStudentRecord({
          ...student,
          completed_courses: [...student.completed_courses, nextComp],
        })
      );
    }

    if (isCustom) {
      setCustomCode("");
      setCustomTitle("");
    }
  };

  const handleUpdateCompleted = (idx: number, patch: Partial<CourseRecord>) => {
    const next = student.completed_courses.map((c, i) => (i === idx ? { ...c, ...patch } : c));
    setStudent(recalculateStudentRecord({ ...student, completed_courses: next }));
  };

  const handleDeleteCompleted = (idx: number) => {
    const next = student.completed_courses.filter((_, i) => i !== idx);
    setStudent(recalculateStudentRecord({ ...student, completed_courses: next }));
  };

  const handleDeleteRegistered = (idx: number) => {
    const next = student.registered_courses.filter((_, i) => i !== idx);
    setStudent({ ...student, registered_courses: next });
  };

  const handleUploadTranscript = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    setFeedback(null);
    try {
      const parsed = await parseTranscriptFile(file, geminiApiKey || undefined);
      setStudent(
        recalculateStudentRecord({
          ...student,
          student_name:
            parsed.student_name && parsed.student_name !== "Student"
              ? parsed.student_name
              : student.student_name,
          student_id: parsed.student_id || student.student_id,
          major: parsed.major || student.major,
          completed_courses: parsed.completed_courses,
          registered_courses: parsed.registered_courses,
        })
      );
      setFeedback({
        type: "ok",
        text:
          lang === "ar"
            ? `تم استخراج ${parsed.completed_courses.length} مقرر مكتمل و ${parsed.registered_courses.length} مقرر مسجل وتحديث المعدل تلقائياً.`
            : `Extracted ${parsed.completed_courses.length} completed and ${parsed.registered_courses.length} registered courses and recalculated GPA.`,
      });
    } catch (err) {
      setFeedback({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : lang === "ar"
            ? "فشل تحليل ملف كشف الدرجات."
            : "Failed to parse transcript file.",
      });
    } finally {
      setUploading(false);
    }
  };

  const handleParsePaste = async () => {
    if (!portalText.trim()) return;
    setParsingPaste(true);
    setFeedback(null);
    try {
      const res = await parsePortalText(portalText);
      if (res.completed_courses.length === 0 && res.registered_courses.length === 0) {
        setFeedback({
          type: "err",
          text:
            lang === "ar"
              ? "لم يتم التعرف على مقررات في النص. تأكد من وجود كود المادة في كل صف."
              : "No courses were detected in the pasted text. Ensure each row contains a course code.",
        });
      } else {
        setStudent(
          recalculateStudentRecord({
            ...student,
            completed_courses: [...student.completed_courses, ...res.completed_courses],
            registered_courses: [...student.registered_courses, ...res.registered_courses],
          })
        );
        setPortalText("");
        setFeedback({
          type: "ok",
          text:
            lang === "ar"
              ? `تمت إضافة ${res.completed_courses.length} مقرر مكتمل و ${res.registered_courses.length} مقرر مسجل.`
              : `Added ${res.completed_courses.length} completed and ${res.registered_courses.length} registered courses.`,
        });
      }
    } catch (err) {
      setFeedback({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : lang === "ar"
            ? "فشل تحليل النص الملصق."
            : "Failed to parse pasted text.",
      });
    } finally {
      setParsingPaste(false);
    }
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(student, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "student_record.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportCsv = () => {
    const rows = [
      ["course_code", "course_title", "credit_hours", "semester", "grade", "status"],
      ...student.completed_courses.map((c) => [
        c.course_code,
        `"${c.course_title.replace(/"/g, '""')}"`,
        String(c.credit_hours),
        c.semester,
        c.grade,
        "Complete",
      ]),
      ...student.registered_courses.map((r) => [
        r.course_code,
        `"${r.course_title.replace(/"/g, '""')}"`,
        String(r.credit_hours),
        r.semester,
        "N/A",
        "Registered",
      ]),
    ];
    const blob = new Blob(["\ufeff" + rows.map((r) => r.join(",")).join("\n")], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "student_transcript.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = async (file: File | undefined) => {
    if (!file) return;
    setFeedback(null);
    try {
      const parsed = JSON.parse(await file.text()) as StudentRecord;
      if (!Array.isArray(parsed.completed_courses)) {
        throw new Error(lang === "ar" ? "ملف JSON غير صالح." : "Invalid JSON file.");
      }
      setStudent(
        recalculateStudentRecord({
          ...createEmptyStudentRecord(),
          ...parsed,
          registered_courses: Array.isArray(parsed.registered_courses)
            ? parsed.registered_courses
            : [],
        })
      );
      setFeedback({
        type: "ok",
        text:
          lang === "ar"
            ? `تمت استعادة النسخة الاحتياطية (${parsed.completed_courses.length} مقرر).`
            : `Restored backup (${parsed.completed_courses.length} courses).`,
      });
    } catch (err) {
      setFeedback({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : lang === "ar"
            ? "فشل استيراد ملف JSON."
            : "Failed to import JSON file.",
      });
    }
  };

  const handleFinalizeSemester = () => {
    const moved: CourseRecord[] = student.registered_courses.map((r, idx) => ({
      course_code: r.course_code,
      course_title: r.course_title,
      credit_hours: r.credit_hours,
      semester: r.semester,
      grade: finalGrades[idx] || "B",
    }));
    setStudent(
      recalculateStudentRecord({
        ...student,
        completed_courses: [...student.completed_courses, ...moved],
        registered_courses: [],
      })
    );
    setFinalGrades({});
    setFinalizeOpen(false);
  };

  const handleSaveProfile = () => {
    updateProfile({
      student_name: profName.trim() || (lang === "ar" ? "طالب جديد" : "New Student"),
      student_id: profId.trim(),
      major: profMajor.trim() || "Data Sciences & Analytics",
      academic_year: profYear.trim() || "2026/2027",
    });
    setProfSaved(true);
    setTimeout(() => setProfSaved(false), 2000);
  };

  const handleSaveApiKey = () => {
    setGeminiApiKey(keyDraft);
    setKeySavedFlash(true);
    setTimeout(() => setKeySavedFlash(false), 2000);
  };

  const handleClearApiKey = () => {
    setKeyDraft("");
    setGeminiApiKey("");
  };

  const handleConfirmReset = () => {
    setStudent({
      ...createEmptyStudentRecord(),
      student_name: student.student_name,
      student_id: student.student_id,
      major: student.major,
      academic_year: student.academic_year || "2026/2027",
      academic_level: 1,
    });
    setConfirmReset(false);
  };

  const syncLabel = user
    ? syncStatus === "saving"
      ? t.transcript.syncSaving
      : syncStatus === "error"
      ? t.transcript.syncError
      : t.transcript.syncAccountNote
    : t.transcript.syncGuestNote;

  return (
    <main className="bg-surface text-ink">
      {/* Page Header */}
      <section className="border-b border-rule bg-paper">
        <div className="mx-auto max-w-6xl px-6 py-12">
          <div className="flex flex-wrap items-baseline justify-between gap-4">
            <h1 className="text-3xl font-extrabold tracking-tight text-ink">{t.transcript.title}</h1>
            <div className="text-xs text-muted">
              {user ? (
                <span className={syncStatus === "error" ? "text-danger" : "text-muted"}>
                  {syncLabel}
                </span>
              ) : (
                <span>
                  {syncLabel}{" "}
                  <Link href="/login" className="font-semibold text-cobalt hover:underline">
                    {t.nav.login}
                  </Link>
                </span>
              )}
            </div>
          </div>
          <p className="mt-2 max-w-2xl text-sm leading-7 text-muted">{t.transcript.subtitle}</p>
        </div>
      </section>

      {/* Editorial Metrics Strip */}
      <section className="border-b border-rule bg-surface">
        <div
          className={`mx-auto grid max-w-6xl grid-cols-2 divide-y divide-rule px-6 md:grid-cols-4 md:divide-x md:divide-y-0 ${
            dir === "rtl" ? "md:divide-x-reverse" : ""
          }`}
        >
          <div className="py-6 md:pe-6">
            <div className="text-xs text-muted">{t.transcript.currentGpa} (CGPA)</div>
            <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-ink">
              {hasCompleted ? student.current_gpa.toFixed(4) : "—"}
            </div>
            <div className="mt-1 text-xs text-muted">
              {t.common.points}: {student.total_quality_points.toFixed(3)}
            </div>
          </div>

          <div className="py-6 md:px-6">
            <div className="text-xs text-muted">{t.transcript.completedCredits}</div>
            <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-ink">
              {student.total_completed_credits}{" "}
              <span className="text-sm font-normal text-muted">/ {totalGradCredits}</span>
            </div>
            <div className="mt-1 text-xs text-muted">
              {t.transcript.academicLevel}: {student.academic_level} ·{" "}
              {student.academic_year || "2026/2027"}
            </div>
          </div>

          <div className="py-6 md:px-6">
            <div className="text-xs text-muted">{t.transcript.standing}</div>
            <div
              className={`mt-1.5 text-base font-bold ${
                !hasCompleted
                  ? "text-ink"
                  : failedCodes.length > 0
                  ? "text-danger"
                  : "text-success"
              }`}
            >
              {!hasCompleted
                ? lang === "ar"
                  ? "سجل فارغ"
                  : "Empty Record"
                : failedCodes.length > 0
                ? lang === "ar"
                  ? `رسوب نشط (${failedCodes.length})`
                  : `Active Retakes (${failedCodes.length})`
                : lang === "ar"
                ? "منتظم"
                : "Good Standing"}
            </div>
            <div className="mt-1 text-xs text-muted">
              {!hasCompleted
                ? lang === "ar"
                  ? "العبء المعتاد: 19 ساعة"
                  : "Standard cap: 19 cr"
                : student.current_gpa < 2.0
                ? lang === "ar"
                  ? "الحد الأقصى تحت الإنذار: 12 ساعة"
                  : "Probation cap: 12 cr"
                : student.current_gpa >= 3.0
                ? lang === "ar"
                  ? "الحد الأقصى للمتفوقين: 21 ساعة"
                  : "High-standing cap: 21 cr"
                : lang === "ar"
                ? "الحد الأقصى المعتاد: 19 ساعة"
                : "Standard cap: 19 cr"}
            </div>
          </div>

          <div className="py-6 md:ps-6">
            <div className="text-xs text-muted">
              {lang === "ar" ? "الساعات المسجلة حالياً" : "Currently Registered"}
            </div>
            <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-cobalt">
              {regCredits}
            </div>
            <div className="mt-1 text-xs text-muted">
              {student.registered_courses.length}{" "}
              {lang === "ar" ? "مقرر للفصل الحالي" : "courses this term"}
            </div>
          </div>
        </div>
      </section>

      {/* Main Content */}
      <section className="mx-auto max-w-6xl space-y-14 px-6 py-12">
        {/* Action Switcher (Underline Tabs, zero pills) */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-rule">
            <div className="flex gap-8">
              {(
                [
                  { id: "add", label: t.transcript.addCourseTitle },
                  { id: "import", label: t.transcript.backupTitle },
                  { id: "profile", label: t.transcript.profileTitle },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActivePanel(tab.id)}
                  className={`relative pb-3 text-sm transition-colors ${
                    activePanel === tab.id
                      ? "font-bold text-ink after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:bg-ink"
                      : "font-medium text-muted hover:text-ink"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {(student.completed_courses.length > 0 || student.registered_courses.length > 0) &&
              !confirmReset && (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="pb-3 text-xs font-medium text-danger hover:underline"
                >
                  {t.transcript.resetBtn}
                </button>
              )}
          </div>

          {confirmReset && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border border-danger/40 bg-danger-soft px-5 py-3.5 text-sm">
              <span className="font-medium text-danger">{t.transcript.resetConfirm}</span>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="border border-rule bg-surface px-4 py-1.5 text-xs font-semibold text-ink hover:bg-paper"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="button"
                  onClick={handleConfirmReset}
                  className="bg-red-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-red-800"
                >
                  {t.common.confirm}
                </button>
              </div>
            </div>
          )}

          {/* Panel 1: Add Course */}
          {activePanel === "add" && (
            <form
              noValidate
              onSubmit={handleAddCourse}
              className="rounded-b-xl border-x border-b border-rule bg-paper p-6"
            >
              <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
                <div className="md:col-span-5">
                  <label htmlFor="course-search" className="mb-1.5 block text-xs font-semibold text-muted">
                    {lang === "ar"
                      ? `ابحث في دليل الكلية (${filteredCatalog.length} مقرر)`
                      : `Search catalog (${filteredCatalog.length} courses)`}
                  </label>
                  <div className="relative">
                    <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                    <input
                      id="course-search"
                      type="text"
                      value={courseSearch}
                      onChange={(e) => {
                        setCourseSearch(e.target.value);
                        clearAddError("course");
                      }}
                      placeholder={t.transcript.searchCoursePlaceholder}
                      className="w-full border border-rule bg-surface py-2 ps-9 pe-3 text-sm text-ink focus:border-ink focus:outline-none"
                    />
                  </div>
                </div>

                <div className="md:col-span-7">
                  <label htmlFor="add-course" className="mb-1.5 block text-xs font-semibold text-muted">
                    {t.common.course}
                  </label>
                  <select
                    id="add-course"
                    value={selectedCode}
                    onChange={(e) => {
                      setSelectedCode(e.target.value);
                      clearAddError("course");
                    }}
                    aria-invalid={Boolean(addErrors.course)}
                    aria-describedby={addErrors.course ? "add-course-error" : undefined}
                    className={`w-full border ${
                      addErrors.course ? "border-danger" : "border-rule"
                    } bg-surface px-3 py-2 text-sm text-ink focus:border-ink focus:outline-none`}
                  >
                    {filteredCatalog.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code} — {c.name} ({c.credit_hours} {t.common.credits})
                      </option>
                    ))}
                    <option value="CUSTOM">
                      {lang === "ar" ? "إدخال مقرر مخصص يدوياً" : "Enter custom course manually"}
                    </option>
                  </select>
                  {addErrors.course && (
                    <p id="add-course-error" role="alert" className="mt-1.5 text-xs text-danger">
                      {addErrors.course}
                    </p>
                  )}
                </div>

                {(selectedCode === "CUSTOM" || !courses.length) && (
                  <>
                    <div className="md:col-span-3">
                      <label htmlFor="custom-code" className="mb-1.5 block text-xs font-semibold text-muted">
                        {t.transcript.courseCode}
                      </label>
                      <input
                        id="custom-code"
                        type="text"
                        value={customCode}
                        onChange={(e) => {
                          setCustomCode(e.target.value);
                          clearAddError("customCode");
                        }}
                        placeholder="CS101"
                        aria-invalid={Boolean(addErrors.customCode)}
                        aria-describedby={addErrors.customCode ? "custom-code-error" : undefined}
                        className={`w-full border ${
                          addErrors.customCode ? "border-danger" : "border-rule"
                        } bg-surface px-3 py-2 text-sm text-ink focus:border-ink focus:outline-none`}
                      />
                      {addErrors.customCode && (
                        <p id="custom-code-error" role="alert" className="mt-1.5 text-xs text-danger">
                          {addErrors.customCode}
                        </p>
                      )}
                    </div>
                    <div className="md:col-span-6">
                      <label htmlFor="custom-title" className="mb-1.5 block text-xs font-semibold text-muted">
                        {t.transcript.courseTitle}
                      </label>
                      <input
                        id="custom-title"
                        type="text"
                        value={customTitle}
                        onChange={(e) => {
                          setCustomTitle(e.target.value);
                          clearAddError("customTitle");
                        }}
                        placeholder={t.transcript.courseTitle}
                        aria-invalid={Boolean(addErrors.customTitle)}
                        aria-describedby={addErrors.customTitle ? "custom-title-error" : undefined}
                        className={`w-full border ${
                          addErrors.customTitle ? "border-danger" : "border-rule"
                        } bg-surface px-3 py-2 text-sm text-ink focus:border-ink focus:outline-none`}
                      />
                      {addErrors.customTitle && (
                        <p id="custom-title-error" role="alert" className="mt-1.5 text-xs text-danger">
                          {addErrors.customTitle}
                        </p>
                      )}
                    </div>
                    <div className="md:col-span-3">
                      <label htmlFor="custom-credits" className="mb-1.5 block text-xs font-semibold text-muted">
                        {t.transcript.creditHours}
                      </label>
                      <input
                        id="custom-credits"
                        type="number"
                        min={1}
                        max={6}
                        step={1}
                        value={customCredits}
                        onChange={(e) => {
                          setCustomCredits(e.target.value);
                          clearAddError("customCredits");
                        }}
                        aria-invalid={Boolean(addErrors.customCredits)}
                        aria-describedby={addErrors.customCredits ? "custom-credits-error" : undefined}
                        className={`w-full border ${
                          addErrors.customCredits ? "border-danger" : "border-rule"
                        } bg-surface px-3 py-2 text-sm text-ink focus:border-ink focus:outline-none`}
                      />
                      {addErrors.customCredits && (
                        <p id="custom-credits-error" role="alert" className="mt-1.5 text-xs text-danger">
                          {addErrors.customCredits}
                        </p>
                      )}
                    </div>
                  </>
                )}

                <div className="md:col-span-4">
                  <label htmlFor="add-status" className="mb-1.5 block text-xs font-semibold text-muted">
                    {t.common.status}
                  </label>
                  <select
                    id="add-status"
                    value={addStatus}
                    onChange={(e) => {
                      setAddStatus(e.target.value as "Complete" | "Registered");
                      clearAddError("status");
                      clearAddError("grade");
                    }}
                    aria-invalid={Boolean(addErrors.status)}
                    aria-describedby={addErrors.status ? "add-status-error" : undefined}
                    className={`w-full border ${
                      addErrors.status ? "border-danger" : "border-rule"
                    } bg-surface px-3 py-2 text-sm text-ink focus:border-ink focus:outline-none`}
                  >
                    <option value="Complete">{t.transcript.addCompleted}</option>
                    <option value="Registered">{t.transcript.addRegistered}</option>
                  </select>
                  {addErrors.status && (
                    <p id="add-status-error" role="alert" className="mt-1.5 text-xs text-danger">
                      {addErrors.status}
                    </p>
                  )}
                </div>

                <div className="md:col-span-4">
                  <label htmlFor="add-semester" className="mb-1.5 block text-xs font-semibold text-muted">
                    {t.transcript.semester}
                  </label>
                  <input
                    id="add-semester"
                    type="text"
                    value={addSemester}
                    onChange={(e) => {
                      setAddSemester(e.target.value);
                      clearAddError("semester");
                    }}
                    aria-invalid={Boolean(addErrors.semester)}
                    aria-describedby={addErrors.semester ? "add-semester-error" : undefined}
                    className={`w-full border ${
                      addErrors.semester ? "border-danger" : "border-rule"
                    } bg-surface px-3 py-2 text-sm text-ink focus:border-ink focus:outline-none`}
                  />
                  {addErrors.semester && (
                    <p id="add-semester-error" role="alert" className="mt-1.5 text-xs text-danger">
                      {addErrors.semester}
                    </p>
                  )}
                </div>

                {addStatus === "Complete" && (
                  <div className="md:col-span-2">
                    <label htmlFor="add-grade" className="mb-1.5 block text-xs font-semibold text-muted">
                      {t.transcript.grade}
                    </label>
                    <select
                      id="add-grade"
                      value={addGrade}
                      onChange={(e) => {
                        setAddGrade(e.target.value);
                        clearAddError("grade");
                      }}
                      aria-invalid={Boolean(addErrors.grade)}
                      aria-describedby={addErrors.grade ? "add-grade-error" : undefined}
                      className={`w-full border ${
                        addErrors.grade ? "border-danger" : "border-rule"
                      } bg-surface px-3 py-2 text-sm text-ink focus:border-ink focus:outline-none`}
                    >
                      {GRADE_OPTIONS.map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </select>
                    {addErrors.grade && (
                      <p id="add-grade-error" role="alert" className="mt-1.5 text-xs text-danger">
                        {addErrors.grade}
                      </p>
                    )}
                  </div>
                )}

                <div
                  className={`flex items-end ${
                    addStatus === "Complete" ? "md:col-span-2" : "md:col-span-4"
                  }`}
                >
                  <button
                    type="submit"
                    className="inline-flex w-full items-center justify-center gap-1.5 bg-ink px-4 py-2 text-sm font-semibold text-on-ink transition-colors hover:bg-ink/90"
                  >
                    <Plus className="h-4 w-4" />
                    {t.common.add}
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* Panel 2: Import & Backup */}
          {activePanel === "import" && (
            <div className="rounded-b-xl border-x border-b border-rule bg-paper p-6">
              <div className="flex flex-wrap gap-6 border-b border-rule pb-3 text-xs">
                {(
                  [
                    { id: "ai", label: t.transcript.uploadTitle },
                    { id: "paste", label: t.transcript.pastePortalTitle },
                    { id: "backup", label: `${t.transcript.exportJson} / CSV` },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setImportMode(m.id)}
                    className={
                      importMode === m.id
                        ? "font-bold text-ink underline underline-offset-8"
                        : "text-muted hover:text-ink"
                    }
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {importMode === "ai" && (
                <div className="mt-5 space-y-5">
                  <p className="text-sm text-muted">{t.transcript.uploadSubtitle}</p>

                  {/* BYOK Gemini API Key inline input for PDF/image parsing */}
                  <div className="rounded-lg border border-rule bg-surface p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                        <KeyRound className="h-3.5 w-3.5 text-muted" />
                        {t.transcript.apiKeyLabel}
                      </label>
                      {geminiApiKey && (
                        <span className="text-xs font-medium text-success">
                          {t.transcript.apiKeySaved}
                        </span>
                      )}
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      <div className="relative flex-1">
                        <input
                          type={showKey ? "text" : "password"}
                          value={keyDraft}
                          onChange={(e) => setKeyDraft(e.target.value)}
                          placeholder={t.transcript.apiKeyPlaceholder}
                          className="w-full border border-rule bg-surface py-2 ps-3 pe-9 font-mono text-xs text-ink focus:border-ink focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowKey((v) => !v)}
                          className="absolute end-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-ink"
                          aria-label={showKey ? "Hide API key" : "Show API key"}
                        >
                          {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={handleSaveApiKey}
                        className="bg-ink px-4 py-2 text-xs font-semibold text-on-ink hover:bg-ink/90"
                      >
                        {t.common.save}
                      </button>
                      {geminiApiKey && (
                        <button
                          type="button"
                          onClick={handleClearApiKey}
                          className="border border-rule bg-surface px-3 py-2 text-xs font-medium text-muted hover:border-ink hover:text-ink"
                        >
                          {t.transcript.clearApiKey}
                        </button>
                      )}
                    </div>
                    <p className="mt-2 text-xs text-muted">{t.transcript.apiKeyHint}</p>
                    {keySavedFlash && (
                      <p className="mt-1 text-xs font-medium text-success">
                        {t.transcript.apiKeySaved}
                      </p>
                    )}
                  </div>

                  <label className="flex cursor-pointer items-center justify-center gap-3 border border-dashed border-muted bg-surface px-6 py-8 text-sm text-ink transition-colors hover:border-ink">
                    {uploading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>{t.transcript.parsing}</span>
                      </>
                    ) : (
                      <>
                        <Upload className="h-4 w-4" />
                        <span>
                          {lang === "ar"
                            ? "اختر ملف PDF أو صورة (PNG, JPG) — بحد أقصى 10 ميجابايت"
                            : "Choose a PDF or image (PNG, JPG) — up to 10 MB"}
                        </span>
                      </>
                    )}
                    <input
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg,.webp"
                      disabled={uploading}
                      className="hidden"
                      onChange={(e) => {
                        handleUploadTranscript(e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                  </label>
                </div>
              )}

              {importMode === "paste" && (
                <div className="mt-5 space-y-3">
                  <p className="text-sm text-muted">{t.transcript.pastePortalSubtitle}</p>
                  <textarea
                    value={portalText}
                    onChange={(e) => setPortalText(e.target.value)}
                    rows={5}
                    placeholder={"02-24-00101\tLinear Algebra\tFall 2023/2024\t3\tB+\tComplete"}
                    className="w-full border border-rule bg-surface p-3 font-mono text-xs text-ink focus:border-ink focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={parsingPaste || !portalText.trim()}
                    aria-busy={parsingPaste}
                    onClick={handleParsePaste}
                    className="inline-flex items-center gap-2 bg-ink px-5 py-2.5 text-sm font-semibold text-on-ink hover:bg-ink/90 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {parsingPaste && <Loader2 className="h-4 w-4 animate-spin" />}
                    {parsingPaste ? t.transcript.parsing : t.transcript.parsePortalBtn}
                  </button>
                </div>
              )}

              {importMode === "backup" && (
                <div className="mt-5 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={handleExportJson}
                    className="inline-flex items-center gap-2 border border-ink bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-paper"
                  >
                    <Download className="h-4 w-4" />
                    {t.transcript.exportJson}
                  </button>
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="inline-flex items-center gap-2 border border-rule bg-surface px-4 py-2 text-sm font-semibold text-ink hover:border-ink"
                  >
                    <Download className="h-4 w-4" />
                    {t.transcript.exportCsv}
                  </button>
                  <label className="inline-flex cursor-pointer items-center gap-2 bg-ink px-4 py-2 text-sm font-semibold text-on-ink hover:bg-ink/90">
                    <Upload className="h-4 w-4" />
                    {t.transcript.importJson}
                    <input
                      type="file"
                      accept=".json"
                      className="hidden"
                      onChange={(e) => {
                        handleImportJson(e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                  </label>
                </div>
              )}

              {feedback && (
                <p
                  role={feedback.type === "err" ? "alert" : "status"}
                  aria-live={feedback.type === "err" ? "assertive" : "polite"}
                  className={`mt-4 border-s-2 ps-3 text-sm ${
                    feedback.type === "ok"
                      ? "border-success text-success"
                      : "border-danger text-danger"
                  }`}
                >
                  {feedback.text}
                </p>
              )}
            </div>
          )}

          {/* Panel 3: Student Profile + Academic Year + Gemini API Key */}
          {activePanel === "profile" && (
            <div className="space-y-6 rounded-b-xl border-x border-b border-rule bg-paper p-6">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-muted">
                    {t.transcript.nameLabel}
                  </label>
                  <input
                    type="text"
                    value={profName}
                    onChange={(e) => setProfName(e.target.value)}
                    className="w-full border border-rule bg-surface px-3 py-2 text-sm text-ink focus:border-ink focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-muted">
                    {t.transcript.studentIdLabel}
                  </label>
                  <input
                    type="text"
                    value={profId}
                    onChange={(e) => setProfId(e.target.value)}
                    placeholder="2401246443"
                    className="w-full border border-rule bg-surface px-3 py-2 font-mono text-sm text-ink focus:border-ink focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-muted">
                    {t.transcript.academicYearLabel}
                  </label>
                  <input
                    type="text"
                    value={profYear}
                    onChange={(e) => setProfYear(e.target.value)}
                    placeholder={t.transcript.academicYearPlaceholder}
                    className="w-full border border-rule bg-surface px-3 py-2 font-mono text-sm text-ink focus:border-ink focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-muted">
                    {t.transcript.majorLabel}
                  </label>
                  <input
                    type="text"
                    value={profMajor}
                    onChange={(e) => setProfMajor(e.target.value)}
                    className="w-full border border-rule bg-surface px-3 py-2 text-sm text-ink focus:border-ink focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={handleSaveProfile}
                  className="bg-ink px-5 py-2 text-sm font-semibold text-on-ink hover:bg-ink/90"
                >
                  {t.common.save}
                </button>
                {profSaved && (
                  <span className="text-xs font-medium text-success">{t.common.saved}</span>
                )}
              </div>

              {/* BYOK Gemini API Key inside Profile Panel */}
              <div className="border-t border-rule pt-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                    <KeyRound className="h-3.5 w-3.5 text-muted" />
                    {t.transcript.apiKeyLabel}
                  </label>
                  {geminiApiKey && (
                    <span className="text-xs font-medium text-success">
                      {t.transcript.apiKeySaved}
                    </span>
                  )}
                </div>
                <div className="mt-2.5 flex max-w-xl flex-wrap gap-2">
                  <div className="relative flex-1">
                    <input
                      type={showKey ? "text" : "password"}
                      value={keyDraft}
                      onChange={(e) => setKeyDraft(e.target.value)}
                      placeholder={t.transcript.apiKeyPlaceholder}
                      className="w-full border border-rule bg-surface py-2 ps-3 pe-9 font-mono text-xs text-ink focus:border-ink focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowKey((v) => !v)}
                      className="absolute end-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-ink"
                      aria-label={showKey ? "Hide API key" : "Show API key"}
                    >
                      {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={handleSaveApiKey}
                    className="bg-ink px-4 py-2 text-xs font-semibold text-on-ink hover:bg-ink/90"
                  >
                    {t.common.save}
                  </button>
                  {geminiApiKey && (
                    <button
                      type="button"
                      onClick={handleClearApiKey}
                      className="border border-rule bg-surface px-3 py-2 text-xs font-medium text-muted hover:border-ink hover:text-ink"
                    >
                      {t.transcript.clearApiKey}
                    </button>
                  )}
                </div>
                <p className="mt-2 text-xs text-muted">{t.transcript.apiKeyHint}</p>
                {keySavedFlash && (
                  <p className="mt-1 text-xs font-medium text-success">
                    {t.transcript.apiKeySaved}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Completed Courses Table */}
        <div>
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-ink pb-3">
            <h2 className="text-lg font-bold text-ink">
              {t.transcript.completedTab} ({student.completed_courses.length})
            </h2>
            <span className="text-xs text-muted">
              {lang === "ar"
                ? "النقاط = وزن التقدير × عدد الساعات (المادة 9)"
                : "Points = Grade Weight × Credit Hours (Article 9)"}
            </span>
          </div>

          {student.completed_courses.length === 0 ? (
            <div className="border-b border-rule py-14 text-center">
              <p className="text-sm font-semibold text-ink">{t.transcript.emptyCompleted}</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-start text-sm">
                <thead>
                  <tr className="border-b border-rule text-xs text-muted">
                    <th className="py-3 pe-4 text-start font-semibold">{t.transcript.courseCode}</th>
                    <th className="px-4 py-3 text-start font-semibold">{t.transcript.courseTitle}</th>
                    <th className="px-4 py-3 text-start font-semibold">{t.transcript.creditHours}</th>
                    <th className="px-4 py-3 text-start font-semibold">{t.transcript.semester}</th>
                    <th className="px-4 py-3 text-start font-semibold">{t.transcript.grade}</th>
                    <th className="px-4 py-3 text-start font-semibold">{t.transcript.points}</th>
                    <th className="px-4 py-3 text-start font-semibold">{t.common.status}</th>
                    <th className="py-3 ps-4 text-end font-semibold">{t.transcript.actions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule">
                  {student.completed_courses.map((c, idx) => {
                    const pts = calculateCoursePoints(c.grade, c.credit_hours);
                    const passed = isPassingGrade(c.grade);
                    return (
                      <tr key={`${c.course_code}-${idx}`}>
                        <td className="py-3 pe-4 font-mono text-xs text-muted">{c.course_code}</td>
                        <td className="px-4 py-3 font-medium text-ink">{c.course_title}</td>
                        <td className="px-4 py-3">
                          <input
                            type="number"
                            min={0}
                            max={6}
                            value={c.credit_hours}
                            onChange={(e) =>
                              handleUpdateCompleted(idx, {
                                credit_hours: Math.max(0, Math.min(6, Number(e.target.value))),
                              })
                            }
                            className="w-14 border border-rule bg-surface px-2 py-1 text-center font-mono text-xs tabular-nums text-ink focus:border-ink focus:outline-none"
                          />
                        </td>
                        <td className="px-4 py-3">
                          <input
                            type="text"
                            value={c.semester}
                            onChange={(e) =>
                              handleUpdateCompleted(idx, { semester: e.target.value })
                            }
                            className="w-32 border border-rule bg-surface px-2 py-1 text-xs text-ink focus:border-ink focus:outline-none"
                          />
                        </td>
                        <td className="px-4 py-3">
                          <select
                            value={c.grade}
                            onChange={(e) => handleUpdateCompleted(idx, { grade: e.target.value })}
                            className="border border-rule bg-surface px-2 py-1 font-mono text-xs font-semibold text-ink focus:border-ink focus:outline-none"
                          >
                            {GRADE_OPTIONS.map((g) => (
                              <option key={g} value={g}>
                                {g}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs tabular-nums text-ink">
                          {pts.toFixed(3)}
                        </td>
                        <td
                          className={`px-4 py-3 text-xs font-semibold ${
                            passed ? "text-success" : "text-danger"
                          }`}
                        >
                          {passed
                            ? lang === "ar"
                              ? "ناجح"
                              : "Passed"
                            : lang === "ar"
                            ? "راسب"
                            : "Failed"}
                        </td>
                        <td className="py-3 ps-4 text-end">
                          <button
                            type="button"
                            onClick={() => handleDeleteCompleted(idx)}
                            className="p-1 text-muted hover:text-danger"
                            aria-label={t.common.delete}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Registered Courses */}
        <div>
          <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-ink pb-3">
            <h2 className="text-lg font-bold text-ink">
              {t.transcript.registeredTab} ({student.registered_courses.length})
            </h2>
            {student.registered_courses.length > 0 && (
              <button
                type="button"
                onClick={() => setFinalizeOpen((v) => !v)}
                className="text-xs font-semibold text-cobalt hover:underline"
              >
                {finalizeOpen ? t.common.close : t.transcript.finalizeSemesterBtn}
              </button>
            )}
          </div>

          {student.registered_courses.length === 0 ? (
            <div className="border-b border-rule py-10 text-center text-sm text-muted">
              {t.transcript.emptyRegistered}
            </div>
          ) : (
            <div className="divide-y divide-rule border-b border-rule">
              {student.registered_courses.map((r, idx) => (
                <div
                  key={`${r.course_code}-${idx}`}
                  className="flex flex-wrap items-center justify-between gap-4 py-3.5 text-sm"
                >
                  <div className="flex flex-wrap items-baseline gap-4">
                    <span className="font-mono text-xs text-muted">{r.course_code}</span>
                    <span className="font-medium text-ink">{r.course_title}</span>
                    <span className="font-mono text-xs text-muted">
                      {r.credit_hours} {t.common.credits}
                    </span>
                    <span className="text-xs text-muted">{r.semester}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteRegistered(idx)}
                    className="p-1 text-muted hover:text-danger"
                    aria-label={t.common.delete}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {finalizeOpen && student.registered_courses.length > 0 && (
            <div className="mt-4 rounded-xl border border-rule bg-paper p-6">
              <h3 className="text-sm font-bold text-ink">{t.transcript.finalizeConfirm}</h3>
              <div className="mt-4 divide-y divide-rule">
                {student.registered_courses.map((r, idx) => (
                  <div key={idx} className="flex items-center justify-between gap-4 py-2.5 text-sm">
                    <span>
                      <span className="me-2 font-mono text-xs text-muted">{r.course_code}</span>
                      {r.course_title} ({r.credit_hours} {t.common.credits})
                    </span>
                    <select
                      value={finalGrades[idx] || "B"}
                      onChange={(e) =>
                        setFinalGrades((prev) => ({ ...prev, [idx]: e.target.value }))
                      }
                      className="border border-rule bg-surface px-3 py-1 font-mono text-xs font-semibold text-ink"
                    >
                      {GRADE_OPTIONS.map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={handleFinalizeSemester}
                className="mt-5 bg-ink px-6 py-2.5 text-sm font-semibold text-on-ink hover:bg-ink/90"
              >
                {t.common.confirm}
              </button>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
