import { Download, Printer } from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Empty, KIND_LABEL, Load, Modal, ReviewBadge, SeverityMark, useToast } from "../components/ui";
import { send, useApi } from "../lib/api";
import { EvidenceScale } from "../components/viz";
import { dateTime, gbp, PRODUCT, words } from "../lib/format";
import type { App, AppDetail, Finding } from "../lib/types";
import { reviewerName } from "../components/DecisionDialog";
import { useAuth } from "../lib/auth";
import { CaseHeader } from "./Workspace";

interface ReportData { generated_at: string; app: App; findings: Finding[]; unreviewed_count: number; issue_count: number; disclaimer: string }

function OutcomeDialog({ id, outcome, onClose, onDone }: { id: string; outcome: "approved" | "declined"; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [note, setNote] = useState("");
  const { user } = useAuth();
  const [reviewer, setReviewer] = useState(user?.name ?? reviewerName());
  const [error, setError] = useState("");
  const record = () => send(`/applications/${id}/outcome`, { outcome, note, reviewer, confirm: true })
    .then(() => { toast(`Application ${outcome}. The case is now read-only.`); onDone(); onClose(); }, (e: Error) => setError(e.message));
  return (
    <Modal title={outcome === "approved" ? "Approve this application?" : "Decline this application?"} onClose={onClose}>
      <div className="pad stack">
        <p>This closes the case. Findings can no longer be changed.</p>
        <label className="label">Reason<textarea className="input" rows={3} value={note} onChange={(e) => setNote(e.target.value)} /></label>
        <label className="label">Reviewer name<input className="input" value={reviewer} readOnly={!!user} onChange={(e) => setReviewer(e.target.value)} /></label>
        {error && <p className="t-critical" role="alert">{error}</p>}
        <div className="row" style={{ justifyContent: "flex-end" }}>
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className={`btn ${outcome === "declined" ? "danger" : "primary"}`} disabled={note.trim().length < 5 || reviewer.trim().length < 2} onClick={record}>
            {outcome === "approved" ? "Record approval" : "Record decline"}
          </button>
        </div>
      </div>
    </Modal>
  );
}

export default function Report() {
  const { id } = useParams();
  const detail = useApi<AppDetail>(`/applications/${id}`);
  const report = useApi<ReportData>(`/applications/${id}/report`);
  const [outcome, setOutcome] = useState<"approved" | "declined" | null>(null);
  const [agreed, setAgreed] = useState(false);
  const { can, why } = useAuth();
  return (
    <Load q={detail}>{(d) => (
      <>
        <div className="no-print">
          <CaseHeader detail={d} current="report" />
          <div className="row between" style={{ marginBottom: 12 }}>
            <label className="row"><input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />Include checks where sources agree</label>
            <div className="row">
              <a className="btn" href={`/api/applications/${id}/report.md`} download><Download size={14} />Markdown</a>
              <a className="btn" href={`/api/applications/${id}/report.json`} download><Download size={14} />JSON</a>
              <button className="btn" onClick={() => window.print()}><Printer size={14} />Print / PDF</button>
              {d.app.status === "decision_ready" && <>
                <button className="btn danger" disabled={!can("decide")} title={can("decide") ? undefined : why("decide")} onClick={() => setOutcome("declined")}>Decline</button>
                <button className="btn primary" disabled={!can("decide")} title={can("decide") ? undefined : why("decide")} onClick={() => setOutcome("approved")}>Approve</button>
              </>}
            </div>
          </div>
        </div>
        <Load q={report}>{(r) => {
          const shown = r.findings.filter((f) => agreed || f.outcome !== "supported");
          let note = 0;
          const notes: { n: number; finding: number; cite: number; text: string }[] = [];
          return (
            <article className="report">
              <p className="meta">Marginalia investigation report · synthetic demonstration data</p>
              <h1>{r.app.company_name}</h1>
              <p className="muted">{r.app.id} · {PRODUCT[r.app.product]} · {gbp(r.app.requested_amount)} requested · generated {dateTime(r.generated_at)}</p>
              <div className="notice" style={{ margin: "16px 0" }}>
                <span><strong>{r.unreviewed_count ? `${r.unreviewed_count} of ${r.issue_count} issues are not reviewed and not verified.` : r.issue_count ? "Every issue has a recorded reviewer decision." : "No issues were raised."}</strong> {r.disclaimer}</span>
              </div>
              {!shown.length && <Empty title="Nothing to report">No discrepancies or gaps were raised. Tick the box above to list the checks that agreed.</Empty>}
              {shown.map((f, i) => (
                <section key={f.id}>
                  <div className="row between"><SeverityMark level={f.severity} outcome={f.outcome} /><ReviewBadge state={f.review_state} /></div>
                  <h2>{i + 1}. {f.title}</h2>
                  <p>{f.explanation}</p>
                  {f.outcome !== "supported" && <p className="muted">{f.why}</p>}
                  {f.outcome === "discrepancy" && <EvidenceScale claims={f.claims} />}
                  {f.claims.map((c) => (
                    <div key={c.id} className={`claim ${c.kind}`}>
                      <span className="meta">{KIND_LABEL[c.kind]}</span>
                      <p>{c.statement}{c.citations.map((x) => {
                        const n = ++note;
                        notes.push({ n, finding: f.id, cite: x.id, text: `${x.filename}, page ${x.page_no}: “${x.quote}”` });
                        return <sup key={x.id}> <Link to={`/applications/${id}?finding=${f.id}&cite=${x.id}`} aria-label={`Citation ${n}`}>[{n}]</Link></sup>;
                      })}</p>
                      {c.formula && <p className="num meta">{c.formula}</p>}
                    </div>
                  ))}
                  {f.reviews[0] && <p><strong>{f.reviews[0].reviewer}:</strong> {words(f.reviews[0].decision)}. {f.reviews[0].note}</p>}
                </section>
              ))}
              {notes.length > 0 && (
                <section><h2>Sources</h2>
                  <ol className="list">{notes.map((n) => <li key={n.n} className="meta" style={{ borderBottom: 0 }}><Link to={`/applications/${id}?finding=${n.finding}&cite=${n.cite}`}>[{n.n}]</Link> {n.text}</li>)}</ol>
                </section>
              )}
            </article>
          );
        }}</Load>
        {outcome && <OutcomeDialog id={id!} outcome={outcome} onClose={() => setOutcome(null)} onDone={() => { detail.reload(); report.reload(); }} />}
      </>
    )}</Load>
  );
}
