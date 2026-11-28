from typing import List, Optional, Dict, Any, Tuple
from pydantic import BaseModel, Field
import json
import re
from pathlib import Path
from config import GRADE_POINTS

_SEMESTER_PATTERN = re.compile(
    r"(fall|spring|summer|خريف|ربيع|صيف|الأول|الاول|الثاني|الصيفي)\s*[-/]?\s*(\d{4})(?:\s*/\s*(\d{4}))?",
    re.IGNORECASE,
)


def semester_sort_key(semester: Optional[str]) -> Optional[Tuple[int, int]]:
    """
    Converts a semester label (e.g. 'Fall 2024/2025', 'Spring 2024/2025', 'Spring 2025')
    into a unified chronological (calendar_year, term_rank) tuple:
      - In academic year Y1/Y2: Fall=(Y1, 3), Spring=(Y1+1, 1), Summer=(Y1+1, 2).
      - In single calendar year Y: Spring=(Y, 1), Summer=(Y, 2), Fall=(Y, 3).
    Returns None if the semester cannot be parsed (e.g. 'Unknown').
    """
    if not semester:
        return None
    match = _SEMESTER_PATTERN.search(semester.strip())
    if not match:
        return None
    term_raw = match.group(1).lower()
    year1 = int(match.group(2))
    has_range = match.group(3) is not None

    if term_raw in {"fall", "خريف", "الأول", "الاول"}:
        return (year1, 3)
    if term_raw in {"spring", "ربيع", "الثاني"}:
        return (year1 + 1 if has_range else year1, 1)
    if term_raw in {"summer", "صيف", "الصيفي"}:
        return (year1 + 1 if has_range else year1, 2)
    return None

class CourseRecord(BaseModel):
    course_code: str
    course_title: str
    credit_hours: int
    grade: str
    semester: str
    points: Optional[float] = None
    passed: Optional[bool] = None

    def calculate_points(self) -> float:
        grade_upper = self.grade.upper().strip()
        pt = GRADE_POINTS.get(grade_upper, 0.0)
        return round(pt * self.credit_hours, 4)

    def check_passed(self) -> bool:
        return self.grade.upper().strip() not in ["F", "(F)", "FW", "ABS", "N/A"]

class RegisteredCourseRecord(BaseModel):
    course_code: str
    course_title: str
    credit_hours: int
    semester: str = "Fall 2026/2027"
    status: str = "Registered"

class StudentRecord(BaseModel):
    student_id: str
    student_name: str
    major: str
    academic_level: int = 3
    current_gpa: float = Field(ge=0.0, le=4.0)
    total_completed_credits: int = Field(ge=0)
    total_quality_points: float = Field(ge=0.0)
    academic_standing: str = "Good Standing"
    completed_courses: List[CourseRecord] = []
    registered_courses: List[RegisteredCourseRecord] = []

    def recalculate_academic_metrics(self):
        """
        Automatically recalculates points for every course, pass/fail status,
        total earned credits, and cumulative GPA strictly following Alexandria University Bylaws.
        """
        for c in self.completed_courses:
            c.points = c.calculate_points()
            c.passed = c.check_passed()

        unique = self.get_latest_unique_courses()
        # Per college bylaws (Article 18): F-graded courses are excluded from
        # both the GPA denominator (attempted credits) AND the earned-credit total.
        passed_courses = [c for c in unique.values() if c.passed]
        self.total_completed_credits = sum(c.credit_hours for c in passed_courses)

        # Only passed courses enter the GPA denominator
        total_attempted_credits = sum(c.credit_hours for c in passed_courses)
        total_pts = sum(c.points for c in passed_courses)
        self.total_quality_points = round(total_pts, 4)
        self.current_gpa = round(total_pts / total_attempted_credits, 4) if total_attempted_credits > 0 else 0.0

        # Derive academic level per Bylaws Article 11 when courses are present
        if self.completed_courses:
            if self.total_completed_credits >= 99:
                self.academic_level = 4
            elif self.total_completed_credits >= 65:
                self.academic_level = 3
            elif self.total_completed_credits >= 29:
                self.academic_level = 2
            else:
                self.academic_level = 1

    def calculate_total_completed_credits(self) -> int:
        """Dynamically sums the credit hours of all successfully passed unique courses."""
        unique = self.get_latest_unique_courses()
        return sum(
            c.credit_hours for c in unique.values() 
            if (c.passed if c.passed is not None else c.check_passed())
        )

    def get_latest_unique_courses(self) -> Dict[str, CourseRecord]:
        """
        Returns a dictionary mapping each normalized course_code to its chronologically
        latest attempt, following college bylaws repetition rules even if courses are
        listed newest-first (as in many SIS portals).
        """
        unique_map: Dict[str, CourseRecord] = {}
        unique_sem_keys: Dict[str, Optional[Tuple[int, int]]] = {}
        for c in self.completed_courses:
            norm_code = c.course_code.strip().upper()
            cand_sem = semester_sort_key(c.semester)
            if norm_code not in unique_map:
                unique_map[norm_code] = c
                unique_sem_keys[norm_code] = cand_sem
                continue

            prev_sem = unique_sem_keys[norm_code]
            if cand_sem is not None and prev_sem is not None:
                if cand_sem >= prev_sem:
                    unique_map[norm_code] = c
                    unique_sem_keys[norm_code] = cand_sem
            else:
                # Preserve list order when either attempt lacks a parseable semester
                unique_map[norm_code] = c
                unique_sem_keys[norm_code] = cand_sem
        return unique_map

    def get_passed_course_codes(self) -> List[str]:
        """Returns course codes that the student has passed in any attempt."""
        passed_codes: Dict[str, str] = {}
        for c in self.completed_courses:
            is_passed = c.passed if c.passed is not None else c.check_passed()
            if is_passed:
                passed_codes[c.course_code.strip().upper()] = c.course_code
        return list(passed_codes.values())

    def get_failed_course_codes(self) -> List[str]:
        """
        Returns course codes currently failed and NOT yet cleared by a successful repeat.
        """
        passed = {code.strip().upper() for code in self.get_passed_course_codes()}
        failed: Dict[str, str] = {}
        for c in self.completed_courses:
            norm_code = c.course_code.strip().upper()
            is_passed = c.passed if c.passed is not None else c.check_passed()
            if not is_passed and norm_code not in passed:
                failed[norm_code] = c.course_code
        return list(failed.values())

class CourseInfo(BaseModel):
    code: str
    name: str
    credit_hours: int
    prerequisites: List[str] = []
    department: str = "General"
    category: str = "Required"
    level: int = 1
    description: Optional[str] = ""

class CourseCatalog(BaseModel):
    courses: List[CourseInfo] = []

    def get_course(self, code: str) -> Optional[CourseInfo]:
        for c in self.courses:
            if c.code.upper() == code.upper():
                return c
        return None

def load_student_record(file_path: Path) -> StudentRecord:
    with open(file_path, "r", encoding="utf-8") as f:
        data = json.load(f)
    record = StudentRecord(**data)
    for c in record.completed_courses:
        c.points = c.calculate_points()
        c.passed = c.check_passed()
    return record

def save_student_record(record: StudentRecord, file_path: Path):
    """Saves the student record back to JSON."""
    with open(file_path, "w", encoding="utf-8") as f:
        json.dump(record.model_dump(), f, ensure_ascii=False, indent=2)

def load_course_catalog(file_path: Path) -> CourseCatalog:
    with open(file_path, "r", encoding="utf-8") as f:
        data = json.load(f)
    return CourseCatalog(**data)
