# Changelog

All notable changes to Cue are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project adheres to [Semantic Versioning](https://semver.org/).

## [0.1.0] — 2026-12-07

First public MVP.

### Added

- Study builder with ordered tasks and questions, target URLs, time limits, hints and per-task ease prompts.
- Public capability links with a consent-first participant flow and desktop screen + microphone recording.
- Chunked, retrying recording uploads; pause/resume; screen-share-ended handling; authenticated range playback and download.
- Interaction capture: clicks, dead clicks, rage clicks, scroll depth, tab visibility, field focus (no keystrokes, no password fields).
- Task outcomes, server-side timing, SEQ (1–7), answers, resume within 24 hours and preview sessions excluded from analytics.
- Session review with a clickable timeline, task results, timestamped researcher notes, event log and transcript panel.
- Computed usability report: completion, abandon, median/mean time, ease, friction ranking, question distributions, device/browser breakdown.
- Public read-only report links (aggregates only) and CSV/JSON exports plus print-to-PDF.
- Optional OpenAI-compatible AI reports and Whisper-compatible transcription, configured at runtime.
- Account setup, login, registration toggle, profile and password management.
- Single-image Docker deployment, Compose and optional Caddy HTTPS overlay; SQLite WAL with automatic migrations.
- Retention policy, healthcheck, non-root container, CSP, Origin checks, rate limits, hashed session and participant tokens, scrypt passwords.
- Documentation: architecture, data model, API, privacy, AI, self-hosting; API smoke test; Vitest suite; CI and GHCR workflows.
