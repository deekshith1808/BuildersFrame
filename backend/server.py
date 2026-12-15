import os
import re
import sys
import json
import hmac
import math
import time
import sqlite3
import secrets
import threading
import concurrent.futures
from collections import defaultdict
import tornado.ioloop
import tornado.web
from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse

# Add project root to sys.path
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

from backend import database as db_module
from backend.database import (
    get_db,
    init_db,
    hash_password,
    verify_password,
    purge_expired_sessions_and_otps,
)
from backend.ai_engine import (
    calculate_personalization_match,
    ProblemResearchAgent,
    BuildersFrameAssistant,
    get_ai_providers_status,
)
from backend.fetcher import fetch_and_ingest_problems
from backend.realtime_discovery import (
    validate_discovery_query,
    discover_problems_realtime,
    discover_hackathons_realtime,
    reverse_geocode_city,
    estimate_city_distance_km,
)
from backend.traffic_monitor import (
    TRAFFIC_MONITOR,
    init_sentry,
    is_sentry_configured,
)
from backend.mailer import (
    load_dotenv_if_present,
    get_smtp_config,
    is_smtp_ready,
    get_public_email_diagnostics,
    send_email,
    send_otp_email,
    dev_otp_enabled,
    send_submission_notification,
)
from backend.firebase_service import (
    get_public_web_config as get_firebase_web_config,
    get_firebase_status,
    verify_firebase_id_token,
    sync_user_profile as fb_sync_user_profile,
    sync_user_stack as fb_sync_user_stack,
    delete_user_stack as fb_delete_user_stack,
    sync_community_message as fb_sync_community_message,
    sync_collaboration_post as fb_sync_collaboration_post,
    sync_catalog_to_firestore as fb_sync_catalog_to_firestore,
)

_SHELL_PORT = (os.environ.get("PORT") or "").strip()
load_dotenv_if_present()
init_sentry()

STATIC_DIR = os.path.join(BASE_DIR, 'static')
STATIC_CACHE_VERSION = '20261214v7'
SESSION_COOKIE_NAME = 'bf_session'
DEV_VERIFICATION_KEY = os.environ.get('BUILDERSFRAME_DEV_KEY', '').strip()
PUBLIC_APPROVED_SQL = "COALESCE(moderation_status, 'published') IN ('published', 'approved')"
SERVER_START_MONOTONIC = time.monotonic()
IO_EXECUTOR = concurrent.futures.ThreadPoolExecutor(max_workers=12)


def _resolve_client_ip(request):
    """Resolve the client IP, trusting only the configured rightmost proxy hop when BF_TRUST_PROXY=1."""
    if os.environ.get("BF_TRUST_PROXY") == "1":
        raw_xff = request.headers.get("X-Forwarded-For") or ""
        parts = [p.strip() for p in raw_xff.split(",") if p.strip()]
        if parts:
            try:
                hops = max(1, int(os.environ.get("BF_TRUST_PROXY_HOPS", "1") or 1))
            except ValueError:
                hops = 1
            return parts[-hops] if len(parts) >= hops else parts[0]
    return getattr(request, "remote_ip", None) or "127.0.0.1"

CONTENT_SECURITY_POLICY = "; ".join([
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://www.gstatic.com https://apis.google.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob: https:",
    "media-src 'self' data: blob:",
    "worker-src 'self' blob:",
    "connect-src 'self' data: blob: https://www.gstatic.com https://*.googleapis.com https://*.firebaseio.com https://*.firebaseapp.com https://*.firebasestorage.app wss://*.firebaseio.com https://www.google-analytics.com http://127.0.0.1:* http://localhost:*",
    "frame-src 'self' https://*.firebaseapp.com https://accounts.google.com",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'self'",
])

# Sliding-window per-IP rate limiting for public problem submissions
SUBMISSION_RATE_LIMITER = defaultdict(list)
RATE_LIMIT_MAX_SUBMISSIONS = 5
RATE_LIMIT_WINDOW_SECONDS = 600

# Sliding-window per-IP rate limiting for auth and write endpoints
ENDPOINT_RATE_LIMITER = defaultdict(list)
_RATE_LIMIT_LOCK = threading.Lock()
AUTH_RATE_LIMIT_MAX = 60
AUTH_RATE_LIMIT_WINDOW_SECONDS = 60
WRITE_RATE_LIMIT_MAX = 45
WRITE_RATE_LIMIT_WINDOW_SECONDS = 60
DISCOVER_RATE_LIMIT_MAX = 20
DISCOVER_RATE_LIMIT_WINDOW_SECONDS = 60
LOCATION_RATE_LIMIT_MAX = 30
LOCATION_RATE_LIMIT_WINDOW_SECONDS = 60

EMAIL_REGEX = re.compile(r"^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$")
TAG_STRIP_REGEX = re.compile(r"<[^>]+>")


class TTLCache:
    """Thread-safe lightweight in-memory TTL response cache scoped by active SQLite DB path."""

    def __init__(self, default_ttl=30.0, max_entries=128):
        self._lock = threading.RLock()
        self._store = {}
        self._default_ttl = float(default_ttl)
        self._max_entries = int(max_entries)

    def _scoped_key(self, key):
        return (db_module.DB_PATH, key)

    def get(self, key):
        skey = self._scoped_key(key)
        now = time.monotonic()
        with self._lock:
            entry = self._store.get(skey)
            if not entry:
                return None
            expires_at, value = entry
            if now >= expires_at:
                self._store.pop(skey, None)
                return None
            return value

    def set(self, key, value, ttl=None):
        skey = self._scoped_key(key)
        ttl_val = self._default_ttl if ttl is None else float(ttl)
        expires_at = time.monotonic() + ttl_val
        with self._lock:
            if len(self._store) >= self._max_entries:
                now = time.monotonic()
                expired = [k for k, (exp, _) in self._store.items() if now >= exp]
                for k in expired:
                    self._store.pop(k, None)
                if len(self._store) >= self._max_entries:
                    oldest_key = min(self._store, key=lambda k: self._store[k][0])
                    self._store.pop(oldest_key, None)
            self._store[skey] = (expires_at, value)

    def invalidate(self, prefix=None):
        with self._lock:
            if prefix is None:
                self._store.clear()
                return
            to_delete = [k for k in self._store if k[1].startswith(prefix)]
            if prefix in ("problems:", "hackathons:"):
                to_delete.extend(k for k in self._store if k[1] == "catalog:deserialized")
            for k in set(to_delete):
                self._store.pop(k, None)

    def clear(self):
        with self._lock:
            self._store.clear()

    def size(self):
        now = time.monotonic()
        with self._lock:
            expired = [k for k, (exp, _) in self._store.items() if now >= exp]
            for k in expired:
                self._store.pop(k, None)
            return len(self._store)


RESPONSE_CACHE = TTLCache(default_ttl=30.0, max_entries=128)


def _apply_security_headers(handler):
    handler.set_header("X-Content-Type-Options", "nosniff")
    handler.set_header("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
    handler.set_header("Cross-Origin-Opener-Policy", "same-origin")
    handler.set_header("X-Frame-Options", "SAMEORIGIN")
    handler.set_header("Referrer-Policy", "strict-origin-when-cross-origin")
    handler.set_header("Permissions-Policy", "camera=(), microphone=(), geolocation=(self)")
    handler.set_header("Content-Security-Policy", CONTENT_SECURITY_POLICY)


def _is_public_http_url(url):
    """Reject non-http(s) schemes and hosts resolving to private/loopback/link-local ranges (SSRF guard)."""
    import ipaddress
    import socket
    try:
        parsed = urlparse(url)
        if parsed.scheme not in ('http', 'https') or not parsed.hostname:
            return False
        for info in socket.getaddrinfo(parsed.hostname, parsed.port or 443, proto=socket.IPPROTO_TCP):
            ip = ipaddress.ip_address(info[4][0])
            if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast:
                return False
        return True
    except Exception:
        return False


def _strip_plain_text(value, max_len=500):
    if value is None:
        return ''
    text = TAG_STRIP_REGEX.sub('', str(value))
    text = text.replace('\x00', '').replace('\r\n', '\n').replace('\r', '\n')
    text = re.sub(r'[ \t]+', ' ', text)
    text = re.sub(r'\n{3,}', '\n\n', text)
    return text.strip()[:max_len]


def _is_valid_http_url(url):
    if not url:
        return True
    parsed = urlparse(url)
    return parsed.scheme in ('http', 'https') and bool(parsed.netloc)


def _serialize_problem_row(row, include_private=False):
    d = dict(row)
    d['required_skills'] = json.loads(d['required_skills']) if d.get('required_skills') else []
    d['sources'] = json.loads(d['sources']) if d.get('sources') else []
    d['previous_prototypes'] = json.loads(d['previous_prototypes']) if d.get('previous_prototypes') else []
    mod = d.get('moderation_status') or 'published'
    if mod == 'pending_review':
        mod = 'pending'
    d['moderation_status'] = mod
    if not include_private:
        d.pop('submitter_email', None)
        d.pop('review_notes', None)
    return d


def _issue_and_send_otp(email, purpose='register'):
    """Generate a 6-digit OTP, store its salted hash in SQLite, and send via real-time SMTP."""
    code = f"{secrets.randbelow(900000) + 100000}"
    code_hash = hash_password(code)
    expires_at = (datetime.now(timezone.utc) + timedelta(minutes=10)).replace(tzinfo=None).isoformat()

    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("UPDATE otp_codes SET consumed = 1 WHERE email = ? AND purpose = ? AND consumed = 0", (email, purpose))
    cursor.execute(
        "INSERT INTO otp_codes (email, purpose, code_hash, expires_at) VALUES (?, ?, ?, ?)",
        (email, purpose, code_hash, expires_at)
    )
    otp_id = cursor.lastrowid
    conn.commit()
    conn.close()

    delivery = send_otp_email(email, code, expires_minutes=10)
    if delivery.get('delivery_mode') not in ('smtp', 'dev_console'):
        conn = get_db()
        conn.execute("UPDATE otp_codes SET consumed = 1 WHERE id = ?", (otp_id,))
        conn.commit()
        conn.close()
    return delivery


def serialize_user(row):
    if not row:
        return None
    u = dict(row)
    u.pop('password_hash', None)
    u['email_verified'] = bool(u.get('email_verified', 1))
    u['is_developer'] = bool(u.get('is_developer', 0))
    u['bio'] = (u.get('bio') or '').strip()
    u['github_url'] = (u.get('github_url') or '').strip()
    u['availability_status'] = (u.get('availability_status') or 'Looking for Team').strip()
    u['show_in_directory'] = bool(u.get('show_in_directory', 1))
    u['firebase_uid'] = (u.get('firebase_uid') or '').strip()
    u['photo_url'] = (u.get('photo_url') or '').strip()
    u['auth_provider'] = (u.get('auth_provider') or 'local').strip()
    try:
        u['skills'] = json.loads(u.get('skills') or '[]')
    except Exception:
        u['skills'] = []
    try:
        u['domains'] = json.loads(u.get('domains') or '[]')
    except Exception:
        u['domains'] = []
    return u


class BaseHandler(tornado.web.RequestHandler):
    def prepare(self):
        self._req_start_monotonic = time.monotonic()
        self._cache_hit = False
        self._cache_checked = False
        self._rate_limited = False

    def on_finish(self):
        start = getattr(self, "_req_start_monotonic", None)
        dur_ms = (time.monotonic() - start) * 1000.0 if start is not None else 0.0
        TRAFFIC_MONITOR.record(
            path=getattr(self.request, "path", "/"),
            status=self.get_status(),
            duration_ms=dur_ms,
            cache_hit=bool(getattr(self, "_cache_hit", False)),
            rate_limited=bool(getattr(self, "_rate_limited", False)),
            client_ip=self.get_client_ip(),
            cache_checked=bool(getattr(self, "_cache_checked", False)),
        )

    def set_default_headers(self):
        origin = self.request.headers.get("Origin", "")
        if origin.startswith(("http://localhost:", "http://127.0.0.1:", "https://localhost:", "https://127.0.0.1:")):
            self.set_header("Access-Control-Allow-Origin", origin)
            self.set_header("Access-Control-Allow-Credentials", "true")
            self.set_header("Vary", "Origin")
        self.set_header("Access-Control-Allow-Headers", "x-requested-with, content-type, authorization")
        self.set_header("Access-Control-Allow-Methods", "POST, GET, OPTIONS, DELETE, PUT, PATCH")
        _apply_security_headers(self)

    def options(self, *args, **kwargs):
        self.set_status(204)
        self.finish()

    def get_json_body(self):
        try:
            return json.loads(self.request.body.decode('utf-8'))
        except Exception:
            return {}

    def write_json(self, data, status=200):
        self.set_status(status)
        self.set_header("Content-Type", "application/json")
        self.write(json.dumps(data))

    def write_raw_json(self, json_str, status=200):
        self.set_status(status)
        self.set_header("Content-Type", "application/json")
        self.write(json_str)

    def write_error(self, status_code, **kwargs):
        if self.request.path.startswith("/api/"):
            self.set_header("Content-Type", "application/json")
            reason = getattr(self, "_reason", "Request error")
            self.finish(json.dumps({
                "status": "error",
                "message": f"HTTP {status_code}: {reason}",
            }))
            return
        super().write_error(status_code, **kwargs)

    def check_rate_limit(self, bucket, max_requests, window_seconds, message=None):
        client_ip = self.get_client_ip()
        key = (bucket, client_ip)
        now_ts = time.monotonic()
        with _RATE_LIMIT_LOCK:
            if len(ENDPOINT_RATE_LIMITER) > 256:
                stale_keys = [
                    k for k, ts_list in ENDPOINT_RATE_LIMITER.items()
                    if not ts_list or (now_ts - ts_list[-1]) >= max(window_seconds, 600)
                ]
                for k in stale_keys:
                    ENDPOINT_RATE_LIMITER.pop(k, None)
            recent = [t for t in ENDPOINT_RATE_LIMITER[key] if now_ts - t < window_seconds]
            if len(recent) >= max_requests:
                ENDPOINT_RATE_LIMITER[key] = recent
                self._rate_limited = True
                oldest = recent[0] if recent else now_ts
                retry_after = max(1, int(math.ceil(window_seconds - (now_ts - oldest))))
                self.set_header("Retry-After", str(retry_after))
                self.write_json({
                    "status": "error",
                    "message": message or "Too many requests from your network. Please wait a moment and try again.",
                    "retry_after_seconds": retry_after,
                }, status=429)
                return False
            recent.append(now_ts)
            ENDPOINT_RATE_LIMITER[key] = recent
        return True

    def get_session_token(self):
        auth_header = self.request.headers.get("Authorization", "")
        if auth_header.startswith("Bearer "):
            return auth_header[7:].strip()
        return self.get_cookie(SESSION_COOKIE_NAME)

    def get_current_user(self):
        token = self.get_session_token()
        if not token:
            return None
        conn = get_db()
        cursor = conn.cursor()
        cursor.execute('''
            SELECT u.*, s.expires_at
            FROM user_sessions s
            JOIN users u ON s.user_id = u.id
            WHERE s.token = ?
        ''', (token,))
        row = cursor.fetchone()
        if not row:
            conn.close()
            return None
        if row['expires_at'] < datetime.now(timezone.utc).replace(tzinfo=None).isoformat():
            cursor.execute("DELETE FROM user_sessions WHERE token = ?", (token,))
            conn.commit()
            conn.close()
            return None
        user = serialize_user(row)
        conn.close()
        return user

    def create_session_cookie(self, user_id):
        token = secrets.token_urlsafe(32)
        expires = (datetime.now(timezone.utc) + timedelta(days=14)).replace(tzinfo=None).isoformat()
        conn = get_db()
        conn.execute(
            "INSERT INTO user_sessions (token, user_id, expires_at) VALUES (?, ?, ?)",
            (token, user_id, expires)
        )
        conn.commit()
        conn.close()
        is_https = (
            (getattr(self.request, "protocol", "") == "https")
            or (
                os.environ.get("BF_TRUST_PROXY") == "1"
                and (self.request.headers.get("X-Forwarded-Proto") or "").split(",")[0].strip().lower() == "https"
            )
            or (os.environ.get("BF_COOKIE_SECURE") == "1")
        )
        self.set_cookie(SESSION_COOKIE_NAME, token, httponly=True, secure=is_https, path="/", samesite="Lax", expires_days=14)
        return token

    def get_client_ip(self):
        return _resolve_client_ip(self.request)

    def require_reviewer(self):
        user = self.get_current_user()
        if user and user.get('is_developer'):
            return user
        dev_key = (self.request.headers.get("X-Dev-Key") or "").strip()
        if not dev_key and self.request.method in ("POST", "PUT", "PATCH"):
            dev_key = (self.get_json_body().get("dev_key") or "").strip()
        expected_key = (os.environ.get("BUILDERSFRAME_DEV_KEY") or DEV_VERIFICATION_KEY or "").strip()
        if len(expected_key) >= 16 and dev_key and hmac.compare_digest(dev_key, expected_key):
            return user or {"id": "key-reviewer", "full_name": "Authorized Reviewer", "email": "", "is_developer": True}

        if user:
            self.write_json({
                "status": "error",
                "message": "Forbidden: Authorized reviewer account required."
            }, status=403)
        else:
            self.write_json({
                "status": "error",
                "message": "Authentication required: Please sign in as an authorized reviewer."
            }, status=401)
        return None


def _create_problem_submission(handler, body):
    """Shared validated, sanitized, spam-protected submission pipeline for public forms & API."""
    # 1. Honeypot anti-spam trap (hidden fields expected empty from real users)
    honeypot = (body.get('company_website') or body.get('website_honeypot') or '').strip()
    if honeypot:
        handler.write_json({"status": "error", "message": "Submission rejected by anti-spam protection."}, status=400)
        return

    # 2. Minimum form fill duration anti-bot check (when form_loaded_at timestamp is provided by UI)
    raw_loaded_at = body.get('form_loaded_at')
    if raw_loaded_at is not None and str(raw_loaded_at).strip() != '':
        try:
            loaded_ts = float(raw_loaded_at)
            elapsed = time.time() - loaded_ts
            if elapsed < 1.5 or elapsed > 86400 * 7:
                handler.write_json({"status": "error", "message": "Please spend a moment reviewing the form before submitting."}, status=400)
                return
        except (TypeError, ValueError):
            handler.write_json({"status": "error", "message": "Invalid form session token."}, status=400)
            return

    # 3. Sliding-window per-IP rate limiting
    client_ip = handler.get_client_ip()
    now_ts = time.time()
    if len(SUBMISSION_RATE_LIMITER) > 256:
        stale_ips = [ip for ip, ts in SUBMISSION_RATE_LIMITER.items() if not ts or (now_ts - ts[-1]) >= RATE_LIMIT_WINDOW_SECONDS]
        for ip in stale_ips:
            SUBMISSION_RATE_LIMITER.pop(ip, None)
    recent = [t for t in SUBMISSION_RATE_LIMITER[client_ip] if now_ts - t < RATE_LIMIT_WINDOW_SECONDS]
    SUBMISSION_RATE_LIMITER[client_ip] = recent
    if len(recent) >= RATE_LIMIT_MAX_SUBMISSIONS:
        handler._rate_limited = True
        oldest = recent[0] if recent else now_ts
        retry_after = max(1, int(math.ceil(RATE_LIMIT_WINDOW_SECONDS - (now_ts - oldest))))
        handler.set_header("Retry-After", str(retry_after))
        handler.write_json({
            "status": "error",
            "message": "Too many problem submissions from your network. Please try again in a few minutes.",
            "retry_after_seconds": retry_after,
        }, status=429)
        return

    # 4. Sanitize and validate all input fields
    code = _strip_plain_text(body.get('code') or '', 24).upper()
    if code and not re.match(r'^[A-Z0-9_-]{2,24}$', code):
        handler.write_json({"status": "error", "message": "Code may contain only letters, numbers, dashes, or underscores."}, status=400)
        return

    title = _strip_plain_text(body.get('title') or '', 200)
    raw_description = body.get('description') if body.get('description') is not None else body.get('summary')
    description = _strip_plain_text(raw_description or '', 4000)
    category_or_domain = _strip_plain_text(body.get('domain') or body.get('category') or 'Community Real-World Problem', 100) or 'Community Real-World Problem'
    track_type = _strip_plain_text(body.get('track_type') or (body.get('category') if body.get('domain') else 'Software') or 'Software', 40)
    if track_type not in ('Software', 'Hardware', 'Both'):
        track_type = 'Software'

    location_or_community = _strip_plain_text(
        body.get('location_or_community') if body.get('location_or_community') is not None else (body.get('affected_group') or ''),
        200
    ) or 'Community / General Public'
    organization = _strip_plain_text(body.get('organization') or 'Public Real-World Submission', 160)
    constraints = _strip_plain_text(body.get('constraints') or '', 600)
    source_url = (body.get('source_url') or '').strip()[:500]
    difficulty = _strip_plain_text(body.get('difficulty') or 'Intermediate', 30)
    if difficulty not in ('Beginner', 'Intermediate', 'Advanced'):
        difficulty = 'Intermediate'

    required_skills = body.get('required_skills') or []
    if isinstance(required_skills, str):
        required_skills = [_strip_plain_text(s, 40) for s in required_skills.split(',') if _strip_plain_text(s, 40)]
    elif isinstance(required_skills, list):
        required_skills = [_strip_plain_text(s, 40) for s in required_skills if _strip_plain_text(s, 40)][:12]
    else:
        required_skills = []

    current_user = handler.get_current_user()
    raw_submitter_name = body.get('submitter_name') if body.get('submitter_name') is not None else body.get('submitted_by')
    submitter_name = _strip_plain_text(
        raw_submitter_name or (current_user.get('full_name') if current_user else '') or 'Anonymous Submitter',
        120
    )
    submitter_email = _strip_plain_text(
        body.get('submitter_email') or (current_user.get('email') if current_user else '') or '',
        160
    ).lower()

    if len(title) < 8:
        handler.write_json({"status": "error", "message": "Problem title must be at least 8 characters long."}, status=400)
        return
    if len(description) < 25:
        handler.write_json({"status": "error", "message": "Detailed description must be at least 25 characters long."}, status=400)
        return
    if source_url and not _is_valid_http_url(source_url):
        handler.write_json({"status": "error", "message": "Source or supporting link must start with http:// or https://"}, status=400)
        return
    if submitter_email and not EMAIL_REGEX.match(submitter_email):
        handler.write_json({"status": "error", "message": "Please enter a valid submitter email address or leave it blank."}, status=400)
        return

    # 5. Spam link flood guard
    link_count = len(re.findall(r'https?://', description, flags=re.IGNORECASE))
    if link_count > 4:
        handler.write_json({"status": "error", "message": "Description contains too many external links."}, status=400)
        return

    now_utc = datetime.now(timezone.utc)
    new_id = f"prob-{now_utc.strftime('%Y%m%d%H%M%S')}-{secrets.token_hex(2)}"
    final_code = code or f"BF{now_utc.strftime('%m%d')}{secrets.token_hex(2).upper()}"
    checked_str = now_utc.strftime('%Y-%m-%d')
    summary_snippet = description[:800]
    sources = [{"name": organization, "url": source_url, "checked_date": checked_str}] if source_url else []

    conn = get_db()
    cursor = conn.cursor()
    # Prevent rapid duplicate pending submissions with exact same title
    cursor.execute(
        "SELECT id FROM problems WHERE LOWER(title) = ? AND COALESCE(moderation_status, 'published') IN ('pending', 'pending_review')",
        (title.lower(),)
    )
    if cursor.fetchone():
        conn.close()
        handler.write_json({"status": "error", "message": "A pending submission with this title is already queued for review."}, status=409)
        return

    try:
        cursor.execute('''
        INSERT INTO problems (
            id, code, title, organization, domain, category,
            affected_group, summary, context, constraints,
            required_skills, difficulty, evidence_strength,
            builders_rating, feasibility_notes, sources,
            checked_date, status, moderation_status, submitted_by, submitter_email, review_notes,
            hints, previous_prototypes, sample_solution_direction, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Medium', 8.0, '', ?, ?, 'Pending', 'pending', ?, ?, '', '', '[]', '', ?)
        ''', (
            new_id, final_code, title, organization, category_or_domain, track_type,
            location_or_community, summary_snippet, description, constraints,
            json.dumps(required_skills), difficulty, json.dumps(sources),
            checked_str, submitter_name, submitter_email, now_utc.replace(tzinfo=None).isoformat()
        ))
        conn.commit()
    except sqlite3.IntegrityError:
        conn.close()
        handler.write_json({"status": "error", "message": "A problem with that code already exists"}, status=409)
        return
    conn.close()
    RESPONSE_CACHE.invalidate("problems:")

    SUBMISSION_RATE_LIMITER[client_ip].append(now_ts)
    notification = send_submission_notification(
        submission_code=final_code,
        category=category_or_domain,
        submitted_at_iso=now_utc.strftime('%Y-%m-%d %H:%M:%S UTC')
    )
    handler.write_json({
        "status": "success",
        "moderation_status": "pending",
        "message": "Your real-world problem has been submitted as pending review. An authorized reviewer has been notified.",
        "id": new_id,
        "code": final_code,
        "notification": notification,
    })


class ProblemsListHandler(BaseHandler):
    def get(self):
        query = self.get_argument('q', '').strip().lower()
        domain = self.get_argument('domain', '').strip()
        difficulty = self.get_argument('difficulty', '').strip()
        category = self.get_argument('category', '').strip()
        status = self.get_argument('status', '').strip()

        try:
            limit = min(int(self.get_argument('limit', '300')), 500)
        except ValueError:
            limit = 300
        try:
            offset = max(int(self.get_argument('offset', '0')), 0)
        except ValueError:
            offset = 0

        is_default_list = not (query or domain or difficulty or category or status) and limit == 300 and offset == 0
        if is_default_list:
            self._cache_checked = True
            cached = RESPONSE_CACHE.get("problems:default")
            if cached is not None:
                self._cache_hit = True
                self.set_header("X-Cache", "HIT")
                self.write_raw_json(cached)
                return

        conn = get_db()
        cursor = conn.cursor()

        sql = f"SELECT * FROM problems WHERE {PUBLIC_APPROVED_SQL}"
        params = []

        if query:
            sql += " AND (LOWER(title) LIKE ? OR LOWER(code) LIKE ? OR LOWER(summary) LIKE ? OR LOWER(organization) LIKE ? OR LOWER(required_skills) LIKE ?)"
            q_param = f"%{query}%"
            params.extend([q_param, q_param, q_param, q_param, q_param])

        if domain:
            if domain.startswith("Smart Mobility"):
                sql += " AND (domain = ? OR domain LIKE 'Smart Mobility%')"
                params.append(domain)
            elif domain.startswith("Clean"):
                sql += " AND (domain = ? OR domain LIKE 'Clean%')"
                params.append(domain)
            else:
                sql += " AND domain = ?"
                params.append(domain)

        if difficulty:
            sql += " AND difficulty = ?"
            params.append(difficulty)

        if category:
            sql += " AND (category = ? OR category = 'Both')"
            params.append(category)

        if status:
            sql += " AND status = ?"
            params.append(status)

        sql += " ORDER BY builders_rating DESC, created_at DESC LIMIT ? OFFSET ?"
        params.extend([limit, offset])
        cursor.execute(sql, params)
        rows = cursor.fetchall()

        results = [_serialize_problem_row(r, include_private=False) for r in rows]

        conn.close()
        payload_str = json.dumps({"status": "success", "count": len(results), "problems": results})
        if is_default_list:
            RESPONSE_CACHE.set("problems:default", payload_str)
            self.set_header("X-Cache", "MISS")
        self.write_raw_json(payload_str)

    def post(self):
        _create_problem_submission(self, self.get_json_body())


class SubmissionsCreateHandler(BaseHandler):
    def post(self):
        _create_problem_submission(self, self.get_json_body())


class ProblemDetailHandler(BaseHandler):
    def get(self, problem_id):
        conn = get_db()
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM problems WHERE id = ? OR code = ?", (problem_id, problem_id))
        row = cursor.fetchone()
        if not row:
            conn.close()
            self.write_json({"status": "error", "message": "Problem not found"}, status=404)
            return

        mod_status = (row['moderation_status'] or 'published')
        is_public = mod_status in ('published', 'approved')
        current_user = self.get_current_user()
        is_reviewer = bool(current_user and current_user.get('is_developer'))
        if not is_public and not is_reviewer:
            conn.close()
            self.write_json({"status": "error", "message": "Problem not found"}, status=404)
            return

        problem = _serialize_problem_row(row, include_private=is_reviewer)

        # Fetch community message count
        cursor.execute("SELECT COUNT(*) as msg_count FROM community_messages WHERE problem_id = ?", (problem['id'],))
        problem['community_msg_count'] = cursor.fetchone()['msg_count']

        # Fetch active team postings count
        cursor.execute("SELECT COUNT(*) as team_count FROM collaboration_posts WHERE problem_id = ?", (problem['id'],))
        problem['collaboration_count'] = cursor.fetchone()['team_count']

        conn.close()
        self.write_json({"status": "success", "problem": problem})


def _fetch_submission_counts(cursor):
    cursor.execute('''
        SELECT
            SUM(CASE WHEN COALESCE(moderation_status, 'published') IN ('pending', 'pending_review') THEN 1 ELSE 0 END) AS pending,
            SUM(CASE WHEN moderation_status = 'needs_changes' THEN 1 ELSE 0 END) AS needs_changes,
            SUM(CASE WHEN COALESCE(moderation_status, 'published') IN ('approved', 'published') THEN 1 ELSE 0 END) AS approved,
            SUM(CASE WHEN moderation_status = 'rejected' THEN 1 ELSE 0 END) AS rejected,
            COUNT(*) AS total
        FROM problems
    ''')
    c = cursor.fetchone()
    return {
        "pending": int(c['pending'] or 0),
        "needs_changes": int(c['needs_changes'] or 0),
        "approved": int(c['approved'] or 0),
        "rejected": int(c['rejected'] or 0),
        "total": int(c['total'] or 0),
    }


class ProblemsPendingHandler(BaseHandler):
    """Protected reviewer queue endpoint. Never exposes unapproved submissions publicly."""
    def get(self):
        reviewer = self.require_reviewer()
        if not reviewer:
            return

        status_filter = (self.get_argument('status', 'pending') or 'pending').strip().lower()
        include_rejected = self.get_argument('include_rejected', '0') == '1'
        search_q = (self.get_argument('q', '') or '').strip().lower()

        conn = get_db()
        cursor = conn.cursor()

        sql = "SELECT * FROM problems WHERE 1=1"
        params = []

        if status_filter == 'pending':
            if include_rejected:
                sql += " AND COALESCE(moderation_status, 'published') IN ('pending', 'pending_review', 'rejected')"
            else:
                sql += " AND COALESCE(moderation_status, 'published') IN ('pending', 'pending_review')"
        elif status_filter == 'needs_changes':
            sql += " AND moderation_status = 'needs_changes'"
        elif status_filter in ('approved', 'published'):
            sql += " AND COALESCE(moderation_status, 'published') IN ('approved', 'published')"
        elif status_filter == 'rejected':
            sql += " AND moderation_status = 'rejected'"
        elif status_filter == 'queue':
            sql += " AND COALESCE(moderation_status, 'published') IN ('pending', 'pending_review', 'needs_changes', 'rejected')"

        if search_q:
            sql += " AND (LOWER(title) LIKE ? OR LOWER(code) LIKE ? OR LOWER(summary) LIKE ? OR LOWER(submitted_by) LIKE ? OR LOWER(domain) LIKE ?)"
            q_pat = f"%{search_q}%"
            params.extend([q_pat, q_pat, q_pat, q_pat, q_pat])

        sql += " ORDER BY created_at DESC"
        cursor.execute(sql, params)
        rows = cursor.fetchall()
        counts = _fetch_submission_counts(cursor)
        conn.close()

        results = [_serialize_problem_row(r, include_private=True) for r in rows]
        self.write_json({
            "status": "success",
            "pending_count": counts['pending'],
            "counts": counts,
            "count": len(results),
            "problems": results
        })


class AdminSubmissionDetailHandler(BaseHandler):
    """Protected endpoint allowing authorized reviewers to edit or update a submission."""
    def _update_submission(self, problem_id):
        reviewer = self.require_reviewer()
        if not reviewer:
            return

        body = self.get_json_body()
        conn = get_db()
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM problems WHERE id = ? OR code = ?", (problem_id, problem_id))
        existing = cursor.fetchone()
        if not existing:
            conn.close()
            self.write_json({"status": "error", "message": "Submission not found"}, status=404)
            return

        target_id = existing['id']
        title = _strip_plain_text(body.get('title') if 'title' in body else existing['title'], 200)
        raw_desc = body.get('description') if 'description' in body else (body.get('summary') if 'summary' in body else (existing['context'] or existing['summary']))
        description = _strip_plain_text(raw_desc, 4000)
        domain = _strip_plain_text(body.get('domain') if 'domain' in body else existing['domain'], 100)
        track_type = _strip_plain_text(body.get('track_type') if 'track_type' in body else existing['category'], 40)
        if track_type not in ('Software', 'Hardware', 'Both'):
            track_type = existing['category'] or 'Software'
        location_or_community = _strip_plain_text(
            body.get('location_or_community') if 'location_or_community' in body else (
                body.get('affected_group') if 'affected_group' in body else existing['affected_group']
            ),
            200
        ) or 'Community / General Public'
        organization = _strip_plain_text(body.get('organization') if 'organization' in body else existing['organization'], 160)
        difficulty = _strip_plain_text(body.get('difficulty') if 'difficulty' in body else existing['difficulty'], 30)
        if difficulty not in ('Beginner', 'Intermediate', 'Advanced'):
            difficulty = existing['difficulty'] or 'Intermediate'
        review_notes = _strip_plain_text(body.get('review_notes') if 'review_notes' in body else (existing['review_notes'] or ''), 600)

        if len(title) < 8:
            conn.close()
            self.write_json({"status": "error", "message": "Problem title must be at least 8 characters."}, status=400)
            return
        if len(description) < 25:
            conn.close()
            self.write_json({"status": "error", "message": "Detailed description must be at least 25 characters."}, status=400)
            return

        existing_sources = json.loads(existing['sources']) if existing['sources'] else []
        if 'source_url' in body:
            source_url = (body.get('source_url') or '').strip()[:500]
            if source_url and not _is_valid_http_url(source_url):
                conn.close()
                self.write_json({"status": "error", "message": "Source URL must start with http:// or https://"}, status=400)
                return
            checked_str = datetime.now(timezone.utc).strftime('%Y-%m-%d')
            sources = [{"name": organization, "url": source_url, "checked_date": checked_str}] if source_url else []
        else:
            sources = existing_sources

        if 'required_skills' in body:
            skills_in = body.get('required_skills')
            if isinstance(skills_in, str):
                skills_list = [_strip_plain_text(s, 40) for s in skills_in.split(',') if _strip_plain_text(s, 40)]
            elif isinstance(skills_in, list):
                skills_list = [_strip_plain_text(s, 40) for s in skills_in if _strip_plain_text(s, 40)][:12]
            else:
                skills_list = []
        else:
            skills_list = json.loads(existing['required_skills']) if existing['required_skills'] else []

        mod_status = existing['moderation_status'] or 'pending'
        status_label = existing['status']
        if 'moderation_status' in body:
            req_status = (body.get('moderation_status') or '').strip().lower()
            if req_status in ('approve', 'approved', 'publish', 'published'):
                mod_status = 'approved'
                status_label = 'Active'
            elif req_status == 'needs_changes':
                mod_status = 'needs_changes'
                status_label = 'Needs Changes'
            elif req_status == 'rejected':
                mod_status = 'rejected'
                status_label = 'Rejected'
            elif req_status == 'pending':
                mod_status = 'pending'
                status_label = 'Pending'

        now_utc = datetime.now(timezone.utc)
        cursor.execute('''
            UPDATE problems
            SET title = ?, organization = ?, domain = ?, category = ?, affected_group = ?,
                summary = ?, context = ?, required_skills = ?, difficulty = ?, sources = ?,
                review_notes = ?, moderation_status = ?, status = ?, checked_date = ?, updated_at = ?
            WHERE id = ?
        ''', (
            title, organization, domain, track_type, location_or_community,
            description[:800], description, json.dumps(skills_list), difficulty, json.dumps(sources),
            review_notes, mod_status, status_label, now_utc.strftime('%Y-%m-%d'),
            now_utc.replace(tzinfo=None).isoformat(), target_id
        ))
        conn.commit()
        cursor.execute("SELECT * FROM problems WHERE id = ?", (target_id,))
        updated = _serialize_problem_row(cursor.fetchone(), include_private=True)
        counts = _fetch_submission_counts(cursor)
        conn.close()
        RESPONSE_CACHE.invalidate("problems:")

        self.write_json({
            "status": "success",
            "message": "Submission updated cleanly.",
            "problem": updated,
            "counts": counts
        })

    def put(self, problem_id):
        self._update_submission(problem_id)

    def patch(self, problem_id):
        self._update_submission(problem_id)

    def post(self, problem_id):
        self._update_submission(problem_id)


class ProblemReviewHandler(BaseHandler):
    def post(self):
        reviewer = self.require_reviewer()
        if not reviewer:
            return

        body = self.get_json_body()
        problem_id = (body.get('problem_id') or '').strip()
        action = (body.get('action') or '').strip().lower()
        review_notes = _strip_plain_text(body.get('review_notes') or '', 600)

        action_map = {
            'publish': ('approved', 'Active', "Approved & published '{title}' to the live website."),
            'approve': ('approved', 'Active', "Approved & published '{title}' to the live website."),
            'needs_changes': ('needs_changes', 'Needs Changes', "Marked '{title}' as needing changes."),
            'reject': ('rejected', 'Rejected', "Rejected submission '{title}'."),
            'pending': ('pending', 'Pending', "Moved '{title}' back to pending review."),
        }

        if not problem_id or action not in action_map:
            self.write_json({
                "status": "error",
                "message": "Valid problem_id and action ('approve', 'needs_changes', 'reject', or 'pending') are required"
            }, status=400)
            return

        conn = get_db()
        cursor = conn.cursor()
        cursor.execute("SELECT id, title FROM problems WHERE id = ?", (problem_id,))
        row = cursor.fetchone()
        if not row:
            conn.close()
            self.write_json({"status": "error", "message": "Problem not found"}, status=404)
            return

        mod_status, status_label, msg_template = action_map[action]
        now_utc = datetime.now(timezone.utc)
        cursor.execute('''
            UPDATE problems
            SET moderation_status = ?, status = ?, review_notes = ?, checked_date = ?, updated_at = ?
            WHERE id = ?
        ''', (
            mod_status, status_label, review_notes,
            now_utc.strftime('%Y-%m-%d'), now_utc.replace(tzinfo=None).isoformat(),
            problem_id
        ))
        conn.commit()
        counts = _fetch_submission_counts(cursor)
        conn.close()
        RESPONSE_CACHE.invalidate("problems:")

        self.write_json({
            "status": "success",
            "message": msg_template.format(title=row['title']),
            "problem_id": problem_id,
            "moderation_status": mod_status,
            "pending_count": counts['pending'],
            "counts": counts
        })


class AdminEmailStatusHandler(BaseHandler):
    def get(self):
        reviewer = self.require_reviewer()
        if not reviewer:
            return
        diagnostics = get_public_email_diagnostics()
        self.write_json({"status": "success", "email": diagnostics})


class AdminTestEmailHandler(BaseHandler):
    def post(self):
        reviewer = self.require_reviewer()
        if not reviewer:
            return
        body = self.get_json_body()
        cfg = get_smtp_config()
        target = _strip_plain_text(body.get('to_email') or '', 160)
        recipients = [target] if (target and EMAIL_REGEX.match(target)) else cfg['reviewer_emails']
        if not recipients:
            self.write_json({
                "status": "error",
                "message": "No REVIEWER_EMAIL is configured in environment variables."
            }, status=400)
            return
        res = send_email(
            recipients,
            subject="[BuildersFrame] SMTP Test Notification",
            text_body=(
                "This is a test notification from BuildersFrame Admin Review.\n\n"
                f"Review URL: {cfg['site_base_url']}/review\n"
            )
        )
        status_code = 200 if res['sent'] else 400
        self.write_json({"status": "success" if res['sent'] else "error", **res}, status=status_code)


class ProblemFetchHandler(BaseHandler):
    def post(self):
        if not self.require_reviewer():
            return
        body = self.get_json_body()
        source_name = body.get('source_name', 'Curated Sample Catalog')
        custom_url = body.get('custom_url', None)
        if custom_url and not _is_public_http_url(str(custom_url)):
            self.write_json({"status": "error", "message": "custom_url must be a public http(s) address."}, status=400)
            return

        report = fetch_and_ingest_problems(source_name=source_name, custom_url=custom_url)
        RESPONSE_CACHE.invalidate("problems:")
        self.write_json(report)


class HackathonsListHandler(BaseHandler):
    def get(self):
        location = self.get_argument('location', '').strip().lower()
        city_arg = self.get_argument('city', '').strip()
        city_low = city_arg.lower()
        region = self.get_argument('region', '').strip()
        format_type = self.get_argument('format', '').strip()
        status = self.get_argument('status', '').strip()
        sort_mode = self.get_argument('sort', '').strip().lower()

        try:
            limit = min(int(self.get_argument('limit', '100')), 300)
        except ValueError:
            limit = 100
        try:
            offset = max(int(self.get_argument('offset', '0')), 0)
        except ValueError:
            offset = 0

        effective_loc = city_low if (city_low and city_low != 'all') else location

        is_default_list = (
            not effective_loc
            and (not region or region == 'All')
            and (not format_type or format_type == 'All')
            and not status
            and not sort_mode
            and limit == 100
            and offset == 0
        )
        if is_default_list:
            self._cache_checked = True
            cached = RESPONSE_CACHE.get("hackathons:default")
            if cached is not None:
                self._cache_hit = True
                self.set_header("X-Cache", "HIT")
                self.write_raw_json(cached)
                return

        conn = get_db()
        cursor = conn.cursor()

        sql = "SELECT * FROM hackathons WHERE 1=1"
        params = []

        if region and region != 'All':
            sql += " AND region = ?"
            params.append(region)

        if format_type and format_type != 'All':
            sql += " AND LOWER(format) = ?"
            params.append(format_type.lower())

        # Smart multi-token location / city proximity filter (when not sorting all by nearest)
        if effective_loc and effective_loc != 'all' and sort_mode != 'nearest':
            if effective_loc == 'online':
                sql += " AND (LOWER(format) IN ('online', 'hybrid') OR LOWER(city) LIKE '%online%' OR region IN ('Online', 'Global'))"
            else:
                tokens = [t.strip() for t in effective_loc.replace(',', ' ').split() if len(t.strip()) > 2]
                if tokens:
                    token_clauses = []
                    for token in tokens:
                        token_clauses.append("(LOWER(location) LIKE ? OR LOWER(city) LIKE ? OR LOWER(state) LIKE ? OR LOWER(region) LIKE ?)")
                        t_param = f"%{token}%"
                        params.extend([t_param, t_param, t_param, t_param])
                    sql += f" AND ({' OR '.join(token_clauses)} OR region IN ('National', 'Global', 'Online'))"

        sql += " ORDER BY registration_deadline ASC LIMIT ? OFFSET ?"
        params.extend([limit, offset])
        cursor.execute(sql, params)
        rows = cursor.fetchall()

        now_utc = datetime.now(timezone.utc)
        results = []
        for r in rows:
            d = dict(r)
            d['themes'] = json.loads(d['themes']) if d['themes'] else []
            d['judging_criteria'] = json.loads(d['judging_criteria']) if d['judging_criteria'] else []
            d['matched_problem_ids'] = json.loads(d['matched_problem_ids']) if d['matched_problem_ids'] else []
            dl = (d.get('registration_deadline') or '').strip()
            if dl and (d.get('status') or '').lower() != 'closed':
                try:
                    dt = datetime.fromisoformat(dl)
                    if dt.tzinfo is None:
                        dt = dt.replace(tzinfo=timezone.utc)
                    if dt < now_utc:
                        d['status'] = 'Closed'
                except ValueError:
                    pass
            if status and (d.get('status') or '').lower() != status.lower():
                continue
            if effective_loc and effective_loc not in ('all', 'online'):
                dist = estimate_city_distance_km(effective_loc, f"{d.get('city') or ''} {d.get('location') or ''}")
                if dist is not None:
                    d['distance_km'] = dist
            results.append(d)

        if sort_mode == 'nearest' and effective_loc and effective_loc != 'all':
            def _nearest_key(item):
                blob = f"{item.get('city') or ''} {item.get('location') or ''}".lower()
                is_closed = 1 if (item.get('status') or '').lower() == 'closed' else 0
                exact = 0 if effective_loc in blob else 1
                dist_val = item.get('distance_km')
                if dist_val is None:
                    is_online = (item.get('format') or '').lower() == 'online' or (item.get('region') or '') in ('Online', 'Global', 'National')
                    dist_val = 2500.0 if is_online else 9999.0
                return (is_closed, exact, dist_val, item.get('registration_deadline') or '')
            results.sort(key=_nearest_key)
        elif sort_mode == 'deadline':
            results.sort(key=lambda item: (1 if (item.get('status') or '').lower() == 'closed' else 0, item.get('registration_deadline') or ''))

        conn.close()
        payload_str = json.dumps({"status": "success", "count": len(results), "hackathons": results})
        if is_default_list:
            RESPONSE_CACHE.set("hackathons:default", payload_str)
            self.set_header("X-Cache", "MISS")
        self.write_raw_json(payload_str)

    def post(self):
        body = self.get_json_body()
        name = body.get('name', '').strip()[:160]
        organizer = body.get('organizer', '').strip()[:160]
        location = body.get('location', '').strip()[:120]
        city = body.get('city', '').strip()[:80]
        state = body.get('state', '').strip()[:80]
        region = body.get('region', 'Tamil Nadu')
        format_type = body.get('format', 'Hybrid')
        dates = body.get('dates', '').strip()[:80]
        deadline = body.get('registration_deadline', '').strip()[:40]
        official_url = body.get('official_url', '').strip()
        fallback_url = body.get('fallback_url', '').strip()
        prize_pool = body.get('prize_pool', 'Certificate & Awards').strip()[:120]
        eligibility = body.get('eligibility', 'College Students').strip()[:160]
        description = body.get('description', '').strip()[:1000]
        themes = body.get('themes', ['Open Innovation'])

        if not name or not organizer or not official_url:
            self.write_json({"status": "error", "message": "Name, organizer, and official URL are required"}, status=400)
            return

        if not _is_valid_http_url(official_url):
            self.write_json({"status": "error", "message": "Official URL must be a valid http:// or https:// URL"}, status=400)
            return
        if fallback_url and not _is_valid_http_url(fallback_url):
            self.write_json({"status": "error", "message": "Mirror URL must be a valid http:// or https:// URL"}, status=400)
            return

        now_utc = datetime.now(timezone.utc)
        new_id = f"hack-{now_utc.strftime('%Y%m%d%H%M%S')}"

        conn = get_db()
        cursor = conn.cursor()
        cursor.execute('''
        INSERT INTO hackathons (
            id, name, organizer, location, city, state, country,
            region, format, dates, registration_deadline,
            status, badge, eligibility, team_size, prize_pool,
            themes, judging_criteria, official_url, fallback_url,
            verification_status, checked_date, description, matched_problem_ids
        ) VALUES (?, ?, ?, ?, ?, ?, 'India', ?, ?, ?, ?, 'Upcoming', 'Community Submitted', ?, '2 to 5 members', ?, ?, '[]', ?, ?, 'Community Submitted (Unverified)', ?, ?, '[]')
        ''', (
            new_id, name, organizer, location, city, state,
            region, format_type, dates, deadline or now_utc.strftime('%Y-%m-%dT23:59:59'),
            eligibility, prize_pool, json.dumps(themes),
            official_url, fallback_url, now_utc.strftime('%Y-%m-%d'), description
        ))
        conn.commit()
        conn.close()
        RESPONSE_CACHE.invalidate("hackathons:")

        self.write_json({"status": "success", "message": "Hackathon submitted and queued as Community Submitted (Unverified).", "id": new_id})


class HackathonReportHandler(BaseHandler):
    def post(self):
        body = self.get_json_body()
        hack_id = body.get('hackathon_id')
        issue_type = body.get('issue_type', 'link_broken')
        notes = body.get('notes', '')

        if not hack_id:
            self.write_json({"status": "error", "message": "hackathon_id is required"}, status=400)
            return

        conn = get_db()
        cursor = conn.cursor()

        if issue_type == 'registration_closed':
            cursor.execute("UPDATE hackathons SET status = 'Closed' WHERE id = ?", (hack_id,))
        else:
            cursor.execute("UPDATE hackathons SET verification_status = 'Under Review by Editors' WHERE id = ?", (hack_id,))

        conn.commit()
        conn.close()
        RESPONSE_CACHE.invalidate("hackathons:")

        self.write_json({
            "status": "success",
            "message": "Thank you for reporting. BuildersFrame editorial team has flagged this listing for review."
        })


class PersonalizationMatchHandler(BaseHandler):
    def post(self):
        body = self.get_json_body()
        current_user = self.get_current_user()

        student_profile = {
            "level": body.get("level") or (current_user["level"] if current_user else "Intermediate"),
            "skills": body.get("skills") if "skills" in body else (current_user["skills"] if current_user else []),
            "domains": body.get("domains") if "domains" in body else (current_user["domains"] if current_user else []),
            "location": body.get("location") or (current_user["location"] if current_user else "Tamil Nadu"),
            "team_size": body.get("team_size") or body.get("teamSize") or (current_user["team_size"] if current_user else 4)
        }

        effective_user_id = current_user["id"] if current_user else body.get("user_id", "student-local-session")

        conn = get_db()
        cursor = conn.cursor()

        # Persist updated profile back to SQLite when signed in and requested
        if current_user and body.get("save_profile", True):
            cursor.execute('''
                UPDATE users
                SET level = ?, skills = ?, domains = ?, location = ?, team_size = ?, updated_at = CURRENT_TIMESTAMP
                WHERE id = ?
            ''', (
                student_profile["level"],
                json.dumps(student_profile["skills"]),
                json.dumps(student_profile["domains"]),
                student_profile["location"],
                int(student_profile["team_size"]),
                current_user["id"]
            ))
            conn.commit()
            RESPONSE_CACHE.invalidate("builders:")

        # Load all active approved/published problems only
        cursor.execute(f"SELECT * FROM problems WHERE status = 'Active' AND {PUBLIC_APPROVED_SQL}")
        prob_rows = cursor.fetchall()

        # Load all hackathons
        cursor.execute("SELECT * FROM hackathons")
        hack_rows = cursor.fetchall()
        hackathons = []
        for h in hack_rows:
            hd = dict(h)
            hd['themes'] = json.loads(hd['themes']) if hd['themes'] else []
            hd['matched_problem_ids'] = json.loads(hd['matched_problem_ids']) if hd['matched_problem_ids'] else []
            hackathons.append(hd)

        # Load user's saved stack for stack-synergy scoring
        cursor.execute('''
            SELECT s.problem_id, s.stage, p.domain
            FROM user_stacks s
            JOIN problems p ON s.problem_id = p.id
            WHERE s.user_id = ?
        ''', (effective_user_id,))
        user_stack = [dict(sr) for sr in cursor.fetchall()]

        ranked_problems = []
        for pr in prob_rows:
            prob = dict(pr)
            prob['required_skills'] = json.loads(prob['required_skills']) if prob['required_skills'] else []
            prob['sources'] = json.loads(prob['sources']) if prob['sources'] else []
            prob['previous_prototypes'] = json.loads(prob['previous_prototypes']) if prob['previous_prototypes'] else []

            match_result = calculate_personalization_match(student_profile, prob, hackathons, user_stack=user_stack)
            prob['personalization'] = match_result
            ranked_problems.append(prob)

        # Sort descending by match score
        ranked_problems.sort(key=lambda x: x['personalization']['match_score'], reverse=True)

        # Filter recommended hackathons tailored to user's location
        user_loc = student_profile['location'].lower()
        matched_hackathons = []
        for h in hackathons:
            h_loc = f"{h.get('location', '')} {h.get('state', '')} {h.get('city', '')} {h.get('region', '')}".lower()
            is_loc_fit = any(loc_token in h_loc for loc_token in user_loc.split()) or h.get('region') in ['National', 'Global', 'Online']
            h_copy = dict(h)
            h_copy['location_match'] = is_loc_fit
            matched_hackathons.append(h_copy)

        matched_hackathons.sort(key=lambda x: (not x['location_match'], x['registration_deadline']))

        conn.close()

        self.write_json({
            "status": "success",
            "authenticated": bool(current_user),
            "student_profile": student_profile,
            "ranked_problems": ranked_problems,
            "matched_hackathons": matched_hackathons
        })


class AIAgentAnalyzeHandler(BaseHandler):
    def post(self):
        body = self.get_json_body()
        problem_id = body.get('problem_id')
        current_user = self.get_current_user()
        student_profile = body.get('student_profile') or current_user

        conn = get_db()
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM problems WHERE id = ? OR code = ?", (problem_id, problem_id))
        row = cursor.fetchone()
        conn.close()

        if not row:
            self.write_json({"status": "error", "message": "Problem not found"}, status=404)
            return

        prob = dict(row)
        prob['required_skills'] = json.loads(prob['required_skills']) if prob['required_skills'] else []
        prob['previous_prototypes'] = json.loads(prob['previous_prototypes']) if prob['previous_prototypes'] else []

        research_report = ProblemResearchAgent.run_deep_research(prob, student_profile=student_profile)
        self.write_json({"status": "success", "research_report": research_report})


class AIAgentChatHandler(BaseHandler):
    def post(self):
        body = self.get_json_body()
        problem_id = body.get('problem_id')
        user_message = body.get('message', '').strip()
        current_user = self.get_current_user()
        student_profile = body.get('student_profile') or current_user

        if not user_message:
            self.write_json({"status": "error", "message": "Message is required"}, status=400)
            return

        conn = get_db()
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM problems WHERE id = ? OR code = ?", (problem_id, problem_id))
        row = cursor.fetchone()
        conn.close()

        if not row:
            self.write_json({"status": "error", "message": "Problem not found"}, status=404)
            return

        prob = dict(row)
        response_text = ProblemResearchAgent.answer_problem_query(prob, user_message, student_profile=student_profile)

        self.write_json({
            "status": "success",
            "problem_id": problem_id,
            "user_message": user_message,
            "agent_response": response_text,
            "timestamp": datetime.now(timezone.utc).strftime("%I:%M %p")
        })


class UserStackHandler(BaseHandler):
    def _resolve_user_id(self, fallback_arg='student-local-session'):
        # Never trust a client-supplied user_id: only the authenticated session decides whose stack this is.
        user = self.get_current_user()
        return user['id'] if user else 'student-local-session'

    def get(self):
        user_id = self._resolve_user_id()
        conn = get_db()
        cursor = conn.cursor()

        cursor.execute('''
        SELECT s.*, p.title, p.code, p.organization, p.domain, p.category, p.difficulty, p.builders_rating
        FROM user_stacks s
        JOIN problems p ON s.problem_id = p.id
        WHERE s.user_id = ?
        ORDER BY s.updated_at DESC
        ''', (user_id,))

        rows = cursor.fetchall()
        stack_items = []
        for r in rows:
            d = dict(r)
            d['tags'] = json.loads(d['tags']) if d['tags'] else []
            d['checklist'] = json.loads(d['checklist']) if d['checklist'] else {
                "evidence_checked": False,
                "affected_group_defined": False,
                "scope_36h_verified": False,
                "tech_stack_chosen": False,
                "repo_created": False
            }
            stack_items.append(d)

        conn.close()
        self.write_json({"status": "success", "stack": stack_items})

    def post(self):
        body = self.get_json_body()
        user_id = self._resolve_user_id()
        problem_id = str(body.get('problem_id') or '').strip()[:80]
        stage = str(body.get('stage') or 'exploring').strip().lower()
        notes = str(body.get('notes') or '').strip()[:4000]
        raw_tags = body.get('tags', [])
        tags = [str(t).strip()[:40] for t in raw_tags if str(t).strip()][:12] if isinstance(raw_tags, list) else []
        target_hackathon_id = str(body.get('target_hackathon_id') or '').strip()[:80]
        raw_checklist = body.get('checklist')
        allowed_checks = (
            "evidence_checked",
            "affected_group_defined",
            "scope_36h_verified",
            "tech_stack_chosen",
            "repo_created",
        )
        checklist = {
            k: bool(raw_checklist.get(k, False)) if isinstance(raw_checklist, dict) else False
            for k in allowed_checks
        }

        if not problem_id:
            self.write_json({"status": "error", "message": "problem_id is required"}, status=400)
            return
        if stage not in ('exploring', 'validating', 'building', 'accomplished'):
            self.write_json({"status": "error", "message": "Invalid stack stage"}, status=400)
            return

        has_notes = 'notes' in body
        has_tags = 'tags' in body
        has_target = 'target_hackathon_id' in body
        has_checklist = 'checklist' in body

        conn = get_db()
        cursor = conn.cursor()

        cursor.execute('''
        INSERT INTO user_stacks (user_id, problem_id, stage, notes, tags, target_hackathon_id, checklist, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(user_id, problem_id) DO UPDATE SET
            stage = excluded.stage,
            notes = CASE WHEN ? THEN excluded.notes ELSE user_stacks.notes END,
            tags = CASE WHEN ? THEN excluded.tags ELSE user_stacks.tags END,
            target_hackathon_id = CASE WHEN ? THEN excluded.target_hackathon_id ELSE user_stacks.target_hackathon_id END,
            checklist = CASE WHEN ? THEN excluded.checklist ELSE user_stacks.checklist END,
            updated_at = CURRENT_TIMESTAMP
        ''', (
            user_id,
            problem_id,
            stage,
            notes,
            json.dumps(tags),
            target_hackathon_id,
            json.dumps(checklist),
            1 if has_notes else 0,
            1 if has_tags else 0,
            1 if has_target else 0,
            1 if has_checklist else 0,
        ))

        conn.commit()
        conn.close()
        RESPONSE_CACHE.invalidate("builders:")

        cur_user = self.get_current_user()
        fb_uid = (cur_user.get('firebase_uid') or cur_user.get('id')) if cur_user else user_id
        fb_sync_user_stack(fb_uid, problem_id, stage, notes=notes, tags=tags, target_hackathon_id=target_hackathon_id, checklist=checklist)

        self.write_json({"status": "success", "message": f"Updated stack for {problem_id} to stage '{stage}'"})

    def delete(self):
        user_id = self._resolve_user_id(self.get_argument('user_id', 'student-local-session'))
        problem_id = self.get_argument('problem_id', '')

        if not problem_id:
            self.write_json({"status": "error", "message": "problem_id is required"}, status=400)
            return

        conn = get_db()
        cursor = conn.cursor()
        cursor.execute("DELETE FROM user_stacks WHERE user_id = ? AND problem_id = ?", (user_id, problem_id))
        conn.commit()
        conn.close()
        RESPONSE_CACHE.invalidate("builders:")

        cur_user = self.get_current_user()
        fb_uid = (cur_user.get('firebase_uid') or cur_user.get('id')) if cur_user else user_id
        fb_delete_user_stack(fb_uid, problem_id)

        self.write_json({"status": "success", "message": f"Removed {problem_id} from stack"})


class CommunityHandler(BaseHandler):
    def get(self, problem_id):
        conn = get_db()
        cursor = conn.cursor()

        cursor.execute('''
        SELECT * FROM community_messages
        WHERE problem_id = ?
        ORDER BY is_verified_hint DESC, upvotes DESC, created_at ASC
        ''', (problem_id,))

        rows = cursor.fetchall()
        messages = [dict(r) for r in rows]

        conn.close()
        self.write_json({"status": "success", "problem_id": problem_id, "messages": messages})

    def post(self, problem_id):
        if not self.check_rate_limit(
            "write",
            WRITE_RATE_LIMIT_MAX,
            WRITE_RATE_LIMIT_WINDOW_SECONDS,
            "Too many community posts from your network. Please wait a minute and try again.",
        ):
            return
        body = self.get_json_body()
        author_name = body.get('author_name', 'Student Builder').strip()
        author_college = body.get('author_college', 'KPRIET').strip()
        author_level = body.get('author_level', 'Intermediate')
        message_type = body.get('message_type', 'discussion')
        content = body.get('content', '').strip()

        if not content:
            self.write_json({"status": "error", "message": "Message content cannot be empty"}, status=400)
            return

        conn = get_db()
        cursor = conn.cursor()
        cursor.execute('''
        INSERT INTO community_messages (
            problem_id, author_name, author_college, author_level,
            message_type, content, upvotes, is_verified_hint
        ) VALUES (?, ?, ?, ?, ?, ?, 0, 0)
        ''', (
            problem_id, author_name, author_college, author_level,
            message_type, content
        ))
        conn.commit()
        msg_id = cursor.lastrowid
        conn.close()
        RESPONSE_CACHE.invalidate("builders:")

        cur_user = self.get_current_user()
        fb_sync_community_message(problem_id, msg_id, {
            "author_uid": (cur_user.get('firebase_uid') or cur_user.get('id')) if cur_user else "guest",
            "author_name": author_name,
            "author_college": author_college,
            "author_level": author_level,
            "message_type": message_type,
            "content": content,
            "upvotes": 0,
        })

        self.write_json({
            "status": "success",
            "message_id": msg_id,
            "created_at": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
        })


class CommunityUpvoteHandler(BaseHandler):
    def post(self):
        if not self.check_rate_limit(
            "write",
            WRITE_RATE_LIMIT_MAX,
            WRITE_RATE_LIMIT_WINDOW_SECONDS,
            "Too many upvote requests from your network. Please wait a minute and try again.",
        ):
            return
        body = self.get_json_body()
        msg_id = body.get('message_id')
        if not msg_id:
            self.write_json({"status": "error", "message": "message_id required"}, status=400)
            return

        conn = get_db()
        cursor = conn.cursor()
        cursor.execute("UPDATE community_messages SET upvotes = upvotes + 1 WHERE id = ?", (msg_id,))
        conn.commit()
        cursor.execute("SELECT upvotes FROM community_messages WHERE id = ?", (msg_id,))
        row = cursor.fetchone()
        conn.close()
        if not row:
            self.write_json({"status": "error", "message": "Message not found"}, status=404)
            return

        self.write_json({"status": "success", "message_id": msg_id, "new_upvotes": row['upvotes']})


class CollaborationHandler(BaseHandler):
    def get(self):
        problem_id = self.get_argument('problem_id', '').strip()
        hackathon_id = self.get_argument('hackathon_id', '').strip()

        conn = get_db()
        cursor = conn.cursor()

        sql = "SELECT * FROM collaboration_posts WHERE 1=1"
        params = []

        if problem_id:
            sql += " AND problem_id = ?"
            params.append(problem_id)

        if hackathon_id:
            sql += " AND hackathon_id = ?"
            params.append(hackathon_id)

        sql += " ORDER BY created_at DESC"
        cursor.execute(sql, params)
        rows = cursor.fetchall()

        posts = []
        for r in rows:
            d = dict(r)
            d['looking_for_skills'] = json.loads(d['looking_for_skills']) if d['looking_for_skills'] else []
            d['status'] = (d.get('status') or 'open').lower()
            posts.append(d)

        conn.close()
        self.write_json({"status": "success", "count": len(posts), "collaboration_posts": posts})

    def post(self):
        if not self.check_rate_limit(
            "write",
            WRITE_RATE_LIMIT_MAX,
            WRITE_RATE_LIMIT_WINDOW_SECONDS,
            "Too many team collaboration posts from your network. Please wait a minute and try again.",
        ):
            return
        body = self.get_json_body()
        team_name = _strip_plain_text(body.get('team_name', ''), 120)
        lead_name = _strip_plain_text(body.get('lead_name', ''), 120)
        lead_college = _strip_plain_text(body.get('lead_college', 'KPRIET'), 160) or 'KPRIET'
        lead_level = _strip_plain_text(body.get('lead_level', 'Intermediate'), 40) or 'Intermediate'
        problem_id = str(body.get('problem_id', '') or '').strip()[:80]
        problem_title = _strip_plain_text(body.get('problem_title', ''), 200)
        hackathon_id = str(body.get('hackathon_id', '') or '').strip()[:80]
        hackathon_name = _strip_plain_text(body.get('hackathon_name', ''), 160)
        raw_skills = body.get('looking_for_skills', [])
        looking_for_skills = [_strip_plain_text(s, 48) for s in raw_skills if _strip_plain_text(s, 48)][:12] if isinstance(raw_skills, list) else []
        try:
            current_members = max(1, min(6, int(body.get('current_members', 1))))
        except (TypeError, ValueError):
            current_members = 1
        try:
            max_members = max(current_members, min(6, int(body.get('max_members', 6))))
        except (TypeError, ValueError):
            max_members = 6
        description = _strip_plain_text(body.get('description', ''), 1000)
        contact_handle = _strip_plain_text(body.get('contact_handle', ''), 160)

        if not team_name or not lead_name or not description:
            self.write_json({"status": "error", "message": "Required fields missing"}, status=400)
            return

        conn = get_db()
        cursor = conn.cursor()
        cursor.execute('''
        INSERT INTO collaboration_posts (
            problem_id, problem_title, hackathon_id, hackathon_name,
            team_name, lead_name, lead_college, lead_level,
            looking_for_skills, current_members, max_members,
            description, contact_handle
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ''', (
            problem_id, problem_title, hackathon_id, hackathon_name,
            team_name, lead_name, lead_college, lead_level,
            json.dumps(looking_for_skills), current_members, max_members,
            description, contact_handle
        ))
        conn.commit()
        post_id = cursor.lastrowid
        conn.close()
        RESPONSE_CACHE.invalidate("builders:")

        cur_user = self.get_current_user()
        fb_sync_collaboration_post(post_id, {
            "author_uid": (cur_user.get('firebase_uid') or cur_user.get('id')) if cur_user else "guest",
            "problem_id": problem_id,
            "problem_title": problem_title,
            "hackathon_id": hackathon_id,
            "hackathon_name": hackathon_name,
            "team_name": team_name,
            "lead_name": lead_name,
            "lead_college": lead_college,
            "lead_level": lead_level,
            "looking_for_skills": looking_for_skills,
            "current_members": current_members,
            "max_members": max_members,
            "description": description,
            "contact_handle": contact_handle,
        })

        self.write_json({"status": "success", "post_id": post_id, "message": "Team posting created successfully!"})

    def patch(self):
        if not self.check_rate_limit(
            "write",
            WRITE_RATE_LIMIT_MAX,
            WRITE_RATE_LIMIT_WINDOW_SECONDS,
            "Too many team updates from your network. Please wait a minute and try again.",
        ):
            return
        body = self.get_json_body()
        post_id = body.get('post_id')
        new_status = (body.get('status') or 'closed').strip().lower()
        if not post_id or new_status not in ('open', 'closed'):
            self.write_json({"status": "error", "message": "Valid post_id and status ('open' or 'closed') required"}, status=400)
            return
        conn = get_db()
        cursor = conn.cursor()
        cursor.execute("UPDATE collaboration_posts SET status = ? WHERE id = ?", (new_status, post_id))
        if cursor.rowcount == 0:
            conn.close()
            self.write_json({"status": "error", "message": "Team post not found"}, status=404)
            return
        conn.commit()
        conn.close()
        RESPONSE_CACHE.invalidate("builders:")
        self.write_json({"status": "success", "post_id": post_id, "post_status": new_status})


class ProjectBriefExportHandler(BaseHandler):
    def post(self):
        body = self.get_json_body()
        problem_id = body.get('problem_id')
        export_format = (body.get('format') or 'brief').strip().lower()
        team_name = body.get('team_name', 'Student Builders Team')
        members = body.get('members', ['Team Member 1', 'Team Member 2'])
        solution_direction = body.get('solution_direction', '')
        assumptions = body.get('assumptions', [])
        stack_notes = (body.get('notes') or '').strip()
        target_hackathon = (body.get('target_hackathon_name') or '').strip()
        success_metric = body.get('success_metric', 'Working on-device demonstration tested on 20 field samples within 36 hours.')

        conn = get_db()
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM problems WHERE id = ? OR code = ?", (problem_id, problem_id))
        row = cursor.fetchone()
        conn.close()

        if not row:
            self.write_json({"status": "error", "message": "Problem not found"}, status=404)
            return

        prob = dict(row)
        req_skills = json.loads(prob['required_skills']) if prob.get('required_skills') else []
        gen_time = datetime.now(timezone.utc).strftime("%B %d, %Y")

        if export_format == 'pitch_deck':
            assumptions_md = "\n".join(f"- {a}" for a in assumptions) if assumptions else "- Validate core user workflow on 15–20 real samples before final demo."
            notes_block = f"\n- **Team Sprint Notes**: {stack_notes}" if stack_notes else ""
            hack_line = target_hackathon if target_hackathon else "Smart India Hackathon / Collegiate Hackathon"
            md = f"""# 6-SLIDE PITCH DECK OUTLINE — {prob['code']}
**Generated**: {gen_time} | **Target Event**: {hack_line} | **Team**: {team_name}

---

## Slide 1: Problem Statement & Affected Users
- **Challenge Code**: `{prob['code']}` — {prob['title']}
- **Originating Body**: {prob['organization']} ({prob['domain']})
- **Who Faces This**: {prob['affected_group']}
- **Core Bottleneck**: {prob['summary']}

## Slide 2: Proposed Solution & Differentiation
- **Direction (Template-Guided)**: {solution_direction if solution_direction else prob['sample_solution_direction']}
- **Key Scoping Focus**: {prob['hints'] or 'Build one complete end-to-end user flow first.'}{notes_block}

## Slide 3: Technical Architecture & Stack
- **Track**: {prob['category']} | **Capability Level**: {prob['difficulty']}
- **Core Technologies**: {', '.join(req_skills) if req_skills else 'Python, FastAPI, Web UI'}
- **Diagram Prompt**: Input / Sensor Layer → Processing / Model Pipeline → Actionable Dashboard & Alerts

## Slide 4: Feasibility, Constraints & Risk Mitigation
- **Stated Constraints**: {prob['constraints'] or 'Standard hackathon rules and offline resilience.'}
- **Assumptions to Validate**:
{assumptions_md}
- **Curated Feasibility Estimate**: {prob['builders_rating']}/10 (Evidence: {prob['evidence_strength']})

## Slide 5: Impact, Metrics & 36-Hour Demo Plan
- **Measurable Success Target**: {success_metric}
- **Live Judge Demo**: Show real data input → automated output → measurable time/cost/accuracy gain.

## Slide 6: Team Roles & Attributed References
- **Team ({team_name})**: {', '.join(members)}
- **Source References**: {prob['sources']} (Checked: {prob['checked_date']})
"""
            self.write_json({
                "status": "success",
                "format": "pitch_deck",
                "markdown": md,
                "filename": f"BuildersFrame_PitchDeck_{prob['code']}.md"
            })
            return

        md = f"""# BUILDERSFRAME PROJECT BRIEF
**Document Generated**: {gen_time}
**Target Initiative**: {target_hackathon if target_hackathon else 'Collegiate & Smart India Hackathon Build Plan'}

---

## 1. Executive Summary
- **Problem Code & Title**: {prob['code']} - {prob['title']}
- **Originating Organization**: {prob['organization']}
- **Domain**: {prob['domain']} | **Category**: {prob['category']}
- **Curated Feasibility Note**: {prob['builders_rating']}/10 | **Evidence Level**: {prob['evidence_strength']}

## 2. Who is Affected & Problem Context
**Target Group**:
{prob['affected_group']}

**Context & Core Bottleneck**:
{prob['context']}

**Stated Operational Constraints**:
{prob['constraints']}

## 3. Team & Ownership
- **Project Team Name**: {team_name}
- **Members & Roles**: {', '.join(members)}

## 4. Suggested Starting Direction (Template-Guided)
{solution_direction if solution_direction else prob['sample_solution_direction']}
{f"{chr(10)}**Team Sprint Notes**: {stack_notes}" if stack_notes else ""}

## 5. Draft Assumptions to Validate Before Building
"""
        for i, asm in enumerate(assumptions, 1):
            md += f"{i}. {asm}\n"

        md += f"""
## 6. Success Metrics for First Prototype
{success_metric}

## 7. Source Reference & Check Date
- Listed Sources: {prob['sources']}
- Record Last Checked: {prob['checked_date']}
- *BuildersFrame is an independent directory. Source references, curated notes, and suggested starting directions remain strictly separated.*
"""
        self.write_json({
            "status": "success",
            "format": "brief",
            "markdown": md,
            "filename": f"BuildersFrame_Brief_{prob['code']}.md"
        })


class FetchLogsHandler(BaseHandler):
    def get(self):
        if not self.require_reviewer():
            return
        conn = get_db()
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM fetch_logs ORDER BY timestamp DESC LIMIT 20")
        rows = cursor.fetchall()
        logs = [dict(r) for r in rows]
        conn.close()
        self.write_json({"status": "success", "logs": logs})


class LoginPageHandler(BaseHandler):
    def get(self):
        self.set_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        login_path = os.path.join(STATIC_DIR, 'login.html')
        if os.path.exists(login_path):
            self.set_header("Content-Type", "text/html; charset=utf-8")
            with open(login_path, 'r', encoding='utf-8') as f:
                self.write(f.read())
        else:
            self.set_status(404)
            self.write("Login page not found")


class SubmitPageHandler(BaseHandler):
    def get(self):
        self.set_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        submit_path = os.path.join(STATIC_DIR, 'submit.html')
        if os.path.exists(submit_path):
            self.set_header("Content-Type", "text/html; charset=utf-8")
            with open(submit_path, 'r', encoding='utf-8') as f:
                self.write(f.read())
        else:
            self.set_status(404)
            self.write("Submission page not found")


class ReviewPageHandler(BaseHandler):
    def get(self):
        self.set_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        user = self.get_current_user()
        if not user:
            self.redirect("/login?next=/review")
            return
        if not user.get('is_developer'):
            self.set_status(403)
            self.set_header("Content-Type", "text/html; charset=utf-8")
            self.write("""<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Reviewer Access Required — BuildersFrame</title>
<link rel="stylesheet" href="/style.css?v=20261214v4"></head>
<body><main style="max-width:560px; margin:4rem auto; padding:2rem; background:#fff; border:1px solid rgba(22,36,27,0.2); border-radius:16px;">
<p class="hero-eyebrow">Protected Admin Area</p>
<h1 style="font-size:1.55rem; margin-bottom:0.65rem;">Authorized Reviewer Access Required</h1>
<p style="color:#2B3A2F; margin-bottom:1.25rem;">You are currently signed in with a standard student account. Sign in with an authorized reviewer account (<code>dev@buildersframe.local</code>) to access pending problem moderation.</p>
<div style="display:flex; gap:0.75rem; flex-wrap:wrap;">
<a href="/login?next=/review" class="btn btn-primary">Switch to Reviewer Account →</a>
<a href="/" class="btn btn-outline">← Return to Home</a>
</div></main></body></html>""")
            return

        review_path = os.path.join(STATIC_DIR, 'review.html')
        if os.path.exists(review_path):
            self.set_header("Content-Type", "text/html; charset=utf-8")
            with open(review_path, 'r', encoding='utf-8') as f:
                self.write(f.read())
        else:
            self.set_status(404)
            self.write("Review page not found")


class AuthConfigHandler(BaseHandler):
    """Public, non-secret login-page capabilities: which verification delivery mode is active."""
    def get(self):
        load_dotenv_if_present()
        ready = is_smtp_ready()
        self.write_json({"status": "success", "smtp_ready": bool(ready), "dev_otp_console": bool(dev_otp_enabled() and not ready),
                         "otp_available": bool(ready or dev_otp_enabled())})


class AuthRegisterHandler(BaseHandler):
    def post(self):
        if not self.check_rate_limit(
            "auth",
            AUTH_RATE_LIMIT_MAX,
            AUTH_RATE_LIMIT_WINDOW_SECONDS,
            "Too many registration attempts from your network. Please wait a minute and try again.",
        ):
            return
        body = self.get_json_body()
        full_name = (body.get('full_name') or '').strip()[:120]
        email = (body.get('email') or '').strip().lower()[:160]
        password = body.get('password') or ''
        college = (body.get('college') or '').strip()[:160]
        level = (body.get('level') or 'Intermediate').strip().capitalize()
        skills = body.get('skills') or ['Python', 'React']
        domains = body.get('domains') or ['Smart Agriculture', 'Smart Mobility & Transport']
        location = (body.get('location') or 'Coimbatore, Tamil Nadu').strip()[:120]
        try:
            team_size = max(1, min(6, int(body.get('team_size') or 4)))
        except (TypeError, ValueError):
            team_size = 4

        if not full_name or not email or not EMAIL_REGEX.match(email):
            self.write_json({"status": "error", "message": "Valid full name and email are required"}, status=400)
            return
        if len(password) < 6:
            self.write_json({"status": "error", "message": "Password must be at least 6 characters"}, status=400)
            return
        if level not in ('Beginner', 'Intermediate', 'Advanced'):
            level = 'Intermediate'

        user_id = f"user-{secrets.token_hex(8)}"
        pw_hash = hash_password(password)

        conn = get_db()
        cursor = conn.cursor()
        cursor.execute("SELECT id, email_verified FROM users WHERE email = ?", (email,))
        existing = cursor.fetchone()
        created_new = False
        if existing:
            if existing['email_verified'] == 1:
                conn.close()
                self.write_json({"status": "error", "message": "An account with this email already exists. Please use Sign In."}, status=409)
                return
            # Resume incomplete unverified registration seamlessly
            user_id = existing['id']
            cursor.execute('''
                UPDATE users
                SET full_name = ?, password_hash = ?, college = ?, level = ?, skills = ?, domains = ?, location = ?, team_size = ?, updated_at = CURRENT_TIMESTAMP
                WHERE id = ?
            ''', (
                full_name, pw_hash, college, level,
                json.dumps(skills), json.dumps(domains), location, team_size, user_id
            ))
            conn.commit()
        else:
            created_new = True
            cursor.execute('''
                INSERT INTO users (id, full_name, email, password_hash, college, level, skills, domains, location, team_size, email_verified, is_developer)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0)
            ''', (
                user_id, full_name, email, pw_hash, college, level,
                json.dumps(skills), json.dumps(domains), location, team_size
            ))
            conn.commit()
        conn.close()
        RESPONSE_CACHE.invalidate("builders:")

        otp_delivery = _issue_and_send_otp(email, purpose='register')
        if otp_delivery.get('delivery_mode') == 'smtp_error':
            if created_new:
                conn = get_db()
                conn.execute("DELETE FROM users WHERE id = ?", (user_id,))
                conn.commit()
                conn.close()
            self.write_json({
                "status": "error",
                "message": otp_delivery.get('error') or "Unable to send verification OTP email via configured SMTP."
            }, status=502)
            return

        self.write_json({
            "status": "otp_required",
            "otp_required": True,
            "authenticated": False,
            "purpose": "register",
            "email": email,
            "message": f"Account created! Enter the 6-digit OTP sent to {email} to continue.",
            **otp_delivery
        })


class AuthLoginHandler(BaseHandler):
    def post(self):
        if not self.check_rate_limit(
            "auth",
            AUTH_RATE_LIMIT_MAX,
            AUTH_RATE_LIMIT_WINDOW_SECONDS,
            "Too many login attempts from your network. Please wait a minute and try again.",
        ):
            return
        body = self.get_json_body()
        email = (body.get('email') or '').strip().lower()
        password = body.get('password') or ''

        if not email or not password:
            self.write_json({"status": "error", "message": "Email and password are required"}, status=400)
            return

        conn = get_db()
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM users WHERE email = ?", (email,))
        row = cursor.fetchone()
        conn.close()

        if not row or not verify_password(password, row['password_hash']):
            self.write_json({"status": "error", "message": "Invalid email or password"}, status=401)
            return

        purpose = 'register' if row['email_verified'] == 0 else 'login'
        otp_delivery = _issue_and_send_otp(email, purpose=purpose)
        if otp_delivery.get('delivery_mode') == 'smtp_error':
            self.write_json({
                "status": "error",
                "message": otp_delivery.get('error') or "Password verified, but OTP email delivery failed via SMTP."
            }, status=502)
            return

        prompt_msg = (
            f"Your email is not verified yet. Enter the 6-digit OTP sent to {email} to activate your account."
            if purpose == 'register'
            else f"Password verified. Enter the 6-digit login OTP sent to {email} to continue."
        )
        self.write_json({
            "status": "otp_required",
            "otp_required": True,
            "authenticated": False,
            "purpose": purpose,
            "email": email,
            "message": prompt_msg,
            **otp_delivery
        })


class AuthSendOTPHandler(BaseHandler):
    def post(self):
        if not self.check_rate_limit(
            "auth",
            AUTH_RATE_LIMIT_MAX,
            AUTH_RATE_LIMIT_WINDOW_SECONDS,
            "Too many OTP requests from your network. Please wait a minute and try again.",
        ):
            return
        body = self.get_json_body()
        email = (body.get('email') or '').strip().lower()[:160]
        purpose = (body.get('purpose') or 'login').strip().lower()
        if purpose not in ('login', 'register'):
            purpose = 'login'

        if not email or not EMAIL_REGEX.match(email):
            self.write_json({"status": "error", "message": "Please enter a valid email address"}, status=400)
            return

        conn = get_db()
        cursor = conn.cursor()
        cursor.execute("SELECT id, email_verified FROM users WHERE email = ?", (email,))
        row = cursor.fetchone()
        conn.close()

        if not row:
            self.write_json({
                "status": "error",
                "code": "account_not_found",
                "message": "No account found with this email. Switch to Create Account to sign up with OTP."
            }, status=404)
            return

        effective_purpose = 'register' if row['email_verified'] == 0 else purpose
        otp_delivery = _issue_and_send_otp(email, purpose=effective_purpose)
        if otp_delivery.get('delivery_mode') == 'smtp_error':
            self.write_json({
                "status": "error",
                "message": otp_delivery.get('error') or "Unable to send OTP email via configured SMTP."
            }, status=502)
            return

        self.write_json({
            "status": "otp_required",
            "otp_required": True,
            "authenticated": False,
            "purpose": effective_purpose,
            "email": email,
            "message": f"A 6-digit OTP has been sent to {email}. Enter it below to continue.",
            **otp_delivery
        })


_OTP_FAIL_LOG = {}
_OTP_FAIL_MAX = 10
_OTP_FAIL_WINDOW = 15 * 60


def _otp_email_allowed(email):
    now = time.monotonic()
    with _RATE_LIMIT_LOCK:
        recent = [t for t in _OTP_FAIL_LOG.get(email, []) if now - t < _OTP_FAIL_WINDOW]
        _OTP_FAIL_LOG[email] = recent
        return len(recent) < _OTP_FAIL_MAX


def _otp_email_record_failure(email):
    with _RATE_LIMIT_LOCK:
        _OTP_FAIL_LOG.setdefault(email, []).append(time.monotonic())


class AuthVerifyOTPHandler(BaseHandler):
    def post(self):
        if not self.check_rate_limit(
            "auth",
            AUTH_RATE_LIMIT_MAX,
            AUTH_RATE_LIMIT_WINDOW_SECONDS,
            "Too many OTP verification attempts from your network. Please wait a minute and try again.",
        ):
            return
        body = self.get_json_body()
        email = (body.get('email') or '').strip().lower()[:160]
        code = (body.get('code') or '').strip()
        purpose = (body.get('purpose') or 'register').strip().lower()
        if purpose not in ('login', 'register'):
            purpose = 'register'

        if email and not _otp_email_allowed(email):
            self.write_json({"status": "error", "message": "Too many incorrect codes for this account. Try again in 15 minutes."}, status=429)
            return
        if not email or not code or len(code) != 6 or not code.isdigit():
            self.write_json({"status": "error", "message": "Enter the valid 6-digit numeric OTP code"}, status=400)
            return

        conn = get_db()
        cursor = conn.cursor()
        cursor.execute('''
            SELECT * FROM otp_codes
            WHERE email = ? AND purpose = ? AND consumed = 0
            ORDER BY id DESC LIMIT 1
        ''', (email, purpose))
        otp_row = cursor.fetchone()

        if not otp_row:
            conn.close()
            self.write_json({"status": "error", "message": "No active OTP found. Request a new code."}, status=400)
            return

        now_iso = datetime.now(timezone.utc).replace(tzinfo=None).isoformat()
        if otp_row['expires_at'] < now_iso:
            cursor.execute("UPDATE otp_codes SET consumed = 1 WHERE id = ?", (otp_row['id'],))
            conn.commit()
            conn.close()
            self.write_json({"status": "error", "message": "OTP expired. Please request a fresh code."}, status=400)
            return

        if otp_row['attempts'] >= 5:
            cursor.execute("UPDATE otp_codes SET consumed = 1 WHERE id = ?", (otp_row['id'],))
            conn.commit()
            conn.close()
            self.write_json({"status": "error", "message": "Too many incorrect OTP attempts. Request a new code."}, status=429)
            return

        if not verify_password(code, otp_row['code_hash']):
            _otp_email_record_failure(email)
            cursor.execute("UPDATE otp_codes SET attempts = attempts + 1 WHERE id = ?", (otp_row['id'],))
            conn.commit()
            conn.close()
            self.write_json({"status": "error", "message": "Incorrect OTP code. Please try again."}, status=401)
            return

        cursor.execute("UPDATE otp_codes SET consumed = 1 WHERE id = ?", (otp_row['id'],))
        cursor.execute("UPDATE users SET email_verified = 1, updated_at = CURRENT_TIMESTAMP WHERE email = ?", (email,))
        conn.commit()
        cursor.execute("SELECT * FROM users WHERE email = ?", (email,))
        user_row = cursor.fetchone()
        conn.close()
        RESPONSE_CACHE.invalidate("builders:")

        if not user_row:
            self.write_json({"status": "error", "message": "Account not found"}, status=404)
            return

        user = serialize_user(user_row)
        self.create_session_cookie(user['id'])
        self.write_json({
            "status": "success",
            "authenticated": True,
            "message": "OTP verified! Entering BuildersFrame workspace...",
            "user": user
        })


class AuthDemoLoginHandler(BaseHandler):
    """Sign in strictly to the seeded non-privileged demo student profile (builder@kpriet.ac.in)."""
    def post(self):
        conn = get_db()
        cursor = conn.cursor()
        cursor.execute(
            "SELECT * FROM users WHERE id = 'user-demo-builder' AND email = 'builder@kpriet.ac.in' AND is_developer = 0"
        )
        row = cursor.fetchone()
        conn.close()
        if not row:
            self.write_json({"status": "error", "message": "Demo account is not available."}, status=404)
            return

        user = serialize_user(row)
        self.create_session_cookie(user['id'])
        self.write_json({
            "status": "success",
            "authenticated": True,
            "message": "Signed in with Demo Student account! Entering workspace...",
            "user": user,
        })


class AuthLogoutHandler(BaseHandler):
    def post(self):
        token = self.get_session_token()
        if token:
            conn = get_db()
            conn.execute("DELETE FROM user_sessions WHERE token = ?", (token,))
            conn.commit()
            conn.close()
        self.clear_cookie(SESSION_COOKIE_NAME, path="/")
        self.write_json({"status": "success", "authenticated": False})


class AuthMeHandler(BaseHandler):
    def get(self):
        user = self.get_current_user()
        self.write_json({
            "status": "success",
            "authenticated": bool(user),
            "user": user
        })


class AuthProfileHandler(BaseHandler):
    def _update_profile(self):
        user = self.get_current_user()
        if not user:
            self.write_json({"status": "error", "message": "Sign in required to save profile"}, status=401)
            return

        body = self.get_json_body()
        full_name = (body.get('full_name') or user['full_name']).strip()[:120]
        college = (body.get('college') if 'college' in body else user.get('college', '')).strip()[:160]
        level = (body.get('level') or user.get('level', 'Intermediate')).strip().capitalize()
        if level not in ('Beginner', 'Intermediate', 'Advanced'):
            level = 'Intermediate'
        skills = body.get('skills') if 'skills' in body else user.get('skills', [])
        domains = body.get('domains') if 'domains' in body else user.get('domains', [])
        location = (body.get('location') or user.get('location', 'Coimbatore, Tamil Nadu')).strip()[:120]
        try:
            team_size = max(1, min(6, int(body.get('team_size') or body.get('teamSize') or user.get('team_size', 4))))
        except (TypeError, ValueError):
            team_size = 4
        bio = (body.get('bio') if 'bio' in body else user.get('bio', '') or '').strip()[:240]
        github_url = (body.get('github_url') if 'github_url' in body else user.get('github_url', '') or '').strip()[:240]
        if github_url and not _is_valid_http_url(github_url):
            self.write_json({"status": "error", "message": "Portfolio / GitHub URL must start with http:// or https://"}, status=400)
            return
        availability_status = (body.get('availability_status') or user.get('availability_status', 'Looking for Team')).strip()
        if availability_status not in ('Looking for Team', 'Leading a Team', 'Open to Mentoring', 'Building Solo'):
            availability_status = 'Looking for Team'
        show_in_directory = 1 if body.get('show_in_directory', user.get('show_in_directory', True)) else 0
        photo_url = (body.get('photo_url') if 'photo_url' in body else user.get('photo_url', '') or '').strip()[:500]
        if photo_url and not _is_valid_http_url(photo_url):
            self.write_json({"status": "error", "message": "Profile photo URL must start with http:// or https://"}, status=400)
            return

        conn = get_db()
        cursor = conn.cursor()
        cursor.execute('''
            UPDATE users
            SET full_name = ?, college = ?, level = ?, skills = ?, domains = ?, location = ?, team_size = ?,
                bio = ?, github_url = ?, availability_status = ?, show_in_directory = ?, photo_url = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
        ''', (
            full_name, college, level, json.dumps(skills), json.dumps(domains), location, team_size,
            bio, github_url, availability_status, show_in_directory, photo_url, user['id']
        ))
        conn.commit()
        cursor.execute("SELECT * FROM users WHERE id = ?", (user['id'],))
        updated_user = serialize_user(cursor.fetchone())
        conn.close()
        RESPONSE_CACHE.invalidate("builders:")

        fb_sync_user_profile(updated_user)

        self.write_json({"status": "success", "user": updated_user})

    def put(self):
        self._update_profile()

    def post(self):
        self._update_profile()


class StudentBuildersSpotlightHandler(BaseHandler):
    """Public opt-in student builder directory & active squad visibility feed (never exposes emails)."""

    def get(self):
        self._cache_checked = True
        cached = RESPONSE_CACHE.get("builders:spotlight")
        if cached is not None:
            self._cache_hit = True
            self.set_header("X-Cache", "HIT")
            self.write_raw_json(cached)
            return

        conn = get_db()
        cursor = conn.cursor()

        cursor.execute('''
            SELECT u.id, u.full_name, u.college, u.level, u.skills, u.domains, u.location,
                   u.team_size, u.bio, u.github_url, u.availability_status,
                   COUNT(s.problem_id) AS stacked_count,
                   MAX(s.stage) AS active_stage
            FROM users u
            LEFT JOIN user_stacks s ON s.user_id = u.id
            WHERE COALESCE(u.is_developer, 0) = 0
              AND COALESCE(u.show_in_directory, 1) = 1
              AND COALESCE(u.email_verified, 1) = 1
            GROUP BY u.id
            ORDER BY stacked_count DESC, u.updated_at DESC
            LIMIT 12
        ''')
        builders = []
        seen_names = set()
        for row in cursor.fetchall():
            d = dict(row)
            name_key = (d.get('full_name') or '').strip().lower()
            seen_names.add(name_key)
            try:
                skills = json.loads(d.get('skills') or '[]')
            except Exception:
                skills = []
            try:
                domains = json.loads(d.get('domains') or '[]')
            except Exception:
                domains = []
            builders.append({
                "id": d['id'],
                "full_name": d['full_name'],
                "college": d.get('college') or 'Student Builder',
                "level": d.get('level') or 'Intermediate',
                "location": d.get('location') or 'Coimbatore, Tamil Nadu',
                "team_size": d.get('team_size') or 4,
                "skills": skills[:6],
                "domains": domains[:3],
                "bio": (d.get('bio') or '').strip() or 'Exploring real-world hackathon problems on BuildersFrame.',
                "github_url": (d.get('github_url') or '').strip(),
                "availability_status": d.get('availability_status') or 'Looking for Team',
                "stacked_count": int(d.get('stacked_count') or 0),
                "active_stage": (d.get('active_stage') or 'exploring').lower(),
                "source_type": "profile"
            })

        # Also surface active team leads from open collaboration posts (no emails exposed)
        cursor.execute('''
            SELECT id, team_name, lead_name, lead_college, lead_level, problem_title,
                   hackathon_name, looking_for_skills, current_members, max_members, description,
                   COALESCE(status, 'open') AS status
            FROM collaboration_posts
            ORDER BY created_at DESC
            LIMIT 8
        ''')
        for row in cursor.fetchall():
            d = dict(row)
            name_key = (d.get('lead_name') or '').strip().lower()
            if not name_key or name_key in seen_names:
                continue
            seen_names.add(name_key)
            try:
                looking_for = json.loads(d.get('looking_for_skills') or '[]')
            except Exception:
                looking_for = []
            is_open = (d.get('status') or 'open').lower() != 'closed'
            builders.append({
                "id": f"lead-{d['id']}",
                "full_name": d['lead_name'],
                "college": d.get('lead_college') or 'Collegiate Team',
                "level": d.get('lead_level') or 'Intermediate',
                "location": d.get('hackathon_name') or 'Collegiate Hub',
                "team_size": int(d.get('max_members') or 4),
                "skills": looking_for[:5],
                "domains": [d.get('problem_title') or 'Hackathon Build'],
                "bio": (d.get('description') or '')[:180],
                "github_url": "",
                "availability_status": "Leading a Team" if is_open else "Team Full",
                "stacked_count": int(d.get('current_members') or 1),
                "active_stage": "building",
                "team_name": d.get('team_name') or '',
                "source_type": "team_lead"
            })

        cursor.execute("SELECT COUNT(*) FROM community_messages")
        notes_count = cursor.fetchone()[0]
        cursor.execute("SELECT COUNT(*) FROM collaboration_posts WHERE COALESCE(status, 'open') != 'closed'")
        open_teams_count = cursor.fetchone()[0]
        conn.close()

        payload_str = json.dumps({
            "status": "success",
            "count": len(builders),
            "builders": builders,
            "community_notes_count": notes_count,
            "open_teams_count": open_teams_count
        })
        RESPONSE_CACHE.set("builders:spotlight", payload_str)
        self.set_header("X-Cache", "MISS")
        self.write_raw_json(payload_str)


class FirebaseConfigHandler(BaseHandler):
    def get(self):
        self.write_json({
            "status": "success",
            **get_firebase_web_config()
        })


class FirebaseStatusHandler(BaseHandler):
    def get(self):
        if not self.require_reviewer():
            return
        self.write_json(get_firebase_status())


class AuthFirebaseHandler(BaseHandler):
    """Verify Firebase Auth ID Token and bridge into BuildersFrame HttpOnly session."""
    def post(self):
        if not self.check_rate_limit(
            "auth",
            AUTH_RATE_LIMIT_MAX,
            AUTH_RATE_LIMIT_WINDOW_SECONDS,
            "Too many Firebase authentication requests from your network. Please wait a minute and try again.",
        ):
            return
        body = self.get_json_body()
        id_token = (body.get('id_token') or body.get('idToken') or '').strip()
        if not id_token:
            self.write_json({"status": "error", "message": "id_token is required"}, status=400)
            return

        claims, err = verify_firebase_id_token(id_token)
        if err or not claims:
            self.write_json({"status": "error", "message": err or "Invalid Firebase token"}, status=401)
            return

        uid = claims['uid']
        email = (claims.get('email') or '').strip().lower()
        provider = (claims.get('provider') or 'firebase').strip()[:40]
        display_name = (claims.get('name') or body.get('full_name') or '').strip()[:120]
        photo_url = (claims.get('picture') or '').strip()[:500]
        if photo_url and not _is_valid_http_url(photo_url):
            photo_url = ''
        email_verified = 1 if claims.get('email_verified') else 0
        is_admin = 1 if claims.get('is_admin') else 0

        if not email:
            # Support Firebase Anonymous sign-in cleanly with a synthetic scoped identifier
            email = f"guest-{uid[:16]}@anonymous.buildersframe.local"
        if not display_name:
            display_name = "Guest Builder" if provider == "anonymous" else email.split('@')[0].replace('.', ' ').title()[:80]

        conn = get_db()
        cursor = conn.cursor()

        # Match existing user by firebase_uid first, then by email (only when email is verified or non-anonymous)
        cursor.execute("SELECT * FROM users WHERE firebase_uid = ?", (uid,))
        row = cursor.fetchone()
        if not row and email:
            cursor.execute("SELECT * FROM users WHERE email = ?", (email,))
            row = cursor.fetchone()

        if row:
            user_id = row['id']
            cursor.execute('''
                UPDATE users
                SET firebase_uid = ?,
                    photo_url = CASE WHEN ? != '' THEN ? ELSE photo_url END,
                    auth_provider = ?,
                    email_verified = CASE WHEN ? = 1 THEN 1 ELSE email_verified END,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = ?
            ''', (uid, photo_url, photo_url, provider, email_verified, user_id))
        else:
            user_id = f"fb-{uid[:24]}"
            random_pw_hash = hash_password(secrets.token_urlsafe(32))
            college = (body.get('college') or '').strip()[:160]
            level = (body.get('level') or 'Intermediate').strip().capitalize()
            if level not in ('Beginner', 'Intermediate', 'Advanced'):
                level = 'Intermediate'
            location = (body.get('location') or 'Coimbatore, Tamil Nadu').strip()[:120]
            cursor.execute('''
                INSERT INTO users (
                    id, full_name, email, password_hash, college, level, location,
                    team_size, email_verified, is_developer, firebase_uid, photo_url, auth_provider
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 4, ?, ?, ?, ?, ?)
            ''', (
                user_id, display_name, email, random_pw_hash, college, level, location,
                email_verified, is_admin, uid, photo_url, provider
            ))

        conn.commit()
        cursor.execute("SELECT * FROM users WHERE id = ?", (user_id,))
        user_obj = serialize_user(cursor.fetchone())
        conn.close()
        RESPONSE_CACHE.invalidate("builders:")

        self.create_session_cookie(user_id)
        fb_sync_user_profile(user_obj)

        self.write_json({
            "status": "success",
            "authenticated": True,
            "provider": provider,
            "user": user_obj
        })


class FirebaseSyncCatalogHandler(BaseHandler):
    """Reviewer-only endpoint to push published catalog problems & hackathons into Cloud Firestore."""
    def post(self):
        reviewer = self.require_reviewer()
        if not reviewer:
            return
        conn = get_db()
        cursor = conn.cursor()
        cursor.execute(f"SELECT * FROM problems WHERE {PUBLIC_APPROVED_SQL}")
        problems = []
        for r in cursor.fetchall():
            d = dict(r)
            for col in ('required_skills', 'sources', 'previous_prototypes'):
                try:
                    d[col] = json.loads(d[col]) if d.get(col) else []
                except Exception:
                    d[col] = []
            problems.append(d)

        cursor.execute("SELECT * FROM hackathons")
        hackathons = []
        for r in cursor.fetchall():
            d = dict(r)
            for col in ('themes', 'judging_criteria', 'matched_problem_ids'):
                try:
                    d[col] = json.loads(d[col]) if d.get(col) else []
                except Exception:
                    d[col] = []
            hackathons.append(d)
        conn.close()

        result = fb_sync_catalog_to_firestore(problems, hackathons)
        status_code = 200 if result.get("synced") else 503
        self.write_json({"status": "success" if result.get("synced") else "error", **result}, status=status_code)


class HealthCheckHandler(BaseHandler):
    """Live operational telemetry endpoint (zero PII, safe for monitoring & UI health pill)."""
    def get(self):
        now_utc = datetime.now(timezone.utc)
        uptime_seconds = round(max(0.0, time.monotonic() - SERVER_START_MONOTONIC), 2)
        fb_cfg = get_firebase_web_config()
        firebase_configured = bool(fb_cfg.get("enabled", False))
        smtp_ready = bool(is_smtp_ready())

        db_ok = False
        journal_mode = "unknown"
        problems_count = 0
        hackathons_count = 0
        pending_submissions_count = 0
        users_count = 0
        active_stacks_count = 0

        conn = None
        try:
            conn = get_db()
            cursor = conn.cursor()
            jm_row = cursor.execute("PRAGMA journal_mode").fetchone()
            journal_mode = str(jm_row[0]).lower() if jm_row else "unknown"
            problems_count = int(cursor.execute(f"SELECT COUNT(*) FROM problems WHERE {PUBLIC_APPROVED_SQL}").fetchone()[0])
            hackathons_count = int(cursor.execute("SELECT COUNT(*) FROM hackathons").fetchone()[0])
            pending_submissions_count = int(cursor.execute(
                "SELECT COUNT(*) FROM problems WHERE COALESCE(moderation_status, 'published') IN ('pending', 'pending_review')"
            ).fetchone()[0])
            users_count = int(cursor.execute("SELECT COUNT(*) FROM users").fetchone()[0])
            active_stacks_count = int(cursor.execute("SELECT COUNT(*) FROM user_stacks").fetchone()[0])
            db_ok = True
        except Exception:
            db_ok = False
        finally:
            if conn is not None:
                try:
                    conn.close()
                except Exception:
                    pass

        has_llm_key = bool(get_ai_providers_status().get("live_configured", False))
        payload = {
            "status": "ok" if db_ok else "degraded",
            "db_ok": db_ok,
            "journal_mode": journal_mode,
            "problems_count": problems_count,
            "hackathons_count": hackathons_count,
            "pending_submissions_count": pending_submissions_count,
            "users_count": users_count,
            "active_stacks_count": active_stacks_count,
            "firebase_configured": firebase_configured,
            "ai_mode": "live_llm_and_rag" if has_llm_key else "local_rag_and_template",
            "smtp_ready": smtp_ready,
            "sentry_configured": is_sentry_configured(),
            "cache_entries": RESPONSE_CACHE.size(),
            "uptime_seconds": uptime_seconds,
            "timestamp_utc": now_utc.isoformat(),
        }
        self.set_header("Cache-Control", "no-store")
        self.write_json(payload, status=200 if db_ok else 503)


def _get_cached_catalog_tuple():
    """Return cached deserialized (problems, hackathons) tuple for fast AI Copilot queries."""
    cached = RESPONSE_CACHE.get("catalog:deserialized")
    if cached is not None:
        return cached, True
    conn = get_db()
    try:
        cursor = conn.cursor()
        cursor.execute(f"SELECT * FROM problems WHERE {PUBLIC_APPROVED_SQL} ORDER BY builders_rating DESC")
        problems = [_serialize_problem_row(r, include_private=False) for r in cursor.fetchall()]

        cursor.execute("SELECT * FROM hackathons ORDER BY registration_deadline ASC")
        hackathons = []
        for r in cursor.fetchall():
            d = dict(r)
            d["themes"] = json.loads(d["themes"]) if d.get("themes") else []
            d["matched_problem_ids"] = json.loads(d["matched_problem_ids"]) if d.get("matched_problem_ids") else []
            hackathons.append(d)
    finally:
        conn.close()
    pair = (problems, hackathons)
    RESPONSE_CACHE.set("catalog:deserialized", pair, ttl=30.0)
    return pair, False


class DiscoverProblemsHandler(BaseHandler):
    """Async real-time web problem-theme discovery endpoint with strict query validation & 5m TTL cache."""
    async def post(self):
        if not self.check_rate_limit(
            "discover",
            DISCOVER_RATE_LIMIT_MAX,
            DISCOVER_RATE_LIMIT_WINDOW_SECONDS,
            "Too many live discovery requests from your network. Please wait a minute and try again.",
        ):
            return
        body = self.get_json_body()
        raw_query = _strip_plain_text(body.get("query") or body.get("q") or "", 120)
        domain = _strip_plain_text(body.get("domain") or "", 80) or None
        try:
            limit = max(1, min(int(body.get("limit") or 8), 16))
        except (TypeError, ValueError):
            limit = 8
        save = bool(body.get("save", False))

        effective_q = raw_query or (domain if domain and domain.lower() != "all" else "")
        validation = validate_discovery_query(effective_q, mode="problem")
        if not validation.get("valid"):
            self.write_json({
                "status": "invalid_query",
                "message": validation.get("reason") or "Please enter a valid engineering problem topic.",
                "suggestions": validation.get("suggestions") or [],
            }, status=400)
            return

        norm_query = validation.get("normalized") or effective_q
        cache_key = f"discover:prob:{norm_query.lower()}:{(domain or 'all').lower()}:{limit}"
        if not save:
            self._cache_checked = True
            cached = RESPONSE_CACHE.get(cache_key)
            if cached is not None:
                self._cache_hit = True
                self.set_header("X-Cache", "HIT")
                self.write_json(cached)
                return

        loop = tornado.ioloop.IOLoop.current()
        result = await loop.run_in_executor(
            IO_EXECUTOR,
            lambda: discover_problems_realtime(query=norm_query, domain=domain, limit=limit, save=save),
        )
        if result.get("saved_count", 0) > 0:
            RESPONSE_CACHE.invalidate("problems:")
            RESPONSE_CACHE.invalidate("discover:prob:")
        elif not save:
            RESPONSE_CACHE.set(cache_key, result, ttl=300.0)
            self.set_header("X-Cache", "MISS")
        self.write_json(result)


class DiscoverHackathonsHandler(BaseHandler):
    """Async real-time city hackathon discovery endpoint with strict city validation & 5m TTL cache."""
    async def post(self):
        if not self.check_rate_limit(
            "discover",
            DISCOVER_RATE_LIMIT_MAX,
            DISCOVER_RATE_LIMIT_WINDOW_SECONDS,
            "Too many live hackathon search requests from your network. Please wait a minute and try again.",
        ):
            return
        body = self.get_json_body()
        raw_city = _strip_plain_text(body.get("city") or body.get("location") or "", 80)
        query = _strip_plain_text(body.get("query") or body.get("q") or "", 80) or None
        try:
            limit = max(1, min(int(body.get("limit") or 8), 20))
        except (TypeError, ValueError):
            limit = 8
        save = bool(body.get("save", False))

        validation = validate_discovery_query(raw_city, mode="hackathon")
        if not validation.get("valid"):
            self.write_json({
                "status": "invalid_query",
                "message": validation.get("reason") or "Please enter a valid city name (e.g. Chennai, Bengaluru, Online).",
                "suggestions": validation.get("suggestions") or [],
            }, status=400)
            return

        norm_city = validation.get("normalized") or raw_city
        cache_key = f"discover:hack:{norm_city.lower()}:{(query or '').lower()}:{limit}"
        if not save:
            self._cache_checked = True
            cached = RESPONSE_CACHE.get(cache_key)
            if cached is not None:
                self._cache_hit = True
                self.set_header("X-Cache", "HIT")
                self.write_json(cached)
                return

        loop = tornado.ioloop.IOLoop.current()
        result = await loop.run_in_executor(
            IO_EXECUTOR,
            lambda: discover_hackathons_realtime(city=norm_city, query=query, limit=limit, save=save),
        )
        if result.get("saved_count", 0) > 0:
            RESPONSE_CACHE.invalidate("hackathons:")
            RESPONSE_CACHE.invalidate("discover:hack:")
        elif not save:
            RESPONSE_CACHE.set(cache_key, result, ttl=300.0)
            self.set_header("X-Cache", "MISS")
        self.write_json(result)


class LocationResolveHandler(BaseHandler):
    """Async reverse-geocoding endpoint with 1-hour rounded-grid TTL cache & rate limiting."""
    async def get(self):
        if not self.check_rate_limit(
            "location",
            LOCATION_RATE_LIMIT_MAX,
            LOCATION_RATE_LIMIT_WINDOW_SECONDS,
            "Too many location lookup requests from your network. Please wait a minute and try again.",
        ):
            return
        raw_lat = self.get_argument("lat", "").strip()
        raw_lon = self.get_argument("lon", "").strip()
        if not raw_lat or not raw_lon:
            self.write_json({"status": "error", "message": "Query parameters 'lat' and 'lon' are required."}, status=400)
            return
        try:
            lat = float(raw_lat)
            lon = float(raw_lon)
            if not (-90.0 <= lat <= 90.0 and -180.0 <= lon <= 180.0):
                raise ValueError("out of range")
        except ValueError:
            self.write_json({"status": "error", "message": "Invalid latitude or longitude values."}, status=400)
            return

        geo_key = f"geo:{round(lat, 2):.2f}:{round(lon, 2):.2f}"
        self._cache_checked = True
        cached = RESPONSE_CACHE.get(geo_key)
        if cached is not None:
            self._cache_hit = True
            self.set_header("X-Cache", "HIT")
            self.set_header("Cache-Control", "no-store")
            self.write_json(cached)
            return

        loop = tornado.ioloop.IOLoop.current()
        result = await loop.run_in_executor(IO_EXECUTOR, lambda: reverse_geocode_city(lat, lon))
        RESPONSE_CACHE.set(geo_key, result, ttl=3600.0)
        self.set_header("X-Cache", "MISS")
        self.set_header("Cache-Control", "no-store")
        self.write_json(result)


class AIAgentProvidersHandler(BaseHandler):
    """Return non-secret configuration status for all 5 live LLM providers + local RAG engine."""
    def get(self):
        self.set_header("Cache-Control", "no-store")
        self.write_json(get_ai_providers_status())


class AIAgentAskHandler(BaseHandler):
    """Async AI Mission Copilot endpoint supporting 5 live LLM providers, multi-turn history & local RAG."""
    async def post(self):
        if not self.check_rate_limit(
            "write",
            WRITE_RATE_LIMIT_MAX,
            WRITE_RATE_LIMIT_WINDOW_SECONDS,
            "Too many AI Copilot requests from your network. Please wait a moment and try again.",
        ):
            return
        body = self.get_json_body()
        message = _strip_plain_text(body.get("message") or body.get("prompt") or "", 1200)
        if not message:
            self.write_json({"status": "error", "message": "Message is required."}, status=400)
            return
        context = body.get("context") if isinstance(body.get("context"), dict) else {}
        history = body.get("history") if isinstance(body.get("history"), list) else []
        provider = _strip_plain_text(body.get("provider") or "auto", 32).lower() or "auto"
        model = _strip_plain_text(body.get("model") or "", 80) or None

        (problems, hackathons), _ = _get_cached_catalog_tuple()
        loop = tornado.ioloop.IOLoop.current()
        result = await loop.run_in_executor(
            IO_EXECUTOR,
            lambda: BuildersFrameAssistant.ask(
                message=message,
                context=context,
                problems=problems,
                hackathons=hackathons,
                history=history,
                provider=provider,
                model=model,
            ),
        )
        self.write_json(result)


class TrafficMetricsHandler(BaseHandler):
    """Live sliding-window request volume, latency, cache hit ratio & Sentry status telemetry."""
    def get(self):
        if not self.require_reviewer():
            return
        self.set_header("Cache-Control", "no-store")
        self.write_json(TRAFFIC_MONITOR.snapshot())


_BLOCKED_STATIC_SUFFIXES = ('.db', '.sqlite', '.sqlite3', '.env', '.py', '.pyc', '.md', '.log', '.json.bak', '.bak', '.pem', '.key')


class NoCacheStaticFileHandler(tornado.web.StaticFileHandler):
    @classmethod
    def get_absolute_path(cls, root, path):
        parts = [p for p in (path or '').replace('\\', '/').split('/') if p]
        if any(p.startswith('.') for p in parts) or (parts and parts[-1].lower().endswith(_BLOCKED_STATIC_SUFFIXES)):
            raise tornado.web.HTTPError(404)
        return super().get_absolute_path(root, path)

    def prepare(self):
        self._req_start_monotonic = time.monotonic()

    def set_extra_headers(self, path):
        self.set_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        _apply_security_headers(self)

    def on_finish(self):
        start = getattr(self, "_req_start_monotonic", None)
        dur_ms = (time.monotonic() - start) * 1000.0 if start is not None else 0.0
        TRAFFIC_MONITOR.record(
            path=getattr(self.request, "path", "/"),
            status=self.get_status(),
            duration_ms=dur_ms,
            cache_hit=False,
            rate_limited=False,
            client_ip=_resolve_client_ip(self.request),
            cache_checked=False,
        )


def make_app():
    RESPONSE_CACHE.clear()
    with _RATE_LIMIT_LOCK:
        ENDPOINT_RATE_LIMITER.clear()
    return tornado.web.Application([
        (r"/login", LoginPageHandler),
        (r"/submit", SubmitPageHandler),
        (r"/review", ReviewPageHandler),
        (r"/admin/review", ReviewPageHandler),
        (r"/api/health", HealthCheckHandler),
        (r"/api/metrics/traffic", TrafficMetricsHandler),
        (r"/api/discover/problems", DiscoverProblemsHandler),
        (r"/api/discover/hackathons", DiscoverHackathonsHandler),
        (r"/api/location/resolve", LocationResolveHandler),
        (r"/api/auth/config", AuthConfigHandler),
        (r"/api/auth/register", AuthRegisterHandler),
        (r"/api/auth/login", AuthLoginHandler),
        (r"/api/auth/send-otp", AuthSendOTPHandler),
        (r"/api/auth/verify-otp", AuthVerifyOTPHandler),
        (r"/api/auth/demo", AuthDemoLoginHandler),
        (r"/api/auth/logout", AuthLogoutHandler),
        (r"/api/auth/me", AuthMeHandler),
        (r"/api/auth/profile", AuthProfileHandler),
        (r"/api/auth/firebase", AuthFirebaseHandler),
        (r"/api/firebase/config", FirebaseConfigHandler),
        (r"/api/firebase/status", FirebaseStatusHandler),
        (r"/api/firebase/sync-catalog", FirebaseSyncCatalogHandler),
        (r"/api/submissions", SubmissionsCreateHandler),
        (r"/api/admin/submissions", ProblemsPendingHandler),
        (r"/api/admin/submissions/review", ProblemReviewHandler),
        (r"/api/admin/submissions/([a-zA-Z0-9_\-]+)", AdminSubmissionDetailHandler),
        (r"/api/admin/email-status", AdminEmailStatusHandler),
        (r"/api/admin/test-email", AdminTestEmailHandler),
        (r"/api/problems", ProblemsListHandler),
        (r"/api/problems/pending", ProblemsPendingHandler),
        (r"/api/problems/review", ProblemReviewHandler),
        (r"/api/problems/fetch", ProblemFetchHandler),
        (r"/api/problems/([a-zA-Z0-9_\-]+)", ProblemDetailHandler),
        (r"/api/hackathons", HackathonsListHandler),
        (r"/api/hackathons/report", HackathonReportHandler),
        (r"/api/recommendations", PersonalizationMatchHandler),
        (r"/api/ai-agent/analyze", AIAgentAnalyzeHandler),
        (r"/api/ai-agent/chat", AIAgentChatHandler),
        (r"/api/ai-agent/ask", AIAgentAskHandler),
        (r"/api/ai-agent/providers", AIAgentProvidersHandler),
        (r"/api/stack", UserStackHandler),
        (r"/api/community/([a-zA-Z0-9_\-]+)", CommunityHandler),
        (r"/api/community-upvote", CommunityUpvoteHandler),
        (r"/api/collaboration", CollaborationHandler),
        (r"/api/builders/spotlight", StudentBuildersSpotlightHandler),
        (r"/api/project-brief", ProjectBriefExportHandler),
        (r"/api/fetch-logs", FetchLogsHandler),
        (r"/(.*)", NoCacheStaticFileHandler, {"path": STATIC_DIR, "default_filename": "index.html"}),
    ], debug=(os.environ.get("BF_DEBUG", "0") == "1"), compress_response=True)


if __name__ == '__main__':
    init_db()
    purge_expired_sessions_and_otps()
    port = int(_SHELL_PORT or os.environ.get("PORT", 8000))
    app = make_app()
    app.listen(port)
    print(f"🚀 BuildersFrame Server running smoothly on http://localhost:{port}")
    smtp_cfg = get_smtp_config()
    if is_smtp_ready(smtp_cfg):
        print(f"📧 Email OTP Service: READY ({smtp_cfg['host']}:{smtp_cfg['port']})")
    else:
        print(f"⚠️  Email OTP Service: NOT READY (host={smtp_cfg['host'] or '<missing>'}, user_set={bool(smtp_cfg['user'])}, pass_set={bool(smtp_cfg['password'])})")
    tornado.ioloop.IOLoop.current().start()
