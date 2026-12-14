# CLAUDE.md — BuildersFrame Shared Multi-Account Rules

This repository is shared across **two Claude accounts** (free-tier handoff workflow). Both accounts must follow these rules without exception.

## 1. Single Canonical Workspace (No Extra Clones or Exports)
- Work **only** inside `/Users/deekshithmd/Documents/BuildersFrame_Claude/BuildersFrame`.
- **Never** create new clones (`BuildersFrame_v2`, `buildersframe_ag`, etc.) and **never** export `.patch`, `.zip`, or `.tgz` bundles to Desktop or the repo root to transfer work between accounts. Use **Git branches + commits + `HANDOFF.md`** instead.
- Never commit or push `buildersframe.db`, `.env`, `.zip`, `.patch`, or `.tgz` files.

## 2. Start-of-Session Protocol (Every Account Switch)
Before editing any code:
1. Read `HANDOFF.md` in the repository root.
2. Run `git status -sb` and `git log -n 5 --oneline --decorate`.
3. Confirm you are on the expected feature branch (`gargantua-ag` unless `HANDOFF.md` says otherwise). Never work directly on `main`.

## 3. End-of-Session / Before-Quota-Runs-Out Protocol
Before stopping or switching Claude accounts:
1. Run the test suites using the project virtualenv:
   - Root: `.venv/bin/pytest -v`
   - Studio: `cd antigravity-studio && ../.venv/bin/pytest -v`
2. Stage **only** source, config, test, and doc files (`git add <specific-files>` — **never** `git add -A` if `buildersframe.db` is modified).
3. Verify `git diff --cached --name-only` does not contain `buildersframe.db`, `.env`, or archive/patch files.
4. Commit with a clear message and push to the active remote feature branch (`git push origin <branch>`, never directly to `main`).
5. Update `HANDOFF.md` (completed work, files touched, test status, exact next step) and commit/push it so the other Claude account can resume immediately.

## 4. Architecture & Data Integrity (Synced with `GEMINI.md`)
- Keep the existing stack intact: **Vanilla HTML/CSS/JS** frontend + **Python Tornado** backend + **SQLite** persistence (`buildersframe.db` and `antigravity-studio/antigravity_studio.db`). Never introduce React/Next.js/Vite rewrites unless explicitly requested.
- Never reset, truncate, or drop production SQLite databases (`buildersframe.db`, `antigravity_studio.db`). Automated tests must use isolated `tempfile.TemporaryDirectory()` databases via `tests/conftest.py`.
- Maintain strict product honesty: label deterministic matching as weighted heuristic scoring, keep `ProblemResearchAgent` labeled as template-guided unless a live LLM key/integration is active, and never insert placeholder `example.com` or `github.com/example` URLs in seed or ingested data.

## 5. Frontend Craft, Responsiveness & Accessibility
- **Zero Horizontal Overflow**: All CSS Grid tracks must use `minmax(0, 1fr)` (or `min-width: 0`) where children could overflow. Verify both `1280×800` desktop and `390×844` mobile layouts.
- **Accessible Interactive Controls**: Every button, card (`role="button"`), and modal control must support `Enter`/`Space` keyboard activation, `Escape` dismissal, visible `:focus-visible` outlines, and WCAG AA contrast (`>= 4.5:1` normal text, `>= 3:1` large text/UI).
- **Motion Discipline**: Animate only GPU-friendly properties (`transform`, `opacity`), pause offscreen or hidden-tab `<canvas>` loops, and disable ambient animations cleanly under `@media (prefers-reduced-motion: reduce)`.
- **Cache Hygiene**: Keep `Cache-Control: no-store` on local dev static assets or bump `?v=...` cache-busters in HTML whenever CSS/JS changes.

## 6. Security & Backend Standards
- **XSS Prevention**: Always sanitize dynamic user/API strings with `escapeHtml()` before assembling `innerHTML`, and validate external links (`http://` or `https://` only) with `rel="noopener noreferrer"`.
- **SQL & Subprocess Safety**: Use parameterized SQLite queries (`?` placeholders) exclusively. Never pass raw user strings to `subprocess.run(..., shell=True)`; use `shlex.split` (`shell=False`) and `os.path.realpath` workspace boundary checks (`resolve_safe_path`).
- **Auth & Datetime**: Hash passwords with salted `PBKDF2-HMAC-SHA256`, store opaque tokens in `HttpOnly; SameSite=Lax` cookies, and use timezone-aware UTC datetimes (`datetime.now(timezone.utc)`) with zero Python deprecation warnings.

## 7. Verification Before Done
- Run `.venv/bin/pytest -v` (root) and `(cd antigravity-studio && ../.venv/bin/pytest -v)` after code edits.
- For UI changes, verify the running local web pages (`http://localhost:8000` and/or `http://localhost:8100`) for `0` console errors, `0` HTTP `4xx/5xx` errors, and `0` horizontal overflow on desktop and mobile.
