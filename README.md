# Smart Academic Advisor

[![Next.js](https://img.shields.io/badge/Next.js-15%20App%20Router-000000?logo=next.js&logoColor=white)](https://nextjs.org/)
[![Python](https://img.shields.io/badge/Python-3.10%2B-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-Vercel%20API-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![SQLAlchemy](https://img.shields.io/badge/SQLAlchemy-2.0-D71F00?logo=sqlalchemy&logoColor=white)](https://www.sqlalchemy.org/)
[![Google GenAI](https://img.shields.io/badge/Google%20GenAI-Gemini%20API-4285F4?logo=google&logoColor=white)](https://ai.google.dev/)
[![Streamlit](https://img.shields.io/badge/Streamlit-Backup%20UI-FF4B4B?logo=streamlit&logoColor=white)](https://streamlit.io/)

An AI-powered **Smart Academic Advisor** built with a **Next.js 15 (TypeScript + Tailwind CSS)** multi-page editorial web application, a **Vercel-ready FastAPI** backend, a **SQLAlchemy 2.0 relational database** (SQLite locally / PostgreSQL in production), and the **`google-genai` SDK** (with a standalone **Streamlit** backup UI in `app.py`).

It combines **Retrieval-Augmented Generation (RAG)** over official university credit-hour bylaws with **deterministic Function Calling tools** so every GPA calculation, prerequisite check, credit-load limit, and course recommendation is mathematically exact and grounded in academic regulations.

---

## Key Features

- **Multi-Page Editorial Next.js Web App (`src/app/`)**:
  - **Landing Page (`/`)**: Overview of the academic advising system, live curriculum metrics, and direct entry to every workspace.
  - **AI Advisor Chat (`/advisor`)**: Full-viewport Gemini-style conversational interface with persistent multi-session chat history sidebar, Markdown/table rendering, quick prompts, and **Bring-Your-Own-Key (BYOK)** Gemini API key configuration directly from the UI (`X-Gemini-Api-Key`).
  - **Transcript Manager (`/transcript`)**: Add/edit/remove completed and currently registered courses, import from the course catalog, paste tables directly from university SIS portals, upload CSV/JSON, or extract courses from transcript PDFs/images via Gemini.
  - **What-If GPA Simulator (`/simulator`)**: Pre-populated with registered and active failed courses for instant semester/cumulative GPA projections and academic standing checks.
  - **Course Catalog (`/catalog`)**: Searchable curriculum explorer with level/category filters and resolved prerequisite chains.
  - **Account & Login (`/login`)**: Email/password registration and sign-in plus **Google** and **GitHub OAuth** support.
- **Full Arabic & English Support (`src/lib/i18n.ts`, `src/context/LanguageContext.tsx`)**: Instant language toggle (`AR` / `EN`) with automatic `RTL` / `LTR` document direction switching across every page.
- **Persistent Relational Database (`db/models.py`, `db/database.py`, `db/schema.sql`)**: Stores `users`, `oauth_accounts`, `student_courses`, `chat_sessions`, and `chat_messages` so academic records and advisor chat history persist permanently across logins and devices. Uses local SQLite (`data/advisor.db`) by default and switches seamlessly to PostgreSQL (Neon, Supabase, etc.) via `DATABASE_URL`.
- **Bylaws RAG Engine (`core/rag_engine.py`)**: Indexes official credit-hour regulations and retrieves relevant articles (probation rules, 12/19 credit limits, repetition policies, 140-credit graduation, and 3.666 honors criteria).
- **Deterministic Function Calling Tools (`core/tools.py`)**:
  - `calculate_projected_gpa`: Exact semester and cumulative GPA projections for new and repeated courses.
  - `get_eligible_courses`: Validates the prerequisite graph in Python, excludes completed/registered courses, and flags active failed courses as priority retakes.
  - `analyze_academic_standing`: Computes academic standing, permitted credit-hour load, graduation progress, and honors eligibility.
  - `search_college_bylaws`: Queries indexed faculty bylaws articles directly from the agent loop.
- **Low-Latency Gemini Agent (`core/advisor_agent.py`)**: Uses direct student-context injection and automatic model failover (`gemini-3.5-flash-lite` -> `gemini-3.5-flash` -> `gemini-3.8-flash`).

---

## System Architecture

```mermaid
flowchart TD
    subgraph Client ["Next.js 15 App Router (AR / EN)"]
        LAND["/ Landing"]
        LOGIN["/login Auth & OAuth"]
        CHAT["/advisor Gemini Chat + BYOK"]
        TRUI["/transcript Record & Importer"]
        SIM["/simulator GPA Simulator"]
        CATUI["/catalog Course Explorer"]
    end

    subgraph API ["FastAPI Backend (api/index.py & api/auth.py)"]
        AUTH["PBKDF2 + HMAC Bearer Auth\nGoogle & GitHub OAuth"]
        ENDPOINTS["REST Endpoints + IP Rate Limiter"]
    end

    subgraph Persistence ["Relational Database (SQLAlchemy 2.0)"]
        DB["SQLite (local) / PostgreSQL (DATABASE_URL)\nusers · oauth_accounts · student_courses\nchat_sessions · chat_messages"]
    end

    subgraph Intelligence ["AI & Academic Engine (core/)"]
        AGENT["Gemini Agent (google-genai SDK)\nContext Injection + Fast Failover"]
        TOOLS["Deterministic Tools\nGPA · Eligibility · Standing · Bylaws"]
        RAG["Bylaws RAG Engine\n(Keyword Windowing / ChromaDB)"]
        AGENT <--> TOOLS
        RAG --> TOOLS
    end

    Client <--> API
    API <--> Persistence
    API <--> Intelligence
```

---

## Project Structure

```text
smart-academic-advisor/
├── README.md                         # Project overview & setup guide
├── ADVISOR_PLAN.md                   # Architectural design & roadmap
├── requirements.txt                  # Slim Python dependencies for Vercel Serverless API
├── requirements-streamlit.txt        # Full Python dependencies including Streamlit & ChromaDB
├── .env.example                      # Environment variable template (Gemini, DB, Auth, OAuth)
├── .gitignore                        # Excludes secrets (.env), SQLite DB & personal transcripts
├── config.py                         # Grading scale, bylaw rules, paths, and model config
├── test_core.py                      # Core logic & GPA calculation verification suite
├── test_api.py                       # FastAPI, DB persistence & auth verification suite
├── app.py                            # Standalone Streamlit backup UI
├── next.config.ts                    # Next.js dev proxy (/api/* -> 127.0.0.1:8000)
├── vercel.json                       # Vercel rewrites routing /api/* to api/index.py
├── package.json                      # Next.js 15, React 19, Tailwind CSS, react-markdown
├── api/
│   ├── __init__.py
│   ├── auth.py                       # Password hashing, HMAC tokens, Google & GitHub OAuth
│   └── index.py                      # Vercel-ready FastAPI backend API
├── db/
│   ├── __init__.py
│   ├── database.py                   # SQLAlchemy engine & session management (SQLite / Postgres)
│   ├── models.py                     # ORM models: User, OAuthAccount, StudentCourse, ChatSession, ChatMessage
│   └── schema.sql                    # Reference SQL DDL schema
├── core/
│   ├── __init__.py
│   ├── advisor_agent.py              # Gemini client wrapper with tools & fast failover
│   ├── rag_engine.py                 # Bylaws document indexing & retrieval engine
│   └── tools.py                      # Deterministic Function Calling tools
├── src/
│   ├── app/
│   │   ├── layout.tsx                # Root layout, Cairo font, Language & Student providers
│   │   ├── page.tsx                  # Editorial landing page (/)
│   │   ├── login/page.tsx            # Sign in / Sign up + Google & GitHub OAuth (/login)
│   │   ├── advisor/page.tsx          # Gemini-style AI chat workspace + BYOK key bar (/advisor)
│   │   ├── transcript/page.tsx       # Transcript manager, SIS paste & AI OCR (/transcript)
│   │   ├── simulator/page.tsx        # What-If GPA simulator (/simulator)
│   │   └── catalog/page.tsx          # Searchable course catalog & prerequisites (/catalog)
│   ├── components/
│   │   ├── SiteHeader.tsx            # Navigation header, AR/EN switcher & account menu
│   │   └── SiteFooter.tsx            # Editorial footer
│   ├── context/
│   │   ├── LanguageContext.tsx       # Bilingual AR/EN state & RTL/LTR document sync
│   │   └── StudentContext.tsx        # Auth session, persistent DB record & BYOK key state
│   └── lib/
│       ├── api.ts                    # Typed API client (Bearer auth + X-Gemini-Api-Key)
│       ├── grading.ts                # Client-side 4.0 grading scale helpers
│       ├── i18n.ts                   # Full Arabic & English translation dictionary
│       └── types.ts                  # Shared TypeScript interfaces
├── data/
│   ├── college_bylaws.txt            # Extracted credit-hour academic regulations
│   ├── course_catalog.json           # Full curriculum catalog & prerequisite tree
│   └── student_record.example.json   # Clean empty starter transcript template
└── utils/
    ├── __init__.py
    ├── pdf_loader.py                 # PDF text extraction & sliding-window chunking
    ├── transcript_importer.py        # CSV/JSON import-export, SIS paste parser & Gemini OCR
    └── transcript_parser.py          # Pydantic schemas & automated GPA calculations
```

---

## Official Grading Scale (4.0 System)

Course quality points are calculated automatically as `Grade Points × Credit Hours`:

| Letter Grade | Points / Credit | Percentage Range | 3-Credit Course | 2-Credit Course |
| :---: | :---: | :--- | :---: | :---: |
| **A** | 4.000 | 90% and above | 12.000 | 8.000 |
| **A-** | 3.666 | 85% to < 90% | 10.998 | 7.332 |
| **B+** | 3.333 | 80% to < 85% | 9.999 | 6.666 |
| **B** | 3.000 | 75% to < 80% | 9.000 | 6.000 |
| **B-** | 2.666 | 70% to < 75% | 7.998 | 5.332 |
| **C+** | 2.333 | 65% to < 70% | 6.999 | 4.666 |
| **C** | 2.000 | 60% to < 65% | 6.000 | 4.000 |
| **C-** | 1.666 | 56% to < 60% | 4.998 | 3.332 |
| **D+** | 1.333 | 53% to < 56% | 3.999 | 2.666 |
| **D** | 1.000 | 50% to < 53% | 3.000 | 2.000 |
| **F / (F) / Abs** | 0.000 | Below 50% / Absent | 0.000 | 0.000 |

---

## Quick Start

### 1. Clone the Repository
```bash
git clone https://github.com/eltayeb22/smart-academic-advisor.git
cd smart-academic-advisor
```

### 2. Create a Virtual Environment & Install Backend Dependencies
```bash
python -m venv .venv
# Windows:
.venv\Scripts\activate
# macOS / Linux:
source .venv/bin/activate

pip install -r requirements.txt
```
*(If you also want the optional Streamlit + ChromaDB backup UI, run `pip install -r requirements-streamlit.txt`.)*

### 3. Configure Environment Variables
Copy `.env.example` to `.env`:
```bash
cp .env.example .env
```
- `GEMINI_API_KEY`: Optional server default key from [Google AI Studio](https://aistudio.google.com/). Users can also enter their own Gemini API key directly inside the `/advisor` UI.
- `DATABASE_URL`: Leave blank for local SQLite (`data/advisor.db`), or set a PostgreSQL URL for production.
- `AUTH_SECRET`: Long random secret for signing authentication tokens.
- `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` & `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET`: Optional OAuth credentials for Google and GitHub sign-in.

### 4. Run Full-Stack Locally (Next.js + FastAPI)
```bash
# Terminal 1 — Start FastAPI backend (http://127.0.0.1:8000):
uvicorn api.index:app --reload

# Terminal 2 — Install & start Next.js frontend (http://localhost:3000):
npm install
npm run dev
```
Open **http://localhost:3000** in your browser.

*(Optional Streamlit backup UI: `streamlit run app.py`)*

### 5. Deploy on Vercel
1. Import this GitHub repository into Vercel.
2. Add the required environment variables under **Project Settings -> Environment Variables**:
   - `AUTH_SECRET` (required in production)
   - `DATABASE_URL` (PostgreSQL connection string, e.g., Neon or Supabase, so user accounts, courses, and chat history persist permanently)
   - `GEMINI_API_KEY` (optional server default; users can always supply their own key in the UI)
   - `FRONTEND_URL` + `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` / `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` (optional, for OAuth sign-in)
3. Deploy — Vercel serves the Next.js App Router frontend and routes `/api/*` to `api/index.py`.

### 6. Run the Automated Tests
```bash
python test_core.py
python test_api.py
```

---

## FastAPI Backend Endpoints (`api/index.py`)

| Method | Endpoint | Description |
| :---: | :--- | :--- |
| `GET` | `/api/health` | API health, course count, graduation credits, bylaws status, and Gemini key status |
| `GET` | `/api/courses` | Curriculum courses with resolved prerequisite names (`level`, `category`, `search` filters) |
| `POST` | `/api/auth/register` | Creates a new user account (PBKDF2-SHA256) and returns a Bearer token |
| `POST` | `/api/auth/login` | Authenticates with email/password and returns a Bearer token |
| `GET` | `/api/auth/me` | Returns the authenticated user's profile |
| `GET` | `/api/auth/providers` | Reports which OAuth providers (`google`, `github`) are configured |
| `GET` | `/api/auth/oauth/{provider}/start` | Redirects to Google or GitHub OAuth authorization |
| `GET` | `/api/auth/oauth/{provider}/callback` | Handles OAuth callback, upserts user/account, and redirects with session token |
| `GET` / `PUT` | `/api/user/record` | Loads or saves the authenticated user's academic profile and courses in the database |
| `GET` / `POST` | `/api/chats` | Lists or creates persistent AI advisor chat sessions for the signed-in user |
| `GET` / `DELETE` | `/api/chats/{session_id}` | Fetches messages in a chat session or deletes a session |
| `POST` | `/api/chat` | AI advisor chat powered by `AcademicAdvisorAgent`, bylaws RAG, tools, DB persistence & BYOK (`X-Gemini-Api-Key`) |
| `POST` | `/api/simulate-gpa` | Computes projected semester/cumulative GPA and academic standing |
| `POST` | `/api/parse-portal-text` | Parses raw text copied from university SIS portal tables into structured courses |
| `POST` | `/api/parse-transcript` | Parses uploaded transcript PDF/images via Gemini (supports `X-Gemini-Api-Key`) into `StudentRecord` JSON |

---

## Privacy & Security

- **API Secrets**: `.env` is excluded via `.gitignore` and never committed.
- **User-Supplied Keys (BYOK)**: Users can plug in their own Gemini API key directly in the `/advisor` interface; it is stored only in their browser and forwarded per request via the `X-Gemini-Api-Key` header.
- **Local Data**: `data/student_record.json` and `data/advisor.db` are excluded via `.gitignore`. Only the clean empty template (`data/student_record.example.json`) is tracked in this repository.
