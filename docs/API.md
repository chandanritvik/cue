# HTTP API

All endpoints are prefixed with `/api`. Requests and responses are JSON unless noted. The web client is the reference implementation; this page documents the contract for scripts and integrations.

## Conventions

- Timestamps are ISO-8601 UTC strings.
- IDs are opaque strings (`tst_…`, `stp_…`, `par_…`, `not_…`, `rpt_…`).
- Errors use a consistent shape:

```json
{ "error": { "code": "invalid_request", "message": "Some fields are invalid.", "details": [] } }
```

- Staff authentication uses the `cue_session` HTTP-only cookie created by the login endpoints. Send `Origin` on mutating requests.
- Participant authentication uses the `x-participant-token` header. The participant's `id` alone is never sufficient.
- Mutating `POST`/`PATCH`/`DELETE` requests are rate-limited and Origin-checked.
- Public capability tokens should be treated as secrets.

## Auth

| Method  | Path                    | Auth  | Purpose                                            |
| ------- | ----------------------- | ----- | -------------------------------------------------- |
| `GET`   | `/auth/status`          | —     | `{needsSetup, signupEnabled, user, version}`       |
| `POST`  | `/auth/setup`           | —     | Create the first admin (only while no users exist) |
| `POST`  | `/auth/register`        | —     | Create a member when `SIGNUP_ENABLED=true`         |
| `POST`  | `/auth/login`           | —     | `{email, password}` → sets cookie                  |
| `POST`  | `/auth/logout`          | Staff | Clears the cookie                                  |
| `GET`   | `/auth/me`              | Staff | Current user                                       |
| `PATCH` | `/auth/profile`         | Staff | `{name?, email?}`                                  |
| `POST`  | `/auth/password`        | Staff | `{currentPassword, newPassword}`                   |
| `POST`  | `/auth/sessions/revoke` | Staff | Sign out other sessions                            |

## Studies

| Method   | Path                       | Purpose                                          |
| -------- | -------------------------- | ------------------------------------------------ |
| `GET`    | `/tests`                   | List owned studies with counts                   |
| `POST`   | `/tests`                   | Create `{title?}` with starter steps             |
| `GET`    | `/tests/:id`               | Study + ordered steps + public URL               |
| `PATCH`  | `/tests/:id`               | Update title/description/consent/status/settings |
| `DELETE` | `/tests/:id`               | Delete study, sessions and files                 |
| `POST`   | `/tests/:id/duplicate`     | Copy a study as a new draft                      |
| `POST`   | `/tests/:id/steps`         | Create `{kind, position?, title?}`               |
| `PATCH`  | `/tests/:id/steps/:stepId` | Update step fields/config                        |
| `DELETE` | `/tests/:id/steps/:stepId` | Delete and renumber                              |
| `POST`   | `/tests/:id/steps/reorder` | `{ids: string[]}` complete permutation           |
| `POST`   | `/tests/:id/report/share`  | Create/reuse a public report token               |
| `DELETE` | `/tests/:id/report/share`  | Revoke it                                        |

Settings object:

```json
{
  "recordScreen": true,
  "recordMic": true,
  "requireRecording": true,
  "collectDeviceInfo": true,
  "showProgress": true,
  "allowSkipRecording": false
}
```

Question config:

```json
{
  "questionKind": "scale",
  "options": [],
  "min": 1,
  "max": 7,
  "minLabel": "Very difficult",
  "maxLabel": "Very easy",
  "maxLength": 500,
  "required": true
}
```

`questionKind` is one of `scale`, `single`, `multi`, `text`, `long_text`.

## Sessions and reports

| Method   | Path                                                             | Purpose                                                       |
| -------- | ---------------------------------------------------------------- | ------------------------------------------------------------- |
| `GET`    | `/tests/:id/sessions?status=all\|completed\|active&limit&offset` | Paginated session list                                        |
| `GET`    | `/sessions/:participantId`                                       | Full detail: runs, events, notes, answers, recording metadata |
| `DELETE` | `/sessions/:participantId`                                       | Delete session and recording                                  |
| `GET`    | `/sessions/:participantId/recording`                             | Video stream, supports `Range`                                |
| `POST`   | `/sessions/:participantId/notes`                                 | `{body, atMs?}`                                               |
| `DELETE` | `/sessions/:participantId/notes/:noteId`                         | Delete a note                                                 |
| `POST`   | `/sessions/:participantId/transcribe`                            | Whisper-compatible transcription                              |
| `GET`    | `/tests/:id/report`                                              | Computed report + latest AI report + share URL                |
| `POST`   | `/tests/:id/report/ai`                                           | Generate and store an AI report                               |
| `GET`    | `/tests/:id/export.csv`                                          | Sessions CSV (`?type=tasks` for task metrics)                 |

Reports are computed on read from participant, step-run and event rows. Preview sessions are excluded.

## Public participant API

No staff cookie is required. The capability token belongs in the URL. For participant-scoped routes, send the token returned at join time:

```
x-participant-token: <participantToken>
```

| Method | Path                                             | Purpose                                                                    |
| ------ | ------------------------------------------------ | -------------------------------------------------------------------------- |
| `GET`  | `/public/tests/:token`                           | Study definition (owner may append `?preview=1`)                           |
| `POST` | `/public/tests/:token/participants`              | Join: `{consent:true, recordingConsent, clientToken?, restart?, preview?}` |
| `GET`  | `/public/participants/:id`                       | Resume state: participant + step runs                                      |
| `POST` | `/public/participants/:id/steps/:stepId/start`   | Start/resume a step                                                        |
| `POST` | `/public/participants/:id/steps/:stepId/finish`  | `{outcome, ease?, answer?, attempts?}`                                     |
| `POST` | `/public/participants/:id/events`                | `{events: [{stepId?, atMs, type, data?}]}` (max 120)                       |
| `POST` | `/public/participants/:id/recording/start`       | `{mime, offsetMs?}` → `{nextSeq: 0}`                                       |
| `POST` | `/public/participants/:id/recording/chunk?seq=n` | Raw body (`application/octet-stream`), ordered                             |
| `POST` | `/public/participants/:id/recording/finish`      | `{durationMs?}`                                                            |
| `POST` | `/public/participants/:id/recording/abort`       | Delete an incomplete recording                                             |
| `POST` | `/public/participants/:id/complete`              | `{abandoned?}`                                                             |
| `GET`  | `/public/reports/:token`                         | Public aggregate report                                                    |

`outcome` is `completed`, `abandoned` or `skipped`. `ease` is 1–7. `answer` is any JSON under 10 KB. Recording chunks are capped at 25 MB each and `MAX_RECORDING_MB` in total. Chunks must be sent strictly in sequence; a `409` includes the expected sequence number.

## Settings and config

| Method  | Path                | Purpose                                                             |
| ------- | ------------------- | ------------------------------------------------------------------- |
| `GET`   | `/settings`         | Workspace, retention, AI/transcript config (keys masked)            |
| `PATCH` | `/settings`         | Update workspace/retention/AI/transcript; `apiKey: ""` clears a key |
| `POST`  | `/settings/ai/test` | One-token chat completion against saved config                      |
| `GET`   | `/config`           | Public, non-sensitive config for the landing/setup pages            |
| `GET`   | `/health`           | Liveness probe                                                      |

## Example: run a session with curl

```bash
BASE=http://localhost:8080
TOKEN=<publicToken>

# Join
JOIN=$(curl -s -X POST "$BASE/api/public/tests/$TOKEN/participants" \
  -H 'content-type: application/json' \
  -d '{"consent":true,"recordingConsent":false}')
PID=$(echo "$JOIN" | jq -r .participant.id)
PTOKEN=$(echo "$JOIN" | jq -r .participantToken)

# Start and finish the first step
STEP=$(curl -s "$BASE/api/public/tests/$TOKEN" | jq -r '.test.steps[0].id')
curl -s -X POST "$BASE/api/public/participants/$PID/steps/$STEP/start" \
  -H "x-participant-token: $PTOKEN"
curl -s -X POST "$BASE/api/public/participants/$PID/steps/$STEP/finish" \
  -H "x-participant-token: $PTOKEN" \
  -H 'content-type: application/json' \
  -d '{"outcome":"completed","ease":6}'

# Complete
curl -s -X POST "$BASE/api/public/participants/$PID/complete" \
  -H "x-participant-token: $PTOKEN" -H 'content-type: application/json' -d '{}'
```

The full end-to-end script used in CI is [`scripts/smoke-test.sh`](../scripts/smoke-test.sh).
