"""
Firebase Backend Service for BuildersFrame
==========================================
Provides production-ready Firebase integration layered cleanly over Tornado + SQLite:
  1. Public Web SDK configuration endpoint (/api/firebase/config)
  2. Firebase ID Token verification via firebase-admin OR Google Identity Toolkit lookup
  3. Optional Cloud Firestore Admin mirroring (profiles, public_builders, stack, community, teams, submissions, catalog)
  4. Non-breaking offline/local fallback when Firebase env vars are not yet configured
"""
import json
import os
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone

try:
    import firebase_admin
    from firebase_admin import auth as fb_admin_auth
    from firebase_admin import credentials as fb_admin_credentials
    from firebase_admin import firestore as fb_admin_firestore
    FIREBASE_ADMIN_INSTALLED = True
except Exception:
    firebase_admin = None
    fb_admin_auth = None
    fb_admin_credentials = None
    fb_admin_firestore = None
    FIREBASE_ADMIN_INSTALLED = False

_ADMIN_INITIALIZED = False
_ADMIN_INIT_ERROR = ""
_FIRESTORE_CLIENT = None


def _env(key: str, default: str = "") -> str:
    return (os.environ.get(key) or default).strip()


def get_public_web_config() -> dict:
    """Return ONLY safe public Firebase Web SDK configuration (never private keys)."""
    api_key = _env("FIREBASE_API_KEY")
    project_id = _env("FIREBASE_PROJECT_ID")
    auth_domain = _env("FIREBASE_AUTH_DOMAIN") or (f"{project_id}.firebaseapp.com" if project_id else "")
    storage_bucket = _env("FIREBASE_STORAGE_BUCKET") or (f"{project_id}.firebasestorage.app" if project_id else "")
    messaging_sender_id = _env("FIREBASE_MESSAGING_SENDER_ID")
    app_id = _env("FIREBASE_APP_ID")
    measurement_id = _env("FIREBASE_MEASUREMENT_ID")
    app_check_site_key = _env("FIREBASE_APPCHECK_SITE_KEY")
    use_emulators = _env("FIREBASE_USE_EMULATORS").lower() in ("1", "true", "yes")
    ai_model = _env("FIREBASE_AI_LOGIC_MODEL", "gemini-2.5-flash")

    enabled = bool(api_key and project_id and app_id)
    admin_ready = init_firebase_admin()

    return {
        "enabled": enabled,
        "useEmulators": use_emulators,
        "appCheckSiteKey": app_check_site_key,
        "aiModel": ai_model,
        "config": {
            "apiKey": api_key,
            "authDomain": auth_domain,
            "projectId": project_id,
            "storageBucket": storage_bucket,
            "messagingSenderId": messaging_sender_id,
            "appId": app_id,
            "measurementId": measurement_id,
        } if enabled else None,
        "services": {
            "auth": enabled,
            "firestore": enabled,
            "storage": bool(enabled and storage_bucket),
            "analytics": bool(enabled and measurement_id),
            "remoteConfig": enabled,
            "aiLogic": enabled,
            "appCheck": bool(enabled and app_check_site_key),
            "adminSdk": admin_ready,
        },
    }


def get_firebase_status() -> dict:
    """Detailed operational diagnostic status (safe, no secret values exposed)."""
    web = get_public_web_config()
    sa_path = _env("FIREBASE_SERVICE_ACCOUNT_PATH") or _env("GOOGLE_APPLICATION_CREDENTIALS")
    return {
        "status": "success",
        "web_sdk_configured": web["enabled"],
        "project_id": (web["config"] or {}).get("projectId", ""),
        "admin_sdk_installed": FIREBASE_ADMIN_INSTALLED,
        "admin_sdk_initialized": _ADMIN_INITIALIZED,
        "service_account_configured": bool(sa_path or _env("FIREBASE_SERVICE_ACCOUNT_JSON")),
        "admin_init_error": _ADMIN_INIT_ERROR if not _ADMIN_INITIALIZED else "",
        "use_emulators": web["useEmulators"],
        "services": web["services"],
    }


def init_firebase_admin() -> bool:
    """Initialize firebase-admin lazily if installed and service-account credentials exist."""
    global _ADMIN_INITIALIZED, _ADMIN_INIT_ERROR, _FIRESTORE_CLIENT
    if _ADMIN_INITIALIZED:
        return True
    if not FIREBASE_ADMIN_INSTALLED:
        _ADMIN_INIT_ERROR = "Optional firebase-admin package not installed (Identity Toolkit fallback active when FIREBASE_API_KEY is set)."
        return False

    try:
        if firebase_admin._apps:
            _ADMIN_INITIALIZED = True
            _FIRESTORE_CLIENT = fb_admin_firestore.client()
            return True

        sa_json_raw = _env("FIREBASE_SERVICE_ACCOUNT_JSON")
        sa_path = _env("FIREBASE_SERVICE_ACCOUNT_PATH") or _env("GOOGLE_APPLICATION_CREDENTIALS")
        project_id = _env("FIREBASE_PROJECT_ID")

        cred = None
        if sa_json_raw:
            cred = fb_admin_credentials.Certificate(json.loads(sa_json_raw))
        elif sa_path and os.path.isfile(sa_path):
            cred = fb_admin_credentials.Certificate(sa_path)
        else:
            _ADMIN_INIT_ERROR = "No Firebase service account file configured (set GOOGLE_APPLICATION_CREDENTIALS or FIREBASE_SERVICE_ACCOUNT_PATH)."
            return False

        options = {"projectId": project_id} if project_id else None
        firebase_admin.initialize_app(cred, options)
        _FIRESTORE_CLIENT = fb_admin_firestore.client()
        _ADMIN_INITIALIZED = True
        _ADMIN_INIT_ERROR = ""
        return True
    except Exception as exc:
        _ADMIN_INIT_ERROR = f"Firebase Admin init failed: {exc}"
        return False


def verify_firebase_id_token(id_token: str):
    """
    Verify a Firebase Auth ID Token and return (claims_dict, error_message).
    Uses firebase-admin when initialized; otherwise verifies via Google Identity Toolkit REST API.
    """
    token = (id_token or "").strip()
    if not token or len(token) < 40:
        return None, "Missing or malformed Firebase ID token."

    # Path 1: Cryptographic verification via Firebase Admin SDK
    if init_firebase_admin() and fb_admin_auth is not None:
        try:
            decoded = fb_admin_auth.verify_id_token(token, check_revoked=False)
            firebase_info = decoded.get("firebase") or {}
            provider = firebase_info.get("sign_in_provider") or "firebase"
            uid = decoded.get("uid") or decoded.get("sub") or ""
            if not uid:
                return None, "Verified token missing uid."
            return {
                "uid": uid,
                "email": (decoded.get("email") or "").strip().lower(),
                "email_verified": bool(decoded.get("email_verified", False)),
                "name": (decoded.get("name") or "").strip(),
                "picture": (decoded.get("picture") or "").strip(),
                "provider": provider,
                "is_admin": bool(decoded.get("admin", False)),
            }, None
        except Exception as exc:
            return None, f"Firebase token verification failed: {exc}"

    # Path 2: Official Google Identity Toolkit lookup when FIREBASE_API_KEY is configured
    api_key = _env("FIREBASE_API_KEY")
    if not api_key:
        return None, "Firebase is not configured on this server. Add FIREBASE_API_KEY and FIREBASE_PROJECT_ID to .env."

    use_emulators = _env("FIREBASE_USE_EMULATORS").lower() in ("1", "true", "yes")
    if use_emulators:
        lookup_url = f"http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:lookup?key={urllib.parse.quote(api_key)}"
    else:
        lookup_url = f"https://identitytoolkit.googleapis.com/v1/accounts:lookup?key={urllib.parse.quote(api_key)}"

    payload = json.dumps({"idToken": token}).encode("utf-8")
    req = urllib.request.Request(
        lookup_url,
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        users = data.get("users") or []
        if not users:
            return None, "Invalid or expired Firebase ID token."
        acct = users[0]
        uid = (acct.get("localId") or "").strip()
        if not uid:
            return None, "Firebase account lookup did not return a user ID."
        providers = acct.get("providerUserInfo") or []
        provider_id = providers[0].get("providerId", "anonymous") if providers else "anonymous"
        return {
            "uid": uid,
            "email": (acct.get("email") or "").strip().lower(),
            "email_verified": bool(acct.get("emailVerified", False)),
            "name": (acct.get("displayName") or "").strip(),
            "picture": (acct.get("photoUrl") or "").strip(),
            "provider": provider_id,
            "is_admin": False,
        }, None
    except urllib.error.HTTPError as exc:
        try:
            err_body = json.loads(exc.read().decode("utf-8"))
            err_msg = err_body.get("error", {}).get("message", f"HTTP {exc.code}")
        except Exception:
            err_msg = f"HTTP {exc.code}"
        return None, f"Firebase Auth rejected token: {err_msg}"
    except Exception as exc:
        return None, f"Unable to verify Firebase token: {exc}"


def _get_fs():
    if init_firebase_admin():
        return _FIRESTORE_CLIENT
    return None


def _utc_now():
    return datetime.now(timezone.utc)


def sync_user_profile(user_dict: dict) -> bool:
    """Mirror private profile to users/{uid} and privacy-safe card to public_builders/{uid}."""
    fs = _get_fs()
    if not fs or not user_dict:
        return False
    uid = (user_dict.get("firebase_uid") or user_dict.get("id") or "").strip()
    if not uid:
        return False
    try:
        profile_doc = {
            "full_name": (user_dict.get("full_name") or "Student Builder")[:120],
            "college": (user_dict.get("college") or "")[:120],
            "level": user_dict.get("level") or "Intermediate",
            "skills": list(user_dict.get("skills") or [])[:20],
            "domains": list(user_dict.get("domains") or [])[:10],
            "location": (user_dict.get("location") or "Coimbatore, Tamil Nadu")[:120],
            "team_size": int(user_dict.get("team_size") or 4),
            "availability_status": user_dict.get("availability_status") or "Looking for Team",
            "github_url": (user_dict.get("github_url") or "")[:240],
            "bio": (user_dict.get("bio") or "")[:300],
            "photo_url": (user_dict.get("photo_url") or "")[:500],
            "show_in_directory": bool(user_dict.get("show_in_directory", True)),
            "updated_at": _utc_now(),
        }
        fs.collection("users").document(uid).set(profile_doc, merge=True)

        # Public directory card (strictly NO email)
        public_doc = {k: v for k, v in profile_doc.items() if k != "domains" and k != "team_size"}
        fs.collection("public_builders").document(uid).set(public_doc, merge=True)
        return True
    except Exception:
        return False


def sync_user_stack(uid: str, problem_id: str, stage: str, notes: str = "", tags=None, target_hackathon_id: str = "", checklist=None) -> bool:
    fs = _get_fs()
    if not fs or not uid or not problem_id:
        return False
    try:
        fs.collection("users").document(uid).collection("stack").document(problem_id).set({
            "problem_id": problem_id,
            "stage": stage,
            "notes": (notes or "")[:2000],
            "tags": list(tags or [])[:12],
            "target_hackathon_id": (target_hackathon_id or "")[:80],
            "checklist": checklist if isinstance(checklist, dict) else {},
            "updated_at": _utc_now(),
        }, merge=True)
        return True
    except Exception:
        return False


def delete_user_stack(uid: str, problem_id: str) -> bool:
    fs = _get_fs()
    if not fs or not uid or not problem_id:
        return False
    try:
        fs.collection("users").document(uid).collection("stack").document(problem_id).delete()
        return True
    except Exception:
        return False


def sync_community_message(problem_id: str, message_id: str, payload: dict) -> bool:
    fs = _get_fs()
    if not fs or not problem_id:
        return False
    try:
        doc_ref = fs.collection("community").document(problem_id).collection("messages").document(str(message_id))
        doc_ref.set({
            "problem_id": problem_id,
            "author_uid": payload.get("author_uid") or "anonymous",
            "author_name": (payload.get("author_name") or "Builder")[:80],
            "author_college": (payload.get("author_college") or "")[:100],
            "author_level": payload.get("author_level") or "Intermediate",
            "message_type": payload.get("message_type") or "discussion",
            "content": (payload.get("content") or "")[:1500],
            "upvotes": int(payload.get("upvotes") or 0),
            "created_at": _utc_now(),
        }, merge=True)
        return True
    except Exception:
        return False


def sync_collaboration_post(post_id: str, payload: dict) -> bool:
    fs = _get_fs()
    if not fs or not post_id:
        return False
    try:
        fs.collection("collaboration_posts").document(str(post_id)).set({
            "author_uid": payload.get("author_uid") or "anonymous",
            "problem_id": payload.get("problem_id") or "",
            "problem_title": payload.get("problem_title") or "",
            "hackathon_id": payload.get("hackathon_id") or "",
            "hackathon_name": payload.get("hackathon_name") or "",
            "team_name": (payload.get("team_name") or "")[:120],
            "lead_name": (payload.get("lead_name") or "")[:80],
            "lead_college": (payload.get("lead_college") or "")[:120],
            "lead_level": payload.get("lead_level") or "Intermediate",
            "looking_for_skills": list(payload.get("looking_for_skills") or [])[:12],
            "current_members": int(payload.get("current_members") or 1),
            "max_members": int(payload.get("max_members") or 4),
            "description": (payload.get("description") or "")[:1200],
            "contact_handle": (payload.get("contact_handle") or "")[:120],
            "created_at": _utc_now(),
        }, merge=True)
        return True
    except Exception:
        return False


def sync_catalog_to_firestore(problems: list, hackathons: list) -> dict:
    """Batch-sync curated catalog problems & hackathons from SQLite to Cloud Firestore."""
    fs = _get_fs()
    if not fs:
        return {"synced": False, "reason": _ADMIN_INIT_ERROR or "Firestore Admin SDK not initialized."}

    p_count = 0
    h_count = 0
    batch = fs.batch()
    ops = 0

    for prob in problems:
        pid = prob.get("id")
        if not pid:
            continue
        safe_prob = {k: v for k, v in prob.items() if k != "submitter_email"}
        safe_prob["synced_at"] = _utc_now()
        batch.set(fs.collection("problems").document(pid), safe_prob, merge=True)
        p_count += 1
        ops += 1
        if ops >= 400:
            batch.commit()
            batch = fs.batch()
            ops = 0

    for hack in hackathons:
        hid = hack.get("id")
        if not hid:
            continue
        safe_hack = dict(hack)
        safe_hack["synced_at"] = _utc_now()
        batch.set(fs.collection("hackathons").document(hid), safe_hack, merge=True)
        h_count += 1
        ops += 1
        if ops >= 400:
            batch.commit()
            batch = fs.batch()
            ops = 0

    if ops > 0:
        batch.commit()

    return {"synced": True, "problems_synced": p_count, "hackathons_synced": h_count}
