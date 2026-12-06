<p align="center">
  <img src="public/logo.svg" width="72" height="72" alt="Cue logo" />
</p>

<h1 align="center">Cue</h1>

<p align="center">
  <strong>Open-source, self-hosted usability testing.</strong><br />
  Create tasks, share one link, record real sessions with consent, measure friction, and generate reports — with optional local AI.<br />
  An independent, AGPL-3.0 alternative to UserTesting and Maze that runs as a single container.
</p>

<p align="center">
  <a href="LICENSE"><img alt="License: AGPL-3.0" src="https://img.shields.io/badge/license-AGPL--3.0-5B4BE6" /></a>
  <a href="#quick-start"><img alt="Single container" src="https://img.shields.io/badge/deploy-1%20container-15803D" /></a>
  <img alt="Node 22+" src="https://img.shields.io/badge/node-22%2B-339933" />
  <a href="CONTRIBUTING.md"><img alt="PRs welcome" src="https://img.shields.io/badge/PRs-welcome-5B4BE6" /></a>
</p>

![Cue usability report](docs/screenshots/report.jpg)

## Why Cue

Commercial research platforms charge per seat and per response, and keep the recordings. Most open-source alternatives either need a prototype editor, MongoDB + Java, or an external Supabase project before you can run a single test.

Cue takes the narrow, useful part — **task-based usability testing on a real product** — and makes it a single Node process with SQLite and a recordings folder. Participants get a link. Researchers get recordings, task metrics, friction signals and a report they can share.

- **No mandatory external services.** No Postgres, Redis, S3, Supabase, SMTP or payment provider.
- **No participant accounts.** A capability link plus explicit consent is the whole onboarding.
- **No telemetry.** The only outbound request is to an AI endpoint you configure yourself.
- **No paywalled features.** Studies, sessions, recordings, reports and team accounts are all in this repository.

## What's inside

| Area                       | Included                                                                                                                                        |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| **Studies**                | Tasks with a target URL, time limits and hints; scale, single/multi choice and text questions; reusable steps; draft → live → closed lifecycle  |
| **Participant experience** | Consent screen, screen + microphone check, task runner, ease ratings, resume after interruption, mobile-friendly layout                         |
| **Recording**              | Screen + mic mixed into one file, chunked 3-second uploads with retries, pause/resume, download                                                 |
| **Measurement**            | Task completion, abandon rate, time on task, median/mean, SEQ (1–7), dead clicks, rage clicks, scroll depth, tab switches                       |
| **Review**                 | Video player, clickable timeline, task results, timestamped notes, event log, optional transcript                                               |
| **Reports**                | Completion funnel, per-task metrics, question distributions, device/browser breakdown, CSV/JSON export, print-to-PDF, public read-only link     |
| **AI (optional)**          | OpenAI-compatible chat endpoint (Ollama, LM Studio, llama.cpp, vLLM, or your own); grounded report generation; Whisper-compatible transcription |
| **Operations**             | One Docker image, SQLite + files, automatic migrations, healthcheck, non-root user, data retention, first-run setup, open/closed registration   |

<p align="center">
  <img src="docs/screenshots/session-review.jpg" alt="Reviewing a recorded session with a timeline and notes" width="49%" />
  <img src="docs/screenshots/builder.jpg" alt="Building a usability study" width="49%" />
</p>

## Quick start

Requirements: Docker with the Compose plugin, and a host with ~1 GB RAM.

```bash
git clone https://github.com/chandanritvik/cue.git
cd cue
docker compose up -d --build
```

Open <http://localhost:8080> and create the first administrator account.

Everything lives in the `cue-data` volume: the SQLite database plus recordings. To use a bind mount instead, edit `docker-compose.yml`:

```yaml
volumes:
  - ./data:/data
```

### Behind HTTPS

Set `BASE_URL` so share links and cookies use the public origin:

```yaml
environment:
  BASE_URL: https://research.example.com
  COOKIE_SECURE: "true"
```

There is a ready-made Caddy overlay:

```bash
DOMAIN=research.example.com docker compose -f docker-compose.yml -f docker-compose.caddy.yml up -d --build
```

See [docs/SELF-HOSTING.md](docs/SELF-HOSTING.md) for reverse proxies, backups, upgrades and sizing.

### Run without Docker

```bash
npm install
npm run build
DATA_DIR=./data PORT=8080 npm start
```

### Local development

```bash
npm install
cp .env.example .env
npm run dev          # API on :8080, Vite on :5173
```

The Vite dev server proxies `/api` to the API. Use <http://localhost:5173>.

```bash
npm run typecheck    # TypeScript, no emit
npm test             # Vitest unit tests
npm run build        # Web client + bundled server
BASE_URL=http://127.0.0.1:8080 ./scripts/smoke-test.sh   # end-to-end API checks
```

## Optional local AI

Cue is fully functional without AI. When you want summaries, run a model locally and point Cue at it in **Settings → AI analysis**.

```bash
docker run -d --name ollama -p 11434:11434 -v ollama:/root/.ollama ollama/ollama
docker exec -it ollama ollama pull qwen2.5:7b-instruct
```

- Base URL: `http://host.docker.internal:11434` (Cue in Docker, Ollama on the host)
- Or `http://ollama:11434` when both share a Compose network
- Model: `qwen2.5:7b-instruct`

Cue calls `POST /v1/chat/completions` with a single JSON payload containing the computed metrics, question answers, researcher notes and any transcripts. Nothing is sent unless you press **Generate analysis**. For speech-to-text, configure a Whisper-compatible `/v1/audio/transcriptions` endpoint. Details: [docs/AI.md](docs/AI.md).

## Configuration

| Variable           | Default                   | Purpose                                              |
| ------------------ | ------------------------- | ---------------------------------------------------- |
| `BASE_URL`         | `http://localhost:8080`   | Public origin used in share links and secure cookies |
| `PORT`             | `8080`                    | HTTP port                                            |
| `DATA_DIR`         | `./data` (image: `/data`) | SQLite database and recordings                       |
| `SIGNUP_ENABLED`   | `true`                    | Allow new accounts after the first admin exists      |
| `MAX_RECORDING_MB` | `512`                     | Per-session recording cap                            |
| `RETENTION_DAYS`   | `0`                       | Delete sessions older than N days (`0` = keep)       |
| `COOKIE_SECURE`    | auto from `BASE_URL`      | Force `Secure` cookies behind HTTPS                  |
| `HOST`             | `0.0.0.0`                 | Listen address                                       |

AI endpoints, keys, workspace name and retention can also be changed at runtime in **Settings** and are stored in SQLite.

## How it works

```
Participant browser                         Your server
┌─────────────────────────┐   chunks   ┌─────────────────────────────┐
│ consent + device check  │ ─────────► │ Hono API (Node)             │
│ screen + mic MediaRecorder│           │  ├─ SQLite (WAL)            │
│ interaction events      │ ─────────► │  ├─ recordings/*.webm       │
│ task runner (SPA)       │            │  └─ report + AI services    │
└─────────────────────────┘            └──────────────┬──────────────┘
                                                      │ optional
                                              ┌───────▼────────┐
                                              │ local LLM /    │
                                              │ Whisper server │
                                              └────────────────┘
```

- The web client and API ship in one image; the SPA is compiled at build time.
- Recordings are uploaded in sequential chunks and appended to one file, so a flaky connection does not lose the whole session.
- Preview runs by the owner are excluded from analytics.
- Metrics are computed on read from `participants`, `step_runs` and `events`; there is no separate analytics database.

More detail: [docs/PROGRESS.md](docs/PROGRESS.md) · [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [docs/API.md](docs/API.md) · [docs/DATA-MODEL.md](docs/DATA-MODEL.md).

## Privacy & security

- Consent text and a timestamp are stored with every session; participants can decline recording where the study allows it.
- Keystrokes, password fields, clipboard and IP addresses are never captured. Event labels are truncated; no typed values are stored.
- Participant links are 144-bit capability URLs. Staff sessions are HTTP-only cookies with hashed tokens; passwords use scrypt.
- The server sends a restrictive CSP, `X-Frame-Options: DENY`, and `noindex` on participant/report URLs.
- Recordings are served only to the owning account, with range requests for seeking.
- Reports shared publicly contain aggregate metrics and answers only — never video or participant identities.

Read [docs/PRIVACY.md](docs/PRIVACY.md) and [SECURITY.md](SECURITY.md). Please report vulnerabilities privately, not in a public issue.

## Project status

Cue is a functional **v0.1** MVP, built to be useful today and honest about its edges. The full scoreboard — what works, what was verified, and what is left — is in **[docs/PROGRESS.md](docs/PROGRESS.md)**.

Shipped: study builder, public links, consent-first screen/mic recording, interaction friction, review with notes, computed reports, public report links, optional local AI, accounts, Docker deployment, CI, and documentation.

Still open: public GHCR package visibility (use `docker compose up -d --build` until then), optional email/password reset, team collaborators, and session pagination beyond 100 rows.

Known limitations:

- Screen capture requires a desktop Chromium/Firefox browser; mobile browsers limit it.
- A resumed session starts a new recording; the previous incomplete file is replaced.
- Single-process deployment: the rate limiter is in-memory and SQLite is local. Scale vertically, not horizontally.
- “Dead clicks” are inferred from the test overlay, not from the target site’s DOM. Screen video is the source of truth.
- No participant panel, scheduling, incentives or moderated interviews. Cue is the recording + analysis layer; you recruit.

See [ROADMAP.md](ROADMAP.md) for what is planned.

## Positioning

Cue is an independent project, not affiliated with UserTesting, Maze or any commercial platform. It intentionally trades breadth for control:

- **vs. UserTesting / Maze** — no participant panel and no hosted recruitment; bring your own users. In exchange: no per-response pricing, no vendor data processing, full source access.
- **vs. Quant-UX** — Cue does not include a prototype editor. It tests live sites and any flow you can open in a browser, with a much smaller runtime footprint (Node + SQLite instead of Java + MongoDB).
- **vs. session-replay tools** — Cue is study-centric: tasks, consent, SEQ, completion and reports, not passive product analytics.

## Contributing

Issues and pull requests are welcome. Start with [docs/PROGRESS.md](docs/PROGRESS.md) and [CONTRIBUTING.md](CONTRIBUTING.md), and please keep the project dependency-light and privacy-preserving. Good first issues are labelled `good first issue`.

If Cue is useful, a star helps other researchers find it.

## License

Cue is licensed under the [GNU Affero General Public License v3.0](LICENSE) (AGPL-3.0). You can self-host, modify and use it commercially. If you run a modified version as a network service, the AGPL requires you to offer the corresponding source to users of that service.
