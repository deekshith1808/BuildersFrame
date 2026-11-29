"""
BuildersFrame Verified Catalog Importer & Schema Validator.

Validates JSON or CSV transfer bundles produced by Tavily verification
and non-destructively upserts verified problems and hackathon events into
SQLite (`buildersframe.db`) without deleting user accounts, stacks, or rooms.

Usage:
    python3 backend/import_verified_catalog.py --bundle data/exports/tavily_verified_catalog.json
"""

import argparse
import csv
import json
import os
import sys
from urllib.parse import urlparse

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

from backend.database import get_db, init_db

VALID_DIFFICULTIES = {'Beginner', 'Intermediate', 'Advanced'}
VALID_CATEGORIES = {'Software', 'Hardware', 'Both'}
VALID_HACKATHON_STATUSES = {'Ongoing', 'Upcoming', 'Closed'}


def is_valid_public_url(url: str) -> bool:
    if not url:
        return False
    parsed = urlparse(url.strip())
    if parsed.scheme not in ('http', 'https') or not parsed.netloc:
        return False
    lower = url.lower()
    if 'example.com' in lower or 'example.org' in lower or 'github.com/example' in lower:
        return False
    return True


def validate_problem_record(p: dict) -> list[str]:
    errors = []
    for req in ('id', 'code', 'title', 'organization', 'domain', 'category', 'summary', 'difficulty', 'checked_date', 'status'):
        if not str(p.get(req) or '').strip():
            errors.append(f"Missing required problem field '{req}'")
    if p.get('category') not in VALID_CATEGORIES:
        errors.append(f"Invalid category '{p.get('category')}' for {p.get('code')}")
    if p.get('difficulty') not in VALID_DIFFICULTIES:
        errors.append(f"Invalid difficulty '{p.get('difficulty')}' for {p.get('code')}")
    sources = p.get('sources') or []
    if not sources or not any(is_valid_public_url(s.get('url', '')) for s in sources):
        errors.append(f"Problem {p.get('code')} must have at least one valid public source URL")
    return errors


def validate_hackathon_record(h: dict) -> list[str]:
    errors = []
    for req in ('id', 'name', 'organizer', 'location', 'region', 'format', 'dates', 'registration_deadline', 'status', 'official_url', 'checked_date'):
        if not str(h.get(req) or '').strip():
            errors.append(f"Missing required hackathon field '{req}'")
    if h.get('status') not in VALID_HACKATHON_STATUSES:
        errors.append(f"Invalid hackathon status '{h.get('status')}' for {h.get('id')}")
    if not is_valid_public_url(h.get('official_url', '')):
        errors.append(f"Invalid official_url '{h.get('official_url')}' for {h.get('id')}")
    fb = h.get('fallback_url', '')
    if fb and not is_valid_public_url(fb):
        errors.append(f"Invalid fallback_url '{fb}' for {h.get('id')}")
    return errors


def load_transfer_bundle(bundle_path: str) -> tuple[list[dict], list[dict]]:
    if bundle_path.lower().endswith('.csv'):
        raise ValueError("Use --problems-csv / --hackathons-csv for CSV imports or pass a JSON bundle.")
    with open(bundle_path, 'r', encoding='utf-8') as f:
        data = json.load(f)
    if isinstance(data, list):
        return data, []
    return data.get('problems', []), data.get('hackathons', [])


def load_problems_csv(csv_path: str) -> list[dict]:
    problems = []
    with open(csv_path, 'r', encoding='utf-8-sig', newline='') as f:
        for row in csv.DictReader(f):
            skills = [s.strip() for s in (row.get('required_skills') or '').split('|') if s.strip()]
            problems.append({
                'id': row['id'].strip(),
                'code': row['code'].strip(),
                'title': row['title'].strip(),
                'organization': row['organization'].strip(),
                'domain': row['domain'].strip(),
                'category': row['category'].strip(),
                'affected_group': (row.get('affected_group') or 'Targeted end users').strip(),
                'summary': row['summary'].strip(),
                'context': (row.get('context') or row['summary']).strip(),
                'constraints': (row.get('constraints') or '').strip(),
                'required_skills': skills or ['Python', 'Web Development'],
                'difficulty': row['difficulty'].strip(),
                'evidence_strength': (row.get('evidence_strength') or 'High').strip(),
                'builders_rating': float(row.get('builders_rating') or 8.5),
                'feasibility_notes': (row.get('feasibility_notes') or '').strip(),
                'sources': [{
                    'name': (row.get('source_name') or row['organization']).strip(),
                    'url': row['source_url'].strip(),
                    'checked_date': row['checked_date'].strip(),
                }],
                'checked_date': row['checked_date'].strip(),
                'status': row.get('status', 'Active').strip(),
                'hints': (row.get('hints') or '').strip(),
                'previous_prototypes': [],
                'sample_solution_direction': (row.get('sample_solution_direction') or '').strip(),
            })
    return problems


def import_records(problems: list[dict], hackathons: list[dict], update_existing: bool = False) -> dict:
    init_db()
    validation_errors = []
    for p in problems:
        validation_errors.extend(validate_problem_record(p))
    for h in hackathons:
        validation_errors.extend(validate_hackathon_record(h))
    if validation_errors:
        raise ValueError("Validation failed:\n" + "\n".join(validation_errors[:20]))

    conn = get_db()
    cursor = conn.cursor()
    p_inserted = 0
    p_updated = 0
    h_inserted = 0
    h_updated = 0

    for p in problems:
        exists = cursor.execute("SELECT id FROM problems WHERE id = ? OR code = ?", (p['id'], p['code'])).fetchone()
        if exists:
            if update_existing:
                cursor.execute('''
                    UPDATE problems
                    SET title = ?, organization = ?, domain = ?, category = ?, affected_group = ?,
                        summary = ?, context = ?, constraints = ?, required_skills = ?, difficulty = ?,
                        evidence_strength = ?, builders_rating = ?, feasibility_notes = ?, sources = ?,
                        checked_date = ?, status = ?, moderation_status = 'published', hints = ?,
                        previous_prototypes = ?, sample_solution_direction = ?
                    WHERE id = ?
                ''', (
                    p['title'], p['organization'], p['domain'], p['category'], p.get('affected_group', ''),
                    p['summary'], p.get('context', p['summary']), p.get('constraints', ''),
                    json.dumps(p.get('required_skills', [])), p['difficulty'],
                    p.get('evidence_strength', 'High'), float(p.get('builders_rating', 8.5)),
                    p.get('feasibility_notes', ''), json.dumps(p.get('sources', [])),
                    p['checked_date'], p.get('status', 'Active'), p.get('hints', ''),
                    json.dumps(p.get('previous_prototypes', [])), p.get('sample_solution_direction', ''),
                    exists['id'],
                ))
                p_updated += 1
            continue

        cursor.execute('''
            INSERT INTO problems (
                id, code, title, organization, domain, category,
                affected_group, summary, context, constraints,
                required_skills, difficulty, evidence_strength,
                builders_rating, feasibility_notes, sources,
                checked_date, status, moderation_status, hints,
                previous_prototypes, sample_solution_direction
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', ?, ?, ?)
        ''', (
            p['id'], p['code'], p['title'], p['organization'], p['domain'], p['category'],
            p.get('affected_group', ''), p['summary'], p.get('context', p['summary']), p.get('constraints', ''),
            json.dumps(p.get('required_skills', [])), p['difficulty'],
            p.get('evidence_strength', 'High'), float(p.get('builders_rating', 8.5)),
            p.get('feasibility_notes', ''), json.dumps(p.get('sources', [])),
            p['checked_date'], p.get('status', 'Active'), p.get('hints', ''),
            json.dumps(p.get('previous_prototypes', [])), p.get('sample_solution_direction', ''),
        ))
        p_inserted += 1

    for h in hackathons:
        exists = cursor.execute("SELECT id FROM hackathons WHERE id = ?", (h['id'],)).fetchone()
        if exists:
            if update_existing:
                cursor.execute('''
                    UPDATE hackathons
                    SET name = ?, organizer = ?, location = ?, city = ?, state = ?, country = ?,
                        region = ?, format = ?, dates = ?, registration_deadline = ?, status = ?,
                        badge = ?, eligibility = ?, team_size = ?, prize_pool = ?, themes = ?,
                        judging_criteria = ?, official_url = ?, fallback_url = ?,
                        verification_status = ?, checked_date = ?, description = ?, matched_problem_ids = ?
                    WHERE id = ?
                ''', (
                    h['name'], h['organizer'], h['location'], h.get('city', ''), h.get('state', ''),
                    h.get('country', 'India'), h['region'], h['format'], h['dates'],
                    h['registration_deadline'], h['status'], h.get('badge', ''), h.get('eligibility', ''),
                    h.get('team_size', ''), h.get('prize_pool', ''), json.dumps(h.get('themes', [])),
                    json.dumps(h.get('judging_criteria', [])), h['official_url'], h.get('fallback_url', ''),
                    h.get('verification_status', 'Verified Official Portal'), h['checked_date'],
                    h.get('description', ''), json.dumps(h.get('matched_problem_ids', [])),
                    exists['id'],
                ))
                h_updated += 1
            continue

        cursor.execute('''
            INSERT INTO hackathons (
                id, name, organizer, location, city, state, country,
                region, format, dates, registration_deadline,
                status, badge, eligibility, team_size, prize_pool,
                themes, judging_criteria, official_url, fallback_url,
                verification_status, checked_date, description, matched_problem_ids
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ''', (
            h['id'], h['name'], h['organizer'], h['location'], h.get('city', ''), h.get('state', ''),
            h.get('country', 'India'), h['region'], h['format'], h['dates'],
            h['registration_deadline'], h['status'], h.get('badge', ''), h.get('eligibility', ''),
            h.get('team_size', ''), h.get('prize_pool', ''), json.dumps(h.get('themes', [])),
            json.dumps(h.get('judging_criteria', [])), h['official_url'], h.get('fallback_url', ''),
            h.get('verification_status', 'Verified Official Portal'), h['checked_date'],
            h.get('description', ''), json.dumps(h.get('matched_problem_ids', [])),
        ))
        h_inserted += 1

    conn.commit()
    conn.close()
    return {
        'problems_inserted': p_inserted,
        'problems_updated': p_updated,
        'hackathons_inserted': h_inserted,
        'hackathons_updated': h_updated,
    }


def main():
    parser = argparse.ArgumentParser(description='Validate and import verified BuildersFrame catalog files.')
    parser.add_argument('--bundle', default=os.path.join(BASE_DIR, 'data', 'exports', 'tavily_verified_catalog.json'))
    parser.add_argument('--problems-csv', help='Optional CSV path of verified problems to import')
    parser.add_argument('--update-existing', action='store_true', help='Update existing matching records')
    args = parser.parse_args()

    if args.problems_csv:
        problems = load_problems_csv(args.problems_csv)
        hackathons = []
    else:
        problems, hackathons = load_transfer_bundle(args.bundle)

    summary = import_records(problems, hackathons, update_existing=args.update_existing)
    print(json.dumps({'status': 'success', **summary}, indent=2))


if __name__ == '__main__':
    main()
