from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from db.database import get_db
from db.models import ChatMessage, ChatSession, OAuthAccount, StudentCourse, User
from utils.transcript_parser import CourseRecord, RegisteredCourseRecord, StudentRecord

router = APIRouter()

_DEV_FALLBACK_SECRET = "dev-insecure-academic-advisor-auth-secret-change-in-prod"
_PBKDF2_ITERATIONS = 200_000
_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60  # 30 days
_OAUTH_STATE_TTL_SECONDS = 10 * 60  # 10 minutes


# ----------------- Crypto & Token Helpers -----------------
def _get_auth_secret() -> bytes:
    secret = (os.getenv("AUTH_SECRET") or "").strip()
    if not secret:
        if os.getenv("VERCEL_ENV") == "production":
            import logging
            logging.getLogger("academic_advisor.auth").warning(
                "AUTH_SECRET is not set in production; using insecure fallback secret."
            )
        secret = _DEV_FALLBACK_SECRET
    return secret.encode("utf-8")


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(data: str) -> bytes:
    padding = "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode(data + padding)


def hash_password(password: str) -> str:
    salt = os.urandom(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, _PBKDF2_ITERATIONS)
    return f"pbkdf2_sha256${_PBKDF2_ITERATIONS}${salt.hex()}${dk.hex()}"


def verify_password(password: str, stored_hash: Optional[str]) -> bool:
    if not stored_hash:
        return False
    try:
        scheme, iter_str, salt_hex, hash_hex = stored_hash.split("$", 3)
        if scheme != "pbkdf2_sha256":
            return False
        iterations = int(iter_str)
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(hash_hex)
    except (ValueError, TypeError):
        return False
    computed = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
    return hmac.compare_digest(computed, expected)


def _sign_payload(payload: Dict[str, Any]) -> str:
    raw = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    encoded = _b64url_encode(raw)
    sig = hmac.new(_get_auth_secret(), encoded.encode("ascii"), hashlib.sha256).digest()
    return f"{encoded}.{_b64url_encode(sig)}"


def _verify_signed_payload(token: str) -> Optional[Dict[str, Any]]:
    try:
        encoded, sig_b64 = token.split(".", 1)
        expected_sig = hmac.new(_get_auth_secret(), encoded.encode("ascii"), hashlib.sha256).digest()
        provided_sig = _b64url_decode(sig_b64)
        if not hmac.compare_digest(expected_sig, provided_sig):
            return None
        payload = json.loads(_b64url_decode(encoded).decode("utf-8"))
        if not isinstance(payload, dict):
            return None
        exp = payload.get("exp")
        if exp is not None and time.time() > float(exp):
            return None
        return payload
    except Exception:
        return None


def create_access_token(user_id: str, email: str, ttl_seconds: int = _TOKEN_TTL_SECONDS) -> str:
    now = int(time.time())
    return _sign_payload(
        {
            "typ": "access",
            "sub": user_id,
            "email": email,
            "iat": now,
            "exp": now + ttl_seconds,
        }
    )


def decode_access_token(token: str) -> Dict[str, Any]:
    payload = _verify_signed_payload(token)
    if not payload or payload.get("typ") != "access" or not payload.get("sub"):
        raise HTTPException(status_code=401, detail="Invalid or expired authentication token.")
    return payload


def _extract_bearer_token(request: Request) -> Optional[str]:
    auth_header = (request.headers.get("authorization") or "").strip()
    if not auth_header:
        return None
    parts = auth_header.split(" ", 1)
    if len(parts) != 2 or parts[0].lower() != "bearer":
        return None
    return parts[1].strip() or None


def get_current_user(request: Request, db: Session = Depends(get_db)) -> User:
    token = _extract_bearer_token(request)
    if not token:
        raise HTTPException(status_code=401, detail="Missing Bearer authentication token.")
    payload = decode_access_token(token)
    user = db.get(User, payload["sub"])
    if not user:
        raise HTTPException(status_code=401, detail="Authenticated user no longer exists.")
    return user


def get_optional_current_user(request: Request, db: Session = Depends(get_db)) -> Optional[User]:
    token = _extract_bearer_token(request)
    if not token:
        return None
    payload = _verify_signed_payload(token)
    if not payload or payload.get("typ") != "access" or not payload.get("sub"):
        return None
    return db.get(User, payload["sub"])


# ----------------- Serializers -----------------
def _iso(dt: Optional[datetime]) -> str:
    if dt is None:
        return datetime.now(timezone.utc).isoformat()
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.isoformat()


def serialize_user(user: User) -> Dict[str, Any]:
    return {
        "id": user.id,
        "email": user.email,
        "full_name": user.full_name,
        "avatar_url": user.avatar_url,
        "student_id": user.student_id,
        "major": user.major,
        "academic_level": user.academic_level,
        "academic_year": user.academic_year,
        "current_gpa": user.current_gpa,
        "total_completed_credits": user.total_completed_credits,
        "total_quality_points": user.total_quality_points,
        "academic_standing": user.academic_standing,
        "preferred_language": user.preferred_language,
        "created_at": _iso(user.created_at),
        "updated_at": _iso(user.updated_at),
    }


def build_student_record_dict(user: User, db: Session) -> Dict[str, Any]:
    rows = db.scalars(
        select(StudentCourse)
        .where(StudentCourse.user_id == user.id)
        .order_by(StudentCourse.id.asc())
    ).all()

    completed: List[Dict[str, Any]] = []
    registered: List[Dict[str, Any]] = []

    for row in rows:
        if row.status == "Registered":
            registered.append(
                {
                    "course_code": row.course_code,
                    "course_title": row.course_title,
                    "credit_hours": row.credit_hours,
                    "semester": row.semester,
                    "status": "Registered",
                }
            )
        else:
            completed.append(
                {
                    "course_code": row.course_code,
                    "course_title": row.course_title,
                    "credit_hours": row.credit_hours,
                    "grade": row.grade or "F",
                    "semester": row.semester,
                    "points": row.points,
                    "passed": row.passed,
                }
            )

    return {
        "student_id": user.student_id,
        "student_name": user.full_name,
        "major": user.major,
        "academic_level": user.academic_level,
        "academic_year": user.academic_year,
        "preferred_language": user.preferred_language,
        "current_gpa": user.current_gpa,
        "total_completed_credits": user.total_completed_credits,
        "total_quality_points": user.total_quality_points,
        "academic_standing": user.academic_standing,
        "completed_courses": completed,
        "registered_courses": registered,
    }


def build_domain_student_record(user: User, db: Session) -> StudentRecord:
    data = build_student_record_dict(user, db)
    record = StudentRecord(
        student_id=data["student_id"],
        student_name=data["student_name"],
        major=data["major"],
        academic_level=data["academic_level"],
        current_gpa=data["current_gpa"],
        total_completed_credits=data["total_completed_credits"],
        total_quality_points=data["total_quality_points"],
        academic_standing=data["academic_standing"],
        completed_courses=[CourseRecord(**c) for c in data["completed_courses"]],
        registered_courses=[RegisteredCourseRecord(**r) for r in data["registered_courses"]],
    )
    if record.completed_courses:
        record.recalculate_academic_metrics()
    return record


# ----------------- Pydantic Schemas -----------------
class RegisterRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=6, max_length=128)
    full_name: str = Field(..., min_length=1, max_length=255)
    academic_year: Optional[str] = Field(default="2026/2027", max_length=32)
    major: Optional[str] = Field(default="Data Sciences & Analytics", max_length=255)
    preferred_language: Optional[str] = Field(default="ar", max_length=10)


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=1, max_length=128)


class AuthResponse(BaseModel):
    token: str
    user: Dict[str, Any]


class MeResponse(BaseModel):
    user: Dict[str, Any]
    student_record: Dict[str, Any]


class AuthProvidersResponse(BaseModel):
    google: bool
    github: bool


class UserRecordUpdateRequest(BaseModel):
    student_id: str = ""
    student_name: Optional[str] = None
    major: str = "Data Sciences & Analytics"
    academic_level: int = Field(default=1, ge=1, le=5)
    academic_year: Optional[str] = Field(default="2026/2027", max_length=32)
    preferred_language: Optional[str] = Field(default=None, max_length=10)
    current_gpa: float = Field(default=0.0, ge=0.0, le=4.0)
    total_completed_credits: int = Field(default=0, ge=0)
    total_quality_points: float = Field(default=0.0, ge=0.0)
    academic_standing: str = "Good Standing"
    completed_courses: List[CourseRecord] = Field(default_factory=list)
    registered_courses: List[RegisteredCourseRecord] = Field(default_factory=list)


class CreateChatSessionRequest(BaseModel):
    title: Optional[str] = Field(default="New Chat", max_length=255)


class ChatSessionSummary(BaseModel):
    id: str
    title: str
    created_at: str
    updated_at: str
    message_count: int = 0


class ChatSessionBasic(BaseModel):
    id: str
    title: str
    created_at: str
    updated_at: str


class ChatMessageItem(BaseModel):
    id: int
    role: str
    content: str
    model_used: Optional[str] = None
    created_at: str


class ChatSessionDetailResponse(BaseModel):
    session: ChatSessionBasic
    messages: List[ChatMessageItem]


# ----------------- Auth Endpoints -----------------
def _normalize_email(email: str) -> str:
    cleaned = email.strip().lower()
    if "@" not in cleaned or "." not in cleaned.split("@")[-1]:
        raise HTTPException(status_code=422, detail="Please enter a valid email address.")
    return cleaned


@router.post("/api/auth/register", response_model=AuthResponse, tags=["Auth"])
def register_user(payload: RegisterRequest, db: Session = Depends(get_db)) -> AuthResponse:
    email = _normalize_email(payload.email)
    existing = db.scalar(select(User).where(User.email == email))
    if existing:
        raise HTTPException(status_code=409, detail="An account with this email already exists.")

    lang = (payload.preferred_language or "ar").strip().lower()
    if lang not in ("ar", "en"):
        lang = "ar"

    user = User(
        email=email,
        password_hash=hash_password(payload.password),
        full_name=payload.full_name.strip() or "Student",
        academic_year=(payload.academic_year or "2026/2027").strip() or "2026/2027",
        major=(payload.major or "Data Sciences & Analytics").strip() or "Data Sciences & Analytics",
        preferred_language=lang,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    token = create_access_token(user.id, user.email)
    return AuthResponse(token=token, user=serialize_user(user))


@router.post("/api/auth/login", response_model=AuthResponse, tags=["Auth"])
def login_user(payload: LoginRequest, db: Session = Depends(get_db)) -> AuthResponse:
    email = _normalize_email(payload.email)
    user = db.scalar(select(User).where(User.email == email))
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password.")

    token = create_access_token(user.id, user.email)
    return AuthResponse(token=token, user=serialize_user(user))


@router.get("/api/auth/me", response_model=MeResponse, tags=["Auth"])
def get_me(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MeResponse:
    return MeResponse(
        user=serialize_user(current_user),
        student_record=build_student_record_dict(current_user, db),
    )


@router.get("/api/auth/providers", response_model=AuthProvidersResponse, tags=["Auth"])
def auth_providers() -> AuthProvidersResponse:
    return AuthProvidersResponse(
        google=bool((os.getenv("GOOGLE_CLIENT_ID") or "").strip()),
        github=bool((os.getenv("GITHUB_CLIENT_ID") or "").strip()),
    )


# ----------------- OAuth (Google & GitHub) -----------------
def _get_frontend_url() -> str:
    return (os.getenv("FRONTEND_URL") or "http://localhost:3000").strip().rstrip("/")


def _build_callback_url(request: Request, provider: str) -> str:
    proto = request.headers.get("x-forwarded-proto") or request.url.scheme
    host = request.headers.get("x-forwarded-host") or request.headers.get("host") or request.url.netloc
    return f"{proto}://{host}/api/auth/oauth/{provider}/callback"


def _get_oauth_credentials(provider: str) -> tuple[str, str]:
    if provider == "google":
        return (
            (os.getenv("GOOGLE_CLIENT_ID") or "").strip(),
            (os.getenv("GOOGLE_CLIENT_SECRET") or "").strip(),
        )
    if provider == "github":
        return (
            (os.getenv("GITHUB_CLIENT_ID") or "").strip(),
            (os.getenv("GITHUB_CLIENT_SECRET") or "").strip(),
        )
    raise HTTPException(status_code=400, detail=f"Unsupported OAuth provider '{provider}'.")


@router.get("/api/auth/oauth/{provider}/start", tags=["Auth"])
def oauth_start(provider: str, request: Request) -> RedirectResponse:
    provider = provider.lower().strip()
    if provider not in ("google", "github"):
        raise HTTPException(status_code=400, detail=f"Unsupported OAuth provider '{provider}'.")

    client_id, client_secret = _get_oauth_credentials(provider)
    if not client_id or not client_secret:
        raise HTTPException(
            status_code=503,
            detail=(
                f"{provider.title()} OAuth is not configured on the server. "
                f"Set {provider.upper()}_CLIENT_ID and {provider.upper()}_CLIENT_SECRET."
            ),
        )

    redirect_uri = _build_callback_url(request, provider)
    state = _sign_payload(
        {
            "typ": "oauth_state",
            "provider": provider,
            "nonce": secrets.token_urlsafe(12),
            "exp": int(time.time()) + _OAUTH_STATE_TTL_SECONDS,
        }
    )

    if provider == "google":
        params = urlencode(
            {
                "client_id": client_id,
                "redirect_uri": redirect_uri,
                "response_type": "code",
                "scope": "openid email profile",
                "state": state,
                "access_type": "online",
                "prompt": "select_account",
            }
        )
        return RedirectResponse(f"https://accounts.google.com/o/oauth2/v2/auth?{params}", status_code=302)

    params = urlencode(
        {
            "client_id": client_id,
            "redirect_uri": redirect_uri,
            "scope": "read:user user:email",
            "state": state,
        }
    )
    return RedirectResponse(f"https://github.com/login/oauth/authorize?{params}", status_code=302)


@router.get("/api/auth/oauth/{provider}/callback", tags=["Auth"])
async def oauth_callback(
    provider: str,
    request: Request,
    code: Optional[str] = Query(default=None),
    state: Optional[str] = Query(default=None),
    error: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
) -> RedirectResponse:
    provider = provider.lower().strip()
    frontend_login = f"{_get_frontend_url()}/login"

    if provider not in ("google", "github"):
        return RedirectResponse(f"{frontend_login}?{urlencode({'error': 'unsupported_provider'})}", status_code=302)

    if error:
        return RedirectResponse(f"{frontend_login}?{urlencode({'error': error})}", status_code=302)

    if not code or not state:
        return RedirectResponse(f"{frontend_login}?{urlencode({'error': 'missing_oauth_params'})}", status_code=302)

    state_payload = _verify_signed_payload(state)
    if not state_payload or state_payload.get("typ") != "oauth_state" or state_payload.get("provider") != provider:
        return RedirectResponse(f"{frontend_login}?{urlencode({'error': 'invalid_oauth_state'})}", status_code=302)

    client_id, client_secret = _get_oauth_credentials(provider)
    if not client_id or not client_secret:
        return RedirectResponse(f"{frontend_login}?{urlencode({'error': 'oauth_not_configured'})}", status_code=302)

    redirect_uri = _build_callback_url(request, provider)

    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            if provider == "google":
                token_resp = await client.post(
                    "https://oauth2.googleapis.com/token",
                    data={
                        "code": code,
                        "client_id": client_id,
                        "client_secret": client_secret,
                        "redirect_uri": redirect_uri,
                        "grant_type": "authorization_code",
                    },
                )
                token_resp.raise_for_status()
                access_token = token_resp.json().get("access_token")
                if not access_token:
                    raise ValueError("Missing Google access_token")

                profile_resp = await client.get(
                    "https://www.googleapis.com/oauth2/v2/userinfo",
                    headers={"Authorization": f"Bearer {access_token}"},
                )
                profile_resp.raise_for_status()
                profile = profile_resp.json()
                provider_account_id = str(profile.get("id") or "")
                email = (profile.get("email") or "").strip().lower()
                full_name = (profile.get("name") or email.split("@")[0] or "Student").strip()
                avatar_url = profile.get("picture")
            else:
                token_resp = await client.post(
                    "https://github.com/login/oauth/access_token",
                    headers={"Accept": "application/json"},
                    data={
                        "client_id": client_id,
                        "client_secret": client_secret,
                        "code": code,
                        "redirect_uri": redirect_uri,
                    },
                )
                token_resp.raise_for_status()
                access_token = token_resp.json().get("access_token")
                if not access_token:
                    raise ValueError("Missing GitHub access_token")

                gh_headers = {
                    "Authorization": f"Bearer {access_token}",
                    "Accept": "application/vnd.github+json",
                }
                profile_resp = await client.get("https://api.github.com/user", headers=gh_headers)
                profile_resp.raise_for_status()
                profile = profile_resp.json()
                provider_account_id = str(profile.get("id") or "")
                email = (profile.get("email") or "").strip().lower()
                if not email:
                    emails_resp = await client.get("https://api.github.com/user/emails", headers=gh_headers)
                    if emails_resp.status_code == 200:
                        emails = emails_resp.json() or []
                        primary = next((e for e in emails if e.get("primary") and e.get("verified")), None)
                        fallback = next((e for e in emails if e.get("verified")), None) or (emails[0] if emails else None)
                        chosen = primary or fallback
                        if chosen and chosen.get("email"):
                            email = str(chosen["email"]).strip().lower()
                full_name = (profile.get("name") or profile.get("login") or "Student").strip()
                avatar_url = profile.get("avatar_url")

        if not provider_account_id or not email:
            return RedirectResponse(f"{frontend_login}?{urlencode({'error': 'oauth_email_unavailable'})}", status_code=302)

        oauth_row = db.scalar(
            select(OAuthAccount).where(
                OAuthAccount.provider == provider,
                OAuthAccount.provider_account_id == provider_account_id,
            )
        )
        if oauth_row:
            user = db.get(User, oauth_row.user_id)
            if user and avatar_url and not user.avatar_url:
                user.avatar_url = avatar_url
                db.commit()
        else:
            user = db.scalar(select(User).where(User.email == email))
            if not user:
                user = User(
                    email=email,
                    password_hash=None,
                    full_name=full_name,
                    avatar_url=avatar_url,
                )
                db.add(user)
                db.flush()
            elif avatar_url and not user.avatar_url:
                user.avatar_url = avatar_url

            db.add(
                OAuthAccount(
                    user_id=user.id,
                    provider=provider,
                    provider_account_id=provider_account_id,
                )
            )
            db.commit()
            db.refresh(user)

        assert user is not None
        jwt_token = create_access_token(user.id, user.email)
        return RedirectResponse(f"{frontend_login}?{urlencode({'token': jwt_token})}", status_code=302)
    except Exception:
        return RedirectResponse(f"{frontend_login}?{urlencode({'error': 'oauth_exchange_failed'})}", status_code=302)


# ----------------- Student Record Persistence -----------------
@router.get("/api/user/record", tags=["User Record"])
def get_user_record(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    return build_student_record_dict(current_user, db)


@router.put("/api/user/record", tags=["User Record"])
def put_user_record(
    payload: UserRecordUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    domain_record = StudentRecord(
        student_id=payload.student_id,
        student_name=(payload.student_name or current_user.full_name or "Student").strip(),
        major=payload.major.strip() or current_user.major,
        academic_level=payload.academic_level,
        current_gpa=payload.current_gpa,
        total_completed_credits=payload.total_completed_credits,
        total_quality_points=payload.total_quality_points,
        academic_standing=payload.academic_standing,
        completed_courses=payload.completed_courses,
        registered_courses=payload.registered_courses,
    )
    if domain_record.completed_courses:
        domain_record.recalculate_academic_metrics()

    current_user.student_id = domain_record.student_id
    if payload.student_name is not None and payload.student_name.strip():
        current_user.full_name = payload.student_name.strip()
    current_user.major = domain_record.major
    current_user.academic_level = domain_record.academic_level
    if payload.academic_year is not None and payload.academic_year.strip():
        current_user.academic_year = payload.academic_year.strip()
    if payload.preferred_language is not None:
        lang = payload.preferred_language.strip().lower()
        if lang in ("ar", "en"):
            current_user.preferred_language = lang
    current_user.current_gpa = domain_record.current_gpa
    current_user.total_completed_credits = domain_record.total_completed_credits
    current_user.total_quality_points = domain_record.total_quality_points
    current_user.academic_standing = domain_record.academic_standing
    current_user.updated_at = datetime.now(timezone.utc)

    # Replace student_courses atomically
    db.query(StudentCourse).filter(StudentCourse.user_id == current_user.id).delete()

    for c in domain_record.completed_courses:
        db.add(
            StudentCourse(
                user_id=current_user.id,
                course_code=c.course_code,
                course_title=c.course_title,
                credit_hours=c.credit_hours,
                semester=c.semester,
                grade=c.grade,
                points=c.points if c.points is not None else c.calculate_points(),
                passed=c.passed if c.passed is not None else c.check_passed(),
                status="Complete",
            )
        )

    for r in domain_record.registered_courses:
        db.add(
            StudentCourse(
                user_id=current_user.id,
                course_code=r.course_code,
                course_title=r.course_title,
                credit_hours=r.credit_hours,
                semester=r.semester,
                grade=None,
                points=None,
                passed=None,
                status="Registered",
            )
        )

    db.commit()
    db.refresh(current_user)
    return build_student_record_dict(current_user, db)


# ----------------- Chat Session Persistence -----------------
@router.get("/api/chats", response_model=List[ChatSessionSummary], tags=["Chat History"])
def list_chat_sessions(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> List[ChatSessionSummary]:
    stmt = (
        select(ChatSession, func.count(ChatMessage.id).label("msg_count"))
        .outerjoin(ChatMessage, ChatMessage.session_id == ChatSession.id)
        .where(ChatSession.user_id == current_user.id)
        .group_by(ChatSession.id)
        .order_by(ChatSession.updated_at.desc())
    )
    rows = db.execute(stmt).all()
    return [
        ChatSessionSummary(
            id=session.id,
            title=session.title,
            created_at=_iso(session.created_at),
            updated_at=_iso(session.updated_at),
            message_count=int(msg_count or 0),
        )
        for session, msg_count in rows
    ]


@router.post("/api/chats", response_model=ChatSessionBasic, tags=["Chat History"])
def create_chat_session(
    payload: Optional[CreateChatSessionRequest] = Body(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ChatSessionBasic:
    title = ((payload.title if payload else None) or "New Chat").strip() or "New Chat"
    session = ChatSession(user_id=current_user.id, title=title)
    db.add(session)
    db.commit()
    db.refresh(session)
    return ChatSessionBasic(
        id=session.id,
        title=session.title,
        created_at=_iso(session.created_at),
        updated_at=_iso(session.updated_at),
    )


@router.get("/api/chats/{session_id}", response_model=ChatSessionDetailResponse, tags=["Chat History"])
def get_chat_session(
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ChatSessionDetailResponse:
    session = db.scalar(
        select(ChatSession).where(
            ChatSession.id == session_id,
            ChatSession.user_id == current_user.id,
        )
    )
    if not session:
        raise HTTPException(status_code=404, detail="Chat session not found.")

    messages = db.scalars(
        select(ChatMessage)
        .where(ChatMessage.session_id == session.id)
        .order_by(ChatMessage.id.asc())
    ).all()

    return ChatSessionDetailResponse(
        session=ChatSessionBasic(
            id=session.id,
            title=session.title,
            created_at=_iso(session.created_at),
            updated_at=_iso(session.updated_at),
        ),
        messages=[
            ChatMessageItem(
                id=m.id,
                role=m.role,
                content=m.content,
                model_used=m.model_used,
                created_at=_iso(m.created_at),
            )
            for m in messages
        ],
    )


@router.delete("/api/chats/{session_id}", tags=["Chat History"])
def delete_chat_session(
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    session = db.scalar(
        select(ChatSession).where(
            ChatSession.id == session_id,
            ChatSession.user_id == current_user.id,
        )
    )
    if not session:
        raise HTTPException(status_code=404, detail="Chat session not found.")

    db.delete(session)
    db.commit()
    return {"deleted": True, "id": session_id}
