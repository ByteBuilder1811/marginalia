"""Cross-document checks. Each returns finding drafts made of typed claims with citations."""
from datetime import date

from .extract import norm_address, norm_name

SEVERITIES = ["critical", "high", "medium", "low", "info"]
CATEGORY_LABEL = {
    "application_form": "Application form", "financial_statements": "Financial statements",
    "tax_return": "Tax return", "bank_statement": "Bank statement", "registry_extract": "Registry extract",
    "management_accounts": "Management accounts", "other": "Other",
}
REQUIRED = {
    "term_loan": ["application_form", "financial_statements", "tax_return", "bank_statement", "registry_extract"],
    "overdraft": ["application_form", "financial_statements", "bank_statement", "registry_extract"],
    "asset_finance": ["application_form", "financial_statements", "bank_statement", "registry_extract"],
}
RULES = {
    "R01": "Revenue agrees across sources", "R02": "Bank credits support declared revenue",
    "R03": "Legal name matches registry", "R04": "Company number matches registry",
    "R05": "Trading history agrees with incorporation", "R06": "Directors match registry",
    "R07": "Financials are recent", "R08": "Required documents present",
    "R09": "Registered address matches", "R10": "Leverage within appetite",
    "R11": "Bank statement coverage and conduct",
}


def gbp(n) -> str:
    return f"£{int(n):,}"


class Ctx:
    def __init__(self, app: dict, docs: list[dict], fields: list[dict], thresholds: dict):
        self.app, self.t = app, thresholds
        self.docs = [d for d in docs if d["status"] == "complete"]
        self.by_doc = {d["id"]: d for d in self.docs}
        self.fields = [f for f in fields if f["document_id"] in self.by_doc]

    def all(self, category: str, field: str) -> list[dict]:
        return [f for f in self.fields
                if f["field"] == field and self.by_doc[f["document_id"]]["category"] == category]

    def first(self, category: str, field: str) -> dict | None:
        found = self.all(category, field)
        return found[0] if found else None

    def app_date(self) -> date:
        f = self.first("application_form", "application_date")
        return date.fromisoformat(f["value"]) if f and f["value"] else date.fromisoformat(self.app["created_at"][:10])


def source(ctx: Ctx, f: dict, label: str, value: str | None = None) -> dict:
    d = ctx.by_doc[f["document_id"]]
    return {"kind": "source_fact", "statement": f"{CATEGORY_LABEL[d['category']]} states {label}: {f['raw']}",
            "value": value if value is not None else f["raw"], "formula": None,
            "cite": {"document_id": d["id"], "page_no": f["page_no"], "char_start": f["char_start"],
                     "char_end": f["char_end"], "quote": f["raw"]}}


def calc(statement: str, value: str, formula: str) -> dict:
    return {"kind": "calculated_fact", "statement": statement, "value": value, "formula": formula}


def unresolved(statement: str) -> dict:
    return {"kind": "unresolved_claim", "statement": statement, "value": None, "formula": None}


def draft(rule, key, severity, title, explanation, why, claims, query, outcome="discrepancy"):
    return {"rule_id": rule, "fkey": key, "severity": severity, "title": title, "explanation": explanation,
            "why": why, "claims": claims, "query": query, "outcome": outcome}


def supported(rule, key, title, claims, query):
    return draft(rule, key, "info", title, "The sources compared by this check agree.",
                 "Agreement between independent documents supports the figure; it is still not reviewer-verified.",
                 claims, query, "supported")


def r01_revenue(ctx):
    why = "Affordability is assessed on turnover. Conflicting figures mean the basis of the assessment is unknown."
    q = "turnover revenue year ended"
    found = [(c, ctx.first(c, "revenue")) for c in ("application_form", "financial_statements", "tax_return")]
    found = [(c, f) for c, f in found if f]
    if not found:
        return []
    bad = [(c, f) for c, f in found if f["value"] is None]
    good = [(c, f) for c, f in found if f["value"] is not None]
    claims = [source(ctx, f, "turnover", gbp(f["value"]) if f["value"] else f["raw"]) for _, f in found]
    if bad:
        claims.append(unresolved(f"“{bad[0][1]['raw']}” is not a single amount, so it cannot be compared."))
        return [draft("R01", "revenue", "high", "Declared turnover cannot be compared",
                      "At least one document gives turnover as a range or approximation.", why, claims, q,
                      "insufficient_evidence")]
    if len(good) < 2:
        return []
    values = [int(f["value"]) for _, f in good]
    hi, lo = max(values), min(values)
    gap = (hi - lo) / hi * 100 if hi else 0
    claims.append(calc(f"Largest gap between sources is {gap:.1f}%", f"{gap:.1f}%",
                       f"({gbp(hi)} − {gbp(lo)}) ÷ {gbp(hi)}"))
    if gap <= ctx.t["revenue_warn_pct"]:
        return [supported("R01", "revenue", "Turnover agrees across sources", claims, q)]
    sev = "critical" if gap > ctx.t["revenue_critical_pct"] else "medium"
    return [draft("R01", "revenue", sev, f"Turnover conflicts by {gap:.1f}% across documents",
                  f"Declared turnover ranges from {gbp(lo)} to {gbp(hi)} for the same financial year.",
                  why, claims, q)]


def r02_bank_credits(ctx):
    rev = ctx.first("financial_statements", "revenue") or ctx.first("application_form", "revenue")
    credits = [f for f in ctx.all("bank_statement", "total_credits") if f["value"]]
    if not rev or not rev["value"]:
        return []
    why = "Money arriving in the bank is independent of the applicant's own accounts and tests whether turnover is real."
    q = "total credits statement period"
    if not credits:
        return [draft("R02", "credits", "medium", "Turnover cannot be tested against bank activity",
                      "No readable bank statement is on file.", why,
                      [source(ctx, rev, "turnover", gbp(rev["value"])),
                       unresolved("No bank credit totals are available.")], q, "insufficient_evidence")]
    total = sum(int(f["value"]) for f in credits)
    annual = total / len(credits) * 12
    ratio = annual / int(rev["value"])
    if ratio >= ctx.t["credits_ratio_min"]:
        return []
    claims = [source(ctx, rev, "turnover", gbp(rev["value"]))]
    claims += [source(ctx, f, "total credits", gbp(f["value"])) for f in credits]
    claims.append(calc(f"Annualised bank credits are {gbp(annual)}", gbp(annual),
                       f"{gbp(total)} ÷ {len(credits)} statements × 12"))
    claims.append(calc(f"Credits cover {ratio:.0%} of declared turnover", f"{ratio:.0%}",
                       f"{gbp(annual)} ÷ {gbp(rev['value'])}"))
    return [draft("R02", "credits", "high", "Bank credits do not support declared turnover",
                  f"Statements annualise to {gbp(annual)}, {ratio:.0%} of the declared {gbp(rev['value'])}.",
                  why, claims, q)]


def _compare(ctx, rule, field, label, normalise, title_bad, title_ok, severity, why, query):
    a, b = ctx.first("application_form", field), ctx.first("registry_extract", field)
    if not a or not b:
        return []
    claims = [source(ctx, a, label), source(ctx, b, label)]
    if normalise(a["raw"]) == normalise(b["raw"]):
        return [supported(rule, field, title_ok, claims, query)] if rule != "R09" else []
    return [draft(rule, field, severity, title_bad,
                  f"The application gives “{a['raw']}”; the registry extract gives “{b['raw']}”.",
                  why, claims, query)]


def r03_name(ctx):
    return _compare(ctx, "R03", "company_name", "legal name", norm_name, "Legal name differs from the registry",
                    "Legal name matches the registry", "high",
                    "A different legal name may mean the borrowing entity is not the one that was checked.",
                    "company name legal name")


def r04_number(ctx):
    return _compare(ctx, "R04", "registration_number", "company number", lambda s: s.replace(" ", "").upper(),
                    "Company number differs from the registry", "Company number matches the registry", "high",
                    "The company number identifies the legal entity. A mismatch can point to the wrong company.",
                    "company number registration")


def r05_trading(ctx):
    a, b = ctx.first("application_form", "trading_since"), ctx.first("registry_extract", "incorporation_date")
    if not a or not b or not a["value"] or not b["value"]:
        return []
    claimed, inc = int(a["value"][:4]), int(b["value"][:4])
    if claimed >= inc:
        return []
    return [draft("R05", "trading", "high", "Claimed trading history predates incorporation",
                  f"The applicant reports trading since {claimed}, but the company was incorporated in {inc}.",
                  "Length of trading history affects eligibility and how much past performance can be relied on.",
                  [source(ctx, a, "trading since"), source(ctx, b, "incorporation date"),
                   calc(f"Gap of {inc - claimed} years", f"{inc - claimed} years", f"{inc} − {claimed}")],
                  "trading since incorporated")]


def r06_directors(ctx):
    a, reg = ctx.first("application_form", "directors"), ctx.all("registry_extract", "director")
    if not a or not reg:
        return []
    listed = {norm_name(x) for x in a["raw"].split(",") if x.strip()}
    official = {norm_name(f["raw"]) for f in reg}
    if listed == official:
        return []
    missing = sorted(x.strip() for x in a["raw"].split(",") if norm_name(x) not in official)
    extra = sorted(f["raw"] for f in reg if norm_name(f["raw"]) not in listed)
    parts = []
    if missing:
        parts.append(f"{', '.join(missing)} not on the registry")
    if extra:
        parts.append(f"{', '.join(extra)} not on the application")
    return [draft("R06", "directors", "medium", "Director list differs from the registry", "; ".join(parts) + ".",
                  "Undisclosed or unregistered directors affect control, guarantees and identity checks.",
                  [source(ctx, a, "directors")] + [source(ctx, f, "a director") for f in reg], "director directors")]


def r07_freshness(ctx):
    p = ctx.first("financial_statements", "period_end")
    if not p or not p["value"]:
        return []
    end, applied = date.fromisoformat(p["value"]), ctx.app_date()
    months = (applied.year - end.year) * 12 + applied.month - end.month
    if months <= ctx.t["staleness_months"]:
        return []
    return [draft("R07", "freshness", "medium", f"Latest financials are {months} months old",
                  f"The most recent period ended {end:%d %B %Y}.",
                  "Old accounts may not reflect current trading.",
                  [source(ctx, p, "period end"),
                   calc(f"{months} months before the application date", f"{months} months",
                        f"{applied.isoformat()} − {end.isoformat()}")], "year ended financial statements")]


def r08_documents(ctx):
    have = {d["category"] for d in ctx.docs}
    out = []
    for cat in REQUIRED.get(ctx.app["product"], []):
        if cat not in have:
            label = CATEGORY_LABEL[cat].lower()
            out.append(draft("R08", cat, "high", f"Missing {label}",
                             f"A readable {label} is required for this product and none is on file.",
                             "Checks that depend on this document cannot be completed.",
                             [unresolved(f"No readable {label} has been processed.")], label,
                             "insufficient_evidence"))
    return out


def r09_address(ctx):
    return _compare(ctx, "R09", "registered_address", "registered address", norm_address,
                    "Registered address differs", "Registered address matches", "low",
                    "Address differences are often harmless but should be explained.", "registered address office")


def r10_leverage(ctx):
    rev = ctx.first("financial_statements", "revenue")
    if not rev or not rev["value"] or int(rev["value"]) <= 0:
        return []
    r = int(rev["value"])
    claims, notes = [source(ctx, rev, "turnover", gbp(r))], []
    for category, field, label, limit in (
            ("financial_statements", "total_liabilities", "total liabilities", ctx.t["leverage_max"]),
            ("application_form", "requested_amount", "amount requested", ctx.t["request_to_revenue_max"])):
        f = ctx.first(category, field)
        if f and f["value"] and int(f["value"]) / r > limit:
            ratio = int(f["value"]) / r
            claims += [source(ctx, f, label, gbp(f["value"])),
                       calc(f"{label.capitalize()} is {ratio:.2f}× turnover", f"{ratio:.2f}×",
                            f"{gbp(f['value'])} ÷ {gbp(r)}")]
            notes.append(f"{label} is {ratio:.2f}× turnover (limit {limit}×)")
    if not notes:
        return []
    return [draft("R10", "leverage", "medium", "Borrowing is high relative to turnover",
                  "; ".join(notes).capitalize() + ".", "High leverage leaves less room to absorb a fall in income.",
                  claims, "total liabilities turnover amount requested")]


def r11_conduct(ctx):
    starts = [f for f in ctx.all("bank_statement", "statement_start") if f["value"]]
    if not starts:
        return []
    returned = ctx.all("bank_statement", "returned_item")
    months = sorted({(int(f["value"][:4]), int(f["value"][5:7])) for f in starts})
    index = [y * 12 + m for y, m in months]
    gap = index[-1] - index[0] + 1 - len(index)
    problems = []
    if len(months) < ctx.t["min_bank_months"]:
        problems.append(f"only {len(months)} months provided")
    if gap:
        problems.append(f"{gap} month(s) missing from the sequence")
    if len(returned) > ctx.t["returned_items_max"]:
        problems.append(f"{len(returned)} returned or unpaid items")
    if not problems:
        return []
    claims = [source(ctx, f, "a statement start") for f in starts]
    claims += [source(ctx, f, "a returned item") for f in returned]
    claims.append(calc(f"{len(months)} distinct months, {gap} missing, {len(returned)} returned items",
                       str(len(returned)), "count of statement months and returned-item lines"))
    sev = "high" if len(returned) > ctx.t["returned_items_max"] else "medium"
    return [draft("R11", "conduct", sev, "Bank statements show gaps or returned payments",
                  "; ".join(problems).capitalize() + ".",
                  "Returned payments and missing months can indicate cash-flow stress.",
                  claims, "returned DD unpaid statement period")]


REGISTRY = [r01_revenue, r02_bank_credits, r03_name, r04_number, r05_trading, r06_directors,
            r07_freshness, r08_documents, r09_address, r10_leverage, r11_conduct]


def run_all(ctx: Ctx) -> list[dict]:
    return [f for rule in REGISTRY for f in rule(ctx)]
