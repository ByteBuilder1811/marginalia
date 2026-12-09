"""Run the real pipeline over the labelled scenarios in a throwaway database and measure it."""
import json
import re
import tempfile
from pathlib import Path

from . import config, db, pipeline, retrieval, scenarios


def _ratio(num, den):
    return {"num": num, "den": den, "value": round(num / den, 4) if den else None}


def _digits(s):
    return re.sub(r"\D", "", s or "")


def evaluate() -> tuple[dict, dict]:
    cases = scenarios.build()
    totals = dict(cat_ok=0, cat=0, tp=0, fn=0, fp=0, sev_ok=0, cov_ok=0, cov=0, match_ok=0, match=0,
                  hit=0, rr=0.0, q=0)
    per_case, per_rule = [], {}
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "eval.db"
        db.init(path)
        for i, s in enumerate(cases):
            app_id = f"EVAL-{i}"
            with db.session(path) as con:
                db.insert(con, "applications", id=app_id, company_name=s["company"], product=s["product"],
                          requested_amount=s["amount"], analyst="eval", status="draft", risk_band="unassessed",
                          scenario_slug=s["slug"], created_at="2026-11-12T09:00:00+00:00", updated_at=db.now())
                ids = [pipeline.add_document(con, app_id, f, scenarios.as_bytes(c), path)[0]
                       for f, c in s["files"].items()]
            for doc_id in ids:
                pipeline.process_document(doc_id, path, delay=0)
            with db.session(path) as con:
                docs = db.rows(con, "SELECT * FROM documents WHERE application_id=?", app_id)
                found = db.rows(con, "SELECT * FROM findings WHERE application_id=? AND superseded=0", app_id)
                for d in docs:
                    if d["status"] == "complete":
                        totals["cat"] += 1
                        totals["cat_ok"] += d["category"] == scenarios.expected_category(d["filename"])
                actual = {(f["rule_id"], f["fkey"]): f for f in found}
                expected = {(r, k): (sev, out) for r, k, sev, out in s["expected"]}
                misses, extras = [], []
                for key, (sev, outcome) in expected.items():
                    stats = per_rule.setdefault(key[0], {"tp": 0, "fn": 0, "fp": 0})
                    f = actual.get(key)
                    if f and f["outcome"] == outcome:
                        totals["tp"] += 1
                        stats["tp"] += 1
                        totals["sev_ok"] += f["severity"] == sev
                    else:
                        totals["fn"] += 1
                        stats["fn"] += 1
                        misses.append(f"{key[0]} {key[1]}")
                for key, f in actual.items():
                    unexpected_issue = key not in expected and f["outcome"] != "supported"
                    if unexpected_issue or key[0] in s["forbidden"] and f["outcome"] != "supported":
                        totals["fp"] += 1
                        per_rule.setdefault(key[0], {"tp": 0, "fn": 0, "fp": 0})["fp"] += 1
                        extras.append(f"{key[0]} {key[1]}: {f['title']}")
                claims = db.rows(con, "SELECT c.* FROM claims c JOIN findings f ON f.id=c.finding_id WHERE "
                                      "f.application_id=? AND c.kind IN ('source_fact','calculated_fact')", app_id)
                for c in claims:
                    cites = db.rows(con, "SELECT * FROM citations WHERE claim_id=?", c["id"])
                    totals["cov"] += 1
                    if c["kind"] == "calculated_fact":
                        totals["cov_ok"] += bool(cites)
                    else:
                        totals["cov_ok"] += any(
                            x["quote"] in c["statement"] or _digits(x["quote"]) == _digits(c["value"])
                            for x in cites)
                    for x in cites:
                        page = db.one(con, "SELECT text FROM pages WHERE document_id=? AND page_no=?",
                                      x["document_id"], x["page_no"])
                        totals["match"] += 1
                        totals["match_ok"] += page["text"][x["char_start"]:x["char_end"]] == x["quote"]
                chunks = pipeline.application_chunks(con, app_id)
                for query, filename, needle in s["queries"]:
                    results = retrieval.search(chunks, query, 5)
                    rank = next((r["rank"] for r in results
                                 if r["filename"] == filename and needle in r["text"]), None)
                    totals["q"] += 1
                    totals["hit"] += rank is not None
                    totals["rr"] += 1 / rank if rank else 0
                per_case.append({"slug": s["slug"], "title": s["title"], "company": s["company"],
                                 "documents": len(docs), "failed_documents": sum(d["status"] == "failed" for d in docs),
                                 "expected": len(expected), "matched": len(expected) - len(misses),
                                 "misses": misses, "false_positives": extras})
    t = totals
    precision, recall = _ratio(t["tp"], t["tp"] + t["fp"]), _ratio(t["tp"], t["tp"] + t["fn"])
    p, r = precision["value"] or 0, recall["value"] or 0
    summary = {
        "classification_accuracy": _ratio(t["cat_ok"], t["cat"]),
        "finding_precision": precision, "finding_recall": recall,
        "finding_f1": {"value": round(2 * p * r / (p + r), 4) if p + r else None, "num": None, "den": None},
        "severity_accuracy": _ratio(t["sev_ok"], t["tp"]),
        "citation_coverage": _ratio(t["cov_ok"], t["cov"]),
        "source_match_rate": _ratio(t["match_ok"], t["match"]),
        "retrieval_recall_at_5": _ratio(t["hit"], t["q"]),
        "retrieval_mrr": {"value": round(t["rr"] / t["q"], 4) if t["q"] else None, "num": None, "den": t["q"]},
    }
    return summary, {"per_scenario": per_case, "per_rule": per_rule}


def run_and_store(run_id: int):
    try:
        summary, detail = evaluate()
        status = "complete"
    except Exception as exc:
        summary, detail, status = {}, {"error": type(exc).__name__}, "failed"
    with db.session() as con:
        con.execute("UPDATE eval_runs SET finished_at=?, status=?, summary=?, detail=? WHERE id=?",
                    (db.now(), status, json.dumps(summary), json.dumps(detail), run_id))


def create_run() -> int:
    with db.session() as con:
        return db.insert(con, "eval_runs", started_at=db.now(), pipeline_version=config.PIPELINE_VERSION,
                         status="running")


if __name__ == "__main__":
    print(json.dumps(evaluate(), indent=2))
