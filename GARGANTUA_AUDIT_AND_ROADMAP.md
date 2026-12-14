# BuildersFrame Cosmos (`buildersframe_ag`) — Gargantua Release Audit, Security Review & Roadmap

**Date:** December 13, 2026  
**Workspace Audited:** `/Users/deekshithmd/Documents/BuildersFrame_Claude/buildersframe_ag`  
**Stack:** Vanilla HTML/CSS/JS + Vendored Three.js r160 + Python Tornado + SQLite (WAL) + Optional Firebase / Live LLM / Sentry  
**Perspective:** Product Manager, Tester, Security Auditor & Workflow Engineer  
**Verification Basis:** Direct static inspection of `static/gargantua-shaders.js`, `static/gargantua-camera.js`, `static/models.js`, `static/cosmos.css`, `static/cosmos.js`, `static/index.html`, `backend/realtime_discovery.py`, `backend/traffic_monitor.py`, `backend/ai_engine.py`, `backend/server.py`, `.env.example`, `data/seed_problems.json`, `data/seed_hackathons.json`, and read-only SQLite inspection of `buildersframe.db`.

---

## 1. Executive Assessment: Delivered vs. Gargantua & Full-Stack Scope

The Gargantua release transforms BuildersFrame from a static challenge browser into an IMAX-observatory spatial discovery platform backed by real-time web discovery, city-aware hackathon radar, 42 procedural PBR 3D engineering assemblies, Kanban drag-and-drop, and an AI Mission Copilot.

### Delivery Scorecard by Track

| Track | Delivered Artifacts | Verified State | Assessment |
| :--- | :--- | :--- | :--- |
| **Gargantua Geodesic Shader & 6-Shot Camera** | `static/gargantua-shaders.js` (571 lines), `static/gargantua-camera.js` (515 lines) | WebGL1 / GLSL ES 1.00 fullscreen quad, Schwarzschild null-geodesic integration (`a = -1.5 * Rs * h^2 * r / |r|^5`), strictly black horizon (`r <= Rs`), photon ring (`~1.5 Rs`), dual-arch lensed disk, Keplerian shear, Doppler beaming, 16 uniforms, 3 quality tiers (`high=64`, `medium=44`, `low=28`). 6-shot Catmull-Rom intro (`A`–`F`, 14.5s) with safe-distance clamping (`>= 4.2 * holeScale`), 0.95s skip handoff, 4-beat Home scrollytelling spline, route presets. | **Strong.** Honest physics-vs-approximation header comments; clean WebGL fallback + `webglcontextlost`/`pagehide` disposal in `cosmos.js`. |
| **42-Archetype PBR 3D Model Engine** | `static/models.js` (1,728 lines) | 42 distinct procedural PBR assemblies, deterministic FNV-1a variant generator (6 finishes × 8 accents × array count × skill-triggered peripheral modules), studio `PMREMGenerator` reflections, ACES tone mapping, drag-rotate / wheel-zoom / double-click reset, full GPU disposal + `forceContextLoss()`, and built-in binary `.stl` parser (`parseBinarySTL`) with procedural fallback. | **Strong.** Note: `model_url` column does not yet exist in `backend/database.py` or `data/seed_problems.json` (`0/180` populated), so all specimens currently render procedural PBR until CAD exports land. |
| **Catalog Expansion & WAL DB** | `data/seed_problems.json`, `data/seed_hackathons.json`, `backend/database.py`, `buildersframe.db` | **180 unique seeded problems** (`180` unique IDs & codes, `0` `example.com` placeholders; 132 High / 48 Medium evidence; **130/180** with prior-art `previous_prototypes`; **183 published** in live SQLite). **40 verified hackathons** (13 Ongoing, 20 Upcoming, 7 Closed; **13 in Chennai** + Coimbatore, Bengaluru, Mumbai, Kochi, Pune, Online, etc.). Live SQLite confirmed in **WAL mode** with **20 indexes** (including `idx_problems_mod_domain_rating`, `idx_user_stacks_user_stage`, `idx_hackathons_city`). | **Strong.** Minor taxonomy drift remains: 1 legacy problem uses `"Smart Mobility"` alongside 20 `"Smart Mobility & Transport"` entries (creating 12 domain keys instead of 11). |
| **Real-Time Web Discovery & Geolocation** | `backend/realtime_discovery.py` (755 lines), `backend/server.py`, `static/cosmos.js` | Parallel stdlib discovery for problems (GitHub + OpenAlex + Wikipedia) and city hackathons (Devpost + GitHub merged with upcoming SQLite city matches), structured `curated_fallback`, OSM Nominatim reverse geocoding + 48-city Haversine fallback, `Permissions-Policy: geolocation=(self)`, `#liveLoader` with cancelable `AbortController`. | **Good, with 2 critical async/reliability bugs to fix** (blocking synchronous Tornado handlers + uncaught `as_completed` `TimeoutError`; detailed in Sections 2 & 3). |
| **UX, Sky Mode, Stack DnD & AI Mission Copilot** | `static/index.html`, `static/cosmos.css` (873 lines), `static/cosmos.js` (1,373 lines), `backend/ai_engine.py` (804 lines) | Unobstructed Challenges default (`#labels` hidden unless `#skyToggle` activates `body.sky-mode`), HTML5 Drag-and-Drop across 4 Kanban stages + keyboard `◀`/`▶`/`✕` fallback, `#aiDrawer` slide-over (`POST /api/ai-agent/ask`) supporting `live_llm` (Gemini/OpenAI) with deterministic `local_rag_engine` fallback and honest engine badge. | **Good, with polish gaps**: raw `**bold**` Markdown renders literally in `#aiFeed`; client-side hackathon filter ignores backend `estimate_city_distance_km`; `/api/health` hardcodes `"ai_mode": "template-guided"`. |
| **Traffic Telemetry & Sentry Hooks** | `backend/traffic_monitor.py` (199 lines), `backend/server.py`, `.env.example` | Thread-safe 60s sliding-window `TRAFFIC_MONITOR` (RPM, per-route count/errors/avg/p95/max, cache hit ratio, rate-limited count, salted SHA-256 unique visitors), `GET /api/metrics/traffic`, `GET /api/health`, zero-crash `init_sentry()` with `TornadoIntegration` and `send_default_pii=False`. | **Good foundation.** Needs auth gating on `/api/metrics/traffic`, static-route accounting, and Sentry secret scrubbing. |

### Specific Functional & Integration Defects Observed in Code

1. **Uncaught `TimeoutError` in Parallel Discovery (`backend/realtime_discovery.py:380, 618`):**  
   `for fut in concurrent.futures.as_completed(futs, timeout=5.8):` sits *outside* the `try/except` block. If any upstream provider (GitHub, OpenAlex, Wikipedia, or Devpost) hangs beyond 5.8s, `as_completed` raises `concurrent.futures.TimeoutError` and crashes the endpoint with HTTP `500` instead of returning already-collected results or falling back cleanly to curated SQLite matches.
2. **Literal Markdown Asterisks in AI Copilot (`static/cosmos.js:1087` vs. `backend/ai_engine.py:754–790`):**  
   `BuildersFrameAssistant.ask()` returns Markdown-formatted replies (`**Focused Challenge — ...**`, `• **Core Stack:**`), while `appendAiMsg()` renders `<div>${esc(text)}</div>`. Students see raw `**` tokens instead of styled bold labels and bullet lists.
3. **Client-Side Hackathon Filtering Bypasses Server Proximity Sort (`static/cosmos.js:696–785` vs. `backend/server.py:1095`):**  
   `backend/server.py` implements `GET /api/hackathons?city=...&sort=nearest` using `estimate_city_distance_km()`, but `cosmos.js` fetches `/api/hackathons` once on boot (`cosmos.js:1350`) and filters locally with substring `cityMatchesHack()`. Nearby hubs (e.g., Vellore or Coimbatore when Chennai is selected) do not surface actual km distance badges unless the frontend calls the city-aware endpoint or computes Haversine distances client-side.
4. **Hardcoded `ai_mode` in `/api/health` (`backend/server.py:2617`):**  
   `HealthCheckHandler.get()` always reports `"ai_mode": "template-guided"`, even when `GEMINI_API_KEY` or `OPENAI_API_KEY` is configured for `BuildersFrameAssistant`. It should accurately report both `research_agent_mode: "template-guided"` and `copilot_mode: "live_llm" | "local_rag_engine"`.
5. **Cache-Buster Version Split (`backend/server.py:73` vs. `static/index.html:12, 209–212`):**  
   `backend/server.py` sets `STATIC_CACHE_VERSION = '20261213g'` (used by legacy HTML pages), while `static/index.html` pins `?v=3` on `cosmos.css`, `gargantua-shaders.js`, `gargantua-camera.js`, `models.js`, and `cosmos.js`. Standardizing on a single release version stamp avoids stale-cache regressions when deploying behind Firebase Hosting (`firebase.json` caches CSS/JS for `max-age=300`).

---

## 2. Security Audit

### Controls Verified Strong
- **SSRF Guardrails:** `backend/realtime_discovery.py` validates every outbound URL via `backend.fetcher._is_safe_public_url()`, re-validates every HTTP redirect in `_SafeRedirectHandler` (`realtime_discovery.py:112–120`), enforces `MAX_RESPONSE_BYTES = 512 * 1024`, and clamps socket timeouts to `1.0–6.0s`.
- **Unified Security Headers & CSP:** `_apply_security_headers()` (`server.py:178–183`) is now applied on **both** `BaseHandler` (API/HTML routes) and `NoCacheStaticFileHandler` (`/` and static assets), enforcing `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=(self)`, and `Content-Security-Policy` with `object-src 'none'`, `base-uri 'self'`, and `frame-ancestors 'self'`.
- **XSS Hygiene:** `static/cosmos.js` consistently wraps dynamic API fields in `esc()` (`cosmos.js:9`) and filters external links with `safeUrl()` (`/^https?:\/\//i`) + `rel="noopener noreferrer"`. `static/models.js` renders `.model-caption` via `.textContent` and rejects non-HTTP(S) / non-`.stl` `model_url` values.
- **SQL Injection Prevention:** All reviewed SQL statements in `server.py` and `realtime_discovery.py` use parameterized `?` placeholders (including the dynamic `LIKE` fallback in `realtime_discovery.py:413–421`).
- **Password & Session Hygiene:** Salted `PBKDF2-HMAC-SHA256` (120k iterations), constant-time `hmac.compare_digest`, opaque `secrets.token_urlsafe(32)` tokens in `HttpOnly; SameSite=Lax` cookies, and zero raw IP PII retained in `TRAFFIC_MONITOR` (ephemeral salted SHA-256 hash).

### Security Findings Requiring Action (Prioritized by Severity)

| Severity | Finding | Code Location | Concrete Fix |
| :---: | :--- | :--- | :--- |
| **CRITICAL** | **Hardcoded Default Reviewer/Admin Key:** `DEV_VERIFICATION_KEY` defaults to `'BF-DEV-2026'` whenever `BUILDERSFRAME_DEV_KEY` is unset (its default in `.env.example`), granting full reviewer/admin privileges (`require_reviewer()`) to anyone sending `X-Dev-Key: BF-DEV-2026`. | `backend/server.py:75, 400–408` | Fail closed when `BUILDERSFRAME_DEV_KEY` is empty (disable key-based auth unless explicitly set to a `>= 24`-char secret, or enforce only when `BF_ENV=development`). |
| **HIGH** | **Rate-Limit Bypass via `X-Forwarded-For` Spoofing:** `get_client_ip()` blindly trusts the leftmost `X-Forwarded-For` header. Any direct client can randomize `X-Forwarded-For` per request to bypass auth (`60/min`), submission (`5/10min`), discovery (`20/min`), and AI Copilot (`45/min`) limits — creating brute-force and LLM-billing abuse risk. | `backend/server.py:396–398` | Ignore `X-Forwarded-For` unless `BF_TRUST_PROXY=1`; when trusted, parse the rightmost untrusted hop based on configured proxy depth. |
| **HIGH** | **Unauthenticated Public Catalog Pollution via `POST /api/discover/*`:** Both `/api/discover/problems` and `/api/discover/hackathons` default `save=True` and persist external GitHub/Wikipedia/Devpost items directly into `problems` with `moderation_status='published'` and into `hackathons` without authentication. | `backend/server.py:2645, 2673`; `backend/realtime_discovery.py:346` | Default `save=False` for unauthenticated callers (return live results ephemerally to the caller, or store in a bounded TTL discovery cache / `moderation_status='discovered'` tier instead of `'published'`). |
| **HIGH** | **Gemini API Key Passed in URL Query String:** `_call_live_llm()` sends `GEMINI_API_KEY` as `?key={gemini_key}`. Outbound HTTP exceptions, proxy logs, or Sentry HTTP breadcrumbs can leak the secret key. | `backend/ai_engine.py:607` | Pass `"x-goog-api-key": gemini_key` as an HTTP request header instead of a URL query parameter, and scrub query params in Sentry `before_send`. |
| **MEDIUM** | **Unthrottled `/api/location/resolve` Proxy to Nominatim:** `LocationResolveHandler.get()` calls OpenStreetMap Nominatim with no rate limit or coordinate cache. Nominatim strictly enforces `<= 1 req/s` and bans abusive hosts. | `backend/server.py:2681–2700` | Apply `check_rate_limit("geo", 15, 60)` and cache rounded `(round(lat, 2), round(lon, 2))` results (~1.1 km grid) in `RESPONSE_CACHE` for 1 hour. |
| **MEDIUM** | **Public Exposure of `/api/metrics/traffic`:** Operational telemetry (route counts, error counts, latency percentiles, rate-limited counts, `sentry_configured`) is publicly readable without authentication. | `backend/server.py:2740–2744` | Gate `/api/metrics/traffic` behind `self.require_reviewer()` (or an internal `X-Metrics-Token` header) in production deployments. |
| **MEDIUM** | **Missing `Secure` Cookie Flag on HTTPS & `unsafe-inline` in CSP:** `create_session_cookie()` omits `secure=True` under TLS; CSP permits `'unsafe-inline'` for scripts/styles even though `static/index.html` has zero inline `<script>` blocks and only 2 inline `style` attributes. | `backend/server.py:81–82, 393`; `static/index.html:104, 162` | Set `secure=True` when `self.request.protocol == "https"` or `X-Forwarded-Proto == "https"`; remove the 2 inline `style` attributes in `index.html` and migrate Cosmos routes to strict `script-src 'self'`. |
| **LOW** | **Unbounded Rate-Limiter Dictionary & Repeated `init_sentry()` Retries:** `ENDPOINT_RATE_LIMITER` never deletes empty IP buckets (memory leak under spoofed floods); `is_sentry_configured()` retries `init_sentry()` on every `/api/health` call if `SENTRY_DSN` is set without `sentry_sdk` installed. | `backend/server.py:100, 334–350`; `backend/traffic_monitor.py:51–58` | Prune empty keys periodically (or cap dict size with LRU eviction); memoize `_SENTRY_ATTEMPTED = True` after the first `init_sentry()` attempt. |
| **LOW** | **DNS Rebinding TOCTOU & STL Fetch Size Cap:** `_is_safe_public_url()` resolves DNS once before `urllib` resolves again; `models.js` fetches `.stl` URLs without an explicit byte-length check before `arrayBuffer()` (though `parseBinarySTL` safely caps `tris <= 600000`). | `backend/realtime_discovery.py:125`; `static/models.js:1452–1471, 1578` | Allowlist exact hostnames for built-in discovery APIs (`api.github.com`, `api.openalex.org`, `en.wikipedia.org`, `devpost.com`, `nominatim.openstreetmap.org`); restrict `safeModelUrl()` to same-origin `/models/` or HTTPS allowlist and check `Content-Length <= 15 MB`. |

---

## 3. Scalability & Traffic Handling Analysis

### A. Single-Threaded Tornado Event-Loop Blocking (Top Bottleneck)
Currently, Tornado's single-threaded `IOLoop` executes **all** outbound network I/O synchronously inside blocking handlers:
- `POST /api/discover/problems` (`server.py:2650`): blocks the event loop up to **5.8 seconds** waiting on 3 upstream APIs.
- `POST /api/discover/hackathons` (`server.py:2675`): blocks up to **5.8 seconds** waiting on Devpost + GitHub.
- `GET /api/location/resolve` (`server.py:2698`): blocks up to **4.0 seconds** waiting on Nominatim.
- `POST /api/ai-agent/ask` (`server.py:2736`): when `GEMINI_API_KEY` or `OPENAI_API_KEY` is active, blocks up to **8.0 seconds** per chat turn.

**Impact:** Under a campus hackathon launch (e.g., 150 concurrent students), just 3 students triggering live discovery or AI Copilot concurrently will stall `/api/problems`, `/api/stack`, and static file delivery for every other user on the instance.

**Architectural Fix (Zero New Dependencies):**
1. Convert `DiscoverProblemsHandler.post`, `DiscoverHackathonsHandler.post`, `LocationResolveHandler.get`, and `AIAgentAskHandler.post` to `async def` and offload work via `await tornado.ioloop.IOLoop.current().run_in_executor(IO_EXECUTOR, ...)` using a shared bounded `ThreadPoolExecutor(max_workers=12)`.
2. Cache live discovery responses by normalized `(query.lower(), domain)` for **5 minutes** and reverse-geocode lookups by rounded `(round(lat, 2), round(lon, 2))` for **1 hour** inside `RESPONSE_CACHE`.

### B. `TRAFFIC_MONITOR` Sliding-Window Telemetry (`backend/traffic_monitor.py`)
- **Strengths:** Thread-safe `RLock`, bounded per-route reservoir (`maxlen=200`), route normalization (`_normalize_route`) preventing cardinality blowup, zero raw IP retention.
- **Gaps:**
  1. `NoCacheStaticFileHandler` inherits from `tornado.web.StaticFileHandler`, not `BaseHandler`, so static page/asset traffic (`/`, `/cosmos.js`, `/models.js`, `/vendor/three.min.js`) is invisible to `TRAFFIC_MONITOR`. Overriding `on_finish()` on `NoCacheStaticFileHandler` gives complete end-to-end traffic visibility.
  2. `snapshot()` scans the full `_recent_events` deque (`O(RPM)`) under `self._lock`; fine up to ~10k RPM on a single campus node, after which bucketed 1-second ring counters (`60` fixed slots) keep both `record()` and `snapshot()` strictly `O(1)`.

### C. TTL Cache & `AIAgentAskHandler` Read Amplification
- `RESPONSE_CACHE` (`default_ttl=30.0`, `max_entries=128`, scoped by `db_module.DB_PATH`) cleanly accelerates default `GET /api/problems`, `GET /api/hackathons`, and `GET /api/builders/spotlight` with immediate write invalidation.
- **Hotspot:** Every `POST /api/ai-agent/ask` (`server.py:2720–2735`) opens SQLite, selects all `183` problems + `40` hackathons, and calls `json.loads()` on ~670 JSON text columns per request. Caching the deserialized catalog tuple in `RESPONSE_CACHE` (key `"catalog:deserialized"`, invalidated whenever `"problems:"` or `"hackathons:"` invalidates) cuts Copilot local-RAG latency from ~15–25ms to `< 2ms` and eliminates SQLite read churn.

### D. SQLite WAL vs. Read-Pool / Multi-Process Scaling

| Concurrent Campus Load | Current Architecture Fit | Required Step |
| :--- | :--- | :--- |
| **1–300 active students (Single Campus Hackathon)** | **Ready** once the 4 outbound handlers become `async` + `run_in_executor`. WAL + 20 indexes + 30s TTL cache + gzip easily sustain 200+ read req/s. | Fix async offloading + cache deserialized catalog for Copilot. |
| **300–2,000 active students (State / SIH Regional Peak)** | **Strained by per-request SQLite connect/close + single-process memory.** | Add a thread-local read-only SQLite connection pool (`uri=True`, `mode=ro`, `PRAGMA query_only=ON`) for GET/RAG reads while serializing writes via WAL; keep `PeriodicCallback` session/OTP cleanup + WAL checkpoint (`PRAGMA wal_checkpoint(TRUNCATE)` on quiet intervals). |
| **2,000+ students (Multi-Campus / Multi-Instance Cloud Run)** | **In-memory `RESPONSE_CACHE`, `ENDPOINT_RATE_LIMITER`, and local SQLite file cannot span replicas.** | Promote Cloud Firestore (rules & indexes already exist in `firestore.rules` / `firestore.indexes.json`) or managed Postgres as primary write store, and move rate limits + discovery cache to Redis / Memorystore. |

---

## 4. Integration Opportunities with Newly Installed Plugins

### A. Sentry Tornado SDK (`sentry-sdk[tornado]`)
`backend/traffic_monitor.py` already initializes `sentry_sdk` with `TornadoIntegration()` when `SENTRY_DSN` is present and degrades cleanly when absent. To turn this hook into production observability:

1. **Deterministic Packaging & Release Tagging:** Add `sentry-sdk>=2.0.0` to `requirements.txt` (or an optional `requirements-observability.txt`) and pass `release=f"buildersframe@{STATIC_CACHE_VERSION}"` + `environment=os.environ.get("BF_ENV", "development")` in `init_sentry()`.
2. **Secret & PII Scrubber (`before_send`):** Register a `before_send` hook in `traffic_monitor.py` that strips `key=`, `bf_session`, `Authorization`, and `X-Dev-Key` from request headers, cookies, and outbound breadcrumbs (especially critical if Gemini/OpenAI HTTP calls fail).
3. **Custom Performance Spans for External I/O:** Instrument `realtime_discovery.py` and `ai_engine.py` with optional `sentry_sdk.start_span(op="http.discovery", description=...)` and `op="llm.copilot"` spans so Sentry Performance shows exact p95 latency breakdown across GitHub, OpenAlex, Wikipedia, Devpost, Nominatim, and Gemini/OpenAI.
4. **Structured Tags & Alert Rules:** Tag every discovery and copilot transaction with `source_mode` (`live_web` vs. `curated_fallback`) and `ai_engine` (`live_llm` vs. `local_rag_engine`). Configure Sentry alerts when `curated_fallback` rate exceeds `50%` over 10 minutes (upstream outage / rate-limit ban) or HTTP `5xx` rate exceeds `1%`.
5. **Frontend WebGL / Shader Error Telemetry (Optional):** Expose a public `sentry_browser_dsn` field in `/api/health` (or `/api/config`) to capture `webglcontextlost`, GLSL shader compile errors in `gargantua-shaders.js`, and STL parse failures in `models.js` across low-end student laptops and mobile browsers.

### B. CAD / Build123d `.stl` / `.glb` Specimen Export Pipeline -> `BFModels`
`static/models.js` is **already architected for CAD ingestion**: `safeModelUrl()` (`models.js:1452`), `parseBinarySTL()` (`models.js:1466`), and `mount()` (`models.js:1575–1604`) asynchronously fetch a problem's `model_url`, normalize it to the unit sphere, apply PBR chassis materials, update `.model-caption` to `<Label> · CAD STL`, and seamlessly fall back to the 42-archetype procedural assembly on error or abort.

**Gap Today:** `problems` in `backend/database.py` has no `model_url` column yet, and `0/180` seeded problems define `model_url`.

**Recommended End-to-End Build123d Pipeline:**
1. **Parametric CAD Authoring (`scripts/build_cad_specimens.py`):** Use **Build123d** to generate dimensionally accurate parametric assemblies for the top 12–15 flagship hardware archetypes (`thermal_agri_drone`, `lora_soil_tower`, `solar_drip_valve`, `microfluidic_chip`, `cubesat_observer`, `rail_crawler`, `ro_membrane_stack`, `bionic_hand`, `flood_radar_mast`, `wearable_ecg_patch`, `sar_hexacopter`, `water_quality_analyzer`).
2. **Dual Artifact Export per Specimen:**
   - **Web Preview Mesh:** Export decimated binary `.stl` (`<= 80,000` triangles, `< 1.5 MB` raw / `< 400 KB` gzipped) — or `.glb` with named PBR sub-meshes — into `static/models/cad/<archetype>.stl` (served locally under `'self'`, zero CSP changes needed).
   - **Student Fabrication Starter Pack:** Export parametric `.step` + 3D-printable `.stl` into `static/models/cad/packs/<archetype>.step` so hardware teams can open the chassis directly in FreeCAD/Fusion 360 or slice it in PrusaSlicer/Cura in Hour 2 of a hackathon.
3. **Minimal Backend & Schema Wiring:**
   - Add idempotent columns `model_url TEXT DEFAULT ''` and `cad_pack_url TEXT DEFAULT ''` in `backend/database.py` (never truncating `buildersframe.db`), expose them in `_serialize_problem_row()`, and populate them in `data/seed_problems.json` for flagship hardware challenges.
   - Add a `Content-Length <= 15 MB` guard in `models.js` before `res.arrayBuffer()`, plus an optional vendored `GLTFLoader` path so multi-material `.glb` exports preserve metallic anodized enclosures, solar silicon blue, copper windings, and exploded-view animation parts.
4. **Automated CAD Quality Gate:** Add a build script check verifying manifoldness, non-zero bounding volume, triangle count `<= 100k`, and file size `< 2 MB` for every exported asset in `static/models/cad/`.

---

## 5. Concrete Improvement Feedback, New Feature Recommendations & Frontend Ideas

### A. Concrete Engineering Improvements (Fix Next — P0)
1. **Wrap `as_completed` `TimeoutError` (`backend/realtime_discovery.py:380, 618`):** Catch `concurrent.futures.TimeoutError` outside the `for` loop so partial live results or curated fallback always return HTTP `200` instead of `500`.
2. **Async Offloading for Outbound I/O (`backend/server.py`):** Convert `/api/discover/problems`, `/api/discover/hackathons`, `/api/location/resolve`, and `/api/ai-agent/ask` to `async def` + `run_in_executor(...)` with a bounded thread pool + 5-min discovery / 1-hr geocode cache.
3. **Close Security Findings:** Fail-closed `DEV_VERIFICATION_KEY`, proxy-gated `X-Forwarded-For`, header-based `x-goog-api-key` for Gemini, rate-limit `/api/location/resolve`, gate `/api/metrics/traffic`, and prevent unauthenticated `POST /api/discover/*` from auto-publishing into `moderation_status='published'`.
4. **Render Rich Safe Formatting in AI Copilot (`static/cosmos.js:1087`):** Add a tiny 15-line XSS-safe formatter (run *after* `esc()`) converting `**bold**` -> `<strong>`, `• ` lines -> styled bullet rows, and inline challenge codes (`SIH1601`) into clickable buttons that open `#detail` directly.
5. **Unify Domain Taxonomy (`data/seed_problems.json`):** Normalize the 1 `"Smart Mobility"` record into `"Smart Mobility & Transport"` so constellations and filter chips show 11 clean, balanced domains.

### B. High-Value New Product Features (P1–P2)
1. **1-Click Stack Sprint Roadmap Export (`.md`) + Target Hackathon Link in Cosmos:** Bring the Markdown sprint roadmap export into Cosmos `#stack` view (`Export Sprint Plan .md`), pairing each stacked challenge with its selected city's nearest upcoming hackathon deadline and 36-hour milestone checklist.
2. **Live Distance Badges from Backend Proximity API:** When a student sets a city or locks GPS in `#hackathons`, call `GET /api/hackathons?city=<city>&sort=nearest` (which already computes `distance_km` via `estimate_city_distance_km`) so cards display real proximity (`"12 km · Chennai"`, `"345 km · Bengaluru"`, `"Online"`).
3. **CAD Starter Download + BOM Estimator in `#detail`:** Pair `BFModels` Build123d `.stl`/`.step` specimens with a "Download 3D Printable Enclosure (.STL/.STEP)" button and a rough collegiate BOM cost tier (`< ₹1,500`, `₹1,500–₹5,000`, `Software-Only`) so teams immediately verify hardware budget feasibility.
4. **Persistent Copilot Conversation History (Session-Scoped):** Pass the last 4 turns of `#aiFeed` into `POST /api/ai-agent/ask` (`history: [...]`) so follow-up chip clicks ("What skills should my 4-member team split?") maintain multi-turn context in `live_llm` and `local_rag_engine`.
5. **Submit-a-Problem Entry Point in Cosmos:** Surface `/submit` cleanly in the Challenges view header or top bar ("+ Submit Problem") so students can contribute campus/real-world problem statements without knowing the hidden `/submit` URL.

### C. New Frontend Ideas — What to Add vs. What to Replace

| Action | Proposal | Rationale |
| :--- | :--- | :--- |
| **ADD** | **3D Specimen Control Strip inside `#dModel`** (Explode View, Wireframe/X-Ray, Reset View, Fullscreen, Download `.STL`) | Turns the 42-archetype viewer from a passive turntable into an active hardware inspection tool students can screen-share during team kickoff. |
| **ADD** | **Adaptive Quality & Live Telemetry Chip in Help/Footer** (auto-shows `Gargantua: High/Med/Low · 60fps` + manual tier override) | Empowers students on integrated-GPU laptops to lock `Medium` or `Low` shader steps without disabling the entire Cosmos experience via Calm Mode. |
| **ADD** | **Touch-Friendly Mobile Stack Reordering** (long-press or explicit stage dropdown pill on `.scard` for touchscreens) | Native HTML5 `dragstart`/`drop` does not fire reliably on iOS Safari / Android Chrome; upgrading the mobile stage controls keeps Stack effortless on phones. |
| **ADD** | **Keyboard Focus Trap on `#aiDrawer`, `#palette`, and `#help`** | Currently only `#detail` traps `Tab` focus (`cosmos.js:1313–1319`); extending focus trapping to `#aiDrawer` and `#palette` completes WCAG modal accessibility. |
| **REPLACE** | **Replace Dual Legacy + Cosmos Static Footprint** (`static/app.js` 297 KB, `static/style.css` 214 KB, `legacy-index.html` 157 KB) with a clean archive/route separation | Keeping `legacy-index.html` / `app.js` alongside Cosmos v3 creates maintenance drift (e.g., `?v=20261213g` vs `?v=3`). Move legacy assets under `/legacy/` or retire them once `/submit`, `/review`, and `/login` share Cosmos design tokens. |
| **REPLACE** | **Replace Static Full-Array Re-Render on `#chSearch` Typing** with DocumentFragment / incremental visibility toggling | Rebuilding 183 card HTML strings via `innerHTML` on every search filter causes scroll/focus jitter on mobile; filtering existing DOM nodes or chunked rendering keeps input latency `< 16ms`. |
| **REPLACE** | **Replace Plain `<div>${esc(text)}</div>` in `#aiFeed`** with an XSS-safe lightweight Markdown-to-DOM renderer (bold, bullets, code spans, clickable challenge codes) | Immediately eliminates raw `**` syntax in Copilot replies and makes 36-hour sprint plans scannable at a glance. |
