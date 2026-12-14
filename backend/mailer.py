import os
import smtplib
from email.message import EmailMessage

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ENV_FILE_PATH = os.path.join(BASE_DIR, '.env')
_LAST_ENV_MTIME = None
_DOTENV_KEYS = set()


def load_dotenv_if_present(env_path=None):
    """
    Load KEY=VALUE pairs from local .env, reloading automatically when .env changes on disk.
    Overrides stale shell/IDE env vars on load/reload while skipping unchanged files so runtime overrides stay intact.
    """
    global _LAST_ENV_MTIME, _DOTENV_KEYS
    env_path = env_path or ENV_FILE_PATH
    if not os.path.exists(env_path):
        _LAST_ENV_MTIME = None
        return
    try:
        mtime = os.path.getmtime(env_path)
        if _LAST_ENV_MTIME is not None and mtime == _LAST_ENV_MTIME:
            return
        with open(env_path, 'r', encoding='utf-8') as f:
            parsed = {}
            for raw_line in f:
                line = raw_line.strip()
                if not line or line.startswith('#') or '=' not in line:
                    continue
                key, val = line.split('=', 1)
                key = key.strip()
                val = val.strip()
                if len(val) >= 2 and ((val[0] == '"' and val[-1] == '"') or (val[0] == "'" and val[-1] == "'")):
                    val = val[1:-1]
                if key:
                    parsed[key] = val
        for key, val in parsed.items():
            os.environ[key] = val
            _DOTENV_KEYS.add(key)
        _LAST_ENV_MTIME = mtime
    except OSError:
        pass


def is_smtp_ready(cfg=None):
    """Return True only when a valid SMTP host (and auth credentials for non-local relays) are configured."""
    cfg = cfg or get_smtp_config()
    host = (cfg.get('host') or '').strip().lower()
    if not host or '@' in host:
        return False
    if host in ('localhost', '127.0.0.1', '::1'):
        return True
    return bool((cfg.get('user') or '').strip() and (cfg.get('password') or '').strip())


def _parse_bool(val, default=False):
    if val is None or str(val).strip() == '':
        return default
    return str(val).strip().lower() in ('1', 'true', 'yes', 'on')


def mask_email(address):
    if not address or '@' not in address:
        return address or ''
    local, domain = address.split('@', 1)
    if len(local) <= 2:
        masked_local = local[0] + '*'
    else:
        masked_local = local[:2] + '***'
    return f"{masked_local}@{domain}"


def get_smtp_config():
    load_dotenv_if_present()
    host = (os.environ.get('SMTP_HOST') or 'smtp.gmail.com').strip() or 'smtp.gmail.com'
    try:
        port = int(os.environ.get('SMTP_PORT', '587'))
    except ValueError:
        port = 587
    user = os.environ.get('SMTP_USER', '').strip()
    password = os.environ.get('SMTP_PASS', '')
    from_addr = os.environ.get('SMTP_FROM', '').strip() or user or 'noreply@buildersframe.local'
    use_ssl = _parse_bool(os.environ.get('SMTP_USE_SSL'), default=(port == 465))
    use_tls = _parse_bool(os.environ.get('SMTP_USE_TLS'), default=(not use_ssl))
    reviewer_raw = os.environ.get('REVIEWER_EMAIL', '').strip()
    reviewer_emails = [e.strip() for e in reviewer_raw.split(',') if e.strip() and '@' in e]
    site_base_url = (os.environ.get('SITE_BASE_URL', 'http://localhost:8000').strip() or 'http://localhost:8000').rstrip('/')

    return {
        'host': host,
        'port': port,
        'user': user,
        'password': password,
        'from_addr': from_addr,
        'use_ssl': use_ssl,
        'use_tls': use_tls,
        'reviewer_emails': reviewer_emails,
        'site_base_url': site_base_url,
    }


def get_public_email_diagnostics():
    """Return secret-free SMTP & reviewer configuration status for authorized reviewers."""
    cfg = get_smtp_config()
    host = cfg['host']
    masked_host = ''
    if host:
        parts = host.split('.')
        masked_host = f"***." + '.'.join(parts[-2:]) if len(parts) >= 2 else '***'

    transport = 'SSL' if cfg['use_ssl'] else ('STARTTLS' if cfg['use_tls'] else 'Plain')
    return {
        'smtp_configured': is_smtp_ready(cfg),
        'auth_configured': bool(cfg['user'] and cfg['password']),
        'reviewer_configured': bool(cfg['reviewer_emails']),
        'smtp_host_masked': masked_host,
        'smtp_port': cfg['port'],
        'transport': transport,
        'from_address_masked': mask_email(cfg['from_addr']) if cfg['from_addr'] else '',
        'reviewer_email_masked': ', '.join(mask_email(e) for e in cfg['reviewer_emails']),
        'site_base_url': cfg['site_base_url'],
    }


def send_email(to_emails, subject, text_body, html_body=None):
    """Send an email using configured environment SMTP credentials. Never raises on missing/failed SMTP."""
    cfg = get_smtp_config()
    if isinstance(to_emails, str):
        recipients = [e.strip() for e in to_emails.split(',') if e.strip()]
    else:
        recipients = [str(e).strip() for e in (to_emails or []) if str(e).strip()]

    if not recipients:
        return {'sent': False, 'mode': 'unconfigured', 'message': 'No valid recipient email specified'}
    if not is_smtp_ready(cfg):
        return {'sent': False, 'mode': 'unconfigured', 'message': 'SMTP credentials are not configured in .env yet'}
    if '@' in cfg['host']:
        return {
            'sent': False,
            'mode': 'error',
            'message': "Invalid SMTP_HOST in .env (looks like an email address; use a mail server like 'smtp.gmail.com').",
        }

    msg = EmailMessage()
    msg['Subject'] = subject
    msg['From'] = cfg['from_addr']
    msg['To'] = ', '.join(recipients)
    msg.set_content(text_body)
    if html_body:
        msg.add_alternative(html_body, subtype='html')

    try:
        if cfg['use_ssl']:
            with smtplib.SMTP_SSL(cfg['host'], cfg['port'], timeout=12) as server:
                if cfg['user'] and cfg['password']:
                    server.login(cfg['user'], cfg['password'])
                server.send_message(msg)
        else:
            with smtplib.SMTP(cfg['host'], cfg['port'], timeout=12) as server:
                server.ehlo()
                if cfg['use_tls']:
                    server.starttls()
                    server.ehlo()
                if cfg['user'] and cfg['password']:
                    server.login(cfg['user'], cfg['password'])
                server.send_message(msg)
        return {'sent': True, 'mode': 'smtp', 'message': f'Email delivered via {cfg["host"]}'}
    except Exception as exc:
        return {'sent': False, 'mode': 'error', 'message': f'SMTP delivery failed: {type(exc).__name__}'}


def send_otp_email(to_email, code, expires_minutes=10):
    cfg = get_smtp_config()
    subject = f"Your BuildersFrame Verification Code: {code}"
    text_body = (
        f"Your BuildersFrame 6-digit verification code is: {code}\n\n"
        f"This code expires in {expires_minutes} minutes.\n"
        "Enter this code on the verification page to continue.\n\n"
        "If you did not request this code, you can safely ignore this message.\n"
    )
    html_body = (
        "<div style=\"font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width:520px; margin:0 auto; padding:24px; color:#16241B; background:#FAF9EF; border:1px solid #DDD0C1; border-radius:12px;\">"
        "<p style=\"font-size:12px; font-weight:700; letter-spacing:0.08em; text-transform:uppercase; color:#445749; margin:0 0 8px 0;\">BuildersFrame Verification</p>"
        "<h2 style=\"margin:0 0 12px 0; font-size:20px; color:#16241B;\">Confirm your 6-digit OTP</h2>"
        "<p style=\"margin:0 0 18px 0; font-size:14px; color:#2B3A2F;\">Use this one-time passcode to complete your BuildersFrame sign in or registration:</p>"
        f"<div style=\"font-family:monospace; font-size:28px; font-weight:700; letter-spacing:6px; text-align:center; padding:14px 18px; background:#FFFFFF; border:1px solid #8FA187; border-radius:8px; color:#16241B; margin:0 0 18px 0;\">{code}</div>"
        f"<p style=\"margin:0; font-size:13px; color:#445749;\">This code expires in <strong>{expires_minutes} minutes</strong>. Never share it with anyone.</p>"
        "</div>"
    )
    res = send_email(to_email, subject, text_body, html_body=html_body)
    if res['sent']:
        return {'delivery_mode': 'smtp', 'expires_in_minutes': expires_minutes}

    # Opt-in local development fallback: print the code in the SERVER console only (never sent to the browser).
    if not is_smtp_ready(cfg) and _parse_bool(os.environ.get('BF_DEV_OTP_CONSOLE'), False):
        print(f"\n[DEV OTP] SMTP not configured -> code for {to_email}: {code} (valid {expires_minutes} min)\n", flush=True)
        return {'delivery_mode': 'dev_console', 'expires_in_minutes': expires_minutes}

    # Real-time SMTP only: never expose OTP codes or internal .env details to the browser
    error_msg = (
        res['message']
        if is_smtp_ready(cfg)
        else 'Email verification service is currently unavailable. Please try again later.'
    )
    return {
        'delivery_mode': 'smtp_error',
        'expires_in_minutes': expires_minutes,
        'error': error_msg,
    }


def send_submission_notification(submission_code, category, submitted_at_iso):
    """
    Notify REVIEWER_EMAIL that a new real-world problem was submitted.
    Keeps full submission details strictly inside the protected admin review page.
    """
    cfg = get_smtp_config()
    if not cfg['reviewer_emails']:
        return {
            'notified': False,
            'mode': 'unconfigured',
            'message': 'REVIEWER_EMAIL is not configured; submission stored safely as pending.',
        }

    review_url = f"{cfg['site_base_url']}/review"
    subject = f"[BuildersFrame] New Problem Pending Review ({submission_code})"
    text_body = (
        "Hello BuildersFrame Reviewer,\n\n"
        "A new real-world problem submission has been received and saved with status 'pending'.\n\n"
        f"Reference Code : {submission_code}\n"
        f"Category       : {category}\n"
        f"Received (UTC) : {submitted_at_iso}\n\n"
        "Full submission details are kept private in the protected admin review queue.\n"
        f"Sign in and review here: {review_url}\n"
    )
    html_body = (
        "<div style=\"font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color:#16241B; line-height:1.55;\">"
        "<h2 style=\"margin:0 0 12px 0; color:#16241B;\">New Real-World Problem Pending Review</h2>"
        "<p>A new submission has been saved to the private review queue with status <strong>pending</strong>.</p>"
        "<ul style=\"padding-left:18px;\">"
        f"<li><strong>Reference Code:</strong> {submission_code}</li>"
        f"<li><strong>Category:</strong> {category}</li>"
        f"<li><strong>Received (UTC):</strong> {submitted_at_iso}</li>"
        "</ul>"
        "<p>To protect submitter privacy and unverified content, full details are only visible inside the protected admin review area.</p>"
        f"<p><a href=\"{review_url}\" style=\"display:inline-block; padding:10px 18px; background:#16241B; color:#FAF9EF; text-decoration:none; border-radius:6px; font-weight:600;\">Open Protected Admin Review Queue →</a></p>"
        "</div>"
    )
    res = send_email(cfg['reviewer_emails'], subject, text_body, html_body=html_body)
    return {
        'notified': res['sent'],
        'mode': res['mode'],
        'message': res['message'],
    }


def _clean_env_value(value):
    return str(value or '').replace('\r', '').replace('\n', '').strip()


def get_smtp_ui_status():
    """Return secret-free SMTP status fields for the local /login SMTP configuration panel."""
    cfg = get_smtp_config()
    host = cfg['host']
    host_valid = bool(host) and '@' not in host and not any(ch.isspace() for ch in host)
    ready = is_smtp_ready(cfg)
    issue_hint = ''
    if host and '@' in host:
        issue_hint = "SMTP Host is currently an email address. Change it to your mail server (for example 'smtp.gmail.com')."
    elif not ready:
        issue_hint = 'Enter your sender Gmail address and 16-character Google App Password below to save to .env.'

    return {
        'smtp_configured': ready,
        'host_valid': host_valid,
        'smtp_host': host or 'smtp.gmail.com',
        'smtp_port': cfg['port'],
        'smtp_user': cfg['user'],
        'smtp_from': cfg['from_addr'] if cfg['user'] else '',
        'reviewer_email': cfg['reviewer_emails'][0] if cfg['reviewer_emails'] else cfg['user'],
        'has_password': bool(cfg['password']),
        'issue_hint': issue_hint,
    }


def save_smtp_env_config(host, port, user, password='', from_addr='', reviewer_email='', env_path=None):
    """Validate and persist SMTP configuration to local .env (preserving non-SMTP keys and secrets)."""
    global _LAST_ENV_MTIME, _DOTENV_KEYS
    env_path = env_path or ENV_FILE_PATH

    clean_host = _clean_env_value(host) or 'smtp.gmail.com'
    if '@' in clean_host or any(ch.isspace() for ch in clean_host) or '=' in clean_host:
        raise ValueError("SMTP Host must be a server hostname (for example 'smtp.gmail.com'), not an email address.")

    try:
        clean_port = int(str(port or 587).strip())
        if not (1 <= clean_port <= 65535):
            raise ValueError
    except (TypeError, ValueError) as exc:
        raise ValueError("SMTP Port must be a valid number between 1 and 65535.") from exc

    clean_user = _clean_env_value(user)
    if not clean_user or '@' not in clean_user:
        raise ValueError("Enter a valid sender email address for SMTP Username.")

    clean_from = _clean_env_value(from_addr) or f"BuildersFrame <{clean_user}>"
    clean_reviewer = _clean_env_value(reviewer_email) or clean_user
    if '@' not in clean_reviewer:
        raise ValueError("Reviewer email must be a valid email address (or leave blank to use sender email).")

    existing_kv = {}
    if os.path.exists(env_path):
        with open(env_path, 'r', encoding='utf-8') as f:
            for raw_line in f:
                s = raw_line.strip()
                if not s or s.startswith('#') or '=' not in s:
                    continue
                k, v = s.split('=', 1)
                existing_kv[k.strip()] = v.strip()

    clean_pass = _clean_env_value(password)
    if not clean_pass:
        clean_pass = existing_kv.get('SMTP_PASS', '')
    if not clean_pass and clean_host.lower() not in ('localhost', '127.0.0.1', '::1'):
        raise ValueError("Enter your SMTP Password / 16-character Google App Password.")

    use_ssl = 'true' if clean_port == 465 else 'false'
    use_tls = 'false' if clean_port == 465 else 'true'

    merged = {
        'PORT': existing_kv.get('PORT', '8000'),
        'SITE_BASE_URL': existing_kv.get('SITE_BASE_URL', 'http://localhost:8000'),
        'SMTP_HOST': clean_host,
        'SMTP_PORT': str(clean_port),
        'SMTP_USER': clean_user,
        'SMTP_PASS': clean_pass,
        'SMTP_FROM': clean_from,
        'SMTP_USE_TLS': use_tls,
        'SMTP_USE_SSL': use_ssl,
        'REVIEWER_EMAIL': clean_reviewer,
        'BUILDERSFRAME_DEV_KEY': existing_kv.get('BUILDERSFRAME_DEV_KEY', 'BF-DEV-2026'),
    }
    for k, v in existing_kv.items():
        if k not in merged:
            merged[k] = v

    lines = [
        '# BuildersFrame Local Runtime Environment (.env — gitignored)',
        f"PORT={merged['PORT']}",
        f"SITE_BASE_URL={merged['SITE_BASE_URL']}",
        '',
        '# SMTP Provider Settings (Real-Time OTP & Admin Review Notifications)',
        f"SMTP_HOST={merged['SMTP_HOST']}",
        f"SMTP_PORT={merged['SMTP_PORT']}",
        f"SMTP_USER={merged['SMTP_USER']}",
        f"SMTP_PASS={merged['SMTP_PASS']}",
        f"SMTP_FROM={merged['SMTP_FROM']}",
        f"SMTP_USE_TLS={merged['SMTP_USE_TLS']}",
        f"SMTP_USE_SSL={merged['SMTP_USE_SSL']}",
        '',
        '# Protected Admin Review Notification Inbox',
        f"REVIEWER_EMAIL={merged['REVIEWER_EMAIL']}",
        '',
        '# Reviewer Fallback Key (keep private in production)',
        f"BUILDERSFRAME_DEV_KEY={merged['BUILDERSFRAME_DEV_KEY']}",
    ]
    for k, v in merged.items():
        if k not in (
            'PORT', 'SITE_BASE_URL', 'SMTP_HOST', 'SMTP_PORT', 'SMTP_USER',
            'SMTP_PASS', 'SMTP_FROM', 'SMTP_USE_TLS', 'SMTP_USE_SSL',
            'REVIEWER_EMAIL', 'BUILDERSFRAME_DEV_KEY',
        ):
            lines.append(f"{k}={v}")

    parent = os.path.dirname(env_path)
    if parent:
        os.makedirs(parent, exist_ok=True)
    with open(env_path, 'w', encoding='utf-8') as f:
        f.write('\n'.join(lines) + '\n')
    try:
        os.chmod(env_path, 0o600)
    except OSError:
        pass

    for k in ('SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM', 'SMTP_USE_TLS', 'SMTP_USE_SSL', 'REVIEWER_EMAIL'):
        os.environ[k] = merged[k]
        _DOTENV_KEYS.add(k)
    try:
        _LAST_ENV_MTIME = os.path.getmtime(env_path)
    except OSError:
        _LAST_ENV_MTIME = None

    return get_smtp_ui_status()


def test_smtp_login(cfg=None):
    """Verify SMTP connection and authentication credentials without delivering a test email."""
    cfg = cfg or get_smtp_config()
    if '@' in cfg['host']:
        return {
            'ok': False,
            'message': "Invalid SMTP Host in .env (looks like an email address; use a mail server like 'smtp.gmail.com').",
        }
    if not is_smtp_ready(cfg):
        return {
            'ok': False,
            'message': 'SMTP host, sender email, and password/App Password are required.',
        }

    try:
        if cfg['use_ssl']:
            with smtplib.SMTP_SSL(cfg['host'], cfg['port'], timeout=12) as server:
                if cfg['user'] and cfg['password']:
                    server.login(cfg['user'], cfg['password'])
        else:
            with smtplib.SMTP(cfg['host'], cfg['port'], timeout=12) as server:
                server.ehlo()
                if cfg['use_tls']:
                    server.starttls()
                    server.ehlo()
                if cfg['user'] and cfg['password']:
                    server.login(cfg['user'], cfg['password'])
        return {'ok': True, 'message': f"Connected and authenticated cleanly with {cfg['host']}:{cfg['port']}."}
    except smtplib.SMTPAuthenticationError:
        return {
            'ok': False,
            'message': 'SMTP authentication failed. For Gmail, enable 2-Step Verification and use a 16-character Google App Password (not your regular Gmail password).',
        }
    except Exception as exc:
        return {
            'ok': False,
            'message': f"Saved to .env, but SMTP verification failed: {type(exc).__name__} ({exc}).",
        }


def dev_otp_enabled():
    return _parse_bool(os.environ.get('BF_DEV_OTP_CONSOLE'), False)
