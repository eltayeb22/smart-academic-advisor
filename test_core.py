import sys
from pathlib import Path

# Add project root to sys.path
sys.path.insert(0, str(Path(__file__).resolve().parent))

from config import COURSE_CATALOG_PATH, EXAMPLE_STUDENT_RECORD_PATH, get_student_record_path
from utils.transcript_parser import (
    CourseRecord,
    RegisteredCourseRecord,
    StudentRecord,
    load_course_catalog,
    load_student_record,
)
from utils.transcript_importer import (
    export_courses_csv,
    export_student_record_json,
    parse_pasted_portal_text,
    parse_uploaded_csv,
    parse_uploaded_json,
)
from core.tools import (
    analyze_academic_standing,
    calculate_projected_gpa,
    get_eligible_courses,
    student_record_context,
)
from core.rag_engine import search_college_bylaws
from utils.pdf_loader import split_text_into_chunks


def test_system():
    print("--- 1. Testing Student Record & Catalog Loading ---")
    student = load_student_record(get_student_record_path())
    starter = load_student_record(EXAMPLE_STUDENT_RECORD_PATH)
    catalog = load_course_catalog(COURSE_CATALOG_PATH)
    print(f"Active Student: {student.student_name} | Completed: {len(student.completed_courses)} | GPA: {student.current_gpa}")
    print(f"Starter Template Completed: {len(starter.completed_courses)} (empty by design)")
    print(f"Catalog Total Courses: {len(catalog.courses)}")
    assert len(starter.completed_courses) == 0
    assert len(starter.registered_courses) == 0
    assert len(catalog.courses) > 0

    print("\n--- 2. Testing Academic Standing Analysis ---")
    standing = analyze_academic_standing()
    print(f"Standing: {standing['academic_standing']}")
    print(f"Max Credits: {standing['allowed_max_credits']}")
    print(f"Honors Note: {standing['honors_note']}")
    assert standing["allowed_max_credits"] in (12, 19, 21)
    if len(student.completed_courses) == 0:
        assert standing["is_under_probation"] is False
        assert standing["allowed_max_credits"] == 19

    print("\n--- 3. Testing Eligible Courses (Prerequisites check) ---")
    eligibility = get_eligible_courses()
    print(f"Eligible courses count: {eligibility['eligible_courses_count']}")
    print(f"Urgent retakes: {[u['course_code'] for u in eligibility['urgent_retakes']]}")
    print(f"Blocked courses count: {len(eligibility['blocked_courses'])}")
    assert eligibility["eligible_courses_count"] > 0

    print("\n--- 4. Testing Projected GPA Calculator ---")
    res = calculate_projected_gpa(
        new_courses=[
            {"course_code": "02-24-00101", "credit_hours": 3, "expected_grade": "A"},
            {"course_code": "02-24-00102", "credit_hours": 3, "expected_grade": "A"},
            {"course_code": "02-24-00103", "credit_hours": 3, "expected_grade": "B+"},
            {"course_code": "02-24-00105", "credit_hours": 3, "expected_grade": "A"},
        ]
    )
    print(f"Current GPA: {res['current_gpa']}")
    print(f"Projected GPA: {res['projected_gpa']}")
    print(f"Semester GPA: {res['semester_gpa']}")
    assert res["projected_gpa"] >= 3.5

    print("\n--- 5. Testing Bylaws RAG Search ---")
    query_result = search_college_bylaws("مرتبة الشرف والرسوب")
    print(f"Bylaws Excerpt:\n{query_result[:250]}...")
    assert "مرتبة الشرف" in query_result
    assert ".........." not in query_result, "Expected actual bylaws article, not Table of Contents"

    print("\n--- 6. Testing Transcript Import / Export & Portal Paste Parser ---")
    sample_record = StudentRecord(
        student_id="2024000101",
        student_name="Test Student",
        major="Data Sciences & Analytics",
        current_gpa=0.0,
        total_completed_credits=0,
        total_quality_points=0.0,
        completed_courses=[
            CourseRecord(course_code="02-24-00101", course_title="Linear Algebra", credit_hours=3, grade="B+", semester="Fall 2023/2024"),
            CourseRecord(course_code="02-24-00102", course_title="Calculus", credit_hours=3, grade="F", semester="Fall 2023/2024"),
            CourseRecord(course_code="02-24-00102", course_title="Calculus", credit_hours=3, grade="B", semester="Spring 2023/2024"),
            CourseRecord(course_code="02-24-00107", course_title="Discrete Structures", credit_hours=3, grade="F", semester="Spring 2023/2024"),
        ],
        registered_courses=[
            RegisteredCourseRecord(course_code="02-24-00203", course_title="Numerical Computations", credit_hours=3, semester="Fall 2026/2027")
        ],
    )
    sample_record.recalculate_academic_metrics()
    assert sample_record.total_completed_credits == 6
    assert sample_record.get_failed_course_codes() == ["02-24-00107"]

    csv_text = export_courses_csv(sample_record)
    csv_comp, csv_reg = parse_uploaded_csv(csv_text.encode("utf-8"), catalog=catalog)
    assert len(csv_comp) == 4 and len(csv_reg) == 1

    json_text = export_student_record_json(sample_record)
    reloaded = parse_uploaded_json(json_text.encode("utf-8"))
    assert reloaded.student_id == "2024000101"
    assert reloaded.total_completed_credits == 6

    sample_paste = """
    1\t02-24-00101\tLinear Algebra\tFall 2023/2024\t3\tB+\tComplete
    2\t02-24-00107\tDiscrete Structures\tSpring 2023/2024\t3\tF\tComplete
    3\t02-24-00203\tNumerical Computations\tFall 2026/2027\t3\tN/A\tRegistered
    """
    p_comp, p_reg = parse_pasted_portal_text(sample_paste, catalog=catalog)
    assert len(p_comp) == 2 and p_comp[0].grade == "B+" and p_comp[1].grade == "F"
    assert len(p_reg) == 1 and p_reg[0].course_code == "02-24-00203"
    print("CSV/JSON round-trip, repetition math, and portal paste parser: OK")

    print("\n--- 7. Testing Bylaws Thresholds, Deduplication, Case-Insensitivity & Chunk Overlap ---")
    # 7a. Honors threshold is 3.666 (3.55 must NOT be honors-eligible) & probation cap is 12
    rec_355 = StudentRecord(
        student_id="T1", student_name="T1", major="DS",
        current_gpa=3.55, total_completed_credits=12, total_quality_points=42.6,
        completed_courses=[
            CourseRecord(course_code="02-24-00101", course_title="LA", credit_hours=3, grade="A-", semester="F1"),
        ],
    )
    with student_record_context(rec_355):
        st_355 = analyze_academic_standing()
        assert st_355["honors_degree_eligible"] is False
        assert st_355["allowed_max_credits"] == 21

    rec_prob = StudentRecord(
        student_id="T2", student_name="T2", major="DS",
        current_gpa=1.5, total_completed_credits=3, total_quality_points=9.0,
        completed_courses=[
            CourseRecord(course_code="02-24-00101", course_title="LA", credit_hours=3, grade="B", semester="F1"),
            CourseRecord(course_code="02-24-00107", course_title="DS", credit_hours=3, grade="F", semester="F1"),
            CourseRecord(course_code="pom100", course_title="Mgmt", credit_hours=2, grade="A", semester="F1"),
        ],
    )
    with student_record_context(rec_prob):
        st_prob = analyze_academic_standing()
        assert st_prob["is_under_probation"] is True
        assert st_prob["allowed_max_credits"] == 12

        # 7b. Retake deduplication & case-insensitive matching ('pom100' excluded from eligible)
        el = get_eligible_courses(target_semester_only=True)
        urgent_codes = {u["course_code"].upper() for u in el["urgent_retakes"]}
        rec_codes = {r["code"].upper() for r in el["recommended_schedule"]}
        assert urgent_codes.isdisjoint(rec_codes), f"Retake duplicated: {urgent_codes & rec_codes}"
        assert "POM100" not in rec_codes

        # 7b-2. Projected GPA matches recalculate_academic_metrics when repeating an F course
        proj = calculate_projected_gpa(
            new_courses=[{"course_code": "02-24-00103", "credit_hours": 3, "expected_grade": "A"}],
            repeat_courses=[{"course_code": "02-24-00107", "credit_hours": 3, "old_grade": "F", "new_grade": "A"}],
        )
        # Passed before: 02-24-00101 (3 cr, B=9 pts) + pom100 (2 cr, A=8 pts) = 5 cr, 17 pts
        # Repeat 02-24-00107 (F -> A, +3 cr, +12 pts) + new 02-24-00103 (A, +3 cr, +12 pts) = 11 cr, 41 pts
        assert proj["total_attempted_credits_after"] == 11, f"Expected 11, got {proj['total_attempted_credits_after']}"
        assert proj["projected_gpa"] == round(41.0 / 11, 4), f"Unexpected projected GPA: {proj['projected_gpa']}"

    # 7c. Oversized paragraph splitting & real overlap in split_text_into_chunks
    long_text = " ".join([f"word{i}" for i in range(250)])
    chunks = split_text_into_chunks(long_text, chunk_size=200, overlap=50)
    assert len(chunks) > 1
    assert all(len(c["text"]) <= 200 for c in chunks)
    # Check overlap: last word of chunk 0 appears in chunk 1
    last_word_c0 = chunks[0]["text"].split()[-1]
    assert last_word_c0 in chunks[1]["text"], "Expected overlap between consecutive chunks"
    print("Bylaws thresholds (3.666/12/19), retake deduplication, case-insensitivity, chunk overlap: OK")

    # 7d. Course catalog lookup tool (English, Arabic, and exact code)
    from core.tools import lookup_course_info

    big_data_en = lookup_course_info("big data")
    assert big_data_en["found"] is True
    top_match = big_data_en["matches"][0]
    assert top_match["code"] == "02-24-01401"
    prereq_codes = [p["code"] for p in top_match["prerequisites"]]
    assert prereq_codes == ["02-24-00105", "02-24-00205", "02-24-00206"], f"Unexpected prereqs: {prereq_codes}"

    big_data_ar = lookup_course_info("البيانات الضخمة")
    assert big_data_ar["found"] is True and big_data_ar["matches"][0]["code"] == "02-24-01401"
    print("Course lookup tool (EN/AR/code + resolved prerequisites): OK")

    # 7e. Chronological newest-first retake handling (SIS portal descending order)
    newest_first = StudentRecord(
        student_id="SIS1",
        student_name="SIS Student",
        major="DS",
        current_gpa=0.0,
        total_completed_credits=0,
        total_quality_points=0.0,
        completed_courses=[
            # Retake appears ABOVE original F in SIS table
            CourseRecord(course_code="02-24-00102", course_title="Calculus", credit_hours=3, grade="D", semester="Spring 2024/2025"),
            CourseRecord(course_code="02-24-00102", course_title="Calculus", credit_hours=3, grade="F", semester="Fall 2024/2025"),
            CourseRecord(course_code="02-24-00205", course_title="ML", credit_hours=3, grade="D", semester="Spring 2025/2026"),
            CourseRecord(course_code="02-24-00205", course_title="ML", credit_hours=3, grade="F", semester="Summer 2024/2025"),
            CourseRecord(course_code="02-00-00001", course_title="CT", credit_hours=2, grade="B+", semester="Fall 2025/2026"),
            CourseRecord(course_code="02-00-00001", course_title="CT", credit_hours=2, grade="C", semester="Fall 2024/2025"),
        ],
    )
    newest_first.recalculate_academic_metrics()
    assert newest_first.total_completed_credits == 8, f"Expected 8 credits, got {newest_first.total_completed_credits}"
    assert newest_first.total_quality_points == 12.666, f"Expected 12.666 points, got {newest_first.total_quality_points}"
    assert newest_first.get_failed_course_codes() == []
    print("Chronological retake resolution (newest-first SIS order): OK")

    print("\nALL CORE LOGIC TESTS PASSED SUCCESSFULLY!")


if __name__ == "__main__":
    test_system()
