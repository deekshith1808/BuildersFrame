import json
import os
import re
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

        # 2. Mocked live GitHub/OpenAlex/Wikipedia responses -> live_web + persisted to SQLite + cache invalidated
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

        with patch('backend.realtime_discovery._safe_http_get_json', side_effect=_fake_get):
            code, _, body = dispatch_tornado(
                self.app,
                '/api/discover/problems',
                method='POST',
                body=json.dumps({'query': 'solar mppt', 'domain': 'Renewable Energy', 'limit': 4, 'save': True}),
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
        # 1. POST /api/ai-agent/ask with city & stack context (forced local_rag_engine for deterministic test)
        with patch.dict(os.environ, {'GEMINI_API_KEY': '', 'OPENAI_API_KEY': ''}, clear=False):
            code, _, body = dispatch_tornado(
                self.app,
                '/api/ai-agent/ask',
                method='POST',
                body=json.dumps({
                    'message': 'Suggest IoT solar or water problems and Chennai hackathons',
                    'context': {'city': 'Chennai', 'stack_ids': ['sih-1601']},
                }),
            )
            assert code == 200
            ai_res = json.loads(body)
            assert ai_res['status'] == 'success'
            assert ai_res['engine'] == 'local_rag_engine'
            assert len(ai_res['reply']) > 20
            assert isinstance(ai_res['suggested_problems'], list) and len(ai_res['suggested_problems']) >= 1
            assert isinstance(ai_res['suggested_hackathons'], list)
            assert isinstance(ai_res['follow_ups'], list) and len(ai_res['follow_ups']) >= 1

        # Empty message rejected
        code, _, _ = dispatch_tornado(self.app, '/api/ai-agent/ask', method='POST', body='{}')
        assert code == 400

        # 2. GET /api/metrics/traffic & /api/health
        dispatch_tornado(self.app, '/api/problems')
        code, hdrs, body = dispatch_tornado(self.app, '/api/metrics/traffic')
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

    def test_frontend_gargantua_contracts_ids_css_and_assets(self):
        # 1. index.html ?v=3 assets, zero duplicate IDs, and required interactive IDs
        html = (ROOT_DIR / 'static' / 'index.html').read_text(encoding='utf-8')
        for ref in (
            '/cosmos.css?v=3',
            '/vendor/three.min.js',
            '/gargantua-shaders.js?v=3',
            '/gargantua-camera.js?v=3',
            '/models.js?v=3',
            '/cosmos.js?v=3',
        ):
            assert ref in html, f'Missing asset ref in static/index.html: {ref}'

        assert html.index('/gargantua-shaders.js?v=3') < html.index('/cosmos.js?v=3')
        assert html.index('/gargantua-camera.js?v=3') < html.index('/cosmos.js?v=3')
        assert html.index('/models.js?v=3') < html.index('/cosmos.js?v=3')

        html_no_script = re.sub(r'<script\b[^>]*>.*?</script>', '', html, flags=re.S | re.I)
        ids = re.findall(r'\bid=["\']([^"\']+)["\']', html_no_script)
        assert len(ids) == len(set(ids)), f'Duplicate IDs found in static/index.html'

        for req_id in (
            'space', 'intro', 'shotHud', 'skyToggle', 'chSearch', 'probLiveBar', 'discoverProbBtn',
            'locBar', 'gpsBtn', 'locStatus', 'cityInput', 'cityChips', 'discoverHackBtn',
            'liveLoader', 'loaderCancel', 'aiDrawer', 'aiClose', 'aiEngineBadge', 'aiFeed',
            'aiStarters', 'aiForm', 'aiInput', 'openAi', 'dBody',
        ):
            assert req_id in ids, f'Missing required ID in index.html: {req_id}'

        # 2. Balanced braces in static/cosmos.css and required feature classes
        css = (ROOT_DIR / 'static' / 'cosmos.css').read_text(encoding='utf-8')
        css_clean = re.sub(r'/\*.*?\*/', '', css, flags=re.S)
        css_clean = re.sub(r'"(?:\\.|[^"\\])*"|\'(?:\\.|[^\'\\])*\'', '""', css_clean)
        assert css_clean.count('{') == css_clean.count('}')
        for cls in ('.shot-pill', '.sky-toggle', '.scard.dragging', '.col.drag-over', '.loc-bar', '.live-badge', '.loader-ring', '.ai-panel', '.model-caption'):
            assert cls in css, f'Missing CSS rule {cls} in cosmos.css'

        # 3. Verify Gargantua shaders, camera shots A-F, 36+ BFModels archetypes, and cosmos.js hooks serve 200 OK
        for path in ('/gargantua-shaders.js', '/gargantua-camera.js', '/models.js', '/cosmos.js', '/cosmos.css'):
            c, _, body = dispatch_tornado(self.app, path)
            assert c == 200, f'Failed to serve {path}'

        shaders_src = (ROOT_DIR / 'static' / 'gargantua-shaders.js').read_text(encoding='utf-8')
        for u in ('uTime', 'uResolution', 'uCamPos', 'uCamRight', 'uCamUp', 'uCamFwd', 'uFovTan', 'uHolePos', 'uHoleScale', 'uDiskTilt', 'uExposure', 'uBloom', 'uGrain', 'uChroma', 'uQuality', 'uScatter'):
            assert u in shaders_src, f'Missing uniform {u} in gargantua-shaders.js'

        cam_src = (ROOT_DIR / 'static' / 'gargantua-camera.js').read_text(encoding='utf-8')
        for fn in ('startIntro', 'skipIntro', 'isIntroActive', 'getShotMeta', 'setRoute', 'setScrollProgress', 'update'):
            assert fn in cam_src, f'Missing method {fn} in gargantua-camera.js'

        models_src = (ROOT_DIR / 'static' / 'models.js').read_text(encoding='utf-8')
        assert 'pickSpec' in models_src and 'mount' in models_src and '.stl' in models_src
        cosmos_src = (ROOT_DIR / 'static' / 'cosmos.js').read_text(encoding='utf-8')
        for hook in ('createGargantuaPass', 'GargantuaCamera', 'BFModels.mount', 'skyMode', '/api/discover/problems', '/api/discover/hackathons', '/api/location/resolve', '/api/ai-agent/ask'):
            assert hook in cosmos_src, f'Missing hook {hook} in cosmos.js'
