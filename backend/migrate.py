"""Copy published local knowledge into an initialized Ask J. PostgreSQL schema."""
import argparse
import json
import math
import os
import sqlite3
from contextlib import closing
from pathlib import Path

import psycopg
from dotenv import load_dotenv
from psycopg.conninfo import conninfo_to_dict

ROOT = Path(__file__).resolve().parents[1]


def snapshot(path):
    with closing(sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        db.execute("BEGIN")
        if db.execute("PRAGMA quick_check").fetchone()[0] != "ok":
            raise ValueError("SQLite integrity check failed.")
        records = []
        for row in db.execute("SELECT id,title,category,body FROM entries WHERE published=1 ORDER BY id"):
            chunks = db.execute("SELECT content,embedding FROM passages WHERE entry_id=? ORDER BY rowid",
                                (row[0],)).fetchall()
            if not chunks:
                raise ValueError("A public entry has no index. Reindex it before copying.")
            for _, raw in chunks:
                vec = json.loads(raw)
                if len(vec) != 384 or not all(math.isfinite(v) for v in vec):
                    raise ValueError("Invalid local vector. Reindex before copying.")
            records.append((row, chunks))
        return records


def transfer(db, records):
    db.execute("SET LOCAL search_path TO ask_j, extensions, public")
    db.execute("SET LOCAL lock_timeout = '5s'")
    db.execute("LOCK TABLE ask_j.entries, ask_j.passages IN SHARE ROW EXCLUSIVE MODE")
    copied = 0
    for row, chunks in records:
        key, title, category, body = row
        current = db.execute(
            "SELECT title,category,body,published FROM ask_j.entries WHERE id=%s", (key,)
        ).fetchone()
        if current:
            if current != (title, category, body, True):
                raise ValueError("Existing ID has different content or visibility. No changes committed.")
        else:
            db.execute("INSERT INTO ask_j.entries(id,title,category,body,published) VALUES(%s,%s,%s,%s,true)", row)
            with db.cursor() as cursor:
                cursor.executemany(
                    "INSERT INTO ask_j.passages(entry_id,content,embedding) VALUES(%s,%s,%s::vector)",
                    [(key, text, vector) for text, vector in chunks])
            copied += 1
        stored = db.execute(
            "SELECT content,embedding::text FROM ask_j.passages WHERE entry_id=%s", (key,)
        ).fetchall()
        if len(stored) != len(chunks):
            raise ValueError("Passage count mismatch. No changes committed.")
        for (text, vector), (expected, raw) in zip(sorted(stored), sorted(chunks)):
            if text != expected or not all(math.isclose(x, y, abs_tol=1e-6) for x, y in
                                           zip(json.loads(vector), json.loads(raw), strict=True)):
                raise ValueError("Passage verification failed. No changes committed.")
    return copied


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="commit the verified copy")
    args = parser.parse_args()
    load_dotenv(ROOT / ".env.local", interpolate=False)
    records = snapshot(Path(os.getenv("RAG_SQLITE", ROOT / ".ask-j/knowledge.db")))
    print(f"Local data verified: {len(records)} published entries, {sum(len(c) for _, c in records)} passages.")
    url = os.getenv("RAG_DATABASE_URL")
    if not url:
        if args.apply:
            raise SystemExit("RAG_DATABASE_URL is missing. Nothing uploaded.")
        print("Local check only. No production database configured.")
        return
    if conninfo_to_dict(url).get("sslmode") not in {"require", "verify-ca", "verify-full"}:
        raise SystemExit("Specify sslmode=require or stronger in RAG_DATABASE_URL.")
    with psycopg.connect(url, connect_timeout=10, prepare_threshold=None) as db:
        count = transfer(db, records)
        if not args.apply:
            db.rollback()
    print(f"{count} new entries, {len(records)-count} already present.")
    print("Verified and committed." if args.apply else "Dry run rolled back. Use --apply to commit.")


if __name__ == "__main__":
    try:
        main()
    except psycopg.Error as exc:
        raise SystemExit(f"PostgreSQL error ({exc.sqlstate or type(exc).__name__}). Check connection, permissions and schema.") from None
