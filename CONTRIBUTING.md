# Contributing to Cue

Thanks for taking the time to contribute. Cue is a small, deliberately dependency-light project; the best contributions keep it that way.

## Ground rules

- Be respectful. See [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
- Discuss large features in an issue before writing code.
- Never add mandatory external services, telemetry, paywalled features, or non-OSI licenses.
- Participant privacy is a product constraint, not a nice-to-have. Do not add keystroke capture, IP logging or third-party scripts.
- AI is always optional and user-initiated.

## Development setup

Requirements: Node.js 22.13+ (24 recommended), npm.

```bash
git clone https://github.com/chandanritvik/cue.git
cd cue
npm install
cp .env.example .env
npm run dev
```

- API: <http://localhost:8080>
- Web: <http://localhost:5173> (proxies `/api` to 8080)
- Data: `./data` by default

First run: open the web app, create the admin account, then create a study.

## Before opening a pull request

```bash
npm run typecheck
npm test
npm run build
docker compose up -d --build     # if you changed Docker or runtime code
BASE_URL=http://127.0.0.1:8080 ./scripts/smoke-test.sh   # with a fresh DATA_DIR
```

The CI runs all of the above. Keep pull requests focused; unrelated refactors make review harder.

## Code style

- TypeScript everywhere; `strict` is on and `noUncheckedIndexedAccess` is enabled.
- The repo uses Prettier defaults (`.prettierrc.json`). Run `npm run format` before committing.
- Server code stays in `server/`, client in `web/`, shared domain types in `shared/types.ts`.
- No new runtime dependency without a short justification in the PR (bundle size, license, maintenance).
- SQL is explicit and parameterised. Add a new migration array entry; never edit a released migration.
- UI: reuse the primitives in `web/components/ui.tsx`, follow the existing token names (`bg-panel`, `text-muted`, `border-line`), and check both themes.

## Testing

- Unit tests live in `tests/` and run with Vitest. Add tests for pure logic (stats, parsing, validation, access helpers).
- API flows are covered by `scripts/smoke-test.sh`, which is safe to run against a disposable instance.
- For UI changes, include a screenshot or a short screen recording in the PR, and verify the participant flow in a desktop Chromium browser.

## Commit messages

Use the imperative mood, e.g. `Add note timestamps`, `Fix chunk retry loop`. Conventional Commits prefixes (`feat:`, `fix:`) are welcome but not required. Squash noise commits before opening the PR.

## Reporting bugs

Use the issue template and include:

- Cue version and deployment method (Docker/npm).
- Browser and OS of the participant, if relevant.
- Steps to reproduce, expected vs actual.
- Relevant container logs, with secrets removed.

Do **not** paste recordings, participant answers, API keys or public tokens in a public issue. Use [private security reporting](SECURITY.md) for vulnerabilities.

## Feature requests

Describe the research workflow you are trying to support, not only the UI you imagine. Cue prioritises features that work in a single-container deployment and do not require a vendor account.

## License of contributions

By contributing, you agree that your contribution is licensed under the project's AGPL-3.0 license. Do not contribute code you cannot license under those terms.
