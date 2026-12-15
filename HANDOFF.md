# HANDOFF.md — BuildersFrame Multi-Account Session Handoff

## Workspace & Active Branch
- **Canonical Workspace**: `/Users/deekshithmd/Documents/BuildersFrame_Claude/BuildersFrame`
- **Active Branch**: `gargantua-ag` (tracking `origin/gargantua-ag`, based on `ece45fa`)
- **Python Environment**: `/Users/deekshithmd/Documents/BuildersFrame_Claude/BuildersFrame/.venv/bin/python` (run `.venv/bin/pytest -v`)
- **Local Runtime DB**: `buildersframe.db` is locally modified on disk — **leave unstaged and never commit**.

## Branch Map (GitHub `origin`: `deekshith1808/BuildersFrame`)
| Branch | Head Commit | Status | Notes |
|---|---|---|---|
| `gargantua-ag` *(active)* | `ece45fa` + docs | Active working branch | Sideways Interstellar Gargantua 60fps shader (`static/gargantua-shaders.js`, `static/gargantua-camera.js`), Deep Moonstone & Vanilla theme, 42 PBR models, 180+ problems, `realtime_discovery.py`, `traffic_monitor.py`, 5-provider AI engine, 61 root tests. |
| `cosmos-gargantua-cinematic` | `b866967` | Backed up on `origin` | Account A's Schwarzschild geodesic lensing shader (`static/gargantua.js`) + spline camera director + `tools/gargantua_ref.py`. **Warning: divergent Gargantua frontend architecture — do NOT blindly merge with `gargantua-ag`.** |
| `cosmos-redesign` | `47dca7f` | Pushed on `origin` | Shared base commit for both `gargantua-ag` and `cosmos-gargantua-cinematic`. |
| `main` | `7040520` | Stable baseline | Do not commit directly here; merge only when a feature branch is verified and ready. |

> **Archived Copies**: Previous duplicate folders and archives (`BuildersFrame-old-main`, `BuildersFrame-cosmos`, `BuildersFrame-cosmos.zip`) were safely moved to `/Users/deekshithmd/Documents/BuildersFrame_Claude/_archive/`. Do not use them for active development.

---

## Starter Prompt When Switching Claude Accounts
Copy and paste this into whichever Claude account you open next:

```text
Work in /Users/deekshithmd/Documents/BuildersFrame_Claude/BuildersFrame.
First read CLAUDE.md and HANDOFF.md, then run `git status -sb` and `git log -n 5 --oneline --decorate`.
Confirm we are on `gargantua-ag` and continue from "Exact Next Step" in HANDOFF.md.
Never commit `buildersframe.db` or `.env`. Before ending or if quota is low, run `.venv/bin/pytest -v`, commit & push code changes, and update HANDOFF.md.
```

---

## Last Completed (branch `ClaudeD3_Update_V1`, cut from `main`/`gargantua-ag` @ `c3431de`)
**Security (committed `c93d26a`)**
- `/api/problems/fetch` (+ SSRF guard `_is_public_http_url`), `/api/fetch-logs`, `/api/metrics/traffic`, `/api/firebase/status` are now reviewer-only.
- No default reviewer password: `dev@buildersframe.local` is only created/rotated when `BF_DEV_PASSWORD` (>=12 chars) is set; a legacy DB still holding `devreview2026` is auto-locked at startup.
- `/api/stack` no longer trusts a client `user_id` (IDOR fix). Per-email OTP lockout (10 bad codes / 15 min) on top of per-code and per-IP limits.
- Static handler 404s dotfiles, `.db/.env/.py/.md/...`; HSTS + COOP headers added.
- `buildersframe.db` untracked from git (`git rm --cached`); `tools/backup_db.py` = online-backup + gzip + rotation (cron it). **Rotate any secrets that were ever in git history.**
**Frontend (uncommitted until next commit — see git log)**
- Intro cut from 28 s to 5.6 s (`gargantua.js` introTrack/DURATION). Black hole is dead-centre; `BUILDERSFRAME` letters spiral in, spaghettify radially and vanish behind the shadow (CSS mask `--hr` computed from camera distance); bloom flare when swallowed. Home hero is centred under the hole; new headline "Find a verified problem worth building."
- `static/ux-motion.js` + CSS: pulse-to-confirm, same-element expand (dock "More", search pill), blur cross-fade icons, rubber-band edges, clip-path mask reveals, stage-the-focus, frequency-ranked dock, Fitts (44px targets, edge-anchored dock), Hick (5 + More), Doherty (<100 ms ack, 400 ms slow state, `#bfNet` bar).
## Files Touched
`backend/server.py`, `backend/database.py`, `tools/backup_db.py`, `tests/*`, `static/{gargantua.js,cosmos.js,cosmos.css,index.html,ux-motion.js}`, `README.md`, `.env.example`, `.gitignore`
## Verification Status
- Root pytest: 69 passed (+1 skipped). Studio pytest: 2 passed.
- **NOT verified in a browser** (no browser in the sandbox): intro timing/feel, mask radius vs shadow, dock reorder, hero layout at 1280x800 and 390x844. Do this first.
## Not done yet
- markitdown / YouTube breakdown (OA3Txp94pjs), unslop and pixelfx integration, 3D polish pass; Hosting/Cloud/CI hardening (CSP tightening, `BF_TRUST_PROXY`, secrets in host env); `/api/community-upvote` and collaboration ownership audit.
## Exact Next Step
1. Run `.venv/bin/python backend/server.py`, open http://localhost:8000 at 1280x800 and 390x844; tune `introText` timings / `holeShadowPx` factor in `static/cosmos.js`, check 0 console errors and 0 horizontal overflow.
2. Set `BF_DEV_PASSWORD` + `BUILDERSFRAME_DEV_KEY` in `.env`; schedule `tools/backup_db.py`.
3. Then do the markitdown/unslop/pixelfx work, rerun pytest, commit, push `ClaudeD3_Update_V1`.
