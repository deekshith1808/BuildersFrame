import asyncio
import contextlib
import inspect
import json
import os
import re
import tempfile
import time
import unittest
from unittest.mock import patch
import tornado.concurrent
import tornado.httputil

from backend import database, mailer, server


class _InMemoryConnection(tornado.httputil.HTTPConnection):
    def __init__(self):
        self.status_code = 200
        self.headers = tornado.httputil.HTTPHeaders()
        self.chunks = []
        self.done = asyncio.Event()

    def write_headers(self, start_line, headers, chunk=None):
        self.status_code = start_line.code
        self.headers = headers
        if chunk:
            self.chunks.append(chunk)
        f = tornado.concurrent.Future()
        f.set_result(None)
        return f

    def write(self, chunk):
        self.chunks.append(chunk)
        f = tornado.concurrent.Future()
        f.set_result(None)
        return f

    def finish(self):
        self.done.set()

    def set_close_callback(self, callback):
        pass


def dispatch_tornado(app, path, method='GET', body=None, headers=None):
    async def _run():
        conn = _InMemoryConnection()
        hdrs = tornado.httputil.HTTPHeaders(headers or {})
        if 'Host' not in hdrs:
            hdrs['Host'] = 'localhost'
        body_bytes = body.encode('utf-8') if isinstance(body, str) else (body or b'')
        if body_bytes and 'Content-Length' not in hdrs:
            hdrs['Content-Length'] = str(len(body_bytes))
        start_line = tornado.httputil.RequestStartLine(method, path, 'HTTP/1.1')
        req = tornado.httputil.HTTPServerRequest(
            start_line=start_line,
            headers=hdrs,
            body=body_bytes,
            connection=conn,
        )
        delegate = app.find_handler(req)
        res = delegate.headers_received(start_line, req.headers)
        if inspect.isawaitable(res):
            await res
        if body_bytes:
            res = delegate.data_received(body_bytes)
            if inspect.isawaitable(res):
                await res
        res = delegate.finish()
        if inspect.isawaitable(res):
            await res
        await asyncio.wait_for(conn.done.wait(), timeout=5.0)
        return conn.status_code, conn.headers, b''.join(conn.chunks)

    return asyncio.run(_run())


@contextlib.contextmanager
def mock_smtp_delivery():
    """Patch SMTP transport in tests and capture all sent EmailMessage objects."""
    sent_messages = []

    class _DummySMTP:
        def __init__(self, host, port, timeout=12):
            self.host = host
            self.port = port

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return False

        def ehlo(self):
            pass

        def starttls(self):
            pass

        def login(self, user, password):
            pass

        def send_message(self, msg):
            sent_messages.append(msg)

    env_patch = {
        'SMTP_HOST': 'smtp.example-relay.test',
        'SMTP_PORT': '587',
        'SMTP_USER': 'mailer@buildersframe.test',
        'SMTP_PASS': 'super-secret-smtp-password',
        'SMTP_FROM': 'BuildersFrame <noreply@buildersframe.test>',
        'REVIEWER_EMAIL': 'chief-reviewer@buildersframe.test',
        'SITE_BASE_URL': 'https://buildersframe.test',
    }
    with patch.dict(os.environ, env_patch, clear=False), patch.object(mailer.smtplib, 'SMTP', _DummySMTP):
        yield sent_messages


def extract_otp_from_email(msg):
    """Extract the 6-digit OTP code from a captured plaintext email body."""
    plain = msg.get_body(preferencelist=('plain',)).get_content()
    return re.search(r'\b(\d{6})\b', plain).group(1)


class TestBuildersFrameAPI(unittest.TestCase):
    def setUp(self):
        self._tmpdir = tempfile.TemporaryDirectory()
        self._orig_db_path = database.DB_PATH
        database.DB_PATH = os.path.join(self._tmpdir.name, 'api_test.db')
        server.SUBMISSION_RATE_LIMITER.clear()
        database.init_db()
        self.app = server.make_app()

    def tearDown(self):
        server.SUBMISSION_RATE_LIMITER.clear()
        database.DB_PATH = self._orig_db_path
        self._tmpdir.cleanup()

    def test_pages_and_catalog_endpoints(self):
        code, hdrs, body = dispatch_tornado(self.app, '/legacy-index.html')
        assert code == 200
        assert b'BuildersFrame' in body
        assert b'hackathonClosedToggleBtn' in body
        assert b'aria-pressed="false"' in body
        assert b'data-stage="exploring"' in body
        assert b'data-stage="validating"' in body
        assert b'data-stage="building"' in body
        assert b'data-stage="accomplished"' in body
        assert b'modalStackStageSelect' in body
        assert b'bfIntroOverlay' in body
        assert b'bfIntroCanvas' in body
        assert b'bfIntroSkipBtn' in body
        assert 'no-store' in hdrs.get('Cache-Control', '')

        code, _, body = dispatch_tornado(self.app, '/legacy-login.html')
        assert code == 200
        assert b'Sign In' in body
        assert b'loginLoadingOverlay' in body

        code, hdrs, body = dispatch_tornado(self.app, '/api/problems')
        assert code == 200
        assert hdrs.get('X-Content-Type-Options') == 'nosniff'
        assert hdrs.get('X-Frame-Options') == 'SAMEORIGIN'
        probs_data = json.loads(body)
        assert probs_data['status'] == 'success'
        assert probs_data['count'] >= 180

        code, _, body = dispatch_tornado(self.app, '/api/hackathons')
        assert code == 200
        hacks_data = json.loads(body)
        assert hacks_data['count'] >= 35

    def test_stack_brief_and_community_endpoints(self):
        # Reject invalid stage cleanly
        code, _, _ = dispatch_tornado(
            self.app,
            '/api/stack',
            method='POST',
            body=json.dumps({'user_id': 'student-local-session', 'problem_id': 'sih-1601', 'stage': 'invalid_stage'}),
        )
        assert code == 400

        # Save directly into validating with tags, then drag/move to building without losing tags
        code, _, body = dispatch_tornado(
            self.app,
            '/api/stack',
            method='POST',
            body=json.dumps({
                'user_id': 'student-local-session',
                'problem_id': 'sih-1601',
                'stage': 'validating',
                'tags': ['priority'],
            }),
        )
        assert code == 200
        assert json.loads(body)['status'] == 'success'

        code, _, _ = dispatch_tornado(
            self.app,
            '/api/stack',
            method='POST',
            body=json.dumps({'user_id': 'student-local-session', 'problem_id': 'sih-1601', 'stage': 'building'}),
        )
        assert code == 200

        code, _, body = dispatch_tornado(self.app, '/api/stack?user_id=student-local-session')
        assert code == 200
        stack_rows = json.loads(body)['stack']
        assert any(
            r['problem_id'] == 'sih-1601' and r['stage'] == 'building' and r['tags'] == ['priority']
            for r in stack_rows
        )

        code, _, body = dispatch_tornado(
            self.app,
            '/api/project-brief',
            method='POST',
            body=json.dumps({'problem_id': 'sih-1601', 'team_name': 'UnitTest Squad'}),
        )
        assert code == 200
        assert 'SIH1601' in json.loads(body)['markdown']

        code, _, _ = dispatch_tornado(self.app, '/api/stack?user_id=student-local-session&problem_id=sih-1601', method='DELETE')
        assert code == 200

    def test_create_problem_and_auth_session_lifecycle(self):
        with mock_smtp_delivery() as sent_messages:
            # 1. Register new student account (requires real-time SMTP OTP confirmation before creating session)
            reg_body = json.dumps({
                'full_name': 'Priya Test',
                'email': 'priya@kpriet.ac.in',
                'password': 'password123',
                'college': 'KPRIET',
                'level': 'Intermediate',
                'skills': ['Python', 'React', 'FastAPI'],
                'domains': ['Smart Education'],
                'location': 'Coimbatore, Tamil Nadu',
                'team_size': 3,
            })
            code, hdrs, body = dispatch_tornado(self.app, '/api/auth/register', method='POST', body=reg_body)
            assert code == 200
            reg_data = json.loads(body)
            assert reg_data['status'] == 'otp_required'
            assert reg_data['otp_required'] is True
            assert reg_data['authenticated'] is False
            assert reg_data['delivery_mode'] == 'smtp'
            assert 'dev_otp_preview' not in reg_data
            assert len(sent_messages) == 1
            otp_code = extract_otp_from_email(sent_messages[-1])
            assert len(otp_code) == 6 and otp_code.isdigit()

            # 1b. Wrong OTP must fail
            code, _, body = dispatch_tornado(
                self.app,
                '/api/auth/verify-otp',
                method='POST',
                body=json.dumps({'email': 'priya@kpriet.ac.in', 'purpose': 'register', 'code': '000000'}),
            )
            assert code == 401

            # 1c. Confirm valid OTP activates session cookie
            code, hdrs, body = dispatch_tornado(
                self.app,
                '/api/auth/verify-otp',
                method='POST',
                body=json.dumps({'email': 'priya@kpriet.ac.in', 'purpose': 'register', 'code': otp_code}),
            )
            assert code == 200
            verify_data = json.loads(body)
            assert verify_data['authenticated'] is True
            cookie = hdrs.get('Set-Cookie', '').split(';', 1)[0]
            assert 'bf_session=' in cookie

            # 2. Check /api/auth/me with session cookie
            code, _, body = dispatch_tornado(self.app, '/api/auth/me', headers={'Cookie': cookie})
            assert code == 200
            me_data = json.loads(body)
            assert me_data['authenticated'] is True
            assert me_data['user']['email'] == 'priya@kpriet.ac.in'

            # 2b. Check Email OTP Login flow via real-time SMTP
            code, _, body = dispatch_tornado(
                self.app,
                '/api/auth/send-otp',
                method='POST',
                body=json.dumps({'email': 'priya@kpriet.ac.in', 'purpose': 'login'}),
            )
            assert code == 200
            send_otp_data = json.loads(body)
            assert send_otp_data['delivery_mode'] == 'smtp'
            assert 'dev_otp_preview' not in send_otp_data
            login_otp = extract_otp_from_email(sent_messages[-1])
            code, login_hdrs, body = dispatch_tornado(
                self.app,
                '/api/auth/verify-otp',
                method='POST',
                body=json.dumps({'email': 'priya@kpriet.ac.in', 'purpose': 'login', 'code': login_otp}),
            )
            assert code == 200
            assert json.loads(body)['authenticated'] is True

            # 3. Student submits new problem -> enters private pending queue
            new_prob = json.dumps({
                'code': 'BF901',
                'title': 'Campus Energy Audit Tracker',
                'domain': 'Renewable Energy',
                'category': 'Software',
                'difficulty': 'Beginner',
                'summary': 'Track lab AC and lighting idle draw across academic blocks.',
                'required_skills': ['Python', 'React'],
            })
            code, _, body = dispatch_tornado(self.app, '/api/problems', method='POST', headers={'Cookie': cookie}, body=new_prob)
            assert code == 200
            created = json.loads(body)
            assert created['code'] == 'BF901'
            assert created['moderation_status'] == 'pending'
            created_id = created['id']

            # Public catalog and detail endpoint must NOT expose pending submission
            _, _, list_body = dispatch_tornado(self.app, '/api/problems')
            assert json.loads(list_body)['count'] == 180
            pub_detail_code, _, _ = dispatch_tornado(self.app, f'/api/problems/{created_id}')
            assert pub_detail_code == 404

            # Unauthenticated & student callers cannot read pending queue
            code, _, _ = dispatch_tornado(self.app, '/api/problems/pending')
            assert code == 401
            code, _, _ = dispatch_tornado(self.app, '/api/problems/pending', headers={'Cookie': cookie})
            assert code == 403

            # Non-developer student cannot publish without dev credentials
            code, _, _ = dispatch_tornado(
                self.app,
                '/api/problems/review',
                method='POST',
                headers={'Cookie': cookie},
                body=json.dumps({'problem_id': created_id, 'action': 'publish'}),
            )
            assert code == 403

            # Website developer logs in -> requires 6-digit email OTP before session cookie is issued
            code, dev_hdrs, dev_login_body = dispatch_tornado(
                self.app,
                '/api/auth/login',
                method='POST',
                body=json.dumps({'email': 'dev@buildersframe.local', 'password': 'devreview2026'}),
            )
            assert code == 200
            dev_login_data = json.loads(dev_login_body)
            assert dev_login_data['otp_required'] is True
            assert dev_login_data['authenticated'] is False
            assert dev_login_data['delivery_mode'] == 'smtp'
            assert 'dev_otp_preview' not in dev_login_data
            assert 'bf_session=' not in dev_hdrs.get('Set-Cookie', '')

            dev_otp = extract_otp_from_email(sent_messages[-1])
            code, dev_hdrs, dev_verify_body = dispatch_tornado(
                self.app,
                '/api/auth/verify-otp',
                method='POST',
                body=json.dumps({'email': 'dev@buildersframe.local', 'purpose': 'login', 'code': dev_otp}),
            )
            assert code == 200
            assert json.loads(dev_verify_body)['user']['is_developer'] is True
            dev_cookie = dev_hdrs.get('Set-Cookie', '').split(';', 1)[0]

            code, _, pending_body = dispatch_tornado(self.app, '/api/problems/pending', headers={'Cookie': dev_cookie})
            assert code == 200
            pending_data = json.loads(pending_body)
            assert pending_data['pending_count'] == 1
            assert pending_data['problems'][0]['code'] == 'BF901'

            code, _, review_body = dispatch_tornado(
                self.app,
                '/api/problems/review',
                method='POST',
                headers={'Cookie': dev_cookie},
                body=json.dumps({'problem_id': created_id, 'action': 'approve', 'review_notes': 'Verified feasible'}),
            )
            assert code == 200
            review_data = json.loads(review_body)
            assert review_data['moderation_status'] == 'approved'
            assert review_data['pending_count'] == 0

        # Public catalog now includes BF901 (181 problems) without leaking submitter_email
        _, _, published_list_body = dispatch_tornado(self.app, '/api/problems')
        pub_list = json.loads(published_list_body)
        assert pub_list['count'] == 181
        bf901_pub = next(p for p in pub_list['problems'] if p['code'] == 'BF901')
        assert 'submitter_email' not in bf901_pub

        # 4. Run profile-aware recommendations & starter planner
        code, _, body = dispatch_tornado(
            self.app,
            '/api/recommendations',
            method='POST',
            headers={'Cookie': cookie},
            body=json.dumps({'level': 'Intermediate', 'skills': ['Python', 'React'], 'domains': ['Renewable Energy'], 'team_size': 3}),
        )
        assert code == 200
        rec_data = json.loads(body)
        assert rec_data['authenticated'] is True
        assert len(rec_data['ranked_problems']) == 181
        assert 'score_breakdown' in rec_data['ranked_problems'][0]['personalization']

        code, _, body = dispatch_tornado(
            self.app,
            '/api/ai-agent/analyze',
            method='POST',
            headers={'Cookie': cookie},
            body=json.dumps({'problem_id': 'BF901'}),
        )
        assert code == 200
        analyze_data = json.loads(body)
        assert 'profile_tailoring' in analyze_data['research_report']

        # 5. Logout clears session
        code, _, _ = dispatch_tornado(self.app, '/api/auth/logout', method='POST', headers={'Cookie': cookie}, body='{}')
        assert code == 200
        _, _, me_after_body = dispatch_tornado(self.app, '/api/auth/me', headers={'Cookie': cookie})
        assert json.loads(me_after_body)['authenticated'] is False

    def test_real_world_submission_spam_smtp_and_protected_review(self):
        # 1. Public /submit renders; /review redirects anonymous users to /login?next=/review
        code, _, body = dispatch_tornado(self.app, '/submit')
        assert code == 200
        assert b'Submit a real-world problem' in body

        code, hdrs, _ = dispatch_tornado(self.app, '/review')
        assert code == 302
        assert '/login?next=/review' in hdrs.get('Location', '')

        # 2. Validation & anti-spam checks
        # Short title/description rejected
        code, _, _ = dispatch_tornado(
            self.app,
            '/api/submissions',
            method='POST',
            body=json.dumps({'title': 'Too', 'description': 'Short'}),
        )
        assert code == 400

        # Invalid URL scheme rejected
        code, _, _ = dispatch_tornado(
            self.app,
            '/api/submissions',
            method='POST',
            body=json.dumps({
                'title': 'Unsafe Link Real World Challenge',
                'description': 'Detailed description exceeding the minimum character limit cleanly.',
                'source_url': 'javascript:alert(1)'
            }),
        )
        assert code == 400

        # Honeypot triggered -> rejected
        code, _, _ = dispatch_tornado(
            self.app,
            '/api/submissions',
            method='POST',
            body=json.dumps({
                'title': 'Spam Bot Challenge Title',
                'description': 'Detailed description exceeding minimum character count for spam check.',
                'company_website': 'https://spam-bot.invalid'
            }),
        )
        assert code == 400

        # Instant form submit (<1.5s) rejected
        code, _, _ = dispatch_tornado(
            self.app,
            '/api/submissions',
            method='POST',
            body=json.dumps({
                'title': 'Fast Bot Submission Title',
                'description': 'Detailed description exceeding minimum character count for timing check.',
                'form_loaded_at': time.time() - 0.1
            }),
        )
        assert code == 400

        # 3. Valid public submission with mocked SMTP delivery to REVIEWER_EMAIL
        sent_messages = []

        class _DummySMTP:
            def __init__(self, host, port, timeout=12):
                self.host = host
                self.port = port
            def __enter__(self):
                return self
            def __exit__(self, exc_type, exc, tb):
                return False
            def ehlo(self):
                pass
            def starttls(self):
                pass
            def login(self, user, password):
                pass
            def send_message(self, msg):
                sent_messages.append(msg)

        env_patch = {
            'SMTP_HOST': 'smtp.example-relay.test',
            'SMTP_PORT': '587',
            'SMTP_USER': 'mailer@buildersframe.test',
            'SMTP_PASS': 'super-secret-smtp-password',
            'SMTP_FROM': 'BuildersFrame <noreply@buildersframe.test>',
            'REVIEWER_EMAIL': 'chief-reviewer@buildersframe.test',
            'SITE_BASE_URL': 'https://buildersframe.test',
        }
        with patch.dict(os.environ, env_patch, clear=False), patch.object(mailer.smtplib, 'SMTP', _DummySMTP):
            code, _, body = dispatch_tornado(
                self.app,
                '/api/submissions',
                method='POST',
                body=json.dumps({
                    'title': '<b>Cold-Chain</b> Vegetable Spoilage Alerting',
                    'description': '<script>alert(1)</script>Local mandi cooperatives lose 22% produce overnight due to unmonitored cooling unit failures.',
                    'domain': 'Smart Agriculture',
                    'track_type': 'Both',
                    'location_or_community': 'Pollachi Farmers Cooperative',
                    'source_url': 'https://agmarknet.gov.in/',
                    'submitter_name': 'Karthik',
                    'submitter_email': 'karthik@farm.test',
                    'form_loaded_at': time.time() - 10,
                }),
            )
            assert code == 200
            sub_res = json.loads(body)
            assert sub_res['moderation_status'] == 'pending'
            assert sub_res['notification']['notified'] is True
            assert len(sent_messages) == 1

            sent = sent_messages[0]
            assert sent['To'] == 'chief-reviewer@buildersframe.test'
            sent_plain = sent.get_body(preferencelist=('plain',)).get_content()
            assert 'https://buildersframe.test/review' in sent_plain
            # Sensitive full submission & submitter email stay out of the email notification
            assert 'karthik@farm.test' not in sent_plain
            assert 'unmonitored cooling unit failures' not in sent_plain

            # 4. Protected review workflow: reviewer login sends OTP email -> verify OTP -> /review access
            code, dev_hdrs, dev_login_body = dispatch_tornado(
                self.app,
                '/api/auth/login',
                method='POST',
                body=json.dumps({'email': 'dev@buildersframe.local', 'password': 'devreview2026'}),
            )
            assert code == 200
            dev_login_data = json.loads(dev_login_body)
            assert dev_login_data['otp_required'] is True
            assert dev_login_data['delivery_mode'] == 'smtp'
            assert 'dev_otp_preview' not in dev_login_data
            assert 'bf_session=' not in dev_hdrs.get('Set-Cookie', '')
            assert len(sent_messages) == 2

            otp_mail_body = sent_messages[1].get_body(preferencelist=('plain',)).get_content()
            import re as _re
            otp_digits = _re.search(r'\b(\d{6})\b', otp_mail_body).group(1)

            code, dev_hdrs, dev_verify_body = dispatch_tornado(
                self.app,
                '/api/auth/verify-otp',
                method='POST',
                body=json.dumps({'email': 'dev@buildersframe.local', 'purpose': 'login', 'code': otp_digits}),
            )
            assert code == 200
            assert json.loads(dev_verify_body)['authenticated'] is True
            dev_cookie = dev_hdrs.get('Set-Cookie', '').split(';', 1)[0]

            # Protected /review loads 200 for authorized reviewer
            code, _, review_html = dispatch_tornado(self.app, '/review', headers={'Cookie': dev_cookie})
            assert code == 200
            assert b'Real-World Problem Review Queue' in review_html

            # Email diagnostics never expose SMTP_PASS
            code, _, diag_body = dispatch_tornado(self.app, '/api/admin/email-status', headers={'Cookie': dev_cookie})
            assert code == 200
            assert 'super-secret-smtp-password' not in diag_body.decode('utf-8')
            assert json.loads(diag_body)['email']['smtp_configured'] is True

            # Verify sanitized storage & private submitter_email only in admin API
            code, _, admin_list_body = dispatch_tornado(self.app, '/api/admin/submissions?status=pending', headers={'Cookie': dev_cookie})
            assert code == 200
            pending_rows = json.loads(admin_list_body)['problems']
            target = next(p for p in pending_rows if p['id'] == sub_res['id'])
            assert '<script>' not in target['context']
            assert target['title'] == 'Cold-Chain Vegetable Spoilage Alerting'
            assert target['submitter_email'] == 'karthik@farm.test'

            # Reviewer edits submission & marks needs_changes -> stays hidden publicly
            code, _, edit_body = dispatch_tornado(
                self.app,
                f"/api/admin/submissions/{sub_res['id']}",
                method='PUT',
                headers={'Cookie': dev_cookie},
                body=json.dumps({
                    'title': 'Cold-Chain Produce Spoilage Early Alert',
                    'moderation_status': 'needs_changes',
                    'review_notes': 'Please confirm sensor battery budget.',
                }),
            )
            assert code == 200
            assert json.loads(edit_body)['problem']['moderation_status'] == 'needs_changes'
            _, _, pub_after_edit = dispatch_tornado(self.app, '/api/problems')
            assert json.loads(pub_after_edit)['count'] == 180

            # Reviewer approves submission -> appears on public site
            code, _, app_body = dispatch_tornado(
                self.app,
                '/api/admin/submissions/review',
                method='POST',
                headers={'Cookie': dev_cookie},
                body=json.dumps({'problem_id': sub_res['id'], 'action': 'approve', 'review_notes': 'Approved for catalog'}),
            )
            assert code == 200
            assert json.loads(app_body)['moderation_status'] == 'approved'

            _, _, pub_after_approve = dispatch_tornado(self.app, '/api/problems')
            pub_probs = json.loads(pub_after_approve)['problems']
            assert len(pub_probs) == 181
            assert any(p['title'] == 'Cold-Chain Produce Spoilage Early Alert' for p in pub_probs)

            # 5. Rate limiter blocks > 5 rapid submissions from same IP
            for idx in range(4):
                code, _, _ = dispatch_tornado(
                    self.app,
                    '/api/submissions',
                    method='POST',
                    body=json.dumps({
                        'title': f'Unique Rate Limit Test Problem {idx}',
                        'description': 'Substantive problem description for testing rate limit enforcement cleanly.',
                    }),
                )
                assert code == 200
            code, _, _ = dispatch_tornado(
                self.app,
                '/api/submissions',
                method='POST',
                body=json.dumps({
                    'title': 'Sixth Blocked Rapid Submission Problem',
                    'description': 'Substantive problem description exceeding per-IP sliding window limit.',
                }),
            )
            assert code == 429

    def test_otp_reregistration_and_smtp_failure_non_leakage(self):
        # 1. Without SMTP configured, preview fallback is NOT allowed and no dangling user is left behind
        with patch.dict(os.environ, {'SMTP_HOST': 'smtp.gmail.com', 'SMTP_USER': '', 'SMTP_PASS': ''}, clear=False):
            code, _, uncfg_body = dispatch_tornado(
                self.app,
                '/api/auth/register',
                method='POST',
                body=json.dumps({
                    'full_name': 'Blocked Without SMTP',
                    'email': 'blocked.nosmtp@kpriet.ac.in',
                    'password': 'password123',
                    'college': 'KPRIET',
                }),
            )
            assert code == 502
            uncfg_data = json.loads(uncfg_body)
            assert uncfg_data['status'] == 'error'
            assert 'dev_otp_preview' not in uncfg_data
            conn = database.get_db()
            count = conn.execute("SELECT COUNT(*) FROM users WHERE email = ?", ('blocked.nosmtp@kpriet.ac.in',)).fetchone()[0]
            conn.close()
            assert count == 0

            code, _, uncfg_login = dispatch_tornado(
                self.app,
                '/api/auth/send-otp',
                method='POST',
                body=json.dumps({'email': 'dev@buildersframe.local', 'purpose': 'login'}),
            )
            assert code == 502
            assert 'dev_otp_preview' not in json.loads(uncfg_login)

        # 2. Incomplete unverified registration with SMTP active can be resumed without 409 lock-out
        with mock_smtp_delivery() as sent_messages:
            reg_payload = {
                'full_name': 'Arjun Unverified',
                'email': 'arjun.retry@kpriet.ac.in',
                'password': 'password123',
                'college': 'KPRIET',
            }
            code, _, body = dispatch_tornado(self.app, '/api/auth/register', method='POST', body=json.dumps(reg_payload))
            assert code == 200
            reg1 = json.loads(body)
            assert reg1['otp_required'] is True
            assert reg1['delivery_mode'] == 'smtp'
            assert 'dev_otp_preview' not in reg1

            reg_payload['full_name'] = 'Arjun RetryUpdated'
            code, _, body = dispatch_tornado(self.app, '/api/auth/register', method='POST', body=json.dumps(reg_payload))
            assert code == 200
            reg2 = json.loads(body)
            assert reg2['otp_required'] is True
            assert reg2['delivery_mode'] == 'smtp'
            assert len(sent_messages) == 2

        # 3. When real SMTP credentials are set and SMTP fails, OTP must NEVER leak back to browser
        class _FailingSMTP:
            def __init__(self, host, port, timeout=12):
                raise OSError('SMTP connection refused')

        with patch.dict(
            os.environ,
            {'SMTP_HOST': 'smtp.gmail.com', 'SMTP_PORT': '587', 'SMTP_USER': 'sender@gmail.com', 'SMTP_PASS': 'badpass'},
            clear=False,
        ), patch.object(mailer.smtplib, 'SMTP', _FailingSMTP):
            code, _, err_body = dispatch_tornado(
                self.app,
                '/api/auth/login',
                method='POST',
                body=json.dumps({'email': 'dev@buildersframe.local', 'password': 'devreview2026'}),
            )
            assert code == 502
            err_data = json.loads(err_body)
            assert 'dev_otp_preview' not in err_data
            assert err_data['status'] == 'error'

        # 4. Partial .env (host set, empty user/pass) reports not ready
        assert mailer.is_smtp_ready({'host': 'smtp.gmail.com', 'user': '', 'password': ''}) is False
        assert mailer.is_smtp_ready({'host': 'smtp.gmail.com', 'user': 'u@gmail.com', 'password': 'app'}) is True

    def test_login_page_hides_smtp_and_supports_demo_student(self):
        code, _, html_bytes = dispatch_tornado(self.app, '/legacy-login.html')
        assert code == 200
        html = html_bytes.decode('utf-8')
        assert 'smtpSetupCard' not in html
        assert 'smtp.gmail.com' not in html
        assert 'buildersframe.notify' not in html
        assert 'dev@buildersframe.local' not in html
        assert 'builders2026' not in html
        assert 'devreview2026' not in html
        assert 'builder@kpriet.ac.in' in html
        assert 'demoLoginBtn' in html

        code, _, _ = dispatch_tornado(self.app, '/api/auth/smtp-config')
        assert code == 404

        code, hdrs, demo_body = dispatch_tornado(self.app, '/api/auth/demo', method='POST')
        assert code == 200
        demo_data = json.loads(demo_body)
        assert demo_data['authenticated'] is True
        assert demo_data['user']['email'] == 'builder@kpriet.ac.in'
        assert demo_data['user']['is_developer'] is False
        assert 'bf_session=' in hdrs.get('Set-Cookie', '')

    def test_dotenv_replaces_stale_empty_env_vars(self):
        temp_env = os.path.join(self._tmpdir.name, '.env')
        with open(temp_env, 'w', encoding='utf-8') as f:
            f.write('SMTP_HOST=smtp.gmail.com\nSMTP_PORT=587\nSMTP_USER=notify@test.local\nSMTP_PASS=apppass123\n')

        orig_env = dict(os.environ)
        try:
            os.environ['SMTP_HOST'] = 'stale@gmail.com'
            os.environ['SMTP_USER'] = ''
            os.environ['SMTP_PASS'] = ''
            with patch.object(mailer, '_LAST_ENV_MTIME', None), patch.object(mailer, '_DOTENV_KEYS', set()):
                mailer.load_dotenv_if_present(temp_env)
                cfg = {
                    'host': os.environ.get('SMTP_HOST', ''),
                    'user': os.environ.get('SMTP_USER', ''),
                    'password': os.environ.get('SMTP_PASS', ''),
                }
                assert cfg['host'] == 'smtp.gmail.com'
                assert mailer.is_smtp_ready(cfg) is True
        finally:
            os.environ.clear()
            os.environ.update(orig_env)

    def test_student_polish_features_contracts(self):
        # 1. Verify new UI controls exist on landing page
        code, _, html_bytes = dispatch_tornado(self.app, '/legacy-index.html')
        assert code == 200
        html = html_bytes.decode('utf-8')
        for elem_id in (
            'themeToggleBtn',
            'bfIntroFastToggle',
            'compareDock',
            'compareModal',
            'profileModal',
            'communityRoomSearch',
            'collabSkillFilter',
            'collabStatusFilter',
            'hackathonSortFilter',
            'briefFormatPitchBtn',
            'modalShareLinkBtn',
        ):
            assert elem_id in html, f'Missing element ID in index.html: {elem_id}'

        # 2. Stack checklist, notes & target_hackathon_id persistence, preservation, and explicit clearing
        code, _, _ = dispatch_tornado(
            self.app,
            '/api/stack',
            method='POST',
            body=json.dumps({
                'user_id': 'student-polish-test',
                'problem_id': 'sih-1601',
                'stage': 'validating',
                'notes': 'Confirm ESP32 sensor budget with mentor',
                'target_hackathon_id': 'hack-sih-2026',
                'checklist': {
                    'evidence_checked': True,
                    'affected_group_defined': True,
                    'scope_36h_verified': False,
                    'tech_stack_chosen': True,
                    'repo_created': False,
                },
            }),
        )
        assert code == 200

        # Stage-only update must preserve existing checklist, notes, and target_hackathon_id
        code, _, _ = dispatch_tornado(
            self.app,
            '/api/stack',
            method='POST',
            body=json.dumps({
                'user_id': 'student-polish-test',
                'problem_id': 'sih-1601',
                'stage': 'building',
            }),
        )
        assert code == 200
        _, _, stack_body = dispatch_tornado(self.app, '/api/stack?user_id=student-polish-test')
        stack_items = json.loads(stack_body)['stack']
        assert len(stack_items) == 1
        assert stack_items[0]['stage'] == 'building'
        assert stack_items[0]['notes'] == 'Confirm ESP32 sensor budget with mentor'
        assert stack_items[0]['target_hackathon_id'] == 'hack-sih-2026'
        assert stack_items[0]['checklist']['evidence_checked'] is True
        assert stack_items[0]['checklist']['tech_stack_chosen'] is True

        # Explicit empty strings clear notes & target_hackathon_id
        code, _, _ = dispatch_tornado(
            self.app,
            '/api/stack',
            method='POST',
            body=json.dumps({
                'user_id': 'student-polish-test',
                'problem_id': 'sih-1601',
                'stage': 'building',
                'notes': '',
                'target_hackathon_id': '',
            }),
        )
        assert code == 200
        _, _, stack_cleared = dispatch_tornado(self.app, '/api/stack?user_id=student-polish-test')
        cleared_item = json.loads(stack_cleared)['stack'][0]
        assert cleared_item['notes'] == ''
        assert cleared_item['target_hackathon_id'] == ''

        # 3. 6-Slide SIH / Hackathon Pitch Deck export format
        code, _, deck_body = dispatch_tornado(
            self.app,
            '/api/project-brief',
            method='POST',
            body=json.dumps({
                'problem_id': 'sih-1601',
                'format': 'pitch_deck',
                'team_name': 'Team GreenGrid',
                'target_hackathon_name': 'Smart India Hackathon 2026',
                'notes': 'Offline-first mobile prototype using TensorFlow Lite.',
            }),
        )
        assert code == 200
        deck_data = json.loads(deck_body)
        assert deck_data['format'] == 'pitch_deck'
        assert 'PitchDeck' in deck_data['filename']
        assert 'Slide 1' in deck_data['markdown']
        assert 'Slide 6' in deck_data['markdown']
        assert 'Smart India Hackathon 2026' in deck_data['markdown']
        assert 'Offline-first mobile prototype' in deck_data['markdown']

        # 4. Collaboration post status toggle (PATCH /api/collaboration)
        code, _, create_body = dispatch_tornado(
            self.app,
            '/api/collaboration',
            method='POST',
            body=json.dumps({
                'team_name': 'Status Toggle Squad',
                'lead_name': 'Kavin',
                'lead_college': 'KPRIET',
                'problem_id': 'sih-1601',
                'problem_title': 'SIH1601',
                'hackathon_id': 'hack-sih-2026',
                'hackathon_name': 'SIH 2026',
                'looking_for_skills': ['Flutter', 'FastAPI'],
                'current_members': 4,
                'max_members': 6,
                'description': 'Looking for mobile UI builder.',
                'contact_handle': 'kavin@kpriet.ac.in',
            }),
        )
        assert code == 200
        post_id = json.loads(create_body)['post_id']

        code, _, _ = dispatch_tornado(
            self.app,
            '/api/collaboration',
            method='PATCH',
            body=json.dumps({'post_id': post_id, 'status': 'closed'}),
        )
        assert code == 200
        _, _, collab_list = dispatch_tornado(self.app, '/api/collaboration')
        posts = json.loads(collab_list)['collaboration_posts']
        toggled = next(p for p in posts if p['id'] == post_id)
        assert toggled['status'] == 'closed'

        code, _, _ = dispatch_tornado(
            self.app,
            '/api/collaboration',
            method='PATCH',
            body=json.dumps({'post_id': post_id, 'status': 'open'}),
        )
        assert code == 200

        # Invalid status rejected
        code, _, _ = dispatch_tornado(
            self.app,
            '/api/collaboration',
            method='PATCH',
            body=json.dumps({'post_id': post_id, 'status': 'invalid_state'}),
        )
        assert code == 400

    def test_spatial_landing_and_student_visibility_directory(self):
        # 1. Verify Three.js, GSAP, Lenis, custom images, flowing menu, magnet lines & spotlight markup on /
        code, _, html_bytes = dispatch_tornado(self.app, '/legacy-index.html')
        assert code == 200
        html = html_bytes.decode('utf-8')
        for marker in (
            'three.min.js',
            'gsap.min.js',
            'ScrollTrigger.min.js',
            'heroMeshCanvas',
            'home3dTurntableCanvas',
            'bfFlashlightOverlay',
            'flashlightToggleBtn',
            'toggleFlashlightMode',
            'data-mp-animated-bg',
            'data-mp-animated-group',
            'mp-border-trail',
            'mpFeaturedCarousel',
            'mpDisclosuresGrid',
            'data-mp-in-view',
            'mpTechSliderSection',
            'mpPlaybookPanel',
            'data-mp-text-fade',
            'mpHeroTextLoop',
            'lab3dView',
            'lab3dModelList',
            'lab3dFilterBar',
            'openLab3DModel',
            'filterLab3DModels',
            'toggleLab3DAutoRotate',
            'toggleLab3DWireframe',
            'zoomLab3DCamera',
            'resetLab3DCamera',
            'saveActive3DModelToStack',
            '/images/hero-spatial-workspace.jpg',
            '/images/student-builders-lab.svg',
            '/images/domain-agri-energy.svg',
            '/images/domain-health-mobility.svg',
            '/images/domain-edu-disaster.svg',
            'interactiveCubeCanvas',
            'flowingDomainMenu',
            'studentSpotlightSection',
            'homeStudentSpotlightGrid',
            'studentBuildersGrid',
            'profAvailability',
            'profGithubUrl',
            'profBio',
            'profShowDirectory',
            'bf-intro-light-curtain',
            'bf-wordmark-projected',
            'campusJourneySection',
            'squadBalanceCard',
            'applyAcademicScenario',
            'openActive3DModelProblem',
            'bfMorphDialogBackdrop',
            'openMorphingDialog',
            'bfFloatingDockShell',
            'bfAppleDock',
            'bfDynamicToolbar',
            'openDynamicToolbar',
            'dockStackCount',
        ):
            assert marker in html, f'Missing spatial/visibility marker on /: {marker}'

        # 1b. Verify all 10 3D Prototype Lab model keys exist in app.js & map to real catalog problems
        code, _, js_bytes = dispatch_tornado(self.app, '/app.js')
        assert code == 200
        js_src = js_bytes.decode('utf-8')
        expected_models = {
            'agri_drone': 'sih-1601',
            'solar_microgrid': 'sih-1804',
            'slam_rover': 'shaastra-2502',
            'eeg_bci': 'shaastra-2501',
            'pipeline_leak': 'shaastra-2503',
            'flood_drone_map': 'sih-26192',
            'earth_satellite': 'isro-bah26-11',
            'rail_track_node': 'sih-1645',
            'bio_coldchain': 'sih-1710',
            'tactile_stem_pad': 'bf-311',
        }
        _, _, probs_raw = dispatch_tornado(self.app, '/api/problems')
        catalog_ids = {p['id'] for p in json.loads(probs_raw)['problems']}
        for model_key, prob_id in expected_models.items():
            assert f"key: '{model_key}'" in js_src, f'Missing 3D model definition: {model_key}'
            assert prob_id in catalog_ids, f'3D model {model_key} references missing problem {prob_id}'

        # 1c. Verify shared Motion Primitives runtime, Deep Violet/Antique Gold CSS & multi-page integration
        code, _, mp_js_bytes = dispatch_tornado(self.app, '/motion-primitives.js')
        assert code == 200
        mp_js_src = mp_js_bytes.decode('utf-8')
        for marker in ('BuildersMotionPrimitives', 'openMorphingDialog', 'initAppleStyleDock', 'openDynamicToolbar'):
            assert marker in mp_js_src, f'Missing {marker} in /motion-primitives.js'

        css_code, _, css_bytes = dispatch_tornado(self.app, '/style.css')
        assert css_code == 200
        css_src = css_bytes.decode('utf-8')
        for marker in ('#FFEBAF', '#4C9DB0', '.mp-morph-dialog-content', '.bf-floating-dock-shell', '.bf-toolbar-expander'):
            assert marker in css_src, f'Missing {marker} in /style.css'
        for page_path in ('/legacy-login.html', '/submit'):
            p_code, _, p_bytes = dispatch_tornado(self.app, page_path)
            assert p_code == 200
            p_html = p_bytes.decode('utf-8')
            for marker in ('/motion-primitives.js', 'data-mp-text-loop', 'data-mp-text-fade', 'mp-border-trail', 'mp-disclosure-item'):
                assert marker in p_html, f'Missing Motion Primitive {marker} on {page_path}'
        # /review redirects unauthenticated callers to /login; verify its protected template markup directly
        rev_code, _, _ = dispatch_tornado(self.app, '/review')
        assert rev_code == 302
        from pathlib import Path
        review_html = (Path(__file__).resolve().parent.parent / 'static' / 'review.html').read_text(encoding='utf-8')
        for marker in ('/motion-primitives.js', 'data-mp-text-loop', 'data-mp-text-fade', 'mp-border-trail', 'mp-disclosure-item'):
            assert marker in review_html, f'Missing Motion Primitive {marker} in review.html'

        # 2. Verify /api/builders/spotlight returns public builders without leaking emails or passwords
        code, _, spot_raw = dispatch_tornado(self.app, '/api/builders/spotlight')
        assert code == 200
        spot = json.loads(spot_raw)
        assert spot['status'] == 'success'
        assert spot['count'] >= 1
        for b in spot['builders']:
            assert 'email' not in b
            assert 'password_hash' not in b
            assert b['full_name']

        # 3. Demo student updates public visibility fields via PUT /api/auth/profile
        code, hdrs, _ = dispatch_tornado(self.app, '/api/auth/demo', method='POST')
        assert code == 200
        demo_cookie = hdrs.get('Set-Cookie', '').split(';', 1)[0]

        # Reject javascript: portfolio URL
        code, _, _ = dispatch_tornado(
            self.app,
            '/api/auth/profile',
            method='PUT',
            headers={'Cookie': demo_cookie},
            body=json.dumps({'github_url': 'javascript:alert(1)'}),
        )
        assert code == 400

        # Valid profile visibility update persists & reflects in /api/builders/spotlight
        code, _, prof_body = dispatch_tornado(
            self.app,
            '/api/auth/profile',
            method='PUT',
            headers={'Cookie': demo_cookie},
            body=json.dumps({
                'bio': 'Building low-power IoT telemetry & computer vision pipelines.',
                'github_url': 'https://github.com/buildersframe-student',
                'availability_status': 'Open to Mentoring',
                'show_in_directory': True,
            }),
        )
        assert code == 200
        updated_user = json.loads(prof_body)['user']
        assert updated_user['availability_status'] == 'Open to Mentoring'
        assert updated_user['github_url'] == 'https://github.com/buildersframe-student'

        _, _, spot_after = dispatch_tornado(self.app, '/api/builders/spotlight')
        builders_after = json.loads(spot_after)['builders']
        assert any(
            b['availability_status'] == 'Open to Mentoring'
            and b['github_url'] == 'https://github.com/buildersframe-student'
            for b in builders_after
        )

    def test_security_hardening_ssrf_headers_and_validation(self):
        from backend import fetcher

        # 1. Tornado debug defaults to False (no stack-trace leakage)
        assert self.app.settings.get('debug') is False

        # 2. SSRF protection blocks loopback, cloud metadata, private ranges & non-HTTP schemes
        for blocked_url in (
            'http://127.0.0.1:8000/api/problems',
            'http://localhost/secret',
            'http://169.254.169.254/latest/meta-data/',
            'http://10.0.0.1/internal.json',
            'file:///etc/passwd',
            'javascript:alert(1)',
        ):
            ok, reason = fetcher._is_safe_public_url(blocked_url)
            assert ok is False, f'Expected SSRF guard to block {blocked_url}'
            assert reason

        # 3. Security response headers present on API endpoints
        code, hdrs, _ = dispatch_tornado(self.app, '/api/problems')
        assert code == 200
        assert hdrs.get('X-Content-Type-Options') == 'nosniff'
        assert hdrs.get('X-Frame-Options') == 'SAMEORIGIN'
        assert 'strict-origin' in hdrs.get('Referrer-Policy', '')
        assert 'camera=()' in hdrs.get('Permissions-Policy', '')

        # 4. Hackathon suggestion rejects javascript: mirror URL
        code, _, _ = dispatch_tornado(
            self.app,
            '/api/hackathons',
            method='POST',
            body=json.dumps({
                'name': 'Safe Event Test',
                'organizer': 'KPRIET',
                'location': 'Coimbatore',
                'official_url': 'https://sih.gov.in/',
                'fallback_url': 'javascript:alert(1)',
            }),
        )
        assert code == 400

        # 5. Collaboration post safely clamps bad member counts and strips HTML tags
        code, _, body = dispatch_tornado(
            self.app,
            '/api/collaboration',
            method='POST',
            body=json.dumps({
                'team_name': '<b>Safe Squad</b>',
                'lead_name': 'Ananya',
                'description': '<script>alert(1)</script>Building edge CV model.',
                'current_members': 'not-a-number',
                'max_members': 99,
            }),
        )
        assert code == 200
        post_id = json.loads(body)['post_id']
        _, _, list_body = dispatch_tornado(self.app, '/api/collaboration')
        post = next(p for p in json.loads(list_body)['collaboration_posts'] if p['id'] == post_id)
        assert post['team_name'] == 'Safe Squad'
        assert '<script>' not in post['description']
        assert 1 <= post['current_members'] <= 6
        assert 1 <= post['max_members'] <= 6

    def test_firebase_integration_endpoints_auth_bridge_and_assets(self):
        from pathlib import Path
        from unittest.mock import patch

        root = Path(__file__).resolve().parent.parent

        # 1. Verify Firebase config & status endpoints (no secrets exposed)
        code, _, cfg_body = dispatch_tornado(self.app, '/api/firebase/config')
        assert code == 200
        cfg = json.loads(cfg_body)
        assert cfg['status'] == 'success'
        assert 'enabled' in cfg and 'services' in cfg

        code, _, st_body = dispatch_tornado(self.app, '/api/firebase/status', headers={'X-Dev-Key': 'pytest-dev-key-0123456789'})
        assert code == 200
        st = json.loads(st_body)
        assert st['status'] == 'success'
        assert 'web_sdk_configured' in st and 'services' in st

        # 2. Verify /api/auth/firebase rejects missing/unverified tokens
        code, _, _ = dispatch_tornado(self.app, '/api/auth/firebase', method='POST', body='{}')
        assert code == 400

        code, _, _ = dispatch_tornado(
            self.app,
            '/api/auth/firebase',
            method='POST',
            body=json.dumps({'id_token': 'invalid-short-token'}),
        )
        assert code == 401

        # 3. Verify /api/auth/firebase provisions user, links firebase_uid & sets HttpOnly session cookie
        mocked_claims = {
            'uid': 'fb_uid_test_student_001',
            'email': 'firebase.student@kpriet.ac.in',
            'email_verified': True,
            'name': 'Priya Firebase',
            'picture': 'https://lh3.googleusercontent.com/a/example-avatar',
            'provider': 'google.com',
            'is_admin': False,
        }
        with patch('backend.server.verify_firebase_id_token', return_value=(mocked_claims, None)):
            code, hdrs, auth_body = dispatch_tornado(
                self.app,
                '/api/auth/firebase',
                method='POST',
                body=json.dumps({'id_token': 'x' * 64, 'college': 'KPRIET'}),
            )
            assert code == 200
            auth_data = json.loads(auth_body)
            assert auth_data['authenticated'] is True
            assert auth_data['provider'] == 'google.com'
            assert auth_data['user']['firebase_uid'] == 'fb_uid_test_student_001'
            assert auth_data['user']['auth_provider'] == 'google.com'
            set_cookie = hdrs.get('Set-Cookie', '')
            assert 'bf_session=' in set_cookie and 'HttpOnly' in set_cookie
            cookie = set_cookie.split(';', 1)[0]

        # Session works seamlessly across /api/auth/me
        code, _, me_body = dispatch_tornado(self.app, '/api/auth/me', headers={'Cookie': cookie})
        assert code == 200
        me = json.loads(me_body)
        assert me['authenticated'] is True
        assert me['user']['email'] == 'firebase.student@kpriet.ac.in'

        # 4. Reviewer protection on /api/firebase/sync-catalog
        code, _, _ = dispatch_tornado(self.app, '/api/firebase/sync-catalog', method='POST', body='{}')
        assert code == 401

        # 5. Verify Firebase project config, rules, indexes, remote config & client SDK exist
        for rel in ('firebase.json', '.firebaserc', 'firestore.rules', 'firestore.indexes.json', 'storage.rules', 'remote_config.json', 'FIREBASE_SETUP.md'):
            assert (root / rel).is_file(), f'Missing Firebase artifact: {rel}'

        rules_txt = (root / 'firestore.rules').read_text(encoding='utf-8')
        assert "rules_version = '2'" in rules_txt
        assert 'match /{document=**}' in rules_txt and 'allow read, write: if false' in rules_txt
        assert 'public_builders' in rules_txt

        # Verify valid JSON configs
        for jf in ('firebase.json', '.firebaserc', 'firestore.indexes.json', 'remote_config.json'):
            json.loads((root / jf).read_text(encoding='utf-8'))

        # Verify client SDK served and wired into / and /login
        code, _, fb_js = dispatch_tornado(self.app, '/firebase-client.js')
        assert code == 200
        fb_src = fb_js.decode('utf-8')
        for marker in ('BuildersFirebase', 'signInWithGoogle', 'streamLiveGeminiBrief', 'uploadAvatarFile', 'subscribeStackRealtime'):
            assert marker in fb_src, f'Missing {marker} in /firebase-client.js'

        _, _, idx_html = dispatch_tornado(self.app, '/legacy-index.html')
        assert b'/firebase-client.js' in idx_html
        assert b'streamFirebaseAIBrief' in idx_html
        assert b'bfFirebaseStatusPill' in idx_html

        _, _, login_html = dispatch_tornado(self.app, '/legacy-login.html')
        assert b'/firebase-client.js' in login_html
        assert b'fbGoogleSignInBtn' in login_html
        assert b'fbGithubSignInBtn' in login_html

    def test_health_endpoint_and_security_headers_across_pages_and_api(self):
        # 1. Tornado gzip compression enabled
        assert self.app.settings.get('compress_response') is True

        # 2. GET /api/health returns live DB WAL status, counts, and zero PII
        code, hdrs, body = dispatch_tornado(self.app, '/api/health')
        assert code == 200
        assert 'no-store' in hdrs.get('Cache-Control', '')
        health = json.loads(body)
        assert health['status'] == 'ok'
        assert health['db_ok'] is True
        assert health['journal_mode'] == 'wal'
        assert health['problems_count'] == 180
        assert health['hackathons_count'] == 40
        assert health['pending_submissions_count'] == 0
        assert health['users_count'] >= 2
        assert health['active_stacks_count'] >= 0
        assert health['ai_mode'] in ('local_rag_and_template', 'live_llm_and_rag')
        assert isinstance(health['cache_entries'], int)
        assert isinstance(health['uptime_seconds'], (int, float))
        assert health['timestamp_utc'].endswith('+00:00') or health['timestamp_utc'].endswith('Z')
        raw_health = body.decode('utf-8')
        assert 'password_hash' not in raw_health
        assert 'builder@kpriet.ac.in' not in raw_health

        # 3. Security headers (CSP, nosniff, X-Frame-Options, Referrer-Policy) on API & static HTML/assets
        for path in ('/', '/login', '/submit', '/api/health', '/api/problems', '/style.css', '/app.js'):
            code, hdrs, _ = dispatch_tornado(self.app, path)
            assert code == 200, f'Expected 200 for {path}, got {code}'
            csp = hdrs.get('Content-Security-Policy', '')
            assert "default-src 'self'" in csp, f'Missing CSP default-src on {path}'
            assert "object-src 'none'" in csp, f'Missing CSP object-src none on {path}'
            assert "frame-ancestors 'self'" in csp, f'Missing CSP frame-ancestors on {path}'
            assert hdrs.get('X-Content-Type-Options') == 'nosniff', f'Missing nosniff on {path}'
            assert hdrs.get('X-Frame-Options') == 'SAMEORIGIN', f'Missing X-Frame-Options on {path}'
            assert 'strict-origin-when-cross-origin' in hdrs.get('Referrer-Policy', ''), f'Missing Referrer-Policy on {path}'

    def test_ttl_cache_invalidation_on_writes_and_rate_limit_retry_after(self):
        # 1. Default /api/problems caches (MISS -> HIT), then invalidates immediately on problem approval
        code, h1, b1 = dispatch_tornado(self.app, '/api/problems')
        assert code == 200
        assert h1.get('X-Cache') == 'MISS'
        assert json.loads(b1)['count'] == 180

        code, h2, b2 = dispatch_tornado(self.app, '/api/problems')
        assert code == 200
        assert h2.get('X-Cache') == 'HIT'
        assert json.loads(b2)['count'] == 180

        with mock_smtp_delivery() as sent_messages:
            # Submit a new challenge and approve as developer -> must invalidate problems cache
            code, _, sub_body = dispatch_tornado(
                self.app,
                '/api/submissions',
                method='POST',
                body=json.dumps({
                    'title': 'Cache Invalidation Live Grid Monitor',
                    'description': 'Real-time transformer heat sensor network for rural feeders with instant alert relay.',
                    'domain': 'Renewable Energy',
                    'form_loaded_at': time.time() - 10,
                }),
            )
            assert code == 200
            sub_id = json.loads(sub_body)['id']

            code, _, _ = dispatch_tornado(
                self.app,
                '/api/auth/login',
                method='POST',
                body=json.dumps({'email': 'dev@buildersframe.local', 'password': 'devreview2026'}),
            )
            assert code == 200
            dev_otp = extract_otp_from_email(sent_messages[-1])
            code, dev_hdrs, _ = dispatch_tornado(
                self.app,
                '/api/auth/verify-otp',
                method='POST',
                body=json.dumps({'email': 'dev@buildersframe.local', 'purpose': 'login', 'code': dev_otp}),
            )
            assert code == 200
            dev_cookie = dev_hdrs.get('Set-Cookie', '').split(';', 1)[0]

            code, _, _ = dispatch_tornado(
                self.app,
                '/api/problems/review',
                method='POST',
                headers={'Cookie': dev_cookie},
                body=json.dumps({'problem_id': sub_id, 'action': 'approve'}),
            )
            assert code == 200

        code, h3, b3 = dispatch_tornado(self.app, '/api/problems')
        assert code == 200
        assert h3.get('X-Cache') == 'MISS'
        assert json.loads(b3)['count'] == 181

        # 2. /api/hackathons caches (MISS -> HIT), then invalidates on POST /api/hackathons
        code, hh1, hb1 = dispatch_tornado(self.app, '/api/hackathons')
        assert code == 200 and hh1.get('X-Cache') == 'MISS'
        assert json.loads(hb1)['count'] == 40
        code, hh2, _ = dispatch_tornado(self.app, '/api/hackathons')
        assert code == 200 and hh2.get('X-Cache') == 'HIT'

        code, _, _ = dispatch_tornado(
            self.app,
            '/api/hackathons',
            method='POST',
            body=json.dumps({
                'name': 'Cache Freshness Hack 2026',
                'organizer': 'KPRIET',
                'location': 'Coimbatore',
                'official_url': 'https://sih.gov.in/',
            }),
        )
        assert code == 200
        code, hh3, hb3 = dispatch_tornado(self.app, '/api/hackathons')
        assert code == 200 and hh3.get('X-Cache') == 'MISS'
        assert json.loads(hb3)['count'] == 41

        # 3. /api/builders/spotlight caches (MISS -> HIT), then invalidates on profile update & stack write
        code, bh1, _ = dispatch_tornado(self.app, '/api/builders/spotlight')
        assert code == 200 and bh1.get('X-Cache') == 'MISS'
        code, bh2, _ = dispatch_tornado(self.app, '/api/builders/spotlight')
        assert code == 200 and bh2.get('X-Cache') == 'HIT'

        code, demo_hdrs, demo_body = dispatch_tornado(self.app, '/api/auth/demo', method='POST')
        assert code == 200
        demo_cookie = demo_hdrs.get('Set-Cookie', '').split(';', 1)[0]
        demo_uid = json.loads(demo_body)['user']['id']

        code, _, _ = dispatch_tornado(
            self.app,
            '/api/auth/profile',
            method='PUT',
            headers={'Cookie': demo_cookie},
            body=json.dumps({'bio': 'Cache-invalidated bio verification 2026', 'show_in_directory': True}),
        )
        assert code == 200
        code, bh3, bb3 = dispatch_tornado(self.app, '/api/builders/spotlight')
        assert code == 200 and bh3.get('X-Cache') == 'MISS'
        assert any('Cache-invalidated bio verification 2026' in (b.get('bio') or '') for b in json.loads(bb3)['builders'])

        # Re-warm spotlight cache, then mutate stack -> must invalidate builders cache too
        code, bh4, _ = dispatch_tornado(self.app, '/api/builders/spotlight')
        assert code == 200 and bh4.get('X-Cache') == 'HIT'
        code, _, _ = dispatch_tornado(
            self.app,
            '/api/stack',
            method='POST',
            headers={'Cookie': demo_cookie},
            body=json.dumps({'user_id': demo_uid, 'problem_id': 'sih-1601', 'stage': 'building'}),
        )
        assert code == 200
        code, bh5, _ = dispatch_tornado(self.app, '/api/builders/spotlight')
        assert code == 200 and bh5.get('X-Cache') == 'MISS'

        # 4. Rate limiting on auth/write endpoints returns 429 + Retry-After + retry_after_seconds
        with patch.object(server, 'AUTH_RATE_LIMIT_MAX', 2):
            with server._RATE_LIMIT_LOCK:
                server.ENDPOINT_RATE_LIMITER.clear()
            for _ in range(2):
                c, _, _ = dispatch_tornado(self.app, '/api/auth/login', method='POST', body=json.dumps({'email': 'nope@test.local', 'password': 'bad'}))
                assert c == 401
            c_lim, h_lim, b_lim = dispatch_tornado(self.app, '/api/auth/login', method='POST', body=json.dumps({'email': 'nope@test.local', 'password': 'bad'}))
            assert c_lim == 429
            assert int(h_lim.get('Retry-After', '0')) >= 1
            lim_data = json.loads(b_lim)
            assert lim_data['retry_after_seconds'] >= 1
            with server._RATE_LIMIT_LOCK:
                server.ENDPOINT_RATE_LIMITER.clear()

    def test_command_palette_stack_roadmap_and_motion_upgrade_markers(self):
        # 1. New frontend HTML markers & ?v=20261210a cache-busters on /
        code, _, html_bytes = dispatch_tornado(self.app, '/legacy-index.html')
        assert code == 200
        html = html_bytes.decode('utf-8')
        for marker in (
            'bfCommandPaletteModal',
            'bfCmdInput',
            'bfCmdList',
            'headerCmdPaletteBtn',
            'bfDockCmdBtn',
            'stackSprintProgressCard',
            'exportStackRoadmapMarkdown',
            'decoding="async"',
            'fetchpriority="high"',
            '?v=20261210a',
        ):
            assert marker in html, f'Missing upgraded frontend marker on /: {marker}'

        # 2. New JS functions & WebGL resilience in /app.js
        code, _, js_bytes = dispatch_tornado(self.app, '/app.js')
        assert code == 200
        js_src = js_bytes.decode('utf-8')
        for marker in (
            'openCommandPalette',
            'exportStackRoadmapMarkdown',
            'renderStackSprintProgress',
            'fetchSystemHealthTelemetry',
            'webglcontextlost',
            'bf-skeleton-card',
        ):
            assert marker in js_src, f'Missing {marker} in /app.js'

        # 3. New CSS classes & content-visibility optimization in /style.css
        code, _, css_bytes = dispatch_tornado(self.app, '/style.css')
        assert code == 200
        css_src = css_bytes.decode('utf-8')
        for marker in (
            '.bf-stack-progress-card',
            '.bf-stack-progress-track',
            '.bf-stack-progress-fill',
            '.bf-cmd-palette',
            '.bf-cmd-item.active',
            '.bf-skeleton-card',
            'content-visibility: auto',
        ):
            assert marker in css_src, f'Missing {marker} in /style.css'

        # 4. New Motion Primitives (magnetic buttons + smooth stat counters) in /motion-primitives.js
        code, _, mp_bytes = dispatch_tornado(self.app, '/motion-primitives.js')
        assert code == 200
        mp_src = mp_bytes.decode('utf-8')
        for marker in ('initMagneticButtons', 'animateStatCounters'):
            assert marker in mp_src, f'Missing {marker} in /motion-primitives.js'







class TestCosmosFrontend(TestBuildersFrameAPI):
    """New space-themed frontend: served at / with the vendored Three.js and no CDN script dependency."""

    def test_cosmos_index_and_assets(self):
        code, _, html = dispatch_tornado(self.app, '/')
        assert code == 200
        text = html.decode('utf-8')
        for marker in ('id="space"', 'id="menu"', 'id="dock"', '/cosmos.js', '/cosmos.css', '/vendor/three.min.js', 'id="palette"'):
            assert marker in text, f'Missing marker on /: {marker}'
        assert 'cdn.jsdelivr.net' not in text, 'Three.js must be vendored, not loaded from a CDN'
        for path in ('/cosmos.js', '/cosmos.css', '/vendor/three.min.js', '/legacy-index.html'):
            assert dispatch_tornado(self.app, path)[0] == 200, path


class TestCosmosAuthAndOtp(TestBuildersFrameAPI):
    """New themed login page, public auth config, and the opt-in dev-console OTP fallback."""

    def _post(self, path, payload):
        code, _, body = dispatch_tornado(self.app, path, method='POST', body=json.dumps(payload), headers={'Content-Type': 'application/json'})
        return code, json.loads(body.decode('utf-8'))

    def test_new_login_page_markup_and_no_secret_leak(self):
        code, _, html = dispatch_tornado(self.app, '/login')
        assert code == 200
        text = html.decode('utf-8')
        for marker in ('id="demoBtn"', 'id="otpForm"', 'data-oauth="google"', 'id="regForm"', '/api/auth/send-otp', '/api/auth/verify-otp', '/api/auth/config', 'stars2d.js'):
            assert marker in text, f'Missing {marker} on new login page'
        for leak in ('smtp.gmail', 'SMTP_PASS', 'SMTP_USER', 'app password'):
            assert leak.lower() not in text.lower(), f'Login page must not expose {leak}'

    def test_auth_config_is_public_and_boolean_only(self):
        code, _, body = dispatch_tornado(self.app, '/api/auth/config')
        assert code == 200
        data = json.loads(body.decode('utf-8'))
        assert data['status'] == 'success'
        assert set(data) == {'status', 'smtp_ready', 'dev_otp_console', 'otp_available'}
        assert all(isinstance(data[k], bool) for k in data if k != 'status')

    def test_otp_dev_console_fallback_is_opt_in(self):
        import os
        email = 'cosmos-otp@college.edu'
        payload = {'full_name': 'Cosmos Tester', 'email': email, 'password': 'secret12', 'college': 'KPRIET'}
        saved = {k: os.environ.pop(k, None) for k in ('BF_DEV_OTP_CONSOLE', 'SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'SMTP_PASSWORD')}
        try:
            code, data = self._post('/api/auth/register', payload)
            assert code == 502 and data['status'] == 'error', 'Without SMTP and without the dev flag, OTP must fail closed'
            os.environ['BF_DEV_OTP_CONSOLE'] = 'true'
            code, data = self._post('/api/auth/register', payload)
            assert code == 200 and data['status'] == 'otp_required' and data['delivery_mode'] == 'dev_console'
            assert 'code' not in data and 'otp' not in {k.lower() for k in data}, 'The OTP must never be returned to the browser'
            code, data = self._post('/api/auth/verify-otp', {'email': email, 'purpose': 'register', 'code': '000000'})
            assert code in (400, 401) and data['status'] == 'error'
        finally:
            for k, v in saved.items():
                os.environ.pop(k, None)
                if v is not None:
                    os.environ[k] = v


class TestSecurityHardening:
    """Regression tests for the D3 security audit (no anonymous admin surface, no IDOR, SSRF guard, backups)."""

    def setup_method(self):
        self.app = server.make_app()

    def test_admin_diagnostics_require_reviewer(self, isolated_db):
        for path, method in [('/api/fetch-logs', 'GET'), ('/api/metrics/traffic', 'GET'),
                             ('/api/firebase/status', 'GET'), ('/api/problems/fetch', 'POST'),
                             ('/api/admin/submissions', 'GET')]:
            code, _, _ = dispatch_tornado(self.app, path, method=method, body='{}' if method == 'POST' else None)
            assert code in (401, 403), (path, code)

    def test_dotfiles_and_db_not_served(self, isolated_db):
        for path in ('/.env', '/buildersframe.db', '/../.env', '/server.py', '/.git/config'):
            code, _, _ = dispatch_tornado(self.app, path)
            assert code in (403, 404), (path, code)

    def test_stack_ignores_client_user_id(self, isolated_db):
        code, _, body = dispatch_tornado(self.app, '/api/stack?user_id=user-demo-builder')
        assert code == 200
        assert json.loads(body)['stack'] == []

    def test_ssrf_guard(self):
        assert not server._is_public_http_url('http://127.0.0.1:8000/x')
        assert not server._is_public_http_url('http://169.254.169.254/latest/meta-data')
        assert not server._is_public_http_url('file:///etc/passwd')

    def test_otp_email_lockout(self):
        email = 'victim@example.org'
        server._OTP_FAIL_LOG.pop(email, None)
        for _ in range(server._OTP_FAIL_MAX):
            assert server._otp_email_allowed(email)
            server._otp_email_record_failure(email)
        assert not server._otp_email_allowed(email)
        server._OTP_FAIL_LOG.pop(email, None)

    def test_backup_roundtrip(self, isolated_db, tmp_path):
        import gzip, sqlite3, sys, os
        sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(__file__)), 'tools'))
        import backup_db
        out = backup_db.backup(isolated_db, str(tmp_path), keep=2)
        restored = tmp_path / 'r.db'
        restored.write_bytes(gzip.open(out).read())
        assert sqlite3.connect(str(restored)).execute('SELECT COUNT(*) FROM problems').fetchone()[0] > 0
