"""validate → extracting → indexing → verifying, with recorded stage history."""
import hashlib
import json
import time
from concurrent.futures import ThreadPoolExecutor

from . import config, db, retrieval, rules
from .extract import ParseError, classify, extract, parse
from .interpret import interpret
from .tracing import span

ALLOWED = (".pdf", ".txt", ".md", ".csv")
MAX_BYTES = 10 * 1024 * 1024
TERMINAL = ("complete", "failed")
pool = ThreadPoolExecutor(max_workers=2)


def validate(filename: str, data: bytes) -> str | None:
    if not filename.lower().endswith(ALLOWED):
        return "Unsupported file type. Use PDF, TXT, MD or CSV."
    if not data:
        return "The file is empty."
    if len(data) > MAX_BYTES:
        return "The file is larger than 10 MB."
    return None


def add_document(con, application_id: str, filename: str, data: bytes, path=None) -> tuple[int | None, str | None]:
    filename = filename.replace("\\", "/").split("/")[-1][:180]
    reason = validate(filename, data)
    if reason:
        return None, reason
    sha = hashlib.sha256(data).hexdigest()
    if db.one(con, "SELECT id FROM documents WHERE application_id=? AND sha256=?", application_id, sha):
        return None, "This exact file is already attached to the application."
    folder = (path.parent / "uploads") if path else config.upload_dir()
    folder.mkdir(parents=True, exist_ok=True)
    stored = folder / sha
    stored.write_bytes(data)
    doc_id = db.insert(con, "documents", application_id=application_id, filename=filename, sha256=sha,
                       size_bytes=len(data), category=None, category_confidence=None, status="queued",
                       uploaded_at=db.now(), path=str(stored))
    db.audit(con, "document.uploaded", "analyst", application_id, filename=filename)
    return doc_id, None


def _stage(path, doc_id, stage, delay):
    with db.session(path) as con:
        con.execute("UPDATE documents SET status=?, error=NULL WHERE id=?", (stage, doc_id))
        sid = db.insert(con, "stages", document_id=doc_id, stage=stage, state="running", started_at=db.now())
    if delay:
        time.sleep(delay)
    return sid


def _finish(con, sid, state="done", error=None):
    con.execute("UPDATE stages SET state=?, finished_at=?, error=? WHERE id=?", (state, db.now(), error, sid))


def process_document(doc_id: int, path=None, delay: float | None = None):
    delay = config.stage_delay() if delay is None else delay
    with db.session(path) as con:
        doc = db.one(con, "SELECT * FROM documents WHERE id=?", doc_id)
    sid = None
    try:
        with span(f"process:{doc['filename']}", doc["application_id"], path):
            sid = _stage(path, doc_id, "extracting", delay)
            with open(doc["path"], "rb") as fh:
                pages = parse(fh.read(), doc["filename"])
            if doc["category_source"] == "analyst":
                category, conf = doc["category"], 1.0
            else:
                category, conf = classify("\n".join(pages), doc["filename"])
            with db.session(path) as con:
                for table in ("pages", "chunks", "fields"):
                    con.execute(f"DELETE FROM {table} WHERE document_id=?", (doc_id,))
                for i, text in enumerate(pages, 1):
                    db.insert(con, "pages", document_id=doc_id, page_no=i, text=text)
                for f in extract(category, pages):
                    db.insert(con, "fields", document_id=doc_id, **f)
                con.execute("UPDATE documents SET category=?, category_confidence=?, page_count=? WHERE id=?",
                            (category, conf, len(pages), doc_id))
                _finish(con, sid)
            sid = _stage(path, doc_id, "indexing", delay)
            with db.session(path) as con:
                for i, text in enumerate(pages, 1):
                    for s, e in retrieval.chunk(text):
                        db.insert(con, "chunks", document_id=doc_id, page_no=i, char_start=s, char_end=e,
                                  text=text[s:e])
                _finish(con, sid)
            sid = _stage(path, doc_id, "verifying", delay)
            with db.session(path) as con:
                _finish(con, sid)
                con.execute("UPDATE documents SET status='complete' WHERE id=?", (doc_id,))
    except Exception as exc:
        message = str(exc) if isinstance(exc, ParseError) else f"Processing failed ({type(exc).__name__})."
        with db.session(path) as con:
            if sid:
                _finish(con, sid, "failed", message)
            con.execute("UPDATE documents SET status='failed', error=? WHERE id=?", (message, doc_id))
            db.audit(con, "document.failed", "pipeline", doc["application_id"], filename=doc["filename"],
                     error=message)
    with db.session(path) as con:
        pending = db.one(con, "SELECT COUNT(*) n FROM documents WHERE application_id=? AND status NOT IN "
                              "('complete','failed')", doc["application_id"])["n"]
    if not pending:
        run_checks(doc["application_id"], path)


def application_chunks(con, application_id: str) -> list[dict]:
    return db.rows(con, "SELECT c.*, d.filename FROM chunks c JOIN documents d ON d.id=c.document_id "
                        "WHERE d.application_id=? AND d.status='complete' ORDER BY c.id", application_id)


def _source_matches(con, cite) -> bool:
    page = db.one(con, "SELECT text FROM pages WHERE document_id=? AND page_no=?",
                  cite["document_id"], cite["page_no"])
    return bool(page) and page["text"][cite["char_start"]:cite["char_end"]] == cite["quote"]


def run_checks(application_id: str, path=None):
    """Re-run all rules. Reviews survive while a finding's evidence is unchanged."""
    with span("checks", application_id, path), db.session(path) as con:
        con.execute("BEGIN IMMEDIATE")
        app = db.one(con, "SELECT * FROM applications WHERE id=?", application_id)
        docs = db.rows(con, "SELECT * FROM documents WHERE application_id=?", application_id)
        fields = db.rows(con, "SELECT f.* FROM fields f JOIN documents d ON d.id=f.document_id "
                              "WHERE d.application_id=? ORDER BY d.filename, f.id", application_id)
        drafts = rules.run_all(rules.Ctx(app, docs, fields, db.thresholds(con))) if docs else []
        chunks = application_chunks(con, application_id)
        existing = {(r["rule_id"], r["fkey"]): r for r in
                    db.rows(con, "SELECT * FROM findings WHERE application_id=?", application_id)}
        for d in drafts:
            signature = hashlib.sha1(json.dumps([[c["kind"], c["statement"]] for c in d["claims"]]
                                                + [d["severity"], d["outcome"]]).encode()).hexdigest()
            old = existing.pop((d["rule_id"], d["fkey"]), None)
            base = {k: d[k] for k in ("severity", "title", "explanation", "why", "outcome")}
            if old and old["signature"] == signature and not old["superseded"]:
                continue
            if old:
                fid = old["id"]
                con.execute("UPDATE findings SET severity=?,title=?,explanation=?,why=?,outcome=?,signature=?,"
                            "superseded=0,review_state='unreviewed' WHERE id=?", (*base.values(), signature, fid))
                con.execute("DELETE FROM citations WHERE claim_id IN (SELECT id FROM claims WHERE finding_id=?)", (fid,))
                con.execute("DELETE FROM claims WHERE finding_id=?", (fid,))
                db.audit(con, "finding.evidence_changed", "pipeline", application_id, fid, title=d["title"])
            else:
                fid = db.insert(con, "findings", application_id=application_id, rule_id=d["rule_id"],
                                fkey=d["fkey"], signature=signature, created_at=db.now(), **base)
                db.audit(con, "finding.raised", "pipeline", application_id, fid, title=d["title"],
                         severity=d["severity"])
            passages = retrieval.search(chunks, d["query"], 3)
            for c in d["claims"]:
                cite = c.get("cite")
                if cite:
                    status = "source_matched" if _source_matches(con, cite) else "unsupported"
                elif c["kind"] == "calculated_fact":
                    status = "calc_reproduced"
                else:
                    status = "unsupported"
                cid = db.insert(con, "claims", finding_id=fid, kind=c["kind"], statement=c["statement"],
                                value=c["value"], formula=c["formula"], check_status=status)
                if cite:
                    hit = next((p for p in passages if p["document_id"] == cite["document_id"]
                                and p["char_start"] <= cite["char_start"] < p["char_end"]), None)
                    db.insert(con, "citations", claim_id=cid, method="extractor", query=d["query"],
                              score=hit and hit["score"], rank=hit and hit["rank"], **cite)
                elif c["kind"] == "calculated_fact":
                    # A calculation cites the source spans it was computed from.
                    for src in (x["cite"] for x in d["claims"] if x.get("cite")):
                        db.insert(con, "citations", claim_id=cid, method="calculation_input", **src)
        for old in existing.values():
            if not old["superseded"]:
                con.execute("UPDATE findings SET superseded=1 WHERE id=?", (old["id"],))
                db.audit(con, "finding.superseded", "pipeline", application_id, old["id"], title=old["title"])
        refresh_status(con, application_id)
    interpret(application_id, path)


def refresh_status(con, application_id: str):
    app = db.one(con, "SELECT * FROM applications WHERE id=?", application_id)
    docs = db.rows(con, "SELECT status FROM documents WHERE application_id=?", application_id)
    findings = db.rows(con, "SELECT * FROM findings WHERE application_id=? AND superseded=0", application_id)
    issues = [f for f in findings if f["outcome"] != "supported" and f["review_state"] != "dismissed"]
    sevs = {f["severity"] for f in issues}
    if not docs:
        risk, status = "unassessed", "draft"
    else:
        risk = ("high" if "critical" in sevs else "elevated" if "high" in sevs
                else "moderate" if sevs else "low")
        open_ = [f for f in findings if f["review_state"] in ("unreviewed", "needs_more_info")
                 and f["outcome"] != "supported"]
        if any(d["status"] not in TERMINAL for d in docs):
            status = "processing"
        elif any(f["rule_id"] == "R08" and f["review_state"] != "dismissed" for f in findings):
            status = "awaiting_documents"
        elif open_:
            status = "in_review"
        else:
            status = "decision_ready"
    if app["status"] in ("approved", "declined"):
        status = app["status"]
    con.execute("UPDATE applications SET status=?, risk_band=?, updated_at=? WHERE id=?",
                (status, risk, db.now(), application_id))


def submit(doc_id: int):
    pool.submit(process_document, doc_id)
