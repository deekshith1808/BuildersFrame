#!/usr/bin/env python3
"""Consistent SQLite backup (uses the online backup API, safe while the server runs).

Usage:  python tools/backup_db.py [--keep 14] [--dest backups]
Schedule with cron:  0 * * * *  cd /app && .venv/bin/python tools/backup_db.py
Backups are gzip-compressed, timestamped, rotated, and git-ignored.
"""
import argparse, glob, gzip, os, shutil, sqlite3, sys, tempfile
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def backup(db_path, dest_dir, keep=14):
    os.makedirs(dest_dir, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    name = os.path.splitext(os.path.basename(db_path))[0]
    out = os.path.join(dest_dir, f'{name}-{stamp}.db.gz')
    with tempfile.TemporaryDirectory() as tmp:
        snap = os.path.join(tmp, 'snap.db')
        src = sqlite3.connect(db_path)
        dst = sqlite3.connect(snap)
        with dst:
            src.backup(dst)
        src.close(); dst.close()
        with open(snap, 'rb') as f_in, gzip.open(out, 'wb') as f_out:
            shutil.copyfileobj(f_in, f_out)
    for old in sorted(glob.glob(os.path.join(dest_dir, f'{name}-*.db.gz')))[:-keep]:
        os.remove(old)
    return out


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--db', default=os.path.join(ROOT, 'buildersframe.db'))
    ap.add_argument('--dest', default=os.path.join(ROOT, 'backups'))
    ap.add_argument('--keep', type=int, default=14)
    a = ap.parse_args()
    print(backup(a.db, a.dest, a.keep))
