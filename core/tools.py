from contextlib import contextmanager
from contextvars import ContextVar
from typing import List, Dict, Optional, Any
import json
from pathlib import Path
from config import (
    GRADE_POINTS,
    PROBATION_GPA_THRESHOLD,
    HONORS_GPA_THRESHOLD,
    MIN_CREDIT_HOURS_PER_SEMESTER,
    NORMAL_MAX_CREDIT_HOURS,
    HONOR_MAX_CREDIT_HOURS,
    PROBATION_MAX_CREDIT_HOURS,
    TOTAL_GRADUATION_CREDITS,
    STUDENT_RECORD_PATH,
    COURSE_CATALOG_PATH,
    get_student_record_path
)
from utils.transcript_parser import load_student_record, load_course_catalog, StudentRecord, CourseCatalog

_student_override: ContextVar[Optional[StudentRecord]] = ContextVar(
    "student_override", default=None
)

@contextmanager
def student_record_context(record: Optional[StudentRecord]):
    """Request-scoped override for stateless API execution without touching disk."""
    if record is None:
        yield
        return
    token = _student_override.set(record)
    try:
        yield
    finally:
        _student_override.reset(token)

def _get_active_student() -> StudentRecord:
    """Helper to load the current active student record (request-scoped or local file)."""
    override = _student_override.get()
    if override is not None:
        return override
    return load_student_record(get_student_record_path())

def _get_active_catalog() -> CourseCatalog:
    """Helper to load the active course catalog."""
    return load_course_catalog(COURSE_CATALOG_PATH)

def calculate_projected_gpa(
    new_courses: List[Dict[str, Any]],
    repeat_courses: Optional[List[Dict[str, Any]]] = None
) -> Dict[str, Any]:
    """
    يحسب المعدل التراكمي المتوقع (Projected GPA) بدقة متناهية بناءً على التقديرات المتوقعة لمقررات الفصل القادم أو المقررات المعادة.
    
    Args:
        new_courses: قائمة بالمقررات الجديدة وتقديراتها المتوقعة.
                     مثال: [{"course_code": "CS301", "credit_hours": 3, "expected_grade": "A"}, {"course_code": "CS302", "credit_hours": 3, "expected_grade": "B+"}]
        repeat_courses: قائمة بالمقررات المعادة لاستبدال درجات سابقة (خصوصاً الرسوب F أو لتحسين المعدل).
                     مثال: [{"course_code": "CS205", "credit_hours": 3, "old_grade": "F", "new_grade": "B+"}]
                     
    Returns:
        قاموس يحتوي على المعدل الحالي، المعدل المتوقع، معدل الفصل، وفارق التغير في الساعات والنقاط.
    """
    student = _get_active_student()
    repeat_courses = repeat_courses or []

    # Repetition rules & Bylaws Article 18: only passed unique courses enter the
    # baseline GPA denominator and quality points.
    unique_courses = student.get_latest_unique_courses()
    passed_before = [
        c for c in unique_courses.values()
        if (c.passed if c.passed is not None else c.check_passed())
    ]
    attempted_credits_before = sum(c.credit_hours for c in passed_before)
    total_quality_points = sum(
        (c.points if c.points is not None else c.calculate_points())
        for c in passed_before
    )

    current_gpa = student.current_gpa if student.current_gpa > 0 else (
        round(total_quality_points / attempted_credits_before, 4) if attempted_credits_before > 0 else 0.0
    )

    # Process repeats: align with Bylaws Article 18 (F-graded courses excluded from denominator)
    failing_grades = {"F", "(F)", "FW", "ABS", "N/A", ""}
    adjusted_quality_points = total_quality_points
    adjusted_attempted_credits = attempted_credits_before

    repeat_details = []
    for r in repeat_courses:
        code = r.get("course_code", "").strip().upper()
        old_grade = r.get("old_grade", "F").strip().upper()
        new_grade = r.get("new_grade", "A").strip().upper()
        credit = int(r.get("credit_hours", 3))

        existing = unique_courses.get(code)
        was_passed = (
            (existing.passed if existing.passed is not None else existing.check_passed())
            if existing is not None
            else (old_grade not in failing_grades)
        )
        will_pass = new_grade not in failing_grades

        old_points = (
            (
                existing.points
                if existing is not None and existing.points is not None
                else (existing.calculate_points() if existing is not None else GRADE_POINTS.get(old_grade, 0.0) * credit)
            )
            if was_passed
            else 0.0
        )
        new_points = (GRADE_POINTS.get(new_grade, 0.0) * credit) if will_pass else 0.0

        if was_passed and will_pass:
            adjusted_quality_points = adjusted_quality_points - old_points + new_points
        elif not was_passed and will_pass:
            adjusted_quality_points += new_points
            adjusted_attempted_credits += credit
        elif was_passed and not will_pass:
            adjusted_quality_points -= old_points
            adjusted_attempted_credits = max(0, adjusted_attempted_credits - credit)

        repeat_details.append({
            "course_code": code,
            "old_grade": old_grade,
            "new_grade": new_grade,
            "points_diff": round(new_points - old_points, 4)
        })

    # Process new / registered courses
    sem_quality_points = 0.0
    sem_credits = 0
    cum_new_quality_points = 0.0
    cum_new_credits = 0
    new_details = []

    for nc in new_courses:
        code = nc.get("course_code", "").upper()
        credit = int(nc.get("credit_hours", 3))
        grade = nc.get("expected_grade", "B").strip().upper()
        pt_rate = GRADE_POINTS.get(grade, 0.0)
        course_pts = pt_rate * credit

        sem_quality_points += course_pts
        sem_credits += credit
        if grade not in failing_grades:
            cum_new_quality_points += course_pts
            cum_new_credits += credit
        new_details.append({
            "course_code": code,
            "credit_hours": credit,
            "grade": grade,
            "points": round(course_pts, 4)
        })

    total_quality_points_after = adjusted_quality_points + cum_new_quality_points
    total_attempted_credits_after = adjusted_attempted_credits + cum_new_credits

    projected_gpa = round(total_quality_points_after / total_attempted_credits_after, 4) if total_attempted_credits_after > 0 else 0.0
    semester_gpa = round(sem_quality_points / sem_credits, 4) if sem_credits > 0 else 0.0
    gpa_diff = round(projected_gpa - current_gpa, 4)

    return {
        "student_name": student.student_name,
        "current_gpa": current_gpa,
        "projected_gpa": projected_gpa,
        "gpa_difference": gpa_diff,
        "semester_gpa": semester_gpa,
        "semester_credit_hours": sem_credits,
        "total_attempted_credits_before": attempted_credits_before,
        "total_attempted_credits_after": total_attempted_credits_after,
        "new_courses_analyzed": new_details,
        "repeats_analyzed": repeat_details,
        "status_evaluation": (
            f"سيرتفع المعدل بمقدار +{gpa_diff}" if gpa_diff > 0
            else f"سينخفض المعدل بمقدار {gpa_diff}" if gpa_diff < 0
            else "سيبقى المعدل كما هو دون تغيير"
        )
    }

def get_eligible_courses(target_semester_only: bool = True) -> Dict[str, Any]:
    """
    يتحقق من سجل الطالب مقارنة بدليل المقررات ويستخرج المواد المؤهلة بفلترة ذكية سريعة في بايثون:
    1. المقررات الموصى بإعادتها فوراً كأولوية قصوى (الرسوب F).
    2. أفضل مقررات مقترحة للفصل القادم (15-18 ساعة) حسب المستوى الأكاديمي والمتطلبات.
    3. تقليل حجم البيانات المرجعة لتسريع استجابة النموذج وتفادي الضغط على السيرفر.
    
    Args:
        target_semester_only: عند تفعيلها يتم إرجاع جدول مقترح مقتضب للفصل القادم بدلاً من كامل الكتالوج.
    """
    student = _get_active_student()
    catalog = _get_active_catalog()

    passed_codes = {c.strip().upper() for c in student.get_passed_course_codes()}
    failed_codes_raw = student.get_failed_course_codes()
    failed_codes = {c.strip().upper() for c in failed_codes_raw}
    registered_codes = {r.course_code.strip().upper() for r in student.registered_courses}

    urgent_retakes = []
    for f_code in failed_codes_raw:
        course = catalog.get_course(f_code)
        urgent_retakes.append({
            "course_code": course.code if course else f_code,
            "course_name": course.name if course else f_code,
            "credit_hours": course.credit_hours if course else 3,
            "reason": "مقرر رسب فيه الطالب سابقاً ويجب إعادته فوراً لفتح المتطلبات ورفع المعدل"
        })

    eligible_courses = []
    blocked_courses = []

    for course in catalog.courses:
        code_upper = course.code.strip().upper()
        if code_upper in passed_codes:
            continue

        if code_upper in registered_codes:
            continue

        if code_upper in failed_codes:
            eligible_courses.append({
                "code": course.code,
                "name": course.name,
                "credit_hours": course.credit_hours,
                "department": course.department,
                "category": course.category,
                "level": course.level,
                "status": "مقرر للإعادة (Repeat Failed Course)",
                "prerequisites": course.prerequisites
            })
            continue

        missing_prereqs = [p for p in course.prerequisites if p.strip().upper() not in passed_codes]

        if not missing_prereqs:
            eligible_courses.append({
                "code": course.code,
                "name": course.name,
                "credit_hours": course.credit_hours,
                "department": course.department,
                "category": course.category,
                "level": course.level,
                "status": "متاح للتسجيل (Eligible)",
                "prerequisites": course.prerequisites
            })
        else:
            blocked_courses.append({
                "code": course.code,
                "name": course.name,
                "credit_hours": course.credit_hours,
                "missing_prerequisites": missing_prereqs
            })

    # Fast Python Pre-filtering for LLM context minimization
    if target_semester_only:
        target_level = student.academic_level

        # Exclude urgent retakes from new recommendations to avoid double-counting credits
        non_retake_eligible = [
            c for c in eligible_courses
            if c["code"].strip().upper() not in failed_codes
        ]

        # Filter: Core mandatory courses of current/lower level first (up to 5)
        core_recs = [
            c for c in non_retake_eligible
            if "إجباري" in c.get("category", "") and c.get("level", 1) <= target_level
        ][:5]

        # Top 2 elective choices
        elec_recs = [
            c for c in non_retake_eligible
            if "اختياري" in c.get("category", "")
        ][:2]

        top_schedule = core_recs + elec_recs
        remaining_slots = max(0, 5 - len(urgent_retakes))
        total_rec_credits = (
            sum(u["credit_hours"] for u in urgent_retakes)
            + sum(c["credit_hours"] for c in top_schedule[:remaining_slots])
        )

        return {
            "student_name": student.student_name,
            "academic_level": target_level,
            "eligible_courses_count": len(eligible_courses),
            "urgent_retakes": urgent_retakes,
            "recommended_schedule": [
                {"code": c["code"], "name": c["name"], "credits": c["credit_hours"], "type": c["category"]}
                for c in top_schedule
            ],
            "total_recommended_credits": total_rec_credits,
            "blocked_courses": blocked_courses[:3],
            "filter_note": "تمت فلترة المواد مسبقاً في بايثون لاقتراح أفضل 5-6 مواد للفصل القادم دون تكرار المقررات المعادة."
        }

    return {
        "student_name": student.student_name,
        "completed_passed_credits": student.total_completed_credits,
        "eligible_courses_count": len(eligible_courses),
        "urgent_retakes": urgent_retakes,
        "eligible_courses": eligible_courses,
        "blocked_courses": blocked_courses
    }

def analyze_academic_standing() -> Dict[str, Any]:
    """
    يحلل الوضع الأكاديمي الحالي للطالب:
    - الحد الأدنى والأقصى للعبء الدراسي المسموح بالتسجيل فيه للفصل القادم.
    - حالة الإنذار الأكاديمي (Academic Probation) إن وجدت.
    - أهلية مرتبة الشرف (Honors Degree).
    - نسبة إنجاز متطلبات التخرج (132 ساعة).
    
    Returns:
        تقرير بالحالة الأكاديمية والحدود المسموح بها للساعات والتوصيات الإرشادية.
    """
    student = _get_active_student()
    gpa = student.current_gpa
    completed_credits = student.total_completed_credits
    has_any_courses = len(student.completed_courses) > 0

    is_probation = has_any_courses and (gpa < PROBATION_GPA_THRESHOLD)
    has_f_grades = len(student.get_failed_course_codes()) > 0

    # Determine credit limits based on college bylaws
    if not has_any_courses:
        max_credits = NORMAL_MAX_CREDIT_HOURS
        min_credits = MIN_CREDIT_HOURS_PER_SEMESTER
        standing_desc = "طالب مستجد / سجل جديد (لا توجد درجات مسجلة بعد)"
        guidance = "ابدأ بإضافة مقرراتك المنجزة أو المسجلة من تبويب (السجل الأكاديمي) ليتم حساب معدلك واقتراح خطتك بدقة."
    elif is_probation:
        max_credits = PROBATION_MAX_CREDIT_HOURS
        min_credits = MIN_CREDIT_HOURS_PER_SEMESTER
        standing_desc = "تحت الإنذار الأكاديمي (Academic Probation) - المعدل أقل من 2.00"
        guidance = "يجب التركيز على إعادة المقررات التي حصلت فيها على درجات متدنية لتفادي استمرار الإنذار وفصلك."
    elif gpa >= 3.00:
        max_credits = HONOR_MAX_CREDIT_HOURS
        min_credits = MIN_CREDIT_HOURS_PER_SEMESTER
        standing_desc = "حالة أكاديمية متميزة (Good Standing with Honors eligibility)"
        guidance = "معدلك يؤهلك لتسجيل عبء دراسي استثنائي يصل إلى 21 ساعة معتمدة إذا أردت تسريع التخرج."
    else:
        max_credits = NORMAL_MAX_CREDIT_HOURS
        min_credits = MIN_CREDIT_HOURS_PER_SEMESTER
        standing_desc = "حالة أكاديمية جيدة (Good Standing)"
        guidance = f"العبء الدراسي المعتاد هو من {MIN_CREDIT_HOURS_PER_SEMESTER} إلى {NORMAL_MAX_CREDIT_HOURS} ساعة معتمدة."

    # Honors eligibility (Article 22): GPA >= 3.666 and NO F grades throughout academic history
    if not has_any_courses:
        honors_eligible = True
        honors_reason = f"لم يتم إدخال درجات بعد؛ حافظ على معدل {HONORS_GPA_THRESHOLD} فأكثر دون رسوب للتأهل لمرتبة الشرف"
    else:
        honors_eligible = (gpa >= HONORS_GPA_THRESHOLD) and (not has_f_grades)
        honors_reason = "مؤهل لمرتبة الشرف" if honors_eligible else (
            "غير مؤهل لمرتبة الشرف بسبب وجود رسوب سابق (درجة F)" if has_f_grades
            else f"المعدل الحالي أقل من {HONORS_GPA_THRESHOLD} المشترط لمرتبة الشرف وفق المادة 22"
        )

    remaining_credits = max(0, TOTAL_GRADUATION_CREDITS - completed_credits)
    progress_percentage = round((completed_credits / TOTAL_GRADUATION_CREDITS) * 100, 1)

    return {
        "student_id": student.student_id,
        "student_name": student.student_name,
        "current_gpa": gpa,
        "completed_credits": completed_credits,
        "remaining_credits_for_graduation": remaining_credits,
        "graduation_progress_pct": progress_percentage,
        "academic_standing": standing_desc,
        "is_under_probation": is_probation,
        "allowed_min_credits": min_credits,
        "allowed_max_credits": max_credits,
        "honors_degree_eligible": honors_eligible,
        "honors_note": honors_reason,
        "advisor_guidance": guidance
    }


def _normalize_search_text(text: str) -> str:
    """Normalizes Arabic and English text for tolerant course lookup."""
    s = (text or "").strip().lower()
    for src, dst in (("أ", "ا"), ("إ", "ا"), ("آ", "ا"), ("ة", "ه"), ("ى", "ي"), ("ؤ", "و"), ("ئ", "ي")):
        s = s.replace(src, dst)
    for ch in ("-", "_", "(", ")", "/", ":", "،", ","):
        s = s.replace(ch, " ")
    return " ".join(s.split())


def lookup_course_info(query: str) -> Dict[str, Any]:
    """
    يبحث في دليل المقررات (Course Catalog) عن أي مقرر باستخدام اسمه بالعربية أو الإنجليزية أو رمزه/كوده،
    ويُرجع تفاصيله الكاملة: المتطلبات السابقة (بالكود والاسم)، سلسلة المتطلبات، المقررات التي يفتحها،
    الساعات المعتمدة، المستوى، الوصف، وهل الطالب الحالي مؤهل لتسجيله أم لا.

    Args:
        query: اسم المقرر (جزئي أو كامل، عربي أو إنجليزي) أو كوده. مثال: "big data" أو "تحليلات البيانات الضخمة" أو "02-24-01401".
    """
    catalog = _get_active_catalog()
    student = _get_active_student()

    passed_codes = {c.strip().upper() for c in student.get_passed_course_codes()}
    failed_codes = {c.strip().upper() for c in student.get_failed_course_codes()}
    registered_codes = {r.course_code.strip().upper() for r in student.registered_courses}

    norm_query = _normalize_search_text(query)
    if not norm_query:
        return {"query": query, "found": False, "matches": [], "message": "يرجى إدخال اسم المقرر أو كوده للبحث."}

    query_tokens = [t for t in norm_query.split() if len(t) > 1 or t.isdigit()]
    catalog_by_code = {c.code.strip().upper(): c for c in catalog.courses}

    # Precompute reverse map: course_code -> courses that require it
    unlocks_map: Dict[str, List[Dict[str, str]]] = {}
    for c in catalog.courses:
        for prereq in c.prerequisites:
            p_up = prereq.strip().upper()
            unlocks_map.setdefault(p_up, []).append({"code": c.code, "name": c.name})

    scored: List[tuple[int, Any]] = []
    for c in catalog.courses:
        code_norm = _normalize_search_text(c.code)
        name_norm = _normalize_search_text(c.name)
        desc_norm = _normalize_search_text(c.description)
        dept_norm = _normalize_search_text(c.department)
        cat_norm = _normalize_search_text(c.category)

        score = 0
        if norm_query == code_norm or query.strip().upper() == c.code.strip().upper():
            score += 100
        elif norm_query in code_norm:
            score += 70

        if norm_query in name_norm:
            score += 80

        if query_tokens:
            name_hits = sum(1 for t in query_tokens if t in name_norm or t in code_norm)
            if name_hits == len(query_tokens):
                score += 60
            elif name_hits > 0:
                score += name_hits * 20

            desc_hits = sum(1 for t in query_tokens if t in desc_norm or t in dept_norm or t in cat_norm)
            if desc_hits > 0 and score == 0:
                score += desc_hits * 5

        if score > 0:
            scored.append((score, c))

    scored.sort(key=lambda item: (-item[0], item[1].level, item[1].code))
    top_courses = [c for _, c in scored[:5]]

    if not top_courses:
        return {
            "query": query,
            "found": False,
            "matches": [],
            "total_catalog_courses": len(catalog.courses),
            "message": f"لم يتم العثور على مقرر يطابق '{query}' في دليل المقررات."
        }

    matches = []
    for c in top_courses:
        code_up = c.code.strip().upper()
        prereq_details = []
        missing_prereqs = []
        for p_code in c.prerequisites:
            p_up = p_code.strip().upper()
            p_course = catalog_by_code.get(p_up)
            p_name = p_course.name if p_course else p_code
            is_passed = p_up in passed_codes
            entry = {
                "code": p_course.code if p_course else p_code,
                "name": p_name,
                "completed_by_student": is_passed,
            }
            prereq_details.append(entry)
            if not is_passed:
                missing_prereqs.append({"code": entry["code"], "name": entry["name"]})

        if code_up in passed_codes:
            student_status = "مجتاز بنجاح (Passed)"
        elif code_up in registered_codes:
            student_status = "مسجل حالياً (Currently Registered)"
        elif code_up in failed_codes:
            student_status = "راسب ويتطلب إعادة (Failed - Repeat Required)"
        elif not missing_prereqs:
            student_status = "متاح للتسجيل الآن (Eligible)"
        else:
            student_status = "غير متاح حالياً لعدم استيفاء المتطلبات السابقة (Blocked)"

        matches.append({
            "code": c.code,
            "name": c.name,
            "credit_hours": c.credit_hours,
            "level": c.level,
            "department": c.department,
            "category": c.category,
            "description": c.description,
            "prerequisites": prereq_details,
            "has_prerequisites": len(prereq_details) > 0,
            "missing_prerequisites_for_student": missing_prereqs,
            "student_eligibility_status": student_status,
            "unlocks_courses": unlocks_map.get(code_up, []),
        })

    return {
        "query": query,
        "found": True,
        "matches_count": len(matches),
        "matches": matches,
    }


# Export list of callable functions for the GenAI agent
ADVISOR_TOOLS = [
    calculate_projected_gpa,
    get_eligible_courses,
    analyze_academic_standing,
    lookup_course_info,
]
