"""Private Postgres schema in production, or one SQLite file on a developer machine."""
import json
import os
import sqlite3
from contextlib import closing, contextmanager
from functools import lru_cache
from pathlib import Path
from uuid import uuid4

import numpy as np

ROOT = Path(__file__).resolve().parents[1] / ".ask-j"
ROOT.mkdir(exist_ok=True, mode=0o700)


@lru_cache(maxsize=1)
def pool(url):
    from psycopg.rows import dict_row
    from psycopg_pool import ConnectionPool
    return ConnectionPool(url, min_size=1, max_size=4, timeout=8, open=True,
                          kwargs={"row_factory": dict_row, "prepare_threshold": None,
                                  "connect_timeout": 8})


@contextmanager
def database():
    url = os.getenv("RAG_DATABASE_URL")
    connection = (pool(url).connection() if url else
                  closing(sqlite3.connect(os.getenv("RAG_SQLITE", ROOT / "knowledge.db"), timeout=10)))
    with connection as db:
        if url:
            db.execute("SET LOCAL search_path TO ask_j, extensions, public")
        else:
            db.row_factory = sqlite3.Row
            db.execute("PRAGMA foreign_keys = ON")
            db.executescript("""
                CREATE TABLE IF NOT EXISTS entries(
                  id TEXT PRIMARY KEY, title TEXT, category TEXT, body TEXT, published BOOLEAN);
                CREATE TABLE IF NOT EXISTS passages(
                  entry_id TEXT REFERENCES entries(id) ON DELETE CASCADE, content TEXT, embedding TEXT);
            """)
        yield lambda sql, args=(): db.execute(sql.replace("?", "%s") if url else sql, args)
        if not url:
            db.commit()


def entries():
    with database() as run:
        return [dict(row) | {"published": bool(row["published"])} for row in
                run("SELECT * FROM entries ORDER BY category, title").fetchall()]


def save(item, passages):
    key = item.id or str(uuid4())
    values = (item.title, item.category, item.body, item.published, key)
    with database() as run:
        if item.id:
            if not run("UPDATE entries SET title=?,category=?,body=?,published=? WHERE id=?", values).rowcount:
                raise KeyError(key)
        else:
            run("INSERT INTO entries(title,category,body,published,id) VALUES(?,?,?,?,?)", values)
        run("DELETE FROM passages WHERE entry_id=?", (key,))
        for content, vector in passages:
            run("INSERT INTO passages(entry_id,content,embedding) VALUES(?,?,?)",
                (key, content, json.dumps(vector)))
    return key


def delete(key):
    with database() as run:
        run("DELETE FROM entries WHERE id=?", (key,))


def search(vector):
    # Publication is checked inside both queries, even if old vectors exist.
    with database() as run:
        if os.getenv("RAG_DATABASE_URL"):
            rows = run("""
              SELECT title, category, content, 1 - (embedding <=> ?::vector) AS score
              FROM passages JOIN entries ON entry_id=id WHERE published
              ORDER BY score DESC LIMIT 4
            """, (json.dumps(vector),)).fetchall()
        else:
            matches = run("""SELECT title, category, content, embedding
                             FROM passages JOIN entries ON entry_id=id WHERE published""")
            rows = sorted((dict(r) | {"score": float(np.dot(vector, json.loads(r["embedding"])))}
                           for r in matches), key=lambda r: -r["score"])[:4]
        return [{"title": r["title"], "text": r["content"], "category": r["category"],
                 "score": round(r["score"], 3)} for r in rows if r["score"] >= 0.30]
