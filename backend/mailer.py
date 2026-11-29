import os
import smtplib
from email.message import EmailMessage

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ENV_FILE_PATH = os.path.join(BASE_DIR, '.env')


def load_dotenv_if_present(env_path=ENV_FILE_PATH):
    """Load simple KEY=VALUE lines from local .env without overriding explicit OS environment variables."""
    if not os.path.exists(env_path):
        return
    try:
        with open(env_path, 'r', encoding='utf-8') as f:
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
                    os.environ.setdefault(key, val)
    except OSError:
        pass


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
    host = os.environ.get('SMTP_HOST', '').strip()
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
        'smtp_configured': bool(host),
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
    if not cfg['host']:
        return {'sent': False, 'mode': 'unconfigured', 'message': 'SMTP_HOST environment variable is not configured'}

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

    # Security guard: if SMTP IS configured and delivery fails, do NOT leak the OTP back to browser
    if cfg['host']:
        return {
            'delivery_mode': 'smtp_error',
            'expires_in_minutes': expires_minutes,
            'error': res['message'],
        }

    allow_preview = _parse_bool(os.environ.get('ALLOW_LOCAL_OTP_PREVIEW'), default=True)
    if not allow_preview:
        return {
            'delivery_mode': 'smtp_error',
            'expires_in_minutes': expires_minutes,
            'error': 'SMTP is not configured and local preview is disabled.',
        }

    return {
        'delivery_mode': 'local_preview',
        'dev_otp_preview': code,
        'expires_in_minutes': expires_minutes,
        'notice': res['message'],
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
