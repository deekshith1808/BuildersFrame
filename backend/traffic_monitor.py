"""
Traffic & Latency Telemetry + Optional Sentry SDK Integration for BuildersFrame
===============================================================================
Provides a thread-safe sliding-window traffic monitor tracking request volume,
latency percentiles (avg/p95/max), cache hit ratio, rate-limited requests, and
hashed unique visitors (zero raw IP PII retained), plus optional zero-crash
Sentry SDK initialization when SENTRY_DSN is configured.
"""
import hashlib
import math
import os
import secrets
import threading
import time
from collections import defaultdict, deque

_SENTRY_INITIALIZED = False
_SENTRY_ATTEMPTED = False
_SENTRY_ATTEMPTED_DSN = ""
_SENTRY_SALT = secrets.token_hex(16)


def init_sentry() -> bool:
    """Gracefully initialize Sentry with TornadoIntegration if sentry_sdk is installed and SENTRY_DSN is set."""
    global _SENTRY_INITIALIZED, _SENTRY_ATTEMPTED, _SENTRY_ATTEMPTED_DSN
    if _SENTRY_INITIALIZED:
        return True
    dsn = (os.environ.get("SENTRY_DSN") or "").strip()
    if _SENTRY_ATTEMPTED and dsn == _SENTRY_ATTEMPTED_DSN:
        return False
    _SENTRY_ATTEMPTED = True
    _SENTRY_ATTEMPTED_DSN = dsn
    if not dsn:
        return False
    try:
        import sentry_sdk
        from sentry_sdk.integrations.tornado import TornadoIntegration

        raw_rate = (os.environ.get("SENTRY_TRACES_SAMPLE_RATE") or "0.2").strip()
        try:
            traces_rate = max(0.0, min(1.0, float(raw_rate)))
        except ValueError:
            traces_rate = 0.2

        sentry_sdk.init(
            dsn=dsn,
            integrations=[TornadoIntegration()],
            traces_sample_rate=traces_rate,
            send_default_pii=False,
        )
        _SENTRY_INITIALIZED = True
        return True
    except Exception:
        return False


def is_sentry_configured() -> bool:
    """Return True when Sentry is actively initialized (memoized to avoid repeated import retries)."""
    if _SENTRY_INITIALIZED:
        return True
    dsn = (os.environ.get("SENTRY_DSN") or "").strip()
    if not dsn:
        return False
    if _SENTRY_ATTEMPTED and dsn == _SENTRY_ATTEMPTED_DSN:
        return False
    return init_sentry()


def _normalize_route(path: str) -> str:
    """Collapse dynamic path segments into stable route buckets to prevent unbounded cardinality."""
    if not path:
        return "/"
    clean = path.split("?", 1)[0].strip() or "/"
    if clean.startswith("/api/problems/") and clean not in (
        "/api/problems/pending",
        "/api/problems/review",
        "/api/problems/fetch",
    ):
        return "/api/problems/:id"
    if clean.startswith("/api/community/"):
        return "/api/community/:id"
    if clean.startswith("/api/admin/submissions/") and clean != "/api/admin/submissions/review":
        return "/api/admin/submissions/:id"
    if not clean.startswith("/api/") and clean not in ("/", "/login", "/submit", "/review", "/admin/review"):
        return "/static/*"
    return clean


def _hash_visitor(client_ip: str) -> str:
    if not client_ip:
        return "anon"
    return hashlib.sha256(f"{_SENTRY_SALT}:{client_ip}".encode("utf-8")).hexdigest()[:16]


class TrafficMonitor:
    """Thread-safe sliding-window traffic, latency, cache, and rate-limit telemetry."""

    def __init__(self, window_seconds: float = 60.0, max_route_samples: int = 200):
        self._lock = threading.RLock()
        self._start_monotonic = time.monotonic()
        self._window_seconds = float(window_seconds)
        self._max_route_samples = int(max_route_samples)
        self._total_requests = 0
        self._cache_hits = 0
        self._cache_misses = 0
        self._rate_limited_count = 0
        self._recent_events = deque()  # (monotonic_ts, visitor_hash)
        self._routes = defaultdict(lambda: {
            "count": 0,
            "errors": 0,
            "samples": deque(maxlen=self._max_route_samples),
            "max_ms": 0.0,
        })

    def _prune_window_locked(self, now_ts: float) -> None:
        cutoff = now_ts - self._window_seconds
        while self._recent_events and self._recent_events[0][0] < cutoff:
            self._recent_events.popleft()

    def record(
        self,
        path: str,
        status: int,
        duration_ms: float,
        cache_hit: bool = False,
        rate_limited: bool = False,
        client_ip: str = "",
        cache_checked: bool = False,
    ) -> None:
        now_ts = time.monotonic()
        route = _normalize_route(path)
        dur = max(0.0, float(duration_ms))
        vhash = _hash_visitor(client_ip)
        is_error = int(status) >= 400
        is_rl = bool(rate_limited or int(status) == 429)

        with self._lock:
            self._total_requests += 1
            if cache_hit:
                self._cache_hits += 1
            elif cache_checked:
                self._cache_misses += 1
            if is_rl:
                self._rate_limited_count += 1

            self._recent_events.append((now_ts, vhash))
            self._prune_window_locked(now_ts)

            rstat = self._routes[route]
            rstat["count"] += 1
            if is_error:
                rstat["errors"] += 1
            rstat["samples"].append(dur)
            if dur > rstat["max_ms"]:
                rstat["max_ms"] = dur

    def reset(self) -> None:
        with self._lock:
            self._total_requests = 0
            self._cache_hits = 0
            self._cache_misses = 0
            self._rate_limited_count = 0
            self._recent_events.clear()
            self._routes.clear()

    def snapshot(self) -> dict:
        now_ts = time.monotonic()
        with self._lock:
            self._prune_window_locked(now_ts)
            rpm = len(self._recent_events)
            unique_visitors = len({vh for _, vh in self._recent_events})
            cache_total = self._cache_hits + self._cache_misses
            cache_hit_ratio = round(self._cache_hits / cache_total, 4) if cache_total > 0 else 0.0

            routes_summary = []
            for route_path, data in sorted(self._routes.items(), key=lambda item: item[1]["count"], reverse=True)[:30]:
                samples = sorted(data["samples"])
                if samples:
                    avg_ms = round(sum(samples) / len(samples), 2)
                    p95_idx = min(len(samples) - 1, max(0, int(math.ceil(0.95 * len(samples))) - 1))
                    p95_ms = round(samples[p95_idx], 2)
                else:
                    avg_ms = 0.0
                    p95_ms = 0.0
                routes_summary.append({
                    "route": route_path,
                    "count": data["count"],
                    "errors": data["errors"],
                    "avg_ms": avg_ms,
                    "p95_ms": p95_ms,
                    "max_ms": round(data["max_ms"], 2),
                })

            return {
                "status": "success",
                "uptime_seconds": round(max(0.0, now_ts - self._start_monotonic), 2),
                "total_requests": self._total_requests,
                "requests_per_min": rpm,
                "cache_hit_ratio": cache_hit_ratio,
                "rate_limited_count": self._rate_limited_count,
                "unique_visitors_window": unique_visitors,
                "sentry_configured": is_sentry_configured(),
                "routes": routes_summary,
            }


TRAFFIC_MONITOR = TrafficMonitor(window_seconds=60.0, max_route_samples=200)
