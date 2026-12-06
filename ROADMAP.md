# Roadmap

Cue v0.1 is a functional MVP: create a study, share a link, record screen + microphone with consent, review sessions, measure friction and generate a report with optional local AI.

This roadmap is directional, not a promise. Priorities favour features that keep deployment to one container and preserve participant privacy.

## v0.2 — team workflow

- [ ] Workspaces and per-study collaborators (read-only reviewers, editors).
- [ ] Email invitations and password reset (optional SMTP; still no mandatory dependency).
- [ ] Session tags, starred sessions and saved filters.
- [ ] Study duplication from a template gallery (e.g. first-click, pricing comprehension).
- [ ] Skip logic and conditional questions.
- [ ] Multiple recordings per participant, so a resumed session appends instead of overwriting.
- [ ] Background transcription queue with progress and retries.
- [ ] SUS and UMUX-Lite questionnaires as first-class question types.
- [ ] Study import/export as JSON.
- [ ] API tokens and webhooks for researchers who want automation.

## v0.3 — scale and integration

- [ ] Pluggable object storage (S3-compatible) while keeping local storage the default.
- [ ] OIDC/SSO for staff accounts.
- [ ] Internationalisation of the participant UI and report.
- [ ] Embeddable prototype mode (iframe + interaction capture inside Cue-owned prototypes).
- [ ] Participant panel management via CSV lists and screening questions.
- [ ] Shareable clip links (a segment of a recording) with consent-aware redaction.
- [ ] Retention scheduling per study, with a dry-run preview.
- [ ] ARM-friendly multi-arch images and a Helm chart (community-maintained).

## Explore

- [ ] AI-assisted theme clustering across multiple studies.
- [ ] Automatic PII redaction suggestions for free-text answers.
- [ ] Moderated live sessions with a researcher join link.
- [ ] Time-to-first-click and misclick heatmaps for embedded flows.
- [ ] Offline-first participant mode for unreliable connections.

## Non-goals

- A participant recruitment panel or incentives marketplace.
- A prototype editor (use Figma, Penpot, HTML or any live site).
- Always-on session replay for production analytics.
- Per-response billing, seat limits or a hosted-only feature tier.
- Storing IP addresses or capturing keystrokes.

## How to influence this

Open an issue describing the research workflow, not just the screen you want. Features that require an external service must include a local/self-hosted fallback.
