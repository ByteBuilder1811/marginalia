"""Marginalia HTTP API. Sign-in is on in the public demo and when CT_AUTH=1; otherwise it is open for local single-analyst use."""
import json
import platform
import re
import threading
from datetime import datetime, timedelta, timezone

from fastapi import FastAPI, HTTPException, Query, Request, Response, UploadFile
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse
from pydantic import BaseModel, Field

from . import auth, config, db, evaluate, pipeline, retrieval, rules, scenarios, seed

app = FastAPI(title="Marginalia", version=config.PIPELINE_VERSION)
SEV_WEIGHT = {"critical": 100, "high": 60, "medium": 30, "low": 10, "info": 0}
DISCLAIMER = ("Synthetic demonstration data. Findings are produced by deterministic checks and, where shown, a "
              "language model. They are not verified facts until a reviewer records a decision, and they are not "
              "credit advice.")
# In a public demo only these writes are open; everything else that changes data is refused.
DEMO_WRITES = re.compile(r"^/api/(findings/\d+/decision|applications/APP-\d+/outcome|eval/runs)$")


# Who may change what. Reads are open to anyone signed in; writes not listed here need any signed-in role.
WRITE_ROLES = [
    (re.compile(r"^/api/(findings/\d+/decision|applications/APP-\d+/outcome)$"), {"reviewer", "admin"}),
    (re.compile(r"^/api/(settings|settings/rerun-all|users/[\w-]+)$"), {"admin"}),
    (re.compile(r"^/api/(applications|applications/APP-\d+/(documents|rerun-checks)|documents/\d+/retry)$"), {"analyst", "admin"}),
]
OPEN_PATHS = {"/api/auth/me", "/api/auth/login", "/api/auth/demo", "/api/auth/logout", "/api/system/status"}


def deny(status, detail):
    return JSONResponse({"detail": detail}, status)


@app.middleware("http")
async def guard(request, call_next):
    path, write = request.url.path, request.method not in ("GET", "HEAD", "OPTIONS")
    user = auth.user_from(request.cookies) if path.startswith("/api/") else None
    request.state.user = user
    response = None
    if auth.auth_required() and path.startswith("/api/") and path not in OPEN_PATHS and not user:
        response = deny(401, "Sign in to continue.")
    elif config.public_demo() and write and not DEMO_WRITES.match(path) and not path.startswith("/api/auth/"):
        response = deny(403, "This is a public demo: uploads, new applications and settings are locked.")
    elif auth.auth_required() and write and user and not path.startswith("/api/auth/"):
        for pattern, roles in WRITE_ROLES:
            if pattern.match(path) and user["role"] not in roles:
                label = auth.ROLES[user["role"]]["label"]
                response = deny(403, f"Your role ({label}) cannot do this. It needs: {', '.join(sorted(auth.ROLES[r]['label'] for r in roles))}.")
                break
    if response is None:
        response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "same-origin"
    return response


def actor(request: Request, fallback: str) -> str:
    u = getattr(request.state, "user", None)
    return u["name"] if u else fallback


@app.on_event("startup")
def startup():
    seed.seed()
    auth.ensure_users()
    # Jobs do not survive a restart, so surface them as retryable failures.
    with db.session() as con:
        con.execute("UPDATE documents SET status='failed', error='Interrupted by a restart. Retry processing.' "
                    "WHERE status NOT IN ('complete','failed')")
        con.execute("UPDATE eval_runs SET status='failed' WHERE status='running'")


def need(row, what="Record"):
    if not row:
        raise HTTPException(404, f"{what} not found.")
    return row


def get_app(con, app_id):
    return need(db.one(con, "SELECT * FROM applications WHERE id=?", app_id), "Application")


def age_hours(ts):
    return (datetime.now(timezone.utc) - datetime.fromisoformat(ts)).total_seconds() / 3600


def findings_for(con, where: str, *args) -> list[dict]:
    out = db.rows(con, f"SELECT * FROM findings WHERE superseded=0 AND {where}", *args)
    for f in out:
        f.pop("signature")
        f["rule_title"] = rules.RULES.get(f["rule_id"], f["rule_id"])
        f["claims"] = db.rows(con, "SELECT * FROM claims WHERE finding_id=? ORDER BY id", f["id"])
        for c in f["claims"]:
            c["citations"] = db.rows(con, "SELECT c.*, d.filename, d.category FROM citations c JOIN documents d "
                                          "ON d.id=c.document_id WHERE claim_id=? ORDER BY c.id", c["id"])
        f["reviews"] = db.rows(con, "SELECT * FROM reviews WHERE finding_id=? ORDER BY id DESC", f["id"])
    out.sort(key=lambda f: (rules.SEVERITIES.index(f["severity"]), f["rule_id"], f["fkey"]))
    return out


def summaries(con, where="1=1", *args):
    apps = db.rows(con, f"SELECT * FROM applications WHERE {where}", *args)
    docs = {r["application_id"]: r for r in db.rows(
        con, "SELECT application_id, COUNT(*) total, SUM(status='complete') done, SUM(status='failed') failed "
             "FROM documents GROUP BY application_id")}
    finds = {r["application_id"]: r for r in db.rows(
        con, "SELECT application_id, SUM(review_state IN ('unreviewed','needs_more_info')) open, "
             "SUM(review_state IN ('confirmed','dismissed')) reviewed, "
             "SUM(severity='critical' AND review_state IN ('unreviewed','needs_more_info')) critical "
             "FROM findings WHERE superseded=0 AND outcome!='supported' GROUP BY application_id")}
    for a in apps:
        d, f = docs.get(a["id"], {}), finds.get(a["id"], {})
        a["docs_total"], a["docs_complete"], a["docs_failed"] = d.get("total", 0), d.get("done", 0), d.get("failed", 0)
        a["findings_open"], a["findings_reviewed"], a["critical_open"] = (
            f.get("open", 0), f.get("reviewed", 0), f.get("critical", 0))
    return apps


@app.get("/api/overview")
def overview(window: int = Query(30, ge=7, le=90)):
    now = datetime.now(timezone.utc)
    start, prev = now - timedelta(days=window), now - timedelta(days=2 * window)
    with db.session() as con:
        apps = summaries(con)

        def between(col, a, b):
            return [x for x in apps if x[col] and a.isoformat() <= x[col] < b.isoformat()]

        def median_days(items):
            vals = sorted((datetime.fromisoformat(x["decided_at"]) - datetime.fromisoformat(x["created_at"]))
                          .total_seconds() / 86400 for x in items)
            return round(vals[len(vals) // 2], 1) if vals else None

        later = now + timedelta(days=1)
        kpis = []
        for key, label, cur, old in (
                ("submitted", "Applications received", len(between("created_at", start, later)),
                 len(between("created_at", prev, start))),
                ("decided", "Decisions recorded", len(between("decided_at", start, later)),
                 len(between("decided_at", prev, start))),
                ("turnaround", "Median days to decision", median_days(between("decided_at", start, later)),
                 median_days(between("decided_at", prev, start)))):
            kpis.append({"key": key, "label": label, "value": cur, "previous": old})
        weeks = []
        for i in range(max(window // 7, 4) - 1, -1, -1):
            a, b = now - timedelta(days=7 * (i + 1)), now - timedelta(days=7 * i)
            weeks.append({"week_ending": b.date().isoformat(), "submitted": len(between("created_at", a, b)),
                          "decided": len(between("decided_at", a, b))})
        severity = db.rows(con, "SELECT severity, SUM(review_state IN ('unreviewed','needs_more_info')) open, "
                                "SUM(review_state IN ('confirmed','dismissed')) reviewed FROM findings "
                                "WHERE superseded=0 AND outcome!='supported' GROUP BY severity")
        severity.sort(key=lambda r: rules.SEVERITIES.index(r["severity"]))
        active = [a for a in apps if a["status"] not in ("approved", "declined")]
        active.sort(key=lambda a: (-a["critical_open"], -a["findings_open"], a["created_at"]))
        top = findings_for(con, "outcome!='supported' AND review_state='unreviewed'")[:4]
        names = {a["id"]: a["company_name"] for a in apps}
        return {
            "window": window, "as_of": db.now(), "kpis": kpis, "weeks": weeks, "severity": severity,
            "active": active,
            "pending_reviews": sum(a["findings_open"] for a in active),
            "critical_open": sum(a["critical_open"] for a in active),
            "attention": [{"id": f["id"], "application_id": f["application_id"], "severity": f["severity"],
                           "title": f["title"], "company_name": names[f["application_id"]],
                           "outcome": f["outcome"], "explanation": f["explanation"], "claims": f["claims"]} for f in top],
            "risk": [{"band": b, "count": sum(a["risk_band"] == b for a in active)}
                     for b in ("high", "elevated", "moderate", "low", "unassessed")],
            "activity": activity(con, limit=12),
        }


def activity(con, application_id=None, finding_id=None, limit=50):
    sql, args = "SELECT a.*, p.company_name FROM audit a LEFT JOIN applications p ON p.id=a.application_id WHERE 1=1", []
    if application_id:
        sql, args = sql + " AND a.application_id=?", args + [application_id]
    if finding_id:
        sql, args = sql + " AND a.finding_id=?", args + [finding_id]
    out = db.rows(con, sql + " ORDER BY a.ts DESC, a.id DESC LIMIT ?", *args, limit)
    for r in out:
        r["detail"] = json.loads(r["detail"])
    return out


@app.get("/api/audit")
def audit_list(application_id: str | None = None, finding_id: int | None = None, limit: int = Query(50, le=200)):
    with db.session() as con:
        return activity(con, application_id, finding_id, limit)


@app.get("/api/applications")
def applications():
    with db.session() as con:
        return sorted(summaries(con), key=lambda a: a["created_at"], reverse=True)


class NewApplication(BaseModel):
    company_name: str = Field(min_length=2, max_length=120)
    product: str = Field(pattern="^(term_loan|overdraft|asset_finance)$")
    requested_amount: int = Field(gt=0, le=100_000_000)
    analyst: str = Field(min_length=2, max_length=60)


@app.post("/api/applications", status_code=201)
def create_application(body: NewApplication):
    with db.session() as con:
        con.execute("BEGIN IMMEDIATE")
        last = db.one(con, "SELECT MAX(CAST(SUBSTR(id,5) AS INTEGER)) n FROM applications WHERE id LIKE 'APP-%'")["n"]
        app_id = f"APP-{(last or 1040) + 1}"
        db.insert(con, "applications", id=app_id, status="draft", risk_band="unassessed",
                  created_at=db.now(), updated_at=db.now(), **body.model_dump())
        db.audit(con, "application.created", f"analyst:{body.analyst}", app_id, company=body.company_name)
        return get_app(con, app_id)


@app.get("/api/applications/{app_id}")
def application_detail(app_id: str):
    with db.session() as con:
        a = need(next(iter(summaries(con, "id=?", app_id)), None), "Application")
        docs = db.rows(con, "SELECT id,filename,category,category_confidence,category_source,status,error,"
                            "page_count,size_bytes,uploaded_at FROM documents WHERE application_id=? ORDER BY filename", app_id)
        for d in docs:
            d["stages"] = db.rows(con, "SELECT stage,state,started_at,finished_at,error FROM stages "
                                       "WHERE document_id=? ORDER BY id DESC LIMIT 3", d["id"])[::-1]
        fields = db.rows(con, "SELECT f.*, d.filename, d.category FROM fields f JOIN documents d ON d.id=f.document_id "
                              "WHERE d.application_id=? AND f.field!='returned_item' ORDER BY d.filename, f.id", app_id)
        required = rules.REQUIRED.get(a["product"], [])
        checklist = [{"category": c, "label": rules.CATEGORY_LABEL[c],
                      "document_ids": [d["id"] for d in docs if d["category"] == c and d["status"] == "complete"]}
                     for c in required]
        return {"app": a, "documents": docs, "fields": fields, "checklist": checklist}


class Outcome(BaseModel):
    outcome: str = Field(pattern="^(approved|declined)$")
    reviewer: str = Field(min_length=2, max_length=60)
    note: str = Field(min_length=5, max_length=1000)
    confirm: bool


@app.post("/api/applications/{app_id}/outcome")
def application_outcome(app_id: str, body: Outcome, request: Request):
    with db.session() as con:
        a = get_app(con, app_id)
        if not body.confirm:
            raise HTTPException(422, "Confirm the decision before recording it.")
        if a["status"] != "decision_ready":
            raise HTTPException(409, "Every finding must be reviewed before a decision can be recorded.")
        con.execute("UPDATE applications SET status=?, decided_at=?, updated_at=? WHERE id=?",
                    (body.outcome, db.now(), db.now(), app_id))
        db.audit(con, f"application.{body.outcome}", f"analyst:{actor(request, body.reviewer)}", app_id, note=body.note,
                 company=a["company_name"])
        return get_app(con, app_id)


@app.post("/api/applications/{app_id}/documents")
async def upload(app_id: str, files: list[UploadFile]):
    accepted, rejected = [], []
    blobs = [(f.filename or "unnamed", await f.read(pipeline.MAX_BYTES + 1)) for f in files[:30]]
    with db.session() as con:
        a = get_app(con, app_id)
        if a["status"] in ("approved", "declined"):
            raise HTTPException(409, "This application is closed.")
        for name, data in blobs:
            doc_id, reason = pipeline.add_document(con, app_id, name, data)
            if doc_id:
                accepted.append({"id": doc_id, "filename": name})
            else:
                rejected.append({"filename": name, "reason": reason})
        if accepted:
            con.execute("UPDATE applications SET status='processing' WHERE id=?", (app_id,))
    for d in accepted:
        pipeline.submit(d["id"])
    return {"accepted": accepted, "rejected": rejected}


def get_doc(con, doc_id):
    return need(db.one(con, "SELECT * FROM documents WHERE id=?", doc_id), "Document")


@app.get("/api/documents/{doc_id}")
def document(doc_id: int):
    with db.session() as con:
        d = get_doc(con, doc_id)
        d.pop("path")
        return {"doc": d, "pages": db.rows(con, "SELECT page_no,text FROM pages WHERE document_id=? ORDER BY page_no", doc_id),
                "fields": db.rows(con, "SELECT * FROM fields WHERE document_id=?", doc_id)}


class CategoryBody(BaseModel):
    category: str


@app.patch("/api/documents/{doc_id}")
def set_category(doc_id: int, body: CategoryBody):
    if body.category not in rules.CATEGORY_LABEL:
        raise HTTPException(422, "Unknown category.")
    with db.session() as con:
        d = get_doc(con, doc_id)
        if d["status"] not in pipeline.TERMINAL:
            raise HTTPException(409, "Wait for processing to finish.")
        con.execute("UPDATE documents SET category=?, category_source='analyst', status='queued' WHERE id=?",
                    (body.category, doc_id))
        db.audit(con, "document.recategorised", "analyst", d["application_id"], filename=d["filename"],
                 category=body.category)
    pipeline.submit(doc_id)
    return {"ok": True}


@app.post("/api/documents/{doc_id}/retry")
def retry(doc_id: int):
    with db.session() as con:
        d = get_doc(con, doc_id)
        if d["status"] != "failed":
            raise HTTPException(409, "Only failed documents can be retried.")
        con.execute("UPDATE documents SET status='queued', error=NULL WHERE id=?", (doc_id,))
    pipeline.submit(doc_id)
    return {"ok": True}


@app.post("/api/applications/{app_id}/rerun-checks")
def rerun(app_id: str):
    with db.session() as con:
        get_app(con, app_id)
    pipeline.run_checks(app_id)
    return {"ok": True}


@app.get("/api/applications/{app_id}/findings")
def app_findings(app_id: str):
    with db.session() as con:
        get_app(con, app_id)
        return findings_for(con, "application_id=?", app_id)


@app.get("/api/applications/{app_id}/search")
def app_search(app_id: str, q: str = Query(min_length=1, max_length=200), k: int = Query(8, le=25)):
    with db.session() as con:
        get_app(con, app_id)
        return retrieval.search(pipeline.application_chunks(con, app_id), q, k)


class Decision(BaseModel):
    decision: str = Field(pattern="^(confirmed|dismissed|needs_more_info|unreviewed)$")
    note: str = Field(default="", max_length=1000)
    reviewer: str = Field(min_length=2, max_length=60)
    confirm: bool = False


@app.post("/api/findings/{finding_id}/decision")
def decide(finding_id: int, body: Decision, request: Request):
    if not body.confirm:
        raise HTTPException(422, "Confirm the decision before recording it.")
    if body.decision != "confirmed" and len(body.note.strip()) < 5:
        raise HTTPException(422, "Add a note of at least 5 characters explaining this decision.")
    with db.session() as con:
        f = need(db.one(con, "SELECT * FROM findings WHERE id=? AND superseded=0", finding_id), "Finding")
        a = get_app(con, f["application_id"])
        if a["status"] in ("approved", "declined"):
            raise HTTPException(409, "This application is closed; its findings are read-only.")
        seed.decide(con, f, body.decision, body.note.strip(), actor(request, body.reviewer.strip()), db.now())
        pipeline.refresh_status(con, f["application_id"])
        return findings_for(con, "id=?", finding_id)[0]


@app.get("/api/review/queue")
def queue():
    with db.session() as con:
        apps = {a["id"]: a for a in db.rows(con, "SELECT * FROM applications")}
        items = findings_for(con, "outcome!='supported' AND review_state IN ('unreviewed','needs_more_info')")
        out = []
        for f in items:
            a = apps[f["application_id"]]
            if a["status"] in ("approved", "declined"):
                continue
            hours = max(age_hours(f["created_at"]), 0)
            bonus = 15 if f["outcome"] == "insufficient_evidence" else 0
            f.update(company_name=a["company_name"], age_hours=round(hours, 1),
                     priority=round(SEV_WEIGHT[f["severity"]] + min(hours, 72) / 3 + bonus))
            out.append(f)
        return sorted(out, key=lambda f: -f["priority"])


def build_report(con, app_id):
    a = get_app(con, app_id)
    findings = findings_for(con, "application_id=?", app_id)
    issues = [f for f in findings if f["outcome"] != "supported"]
    return {"generated_at": db.now(), "app": a, "findings": findings,
            "unreviewed_count": sum(f["review_state"] in ("unreviewed", "needs_more_info") for f in issues),
            "issue_count": len(issues), "disclaimer": DISCLAIMER}


STATE_LABEL = {"unreviewed": "Unreviewed", "confirmed": "Confirmed by reviewer", "dismissed": "Dismissed",
               "needs_more_info": "Needs information"}
KIND_LABEL = {"source_fact": "Source", "calculated_fact": "Calculated",
              "model_interpretation": "Model interpretation (unverified)", "unresolved_claim": "Unresolved"}


def markdown(report):
    a, notes = report["app"], []
    lines = [f"# Investigation report: {a['company_name']} ({a['id']})", "", f"Generated {report['generated_at']}", "",
             f"> {report['disclaimer']}", "",
             f"**{report['unreviewed_count']} of {report['issue_count']} issues are not yet reviewed.**", ""]
    for f in report["findings"]:
        lines += [f"## [{f['severity'].upper()}] {f['title']}",
                  f"Review state: {STATE_LABEL[f['review_state']]} · {f['rule_id']} {f['rule_title']}", "",
                  f["explanation"], ""]
        for c in f["claims"]:
            refs = ""
            for x in c["citations"]:
                notes.append(f"[^c{x['id']}]: {x['filename']}, page {x['page_no']}: “{x['quote']}”")
                refs += f"[^c{x['id']}]"
            formula = f" ({c['formula']})" if c["formula"] else ""
            lines.append(f"- **{KIND_LABEL[c['kind']]}:** {c['statement']}{formula}{refs}")
        for r in f["reviews"][:1]:
            lines.append(f"- Reviewer {r['reviewer']}: {r['decision'].replace('_', ' ')}. {r['note']}")
        lines.append("")
    return "\n".join(lines + notes) + "\n"


@app.get("/api/applications/{app_id}/report")
def report(app_id: str):
    with db.session() as con:
        return build_report(con, app_id)


@app.get("/api/applications/{app_id}/report.{fmt}")
def export(app_id: str, fmt: str):
    with db.session() as con:
        data = build_report(con, app_id)
        if fmt not in ("md", "json"):
            raise HTTPException(404, "Unknown format.")
        db.audit(con, "report.exported", "analyst", app_id, format=fmt)
    body = markdown(data) if fmt == "md" else json.dumps(data, indent=2)
    media = "text/markdown" if fmt == "md" else "application/json"
    return PlainTextResponse(body, media_type=f"{media}; charset=utf-8",
                             headers={"Content-Disposition": f'attachment; filename="{app_id}-report.{fmt}"'})


@app.get("/api/eval/scenarios")
def eval_scenarios():
    return [{"slug": s["slug"], "title": s["title"], "company": s["company"], "planted": s["planted"],
             "expected": [{"rule_id": r, "severity": sev, "outcome": o, "rule_title": rules.RULES[r]}
                          for r, _, sev, o in s["expected"]]} for s in scenarios.build()]


def run_row(r):
    r["summary"], r["detail"] = json.loads(r["summary"] or "{}"), json.loads(r["detail"] or "{}")
    return r


@app.get("/api/eval/runs")
def eval_runs():
    with db.session() as con:
        return [run_row(r) for r in db.rows(con, "SELECT * FROM eval_runs ORDER BY id DESC LIMIT 20")]


@app.post("/api/eval/runs", status_code=202)
def start_eval():
    with db.session() as con:
        if db.one(con, "SELECT 1 x FROM eval_runs WHERE status='running'"):
            raise HTTPException(409, "An evaluation is already running.")
    run_id = evaluate.create_run()
    threading.Thread(target=evaluate.run_and_store, args=(run_id,), daemon=True).start()
    return {"run_id": run_id}


@app.get("/api/system/status")
def status():
    with db.session() as con:
        counts = {t: db.one(con, f"SELECT COUNT(*) n FROM {t}")["n"]
                  for t in ("applications", "documents", "findings", "audit")}
        docs = db.rows(con, "SELECT status, COUNT(*) n FROM documents GROUP BY status")
        traces = db.rows(con, "SELECT t.*, p.company_name FROM traces t LEFT JOIN applications p "
                              "ON p.id=t.application_id ORDER BY t.id DESC LIMIT 15")
    path = config.db_path()
    return {"public_demo": config.public_demo(), "pipeline_version": config.PIPELINE_VERSION, "python": platform.python_version(),
            "db": {"file": path.name, "size_bytes": path.stat().st_size},
            "counts": counts, "documents": docs, "traces": traces,
            "llm": {"configured": config.llm_configured(), "enabled": config.llm_enabled(),
                    "model": config.llm_model() if config.llm_enabled() else None},
            "langfuse": {"configured": config.langfuse_configured()},
            "stage_delay_ms": int(config.stage_delay() * 1000)}


@app.get("/api/settings")
def get_settings():
    with db.session() as con:
        return {"thresholds": db.thresholds(con), "defaults": db.DEFAULT_THRESHOLDS}


class Thresholds(BaseModel):
    revenue_warn_pct: float = Field(ge=0, le=100)
    revenue_critical_pct: float = Field(ge=0, le=100)
    staleness_months: int = Field(ge=1, le=120)
    min_bank_months: int = Field(ge=1, le=24)
    credits_ratio_min: float = Field(ge=0, le=2)
    leverage_max: float = Field(ge=0, le=10)
    request_to_revenue_max: float = Field(ge=0, le=10)
    returned_items_max: int = Field(ge=0, le=50)


@app.put("/api/settings")
def put_settings(body: Thresholds, request: Request):
    if body.revenue_critical_pct < body.revenue_warn_pct:
        raise HTTPException(422, "The critical gap must not be below the warning gap.")
    with db.session() as con:
        for key, value in body.model_dump().items():
            con.execute("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                        (key, json.dumps(value)))
        db.audit(con, "settings.updated", f"analyst:{actor(request, 'analyst')}", **body.model_dump())
    return get_settings()


@app.post("/api/settings/rerun-all")
def rerun_all():
    with db.session() as con:
        ids = [r["id"] for r in db.rows(con, "SELECT id FROM applications WHERE is_history=0 "
                                             "AND status NOT IN ('approved','declined','draft','processing')")]
    for app_id in ids:
        pipeline.run_checks(app_id)
    return {"rechecked": len(ids)}


class Login(BaseModel):
    email: str = Field(min_length=3, max_length=120)
    password: str = Field(min_length=1, max_length=200)


class Persona(BaseModel):
    user_id: str


def start_session(request: Request, response: Response, user: dict):
    secure = request.url.scheme == "https" or request.headers.get("x-forwarded-proto") == "https"
    response.set_cookie(auth.COOKIE, auth.make_token(user["id"]), max_age=auth.SESSION_HOURS * 3600, httponly=True,
                        samesite="lax", secure=secure, path="/")
    with db.session() as con:
        con.execute("UPDATE users SET last_login_at=? WHERE id=?", (db.now(), user["id"]))
        db.audit(con, "auth.sign_in", f"analyst:{user['name']}", role=user["role"], via="demo persona" if config.public_demo() else "password")
    return {"user": auth.public(user)}


@app.get("/api/auth/me")
def me(request: Request):
    out = {"auth_required": auth.auth_required(), "demo": config.public_demo(), "roles": auth.ROLES,
           "user": auth.public(request.state.user) if request.state.user else None}
    if config.public_demo() and not request.state.user:
        with db.session() as con:
            out["personas"] = [auth.public(u) for u in db.rows(con, "SELECT * FROM users WHERE active=1 ORDER BY rowid")]
    return out


@app.post("/api/auth/demo")
def sign_in_persona(body: Persona, request: Request, response: Response):
    if not config.public_demo():
        raise HTTPException(404, "Not found.")
    with db.session() as con:
        user = need(db.one(con, "SELECT * FROM users WHERE id=? AND active=1", body.user_id), "Persona")
    return start_session(request, response, user)


@app.post("/api/auth/login")
def sign_in(body: Login, request: Request, response: Response):
    if config.public_demo():
        raise HTTPException(404, "This demo has no passwords. Choose a role instead.")
    key = f"{request.client.host if request.client else '-'}|{body.email.lower().strip()}"
    if auth.throttled(key):
        raise HTTPException(429, "Too many attempts. Wait ten minutes and try again.")
    with db.session() as con:
        user = db.one(con, "SELECT * FROM users WHERE lower(email)=? AND active=1", body.email.lower().strip())
    if not user or not auth.check_password(body.password, user.get("password_hash")):
        auth.fail(key)
        raise HTTPException(401, "Email or password is not right.")
    return start_session(request, response, user)


@app.post("/api/auth/logout")
def sign_out(request: Request, response: Response):
    u = request.state.user
    if u:
        with db.session() as con:
            db.audit(con, "auth.sign_out", f"analyst:{u['name']}")
    response.delete_cookie(auth.COOKIE, path="/")
    return {"ok": True}


@app.get("/api/users")
def list_users(request: Request):
    if auth.auth_required() and (not request.state.user or request.state.user["role"] != "admin"):
        raise HTTPException(403, "Only administrators can see the team.")
    with db.session() as con:
        return {"users": [auth.public(u) for u in db.rows(con, "SELECT * FROM users ORDER BY rowid")], "roles": auth.ROLES}


class UserPatch(BaseModel):
    role: str | None = Field(default=None, pattern="^(analyst|reviewer|admin)$")
    active: bool | None = None


@app.patch("/api/users/{user_id}")
def patch_user(user_id: str, body: UserPatch, request: Request):
    me_ = request.state.user
    if auth.auth_required() and (not me_ or me_["role"] != "admin"):
        raise HTTPException(403, "Only administrators can change roles.")
    if me_ and me_["id"] == user_id:
        raise HTTPException(409, "You cannot change your own role or access. Ask another administrator.")
    with db.session() as con:
        u = need(db.one(con, "SELECT * FROM users WHERE id=?", user_id), "Person")
        role = body.role or u["role"]
        active = u["active"] if body.active is None else int(body.active)
        con.execute("UPDATE users SET role=?, active=? WHERE id=?", (role, active, user_id))
        db.audit(con, "user.updated", f"analyst:{actor(request, 'admin')}", person=u["name"], role=role, active=bool(active))
        return auth.public(db.one(con, "SELECT * FROM users WHERE id=?", user_id))


DIST = config.ROOT / "frontend" / "dist"


@app.get("/{path:path}", include_in_schema=False)
def spa(path: str):
    if path.startswith("api/") or not DIST.exists():
        raise HTTPException(404, "Not found.")
    target = (DIST / path).resolve()
    if path and target.is_file() and target.is_relative_to(DIST.resolve()):
        return FileResponse(target)
    return FileResponse(DIST / "index.html")
