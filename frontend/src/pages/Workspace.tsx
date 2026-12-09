import { ArrowLeft, FileText, Search, XCircle } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import DecisionDialog from "../components/DecisionDialog";
import Sheet from "../components/Sheet";
import { ClaimList } from "../components/Trail";
import { EvidenceScale, TrailLine } from "../components/viz";
import { Empty, ErrorState, Load, ReviewBadge, RiskBadge, SeverityMark, Skeleton, StatusBadge } from "../components/ui";
import { useApi } from "../lib/api";
import { CATEGORY, compactGbp, date, PRODUCT, words } from "../lib/format";
import type { AppDetail, Citation, DocPages, Field, Finding } from "../lib/types";

export function CaseHeader({ detail, current }: { detail: AppDetail; current: "work" | "board" | "evidence" | "report" }) {
  const a = detail.app;
  const base = `/applications/${a.id}`;
  return (
    <div className="page-head" style={{ marginBottom: 12 }}>
      <div>
        <Link to="/applications" className="meta row" style={{ gap: 4 }}><ArrowLeft size={12} />Investigations</Link>
        <h1>{a.company_name}</h1>
        <div className="row" style={{ gap: 14 }}>
          <span className="meta num">{a.id}</span>
          <span className="meta">{PRODUCT[a.product]} · <span className="num">{compactGbp(a.requested_amount)}</span> · {a.analyst} · opened {date(a.created_at)}</span>
          <StatusBadge status={a.status} /><RiskBadge band={a.risk_band} />
        </div>
      </div>
      <div className="seg" role="navigation" aria-label="Case views">
        {([["work", "Workspace", base], ["board", "Board", `${base}/board`], ["evidence", "Evidence", `${base}/evidence`], ["report", "Report", `${base}/report`]] as const).map(([k, label, to]) => (
          <Link key={k} to={to} aria-current={current === k ? "page" : undefined}>{label}</Link>
        ))}
      </div>
    </div>
  );
}

const ORDER = Object.keys(CATEGORY);
const SUMMARY_FIELDS = ["company_name", "registration_number", "revenue", "total_liabilities", "requested_amount", "trading_since", "incorporation_date", "registered_address", "directors", "director", "total_credits"];

export default function Workspace() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const work = useRef<HTMLDivElement>(null);
  const detail = useApi<AppDetail>(`/applications/${id}`, (d) => (d.app.status === "processing" ? 1200 : false));
  const findings = useApi<Finding[]>(`/applications/${id}/findings`);
  const [filter, setFilter] = useState<"issues" | "open" | "all">("issues");
  const [tab, setTab] = useState<"summary" | "viewer" | "trail">("trail");
  const [find, setFind] = useState("");
  const [deciding, setDeciding] = useState<Finding | null>(null);

  const list = findings.data ?? [];
  const shown = list.filter((f) =>
    filter === "all" ? true : filter === "open" ? f.outcome !== "supported" && ["unreviewed", "needs_more_info"].includes(f.review_state) : f.outcome !== "supported");
  const num = (k: string) => (params.has(k) ? Number(params.get(k)) : undefined);
  // The URL is the single source of truth for selection.
  const requested = list.find((f) => f.id === num("finding"));
  const selected = requested ?? (num("finding") === 0 || params.has("doc") ? undefined : shown[0]);
  const findingCites = useMemo(() => selected?.claims.flatMap((c) => c.citations) ?? [], [selected]);
  const allCites = useMemo(() => {
    const seen = new Map<string, Citation>();
    // Selected finding first, so a shared span keeps its ids.
    for (const c of [...findingCites, ...list.flatMap((f) => f.claims.flatMap((x) => x.citations))]) {
      const key = `${c.document_id}:${c.page_no}:${c.char_start}`;
      if (!seen.has(key) || c.id === num("cite")) seen.set(key, c);
    }
    return [...seen.values()];
  }, [list, findingCites, params]);
  const requestedCite = list.flatMap((f) => f.claims.flatMap((c) => c.citations)).find((c) => c.id === num("cite"));
  const activeCite = requestedCite ?? (params.has("doc") ? undefined : findingCites[0]);
  const docs = [...(detail.data?.documents ?? [])].sort((a, b) => ORDER.indexOf(a.category ?? "other") - ORDER.indexOf(b.category ?? "other"));
  const docId = num("doc") ?? activeCite?.document_id ?? docs.find((d) => d.status === "complete")?.id ?? docs[0]?.id;
  const doc = useApi<DocPages>(docId ? `/documents/${docId}` : null);
  const currentDoc = docs.find((d) => d.id === docId);

  const update = (next: Record<string, number | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(next)) if (v !== undefined) p.set(k, String(v));
    setParams(p, { replace: true });
  };
  const openCite = (c: Citation) => {
    const owner = selected?.claims.some((x) => x.id === c.claim_id) ? selected : list.find((f) => f.claims.some((x) => x.id === c.claim_id));
    update({ finding: owner?.id, cite: c.id });
    setTab("viewer");
  };
  const openFinding = (f: Finding) => update({ finding: selected?.id === f.id ? 0 : f.id, cite: f.claims.flatMap((c) => c.citations)[0]?.id });
  const openDoc = (d: number) => update({ finding: selected?.id, doc: d });
  const openField = (f: Field) => {
    const match = list.flatMap((x) => x.claims.flatMap((c) => c.citations))
      .find((c) => c.document_id === f.document_id && c.page_no === f.page_no && c.char_start === f.char_start);
    if (match) openCite(match);
    else { openDoc(f.document_id); setTab("viewer"); }
  };

  useEffect(() => {
    const el = document.getElementById("active-cite");
    if (!el) return;
    const box = el.closest(".col-body") as HTMLElement | null;
    if (box) box.scrollTo({ top: box.scrollTop + el.getBoundingClientRect().top - box.getBoundingClientRect().top - box.clientHeight / 3, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [activeCite?.id, doc.data, tab]);

  useEffect(() => {
    document.querySelector('.doctabs [aria-selected=true]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [docId, detail.data]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (deciding || e.metaKey || e.ctrlKey || /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName)) return;
      const at = shown.findIndex((f) => f.id === selected?.id);
      if (e.key === "j" || e.key === "k") {
        const f = shown[Math.max(0, Math.min(shown.length - 1, at + (e.key === "j" ? 1 : -1)))];
        if (f) update({ finding: f.id, cite: f.claims.flatMap((c) => c.citations)[0]?.id });
      }
      if ((e.key === "[" || e.key === "]") && findingCites.length) {
        const i = findingCites.findIndex((c) => c.id === activeCite?.id);
        openCite(findingCites[(i + (e.key === "]" ? 1 : -1) + findingCites.length) % findingCites.length]);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  const flagged = new Set(list.filter((f) => f.outcome !== "supported" && f.review_state !== "dismissed")
    .flatMap((f) => f.claims.flatMap((c) => c.citations.map((x) => `${x.document_id}:${x.char_start}`))));

  return (
    <Load q={detail}>{(d) => (
      <>
        <CaseHeader detail={d} current="work" />
        <div className="seg work-tabs" role="group" aria-label="Panels">
          {(["summary", "viewer", "trail"] as const).map((t) => (
            <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>{{ summary: "Summary", viewer: "Document", trail: "Findings" }[t]}</button>
          ))}
        </div>
        <p className="sr" aria-live="polite">{activeCite ? `${activeCite.filename}, page ${activeCite.page_no}, cited passage ${activeCite.quote}` : ""}</p>
        <div className="work" ref={work}>
          <TrailLine host={work} deps={[activeCite?.id, selected?.id, doc.data, filter, find, tab]} />
          <section className={`col ${tab === "summary" ? "shown" : ""}`} aria-label="Application summary">
            <div className="col-head"><h2>Case file</h2><span className="meta num">{d.app.docs_complete}/{d.app.docs_total} read</span></div>
            <div className="col-body">
              <div className="section-label">Required documents</div>
              <ul className="list">
                {d.checklist.map((c) => (
                  <li key={c.category} style={{ borderBottom: 0 }}>
                    <button className="item" style={{ padding: "4px 14px" }} disabled={!c.document_ids.length} onClick={() => { openDoc(c.document_ids[0]); setTab("viewer"); }}>
                      <span className="grow">{c.label}</span>
                      {c.document_ids.length ? <span className="meta num">{c.document_ids.length} on file</span> : <span className="badge t-critical"><XCircle size={12} />Missing</span>}
                    </button>
                  </li>
                ))}
              </ul>
              {d.documents.filter((x) => x.status === "failed").map((x) => (
                <div key={x.id} className="notice" style={{ margin: "8px 10px" }}><span><strong>{x.filename} failed.</strong> {x.error}</span></div>
              ))}
              {[...new Set(d.fields.map((f) => f.document_id))].sort((a, b) => docs.findIndex((x) => x.id === a) - docs.findIndex((x) => x.id === b)).map((did) => {
                const rows = d.fields.filter((f) => f.document_id === did && SUMMARY_FIELDS.includes(f.field));
                return rows.length === 0 ? null : (
                  <div key={did}>
                    <div className="section-label">{CATEGORY[rows[0].category]} · {rows[0].filename}</div>
                    {rows.map((f) => (
                      <div key={f.id} className="kv">
                        <span className="meta">{words(f.field)}</span>
                        <button className="chip" style={{ justifySelf: "start", whiteSpace: "normal", textAlign: "left" }} onClick={() => openField(f)}>
                          {flagged.has(`${f.document_id}:${f.char_start}`) && <span className="t-warn" aria-label="Referenced by an open finding">▲</span>}{f.raw}
                        </button>
                      </div>
                    ))}
                  </div>
                );
              })}
              <div style={{ height: 16 }} />
            </div>
          </section>

          <section className={`col viewer ${tab === "viewer" ? "shown" : ""}`} aria-label="Document viewer">
            <div className="doctabs" role="tablist">
              {docs.map((x) => (
                <button key={x.id} role="tab" aria-selected={x.id === docId} onClick={() => openDoc(x.id)}>
                  {x.status === "failed" ? <XCircle size={12} className="t-critical" /> : <FileText size={12} />} {x.filename}
                </button>
              ))}
            </div>
            <div className="col-head">
              <span className="meta">{currentDoc ? `${CATEGORY[currentDoc.category ?? "other"]} · ${currentDoc.page_count || 0} page${currentDoc.page_count === 1 ? "" : "s"}` : "No document"}</span>
              <label className="row" style={{ gap: 4 }}><Search size={13} /><span className="sr">Find in document</span>
                <input className="input" style={{ height: 26, width: 150 }} placeholder="Find in document" value={find} onChange={(e) => setFind(e.target.value)} />
              </label>
            </div>
            <div className="col-body" style={{ padding: 16 }}>
              {!d.documents.length ? <Empty title="No documents yet" action={<Link className="btn primary" to={`/intake?app=${id}`}>Upload documents</Link>}>Findings appear once documents are processed.</Empty>
                : currentDoc?.status === "failed" ? <Empty title="This document could not be read">{currentDoc.error}</Empty>
                  : doc.error ? <ErrorState message={doc.error} retry={doc.reload} />
                    : !doc.data ? <div className="sheet"><Skeleton lines={14} /></div>
                      : doc.data.pages.map((p) => (
                        <Sheet key={p.page_no} text={p.text} pageNo={p.page_no} pages={doc.data!.pages.length} find={find}
                          cites={allCites.filter((c) => c.document_id === docId && c.page_no === p.page_no)}
                          activeId={activeCite?.id} findingCites={new Set(findingCites.map((c) => c.id))} onCite={openCite} />
                      ))}
            </div>
          </section>

          <section className={`col ${tab === "trail" ? "shown" : ""}`} aria-label="Findings and investigation trail">
            <div className="col-head">
              <h2>Findings</h2>
              <div className="seg" role="group" aria-label="Filter findings">
                {(["issues", "open", "all"] as const).map((k) => <button key={k} aria-pressed={filter === k} onClick={() => setFilter(k)}>{words(k)}</button>)}
              </div>
            </div>
            <div className="col-body">
              {findings.error ? <ErrorState message={findings.error} retry={findings.reload} />
                : !findings.data ? <Skeleton />
                  : !shown.length ? <Empty title={filter === "open" ? "Nothing left to review" : "No findings"}>{filter === "all" ? "No checks have produced a result yet." : "Choose All to see checks where sources agree."}</Empty>
                    : (
                      <ul className="list">
                        {shown.map((f) => (
                          <li key={f.id} className={`finding ${selected?.id === f.id ? "open" : ""}`}>
                            <button aria-expanded={selected?.id === f.id} onClick={() => openFinding(f)}>
                              <span className="row between"><SeverityMark level={f.severity} outcome={f.outcome} /><ReviewBadge state={f.review_state} /></span>
                              <h3 style={{ marginTop: 4 }}>{f.title}</h3>
                              {f.outcome === "insufficient_evidence" && <span className="badge t-unresolved">? Insufficient evidence</span>}
                            </button>
                            {selected?.id === f.id && (
                              <div className="finding-body">
                                <p>{f.explanation}</p>
                                <p className="muted"><strong>Why it matters.</strong> {f.why}</p>
                                <EvidenceScale claims={f.claims} onCite={openCite} />
                                <h3>Investigation trail <span className="meta num">{f.rule_id} · {f.rule_title}</span></h3>
                                <div className="trail"><ClaimList finding={f} activeCite={activeCite?.id} onCite={openCite} /></div>
                                {f.reviews.map((r) => (
                                  <p key={r.id} className="meta">{r.reviewer} recorded “{words(r.decision)}” on {date(r.created_at)}{r.note && `: ${r.note}`}</p>
                                ))}
                                {!["approved", "declined"].includes(d.app.status) && (
                                  <button className="btn primary" onClick={() => setDeciding(f)}>{f.review_state === "unreviewed" ? "Review this finding" : "Change decision"}</button>
                                )}
                              </div>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
            </div>
            <div className="col-head meta" style={{ borderTop: "1px solid var(--rule)", borderBottom: 0 }}><span><kbd>J</kbd> <kbd>K</kbd> findings</span><span><kbd>[</kbd> <kbd>]</kbd> citations</span></div>
          </section>
        </div>
        {deciding && <DecisionDialog finding={deciding} onClose={() => setDeciding(null)} onDone={() => { findings.reload(); detail.reload(); }} />}
      </>
    )}</Load>
  );
}
