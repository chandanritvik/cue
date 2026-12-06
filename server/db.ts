import Database from "better-sqlite3";
import { env } from "./env.js";

export const db = new Database(env.dbPath);

db.pragma("journal_mode = WAL");
db.pragma("synchronous = NORMAL");
db.pragma("foreign_keys = ON");
db.pragma("busy_timeout = 5000");

const migrations: string[] = [
  /* 001 — initial schema */
  `
  CREATE TABLE users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL COLLATE NOCASE UNIQUE,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
    created_at TEXT NOT NULL,
    last_login_at TEXT
  );

  CREATE TABLE auth_sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    user_agent TEXT
  );
  CREATE INDEX idx_auth_sessions_user ON auth_sessions(user_id);

  CREATE TABLE tests (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'live', 'closed')),
    public_token TEXT NOT NULL UNIQUE,
    report_token TEXT UNIQUE,
    consent_text TEXT NOT NULL,
    settings TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    published_at TEXT
  );
  CREATE INDEX idx_tests_owner ON tests(owner_id);

  CREATE TABLE steps (
    id TEXT PRIMARY KEY,
    test_id TEXT NOT NULL REFERENCES tests(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('task', 'question')),
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    url TEXT,
    time_limit_sec INTEGER,
    config TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX idx_steps_test ON steps(test_id, position);

  CREATE TABLE participants (
    id TEXT PRIMARY KEY,
    test_id TEXT NOT NULL REFERENCES tests(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'abandoned')),
    consent_at TEXT,
    recording_consent INTEGER NOT NULL DEFAULT 0,
    device TEXT,
    browser TEXT,
    os TEXT,
    recording_status TEXT NOT NULL DEFAULT 'none' CHECK (recording_status IN ('none', 'uploading', 'ready', 'failed')),
    recording_bytes INTEGER NOT NULL DEFAULT 0,
    duration_ms INTEGER,
    created_at TEXT NOT NULL,
    completed_at TEXT,
    last_seen_at TEXT NOT NULL,
    UNIQUE (test_id, token_hash)
  );
  CREATE INDEX idx_participants_test ON participants(test_id, created_at);

  CREATE TABLE step_runs (
    id TEXT PRIMARY KEY,
    participant_id TEXT NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
    step_id TEXT NOT NULL REFERENCES steps(id) ON DELETE CASCADE,
    started_at TEXT,
    finished_at TEXT,
    duration_ms INTEGER,
    outcome TEXT CHECK (outcome IN ('completed', 'abandoned', 'skipped')),
    ease INTEGER,
    answer TEXT,
    attempts INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    UNIQUE (participant_id, step_id)
  );
  CREATE INDEX idx_step_runs_step ON step_runs(step_id);
  CREATE INDEX idx_step_runs_participant ON step_runs(participant_id);

  CREATE TABLE events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    participant_id TEXT NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
    step_id TEXT,
    at_ms INTEGER NOT NULL,
    type TEXT NOT NULL,
    data TEXT
  );
  CREATE INDEX idx_events_participant ON events(participant_id, at_ms);

  CREATE TABLE recordings (
    id TEXT PRIMARY KEY,
    participant_id TEXT NOT NULL UNIQUE REFERENCES participants(id) ON DELETE CASCADE,
    path TEXT NOT NULL,
    mime TEXT NOT NULL,
    bytes INTEGER NOT NULL DEFAULT 0,
    expected_chunks INTEGER,
    received_chunks INTEGER NOT NULL DEFAULT 0,
    duration_ms INTEGER,
    offset_ms INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'uploading' CHECK (status IN ('none', 'uploading', 'ready', 'failed')),
    transcript TEXT,
    created_at TEXT NOT NULL,
    completed_at TEXT
  );

  CREATE TABLE notes (
    id TEXT PRIMARY KEY,
    participant_id TEXT NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
    author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    at_ms INTEGER,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX idx_notes_participant ON notes(participant_id);

  CREATE TABLE reports (
    id TEXT PRIMARY KEY,
    test_id TEXT NOT NULL REFERENCES tests(id) ON DELETE CASCADE,
    model TEXT NOT NULL,
    content TEXT NOT NULL,
    created_by TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX idx_reports_test ON reports(test_id, created_at);

  CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  `,
  /* 002 — preview sessions are excluded from analytics */
  `
  ALTER TABLE participants ADD COLUMN is_preview INTEGER NOT NULL DEFAULT 0;
  CREATE INDEX idx_participants_preview ON participants(test_id, is_preview);
  `,
];

let version = db.pragma("user_version", { simple: true }) as number;

if (version < migrations.length) {
  db.transaction(() => {
    for (let index = version; index < migrations.length; index += 1) {
      db.exec(migrations[index]!);
      db.pragma(`user_version = ${index + 1}`);
    }
  })();
  version = migrations.length;
}

export function first<T>(sql: string, ...params: unknown[]): T | undefined {
  return db.prepare(sql).get(...params) as T | undefined;
}

export function all<T>(sql: string, ...params: unknown[]): T[] {
  return db.prepare(sql).all(...params) as T[];
}

export function run(sql: string, ...params: unknown[]): Database.RunResult {
  return db.prepare(sql).run(...params);
}

export function tx<T>(fn: () => T): T {
  return db.transaction(fn)();
}

export function getSetting(key: string): string | null {
  const row = first<{ value: string }>("SELECT value FROM settings WHERE key = ?", key);
  return row?.value ?? null;
}

export function setSetting(key: string, value: string): void {
  run(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    key,
    value,
    new Date().toISOString(),
  );
}
