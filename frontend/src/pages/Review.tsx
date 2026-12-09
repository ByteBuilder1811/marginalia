import { ArrowDown, ArrowUp, History } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import DecisionDialog from "../components/DecisionDialog";
import { EvidenceScale } from "../components/viz";
import { AuditList, ClaimList } from "../components/Trail";
import { Empty, Load, Modal, ReviewBadge, SeverityMark, Skeleton, Tip } from "../components/ui";
import { useApi } from "../lib/api";
import type { Audit, QueueItem } from "../lib/types";

const RANK = { critical: 0, high: 1, medium: 2, low: 3, info: 4 };
const age = (h: number) => (h < 24 ? `${Math.round(h)}h` : `${Math.floor(h / 24)}d`);

function History_({ id, onClose }: { id: number; onClose: () => void }) {
  const q = useApi<Audit[]>(`/audit?finding_id=${id}`);
  return <Modal drawer title="Audit trail" onClose={onClose}>{q.data ? <AuditList items={q.data} /> : <Skeleton />}</Modal>;
}

export default function Review() {
  const queue = useApi<QueueItem[]>("/review/queue");
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const [deciding, setDeciding] = useState<QueueItem | null>(null);
  const [history, setHistory] = useState<number | null>(null);
  const [sort, setSort] = useState<{ key: "priority" | "severity" | "age_hours"; dir: 1 | -1 }>({ key: "priority", dir: -1 });
  const severity = params.get("severity") ?? "";
  const state = params.get("state") ?? "";
  const company = params.get("company") ?? "";
  const set = (k: string, v: string) => { const p = new URLSearchParams(params); v ? p.set(k, v) : p.delete(k); p.delete("finding"); setParams(p, { replace: true }); };

  return (
    <>
      <div className="page-head"><div><h1>Review queue</h1><p>Machine findings waiting for a person. Nothing here is verified until a decision is recorded.</p></div></div>
      <Load q={queue}>{(all) => {
        const value = (f: QueueItem) => (sort.key === "severity" ? -RANK[f.severity] : f[sort.key]);
        const items = all.filter((f) => (!severity || f.severity === severity) && (!state || f.review_state === state) && (!company || f.company_name === company))
          .sort((a, b) => (value(a) - value(b)) * sort.dir);
        const selected = items.find((f) => f.id === Number(params.get("finding"))) ?? items[0];
        const select = (id: number) => { const p = new URLSearchParams(params); p.set("finding", String(id)); setParams(p, { replace: true }); };
        const head = (key: typeof sort.key, label: React.ReactNode) => (
          <th aria-sort={sort.key === key ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
            <button onClick={() => setSort({ key, dir: sort.key === key ? (-sort.dir as 1 | -1) : -1 })}>{label}{sort.key === key && (sort.dir === 1 ? <ArrowUp size={11} /> : <ArrowDown size={11} />)}</button>
          </th>
        );
        return (
          <div className="two">
            <div className="panel">
              <header>
                <span className="meta num">{items.length} of {all.length} open</span>
                <div className="row">
                  <select className="input" aria-label="Severity" value={severity} onChange={(e) => set("severity", e.target.value)}><option value="">All severities</option>{["critical", "high", "medium", "low"].map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}</select>
                  <select className="input" aria-label="Review state" value={state} onChange={(e) => set("state", e.target.value)}><option value="">Any state</option><option value="unreviewed">Unreviewed</option><option value="needs_more_info">Needs information</option></select>
                  <select className="input" aria-label="Company" value={company} onChange={(e) => set("company", e.target.value)}><option value="">All companies</option>{[...new Set(all.map((f) => f.company_name))].map((c) => <option key={c}>{c}</option>)}</select>
                </div>
              </header>
              {!items.length ? <Empty title={all.length ? "No findings match these filters" : "The queue is clear"} action={all.length ? <button className="btn" onClick={() => setParams({})}>Clear filters</button> : <Link className="btn" to="/intake">Start a new application</Link>} />
                : (
                  <div className="scroll-x"><table className="stack-sm">
                    <thead><tr>
                      {head("priority", <Tip text="Severity weight, plus up to 24 points for age, plus 15 when evidence is insufficient.">Priority</Tip>)}
                      {head("severity", "Severity")}<th>Finding</th><th>State</th>{head("age_hours", "Age")}
                    </tr></thead>
                    <tbody>{items.map((f) => (
                      <tr key={f.id} tabIndex={0} aria-selected={selected?.id === f.id} onClick={() => { select(f.id); if (window.innerWidth <= 1100) document.getElementById("review-detail")?.scrollIntoView({ block: "start" }); }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") setDeciding(f);
                          if (e.key === "ArrowDown") { e.preventDefault(); (e.currentTarget.nextElementSibling as HTMLElement | null)?.focus(); }
                          if (e.key === "ArrowUp") { e.preventDefault(); (e.currentTarget.previousElementSibling as HTMLElement | null)?.focus(); }
                        }} onFocus={() => select(f.id)}>
                        <td data-l="Priority"><span className="num" style={{ fontSize: 17 }}>{f.priority}</span><span className="bar" style={{ display: "flex", width: 54 }}><i style={{ width: `${Math.min(100, (f.priority / 140) * 100)}%` }} /></span></td><td><SeverityMark level={f.severity} /></td>
                        <td><strong>{f.title}</strong><div className="meta">{f.company_name}</div></td>
                        <td><ReviewBadge state={f.review_state} /></td><td className="num" data-l="Age">{age(f.age_hours)}</td>
                      </tr>))}</tbody>
                  </table></div>
                )}
            </div>
            {selected && (
              <div className="panel review-detail" id="review-detail">
                <header><h2>{selected.company_name}</h2><button className="btn ghost sm" onClick={() => setHistory(selected.id)}><History size={13} />Audit trail</button></header>
                <div className="pad stack" style={{ maxHeight: "calc(100vh - 220px)", overflow: "auto" }}>
                  <div className="row"><SeverityMark level={selected.severity} /><ReviewBadge state={selected.review_state} /></div>
                  <h3>{selected.title}</h3>
                  <p>{selected.explanation}</p>
                  <p className="muted"><strong>Why review is needed.</strong> {selected.why}{selected.outcome === "insufficient_evidence" && " The evidence on file is not enough to reach a conclusion."}</p>
                  <EvidenceScale claims={selected.claims} onCite={(c) => navigate(`/applications/${selected.application_id}?finding=${selected.id}&cite=${c.id}`)} />
                  <ClaimList finding={selected} onCite={(c) => { navigate(`/applications/${selected.application_id}?finding=${selected.id}&cite=${c.id}`); }} />
                  <div className="row">
                    <button className="btn primary" onClick={() => setDeciding(selected)}>Record decision</button>
                    <Link className="btn" to={`/applications/${selected.application_id}?finding=${selected.id}`}>Inspect in workspace</Link>
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      }}</Load>
      {deciding && <DecisionDialog finding={deciding} onClose={() => setDeciding(null)} onDone={queue.reload} />}
      {history !== null && <History_ id={history} onClose={() => setHistory(null)} />}
    </>
  );
}
