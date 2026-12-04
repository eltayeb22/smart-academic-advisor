from __future__ import annotations

import os
import tempfile
from pathlib import Path
from typing import Generator, Optional

os.environ.setdefault("DISABLE_SQLALCHEMY_CEXT_RUNTIME", "1")

from sqlalchemy import Engine, create_engine, event
from sqlalchemy.orm import Session, sessionmaker

from db.models import Base

ROOT_DIR = Path(__file__).resolve().parent.parent
DEFAULT_SQLITE_PATH = ROOT_DIR / "data" / "advisor.db"

_engine: Optional[Engine] = None
_SessionLocal: Optional[sessionmaker[Session]] = None
_active_database_url: Optional[str] = None
_override_database_url: Optional[str] = None


def _resolve_database_url(explicit_url: Optional[str] = None) -> str:
    if explicit_url is not None:
        raw_url = explicit_url.strip()
    elif _override_database_url is not None:
        raw_url = _override_database_url.strip()
    else:
        raw_url = os.getenv("DATABASE_URL", "").strip()
    if raw_url:
        # Normalize legacy postgres:// URLs (Neon/Heroku/Supabase) and pin the
        # psycopg (v3) driver that ships with the production requirements.
        if raw_url.startswith("postgres://"):
            raw_url = "postgresql://" + raw_url[len("postgres://") :]
        if raw_url.startswith("postgresql://"):
            raw_url = "postgresql+psycopg://" + raw_url[len("postgresql://") :]
        return raw_url

    # Local SQLite default (with read-only serverless fallback to /tmp)
    db_path = DEFAULT_SQLITE_PATH
    try:
        db_path.parent.mkdir(parents=True, exist_ok=True)
        # Quick writability probe for read-only serverless filesystems (e.g., Vercel /var/task)
        if not os.access(db_path.parent, os.W_OK):
            raise PermissionError("data dir not writable")
    except OSError:
        db_path = Path(tempfile.gettempdir()) / "advisor.db"

    return f"sqlite:///{db_path.as_posix()}"


def _build_engine(database_url: str) -> Engine:
    is_sqlite = database_url.startswith("sqlite")
    kwargs: dict = {"future": True}
    if is_sqlite:
        kwargs["connect_args"] = {"check_same_thread": False}
    else:
        kwargs["pool_pre_ping"] = True

    engine = create_engine(database_url, **kwargs)

    if is_sqlite:
        @event.listens_for(engine, "connect")
        def _set_sqlite_pragma(dbapi_connection, _connection_record):
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()

    return engine


def get_engine() -> Engine:
    global _engine, _SessionLocal, _active_database_url
    target_url = _resolve_database_url()
    if _engine is None or _active_database_url != target_url:
        if _engine is not None:
            _engine.dispose()
        _engine = _build_engine(target_url)
        _SessionLocal = sessionmaker(bind=_engine, autocommit=False, autoflush=False, expire_on_commit=False)
        _active_database_url = target_url
        Base.metadata.create_all(bind=_engine)
    return _engine


def reset_engine(database_url: Optional[str] = None) -> Engine:
    """Re-initializes the database engine (useful for tests or switching DATABASE_URL)."""
    global _engine, _SessionLocal, _active_database_url, _override_database_url
    if _engine is not None:
        _engine.dispose()
    _override_database_url = database_url
    target_url = _resolve_database_url(database_url)
    _engine = _build_engine(target_url)
    _SessionLocal = sessionmaker(bind=_engine, autocommit=False, autoflush=False, expire_on_commit=False)
    _active_database_url = target_url
    Base.metadata.create_all(bind=_engine)
    return _engine


def init_db() -> None:
    """Ensures all relational tables exist."""
    engine = get_engine()
    Base.metadata.create_all(bind=engine)


def get_session_factory() -> sessionmaker[Session]:
    get_engine()
    assert _SessionLocal is not None
    return _SessionLocal


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency yielding a SQLAlchemy 2.0 Session."""
    factory = get_session_factory()
    db = factory()
    try:
        yield db
    finally:
        db.close()
