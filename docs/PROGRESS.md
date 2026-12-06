# Progress and remaining work

Snapshot: **2026-12-07** · version **0.1.0** · status: **functional MVP, released**

Cue is usable today for a real study: build tasks, share a link, record consenting participants, review sessions, generate metrics/reports, and optionally analyse with a local model. This page is the honest scoreboard.

## Shipped in 0.1.0

| Area | Status | Notes |
| --- | --- | --- |
| Study builder | Done | Ordered tasks/questions, target URL, time limits, hints, ease prompt, autosave, reorder, duplicate |
| Public testing links | Done | 144-bit capability URLs, draft preview for owner, open/closed lifecycle |
| Consent flow | Done | Editable consent text, timestamped consent, separate recording consent, required/optional |
| Screen + microphone recording | Done | Mixed into one WebM/MP4, chunked uploads with retries, pause/resume, download |
| Interaction capture | Done | Clicks, dead/rage clicks, scroll depth, tab visibility, field focus; no passwords or keystrokes |
| Task measurement | Done | Completion, abandonment, server-side durations, median/mean, SEQ 1–7, answers |
| Session review | Done | Video player, clickable timeline, task results, notes pinned to time, event log |
| Reports | Done | Completion/ease/time per task, question distributions, friction ranking, devices, CSV/JSON, print/PDF |
| Public report links | Done | Revocable, aggregates only — no video or participant identity |
| Optional AI | Done | OpenAI-compatible chat reports; Whisper-compatible transcription; off by default |
| Accounts & auth | Done | First-run setup, login, registration toggle, profile/password, hashed sessions, scrypt |
| Operations | Done | Single Docker image, SQLite WAL migrations, retention, healthcheck, non-root, CI |
| Documentation | Done | README, architecture, data model, API, privacy, AI, self-hosting, security, roadmap |

### Verification performed

- `npm run typecheck`, 24 Vitest unit tests, and production build pass.
- `scripts/smoke-test.sh` passes against a fresh instance (auth, study, publish, join, steps, events, chunked upload, range playback, notes, report, CSV, public report, AI guard).
- Real browser recording validated end-to-end (525 KB WebM, ready status, completed session) in headless Chrome.
- UI checked at 1440×1000 and 390×844 (dark + light) with no console errors or horizontal overflow.
- Docker image built and smoke-tested as non-root with a persistent volume (~299 MB).
- CI is green on `main`; release `v0.1.0` and multi-arch GHCR workflow succeed.

## Remaining

### Before calling it production-ready for a team

1. **Make the GHCR package public.** The release workflow publishes `ghcr.io/chandanritvik/cue`, but the package visibility is controlled by the repository owner in GitHub → Packages. Until then, use `docker compose up -d --build` (works today).
2. **Email invitations and password reset.** There is no SMTP dependency; account creation is by admin setup or the public sign-up page. Needs an optional mailer.
3. **Workspaces and collaborators.** Studies are private to the account that created them. Read-only reviewer roles are not implemented.
4. **Session pagination.** The UI shows the latest 100 sessions; the CSV export and API pagination cover the rest.

### Known limitations (documented, not bugs)

- Screen capture requires a desktop Chromium/Firefox browser; mobile browsers restrict it.
- A resumed session starts a new recording and replaces the incomplete file.
- Interaction metrics are captured on the Cue overlay, not inside the tested site; screen video is the source of truth.
- Single-process only: in-memory rate limits and local SQLite mean one replica.
- No participant panel, scheduling, incentives or moderated interviews.
- The public report contains aggregate metrics and answers only.

### Next milestones (see [ROADMAP.md](../ROADMAP.md))

- v0.2: collaborators, optional email, tags/filters, skip logic, multi-part recordings, background transcription, SUS/UMUX, study import/export, API tokens.
- v0.3: S3-compatible storage, OIDC/SSO, i18n, prototype embed mode, participant lists, clip sharing.
- Explore: cross-study AI themes, PII redaction hints, moderated sessions, heatmaps.

## How to verify the current state

```bash
npm install && npm run typecheck && npm test && npm run build
DATA_DIR=./.verify PORT=8090 BASE_URL=http://127.0.0.1:8090 node dist/server/index.js &
BASE_URL=http://127.0.0.1:8090 ./scripts/smoke-test.sh
docker compose up -d --build   # or use the published image once public
```

Open <http://localhost:8080>, create the admin, then follow the three-step onboarding on the dashboard.
