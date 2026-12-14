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

## Last Completed
- Consolidated all Claude workspaces into `/Users/deekshithmd/Documents/BuildersFrame_Claude/BuildersFrame` on branch `gargantua-ag`.
- Fixed global `~/.gitconfig` author email (`deekshith.9597@gmail.com`), amended Account A's commit (`b866967`), and pushed `origin/cosmos-gargantua-cinematic`.
- Synced local tracking branches (`gargantua-ag`, `cosmos-gargantua-cinematic`, `cosmos-redesign`, `main`) and added `CLAUDE.md` + `HANDOFF.md`.

## Files Touched
- `CLAUDE.md` (created)
- `HANDOFF.md` (created)

## Verification Status
- Root pytest (`gargantua-ag`): 61 passed
- Antigravity Studio pytest: 2 passed

## Exact Next Step
1. Decide whether to keep `gargantua-ag`'s shader (`static/gargantua-shaders.js` + `static/gargantua-camera.js`) or port `static/gargantua.js` from `cosmos-gargantua-cinematic` (`b866967`) onto `gargantua-ag` before merging `gargantua-ag` into `main`.
2. Continue feature/UI/backend work on `gargantua-ag` and update this section before switching accounts.
