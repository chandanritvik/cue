# Privacy

Cue is built for teams that cannot or will not send participant data to a vendor. This page describes exactly what the software collects and where it goes. It is a technical description, not legal advice; adapt the consent text and your retention policy to your jurisdiction.

## What participants are told

Every study has a researcher-editable consent text, shown before the participant starts. The default covers:

- screen and microphone recording (when enabled),
- interaction capture (clicks, scroll depth, tab visibility),
- that recordings stay on the researcher's server,
- that participation is voluntary and can stop at any time.

Cue stores the consent timestamp and whether recording was accepted with each session. If a study requires recording, participants cannot continue without accepting. If it does not, they can decline and still complete tasks and questions.

## What is collected

| Data                            | When                                        | Notes                                              |
| ------------------------------- | ------------------------------------------- | -------------------------------------------------- |
| Consent timestamp               | Joining                                     | Required                                           |
| Screen video                    | Recording accepted                          | Uploaded as WebM/MP4 chunks                        |
| Microphone audio                | Recording accepted and microphone available | Mixed into the same file                           |
| Click / dead click / rage click | Recording accepted                          | Element tag, truncated label, viewport coordinates |
| Scroll depth                    | Recording accepted                          | 25/50/75/100% thresholds                           |
| Tab hidden/visible              | Recording accepted                          | Helps explain pauses                               |
| Field focus                     | Recording accepted                          | Field name/type only; password fields are skipped  |
| Task timings, outcomes, SEQ     | Always                                      | Server timestamps                                  |
| Question answers                | Always                                      | Whatever the participant types                     |
| Device, browser, OS             | If enabled                                  | Coarse UA parse; no IP stored                      |
| Researcher notes                | Researcher action                           | Never shown to participants                        |

### Never collected

- Keystrokes or typed field values (answers are separate, explicit inputs).
- Clipboard contents, autofill data, or form submissions from the tested site.
- IP addresses.
- Passwords (password fields are ignored by the event collector).
- Any data from other tabs or applications beyond what the screen recording shows.
- Analytics, telemetry, crash reporting, or third-party scripts.

## Cookies and local storage

- `cue_session` — HTTP-only staff session cookie (`SameSite=Lax`, `Secure` when served over HTTPS). Contains a random token; the server stores only its SHA-256 hash.
- `cue-theme` — local preference for dark/light mode.
- `cue.client.<study>` — a random client token so a participant can resume after a reload.
- `cue.participant.<study>` — the participant's session id and token.

There are no advertising or analytics cookies.

## Where data goes

Everything is stored on the server you run:

- SQLite database in `$DATA_DIR/cue.db`.
- Recordings in `$DATA_DIR/recordings/`.

There are no outbound requests except:

1. **AI report generation** — only when a researcher presses “Generate analysis”. The configured `/v1/chat/completions` endpoint receives computed metrics, question answers, notes and transcripts. It does **not** receive video or audio unless you transcribe first, and then only the text transcript is sent.
2. **Transcription** — only when a researcher presses “Transcribe”. Audio is sent to the configured Whisper-compatible endpoint.
3. Nothing else. No update checks, no font CDNs, no remote images.

If you point Cue at a hosted AI API, participant content leaves your infrastructure. Use a local model to keep the full path on-premises.

## Sharing

- **Testing links** (`/t/...`) are capability URLs. Anyone with the link can submit a response. Share them deliberately.
- **Public reports** (`/r/...`) contain aggregate metrics and answers, never video, notes, device identifiers or participant tokens. A researcher can revoke the link at any time, which invalidates it immediately.
- Preview sessions created by the owner are excluded from analytics.

## Retention and deletion

- Researchers can delete an individual session, which removes its recording, events, answers and notes.
- Deleting a study removes everything associated with it.
- Optional `RETENTION_DAYS` (or the Settings field) deletes sessions older than the configured age on a six-hour sweep.
- Backups are outside Cue's control. If you back up `$DATA_DIR`, delete backups on the same schedule.

## Security

- Passwords: scrypt with per-password salt.
- Sessions: random 256-bit tokens, hashed at rest, HTTP-only cookies.
- Participant endpoints: require the participant token; IDs alone are not enough.
- Recordings: served only to the owning account, with range requests.
- CSP, frame denial, noindex headers, Origin checks and rate limits are enabled by default.
- Uploads are size-capped; chunk ordering is enforced.

See [SECURITY.md](../SECURITY.md) for reporting a vulnerability.

## GDPR / similar regimes

Cue gives you the technical controls usually needed for a small research programme:

- lawful basis and consent capture with timestamp,
- purpose limitation via per-study consent text,
- data minimisation (no keystrokes, no IPs, coarse device info optional),
- storage limitation via retention and manual deletion,
- access control per researcher account,
- data portability via CSV/JSON exports,
- deletion on request (session/study delete),
- no sub-processors by default.

You are responsible for the consent wording, participant agreements, retention policy, access reviews, backups and any DPIA your organisation requires.
