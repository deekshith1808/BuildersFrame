"""
Real-Time Web Discovery & Geolocation Engine for BuildersFrame
==============================================================
Stdlib-only, SSRF-protected parallel discovery engine:
  1. discover_problems_realtime(query, domain=None, limit=8, save=True)
     Queries GitHub Repositories API, OpenAlex Academic Works API, and Wikipedia
     Opensearch API in parallel (timeout <= 5s), synthesizes structured student
     engineering problem cards with live reference URLs, persists new items to
     SQLite, and gracefully falls back when offline or rate-limited.
  2. discover_hackathons_realtime(city, query=None, limit=8, save=True)
     Queries Devpost public JSON API and GitHub public repositories/events in
     parallel for upcoming hackathons in `city`, merges with SQLite city matches,
     persists newly discovered valid hackathons, and returns clean upcoming items.
  3. reverse_geocode_city(lat, lon)
     Resolves coordinates via OpenStreetMap Nominatim (4s timeout, SSRF-safe)
     with an instant Haversine nearest-city fallback covering 48 Indian & global hubs.
"""
import concurrent.futures
import hashlib
import json
import math
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

from backend.database import get_db
from backend.fetcher import _is_safe_public_url

USER_AGENT = "BuildersFrame-Discovery/2.0 (https://buildersframe.org; student-hackathon-engine)"
MAX_RESPONSE_BYTES = 512 * 1024

DOMAIN_KEYWORDS = {
    "Smart Agriculture": ("agri", "crop", "farm", "soil", "irrigation", "pest", "livestock", "hydroponic", "aeroponic", "precision farming"),
    "Healthcare & Biomedical": ("health", "med", "clinical", "ecg", "eeg", "bci", "hospital", "diagnostic", "prosthetic", "ultrasound", "vaccine", "biomed", "patient"),
    "Renewable Energy": ("solar", "wind", "microgrid", "battery", "inverter", "mppt", "hydro", "tidal", "biogas", "energy", "grid", "photovoltaic"),
    "Smart Mobility & Transport": ("traffic", "vehicle", "ev", "rail", "pothole", "lidar", "slam", "autonomous", "transit", "fleet", "transport", "mobility", "drone"),
    "Clean Water & Sanitation": ("water", "desalination", "river", "sewage", "sanitation", "aquifer", "membrane", "filtration", "pipeline", "leak", "ocean", "plastic"),
    "Disaster Management": ("flood", "earthquake", "tsunami", "wildfire", "cyclone", "disaster", "rescue", "seismic", "landslide", "sos", "emergency"),
    "Cyber Security & Defence": ("cyber", "security", "phishing", "deepfake", "malware", "hsm", "zero-trust", "ids", "encryption", "forensic", "defence", "defense"),
    "Smart Education": ("education", "braille", "sign language", "stem", "student", "learning", "classroom", "accessible", "accessibility", "literacy", "tutor"),
    "Clean & Green Technology": ("carbon", "waste", "recycling", "plastic", "compost", "emission", "climate", "pollution", "air quality", "green", "circular"),
    "Space & Aerospace": ("satellite", "cubesat", "orbit", "isro", "space", "debris", "sar", "aerospace", "uav", "rocket", "gnss", "telemetry"),
    "FinTech & Civic Tech": ("upi", "fraud", "fintech", "civic", "municipal", "governance", "microfinance", "ledger", "invoice", "tax", "identity", "public service"),
}

# 48 major Indian & global engineering / student hackathon hubs (lat, lon, city, state, country)
KNOWN_CITIES = [
    (13.0827, 80.2707, "Chennai", "Tamil Nadu", "India"),
    (11.0168, 76.9558, "Coimbatore", "Tamil Nadu", "India"),
    (12.9716, 77.5946, "Bengaluru", "Karnataka", "India"),
    (17.3850, 78.4867, "Hyderabad", "Telangana", "India"),
    (19.0760, 72.8777, "Mumbai", "Maharashtra", "India"),
    (28.6139, 77.2090, "Delhi", "Delhi NCR", "India"),
    (28.5355, 77.3910, "Noida", "Uttar Pradesh", "India"),
    (28.4595, 77.0266, "Gurugram", "Haryana", "India"),
    (18.5204, 73.8567, "Pune", "Maharashtra", "India"),
    (22.5726, 88.3639, "Kolkata", "West Bengal", "India"),
    (9.9312, 76.2673, "Kochi", "Kerala", "India"),
    (8.5241, 76.9366, "Thiruvananthapuram", "Kerala", "India"),
    (9.9252, 78.1198, "Madurai", "Tamil Nadu", "India"),
    (10.7905, 78.7047, "Tiruchirappalli", "Tamil Nadu", "India"),
    (12.9165, 79.1325, "Vellore", "Tamil Nadu", "India"),
    (11.6643, 78.1460, "Salem", "Tamil Nadu", "India"),
    (11.3410, 77.7172, "Erode", "Tamil Nadu", "India"),
    (12.2958, 76.6394, "Mysuru", "Karnataka", "India"),
    (12.9141, 74.8560, "Mangaluru", "Karnataka", "India"),
    (17.6868, 83.2185, "Visakhapatnam", "Andhra Pradesh", "India"),
    (16.5062, 80.6480, "Vijayawada", "Andhra Pradesh", "India"),
    (17.9689, 79.5941, "Warangal", "Telangana", "India"),
    (23.0225, 72.5714, "Ahmedabad", "Gujarat", "India"),
    (21.1702, 72.8311, "Surat", "Gujarat", "India"),
    (22.3072, 73.1812, "Vadodara", "Gujarat", "India"),
    (26.9124, 75.7873, "Jaipur", "Rajasthan", "India"),
    (22.7196, 75.8577, "Indore", "Madhya Pradesh", "India"),
    (23.2599, 77.4126, "Bhopal", "Madhya Pradesh", "India"),
    (21.1458, 79.0882, "Nagpur", "Maharashtra", "India"),
    (19.9975, 73.7898, "Nashik", "Maharashtra", "India"),
    (26.8467, 80.9462, "Lucknow", "Uttar Pradesh", "India"),
    (26.4499, 80.3319, "Kanpur", "Uttar Pradesh", "India"),
    (30.7333, 76.7794, "Chandigarh", "Chandigarh", "India"),
    (26.1445, 91.7362, "Guwahati", "Assam", "India"),
    (20.2961, 85.8245, "Bhubaneswar", "Odisha", "India"),
    (25.5941, 85.1376, "Patna", "Bihar", "India"),
    (23.3441, 85.3096, "Ranchi", "Jharkhand", "India"),
    (30.3165, 78.0322, "Dehradun", "Uttarakhand", "India"),
    (15.2993, 74.1240, "Goa", "Goa", "India"),
    (1.3521, 103.8198, "Singapore", "Singapore", "Singapore"),
    (37.7749, -122.4194, "San Francisco", "California", "United States"),
    (40.7128, -74.0060, "New York", "New York", "United States"),
    (51.5074, -0.1278, "London", "England", "United Kingdom"),
    (52.5200, 13.4050, "Berlin", "Berlin", "Germany"),
    (43.6532, -79.3832, "Toronto", "Ontario", "Canada"),
    (35.6762, 139.6503, "Tokyo", "Tokyo", "Japan"),
    (-33.8688, 151.2093, "Sydney", "New South Wales", "Australia"),
    (25.2048, 55.2708, "Dubai", "Dubai", "United Arab Emirates"),
]

CITY_COORDS_LOOKUP = {city.lower(): (lat, lon, city, state, country) for lat, lon, city, state, country in KNOWN_CITIES}
CITY_COORDS_LOOKUP["bangalore"] = CITY_COORDS_LOOKUP["bengaluru"]
CITY_COORDS_LOOKUP["madras"] = CITY_COORDS_LOOKUP["chennai"]
CITY_COORDS_LOOKUP["bombay"] = CITY_COORDS_LOOKUP["mumbai"]
CITY_COORDS_LOOKUP["calcutta"] = CITY_COORDS_LOOKUP["kolkata"]
CITY_COORDS_LOOKUP["new delhi"] = CITY_COORDS_LOOKUP["delhi"]
CITY_COORDS_LOOKUP["delhi ncr"] = CITY_COORDS_LOOKUP["delhi"]
CITY_COORDS_LOOKUP["trichy"] = CITY_COORDS_LOOKUP["tiruchirappalli"]
CITY_COORDS_LOOKUP["cochin"] = CITY_COORDS_LOOKUP["kochi"]


class _SafeRedirectHandler(urllib.request.HTTPRedirectHandler):
    """Validate every redirect target with _is_safe_public_url to prevent SSRF redirect bypasses."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        abs_url = urllib.parse.urljoin(req.full_url, newurl)
        ok, reason = _is_safe_public_url(abs_url)
        if not ok:
            raise urllib.error.HTTPError(abs_url, code, f"Blocked redirect: {reason}", headers, fp)
        return super().redirect_request(req, fp, code, msg, headers, abs_url)


def _safe_http_get_json(url: str, timeout: float = 5.0, headers: dict = None):
    """SSRF-validated, size-bounded JSON GET helper using Python stdlib only."""
    ok, reason = _is_safe_public_url(url)
    if not ok:
        return None, reason
    req_headers = {"User-Agent": USER_AGENT, "Accept": "application/json"}
    if headers:
        req_headers.update(headers)
    req = urllib.request.Request(url, headers=req_headers, method="GET")
    opener = urllib.request.build_opener(_SafeRedirectHandler())
    try:
        with opener.open(req, timeout=min(6.0, max(1.0, float(timeout)))) as resp:
            raw = resp.read(MAX_RESPONSE_BYTES)
            return json.loads(raw.decode("utf-8", errors="replace")), None
    except Exception as exc:
        return None, f"{type(exc).__name__}: {str(exc)[:100]}"


def _clean_text(text: str, max_len: int = 360) -> str:
    cleaned = re.sub(r"<[^>]+>", " ", str(text or ""))
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned[:max_len]


def _infer_domain(text: str, preferred_domain: str = None) -> str:
    if preferred_domain and preferred_domain.strip() and preferred_domain.strip().lower() != "all":
        return preferred_domain.strip()
    blob = (text or "").lower()
    best_domain = "Clean & Green Technology"
    best_hits = 0
    for dom, keywords in DOMAIN_KEYWORDS.items():
        hits = sum(1 for kw in keywords if kw in blob)
        if hits > best_hits:
            best_hits = hits
            best_domain = dom
    return best_domain


def _infer_skills(text: str, domain: str) -> list:
    blob = (text or "").lower()
    skills = []
    skill_map = [
        ("Python", ("python", "ml", "ai", "data", "vision", "opencv", "sensor", "forecast")),
        ("FastAPI", ("api", "backend", "server", "web", "dashboard", "microservice")),
        ("React", ("react", "frontend", "dashboard", "portal", "web", "ui")),
        ("ESP32 / IoT", ("iot", "sensor", "hardware", "esp32", "arduino", "lora", "embedded", "ble", "drone")),
        ("OpenCV / Edge AI", ("vision", "camera", "detection", "yolo", "thermal", "image", "satellite")),
        ("PostgreSQL / PostGIS", ("map", "gis", "geo", "location", "spatial", "flood", "route", "traffic")),
        ("Flutter", ("mobile", "android", "app", "offline", "farmer", "field", "citizen")),
        ("Security / Cryptography", ("security", "crypto", "fraud", "auth", "deepfake", "zero-trust", "ledger")),
    ]
    for label, kws in skill_map:
        if any(k in blob for k in kws):
            skills.append(label)
    if len(skills) < 3:
        domain_defaults = {
            "Smart Agriculture": ["Python", "ESP32 / IoT", "OpenCV / Edge AI", "Flutter"],
            "Healthcare & Biomedical": ["Python", "Signal Processing", "React", "FastAPI"],
            "Renewable Energy": ["Python", "ESP32 / IoT", "FastAPI", "React"],
            "Smart Mobility & Transport": ["Python", "OpenCV / Edge AI", "PostgreSQL / PostGIS", "React"],
            "Clean Water & Sanitation": ["ESP32 / IoT", "Python", "FastAPI", "React"],
            "Disaster Management": ["Python", "PostgreSQL / PostGIS", "OpenCV / Edge AI", "Flutter"],
            "Cyber Security & Defence": ["Python", "Security / Cryptography", "FastAPI", "React"],
            "Smart Education": ["React", "PWA / Offline Web", "Python", "FastAPI"],
            "Space & Aerospace": ["Python", "Satellite Imagery", "Signal Processing", "React"],
            "FinTech & Civic Tech": ["Python", "FastAPI", "React", "Security / Cryptography"],
        }
        for s in domain_defaults.get(domain, ["Python", "FastAPI", "React", "SQLite"]):
            if s not in skills:
                skills.append(s)
    return skills[:5]


def _make_stable_id(prefix: str, seed_str: str) -> str:
    digest = hashlib.sha256(seed_str.encode("utf-8")).hexdigest()[:10]
    return f"{prefix}-{digest}"


def _fetch_github_problem_signals(query: str, timeout: float = 4.5) -> list:
    q = urllib.parse.quote_plus(f"{query} prototype OR sensor OR detection OR open-source")
    url = f"https://api.github.com/search/repositories?q={q}&sort=stars&order=desc&per_page=5"
    data, err = _safe_http_get_json(url, timeout=timeout, headers={"Accept": "application/vnd.github+json"})
    if err or not isinstance(data, dict):
        return []
    out = []
    for item in (data.get("items") or [])[:5]:
        html_url = item.get("html_url") or ""
        if not html_url.startswith(("http://", "https://")):
            continue
        desc = _clean_text(item.get("description") or "", 300)
        name = _clean_text(item.get("name") or "", 90)
        if not name or len(desc) < 18:
            continue
        topics = item.get("topics") or []
        out.append({
            "source_kind": "GitHub Open Engineering",
            "raw_title": f"{query.title()}: {name.replace('-', ' ').replace('_', ' ').title()}",
            "desc": desc,
            "org": _clean_text((item.get("owner") or {}).get("login") or "Open Engineering Community", 80),
            "url": html_url,
            "topics": topics[:5],
            "stars": int(item.get("stargazers_count") or 0),
        })
    return out


def _fetch_openalex_problem_signals(query: str, timeout: float = 4.5) -> list:
    q = urllib.parse.quote_plus(query)
    url = f"https://api.openalex.org/works?search={q}&per-page=5&sort=cited_by_count:desc"
    data, err = _safe_http_get_json(url, timeout=timeout)
    if err or not isinstance(data, dict):
        return []
    out = []
    for work in (data.get("results") or [])[:5]:
        title = _clean_text(work.get("display_name") or "", 180)
        if len(title) < 16:
            continue
        loc = work.get("primary_location") or {}
        src = loc.get("source") or {}
        org = _clean_text(src.get("display_name") or "OpenAlex Applied Research", 110)
        ref_url = (loc.get("landing_page_url") or work.get("doi") or work.get("id") or "").strip()
        if ref_url.startswith("10."):
            ref_url = f"https://doi.org/{ref_url}"
        if not ref_url.startswith(("http://", "https://")):
            ref_url = "https://openalex.org/"
        concepts = [c.get("display_name", "") for c in (work.get("concepts") or [])[:4] if c.get("display_name")]
        year = work.get("publication_year") or 2025
        out.append({
            "source_kind": "OpenAlex Research Signal",
            "raw_title": title,
            "desc": f"Applied research challenge ({year}) investigating {title.lower()} across {', '.join(concepts) or query}.",
            "org": org,
            "url": ref_url,
            "topics": concepts,
            "stars": int(work.get("cited_by_count") or 0),
        })
    return out


def _fetch_wikipedia_problem_signals(query: str, timeout: float = 4.0) -> list:
    q = urllib.parse.quote_plus(query)
    url = f"https://en.wikipedia.org/w/api.php?action=opensearch&search={q}&limit=4&namespace=0&format=json"
    data, err = _safe_http_get_json(url, timeout=timeout)
    if err or not isinstance(data, list) or len(data) < 4:
        return []
    titles, descs, urls = data[1], data[2], data[3]
    out = []
    for t, d, u in zip(titles, descs, urls):
        t_clean = _clean_text(t, 120)
        d_clean = _clean_text(d, 260)
        if not t_clean or not str(u).startswith(("http://", "https://")):
            continue
        out.append({
            "source_kind": "Wikipedia Technical Context",
            "raw_title": f"Real-World Engineering Prototype for {t_clean}",
            "desc": d_clean or f"Open engineering problem statement exploring practical student prototypes for {t_clean}.",
            "org": "Public Domain Engineering Reference",
            "url": str(u),
            "topics": [query, t_clean],
            "stars": 0,
        })
    return out


def _synthesize_problem_card(sig: dict, query: str, preferred_domain: str = None) -> dict:
    now_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    raw_title = _clean_text(sig.get("raw_title") or f"Field Engineering System for {query.title()}", 180)
    desc = _clean_text(sig.get("desc") or "", 420)
    topics_blob = " ".join(sig.get("topics") or [])
    domain = _infer_domain(f"{query} {raw_title} {desc} {topics_blob}", preferred_domain)
    skills = _infer_skills(f"{query} {raw_title} {desc} {topics_blob}", domain)
    has_hw = any(k in f"{query} {raw_title} {desc}".lower() for k in ("sensor", "iot", "drone", "hardware", "esp32", "solar", "lidar", "robot", "embedded"))
    category = "Both" if has_hw else "Software"
    pid = _make_stable_id("live", f"{raw_title.lower()}|{sig.get('url', '')}")
    code = f"LIVE{pid.split('-')[-1][:5].upper()}"

    return {
        "id": pid,
        "code": code,
        "title": raw_title,
        "organization": _clean_text(sig.get("org") or "Live Open Engineering Feed", 140),
        "domain": domain,
        "category": category,
        "affected_group": f"Communities, field operators, and student teams addressing {query}",
        "summary": desc if len(desc) >= 35 else f"Build a verifiable 36-hour prototype addressing {raw_title} using open datasets and low-cost edge or web tooling.",
        "context": f"Discovered live via {sig.get('source_kind', 'public web research')} for '{query}'. {desc}",
        "constraints": "Scope to one measurable end-to-end demo loop runnable on student hardware or standard browser/mobile devices within 36 hours.",
        "required_skills": skills,
        "difficulty": "Intermediate",
        "evidence_strength": "Emerging",
        "builders_rating": 8.4,
        "feasibility_notes": f"Live-discovered theme aligned with '{query}'. Validate scope on 20+ realistic local test cases before finale demo.",
        "sources": [{"name": sig.get("source_kind", "Live Web Reference"), "url": sig.get("url", "https://data.gov.in"), "checked_date": now_str}],
        "checked_date": now_str,
        "status": "Active",
        "moderation_status": "published",
        "hints": "Focus on a reproducible benchmark dataset and clear before/after metrics rather than broad feature bloat.",
        "previous_prototypes": [],
        "sample_solution_direction": f"Start with a modular {', '.join(skills[:3])} pipeline backed by live telemetry validation and an offline fallback mode.",
        "is_live_discovered": True,
    }


def _persist_problems(problems: list) -> int:
    if not problems:
        return 0
    saved = 0
    conn = get_db()
    try:
        cursor = conn.cursor()
        for p in problems:
            cursor.execute("SELECT id FROM problems WHERE id = ? OR code = ? OR LOWER(title) = ?", (p["id"], p["code"], p["title"].lower()))
            if cursor.fetchone():
                continue
            cursor.execute(
                '''
                INSERT OR IGNORE INTO problems (
                    id, code, title, organization, domain, category,
                    affected_group, summary, context, constraints,
                    required_skills, difficulty, evidence_strength,
                    builders_rating, feasibility_notes, sources,
                    checked_date, status, moderation_status, hints,
                    previous_prototypes, sample_solution_direction
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', ?, ?, ?)
                ''',
                (
                    p["id"], p["code"], p["title"], p["organization"], p["domain"], p["category"],
                    p["affected_group"], p["summary"], p["context"], p["constraints"],
                    json.dumps(p["required_skills"]), p["difficulty"], p["evidence_strength"],
                    float(p["builders_rating"]), p["feasibility_notes"], json.dumps(p["sources"]),
                    p["checked_date"], p["status"], p["hints"],
                    json.dumps(p["previous_prototypes"]), p["sample_solution_direction"],
                ),
            )
            if cursor.rowcount and cursor.rowcount > 0:
                saved += 1
        conn.commit()
    finally:
        conn.close()
    return saved


def discover_problems_realtime(query: str, domain: str = None, limit: int = 8, save: bool = True) -> dict:
    """Discover real-world engineering problem themes in parallel from live public APIs with curated fallback."""
    t0 = time.monotonic()
    clean_q = _clean_text(query or "", 120)
    limit = max(1, min(int(limit or 8), 16))
    if not clean_q:
        clean_q = domain or "sustainable edge ai iot"

    signals = []
    pool = concurrent.futures.ThreadPoolExecutor(max_workers=3)
    futs = [
        pool.submit(_fetch_github_problem_signals, clean_q, 4.5),
        pool.submit(_fetch_openalex_problem_signals, clean_q, 4.5),
        pool.submit(_fetch_wikipedia_problem_signals, clean_q, 4.0),
    ]
    try:
        for fut in concurrent.futures.as_completed(futs, timeout=5.8):
            try:
                res = fut.result(timeout=0.1)
                if res:
                    signals.extend(res)
            except Exception:
                continue
    except concurrent.futures.TimeoutError:
        pass
    finally:
        for fut in futs:
            if not fut.done():
                fut.cancel()
        pool.shutdown(wait=False, cancel_futures=True)

    problems = []
    seen_titles = set()
    for sig in signals:
        card = _synthesize_problem_card(sig, clean_q, preferred_domain=domain)
        tkey = card["title"].lower()
        if tkey in seen_titles:
            continue
        seen_titles.add(tkey)
        problems.append(card)
        if len(problems) >= limit:
            break

    source_mode = "live_web" if problems else "curated_fallback"
    saved_count = 0
    if problems and save:
        saved_count = _persist_problems(problems)

    # Graceful curated fallback if offline/rate-limited or sparse live hits
    if not problems:
        conn = get_db()
        try:
            cursor = conn.cursor()
            tokens = [tok for tok in re.split(r"[^a-zA-Z0-9]+", clean_q.lower()) if len(tok) >= 3][:4]
            rows = []
            if tokens:
                clauses = " OR ".join("(LOWER(title) LIKE ? OR LOWER(summary) LIKE ? OR LOWER(domain) LIKE ? OR LOWER(required_skills) LIKE ?)" for _ in tokens)
                params = []
                for tok in tokens:
                    pat = f"%{tok}%"
                    params.extend([pat, pat, pat, pat])
                params.append(limit)
                cursor.execute(
                    f"SELECT * FROM problems WHERE COALESCE(moderation_status, 'published') IN ('published', 'approved') AND ({clauses}) ORDER BY builders_rating DESC LIMIT ?",
                    params,
                )
                rows = cursor.fetchall()
            if not rows:
                cursor.execute(
                    "SELECT * FROM problems WHERE COALESCE(moderation_status, 'published') IN ('published', 'approved') ORDER BY builders_rating DESC LIMIT ?",
                    (limit,),
                )
                rows = cursor.fetchall()
            for r in rows:
                d = dict(r)
                d["required_skills"] = json.loads(d["required_skills"]) if d.get("required_skills") else []
                d["sources"] = json.loads(d["sources"]) if d.get("sources") else []
                d["previous_prototypes"] = json.loads(d["previous_prototypes"]) if d.get("previous_prototypes") else []
                d["is_live_discovered"] = False
                problems.append(d)
        finally:
            conn.close()

    elapsed_ms = round((time.monotonic() - t0) * 1000.0, 1)
    return {
        "status": "success",
        "query": clean_q,
        "domain": domain or "All",
        "source_mode": source_mode,
        "elapsed_ms": elapsed_ms,
        "saved_count": saved_count,
        "problems": problems,
    }


def _parse_devpost_hackathons(city: str, query: str = None, timeout: float = 5.0) -> list:
    search_term = " ".join(part for part in (city, query) if part and part.lower() != "all").strip() or "student"
    q = urllib.parse.quote_plus(search_term)
    url = f"https://devpost.com/api/hackathons?search={q}&status[]=upcoming&status[]=open"
    data, err = _safe_http_get_json(url, timeout=timeout)
    if err or not isinstance(data, dict):
        return []
    now_utc = datetime.now(timezone.utc)
    default_deadline = (now_utc + timedelta(days=45)).strftime("%Y-%m-%dT23:59:59+05:30")
    now_str = now_utc.strftime("%Y-%m-%d")
    results = []
    for item in (data.get("hackathons") or [])[:10]:
        name = _clean_text(item.get("title") or "", 160)
        official_url = (item.get("url") or "").strip()
        if not name or not official_url.startswith(("http://", "https://")):
            continue
        loc_info = item.get("displayed_location") or {}
        loc_label = _clean_text(loc_info.get("location") or (city or "Online"), 120)
        is_online = "online" in loc_label.lower()
        fmt = "Online" if is_online else "Hybrid"
        themes = [_clean_text(t.get("name") or "", 48) for t in (item.get("themes") or []) if isinstance(t, dict) and t.get("name")][:5]
        if not themes:
            themes = ["Open Innovation", "AI & Engineering"]
        prize = _clean_text(item.get("prize_amount") or "Prizes & Certificates", 120)
        dates = _clean_text(item.get("submission_period_dates") or "Upcoming 2026-2027", 80)
        organizer = _clean_text(item.get("organization_name") or "Devpost Community", 140)
        hid = _make_stable_id("hack-live", f"{name.lower()}|{official_url}")
        city_val = city.title() if (city and not is_online) else ("Online" if is_online else loc_label)
        state_val = CITY_COORDS_LOOKUP.get(city.lower(), (0, 0, city_val, "India", "India"))[3] if city else "Global"
        region_val = "Online" if is_online else ("Tamil Nadu" if state_val == "Tamil Nadu" else ("National" if state_val != "Global" else "Global"))
        results.append({
            "id": hid,
            "name": name,
            "organizer": organizer,
            "location": loc_label,
            "city": city_val,
            "state": state_val,
            "country": "India" if state_val != "Global" else "Global",
            "region": region_val,
            "format": fmt,
            "dates": dates,
            "registration_deadline": default_deadline,
            "status": "Upcoming" if item.get("open_state") == "upcoming" else "Ongoing",
            "badge": "Live Web Discovered",
            "eligibility": "Students & Developers",
            "team_size": "1 to 4 members",
            "prize_pool": prize,
            "themes": themes,
            "judging_criteria": ["Innovation & Technical Execution", "Real-World Impact", "Working Demo"],
            "official_url": official_url,
            "fallback_url": "https://devpost.com/hackathons",
            "verification_status": "Live Discovered (Devpost API)",
            "checked_date": now_str,
            "description": f"Live-discovered hackathon via Devpost ({dates}). Organized by {organizer}.",
            "matched_problem_ids": [],
            "is_live_discovered": True,
        })
    return results


def _parse_github_hackathons(city: str, query: str = None, timeout: float = 4.5) -> list:
    term = " ".join(part for part in ("hackathon", city, query, "2026 OR 2027") if part and part.lower() != "all")
    q = urllib.parse.quote_plus(term)
    url = f"https://api.github.com/search/repositories?q={q}&sort=updated&order=desc&per_page=4"
    data, err = _safe_http_get_json(url, timeout=timeout, headers={"Accept": "application/vnd.github+json"})
    if err or not isinstance(data, dict):
        return []
    now_utc = datetime.now(timezone.utc)
    default_deadline = (now_utc + timedelta(days=60)).strftime("%Y-%m-%dT23:59:59+05:30")
    now_str = now_utc.strftime("%Y-%m-%d")
    out = []
    for item in (data.get("items") or [])[:4]:
        html_url = (item.get("html_url") or "").strip()
        desc = _clean_text(item.get("description") or "", 220)
        name = _clean_text(item.get("name") or "", 100).replace("-", " ").replace("_", " ").title()
        if not name or not html_url.startswith(("http://", "https://")):
            continue
        if "hackathon" not in f"{name} {desc}".lower():
            continue
        hid = _make_stable_id("hack-gh", html_url)
        city_val = city.title() if city else "Online"
        info = CITY_COORDS_LOOKUP.get((city or "").lower())
        state_val = info[3] if info else "Pan-India"
        region_val = "Tamil Nadu" if state_val == "Tamil Nadu" else ("Online" if city_val.lower() == "online" else "National")
        out.append({
            "id": hid,
            "name": name if "Hack" in name else f"{name} Hackathon",
            "organizer": _clean_text((item.get("owner") or {}).get("login") or "GitHub Community", 120),
            "location": f"{city_val}, {state_val}" if info else city_val,
            "city": city_val,
            "state": state_val,
            "country": info[4] if info else "India",
            "region": region_val,
            "format": "Hybrid" if info else "Online",
            "dates": "Upcoming 2026-2027 Season",
            "registration_deadline": default_deadline,
            "status": "Upcoming",
            "badge": "Live Community Event",
            "eligibility": "College Students & Builders",
            "team_size": "2 to 4 members",
            "prize_pool": "Community Prizes & Swag",
            "themes": (item.get("topics") or ["Open Source", "AI & Engineering"])[:4],
            "judging_criteria": ["Working Prototype", "Open Source Quality", "Real-World Utility"],
            "official_url": html_url,
            "fallback_url": html_url,
            "verification_status": "Live Discovered (GitHub)",
            "checked_date": now_str,
            "description": desc or f"Community-organized student hackathon repository discovered for {city_val}.",
            "matched_problem_ids": [],
            "is_live_discovered": True,
        })
    return out


def _persist_hackathons(hackathons: list) -> int:
    if not hackathons:
        return 0
    saved = 0
    conn = get_db()
    try:
        cursor = conn.cursor()
        for h in hackathons:
            cursor.execute("SELECT id FROM hackathons WHERE id = ? OR LOWER(name) = ?", (h["id"], h["name"].lower()))
            if cursor.fetchone():
                continue
            cursor.execute(
                '''
                INSERT OR IGNORE INTO hackathons (
                    id, name, organizer, location, city, state, country,
                    region, format, dates, registration_deadline,
                    status, badge, eligibility, team_size, prize_pool,
                    themes, judging_criteria, official_url, fallback_url,
                    verification_status, checked_date, description, matched_problem_ids
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ''',
                (
                    h["id"], h["name"], h["organizer"], h["location"], h["city"], h["state"], h["country"],
                    h["region"], h["format"], h["dates"], h["registration_deadline"],
                    h["status"], h["badge"], h["eligibility"], h["team_size"], h["prize_pool"],
                    json.dumps(h["themes"]), json.dumps(h["judging_criteria"]),
                    h["official_url"], h.get("fallback_url", h["official_url"]),
                    h["verification_status"], h["checked_date"], h["description"],
                    json.dumps(h.get("matched_problem_ids", [])),
                ),
            )
            if cursor.rowcount and cursor.rowcount > 0:
                saved += 1
        conn.commit()
    finally:
        conn.close()
    return saved


def discover_hackathons_realtime(city: str, query: str = None, limit: int = 8, save: bool = True) -> dict:
    """Discover upcoming hackathons for a target city via live feeds merged with SQLite city matches."""
    t0 = time.monotonic()
    clean_city = _clean_text(city or "Chennai", 80) or "Chennai"
    clean_q = _clean_text(query or "", 80)
    limit = max(1, min(int(limit or 8), 20))

    live_items = []
    pool = concurrent.futures.ThreadPoolExecutor(max_workers=2)
    futs = [
        pool.submit(_parse_devpost_hackathons, clean_city, clean_q, 5.0),
        pool.submit(_parse_github_hackathons, clean_city, clean_q, 4.5),
    ]
    try:
        for fut in concurrent.futures.as_completed(futs, timeout=5.8):
            try:
                res = fut.result(timeout=0.1)
                if res:
                    live_items.extend(res)
            except Exception:
                continue
    except concurrent.futures.TimeoutError:
        pass
    finally:
        for fut in futs:
            if not fut.done():
                fut.cancel()
        pool.shutdown(wait=False, cancel_futures=True)

    dedup_live = []
    seen_names = set()
    for item in live_items:
        nkey = item["name"].lower()
        if nkey in seen_names:
            continue
        seen_names.add(nkey)
        dedup_live.append(item)

    source_mode = "live_web" if dedup_live else "curated_fallback"
    saved_count = _persist_hackathons(dedup_live[:limit]) if (dedup_live and save) else 0

    # Merge with upcoming/ongoing SQLite city matches
    merged = list(dedup_live[:limit])
    conn = get_db()
    try:
        cursor = conn.cursor()
        city_pat = f"%{clean_city.lower()}%"
        cursor.execute(
            '''
            SELECT * FROM hackathons
            WHERE LOWER(status) != 'closed'
              AND (LOWER(city) LIKE ? OR LOWER(location) LIKE ? OR LOWER(state) LIKE ? OR region IN ('National', 'Global', 'Online'))
            ORDER BY
              CASE WHEN LOWER(city) LIKE ? OR LOWER(location) LIKE ? THEN 0 ELSE 1 END,
              registration_deadline ASC
            LIMIT ?
            ''',
            (city_pat, city_pat, city_pat, city_pat, city_pat, limit * 2),
        )
        now_utc = datetime.now(timezone.utc)
        for r in cursor.fetchall():
            d = dict(r)
            if d["name"].lower() in seen_names:
                continue
            dl = (d.get("registration_deadline") or "").strip()
            if dl:
                try:
                    dt = datetime.fromisoformat(dl)
                    if dt.tzinfo is None:
                        dt = dt.replace(tzinfo=timezone.utc)
                    if dt < now_utc:
                        continue
                except ValueError:
                    pass
            d["themes"] = json.loads(d["themes"]) if d.get("themes") else []
            d["judging_criteria"] = json.loads(d["judging_criteria"]) if d.get("judging_criteria") else []
            d["matched_problem_ids"] = json.loads(d["matched_problem_ids"]) if d.get("matched_problem_ids") else []
            d["is_live_discovered"] = False
            seen_names.add(d["name"].lower())
            merged.append(d)
            if len(merged) >= limit:
                break
    finally:
        conn.close()

    elapsed_ms = round((time.monotonic() - t0) * 1000.0, 1)
    return {
        "status": "success",
        "city": clean_city,
        "source_mode": source_mode,
        "elapsed_ms": elapsed_ms,
        "saved_count": saved_count,
        "hackathons": merged[:limit],
    }


def _haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2.0) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2.0) ** 2
    return 2.0 * r * math.asin(min(1.0, math.sqrt(a)))


def estimate_city_distance_km(city_a: str, city_b: str):
    """Estimate great-circle km between two known city names (or None if unknown/online)."""
    if not city_a or not city_b:
        return None
    a_low = city_a.lower().strip()
    b_low = city_b.lower().strip()
    info_a = CITY_COORDS_LOOKUP.get(a_low) or next((v for k, v in CITY_COORDS_LOOKUP.items() if k in a_low), None)
    info_b = CITY_COORDS_LOOKUP.get(b_low) or next((v for k, v in CITY_COORDS_LOOKUP.items() if k in b_low), None)
    if not info_a or not info_b:
        return None
    return round(_haversine_km(info_a[0], info_a[1], info_b[0], info_b[1]), 1)


def reverse_geocode_city(lat: float, lon: float) -> dict:
    """Resolve lat/lon via OpenStreetMap Nominatim (4s timeout) with fast nearest-city fallback."""
    lat_f = float(lat)
    lon_f = float(lon)
    if not (-90.0 <= lat_f <= 90.0 and -180.0 <= lon_f <= 180.0):
        raise ValueError("Latitude must be in [-90, 90] and longitude in [-180, 180]")

    nom_url = (
        f"https://nominatim.openstreetmap.org/reverse?format=jsonv2"
        f"&lat={lat_f:.5f}&lon={lon_f:.5f}&zoom=10&addressdetails=1"
    )
    data, err = _safe_http_get_json(nom_url, timeout=4.0)
    if not err and isinstance(data, dict):
        addr = data.get("address") or {}
        city = (
            addr.get("city")
            or addr.get("town")
            or addr.get("state_district")
            or addr.get("county")
            or addr.get("municipality")
            or ""
        ).strip()
        state = (addr.get("state") or "").strip()
        country = (addr.get("country") or "India").strip()
        if city:
            return {
                "status": "success",
                "city": city,
                "state": state,
                "country": country,
                "source": "nominatim",
            }

    best = min(KNOWN_CITIES, key=lambda c: _haversine_km(lat_f, lon_f, c[0], c[1]))
    return {
        "status": "success",
        "city": best[2],
        "state": best[3],
        "country": best[4],
        "source": "nearest_city_fallback",
    }
