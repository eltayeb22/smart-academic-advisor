import os
import sys
import tempfile
from collections import defaultdict, deque
from pathlib import Path
from unittest.mock import patch

# Ensure project root is importable
sys.path.insert(0, str(Path(__file__).resolve().parent))

from fastapi.testclient import TestClient

from api.index import app
from db.database import reset_engine
from utils.transcript_parser import CourseRecord, RegisteredCourseRecord, StudentRecord

client = TestClient(app)


def test_api_endpoints():
    with tempfile.TemporaryDirectory() as tmpdir:
        test_db_path = Path(tmpdir) / "test_advisor.db"
        reset_engine(f"sqlite:///{test_db_path.as_posix()}")

        print("--- 1. Testing GET /api/health & CORS ---")
        resp = client.get("/api/health", headers={"Origin": "http://localhost:3000"})
        assert resp.status_code == 200, resp.text
        health = resp.json()
        print("Health:", health)
        assert health["status"] == "ok"
        assert health["courses_loaded"] >= 50
        assert health["bylaws_loaded"] is True
        assert health["total_graduation_credits"] == 140
        assert "access-control-allow-origin" in resp.headers

        print("\n--- 2. Testing GET /api/courses (with Prerequisite Names) ---")
        resp = client.get("/api/courses")
        assert resp.status_code == 200, resp.text
        data = resp.json()
        assert data["total_courses"] == health["courses_loaded"]
        courses_with_prereqs = [c for c in data["courses"] if c["prerequisites"]]
        assert len(courses_with_prereqs) > 0
        sample = courses_with_prereqs[0]
        assert len(sample["prerequisite_names"]) == len(sample["prerequisites"])
        assert sample["prerequisite_names"][0] != sample["prerequisites"][0]

        resp_lvl = client.get("/api/courses", params={"level": 1})
        assert resp_lvl.status_code == 200
        assert all(c["level"] == 1 for c in resp_lvl.json()["courses"])

        print("\n--- 3. Testing POST /api/simulate-gpa ---")
        sim_payload = {
            "student_record": {
                "student_id": "2024000101",
                "student_name": "Test Student",
                "major": "Data Sciences & Analytics",
                "academic_year": "2026/2027",
                "preferred_language": "ar",
                "completed_courses": [
                    {
                        "course_code": "02-24-00101",
                        "course_title": "Linear Algebra",
                        "credit_hours": 3,
                        "grade": "B",
                        "semester": "Fall 2023/2024",
                    },
                    {
                        "course_code": "02-24-00107",
                        "course_title": "Discrete Structures",
                        "credit_hours": 3,
                        "grade": "F",
                        "semester": "Spring 2023/2024",
                    },
                ],
                "registered_courses": [],
            },
            "new_courses": [
                {"course_code": "02-24-00103", "credit_hours": 3, "expected_grade": "A"},
                {"course_code": "02-24-00105", "credit_hours": 3, "expected_grade": "B+"},
            ],
            "repeat_courses": [
                {"course_code": "02-24-00107", "credit_hours": 3, "old_grade": "F", "new_grade": "A"}
            ],
        }
        resp = client.post("/api/simulate-gpa", json=sim_payload)
        assert resp.status_code == 200, resp.text
        sim_data = resp.json()
        assert sim_data["gpa_projection"]["projected_gpa"] > sim_data["gpa_projection"]["current_gpa"]

        bad_resp = client.post(
            "/api/simulate-gpa",
            json={
                "student_record": {},
                "new_courses": [{"course_code": "CS101", "credit_hours": 3, "expected_grade": "Z"}],
            },
        )
        assert bad_resp.status_code == 422

        print("\n--- 4. Testing Auth: Register, Duplicate, Login, Me ---")
        reg_resp = client.post(
            "/api/auth/register",
            json={
                "email": "student@alexu.edu.eg",
                "password": "StrongPassword123",
                "full_name": "Youssef Ahmed",
                "academic_year": "2026/2027",
                "major": "Data Sciences & Analytics",
            },
        )
        assert reg_resp.status_code == 200, reg_resp.text
        reg_data = reg_resp.json()
        assert reg_data["token"]
        assert reg_data["user"]["email"] == "student@alexu.edu.eg"
        assert reg_data["user"]["academic_year"] == "2026/2027"
        assert reg_data["user"]["preferred_language"] == "ar"

        # Duplicate email rejected
        dup_resp = client.post(
            "/api/auth/register",
            json={
                "email": "STUDENT@alexu.edu.eg",
                "password": "AnotherPassword1",
                "full_name": "Duplicate User",
            },
        )
        assert dup_resp.status_code == 409

        # Invalid login rejected
        bad_login = client.post(
            "/api/auth/login",
            json={"email": "student@alexu.edu.eg", "password": "wrong-password"},
        )
        assert bad_login.status_code == 401

        # Valid login
        login_resp = client.post(
            "/api/auth/login",
            json={"email": "student@alexu.edu.eg", "password": "StrongPassword123"},
        )
        assert login_resp.status_code == 200, login_resp.text
        token = login_resp.json()["token"]
        auth_headers = {"Authorization": f"Bearer {token}"}

        # GET /api/auth/me requires Bearer token
        assert client.get("/api/auth/me").status_code == 401
        me_resp = client.get("/api/auth/me", headers=auth_headers)
        assert me_resp.status_code == 200, me_resp.text
        me_data = me_resp.json()
        assert me_data["user"]["full_name"] == "Youssef Ahmed"
        assert me_data["student_record"]["academic_year"] == "2026/2027"
        print("Auth register/login/me: OK")

        print("\n--- 5. Testing OAuth Providers Status & Start ---")
        with patch.dict(
            os.environ,
            {
                "GOOGLE_CLIENT_ID": "",
                "GOOGLE_CLIENT_SECRET": "",
                "GITHUB_CLIENT_ID": "",
                "GITHUB_CLIENT_SECRET": "",
            },
            clear=False,
        ):
            prov_resp = client.get("/api/auth/providers")
            assert prov_resp.status_code == 200
            assert prov_resp.json() == {"google": False, "github": False}
            assert client.get("/api/auth/oauth/google/start", follow_redirects=False).status_code == 503
            assert client.get("/api/auth/oauth/github/start", follow_redirects=False).status_code == 503
            assert client.get("/api/auth/oauth/unknown/start", follow_redirects=False).status_code == 400

        with patch.dict(
            os.environ,
            {
                "GOOGLE_CLIENT_ID": "test-google-id",
                "GOOGLE_CLIENT_SECRET": "test-google-secret",
                "GITHUB_CLIENT_ID": "test-gh-id",
                "GITHUB_CLIENT_SECRET": "test-gh-secret",
            },
            clear=False,
        ):
            prov_resp2 = client.get("/api/auth/providers")
            assert prov_resp2.status_code == 200
            assert prov_resp2.json() == {"google": True, "github": True}
            g_start = client.get("/api/auth/oauth/google/start", follow_redirects=False)
            assert g_start.status_code == 302
            assert "accounts.google.com/o/oauth2/v2/auth" in g_start.headers["location"]
            gh_start = client.get("/api/auth/oauth/github/start", follow_redirects=False)
            assert gh_start.status_code == 302
            assert "github.com/login/oauth/authorize" in gh_start.headers["location"]
        print("OAuth providers & start redirect: OK")

        print("\n--- 6. Testing PUT + GET /api/user/record Persistence ---")
        record_payload = {
            "student_id": "2024000888",
            "student_name": "Youssef Ahmed",
            "major": "Data Sciences & Analytics",
            "academic_level": 3,
            "academic_year": "2026/2027",
            "preferred_language": "en",
            "academic_standing": "Good Standing",
            "completed_courses": [
                {
                    "course_code": "02-24-00101",
                    "course_title": "Linear Algebra",
                    "credit_hours": 3,
                    "grade": "A",
                    "semester": "Fall 2024/2025",
                },
                {
                    "course_code": "02-24-00103",
                    "course_title": "Probability & Statistics I",
                    "credit_hours": 3,
                    "grade": "B",
                    "semester": "Fall 2024/2025",
                },
            ],
            "registered_courses": [
                {
                    "course_code": "02-24-00203",
                    "course_title": "Numerical Computations",
                    "credit_hours": 3,
                    "semester": "Fall 2026/2027",
                    "status": "Registered",
                }
            ],
        }
        put_resp = client.put("/api/user/record", json=record_payload, headers=auth_headers)
        assert put_resp.status_code == 200, put_resp.text
        saved_rec = put_resp.json()
        assert saved_rec["total_completed_credits"] == 6
        assert saved_rec["current_gpa"] == 3.5
        assert saved_rec["academic_year"] == "2026/2027"
        assert saved_rec["preferred_language"] == "en"
        assert len(saved_rec["completed_courses"]) == 2
        assert len(saved_rec["registered_courses"]) == 1

        get_rec_resp = client.get("/api/user/record", headers=auth_headers)
        assert get_rec_resp.status_code == 200, get_rec_resp.text
        fetched_rec = get_rec_resp.json()
        assert fetched_rec["student_id"] == "2024000888"
        assert fetched_rec["current_gpa"] == 3.5
        assert fetched_rec["preferred_language"] == "en"
        assert len(fetched_rec["completed_courses"]) == 2
        assert len(fetched_rec["registered_courses"]) == 1
        print("User record PUT + GET persistence: OK")

        print("\n--- 7. Testing BYOK X-Gemini-Api-Key on /api/parse-transcript & /api/chat ---")
        bad_file = client.post(
            "/api/parse-transcript",
            files={"file": ("notes.txt", b"hello", "text/plain")},
        )
        assert bad_file.status_code in (400, 503)

        mock_extracted = {
            "student_name": "Sample Student",
            "student_id": "2024000999",
            "major": "Data Sciences & Analytics",
            "completed_courses": [
                CourseRecord(
                    course_code="02-24-00101",
                    course_title="Linear Algebra",
                    credit_hours=3,
                    grade="A",
                    semester="Fall 2024/2025",
                )
            ],
            "registered_courses": [
                RegisteredCourseRecord(
                    course_code="02-24-00203",
                    course_title="Numerical Computations",
                    credit_hours=3,
                    semester="Spring 2024/2025",
                )
            ],
            "model_used": "gemini-3.8-flash",
        }
        with patch("api.index._get_server_gemini_key", return_value=""), patch(
            "api.index.parse_transcript_with_gemini", return_value=mock_extracted
        ) as mock_parse:
            # Missing both server key and header -> 503
            no_key_resp = client.post(
                "/api/parse-transcript",
                files={"file": ("transcript.pdf", b"%PDF-1.4 fake", "application/pdf")},
            )
            assert no_key_resp.status_code == 503

            # Providing BYOK X-Gemini-Api-Key header succeeds and passes exact key
            ok_parse = client.post(
                "/api/parse-transcript",
                headers={"X-Gemini-Api-Key": "byok-user-gemini-key"},
                files={"file": ("transcript.pdf", b"%PDF-1.4 fake", "application/pdf")},
            )
            assert ok_parse.status_code == 200, ok_parse.text
            assert mock_parse.call_args.kwargs["api_key"] == "byok-user-gemini-key"
            parsed_student = StudentRecord(**ok_parse.json())
            assert parsed_student.total_completed_credits == 3
            assert parsed_student.current_gpa == 4.0

        print("\n--- 8. Testing /api/chats CRUD + Authenticated /api/chat Persistence ---")
        create_chat_resp = client.post("/api/chats", json={"title": "Fall Registration"}, headers=auth_headers)
        assert create_chat_resp.status_code == 200, create_chat_resp.text
        created_session_id = create_chat_resp.json()["id"]

        with patch("api.index._get_server_gemini_key", return_value=""), patch(
            "api.index.AcademicAdvisorAgent"
        ) as MockAgent:
            MockAgent.return_value.send_message.return_value = {
                "response": "معدلك التراكمي ممتاز ومؤهل لتسجيل 21 ساعة.",
                "model_used": "gemini-3.5-flash-lite",
            }
            chat_resp = client.post(
                "/api/chat",
                headers={**auth_headers, "X-Gemini-Api-Key": "byok-chat-key"},
                json={
                    "message": "كم ساعة أقدر أسجل السمستر الجاي؟",
                    "session_id": created_session_id,
                },
            )
            assert chat_resp.status_code == 200, chat_resp.text
            assert MockAgent.call_args.kwargs["api_key"] == "byok-chat-key"
            chat_data = chat_resp.json()
            assert chat_data["session_id"] == created_session_id
            assert chat_data["model_used"] == "gemini-3.5-flash-lite"

            # Auto-created session when session_id is omitted
            auto_chat_resp = client.post(
                "/api/chat",
                headers={**auth_headers, "X-Gemini-Api-Key": "byok-chat-key"},
                json={"message": "What are the prerequisites for Machine Learning?"},
            )
            assert auto_chat_resp.status_code == 200, auto_chat_resp.text
            auto_session_id = auto_chat_resp.json()["session_id"]
            assert auto_session_id and auto_session_id != created_session_id

        list_chats = client.get("/api/chats", headers=auth_headers)
        assert list_chats.status_code == 200, list_chats.text
        sessions = list_chats.json()
        assert len(sessions) == 2
        assert all(s["message_count"] == 2 for s in sessions)

        detail_resp = client.get(f"/api/chats/{created_session_id}", headers=auth_headers)
        assert detail_resp.status_code == 200, detail_resp.text
        detail = detail_resp.json()
        assert detail["session"]["id"] == created_session_id
        assert len(detail["messages"]) == 2
        assert detail["messages"][0]["role"] == "user"
        assert detail["messages"][1]["role"] == "assistant"

        del_resp = client.delete(f"/api/chats/{created_session_id}", headers=auth_headers)
        assert del_resp.status_code == 200
        assert del_resp.json()["deleted"] is True
        assert client.get(f"/api/chats/{created_session_id}", headers=auth_headers).status_code == 404
        print("Chats CRUD & authenticated persistence: OK")

        print("\n--- 9. Testing POST /api/parse-portal-text & Rate Limiter ---")
        paste_resp = client.post(
            "/api/parse-portal-text",
            json={
                "raw_text": "1\t02-24-00101\tLinear Algebra\tFall 2023/2024\t3\tB+\tComplete\n2\t02-24-00203\tNumerical Computations\tFall 2026/2027\t3\tN/A\tRegistered"
            },
        )
        assert paste_resp.status_code == 200, paste_resp.text
        paste_data = paste_resp.json()
        assert len(paste_data["completed_courses"]) == 1
        assert len(paste_data["registered_courses"]) == 1

        with patch("api.index._get_rate_limit", return_value=2), patch(
            "api.index._rate_buckets", defaultdict(deque)
        ), patch("api.index._get_server_gemini_key", return_value="test-key"), patch(
            "api.index.AcademicAdvisorAgent"
        ) as MockAgent2:
            MockAgent2.return_value.send_message.return_value = {
                "response": "ok",
                "model_used": "gemini-3.5-flash-lite",
            }
            r1 = client.post("/api/chat", json={"message": "hi 1"})
            r2 = client.post("/api/chat", json={"message": "hi 2"})
            r3 = client.post("/api/chat", json={"message": "hi 3"})
            assert r1.status_code == 200 and r2.status_code == 200
            assert r3.status_code == 429, f"Expected 429, got {r3.status_code}"
        print("AI endpoint rate limiter (429): OK")

        # Dispose engine cleanly before tempdir cleanup on Windows
        from db.database import _engine
        if _engine is not None:
            _engine.dispose()

        print("\nALL FASTAPI ENDPOINT TESTS PASSED SUCCESSFULLY!")


if __name__ == "__main__":
    test_api_endpoints()
