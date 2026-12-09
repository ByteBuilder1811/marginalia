import os
import time

import pytest
from fastapi.testclient import TestClient

from app import evaluate, extract, retrieval, scenarios


@pytest.fixture(scope="module")
def client(tmp_path_factory):
    os.environ["CT_DB_PATH"] = str(tmp_path_factory.mktemp("db") / "t.db")
    os.environ["CT_STAGE_DELAY_MS"] = "0"
    os.environ["ANTHROPIC_API_KEY"] = "sk-ant-test123"
    os.environ["LANGFUSE_SECRET_KEY"] = "sk-lf-secret"
    os.environ.pop("CT_LLM_ENABLED", None)
    from app.main import app
    with TestClient(app) as c:
        yield c


def test_money_and_dates():
    assert extract.money("£2,410,000") == 2410000
    assert extract.money("£2.41m") == 2410000
    assert extract.money("(1,200)") == -1200
    assert extract.money("approximately £300–400k") is None
    assert extract.parse_date("31 March 2026") == "2026-03-31"


def test_extraction_offsets_match_source():
    for s in scenarios.build():
        for name, content in s["files"].items():
            if name.endswith(".txt"):
                pages = extract.parse(content.encode(), name)
                cat, _ = extract.classify("\n".join(pages), name)
                for f in extract.extract(cat, pages):
                    assert pages[f["page_no"] - 1][f["char_start"]:f["char_end"]] == f["raw"]


def test_bm25_ranks_relevant_passage_first():
    chunks = [{"document_id": 1, "char_start": 0, "text": "office address in York"},
              {"document_id": 2, "char_start": 0, "text": "turnover for the year, turnover declared"}]
    assert retrieval.search(chunks, "turnover year")[0]["document_id"] == 2


def test_every_planted_issue_is_found_without_false_positives():
    summary, detail = evaluate.evaluate()
    assert [c["misses"] for c in detail["per_scenario"] if c["misses"]] == []
    assert [c["false_positives"] for c in detail["per_scenario"] if c["false_positives"]] == []
    assert summary["source_match_rate"]["value"] == 1.0


def test_secrets_never_returned(client):
    for url in ("/api/system/status", "/api/settings", "/api/overview", "/api/eval/runs"):
        body = client.get(url).text
        assert "sk-ant-test123" not in body and "sk-lf-secret" not in body


def test_decision_rules_and_audit(client):
    item = client.get("/api/review/queue").json()[0]
    url = f"/api/findings/{item['id']}/decision"
    assert client.post(url, json={"decision": "confirmed", "reviewer": "QA"}).status_code == 422
    assert client.post(url, json={"decision": "dismissed", "reviewer": "QA", "confirm": True}).status_code == 422
    ok = client.post(url, json={"decision": "dismissed", "reviewer": "QA", "note": "Explained by timing", "confirm": True})
    assert ok.json()["review_state"] == "dismissed"
    assert client.get(f"/api/audit?finding_id={item['id']}").json()[0]["action"] == "finding.dismissed"
    # Re-running checks on unchanged evidence must keep the decision.
    client.post(f"/api/applications/{item['application_id']}/rerun-checks")
    after = client.get(f"/api/applications/{item['application_id']}/findings").json()
    assert next(f for f in after if f["id"] == item["id"])["review_state"] == "dismissed"


def test_intake_validation_processing_and_export(client):
    app_id = client.post("/api/applications", json={"company_name": "Test Co Ltd", "product": "term_loan",
                                                    "requested_amount": 1000, "analyst": "QA"}).json()["id"]
    files = [("files", ("notes.docx", b"x")), ("files", ("empty.txt", b"")),
             ("files", ("scan.pdf", scenarios.scanned_pdf())),
             ("files", ("application.txt", scenarios.application("Test Co Ltd", "1", "x", "2020", "A B", 100000, 1000).encode()))]
    res = client.post(f"/api/applications/{app_id}/documents", files=files).json()
    assert {r["filename"] for r in res["rejected"]} == {"notes.docx", "empty.txt"}
    for _ in range(100):
        detail = client.get(f"/api/applications/{app_id}").json()
        if detail["app"]["status"] != "processing":
            break
        time.sleep(0.05)
    by_name = {d["filename"]: d for d in detail["documents"]}
    assert by_name["scan.pdf"]["status"] == "failed" and by_name["application.txt"]["status"] == "complete"
    assert detail["app"]["status"] == "awaiting_documents"
    assert "not yet reviewed" in client.get(f"/api/applications/{app_id}/report.md").text
    assert client.post(f"/api/applications/{app_id}/outcome",
                       json={"outcome": "approved", "reviewer": "QA", "note": "looks fine", "confirm": True}).status_code == 409


def test_public_demo_refuses_writes_outside_the_allow_list(monkeypatch):
    from fastapi.testclient import TestClient
    from app.main import app
    monkeypatch.setenv("CT_PUBLIC_DEMO", "1")
    client = TestClient(app)
    assert client.post("/api/auth/demo", json={"user_id": "u-daniel"}).status_code == 200
    assert client.post("/api/applications", json={}).status_code == 403
    assert client.post("/api/applications/APP-1042/documents").status_code == 403
    assert client.put("/api/settings", json={}).status_code == 403
    assert client.patch("/api/documents/1", json={}).status_code == 403
    # Allowed through the guard, then rejected by validation.
    assert client.post("/api/findings/1/decision", json={}).status_code == 422


def test_demo_requires_a_persona_and_roles_limit_writes(client, monkeypatch):
    from fastapi.testclient import TestClient
    from app.main import app
    monkeypatch.setenv("CT_PUBLIC_DEMO", "1")
    anon = TestClient(app)
    assert anon.get("/api/applications").status_code == 401
    me = anon.get("/api/auth/me").json()
    assert me["user"] is None and [p["role"] for p in me["personas"]] == ["analyst", "reviewer", "admin"]
    assert anon.get("/api/system/status").status_code == 200  # health check stays open
    assert anon.post("/api/auth/login", json={"email": "a@b.c", "password": "x"}).status_code == 404
    analyst = TestClient(app)
    assert analyst.post("/api/auth/demo", json={"user_id": "u-amara"}).status_code == 200
    assert analyst.get("/api/applications").status_code == 200
    denied = analyst.post("/api/findings/1/decision", json={"decision": "confirmed", "reviewer": "x y", "confirm": True})
    assert denied.status_code == 403 and "Analyst" in denied.json()["detail"]
    assert analyst.get("/api/users").status_code == 403
    reviewer = TestClient(app)
    reviewer.post("/api/auth/demo", json={"user_id": "u-priya"})
    ok = reviewer.post("/api/findings/1/decision", json={"decision": "confirmed", "reviewer": "someone else", "confirm": True})
    assert ok.status_code == 200
    assert ok.json()["reviews"][0]["reviewer"] == "Priya Nair"  # the server names the reviewer, not the request body


def test_password_sign_in_throttle_and_tampered_cookie(client, monkeypatch):
    from fastapi.testclient import TestClient
    from app import auth
    from app.main import app
    monkeypatch.delenv("CT_PUBLIC_DEMO", raising=False)
    monkeypatch.setenv("CT_AUTH", "1")
    monkeypatch.setenv("CT_USER_PASSWORD", "correct horse battery")
    auth.ensure_users()
    c = TestClient(app)
    assert c.get("/api/applications").status_code == 401
    bad = {"email": "priya.nair@marginalia.example", "password": "nope"}
    assert [c.post("/api/auth/login", json=bad).status_code for _ in range(6)] == [401] * 5 + [429]
    other = TestClient(app)
    good = other.post("/api/auth/login", json={"email": "Daniel.Whitfield@marginalia.example", "password": "correct horse battery"})
    assert good.status_code == 200 and other.get("/api/users").status_code == 200
    assert "password" not in good.text and "scrypt" not in other.get("/api/users").text
    assert other.patch("/api/users/u-daniel", json={"role": "analyst"}).status_code == 409  # not your own role
    assert other.patch("/api/users/u-amara", json={"role": "reviewer"}).json()["role"] == "reviewer"
    other.patch("/api/users/u-amara", json={"role": "analyst"})
    forged = TestClient(app)
    forged.cookies.set(auth.COOKIE, auth.make_token("u-daniel")[:-3] + "abc")
    assert forged.get("/api/applications").status_code == 401
    other.post("/api/auth/logout")
    assert other.get("/api/applications").status_code == 401
