# Architecture

Cue is deliberately a single-process application. The goal is to make remote usability testing operable by one person on one small server, while keeping the data model and privacy boundaries easy to audit.

## Non-goals

- Prototype editing (use Figma, Penpot, or plain HTML).
- Participant panels or recruitment.
- Passive product analytics or always-on session replay.
- Horizontal scaling in v0.1. SQLite is local, uploads are local files, and rate limits are in memory.

## Stack

| Layer            | Choice                                    | Why                                                         |
| ---------------- | ----------------------------------------- | ----------------------------------------------------------- |
| HTTP API         | [Hono](https://hono.dev) on Node 22+      | Small, typed, Web-standard Request/Response                 |
| Database         | SQLite via `better-sqlite3`               | Zero-ops, single file, synchronous queries, WAL             |
| Migrations       | Embedded SQL, `PRAGMA user_version`       | No migration toolchain, runs on boot                        |
| Web client       | React 19 + Vite + Tailwind CSS v4         | Fast builds, modern primitives, no runtime config           |
| Components       | Radix UI primitives + hand-rolled styles  | Accessible dialogs/menus without a design-system dependency |
| Charts           | Recharts                                  | Declarative SVG charts for reports                          |
| Recording        | Browser `MediaRecorder` + chunked uploads | No server-side transcoding or media server                  |
| AI               | OpenAI-compatible HTTP                    | Works with local models and any compatible gateway          |
| Password hashing | Node `crypto.scrypt`                      | Native, no extra dependency                                 |

## Process layout

```
server/
  index.ts           boot: env, migrations, HTTP server, graceful shutdown
  app.ts             middleware, route mounting, static SPA, security headers
  env.ts             environment parsing, data directory creation
  db.ts              connection, pragmas, migrations, query helpers
  lib/               ids, password hashing, stats, UA parsing, rate limits, serializers
  middleware/        session loading, ownership checks, CSRF origin checks
  routes/            auth, tests/steps, sessions/reports, public participant, settings
  services/          metrics, storage/range streaming, AI, retention
web/
  pages/             landing, auth, dashboard, builder, share, sessions, review, report, settings, participant flow
  components/        design primitives, app shell, report view, participant device check and runner
  lib/               API client, queries, recorder, event collector, theme, formatting
shared/
  types.ts           domain types shared by server and client (no runtime imports)
```

The server is bundled with esbuild into `dist/server/index.js`; `better-sqlite3` stays external because it is a native module. Vite emits the client to `dist/web`. In production one Node process serves `/api/*` and the SPA.

## Request flows

### 1. Creating a study

1. `POST /api/tests` creates a test row with a random 144-bit `public_token`, default consent text and settings.
2. Two starter steps (a task + an ease question) are inserted so the builder is never empty.
3. The builder autosaves each step with `PATCH /api/tests/:id/steps/:stepId` after a 700 ms debounce.
4. Publishing flips `status` to `live`. Drafts are only reachable through the owner's `?preview=1` link.

### 2. Participant session

```
GET  /api/public/tests/:token             → study + domain-safe steps
POST /api/public/tests/:token/participants → participant + client token (consent recorded)
POST /api/public/participants/:id/recording/start
POST /api/public/participants/:id/recording/chunk?seq=0..n
POST /api/public/participants/:id/steps/:stepId/start
POST /api/public/participants/:id/events  (batched every 4 s, keepalive on unload)
POST /api/public/participants/:id/steps/:stepId/finish
POST /api/public/participants/:id/recording/finish
POST /api/public/participants/:id/complete
```

- The client stores only `{ participantId, token }` in `localStorage`, keyed by the study token. The server stores a SHA-256 hash of the token, never the token itself.
- A participant can resume for 24 hours. Preview sessions are flagged `is_preview = 1` and excluded from every metric and list.
- Task durations are computed from server timestamps (`started_at` → `finished_at`), not trusted from the client.
- Answers are JSON, capped at 10 KB. Interaction events are capped at 2 KB each and 120 per batch.

### 3. Recording pipeline

1. `getDisplayMedia` + `getUserMedia` are requested from a click. Audio is mixed into the screen stream with Web Audio.
2. `MediaRecorder` emits a chunk every 3 seconds. A client queue uploads chunks sequentially with `seq`; the server appends them in order and rejects out-of-order chunks.
3. If a chunk fails, the client retries four times with backoff. If the upload cannot finish, the participant flow still completes and the session is marked without video.
4. On finish, the server stats the file, records bytes and duration, and marks the recording `ready` (or deletes a zero-byte file).
5. Playback uses authenticated range requests (`206 Partial Content`) so seeking works without loading the file into memory.

Limitations: recordings are not transcoded; the browser's WebM/MP4 is stored as-is. Chrome/Edge on desktop produce WebM (VP9/VP8 + Opus). Safari may produce MP4. The review player relies on the browser supporting the same container.

### 4. Metrics and reports

Metrics are SQL aggregates over `participants`, `step_runs` and `events`, computed when the report endpoint is requested. There is no materialized analytics table, so a deleted session disappears from the report immediately.

- Completion rate: completed step runs / started step runs.
- Median time: computed in JavaScript from finished task runs.
- Ease: arithmetic mean of the 1–7 single ease question.
- Friction: counts of `rage_click` and `dead_click` events per step; `frictionTotal` also includes events with no step.
- Free-text answers are truncated for display and capped before being sent to an AI endpoint.

### 5. AI report

`POST /api/tests/:id/report/ai` builds a JSON snapshot (metrics, answers, notes, transcripts), calls the configured `/v1/chat/completions` endpoint, validates the response with Zod, and stores the latest report in `reports`. The prompt instructs the model to use only the supplied evidence. See [AI.md](AI.md).

## Security model

| Concern                   | Mitigation                                                                                                   |
| ------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Session fixation / theft  | 256-bit random cookie, only a SHA-256 hash stored server-side, `HttpOnly`, `SameSite=Lax`, optional `Secure` |
| CSRF                      | SameSite cookie + Origin check on every mutating `/api/*` request                                            |
| Password storage          | scrypt with per-password salt and constant-time comparison                                                   |
| Broken access control     | Every staff route re-checks test ownership; every participant route verifies the participant token hash      |
| Participant enumeration   | IDs alone are insufficient; the client token is required and is 256-bit                                      |
| Upload abuse              | Per-chunk and total recording caps, sequencing, content-length checks, single-process rate limits            |
| XSS                       | React escaping, no `dangerouslySetInnerHTML`, restrictive CSP without `unsafe-inline` scripts                |
| Clickjacking              | `X-Frame-Options: DENY` + `frame-ancestors 'none'`                                                           |
| Indexing of private links | `noindex` headers and `robots.txt` disallow rules                                                            |
| Data retention            | Optional policy deletes sessions and files every six hours                                                   |

## Deployment topology

```
Internet ──► reverse proxy (Caddy/nginx, TLS) ──► cue:8080
                                                   │
                                            /data (volume)
                                            ├─ cue.db (+ -wal/-shm)
                                            └─ recordings/*.webm
```

One replica. Back up the whole `/data` directory atomically (see [SELF-HOSTING.md](SELF-HOSTING.md)).

## Trade-offs

- **SQLite over Postgres** loses concurrent write throughput at very high scale, but a single research team rarely exceeds a handful of sessions per minute. It wins on backup, setup and auditability.
- **No transcoding** keeps the container small but means the stored file depends on the participant's browser codec. Desktop Chrome/Edge are the supported default.
- **Interaction events are collected on the Cue overlay**, not inside arbitrary iframes or third-party tabs. Screen video covers the target site; click metrics are best-effort there. This is documented in the participant consent text.
- **Preview sessions are excluded from analytics**, which keeps demo clicks out of research data at the cost of a few extra rows.
- **In-memory rate limiting** is appropriate for a single process. Running multiple replicas would require a shared limiter and shared storage.
