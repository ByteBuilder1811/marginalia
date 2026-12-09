"""Deterministic parsing, classification and field extraction with exact character offsets."""
import io
import re
from datetime import date, datetime

from pypdf import PdfReader

CATEGORIES = {
    "application_form": ["credit application", "amount requested", "application date", "applicant"],
    "financial_statements": ["financial statements", "profit and loss", "balance sheet", "net profit", "total liabilities"],
    "tax_return": ["tax return", "corporation tax", "turnover declared", "hmrc"],
    "bank_statement": ["bank statement", "statement period", "total credits", "closing balance", "sort code"],
    "registry_extract": ["registry extract", "register of companies", "incorporated on", "registered office"],
    "management_accounts": ["management accounts", "year to date", "unaudited monthly"],
}


class ParseError(Exception):
    pass


def parse(data: bytes, filename: str) -> list[str]:
    """Return page texts. Text is normalised once here; all offsets refer to the result."""
    if filename.lower().endswith(".pdf"):
        try:
            pages = [p.extract_text() or "" for p in PdfReader(io.BytesIO(data)).pages]
        except Exception as exc:
            raise ParseError("The PDF could not be read. It may be damaged or password-protected.") from exc
    else:
        try:
            pages = data.decode("utf-8-sig").split("\f")
        except UnicodeDecodeError as exc:
            raise ParseError("The file is not valid UTF-8 text.") from exc
    pages = [p.replace("\r\n", "\n").replace("\r", "\n").replace("\t", " ") for p in pages]
    if not any(p.strip() for p in pages):
        raise ParseError("No extractable text (scanned image?). Upload a text-based copy.")
    return pages


def classify(text: str, filename: str) -> tuple[str, float]:
    low = (filename.replace("_", " ") + "\n" + text).lower()
    scores = {cat: sum(low.count(k) for k in keys) for cat, keys in CATEGORIES.items()}
    # The document heading is the strongest signal.
    head = low[:200]
    for cat, keys in CATEGORIES.items():
        scores[cat] += 4 * sum(k in head for k in keys)
    total = sum(scores.values())
    if not total:
        return "other", 0.0
    best = max(scores, key=scores.get)
    return best, round(scores[best] / total, 2)


def money(raw: str) -> int | None:
    """Parse a single GBP amount. Ranges and approximations return None on purpose."""
    s = raw.strip().lower()
    neg = s.startswith("(") and s.endswith(")")
    m = re.fullmatch(r"\(?\s*(?:£|gbp)?\s*([\d,]+(?:\.\d+)?)\s*(m|million|k|thousand)?\s*\)?", s)
    if not m:
        return None
    n = float(m.group(1).replace(",", ""))
    n *= {"m": 1e6, "million": 1e6, "k": 1e3, "thousand": 1e3}.get(m.group(2), 1)
    return int(round(-n if neg else n))


def parse_date(raw: str) -> str | None:
    for fmt in ("%d %B %Y", "%d %b %Y", "%Y-%m-%d", "%d/%m/%Y"):
        try:
            return datetime.strptime(raw.strip(), fmt).date().isoformat()
        except ValueError:
            pass
    if re.fullmatch(r"\d{4}", raw.strip()):
        return date(int(raw), 1, 1).isoformat()
    return None


def norm_name(name: str) -> str:
    words = re.sub(r"[^a-z0-9 ]", " ", name.lower()).split()
    return " ".join(w for w in words if w not in {"ltd", "limited", "plc", "llp"})


def norm_address(addr: str) -> str:
    return " ".join(re.sub(r"[^a-z0-9 ]", " ", addr.lower()).split())


V = r"(?P<v>[^\n]+?)\s*$"
PERIOD = r"for the year ended (?P<period>\d{1,2} \w+ \d{4})"
NAME = ("company_name", rf"^(?:Legal name|Company name|Company|Account holder):\s*{V}")
NUMBER = ("registration_number", rf"^Company (?:registration )?number:\s*{V}")
SPECS: dict[str, list[tuple[str, str]]] = {
    "application_form": [
        NAME, NUMBER,
        ("registered_address", rf"^Registered address:\s*{V}"),
        ("trading_since", rf"^Trading since:\s*{V}"),
        ("directors", rf"^Directors:\s*{V}"),
        ("revenue", r"^Annual turnover:\s*(?P<v>[^\n(]+?)\s*(?:\(year ended (?P<period>[^)]+)\))?\s*$"),
        ("requested_amount", rf"^Amount requested:\s*{V}"),
        ("application_date", rf"^Application date:\s*{V}"),
    ],
    "financial_statements": [
        NAME, NUMBER,
        ("revenue", rf"^Turnover {PERIOD}:\s*{V}"),
        ("net_profit", rf"^Net profit:\s*{V}"),
        ("total_liabilities", rf"^Total liabilities:\s*{V}"),
    ],
    "tax_return": [NAME, NUMBER, ("revenue", rf"^Turnover declared {PERIOD}:\s*{V}")],
    "bank_statement": [
        NAME,
        ("statement_start", r"^Statement period:\s*(?P<v>\d{1,2} \w+ \d{4}) to"),
        ("statement_end", r"^Statement period:.* to (?P<v>\d{1,2} \w+ \d{4})\s*$"),
        ("total_credits", rf"^Total credits:\s*{V}"),
        ("returned_item", r"^(?P<v>.*\b(?:RETURNED DD|UNPAID ITEM)\b.*?)\s*$"),
    ],
    "registry_extract": [
        NAME, NUMBER,
        ("incorporation_date", rf"^Incorporated on:\s*{V}"),
        ("registered_address", rf"^Registered office:\s*{V}"),
        ("director", rf"^Director:\s*{V}"),
    ],
}
MONEY_FIELDS = {"revenue", "net_profit", "total_liabilities", "requested_amount", "total_credits"}
DATE_FIELDS = {"application_date", "statement_start", "statement_end", "incorporation_date", "trading_since"}


def extract(category: str, pages: list[str]) -> list[dict]:
    out = []
    for page_no, text in enumerate(pages, 1):
        for field, pattern in SPECS.get(category, []):
            for m in re.finditer(pattern, text, re.M | re.I):
                raw = m.group("v")
                if field in MONEY_FIELDS:
                    value = money(raw)
                elif field in DATE_FIELDS:
                    value = parse_date(raw)
                else:
                    value = raw
                start, end = m.span("v")
                out.append({"field": field, "raw": raw, "value": None if value is None else str(value),
                            "page_no": page_no, "char_start": start, "char_end": end})
                period = m.groupdict().get("period")
                if period:
                    s, e = m.span("period")
                    out.append({"field": "period_end", "raw": period, "value": parse_date(period),
                                "page_no": page_no, "char_start": s, "char_end": e})
    return out
