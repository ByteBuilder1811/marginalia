"""Seed demonstration data by pushing the synthetic documents through the real pipeline."""
import random
from datetime import datetime, timedelta, timezone

from . import config, db, evaluate, pipeline, scenarios

HISTORY = ["Bramble & Co Ltd", "Cobalt Roofing Ltd", "Dunmore Logistics Ltd", "Elm Court Care Ltd",
           "Fernbank Motors Ltd", "Greyfield Foods Ltd", "Holloway Systems Ltd", "Ivory Lane Studios Ltd",
           "Juniper Labs Ltd", "Kiln Works Ltd", "Lowmoor Plant Hire Ltd", "Marlow Textiles Ltd"]


def _ago(days, hours=0):
    return (datetime.now(timezone.utc) - timedelta(days=days, hours=hours)).isoformat(timespec="seconds")


def seed_history(con):
    rng = random.Random(7)
    for i in range(40):
        created = rng.uniform(2, 120)
        duration = rng.uniform(1, 9)
        decided = created - duration
        db.insert(con, "applications", id=f"HIS-{2000 + i}", company_name=HISTORY[i % len(HISTORY)],
                  product=rng.choice(["term_loan", "overdraft", "asset_finance"]),
                  requested_amount=rng.randrange(20, 600) * 1000, analyst=rng.choice(["R. Mehta", "A. Okafor", "J. Whitfield"]),
                  status=rng.choice(["approved", "approved", "declined"]),
                  risk_band=rng.choice(["low", "low", "moderate", "elevated"]), is_history=1,
                  created_at=_ago(created), updated_at=_ago(max(decided, 0)), decided_at=_ago(max(decided, 0)))


def decide(con, finding, decision, note, reviewer, ts):
    db.insert(con, "reviews", finding_id=finding["id"], decision=decision, note=note, reviewer=reviewer,
              previous_state=finding["review_state"], created_at=ts)
    con.execute("UPDATE findings SET review_state=? WHERE id=?", (decision, finding["id"]))
    db.audit(con, f"finding.{decision}", f"analyst:{reviewer}", finding["application_id"], finding["id"], ts=ts,
             title=finding["title"], note=note)


def seed():
    db.init()
    with db.session() as con:
        if db.one(con, "SELECT 1 x FROM applications LIMIT 1"):
            return
    cases = scenarios.build()
    for i, s in enumerate(cases):
        app_id = f"APP-{1041 + i}"
        created = _ago(s["days"], i)
        with db.session() as con:
            db.insert(con, "applications", id=app_id, company_name=s["company"], product=s["product"],
                      requested_amount=s["amount"], analyst=s["analyst"], status="draft", risk_band="unassessed",
                      scenario_slug=s["slug"], created_at=created, updated_at=created)
            db.audit(con, "application.created", f"analyst:{s['analyst']}", app_id, ts=created, company=s["company"])
            ids = [pipeline.add_document(con, app_id, f, scenarios.as_bytes(c))[0] for f, c in s["files"].items()]
        for doc_id in ids:
            pipeline.process_document(doc_id, delay=0)
        with db.session() as con:
            stamp = _ago(max(s["days"] - 0.1, 0), i)
            for table, col in (("documents", "uploaded_at"), ("findings", "created_at")):
                con.execute(f"UPDATE {table} SET {col}=? WHERE application_id=?", (stamp, app_id))
            con.execute("UPDATE audit SET ts=? WHERE application_id=? AND action!='application.created'", (stamp, app_id))
            findings = db.rows(con, "SELECT * FROM findings WHERE application_id=? AND superseded=0", app_id)
            if s["slug"] == "harbourline-joinery":
                for f in findings:
                    decide(con, f, "confirmed", "Checked against the source pages.", "J. Whitfield", _ago(31))
            if s["slug"] == "meridian-dental":
                for f in findings:
                    if f["rule_id"] == "R03":
                        decide(con, f, "needs_more_info", "Ask the applicant which entity will borrow.", "R. Mehta", _ago(3))
            if s["slug"] == "pellow-engineering":
                for f in findings:
                    note = ("Leverage is above appetite; no mitigating security offered."
                            if f["rule_id"] == "R10" else "Checked against the source pages.")
                    decide(con, f, "confirmed", note, "R. Mehta", _ago(47))
                con.execute("UPDATE applications SET status='declined', decided_at=? WHERE id=?", (_ago(46), app_id))
                db.audit(con, "application.declined", "analyst:R. Mehta", app_id, ts=_ago(46), company=s["company"])
            pipeline.refresh_status(con, app_id)
    with db.session() as con:
        seed_history(con)
    evaluate.run_and_store(evaluate.create_run())


def write_samples():
    folder = config.ROOT / "samples"
    folder.mkdir(exist_ok=True)
    north = next(s for s in scenarios.build() if s["slug"] == "northgate-freight")
    for name, content in north["files"].items():
        (folder / name).write_bytes(scenarios.as_bytes(content))
    (folder / "scanned_statement.pdf").write_bytes(scenarios.scanned_pdf())
    (folder / "notes.docx").write_bytes(b"not a supported type")
    (folder / "empty.txt").write_bytes(b"")


if __name__ == "__main__":
    seed()
    write_samples()
    print("Seeded", config.db_path())
