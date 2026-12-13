import json
import os

from backend import database, fetcher, import_verified_catalog


def test_seed_files_have_no_placeholder_example_urls():
    data_dir = os.path.join(os.path.dirname(os.path.dirname(__file__)), 'data')
    for fname in ('seed_problems.json', 'seed_hackathons.json'):
        with open(os.path.join(data_dir, fname), 'r', encoding='utf-8') as f:
            records = json.load(f)
        assert len(records) > 0
        raw = json.dumps(records).lower()
        assert 'github.com/example' not in raw, f'Placeholder repo URL found in {fname}'
        assert 'example.com' not in raw, f'example.com URL found in {fname}'
        assert 'example.org' not in raw, f'example.org URL found in {fname}'
        assert 'gdg-on-campus' not in raw, f'Dead 404 gdg-on-campus URL found in {fname}'

    fetcher_raw = json.dumps(fetcher.DISCOVERABLE_CHALLENGES).lower()
    assert 'github.com/example' not in fetcher_raw


def test_tavily_verified_exports_and_schema_validation():
    exp_dir = os.path.join(os.path.dirname(os.path.dirname(__file__)), 'data', 'exports')
    bundle_path = os.path.join(exp_dir, 'tavily_verified_catalog.json')
    probs_csv_path = os.path.join(exp_dir, 'tavily_verified_problems.csv')
    hacks_csv_path = os.path.join(exp_dir, 'tavily_verified_hackathons.csv')
    assert os.path.exists(bundle_path)
    assert os.path.exists(probs_csv_path)
    assert os.path.exists(hacks_csv_path)

    problems, hackathons = import_verified_catalog.load_transfer_bundle(bundle_path)
    assert len(problems) == 50
    assert len(hackathons) == 15
    for p in problems:
        assert import_verified_catalog.validate_problem_record(p) == []
    for h in hackathons:
        assert import_verified_catalog.validate_hackathon_record(h) == []

    csv_probs = import_verified_catalog.load_problems_csv(probs_csv_path)
    assert len(csv_probs) == 50
    assert csv_probs[0]['code'] == problems[0]['code']


def test_init_db_seeds_problems_hackathons_and_demo_user(isolated_db):
    conn = database.get_db()
    probs = conn.execute('SELECT * FROM problems').fetchall()
    hacks = conn.execute('SELECT * FROM hackathons').fetchall()
    users = conn.execute('SELECT * FROM users ORDER BY email').fetchall()
    conn.close()

    assert len(probs) == 180
    assert len(hacks) == 40
    assert any('chennai' in (h['city'] or h['location'] or '').lower() for h in hacks)
    emails = {u['email']: u for u in users}
    assert 'builder@kpriet.ac.in' in emails
    assert 'dev@buildersframe.local' in emails
    assert emails['builder@kpriet.ac.in']['is_developer'] == 0
    assert emails['dev@buildersframe.local']['is_developer'] == 1


def test_password_hashing_roundtrip():
    pw_hash = database.hash_password('secure_pass_2026')
    assert '$' in pw_hash
    assert database.verify_password('secure_pass_2026', pw_hash) is True
    assert database.verify_password('wrong_pass', pw_hash) is False
    assert database.verify_password('any', 'malformed_hash') is False


def test_sqlite_wal_composite_indexes_and_session_otp_purge(isolated_db):
    conn = database.get_db()
    jm = conn.execute('PRAGMA journal_mode;').fetchone()[0].lower()
    fk = conn.execute('PRAGMA foreign_keys;').fetchone()[0]
    idx_rows = conn.execute("SELECT name FROM sqlite_master WHERE type='index'").fetchall()
    idx_names = {r[0] for r in idx_rows}

    assert jm == 'wal'
    assert fk == 1
    for expected_idx in (
        'idx_problems_mod_domain_rating',
        'idx_user_stacks_user_stage',
        'idx_community_prob_created',
        'idx_collab_status_created',
    ):
        assert expected_idx in idx_names, f'Missing composite index: {expected_idx}'

    # Seed expired session + expired/consumed OTP and verify purge_expired_sessions_and_otps cleans them up
    user_id = conn.execute("SELECT id FROM users LIMIT 1").fetchone()[0]
    conn.execute(
        "INSERT INTO user_sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
        ('expired-tok-1', user_id, '2020-01-01T00:00:00', '2020-01-02T00:00:00'),
    )
    conn.execute(
        "INSERT INTO user_sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
        ('future-tok-1', user_id, '2026-01-01T00:00:00', '2099-01-01T00:00:00'),
    )
    conn.execute(
        "INSERT INTO otp_codes (email, purpose, code_hash, expires_at, consumed, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        ('old@test.local', 'login', 'hash1', '2020-01-02T00:00:00', 0, '2020-01-01T00:00:00'),
    )
    conn.commit()
    conn.close()

    res = database.purge_expired_sessions_and_otps()
    assert res['purged_sessions'] == 1
    assert res['purged_otps'] == 1

    conn = database.get_db()
    remaining = {r[0] for r in conn.execute("SELECT token FROM user_sessions").fetchall()}
    conn.close()
    assert 'expired-tok-1' not in remaining
    assert 'future-tok-1' in remaining

