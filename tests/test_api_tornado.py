import asyncio
import inspect
import json
import os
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
        code, hdrs, body = dispatch_tornado(self.app, '/')
        assert code == 200
        assert b'BuildersFrame' in body
        assert 'no-store' in hdrs.get('Cache-Control', '')

        code, _, body = dispatch_tornado(self.app, '/login')
        assert code == 200
        assert b'Sign In' in body

        code, hdrs, body = dispatch_tornado(self.app, '/api/problems')
        assert code == 200
        assert hdrs.get('X-Content-Type-Options') == 'nosniff'
        assert hdrs.get('X-Frame-Options') == 'SAMEORIGIN'
        probs_data = json.loads(body)
        assert probs_data['status'] == 'success'
        assert probs_data['count'] == 75

        code, _, body = dispatch_tornado(self.app, '/api/hackathons')
        assert code == 200
        hacks_data = json.loads(body)
        assert hacks_data['count'] == 26

    def test_stack_brief_and_community_endpoints(self):
        code, _, body = dispatch_tornado(
            self.app,
            '/api/stack',
            method='POST',
            body=json.dumps({'user_id': 'student-local-session', 'problem_id': 'sih-1601', 'stage': 'validating'}),
        )
        assert code == 200
        assert json.loads(body)['status'] == 'success'

        code, _, body = dispatch_tornado(self.app, '/api/stack?user_id=student-local-session')
        assert code == 200
        stack_rows = json.loads(body)['stack']
        assert any(r['problem_id'] == 'sih-1601' and r['stage'] == 'validating' for r in stack_rows)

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
        # 1. Register new student account (triggers OTP confirmation before creating session)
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
        otp_code = reg_data['dev_otp_preview']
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

        # 2b. Check Email OTP Login flow
        code, _, body = dispatch_tornado(
            self.app,
            '/api/auth/send-otp',
            method='POST',
            body=json.dumps({'email': 'priya@kpriet.ac.in', 'purpose': 'login'}),
        )
        assert code == 200
        login_otp = json.loads(body)['dev_otp_preview']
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
        assert json.loads(list_body)['count'] == 75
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

        # Website developer logs in -> requires 6-digit OTP before session cookie is issued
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
        assert 'bf_session=' not in dev_hdrs.get('Set-Cookie', '')

        code, dev_hdrs, dev_verify_body = dispatch_tornado(
            self.app,
            '/api/auth/verify-otp',
            method='POST',
            body=json.dumps({'email': 'dev@buildersframe.local', 'purpose': 'login', 'code': dev_login_data['dev_otp_preview']}),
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

        # Public catalog now includes BF901 (76 problems) without leaking submitter_email
        _, _, published_list_body = dispatch_tornado(self.app, '/api/problems')
        pub_list = json.loads(published_list_body)
        assert pub_list['count'] == 76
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
        assert len(rec_data['ranked_problems']) == 76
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
            assert json.loads(pub_after_edit)['count'] == 75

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
            assert len(pub_probs) == 76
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
