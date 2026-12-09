<p align="center"><img src="frontend/public/logo-citation.svg" alt="Marginalia" width="420"></p>

# Marginalia

An evidence-driven workspace for investigating SME credit applications. It reads documents, cross-checks them, links every statement to the passage it came from, and records a person's decision on each finding.

**Live demo: <https://marginalia-demo.up.railway.app>.** Choose one of three fictional people to sign in; there are no passwords. Uploads, new applications and settings are locked, and review decisions are shared between visitors and reset when the service restarts. See [Deploy](#deploy-public-demo).

**All data is synthetic.** Every company and person is fictional. Run it locally with no sign-in, or turn sign-in on (see [Accounts](#accounts)), and do not load real customer documents.

## Run

Needs Python 3.12+ and Node 20+.

```bash
./scripts/dev.sh
```

Open <http://127.0.0.1:8000>. Demo data is seeded on first start by pushing the synthetic documents through the real pipeline. Delete `var/` to reset it.

Environment variables are listed in `.env.example`. The app does not load `.env` files; export them in your shell.

For frontend hot reload, keep the API running and use `cd frontend && npm run dev` (port 5173).

## What it does

| Screen | Contents |
|---|---|
| Overview | Open findings, weekly case flow, comparisons with the prior window, activity |
| New application | Drag-and-drop intake, validation, category override, stage progress, retry |
| Workspace | Case file, source document and findings, with synchronised selection (J/K, [ ]) |
| Evidence explorer | Every claim by type with location and retrieval details; passage search |
| Report | Cited report; Markdown, JSON and print/PDF export; approve or decline once reviewed |
| Review queue | Prioritised findings, confirmed decisions, audit trail |
| Evaluation lab | Measured runs over labelled scenarios, per rule and per scenario, local traces |
| Settings | Check thresholds and system status |

Cmd/Ctrl+K opens the command menu.

## How it works

`validate → parse → classify → extract → index (BM25) → cross-document checks (R01–R11)`

- Extraction is deterministic and expects labelled lines such as `Turnover for the year ended 31 March 2026: £2,410,000`. It is tuned to the synthetic layouts and will miss fields in real-world documents.
- Scanned PDFs are not OCR'd; they fail with an explanation.
- Citations store character offsets into the parsed page text, and are checked against it.
- Statements are typed: source fact, calculation, model interpretation, unresolved. Nothing is called verified until a person records a decision.
- Re-running checks keeps a decision only if the finding's evidence is unchanged.

### Optional integrations (not tested against live services)

- **Claude interpretation:** `pip install -r backend/requirements-optional.txt`, then set `ANTHROPIC_API_KEY` and `CT_LLM_ENABLED=1`. Output is stored as an unverified model claim. On supported models the request opts into server-side refusal fallbacks.
- **Langfuse:** set the `LANGFUSE_*` variables. Without them, timings are recorded locally.

No key was available while building, so neither path has been exercised.

## Tests and evaluation

```bash
.venv/bin/python -m pytest -q backend
```

```bash
npm --prefix frontend test
```

```bash
cd backend && ../.venv/bin/python -m app.evaluate
```

The eight scenarios and the rules were written together, so evaluation scores are **regression checks, not accuracy claims**.

## Reproduce the visual review

With the app running:

```bash
./scripts/screenshots.sh
```

Images go to `artifacts/ui-review/`. Then walk through by hand:

1. New application → upload the files in `samples/` (includes an unsupported type, an empty file and a scanned PDF).
2. Open the investigation → select a finding → click its citations.
3. Case → Board → "Walk me through it"; switch findings.
   Evidence → open a row → "Open in workspace".
4. Review queue → record a decision → open the audit trail.
5. Harbourline → Report → export, or approve.
6. Evaluation lab → run again and compare.
7. Resize below 1100px and 720px; toggle the light theme (dark is the default).

Design decisions and references: [`docs/DESIGN_SYSTEM.md`](docs/DESIGN_SYSTEM.md).

## Deploy (public demo)

The image runs with `CT_PUBLIC_DEMO=1`: visitors can explore, record review decisions and run the evaluation. Uploads, new applications and settings are refused by the server, and the Claude integration is off. Review notes are visible to all visitors. Visitors sign in by choosing one of three fictional personas (analyst, reviewer, administrator; no passwords) and the API enforces what each may do. There is no rate limiting on the data endpoints. Do not attach a persistent volume if you want restarts to reset the data.

### Railway

Railway builds the `Dockerfile` automatically and injects `PORT`, which the image listens on. No environment variables are needed for the public demo, because the image already sets `CT_PUBLIC_DEMO=1`. From this folder:

```bash
railway up -y     # signs you in if needed, creates a project and service from this folder, uploads and deploys
railway domain    # generates the public *.up.railway.app address (a deploy is not public until you do this)
```

Then, in the service's Settings → Deploy, set **Healthcheck Path** to `/api/system/status`. It needs no sign-in, and Railway waits for it before sending traffic to a new deploy.

Notes:

- `railway up` skips what `.gitignore` and `.railwayignore` list, but only honoured `.gitignore` inside a git repository. This folder was not one, and the first upload came to 29 MB because it included `.venv/` and the local `var/` data. `.railwayignore` now repeats those rules. Neither folder is ever in the built image (`.dockerignore` excludes them), and `var/` only held synthetic demo documents.
- Keep one replica and no volume. The demo data lives in the container's SQLite file and is re-seeded on each start, so a second replica would show visitors different data.
- There is no `railway.toml` on purpose: Railway has deprecated config-as-code, does not let new services opt into it, and stops reading existing files on 2027-01-01. Settings live in the dashboard instead.
- The session cookie is marked `Secure` when Railway's proxy forwards `X-Forwarded-Proto: https`, which `app/main.py` checks.

### Fly.io

Set a free app name in `fly.toml`, then `fly launch --copy-config --no-deploy` and `fly deploy`.

## Accounts

Sign-in is on in the public demo and whenever `CT_AUTH=1`. For a private install set `CT_AUTH=1`, `CT_USER_PASSWORD` (the password for the three seeded accounts; it is hashed, never stored in the repository) and, so sessions survive restarts, `CT_SESSION_SECRET`. Sign in as `priya.nair@marginalia.example` (reviewer), `amara.okafor@marginalia.example` (analyst) or `daniel.whitfield@marginalia.example` (administrator). Without these the app is open and single-user. See "Accounts, roles and the front door" in `docs/DESIGN_SYSTEM.md` for what is and is not built.
