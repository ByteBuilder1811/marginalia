import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone

from . import config

SCHEMA = """
CREATE TABLE IF NOT EXISTS applications(
  id TEXT PRIMARY KEY, company_name TEXT, product TEXT, requested_amount INTEGER, analyst TEXT,
  status TEXT, risk_band TEXT, scenario_slug TEXT, is_history INTEGER DEFAULT 0,
  created_at TEXT, updated_at TEXT, decided_at TEXT);
CREATE TABLE IF NOT EXISTS documents(
  id INTEGER PRIMARY KEY, application_id TEXT, filename TEXT, sha256 TEXT, size_bytes INTEGER,
  category TEXT, category_confidence REAL, category_source TEXT DEFAULT 'auto', status TEXT,
  error TEXT, page_count INTEGER DEFAULT 0, uploaded_at TEXT, path TEXT);
CREATE TABLE IF NOT EXISTS pages(document_id INTEGER, page_no INTEGER, text TEXT);
CREATE TABLE IF NOT EXISTS chunks(id INTEGER PRIMARY KEY, document_id INTEGER, page_no INTEGER,
  char_start INTEGER, char_end INTEGER, text TEXT);
CREATE TABLE IF NOT EXISTS fields(id INTEGER PRIMARY KEY, document_id INTEGER, field TEXT, raw TEXT,
  value TEXT, page_no INTEGER, char_start INTEGER, char_end INTEGER);
CREATE TABLE IF NOT EXISTS stages(id INTEGER PRIMARY KEY, document_id INTEGER, stage TEXT, state TEXT,
  started_at TEXT, finished_at TEXT, error TEXT);
CREATE TABLE IF NOT EXISTS findings(id INTEGER PRIMARY KEY, application_id TEXT, rule_id TEXT, fkey TEXT,
  severity TEXT, title TEXT, explanation TEXT, why TEXT, outcome TEXT, review_state TEXT DEFAULT 'unreviewed',
  superseded INTEGER DEFAULT 0, signature TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS claims(id INTEGER PRIMARY KEY, finding_id INTEGER, kind TEXT, statement TEXT,
  value TEXT, formula TEXT, check_status TEXT);
CREATE TABLE IF NOT EXISTS citations(id INTEGER PRIMARY KEY, claim_id INTEGER, document_id INTEGER,
  page_no INTEGER, char_start INTEGER, char_end INTEGER, quote TEXT, method TEXT, query TEXT,
  score REAL, rank INTEGER);
CREATE TABLE IF NOT EXISTS reviews(id INTEGER PRIMARY KEY, finding_id INTEGER, decision TEXT, note TEXT,
  reviewer TEXT, previous_state TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY, ts TEXT, actor TEXT, application_id TEXT,
  finding_id INTEGER, action TEXT, detail TEXT);
CREATE TABLE IF NOT EXISTS eval_runs(id INTEGER PRIMARY KEY, started_at TEXT, finished_at TEXT,
  pipeline_version TEXT, status TEXT, summary TEXT, detail TEXT);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, name TEXT, email TEXT UNIQUE, role TEXT, title TEXT, blurb TEXT,
  password_hash TEXT, active INTEGER DEFAULT 1, created_at TEXT, last_login_at TEXT);
CREATE TABLE IF NOT EXISTS traces(id INTEGER PRIMARY KEY, application_id TEXT, name TEXT, url TEXT,
  duration_ms INTEGER, created_at TEXT);
"""


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def connect(path=None) -> sqlite3.Connection:
    path = path or config.db_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(path, timeout=10)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA journal_mode=WAL")
    con.execute("PRAGMA busy_timeout=8000")
    return con


@contextmanager
def session(path=None):
    con = connect(path)
    try:
        yield con
        con.commit()
    finally:
        con.close()


def init(path=None):
    with session(path) as con:
        con.executescript(SCHEMA)


def rows(con, sql, *args) -> list[dict]:
    return [dict(r) for r in con.execute(sql, args)]


def one(con, sql, *args) -> dict | None:
    r = con.execute(sql, args).fetchone()
    return dict(r) if r else None


def insert(con, table, **values) -> int:
    cols = ",".join(values)
    marks = ",".join("?" * len(values))
    return con.execute(f"INSERT INTO {table}({cols}) VALUES({marks})", list(values.values())).lastrowid


def audit(con, action, actor="system", application_id=None, finding_id=None, ts=None, **detail):
    insert(con, "audit", ts=ts or now(), actor=actor, application_id=application_id,
           finding_id=finding_id, action=action, detail=json.dumps(detail))


DEFAULT_THRESHOLDS = {
    "revenue_warn_pct": 2.0, "revenue_critical_pct": 10.0, "staleness_months": 18,
    "min_bank_months": 3, "credits_ratio_min": 0.6, "leverage_max": 0.8,
    "request_to_revenue_max": 0.5, "returned_items_max": 2,
}


def thresholds(con) -> dict:
    out = dict(DEFAULT_THRESHOLDS)
    for r in rows(con, "SELECT key,value FROM settings"):
        if r["key"] in out:
            out[r["key"]] = json.loads(r["value"])
    return out
