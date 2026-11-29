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

    assert len(probs) == 75
    assert len(hacks) == 26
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
