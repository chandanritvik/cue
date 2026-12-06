# Security policy

## Supported versions

| Version | Supported |
| ------- | --------- |
| `0.1.x` | Yes       |

Cue is pre-1.0. Fixes land on `main`; security releases are tagged.

## Reporting a vulnerability

Please **do not open a public issue**. Use GitHub's private vulnerability reporting:

<https://github.com/chandanritvik/cue/security/advisories/new>

Include:

- affected version and commit,
- deployment type (Docker, bare Node),
- a minimal reproduction or proof of concept,
- impact assessment and any suggested fix.

You can expect an acknowledgement within a few days and a fix or mitigation as soon as practical. This is a volunteer project; please allow reasonable time before disclosure. Credit is given in the advisory unless you prefer otherwise. There is no bug bounty.

## Threat model

Cue is a self-hosted research tool for one team. It assumes:

- the operator secures the host, TLS termination and the data volume;
- staff accounts are trusted to see the data of their own studies;
- participant links are shared deliberately and may leak; possession of the link is sufficient to submit a response;
- a determined participant can tamper with their own browser and client-side events;
- the tested third-party website is outside Cue's control.

Security boundaries that matter:

- **Staff vs. public.** Staff endpoints require an authenticated cookie and re-check ownership. Public endpoints expose only the study definition and the participant's own session.
- **Participant isolation.** Tokens are 256-bit, stored hashed, and required for every participant-scoped request. Participant IDs alone are not enough.
- **Recordings.** Served only to the owning staff account, with `Content-Disposition` and authenticated range requests.
- **Uploads.** Size-capped, ordered chunks, per-session file names derived from server-side IDs, no user-controlled paths.
- **Injection.** SQL is parameterised; React escapes content; there is no HTML injection sink.
- **CSRF.** SameSite=Lax cookies plus an Origin check for mutating requests.

## Out of scope

- Vulnerabilities requiring admin access or a modified server build.
- Denial of service by an authenticated admin (e.g. uploading a large file within limits).
- Browser-specific screen-capture bugs or permission UI confusion.
- Access to data by someone who controls the host or the `/data` volume.
- Social engineering or phishing.
- Missing hardening headers on endpoints that do not serve HTML (we still welcome reports if something is materially wrong).

## Hardening checklist for operators

- Serve over HTTPS with `BASE_URL` and `COOKIE_SECURE=true`.
- Disable open registration after creating accounts (`SIGNUP_ENABLED=false`).
- Use unique passwords; the first account is an admin.
- Limit network access to the data volume and the container.
- Back up encrypted, and apply the same retention to backups.
- Keep the image updated and watch Dependabot advisories.
- If you enable AI, prefer a local endpoint; API keys are stored in SQLite.
