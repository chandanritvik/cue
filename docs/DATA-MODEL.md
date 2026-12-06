# Data model

Cue uses one SQLite database (`$DATA_DIR/cue.db`) in WAL mode, plus a `recordings/` directory. All timestamps are ISO-8601 UTC strings. Primary keys are prefixed random IDs (`tst_…`, `par_…`, `stp_…`).

## Tables

### `users`

Staff accounts. `role` is `admin` or `member` (v0.1 does not yet implement team-level permissions; each user owns their own studies). `password_hash` uses the `scrypt$N$r$p$salt$hash` format.

### `auth_sessions`

Server-side sessions. `id` is the SHA-256 hash of the cookie value. Expired rows are removed on boot and every six hours.

### `tests`

A study.

| Column                 | Notes                                                          |
| ---------------------- | -------------------------------------------------------------- |
| `owner_id`             | FK → users, cascade delete                                     |
| `title`, `description` | Research framing                                               |
| `status`               | `draft`, `live`, `closed`                                      |
| `public_token`         | 144-bit capability token used in `/t/:token`                   |
| `report_token`         | Optional capability token for `/r/:token`; `NULL` = not shared |
| `consent_text`         | Customisable, versioned implicitly by the session copy         |
| `settings`             | JSON: recording toggles, progress, device collection           |
| `published_at`         | First time the study went live                                 |

### `steps`

Ordered tasks and questions.

| Column           | Notes                                                                                                                           |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `kind`           | `task` or `question`                                                                                                            |
| `position`       | 0-based order; rewritten on delete/reorder                                                                                      |
| `url`            | Target website for tasks (optional)                                                                                             |
| `time_limit_sec` | Suggested limit, not enforced server-side                                                                                       |
| `config`         | JSON: task `{ease, hideAbandon, hint}` or question `{questionKind, options, min, max, minLabel, maxLabel, maxLength, required}` |

### `participants`

One participant's run of one study.

| Column                           | Notes                                        |
| -------------------------------- | -------------------------------------------- |
| `token_hash`                     | SHA-256 of the client token; unique per test |
| `status`                         | `active`, `completed`, `abandoned`           |
| `consent_at`                     | When the consent checkbox was accepted       |
| `recording_consent`              | 0/1; interactions are rejected without it    |
| `device`, `browser`, `os`        | Coarse UA parse only when enabled            |
| `recording_status`               | `none`, `uploading`, `ready`, `failed`       |
| `recording_bytes`, `duration_ms` | Display metrics                              |
| `is_preview`                     | 1 = owner preview, excluded from analytics   |
| `last_seen_at`                   | Resume window (24 hours)                     |

### `step_runs`

One row per participant × step.

| Column                      | Notes                                |
| --------------------------- | ------------------------------------ |
| `started_at`, `finished_at` | Server clock                         |
| `duration_ms`               | Derived from server timestamps       |
| `outcome`                   | `completed`, `abandoned`, `skipped`  |
| `ease`                      | 1–7 single ease question, nullable   |
| `answer`                    | JSON for question steps, nullable    |
| `attempts`                  | Incremented when a step is restarted |

### `events`

Interaction telemetry tied to a participant and (when known) a step.

| Column  | Notes                                                                                                                                                                                        |
| ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `at_ms` | Milliseconds since the participant was created                                                                                                                                               |
| `type`  | `click`, `dead_click`, `rage_click`, `scroll_depth`, `tab_hidden`, `tab_visible`, `field_focus`, `task_paused`, `task_resumed`, `recording_paused`, `recording_resumed`, `recording_stopped` |
| `data`  | JSON with tags, truncated labels, coordinates, depth — never typed values                                                                                                                    |

Click events may have `step_id = NULL` when they occur between steps; the report's friction total includes them.

### `recordings`

One row per participant (unique FK). `path` is a filename inside `$DATA_DIR/recordings`, never an absolute path. `offset_ms` is how long after participant creation the recording began, used to align the review timeline. `transcript` is filled by the optional Whisper-compatible endpoint.

### `notes`

Researcher annotations, optionally pinned to a video timestamp (`at_ms`). Author name is joined for display.

### `reports`

Every AI generation is stored (latest is shown). `content` is validated JSON: headline, summary, themes, recommendations, quotes. `model` records the model that produced it.

### `settings`

Key/value runtime configuration: workspace name, retention override, AI base URL/model/key/temperature, transcription config. API keys are stored in plaintext inside the local database — protect the data volume.

## Relationships and deletion

```
users ─┬─< tests ─┬─< steps ─< step_runs >─ participants
       │          └─< participants ─┬─< events
       │                            ├─< recordings
       │                            └─< notes
       └─< auth_sessions            reports >─ tests
```

Foreign keys are enforced (`PRAGMA foreign_keys = ON`) with `ON DELETE CASCADE`. Deleting a study removes its sessions, metrics and database rows; the route also removes recording files from disk before deleting the row. Deleting a session removes its video file. The retention job does the same for old sessions.

## Migrations

SQL migrations are an ordered array in `server/db.ts`. On boot, Cue compares `PRAGMA user_version` with the array length and applies missing migrations in a transaction, then bumps the version. Add new migrations as new array entries; never edit a released migration.

## Files on disk

```
$DATA_DIR/
  cue.db
  cue.db-wal
  cue.db-shm
  recordings/
    par_<id>.webm
    par_<id>.mp4
```

Back up the database and the recordings directory together. Copying only `cue.db` while WAL files are active can produce an inconsistent snapshot; stop the container or use SQLite's backup API / `VACUUM INTO`.
