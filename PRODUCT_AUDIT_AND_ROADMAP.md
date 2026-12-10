# BuildersFrame — Executive Product Audit, Telemetry Plan & Prioritized Roadmap

**Date:** December 10, 2026  
**Product:** BuildersFrame — Collegiate Hackathon Challenge Discovery, Fit Evaluation & 36-Hour Sprint Planning Workspace  
**Core Stack:** Vanilla HTML/CSS/JS + Three.js/GSAP + Python Tornado + SQLite (`buildersframe.db`) + Dual-Mode Firebase Modular Web SDK (v11.6.1)  
**Scope:** End-to-end product, architecture, student funnel, security, scalability, operational governance, and P0/P1/P2 roadmap audit.

---

## 1. Executive Summary

BuildersFrame solves a real, high-friction collegiate hackathon problem: student squads routinely waste **4–8 hours of a 36-hour sprint** picking poorly scoped problem statements, misjudging hardware/skill gaps, or repeating known prior-art pitfalls.

The current platform ships an unusually complete, honest, zero-bundler workspace (**25,422 lines of code** across 8 HTML/CSS/JS assets and 7 Python backend modules):
- **78 published challenges** in live SQLite (**75 seeded** across 10 domains: 50 Software, 14 Hardware, 11 Both; 67 High / 8 Medium evidence strength; 100% with verified external source citations; 33% with prior-art pitfall records).
- **26 tracked hackathons** (12 Ongoing, 7 Upcoming, 7 Closed; prioritized around Tamil Nadu / South India + National / Global circuits, with `.ics` export).
- **8 integrated student workspaces:** Home Editorial Overview, Challenge Library + Compare Dock, 10-Model Interactive 3D Prototype Lab, Deterministic Skill Matchmaker, 4-Stage Problem Stack Kanban, Hackathons Radar, Per-Problem Community Rooms, and Team Matcher / Opt-in Student Builders Directory.
- **Dual-Mode Architecture & Strict Product Honesty:** Runs 100% locally on SQLite with zero external dependency errors, while seamlessly activating 7 Firebase services (Auth, Firestore, Storage, Analytics, Remote Config, App Check, and live streaming **Firebase AI Logic / Gemini `gemini-2.5-flash`**) when `.env` is configured. Offline matching is transparently labeled as **deterministic weighted heuristic scoring**, and the offline research drawer is transparently labeled **Template-Guided** alongside the live Gemini upgrade path.

### Current Upgrade Wave (In Progress)
The current engineering wave directly addresses the top P0 operational and UX bottlenecks:
- **Backend & DB:** SQLite WAL mode + busy timeout + composite indexes, Tornado gzip compression (`compress_response=True`), write-invalidated 30s TTL read cache, `GET /api/health` telemetry, strict `Content-Security-Policy` headers, and expanded auth/write IP rate limiting.
- **Frontend & UI/Motion:** Global `Cmd+K` / `Ctrl+K` Quick Command Palette, My Stack Sprint Readiness Progress Card + 1-click Markdown Roadmap Export (`exportStackRoadmapMarkdown()`), debounced search, `fetchpriority="high"` LCP optimization, `content-visibility: auto`, skeleton shimmer states, magnetic micro-interactions, animated stat counters, and synced `?v=20261210a` cache-busters.

---

## 2. Current Product Strengths & 9-Dimension Architecture Scorecard

Scoring scale: `1–10` (Baseline = pre-wave audit; Target = post-current-wave + P0 closure).

| Dimension | Score | Verified Strengths | Key Risks & Gaps Identified |
| :--- | :---: | :--- | :--- |
| **1. Frontend** | **8.0 / 10** | Zero-build Vanilla ES architecture (`static/app.js`, `firebase-client.js`, `motion-primitives.js`); clean `escapeHtml()` discipline; 10-model Three.js 3D Lab; dual-mode Firebase dynamic ESM imports from `gstatic` CDN (zero overhead when offline). | `static/app.js` is monolithic at **6,997 lines**; search inputs previously lacked debouncing across 78+ cards; `featured_announcement` Remote Config flag is fetched in `firebase-client.js` but not yet rendered as a banner in `index.html`. |
| **2. Backend** | **8.2 / 10** | Clean Tornado REST surface (~35 endpoints in `backend/server.py`); zero-warning UTC datetime handling; SSRF-safe remote fetcher (`_NoRedirectHandler` + DNS/private-IP blocking in `fetcher.py`); SMTP OTP & submission notification pipeline (`mailer.py`). | `backend/server.py` is monolithic (**2,282 lines**); synchronous SQLite calls run directly inside Tornado handlers (fine for campus scale, needs threadpool offloading above ~150 req/s); in-memory rate-limit & cache dictionaries are single-process only. |
| **3. Database** | **7.8 / 10** | Clean relational schema (8 tables), idempotent column migrations in `init_db()`, isolated `tempfile.TemporaryDirectory()` test fixtures, 13 single-column indexes, zero destructive seed drops. | Live `buildersframe.db` defaulted to `journal_mode=delete` (lock contention under concurrent hackathon-day writes — upgrading to **WAL** now); lacked composite indexes for `(moderation_status, domain, builders_rating)` and `(user_id, stage)`; minor taxonomy drift (`"Smart Mobility"` vs `"Smart Mobility & Transport"`). |
| **4. UI / UX** | **8.5 / 10** | Distinct Warm Vanilla (`#FFEBAF` / `#FFFBF0`) & Deep Moonstone (`#4C9DB0` / `#0D1F25`) brand system in Light & Dark themes; mobile nav drawer; WCAG keyboard & focus-visible discipline; explicit product honesty badges; `Cmd+K` palette + Stack Markdown export raise hackathon velocity sharply. | Opening `#bfIntroOverlay` curtain adds friction for repeat students returning mid-sprint unless fast-skipped or dismissed via `Cmd+K`/`Esc`; only 33% (25/75) of challenges include prior-art `previous_prototypes` pitfall cards; empty Stack state needs a direct quick-start CTA. |
| **5. Animations** | **8.8 / 10** | GPU-composited transitions (`transform`, `opacity`), custom Motion Primitives (`TextLoop`, `BorderTrail`, `AnimatedBackground`, `MorphingDialog`, `MagneticButtons`, `StatCounters`), Celestial Mode Switch, Flashlight Mode, and full `@media (prefers-reduced-motion: reduce)` fallbacks. | Three.js Hero/Turntable/3D Lab canvases must strictly pause on `document.hidden` / `IntersectionObserver` exit and survive `webglcontextlost` on low-end campus laptops without leaking GPU memory. |
| **6. Security** | **8.3 / 10** | PBKDF2-HMAC-SHA256 (120k iterations), `HttpOnly; SameSite=Lax` opaque session cookies, parameterized SQL (`?`), honeypot + form-timing + IP rate limits on submissions, SSRF guard on fetcher, and production-grade 479-line `firestore.rules` (strict PII isolation, custom-claim `isAdmin()`, immutable `author_uid`, +1-only upvote rule, catch-all deny) + `storage.rules` (5 MB / 10 MB caps). | **`DEV_VERIFICATION_KEY` defaults to `'BF-DEV-2026'`** if env var is unset (must fail-closed in production); `NoCacheStaticFileHandler` did not inherit `BaseHandler` security/CSP headers (flagged to `@backend-db` to fix now); no explicit CSRF token beyond `SameSite=Lax`; App Check must be enforced in Firebase Console before public Gemini AI Logic exposure. |
| **7. Scalability** | **7.2 / 10** | Hybrid SQLite + Cloud Firestore design cleanly separates local campus deployment from multi-campus real-time sync (Stack & Community listeners); WAL + 30s TTL cache easily supports **500–2,000 concurrent campus hackathon students** on a single node. | Single Tornado process + local SQLite file cannot horizontally scale across multiple app instances without moving shared sessions/rate-limits to Redis/Firestore or promoting Cloud Firestore / Postgres as the multi-region primary write store. |
| **8. Load & Performance** | **7.6 / 10** | Zero JS framework bundle tax; lazy CDN loading of Firebase ESM modules only when enabled; `content-visibility: auto` on narrative sections; gzip compression cuts ~620 KB raw HTML/CSS/JS payload by ~70–75% over the wire. | `static/images/hero-spatial-workspace.jpg` is **497.5 KB** (largest LCP asset — converting to WebP/AVIF will save ~380 KB); `static/style.css` (198 KB) and `static/app.js` (271 KB) are unminified for dev clarity; `firebase.json` sets `max-age=300` on CSS/JS vs Tornado's `no-store`. |
| **9. Management & Ops** | **6.8 / 10** | Clean reviewer moderation workflow (`/submit` -> `/review`), automated pytest suite (17+ tests across API, AI engine, DB/seed), `FIREBASE_SETUP.md` runbook, `remote_config.json` feature flags, and new `/api/health` endpoint. | No CI pipeline (`.github/workflows`) yet; no `schema_migrations` version table; no automated WAL-safe SQLite backup cron/script; no catalog freshness monitor (all 75 seed records share `checked_date: 2026-11-29`, and 7/26 hackathons are already `Closed`). |

**Overall Platform Health:** **7.9 / 10** *(Strong product-market craft and security architecture for a collegiate launch; operational automation, asset weight, and funnel instrumentation are the highest-leverage next steps).*

---

## 3. Student Funnel & Analytics KPI Plan

### Core Student Activation Loop
```
Land (Home / Search) ─▶ Discover (Challenge / 3D Lab) ─▶ Evaluate Fit (Skill Matchmaker)
       ─▶ Commit (Save to My Stack) ─▶ Validate (Checklist + Research Planner / Gemini)
       ─▶ Assemble & Ship (Team Matcher / Community Room ─▶ Export Roadmap .md / .ics)
```

### North Star & Supporting KPIs

| Metric Tier | KPI | Definition | Target (Campus Pilot) |
| :--- | :--- | :--- | :--- |
| **North Star** | **Sprint-Ready Teams / Week** | Unique students/teams who move >= 1 challenge to `building` or `accomplished` **AND** complete >= 3/5 checklist items or export a `.md` roadmap. | **>= 25%** of weekly active builders |
| **Activation** | **Time-to-First-Stack (TTFS)** | Median minutes from first visit (`session_start`) to first `stack_stage_change` (`exploring`). | **< 4 minutes** |
| **Fit Utility** | **Matchmaker -> Stack Conversion** | % of `matchmaker_run` sessions that save a recommended challenge within 15 minutes. | **>= 35%** |
| **AI / Planner Value** | **Planner Engagement Rate** | % of stacked challenges where student opens the Template-Guided Planner or streams a Live Gemini Brief. | **>= 50%** |
| **Collaboration** | **Squad Formation Rate** | % of users with skill gaps (`missing_skills > 0`) who view or post in Team Matcher / Community Rooms. | **>= 20%** |
| **Catalog Growth** | **Reviewed Submission Turnaround** | Median hours from `/submit` creation to reviewer `approved`/`published` or `needs_changes`. | **< 24 hours** |
| **Guardrails** | **LCP / Error Rate / Zero-Result Search** | Mobile LCP `< 2.5s`, API `5xx < 0.2%`, Zero-result search rate `< 8%`. | Strict SLA |

### Firebase Analytics Event Taxonomy (`BuildersFirebase.trackEvent`)

> **Privacy Rule:** Never attach PII (`email`, raw `full_name`, `contact_handle`, free-text notes) to Analytics parameters. Use opaque `problem_id` / `problem_code`, enums, and numeric buckets only.

| Funnel Stage | Event Name | Parameters | Current Status |
| :--- | :--- | :--- | :--- |
| **Acquisition / Auth** | `login` | `{ method: 'google' \| 'github' \| 'password' \| 'anonymous' \| 'local' }` | Live (`firebase-client.js`) |
| **Navigation** | `view_workspace_tab` | `{ view_name }` | Live (`app.js`) |
| **Power Navigation** | `command_palette_open` / `command_palette_select` | `{ action_type: 'view' \| 'model3d' \| 'challenge' \| 'toggle', target_id }` | Recommended in current wave |
| **Discovery** | `challenge_search` | `{ query_len_bucket, result_count, domain_filter, source: 'home' \| 'discovery' }` | Add in P1 |
| **Discovery** | `challenge_dossier_open` | `{ problem_code, domain, difficulty, evidence_strength }` | Add in P1 |
| **3D Engagement** | `lab3d_model_inspect` | `{ model_id, interaction: 'select' \| 'explode' \| 'wireframe' }` | Add in P1 |
| **Fit Evaluation** | `matchmaker_run` | `{ level, team_size, skill_count, top_score_bucket }` | Recommended in current wave |
| **Commitment** | `stack_stage_change` | `{ problem_id, stage: 'exploring' \| 'validating' \| 'building' \| 'accomplished' }` | Live (`app.js`) |
| **Validation** | `stack_checklist_progress` | `{ problem_id, completed_count, total_count }` | Add in P1 |
| **Planning (Template)** | `template_planner_open` | `{ problem_code, planner_mode: 'template-guided' }` | Add in P1 |
| **Planning (Gemini)** | `firebase_ai_brief` | `{ problem_code, model }` | Live (`firebase-client.js`) |
| **Sprint Output** | `export_stack_roadmap` | `{ stacked_count, avg_readiness_pct, format: 'markdown' }` | Recommended in current wave |
| **Hackathon Action** | `hackathon_ics_export` / `hackathon_portal_click` | `{ hackathon_id, region, status }` | Add in P1 |
| **Collaboration** | `community_post_create` / `team_opening_create` | `{ problem_id, message_type \| open_slots }` | Add in P1 |
| **Assets** | `upload_avatar` / `upload_project_asset` | `{ size_kb \| problem_id }` | Live (`firebase-client.js`) |

---

## 4. Release, Ops & Governance Checklist

### A. Continuous Integration & Pre-Release Quality Gates
- [ ] **GitHub Actions CI (`.github/workflows/ci.yml`):** Run on every PR and `main` push:
  1. `python3 -m py_compile backend/*.py`
  2. `python3 -m pytest -v` (root) and `cd antigravity-studio && python3 -m pytest -v` with `-W error::DeprecationWarning`
  3. JS syntax validation (`node --check` or JSC) across `static/app.js`, `static/motion-primitives.js`, `static/firebase-client.js`
  4. Automated HTML integrity check (0 duplicate IDs, all inline handlers defined, matching `?v=...` cache-busters across all 4 HTML pages)
  5. Balanced CSS braces + forbidden-pattern scan (`example.com`, `shell=True`, raw unsanitized `innerHTML` regressions).
- [ ] **Visual & Accessibility Smoke Gate:** Verify `1280×800` desktop and `390×844` mobile on `http://localhost:8000` for `0` console errors, `0` HTTP `4xx/5xx`, and `0px` horizontal overflow in both Light and Dark themes.
- [ ] **Cache Hygiene:** Confirm Tornado static handler sends `Cache-Control: no-store` in local dev, and bump `?v=YYYYMMDDx` uniformly across `index.html`, `login.html`, `submit.html`, `review.html`, and `backend/server.py` on every release.

### B. Database Migrations & WAL-Safe Backups
- [ ] **Non-Destructive Migration Discipline:** Never truncate or drop `buildersframe.db` or `antigravity_studio.db`. Add a lightweight `schema_migrations(version TEXT PRIMARY KEY, applied_at TEXT)` table in `backend/database.py` so future schema evolutions are tracked and idempotent.
- [ ] **Online SQLite Backups (WAL-Safe):** Never `cp buildersframe.db` while the server is live in WAL mode (risks missing `-wal` frames). Schedule daily online backups via SQLite's backup API:
  ```bash
  sqlite3 buildersframe.db ".backup '/var/backups/buildersframe/buildersframe_$(date +%F).db'"
  ```
  Retain 14 daily + 4 weekly snapshots, and test restore monthly against a temporary directory.
- [ ] **Session & OTP Hygiene:** Confirm `purge_expired_sessions_and_otps()` runs on startup and via a periodic Tornado `PeriodicCallback` (e.g., every 6 hours) so `user_sessions` and `otp_codes` never bloat over a semester.

### C. Firebase Rules, App Check & Remote Config Rollout
- [ ] **Rules & Indexes Deploy Order:** Always test `firestore.rules` and `storage.rules` against the Firebase Emulator Suite (`firebase.json` ports `8080`/`9099`/`9199`) before deploying:
  ```bash
  npx -y firebase-tools@latest deploy --only firestore:rules,firestore:indexes,storage
  ```
- [ ] **Production Security Cutover:**
  1. Override `BUILDERSFRAME_DEV_KEY` with a high-entropy secret (32+ chars) and remove/disable fallback `'BF-DEV-2026'` when `BF_ENV=production`.
  2. Set `FIREBASE_APPCHECK_SITE_KEY` (reCAPTCHA Enterprise) and enforce **App Check** in Firebase Console before enabling public **Firebase AI Logic (Gemini)** to prevent API quota abuse.
  3. Set explicit Gemini AI Logic daily budget alerts & per-user rate limits in Google Cloud Console.
  4. Verify `Authorized domains` in Firebase Auth includes only exact production domains (remove `localhost` in production project).
- [ ] **Remote Config Progressive Rollout:** Use `remote_config.json` flags (`ai_logic_model`, `enable_3d_lab`, `enable_flashlight_mode`, `enable_google_signin`, `enable_github_signin`, `featured_announcement`, `max_compare_challenges`) with staged percentage rollouts (10% -> 50% -> 100%) and instant kill-switch capability during live campus events.

### D. Catalog & Moderation Governance
- [ ] **Moderation SLA:** Monitor `pending_submissions_count` via `GET /api/health`; notify campus faculty/student reviewers when queue exceeds `5` items or oldest item exceeds `24h`.
- [ ] **Catalog Freshness Cadence:** Run a monthly verification pass on `seed_hackathons.json` (auto-archiving closed events past `registration_deadline`) and normalize domain labels (`Smart Mobility` -> `Smart Mobility & Transport`).
- [ ] **Product Honesty Audit:** Every release must keep deterministic Matchmaker scoring, Template-Guided Research Planner, and Live Firebase AI Logic clearly distinguished in UI copy and exported roadmaps.

---

## 5. Prioritized Product & Engineering Roadmap (P0 / P1 / P2)

### P0 — Ship Now / Immediate Post-Wave Hardening (Weeks 1–2)
*Goal: Bulletproof reliability, security, LCP speed, and core student sprint velocity before campus-wide hackathon rollout.*

| ID | Initiative | Student / Ops Impact | Key Files / Stack Touchpoints |
| :--- | :--- | :--- | :--- |
| **P0-1** | **Production Auth & Header Hardening** | Fail-closed `BUILDERSFRAME_DEV_KEY` when `BF_ENV=production`; enforce CSP + security headers on both API (`BaseHandler`) and static HTML (`NoCacheStaticFileHandler`); add `Retry-After` UX messaging on 429s. | `backend/server.py`, `.env.example` |
| **P0-2** | **Hero Image & Asset Load Optimization** | Convert `hero-spatial-workspace.jpg` (**497.5 KB**) to WebP (~90 KB) with `<picture>` JPEG fallback; keep `fetchpriority="high"` & `decoding="async"` to hit `< 2.0s` mobile LCP. | `static/images/`, `static/index.html` |
| **P0-3** | **Remote Config Campus Announcement Banner** | Wire the already-fetched `featured_announcement` Remote Config parameter into a dismissible Vanilla/Moonstone top ribbon so organizers can broadcast live SIH/campus deadlines with zero redeploys. | `static/index.html`, `static/app.js`, `static/style.css` |
| **P0-4** | **Domain Taxonomy Cleanup & Prior-Art Coverage** | Merge `"Smart Mobility"` (1 item) into `"Smart Mobility & Transport"`; audit & expand `previous_prototypes` pitfall cards from 33% (25/75) to **>= 60%** of top-rated challenges. | `data/seed_problems.json`, `backend/database.py` |
| **P0-5** | **CI Pipeline + WAL-Safe Backup Script** | Add `.github/workflows/ci.yml` (pytest, JSC syntax, HTML ID/handler lint) and a documented `scripts/backup_sqlite.sh` using SQLite `.backup`. | `.github/workflows/`, `scripts/` |

### P1 — High-Leverage Student Retention & Collaboration (Weeks 3–6)
*Goal: Turn single-player challenge browsing into collaborative 36-hour team execution.*

| ID | Initiative | Student / Ops Impact | Key Files / Stack Touchpoints |
| :--- | :--- | :--- | :--- |
| **P1-1** | **Full Funnel Instrumentation + Campus Health View** | Instrument remaining P1 Firebase Analytics events (`challenge_search`, `challenge_dossier_open`, `lab3d_model_inspect`, `stack_checklist_progress`, `hackathon_ics_export`, `team_opening_create`) and add a reviewer-only `/review` KPI summary card (powered by `/api/health` + aggregate SQLite counts). | `static/app.js`, `static/review.html`, `backend/server.py` |
| **P1-2** | **Shareable Read-Only Sprint Brief Links & GitHub Issue Pack** | Extend `exportStackRoadmapMarkdown()` with a **"Copy GitHub Issues Checklist"** action and optional shareable read-only squad link so all 4–6 hackathon teammates align in Hour 1 without screen-sharing. | `static/app.js`, `backend/server.py` |
| **P1-3** | **Smart Skill-Gap -> Team Matcher Bridge** | Inside Matchmaker results and Problem Dossiers, turn `missing_skills` chips (e.g., `"ESP32 / LoRa"`) into 1-click **"Find Teammate with ESP32 →"** deep-links that pre-filter the Opt-in Student Builders Directory & Open Teams board. | `static/app.js`, `backend/ai_engine.py` |
| **P1-4** | **Hackathon Deadline Countdown & Auto-Status Hygiene** | Compute dynamic IST countdown badges (`"3d 14h left"`) on Hackathons Radar and inside stacked cards with a `target_hackathon_id`; auto-flag expired registrations during server startup/fetch so stale events never mislead students. | `static/app.js`, `backend/database.py`, `backend/server.py` |
| **P1-5** | **Zero-Bundler Modular Refactoring** | Split monolithic `backend/server.py` (2,282 lines) into focused route modules (`backend/routes/auth.py`, `problems.py`, `community.py`, `firebase.py`) and split `static/app.js` (6,997 lines) into native browser ES modules (`static/js/stack.js`, `lab3d.js`, `matchmaker.js`, `cmd-palette.js`) — keeping 100% Vanilla HTML/CSS/JS with zero build tools. | `backend/`, `static/js/` |

### P2 — Multi-Campus Scale & Ecosystem Differentiation (Months 2–3)
*Goal: Scale beyond a single college lab to multi-college hackathon seasons with faculty mentorship and verifiable student portfolios.*

| ID | Initiative | Student / Ops Impact | Key Files / Stack Touchpoints |
| :--- | :--- | :--- | :--- |
| **P2-1** | **Shared Squad Workspaces (Multi-User Stack Kanban)** | Allow a 2–6 student team to link their Firebase UIDs to a shared Firestore `squads/{squadId}/stack` board with real-time checklist ownership, pitch deck Storage attachments, and 36-hour milestone timer. | `firestore.rules`, `static/firebase-client.js`, `static/app.js` |
| **P2-2** | **Faculty & Alumni Mentor Office-Hours Mode** | Add an opt-in `mentor` custom claim/role so college faculty and past SIH winners can mark verified solution hints (`is_verified_hint`) in Community Rooms and leave structured feasibility reviews on stacked challenges. | `firestore.rules`, `backend/server.py`, `static/review.html` |
| **P2-3** | **Verified Portfolio & Post-Hackathon Postmortem Loop** | When a student moves a challenge to `Accomplished`, prompt for a 2-minute structured build reflection (repo URL, demo video link, hardware cost, key pitfall) that—after moderation—feeds back into `previous_prototypes` for next year's cohort. | `backend/server.py`, `static/app.js`, `static/submit.html` |
| **P2-4** | **Horizontal Scalability Readiness** | Move Tornado SQLite reads/writes onto `ThreadPoolExecutor` (non-blocking I/O loop), add optional Redis/Firestore backing for shared rate limits & TTL caches, and ship a single-container `Dockerfile` + Cloud Run deploy template for national-scale hackathon peaks (10,000+ concurrent students). | `backend/server.py`, `backend/database.py`, `Dockerfile` |

---

## 6. Summary of Immediate Decisions Needed from Product/Engineering Leads

1. **Firebase Production Cutover:** Confirm target Firebase Project ID in `.firebaserc` and whether App Check (reCAPTCHA Enterprise) will be enabled prior to exposing live Gemini AI Logic (`gemini-2.5-flash`) to all students.
2. **Production Reviewer Key Policy:** Confirm migrating `BUILDERSFRAME_DEV_KEY` to a mandatory secret env var (no default `'BF-DEV-2026'`) whenever `BF_ENV=production`.
3. **Hero Image Compression:** Approve replacing the 497.5 KB JPEG hero banner with a `< 100 KB` WebP (+ JPEG fallback) as part of P0-2.
