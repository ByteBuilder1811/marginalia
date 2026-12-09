"""Eight fictional SME scenarios with planted issues and ground-truth labels. All data is synthetic."""
import io

from pypdf import PdfWriter
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

BANNER = "SYNTHETIC DATA — fictional company, created for demonstration."


def gbp(n):
    return f"£{n:,}"


def application(name, number, address, since, directors, turnover, requested, date="12 November 2026",
                fy="31 March 2026"):
    t = f"{gbp(turnover)} (year ended {fy})" if isinstance(turnover, int) else turnover
    return f"""SME CREDIT APPLICATION
{BANNER}

Applicant details
Legal name: {name}
Company number: {number}
Registered address: {address}
Trading since: {since}
Directors: {directors}

Facility requested
Amount requested: {gbp(requested)}
Application date: {date}

Financial summary
Annual turnover: {t}

The applicant declares that the information given in this application is complete and accurate.
"""


def financials(name, number, turnover, profit, liabilities, fy="31 March 2026"):
    return f"""FINANCIAL STATEMENTS
{BANNER}

Company: {name}
Company number: {number}

Profit and loss account
Turnover for the year ended {fy}: {gbp(turnover)}
Cost of sales and overheads are summarised in the notes that follow.
Net profit: {gbp(profit)}
\fFINANCIAL STATEMENTS (continued)
{BANNER}

Balance sheet
Total liabilities: {gbp(liabilities)}

Notes to the accounts
The accounts were prepared on a going concern basis. Revenue is recognised when goods are delivered.
"""


def tax(name, number, turnover, fy="31 March 2026"):
    return f"""CORPORATION TAX RETURN SUMMARY
{BANNER}

Company name: {name}
Company registration number: {number}

HMRC figures
Turnover declared for the year ended {fy}: {gbp(turnover)}
Return submitted electronically by the company's agent.
"""


def bank(name, start, end, credits, returned=0):
    extra = "".join(f"{3 + i * 6} {start.split()[1]} RETURNED DD supplier payment ref {4100 + i}\n"
                    for i in range(returned))
    return f"""BUSINESS BANK STATEMENT
{BANNER}

Account holder: {name}
Sort code: 00-00-00 (fictional)
Statement period: {start} to {end}

Summary
Total credits: {gbp(credits)}
Total debits: {gbp(int(credits * 0.96))}
Closing balance: {gbp(int(credits * 0.11))}

Transactions of note
2 {start.split()[1]} Customer receipts batch
{extra}"""


def registry(name, number, incorporated, office, directors):
    lines = "\n".join(f"Director: {d}" for d in directors)
    return f"""COMPANY REGISTRY EXTRACT
{BANNER}

Register of companies
Company name: {name}
Company number: {number}
Incorporated on: {incorporated}
Registered office: {office}

Officers
{lines}
"""


QUARTER = [("1 August 2026", "31 August 2026"), ("1 September 2026", "30 September 2026"),
           ("1 October 2026", "31 October 2026")]
MONTH_FILE = ["bank_2026_08.txt", "bank_2026_09.txt", "bank_2026_10.txt"]


def banks(name, annual):
    return {f: bank(name, s, e, annual // 12 + d) for f, (s, e), d in zip(MONTH_FILE, QUARTER, (1200, -2100, 900))}


def _pack(name, number, address, since, directors, turnover, requested, profit, liabilities, incorporated):
    return {
        "application.txt": application(name, number, address, since, ", ".join(directors), turnover, requested),
        "financial_statements.txt": financials(name, number, turnover, profit, liabilities),
        "tax_return.txt": tax(name, number, turnover),
        "registry_extract.txt": registry(name, number, incorporated, address, directors),
        **banks(name, turnover),
    }


def text_pdf(text: str) -> bytes:
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4, invariant=1)
    for page in text.split("\f"):
        y = 800
        c.setFont("Helvetica", 10)
        for line in page.split("\n"):
            c.drawString(56, y, line)
            y -= 15
        c.showPage()
    c.save()
    return buf.getvalue()


def scanned_pdf() -> bytes:
    w, buf = PdfWriter(), io.BytesIO()
    w.add_blank_page(595, 842)
    w.write(buf)
    return buf.getvalue()


def build() -> list[dict]:
    out = []

    def add(slug, company, product, amount, analyst, title, planted, files, expected, forbidden=(), days=10, queries=()):
        out.append(dict(slug=slug, company=company, product=product, amount=amount, analyst=analyst, title=title,
                        planted=planted, files=files, expected=expected, forbidden=list(forbidden), days=days,
                        queries=list(queries)))

    n = "Harbourline Joinery Ltd"
    add("harbourline-joinery", n, "term_loan", 180000, "R. Mehta", "Clean file",
        ["None: every document agrees"],
        _pack(n, "09182736", "14 Quay Road, Bristol, BS1 4XX", "2016", ["Tom Ellery", "Sana Khan"], 940000, 180000,
              88000, 310000, "4 February 2016"),
        [("R01", "revenue", "info", "supported"), ("R03", "company_name", "info", "supported"),
         ("R04", "registration_number", "info", "supported")],
        ["R02", "R05", "R06", "R07", "R08", "R09", "R10", "R11"], 34,
        [("turnover year ended", "tax_return.txt", "Turnover declared"),
         ("registered office incorporated", "registry_extract.txt", "Incorporated on")])

    n, num = "Northgate Freight Ltd", "07451190"
    files = {
        "application.txt": application(n, num, "Unit 7 Dock Lane, Hull, HU9 1XX", "2012", "Mark Doyle", 2600000, 350000),
        "financial_statements.txt": financials(n, num, 2410000, 96000, 1150000),
        "tax_return.txt": tax(n, num, 1872500),
        "registry_extract.txt": registry(n, num, "9 January 2011", "Unit 7 Dock Lane, Hull, HU9 1XX", ["Mark Doyle"]),
        **banks(n, 1320000),
    }
    files["financial_statements.pdf"] = text_pdf(files.pop("financial_statements.txt"))
    add("northgate-freight", n, "term_loan", 350000, "A. Okafor", "Conflicting revenue",
        ["Turnover differs between application, accounts and tax return", "Bank credits far below declared turnover"],
        files,
        [("R01", "revenue", "critical", "discrepancy"), ("R02", "credits", "high", "discrepancy")],
        ["R04", "R08"], 12,
        [("turnover declared HMRC", "tax_return.txt", "Turnover declared"),
         ("total liabilities balance sheet", "financial_statements.pdf", "Total liabilities"),
         ("total credits", "bank_2026_09.txt", "Total credits")])

    n = "Meridian Dental Group Ltd"
    files = _pack(n, "08734121", "22 Park Parade, Leeds, LS1 2XX", "2014", ["Elena Rossi"], 720000, 120000,
                  64000, 205000, "17 July 2013")
    files["registry_extract.txt"] = registry("Meridian Dental Care Limited", "08731421", "17 July 2013",
                                             "22 Park Parade, Leeds, LS1 2XX", ["Elena Rossi"])
    add("meridian-dental", n, "term_loan", 120000, "R. Mehta", "Entity mismatch",
        ["Legal name differs from registry", "Company number digits transposed"], files,
        [("R03", "company_name", "high", "discrepancy"), ("R04", "registration_number", "high", "discrepancy"),
         ("R01", "revenue", "info", "supported")], ["R02", "R08", "R10"], 9,
        [("company number", "registry_extract.txt", "08731421")])

    n = "Kestrel Bakeries Ltd"
    files = _pack(n, "11876540", "Flat 2, 8 Mill Street, York, YO1 7XX", "2015", ["Joel Baptiste", "Priya Anand"],
                  510000, 90000, 41000, 140000, "11 March 2019")
    files["registry_extract.txt"] = registry(n, "11876540", "11 March 2019", "Flat 3, 8 Mill Street, York, YO1 7XX",
                                             ["Joel Baptiste"])
    add("kestrel-bakeries", n, "term_loan", 90000, "J. Whitfield", "Dates and officers",
        ["Claims trading before incorporation", "Director missing from registry", "Address differs by flat number"],
        files,
        [("R05", "trading", "high", "discrepancy"), ("R06", "directors", "medium", "discrepancy"),
         ("R09", "registered_address", "low", "discrepancy")], ["R02", "R04", "R08"], 7,
        [("incorporated on", "registry_extract.txt", "11 March 2019")])

    n, num, addr = "Ashford Print & Pack Ltd", "06540021", "3 Foundry Yard, Derby, DE1 3XX"
    add("ashford-print-pack", n, "term_loan", 150000, "A. Okafor", "Missing documents",
        ["No bank statements", "No tax return"],
        {"application.txt": application(n, num, addr, "2009", "Wen Li", 860000, 150000),
         "financial_statements.txt": financials(n, num, 860000, 52000, 300000),
         "registry_extract.txt": registry(n, num, "2 June 2008", addr, ["Wen Li"])},
        [("R08", "bank_statement", "high", "insufficient_evidence"),
         ("R08", "tax_return", "high", "insufficient_evidence"),
         ("R02", "credits", "medium", "insufficient_evidence")], ["R05", "R10"], 5,
        [("net profit", "financial_statements.txt", "Net profit")])

    n, num, addr = "Larch Street Cafe Ltd", "10233498", "41 Larch Street, Norwich, NR2 4XX"
    add("larch-street-cafe", n, "overdraft", 25000, "J. Whitfield", "Stale accounts and returned payments",
        ["Accounts more than 18 months old", "July statement missing", "Four returned direct debits"],
        {"application.txt": application(n, num, addr, "2017", "Amara Nwosu", 240000, 25000, fy="31 March 2024"),
         "financial_statements.txt": financials(n, num, 240000, 9000, 60000, "31 March 2024"),
         "registry_extract.txt": registry(n, num, "5 May 2016", addr, ["Amara Nwosu"]),
         "bank_2026_06.txt": bank(n, "1 June 2026", "30 June 2026", 18400, 1),
         "bank_2026_08.txt": bank(n, "1 August 2026", "31 August 2026", 17100, 3)},
        [("R07", "freshness", "medium", "discrepancy"), ("R11", "conduct", "high", "discrepancy")],
        ["R02", "R08", "R10"], 4, [("returned DD", "bank_2026_08.txt", "RETURNED DD")])

    n = "Pellow Engineering Ltd"
    files = _pack(n, "05129874", "Works 4, Tin Lane, Truro, TR1 1XX", "2005", ["Daniel Pellow"], 1800000, 1000000,
                  37000, 1620000, "21 September 2004")
    add("pellow-engineering", n, "asset_finance", 1000000, "R. Mehta", "High leverage",
        ["Liabilities and request are both high against turnover"], files,
        [("R10", "leverage", "medium", "discrepancy"), ("R01", "revenue", "info", "supported")],
        ["R02", "R03", "R08"], 52, [("amount requested", "application.txt", "Amount requested")])

    n, num, addr = "Quayside Florists Ltd", "12998103", "5 Harbour Steps, Whitby, YO21 3XX"
    add("quayside-florists", n, "asset_finance", 40000, "A. Okafor", "Unusable evidence",
        ["Turnover given as a range", "Only bank statement is a scanned image"],
        {"application.txt": application(n, num, addr, "2021", "Rosa Imani", "approximately £300–400k", 40000),
         "financial_statements.txt": financials(n, num, 352000, 21000, 80000),
         "registry_extract.txt": registry(n, num, "8 October 2020", addr, ["Rosa Imani"]),
         "bank_statement_scan.pdf": scanned_pdf()},
        [("R01", "revenue", "high", "insufficient_evidence"),
         ("R08", "bank_statement", "high", "insufficient_evidence"),
         ("R02", "credits", "medium", "insufficient_evidence")], ["R05", "R10"], 2,
        [("turnover year ended", "financial_statements.txt", "Turnover for")])
    return out


CATEGORY_BY_PREFIX = {"application": "application_form", "financial_statements": "financial_statements",
                      "tax_return": "tax_return", "bank": "bank_statement", "registry": "registry_extract"}


def expected_category(filename: str) -> str:
    return next(v for k, v in CATEGORY_BY_PREFIX.items() if filename.startswith(k))


def as_bytes(content) -> bytes:
    return content if isinstance(content, bytes) else content.encode()
