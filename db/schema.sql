-- Smart Academic Advisor — Relational Database Schema
-- Compatible with SQLite 3.x (with PRAGMA foreign_keys = ON) and PostgreSQL 14+

CREATE TABLE IF NOT EXISTS users (
    id VARCHAR(36) PRIMARY KEY,
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(255),
    full_name VARCHAR(255) NOT NULL DEFAULT 'Student',
    avatar_url VARCHAR(1024),
    student_id VARCHAR(64) NOT NULL DEFAULT '',
    major VARCHAR(255) NOT NULL DEFAULT 'Data Sciences & Analytics',
    academic_level INTEGER NOT NULL DEFAULT 1,
    academic_year VARCHAR(32) NOT NULL DEFAULT '2026/2027',
    current_gpa DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    total_completed_credits INTEGER NOT NULL DEFAULT 0,
    total_quality_points DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    academic_standing VARCHAR(64) NOT NULL DEFAULT 'Good Standing',
    preferred_language VARCHAR(10) NOT NULL DEFAULT 'ar',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS ix_users_email ON users (email);

CREATE TABLE IF NOT EXISTS oauth_accounts (
    id SERIAL PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    provider VARCHAR(32) NOT NULL, -- 'google' | 'github'
    provider_account_id VARCHAR(255) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_oauth_provider_account UNIQUE (provider, provider_account_id)
);

CREATE INDEX IF NOT EXISTS ix_oauth_accounts_user_id ON oauth_accounts (user_id);

CREATE TABLE IF NOT EXISTS student_courses (
    id SERIAL PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    course_code VARCHAR(64) NOT NULL,
    course_title VARCHAR(255) NOT NULL,
    credit_hours INTEGER NOT NULL DEFAULT 3,
    semester VARCHAR(64) NOT NULL DEFAULT 'Fall 2026/2027',
    grade VARCHAR(16),
    points DOUBLE PRECISION,
    passed BOOLEAN,
    status VARCHAR(32) NOT NULL DEFAULT 'Complete', -- 'Complete' | 'Registered'
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS ix_student_courses_user_id ON student_courses (user_id);

CREATE TABLE IF NOT EXISTS chat_sessions (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL DEFAULT 'New Chat',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS ix_chat_sessions_user_id ON chat_sessions (user_id);

CREATE TABLE IF NOT EXISTS chat_messages (
    id SERIAL PRIMARY KEY,
    session_id VARCHAR(36) NOT NULL REFERENCES chat_sessions (id) ON DELETE CASCADE,
    user_id VARCHAR(36) NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    role VARCHAR(16) NOT NULL, -- 'user' | 'assistant'
    content TEXT NOT NULL,
    model_used VARCHAR(128),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS ix_chat_messages_session_id ON chat_messages (session_id);
CREATE INDEX IF NOT EXISTS ix_chat_messages_user_id ON chat_messages (user_id);
