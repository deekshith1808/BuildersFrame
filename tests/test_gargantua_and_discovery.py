import json
import os
import re
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from backend import ai_engine, database, fetcher, realtime_discovery, server, traffic_monitor
from tests.test_api_tornado import dispatch_tornado


ROOT_DIR = Path(__file__).resolve().parent.parent


class TestGargantuaAndDiscovery(unittest.TestCase):
    def setUp(self):
        self._tmpdir = tempfile.TemporaryDirectory()
        self._orig_db_path = database.DB_PATH
        database.DB_PATH = os.path.join(self._tmpdir.name, 'gargantua_test.db')
        server.SUBMISSION_RATE_LIMITER.clear()
        server.TRAFFIC_MONITOR.reset()
        database.init_db()
        self.app = server.make_app()

    def tearDown(self):
        server.SUBMISSION_RATE_LIMITER.clear()
        server.TRAFFIC_MONITOR.reset()
        database.DB_PATH = self._orig_db_path
        self._tmpdir.cleanup()

    def test_expanded_seed_catalog_and_chennai_hackathons(self):
        probs = json.loads((ROOT_DIR / 'data' / 'seed_problems.json').read_text(encoding='utf-8'))
        hacks = json.loads((ROOT_DIR / 'data' / 'seed_hackathons.json').read_text(encoding='utf-8'))

        assert len(probs) >= 180
        assert len(hacks) >= 35
        assert len({p['id'] for p in probs}) == len(probs)
        assert len({p['code'] for p in probs}) == len(probs)
        assert len({h['id'] for h in hacks}) == len(hacks)

        raw_probs = json.dumps(probs).lower()
        raw_hacks = json.dumps(hacks).lower()
        for bad in ('example.com', 'example.org', 'github.com/example'):
            assert bad not in raw_probs
            assert bad not in raw_hacks

        chennai = [h for h in hacks if 'chennai' in (h.get('city', '') + ' ' + h.get('location', '')).lower()]
        assert len(chennai) >= 5

        code, _, body = dispatch_tornado(self.app, '/api/problems')
        assert code == 200
        data = json.loads(body)
        assert data['count'] >= 180

        code, _, body = dispatch_tornado(self.app, '/api/hackathons?city=Chennai')
        assert code == 200
        hdata = json.loads(body)
        assert hdata['status'] == 'success'
        assert hdata['count'] >= 5
        assert any('chennai' in (h.get('city', '') + ' ' + h.get('location', '')).lower() for h in hdata['hackathons'])

    def test_realtime_problem_discovery_offline_and_live_mock(self):
        # 1. Offline / upstream empty -> graceful curated_fallback with real DB cards
        with patch('backend.realtime_discovery._safe_http_get_json', return_value=(None, 'offline')):
            code, _, body = dispatch_tornado(
                self.app,
                '/api/discover/problems',
                method='POST',
                body=json.dumps({'query': 'solar microgrid', 'limit': 5, 'save': True}),
            )
            assert code == 200
            data = json.loads(body)
            assert data['status'] == 'success'
            assert data['source_mode'] == 'curated_fallback'
            assert isinstance(data['elapsed_ms'], (int, float))
            assert len(data['problems']) >= 1

        # 2. Mocked live GitHub/OpenAlex/Wikipedia responses -> ephemeral save=False default vs explicit save=True
        def _fake_get(url, timeout=5.0, headers=None):
            if 'api.github.com' in url:
                return ({
                    'items': [{
                        'name': 'solar-fault-detector',
                        'description': 'Open-source ESP32 solar MPPT fault telemetry for microgrids',
                        'html_url': 'https://github.com/open-energy/solar-fault-detector',
                        'owner': {'login': 'open-energy'},
                        'topics': ['solar', 'iot'],
                        'stargazers_count': 42,
                    }]
                }, None)
            if 'api.openalex.org' in url:
                return ({
                    'results': [{
                        'title': 'Microgrid Voltage Stability Under Rural Cloud Transients',
                        'doi': 'https://doi.org/10.1000/rural-microgrid',
                        'id': 'https://openalex.org/W123456',
                        'concepts': [{'display_name': 'Photovoltaics'}],
                    }]
                }, None)
            return ([], None)

        # Warm /api/problems cache first
        _, h_warm, _ = dispatch_tornado(self.app, '/api/problems')
        assert h_warm.get('X-Cache') == 'MISS'
        _, h_hit, _ = dispatch_tornado(self.app, '/api/problems')
        assert h_hit.get('X-Cache') == 'HIT'

        # 2a. Default call omits `save` -> ephemeral (save=False, saved_count=0, cache stays intact)
        with patch('backend.realtime_discovery._safe_http_get_json', side_effect=_fake_get):
            code, _, body = dispatch_tornado(
                self.app,
                '/api/discover/problems',
                method='POST',
                body=json.dumps({'query': 'solar mppt', 'domain': 'Renewable Energy', 'limit': 4}),
            )
            assert code == 200
            ephemeral_data = json.loads(body)
            assert ephemeral_data['source_mode'] == 'live_web'
            assert ephemeral_data['saved_count'] == 0
            assert len(ephemeral_data['problems']) >= 1

        _, h_still_cached, b_still = dispatch_tornado(self.app, '/api/problems')
        assert h_still_cached.get('X-Cache') == 'HIT'
        assert json.loads(b_still)['count'] == 180

        # 2b. Explicit save=True persists to SQLite and invalidates cache
        with patch('backend.realtime_discovery._safe_http_get_json', side_effect=_fake_get):
            code, _, body = dispatch_tornado(
                self.app,
                '/api/discover/problems',
                method='POST',
                body=json.dumps({'query': 'solar mppt inverter', 'domain': 'Renewable Energy', 'limit': 4, 'save': True}),
            )
            assert code == 200
            live_data = json.loads(body)
            assert live_data['source_mode'] == 'live_web'
            assert live_data['saved_count'] >= 1
            assert all(p.get('is_live_discovered') is True for p in live_data['problems'])

        # Cache must have been invalidated when saved_count > 0
        _, h_after, b_after = dispatch_tornado(self.app, '/api/problems')
        assert h_after.get('X-Cache') == 'MISS'
        assert json.loads(b_after)['count'] >= 181

        # Empty query rejected cleanly
        code, _, _ = dispatch_tornado(self.app, '/api/discover/problems', method='POST', body='{}')
        assert code == 400

    def test_discovery_query_validation_aliases_and_ephemeral_hackathons(self):
        # 1. Invalid gibberish & off-topic problem queries -> HTTP 400 invalid_query + suggestions
        for bad_q in ('asdfghjkl', 'pizza recipe'):
            code, _, body = dispatch_tornado(
                self.app,
                '/api/discover/problems',
                method='POST',
                body=json.dumps({'query': bad_q}),
            )
            assert code == 400, f'Expected 400 for {bad_q}, got {code}'
            data = json.loads(body)
            assert data['status'] == 'invalid_query'
            assert isinstance(data['suggestions'], list) and len(data['suggestions']) > 0

        # 2. Gibberish city rejected with HTTP 400 invalid_query
        code, _, body = dispatch_tornado(
            self.app,
            '/api/discover/hackathons',
            method='POST',
            body=json.dumps({'city': 'qqqqq'}),
        )
        assert code == 400
        hbad = json.loads(body)
        assert hbad['status'] == 'invalid_query'
        assert len(hbad['suggestions']) > 0

        # 3. City alias normalization (Madras -> Chennai, Bangalore -> Bengaluru) + ephemeral save=False default
        assert realtime_discovery.validate_discovery_query('Madras', mode='hackathon')['normalized'] == 'Chennai'
        assert realtime_discovery.validate_discovery_query('Bangalore', mode='hackathon')['normalized'] == 'Bengaluru'

        with patch('backend.realtime_discovery._safe_http_get_json', return_value=(None, 'offline')):
            code, _, body = dispatch_tornado(
                self.app,
                '/api/discover/hackathons',
                method='POST',
                body=json.dumps({'city': 'Madras', 'limit': 6}),
            )
            assert code == 200
            h_res = json.loads(body)
            assert h_res['city'] == 'Chennai'
            assert h_res['saved_count'] == 0
            assert len(h_res['hackathons']) >= 3

    def test_realtime_hackathon_discovery_and_location_resolve(self):
        # 1. Location resolve with Nominatim offline -> Haversine nearest-city fallback returns Chennai cleanly
        with patch('backend.realtime_discovery._safe_http_get_json', return_value=(None, 'offline')):
            code, hdrs, body = dispatch_tornado(self.app, '/api/location/resolve?lat=13.0827&lon=80.2707')
            assert code == 200
            assert 'no-store' in hdrs.get('Cache-Control', '')
            loc = json.loads(body)
            assert loc['status'] == 'success'
            assert loc['city'] == 'Chennai'
            assert loc['state'] == 'Tamil Nadu'
            assert loc['country'] == 'India'

        # Invalid coords rejected
        code, _, _ = dispatch_tornado(self.app, '/api/location/resolve?lat=999&lon=80')
        assert code == 400

        # 2. Discover hackathons in Chennai (offline fallback still returns local upcoming Chennai matches)
        with patch('backend.realtime_discovery._safe_http_get_json', return_value=(None, 'offline')):
            code, _, body = dispatch_tornado(
                self.app,
                '/api/discover/hackathons',
                method='POST',
                body=json.dumps({'city': 'Chennai', 'limit': 8, 'save': True}),
            )
            assert code == 200
            hdata = json.loads(body)
            assert hdata['status'] == 'success'
            assert hdata['city'] == 'Chennai'
            assert hdata['source_mode'] == 'curated_fallback'
            assert len(hdata['hackathons']) >= 3
            assert any('chennai' in (h.get('city', '') + ' ' + h.get('location', '')).lower() for h in hdata['hackathons'])

    def test_ai_copilot_ask_traffic_metrics_and_health(self):
        # 0. GET /api/ai-agent/providers lists all 5 supported providers
        code, _, pbody = dispatch_tornado(self.app, '/api/ai-agent/providers')
        assert code == 200
        pdata = json.loads(pbody)
        assert pdata['status'] == 'success'
        provider_ids = {p['id'] for p in pdata['providers']}
        assert {'gemini', 'openai', 'groq', 'openrouter', 'anthropic'} <= provider_ids

        # 1. Multi-turn POST /api/ai-agent/ask with history, city & stack context (forced local_rag_engine)
        with patch.dict(os.environ, {'GEMINI_API_KEY': '', 'OPENAI_API_KEY': '', 'GROQ_API_KEY': '', 'OPENROUTER_API_KEY': '', 'ANTHROPIC_API_KEY': ''}, clear=False):
            code, _, body = dispatch_tornado(
                self.app,
                '/api/ai-agent/ask',
                method='POST',
                body=json.dumps({
                    'message': 'Suggest IoT solar or water problems and Chennai hackathons',
                    'history': [
                        {'role': 'user', 'content': 'We are a 4-member ECE + CS squad in Chennai.'},
                        {'role': 'assistant', 'content': 'Got it — focusing on hardware/IoT + web stacks.'},
                    ],
                    'context': {'city': 'Chennai', 'stack_ids': ['sih-1601']},
                }),
            )
            assert code == 200
            ai_res = json.loads(body)
            assert ai_res['status'] == 'success'
            assert ai_res['engine'] == 'local_rag_engine'
            assert 'provider' in ai_res and 'model' in ai_res and 'setup_hint' in ai_res
            assert len(ai_res['reply']) > 20
            assert isinstance(ai_res['suggested_problems'], list) and len(ai_res['suggested_problems']) >= 1
            assert isinstance(ai_res['suggested_hackathons'], list)
            assert isinstance(ai_res['follow_ups'], list) and len(ai_res['follow_ups']) >= 1

        # Empty message rejected
        code, _, _ = dispatch_tornado(self.app, '/api/ai-agent/ask', method='POST', body='{}')
        assert code == 400

        # 2. GET /api/metrics/traffic & /api/health
        dispatch_tornado(self.app, '/api/problems')
        code, hdrs, body = dispatch_tornado(self.app, '/api/metrics/traffic', headers={'X-Dev-Key': 'pytest-dev-key-0123456789'})
        assert code == 200
        assert 'no-store' in hdrs.get('Cache-Control', '')
        metrics = json.loads(body)
        assert metrics['status'] == 'success'
        assert isinstance(metrics['sentry_configured'], bool)
        assert metrics['total_requests'] >= 2
        assert isinstance(metrics['requests_per_min'], (int, float))
        assert isinstance(metrics['cache_hit_ratio'], float)
        assert isinstance(metrics['routes'], list) and len(metrics['routes']) >= 1
        first_route = metrics['routes'][0]
        assert {'route', 'count', 'errors', 'avg_ms', 'p95_ms', 'max_ms'} <= set(first_route.keys())

        code, _, hbody = dispatch_tornado(self.app, '/api/health')
        assert code == 200
        health = json.loads(hbody)
        assert isinstance(health['sentry_configured'], bool)
        assert health['ai_mode'] in ('local_rag_and_template', 'live_llm_and_rag')
        assert health['problems_count'] >= 180
        assert health['hackathons_count'] >= 35

        # 3. Verify concurrent.futures.TimeoutError resilience in realtime discovery
        with patch('backend.realtime_discovery.concurrent.futures.as_completed', side_effect=TimeoutError('mock timeout')):
            code, _, tbody = dispatch_tornado(
                self.app,
                '/api/discover/problems',
                method='POST',
                body=json.dumps({'query': 'solar', 'limit': 3}),
            )
            assert code == 200
            assert json.loads(tbody)['source_mode'] == 'curated_fallback'

    def test_security_permissions_policy_ssrf_and_discover_rate_limit(self):
        # 1. Permissions-Policy grants geolocation=(self) (never geolocation=())
        for path in ('/', '/api/health', '/api/location/resolve?lat=13.0827&lon=80.2707', '/cosmos.js'):
            code, hdrs, _ = dispatch_tornado(self.app, path)
            assert code == 200
            pp = hdrs.get('Permissions-Policy', '')
            assert 'geolocation=(self)' in pp, f'Missing geolocation=(self) on {path}: {pp}'
            assert 'geolocation=()' not in pp, f'Blocked geolocation=() found on {path}'
            csp = hdrs.get('Content-Security-Policy', '')
            assert "default-src 'self'" in csp and "object-src 'none'" in csp

        # 2. SSRF protection blocks private, loopback, metadata, and .local hosts
        for unsafe_url in (
            'http://127.0.0.1:8000/api/health',
            'http://169.254.169.254/latest/meta-data/',
            'http://10.0.0.1/internal',
            'http://printer.local/status',
        ):
            ok, _ = fetcher._is_safe_public_url(unsafe_url)
            assert ok is False, f'SSRF check failed to block {unsafe_url}'
            res, err = realtime_discovery._safe_http_get_json(unsafe_url)
            assert res is None and err

        # 3. Discover endpoint rate limit returns 429 + Retry-After
        with patch.object(server, 'DISCOVER_RATE_LIMIT_MAX', 2), \
             patch('backend.realtime_discovery._safe_http_get_json', return_value=(None, 'offline')):
            with server._RATE_LIMIT_LOCK:
                server.ENDPOINT_RATE_LIMITER.clear()
            for _ in range(2):
                c, _, _ = dispatch_tornado(
                    self.app,
                    '/api/discover/problems',
                    method='POST',
                    body=json.dumps({'query': 'water'}),
                )
                assert c == 200
            c_lim, h_lim, b_lim = dispatch_tornado(
                self.app,
                '/api/discover/problems',
                method='POST',
                body=json.dumps({'query': 'water'}),
            )
            assert c_lim == 429
            assert int(h_lim.get('Retry-After', '0')) >= 1
            assert json.loads(b_lim)['retry_after_seconds'] >= 1
            with server._RATE_LIMIT_LOCK:
                server.ENDPOINT_RATE_LIMITER.clear()

    def test_security_fail_closed_dev_key_proxy_ip_and_https_cookie(self):
        # 1. Hardcoded BF-DEV-2026 fallback is gone: fails closed when BUILDERSFRAME_DEV_KEY is unset or < 16 chars
        with patch.object(server, 'DEV_VERIFICATION_KEY', ''), patch.dict(os.environ, {'BUILDERSFRAME_DEV_KEY': ''}, clear=False):
            code, _, _ = dispatch_tornado(self.app, '/api/problems/pending', headers={'X-Dev-Key': 'BF-DEV-2026'})
            assert code == 401

        with patch.object(server, 'DEV_VERIFICATION_KEY', 'short-key'), patch.dict(os.environ, {'BUILDERSFRAME_DEV_KEY': 'short-key'}, clear=False):
            code, _, _ = dispatch_tornado(self.app, '/api/problems/pending', headers={'X-Dev-Key': 'short-key'})
            assert code == 401

        strong_key = 'bf-strong-reviewer-secret-2026'
        with patch.object(server, 'DEV_VERIFICATION_KEY', strong_key), patch.dict(os.environ, {'BUILDERSFRAME_DEV_KEY': strong_key}, clear=False):
            code, _, _ = dispatch_tornado(self.app, '/api/problems/pending', headers={'X-Dev-Key': strong_key})
            assert code == 200

        # 2. Proxy IP resolution ignores X-Forwarded-For unless BF_TRUST_PROXY=1, and uses rightmost hop when trusted
        class _Req:
            def __init__(self, xff='', remote_ip='10.0.0.5'):
                self.headers = {'X-Forwarded-For': xff}
                self.remote_ip = remote_ip

        with patch.dict(os.environ, {'BF_TRUST_PROXY': ''}, clear=False):
            assert server._resolve_client_ip(_Req(xff='1.2.3.4, 203.0.113.9', remote_ip='10.0.0.5')) == '10.0.0.5'
        with patch.dict(os.environ, {'BF_TRUST_PROXY': '1', 'BF_TRUST_PROXY_HOPS': '1'}, clear=False):
            assert server._resolve_client_ip(_Req(xff='1.2.3.4, 203.0.113.9', remote_ip='10.0.0.5')) == '203.0.113.9'

        # 3. Session cookie sets Secure only over HTTPS / trusted X-Forwarded-Proto=https
        with patch.dict(os.environ, {'BF_TRUST_PROXY': '1'}, clear=False):
            code_tls, hdrs_tls, _ = dispatch_tornado(
                self.app,
                '/api/auth/demo',
                method='POST',
                headers={'X-Forwarded-Proto': 'https'},
                body='{}',
            )
            assert code_tls == 200
            set_cookie_tls = hdrs_tls.get('Set-Cookie', '')
            assert 'HttpOnly' in set_cookie_tls and 'Secure' in set_cookie_tls

        code_plain, hdrs_plain, _ = dispatch_tornado(self.app, '/api/auth/demo', method='POST', body='{}')
        assert code_plain == 200
        set_cookie_plain = hdrs_plain.get('Set-Cookie', '')
        assert 'HttpOnly' in set_cookie_plain and 'Secure' not in set_cookie_plain

    def test_frontend_gargantua_contracts_ids_css_and_assets(self):
        # 1. index.html ?v=9 assets, zero duplicate IDs, and required interactive IDs
        html = (ROOT_DIR / 'static' / 'index.html').read_text(encoding='utf-8')
        for ref in (
            '/cosmos.css?v=9',
            '/vendor/three.min.js',
            '/gargantua.js?v=9',
            '/gargantua-shaders.js?v=9',
            '/gargantua-camera.js?v=9',
            '/models.js?v=9',
            '/cosmos.js?v=9',
            'Space+Grotesk',
        ):
            assert ref in html, f'Missing asset ref in static/index.html: {ref}'

        assert html.index('/gargantua.js?v=9') < html.index('/cosmos.js?v=9')
        assert html.index('/gargantua-shaders.js?v=9') < html.index('/cosmos.js?v=9')
        assert html.index('/gargantua-camera.js?v=9') < html.index('/cosmos.js?v=9')
        assert html.index('/models.js?v=9') < html.index('/cosmos.js?v=9')

        html_no_script = re.sub(r'<script\b[^>]*>.*?</script>', '', html, flags=re.S | re.I)
        ids = re.findall(r'\bid=["\']([^"\']+)["\']', html_no_script)
        assert len(ids) == len(set(ids)), f'Duplicate IDs found in static/index.html'

        for req_id in (
            'space', 'intro', 'introTitle', 'introRule', 'introSub', 'shotHud', 'skyToggle',
            'chSearch', 'probLiveBar', 'discoverProbBtn', 'chSearchWarn', 'hkSearchWarn',
            'chMore', 'hkMore', 'locBar', 'gpsBtn', 'locStatus', 'cityInput', 'cityChips',
            'discoverHackBtn', 'liveLoader', 'loaderCancel', 'dBody',
        ):
            assert req_id in ids, f'Missing required ID in index.html: {req_id}'

        for removed_id in ('themeToggle', 'aiDrawer', 'openAi', 'tip', 'labels'):
            assert removed_id not in ids, f'Removed ID still present in index.html: {removed_id}'

        # 2. Balanced braces in static/cosmos.css, permanent Obsidian-Amber tokens & required feature classes
        css = (ROOT_DIR / 'static' / 'cosmos.css').read_text(encoding='utf-8')
        css_clean = re.sub(r'/\*.*?\*/', '', css, flags=re.S)
        css_clean = re.sub(r'"(?:\\.|[^"\\])*"|\'(?:\\.|[^\'\\])*\'', '""', css_clean)
        assert css_clean.count('{') == css_clean.count('}')
        for token in ('#02030a', '#ffb35c', '#9ed0ff'):
            assert token in css, f'Missing theme token {token} in cosmos.css'
        for cls in ('.shot-pill', '.sky-toggle', '.scard.dragging', '.col.drag-over', '.loc-bar', '.live-badge', '.loader-ring', '.model-caption', '.load-more-btn', '.search-warn'):
            assert cls in css, f'Missing CSS rule {cls} in cosmos.css'

        # 3. Verify Gargantua geodesic pipeline, shaders, camera shots A-F, 36+ BFModels archetypes, and cosmos.js hooks serve 200 OK
        for path in ('/gargantua.js', '/gargantua-shaders.js', '/gargantua-camera.js', '/models.js', '/cosmos.js', '/cosmos.css'):
            c, _, body = dispatch_tornado(self.app, path)
            assert c == 200, f'Failed to serve {path}'

        garg_src = (ROOT_DIR / 'static' / 'gargantua.js').read_text(encoding='utf-8')
        assert 'aces(' in garg_src and 'uSharp' in garg_src

        shaders_src = (ROOT_DIR / 'static' / 'gargantua-shaders.js').read_text(encoding='utf-8')
        for u in ('uTime', 'uResolution', 'uCamPos', 'uCamRight', 'uCamUp', 'uCamFwd', 'uFovTan', 'uHolePos', 'uHoleScale', 'uDiskTilt', 'uExposure', 'uBloom', 'uGrain', 'uChroma', 'uQuality', 'uScatter'):
            assert u in shaders_src, f'Missing uniform {u} in gargantua-shaders.js'

        cam_src = (ROOT_DIR / 'static' / 'gargantua-camera.js').read_text(encoding='utf-8')
        for fn in ('startIntro', 'skipIntro', 'isIntroActive', 'getShotMeta', 'setRoute', 'setScrollProgress', 'update'):
            assert fn in cam_src, f'Missing method {fn} in gargantua-camera.js'

        models_src = (ROOT_DIR / 'static' / 'models.js').read_text(encoding='utf-8')
        assert 'pickSpec' in models_src and 'mount' in models_src and '.stl' in models_src
        cosmos_src = (ROOT_DIR / 'static' / 'cosmos.js').read_text(encoding='utf-8')
        for hook in ('Gargantua.createPost', 'createGargantuaPass', 'GargantuaCamera', 'BFModels.mount', 'skyMode', '/api/discover/problems', '/api/discover/hackathons', '/api/location/resolve'):
            assert hook in cosmos_src, f'Missing hook {hook} in cosmos.js'

        # 4. Negative assertions: Light Mode, Copilot UI, and constellation hover tooltips are absent
        for removed_tok in ('themeToggle', '[data-theme="light"]', 'aiDrawer', 'openAi', '#tip', 'setHover'):
            assert removed_tok not in html, f'Removed token {removed_tok} still in index.html'
            assert removed_tok not in css, f'Removed token {removed_tok} still in cosmos.css'
            assert removed_tok not in cosmos_src, f'Removed token {removed_tok} still in cosmos.js'

    def test_jsc_5_script_integration_boot_zero_tdz_errors(self):
        jsc_bin = Path('/System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc')
        if not jsc_bin.is_file():
            self.skipTest('macOS JavaScriptCore CLI not available on this host')

        harness = r'''
        const elCache = new Map();
        const makeEl = (tag) => ({
          tagName: tag || 'DIV',
          style: { setProperty() {}, removeProperty() {} },
          dataset: {},
          classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
          setAttribute() {},
          getAttribute() { return null; },
          appendChild() {},
          addEventListener() {},
          removeEventListener() {},
          querySelector(sel) { return makeEl('SPAN'); },
          querySelectorAll() { return []; },
          getBoundingClientRect() { return { left: 0, top: 0, width: 1280, height: 800 }; },
          getContext() { return null; },
          focus() {},
          blur() {},
          innerHTML: '',
          textContent: '',
          value: '',
          hidden: false,
          closest() { return null; },
        });
        const getStubEl = (key) => {
          if (!elCache.has(key)) elCache.set(key, makeEl('DIV'));
          return elCache.get(key);
        };
        const doc = {
          readyState: 'loading',
          documentElement: { dataset: {}, style: { setProperty() {} } },
          body: makeEl('BODY'),
          createElement: makeEl,
          querySelector(sel) { return getStubEl(sel); },
          querySelectorAll() { return []; },
          getElementById(id) { return getStubEl('#' + id); },
          addEventListener() {},
          removeEventListener() {},
        };
        const storage = new Map();
        const win = {
          document: doc,
          location: { hash: '', pathname: '/', search: '', href: 'http://localhost/' },
          localStorage: {
            getItem(k) { return storage.has(k) ? storage.get(k) : null; },
            setItem(k, v) { storage.set(k, String(v)); },
          },
          matchMedia() { return { matches: false, addEventListener() {} }; },
          addEventListener() {},
          removeEventListener() {},
          scrollTo() {},
          requestAnimationFrame() { return 1; },
          cancelAnimationFrame() {},
          fetch() { return Promise.resolve({ ok: true, json: () => Promise.resolve({ problems: [], hackathons: [], providers: [] }) }); },
          innerWidth: 1280,
          innerHeight: 800,
          devicePixelRatio: 2,
          scrollY: 0,
        };
        globalThis.window = win;
        globalThis.self = win;
        globalThis.document = doc;
        globalThis.location = win.location;
        globalThis.localStorage = win.localStorage;
        globalThis.matchMedia = win.matchMedia;
        globalThis.addEventListener = win.addEventListener;
        globalThis.removeEventListener = win.removeEventListener;
        globalThis.scrollTo = win.scrollTo;
        globalThis.requestAnimationFrame = win.requestAnimationFrame;
        globalThis.cancelAnimationFrame = win.cancelAnimationFrame;
        globalThis.fetch = win.fetch;
        globalThis.innerWidth = 1280;
        globalThis.innerHeight = 800;
        globalThis.devicePixelRatio = 2;
        globalThis.performance = { now: () => 100 };
        globalThis.console = { log() {}, warn() {}, error() {}, info() {} };
        globalThis.setTimeout = () => 1;
        globalThis.clearTimeout = () => {};
        globalThis.navigator = { geolocation: null, userAgent: 'jsc' };

        for (const rel of [
          'static/vendor/three.min.js',
          'static/gargantua.js',
          'static/gargantua-shaders.js',
          'static/gargantua-camera.js',
          'static/models.js',
          'static/cosmos.js',
        ]) {
          new Function(read(rel))();
        }
        if (!globalThis.THREE || !win.Gargantua || !win.GargantuaShaders || !win.GargantuaCamera || !win.BFModels) {
          throw new Error('Missing expected global namespace after 6-script boot');
        }
        print('5_SCRIPT_BOOT_OK');
        '''
        with tempfile.NamedTemporaryFile('w', suffix='.js', delete=False, encoding='utf-8') as tf:
            tf.write(harness)
            harness_path = tf.name
        try:
            proc = subprocess.run(
                [str(jsc_bin), harness_path],
                cwd=str(ROOT_DIR),
                capture_output=True,
                text=True,
                timeout=15,
            )
            assert proc.returncode == 0, f'JSC 5-script boot failed: {proc.stderr or proc.stdout}'
            assert '5_SCRIPT_BOOT_OK' in proc.stdout
        finally:
            os.unlink(harness_path)


class TestD3IntroAndUxLayer:
    def _read(self, name):
        import os
        root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        with open(os.path.join(root, 'static', name), encoding='utf-8') as f:
            return f.read()

    def test_intro_is_short_and_centred(self):
        import re
        js = self._read('gargantua.js')
        dur = float(re.search(r'DURATION:\s*([0-9.]+)', js).group(1))
        assert dur <= 6.0, 'intro must stay under ~6s'
        cosmos = self._read('cosmos.js')
        assert "home:       { p: [0, 1.5, 16],  l: [0, -1.1, -14], bh: [0, 1.2, -9]" in cosmos  # hole centred on hero

    def test_ux_layer_wired(self):
        html = self._read('index.html')
        assert '/ux-motion.js?v=9' in html
        ux = self._read('ux-motion.js')
        for token in ('bf-pulse', 'rubber', 'maskReveal', 'bf-staged', 'bf.freq', 'dock-more', 'bfNet'):
            assert token in ux
        css = self._read('cosmos.css')
        for token in ('.mask-reveal', 'body.bf-staged', '#bfNet', '.dock-extra', 'min-height:44px'):
            assert token in css
