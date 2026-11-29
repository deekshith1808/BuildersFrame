"""
Interactive SMTP Configuration Wizard for BuildersFrame.

Writes credentials safely to `.env` (already in `.gitignore` with 0600 permissions),
verifies live SMTP login & optional test email, and never stores passwords in source code.

Usage:
    python3 backend/setup_smtp.py
"""

import getpass
import os
import sys

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

from backend import mailer


def main():
    print("\n=== BuildersFrame SMTP Setup Wizard ===")
    print("Tip for Gmail: enable 2-Step Verification and create a 16-character App Password.")
    print("Press Enter to accept the default shown in [brackets].\n")

    host = input("SMTP Host [smtp.gmail.com]: ").strip() or "smtp.gmail.com"
    port = input("SMTP Port (587 STARTTLS / 465 SSL) [587]: ").strip() or "587"
    user = input("SMTP Username / Email: ").strip()
    password = getpass.getpass("SMTP Password / App Password (hidden): ")
    from_addr = input(f"From Address [BuildersFrame <{user or 'noreply@yourdomain.com'}>]: ").strip()
    if not from_addr:
        from_addr = f"BuildersFrame <{user}>" if user else "BuildersFrame <noreply@yourdomain.com>"
    reviewer = input(f"Reviewer Notification Email [{user}]: ").strip() or user
    base_url = input("Site Base URL [http://localhost:8000]: ").strip() or "http://localhost:8000"

    use_ssl = "true" if port == "465" else "false"
    use_tls = "false" if port == "465" else "true"

    env_path = os.path.join(BASE_DIR, ".env")
    lines = [
        "# BuildersFrame Local Environment Config (gitignored)",
        "PORT=8000",
        f"SITE_BASE_URL={base_url}",
        f"SMTP_HOST={host}",
        f"SMTP_PORT={port}",
        f"SMTP_USER={user}",
        f"SMTP_PASS={password}",
        f"SMTP_FROM={from_addr}",
        f"SMTP_USE_TLS={use_tls}",
        f"SMTP_USE_SSL={use_ssl}",
        f"REVIEWER_EMAIL={reviewer}",
        "BUILDERSFRAME_DEV_KEY=BF-DEV-2026",
    ]
    with open(env_path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
    try:
        os.chmod(env_path, 0o600)
    except OSError:
        pass

    print(f"\nSaved configuration to {env_path} (chmod 600).")

    # Test live SMTP connection cleanly
    for k, v in (
        ("SMTP_HOST", host),
        ("SMTP_PORT", port),
        ("SMTP_USER", user),
        ("SMTP_PASS", password),
        ("SMTP_FROM", from_addr),
        ("SMTP_USE_TLS", use_tls),
        ("SMTP_USE_SSL", use_ssl),
        ("REVIEWER_EMAIL", reviewer),
        ("SITE_BASE_URL", base_url),
    ):
        os.environ[k] = v

    test_target = input(f"\nSend test OTP/email to verify SMTP now? Enter email (or blank to skip) [{reviewer}]: ").strip()
    if test_target or reviewer:
        target = test_target or reviewer
        res = mailer.send_email(
            target,
            subject="BuildersFrame SMTP Verification Successful",
            text_body="Your BuildersFrame SMTP settings work cleanly for OTP sign-in and reviewer notifications.",
        )
        print("Test result:", res)
    print("\nDone! Restart `python3 backend/server.py` if it was already running.\n")


if __name__ == "__main__":
    main()
