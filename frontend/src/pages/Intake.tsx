import { Check, Circle, Loader2, RotateCcw, UploadCloud, XCircle } from "lucide-react";
import { DragEvent, FormEvent, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Empty, Load, useToast } from "../components/ui";
import { api, send, useApi } from "../lib/api";
import { reviewerName } from "../components/DecisionDialog";
import { useAuth } from "../lib/auth";
import { CATEGORY, words } from "../lib/format";
import type { AppDetail, Doc } from "../lib/types";

const STAGES = ["queued", "extracting", "indexing", "verifying", "complete"];
const ALLOWED = [".pdf", ".txt", ".md", ".csv"];
type Rejection = { filename: string; reason: string };

function Stepper({ doc }: { doc: Doc }) {
  const failedAt = doc.stages.find((s) => s.state === "failed")?.stage;
  const at = STAGES.indexOf(doc.status === "failed" ? failedAt ?? "extracting" : doc.status);
  return (
    <ol className="list steps" aria-label={`Processing status: ${doc.status}`}>
      {STAGES.slice(1).map((s) => {
        const i = STAGES.indexOf(s);
        const state = doc.status === "complete" || i < at ? "done" : i === at ? (doc.status === "failed" ? "fail" : "now") : "";
        const Icon = state === "done" ? Check : state === "fail" ? XCircle : state === "now" ? Loader2 : Circle;
        return <li key={s} className={`step ${state}`} style={{ borderBottom: 0 }}><Icon size={12} className={state === "now" ? "spin" : ""} />{state === "fail" ? `Failed at ${s}` : words(s)}</li>;
      })}
    </ol>
  );
}

function Upload({ id }: { id: string }) {
  const toast = useToast();
  const detail = useApi<AppDetail>(`/applications/${id}`, (d) => (d.app.status === "processing" || d.documents.some((x) => !["complete", "failed"].includes(x.status)) ? 700 : false));
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [rejected, setRejected] = useState<Rejection[]>([]);

  async function upload(files: File[]) {
    if (!files.length) return;
    const local: Rejection[] = [];
    const ok = files.filter((f) => {
      const reason = !ALLOWED.some((x) => f.name.toLowerCase().endsWith(x)) ? "Unsupported file type. Use PDF, TXT, MD or CSV."
        : f.size === 0 ? "The file is empty." : f.size > 10 * 1024 * 1024 ? "The file is larger than 10 MB." : "";
      if (reason) local.push({ filename: f.name, reason });
      return !reason;
    });
    setRejected(local);
    if (!ok.length) return;
    setBusy(true);
    const body = new FormData();
    ok.forEach((f) => body.append("files", f));
    try {
      const res = await api<{ accepted: unknown[]; rejected: Rejection[] }>(`/applications/${id}/documents`, { method: "POST", body });
      setRejected([...local, ...res.rejected]);
      if (res.accepted.length) toast(`${res.accepted.length} file(s) accepted. Processing has started.`);
      detail.reload();
    } catch (e) {
      toast((e as Error).message, true);
    }
    setBusy(false);
  }
  const act = (promise: Promise<unknown>) => promise.then(() => detail.reload(), (e: Error) => toast(e.message, true));
  const drop = (e: DragEvent) => { e.preventDefault(); setOver(false); upload([...e.dataTransfer.files]); };

  return (
    <Load q={detail}>{(d) => {
      const running = d.documents.some((x) => !["complete", "failed"].includes(x.status));
      const done = d.documents.filter((x) => ["complete", "failed"].includes(x.status)).length;
      return (
        <div className="two">
          <div className="stack">
            <div className={`drop ${over ? "over" : ""}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}>
              <UploadCloud size={28} className="t-accent" />
              <h2>Drop documents for {d.app.company_name}</h2>
              <p className="muted">PDF, TXT, MD or CSV, up to 10 MB each. Sample files are in the <code>samples/</code> folder.</p>
              <label className="btn primary">{busy ? "Uploading…" : "Choose files"}
                <input className="sr" type="file" multiple accept={ALLOWED.join(",")} disabled={busy} onChange={(e) => { upload([...(e.target.files ?? [])]); e.target.value = ""; }} />
              </label>
              <p className="meta">Do not upload real customer documents: this demo has no access control.</p>
            </div>
            {rejected.map((r, i) => <div key={i} className="notice" role="alert"><XCircle size={16} className="t-critical" /><span><strong>{r.filename} was not accepted.</strong> {r.reason}</span></div>)}
            <div className="panel">
              <header><h2>Documents</h2><span className="meta num" aria-live="polite">{done}/{d.documents.length} processed</span></header>
              {d.documents.length > 0 && <div className="bar" style={{ borderRadius: 0, height: 3 }}><i style={{ width: `${(done / d.documents.length) * 100}%` }} /></div>}
              {!d.documents.length ? <Empty title="No documents yet">Upload the application form first, then supporting evidence.</Empty> : (
                <ul className="list">{d.documents.map((x) => (
                  <li key={x.id} className="pad stack" style={{ gap: 6 }}>
                    <div className="row between">
                      <strong>{x.filename}</strong>
                      <label className="row meta">Category
                        <select className="input" value={x.category ?? ""} disabled={!["complete", "failed"].includes(x.status)} onChange={(e) => act(send(`/documents/${x.id}`, { category: e.target.value }, "PATCH"))}>
                          {!x.category && <option value="">Not yet classified</option>}
                          {Object.entries(CATEGORY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                        </select>
                      </label>
                    </div>
                    <Stepper doc={x} />
                    {x.error && <div className="row"><span className="t-critical">{x.error}</span><button className="btn sm" onClick={() => act(send(`/documents/${x.id}/retry`))}><RotateCcw size={12} />Retry</button></div>}
                  </li>))}</ul>
              )}
            </div>
          </div>
          <div className="panel">
            <header><h2>Required for this product</h2></header>
            <ul className="list">{d.checklist.map((c) => (
              <li key={c.category} className="item">
                {c.document_ids.length ? <Check size={15} className="t-verified" /> : <Circle size={15} />}
                <span className="grow">{c.label}</span><span className="meta">{c.document_ids.length ? "Received" : "Outstanding"}</span>
              </li>))}</ul>
            <div className="pad stack">
              <Link className={`btn primary`} aria-disabled={running || !d.documents.length} to={running || !d.documents.length ? "#" : `/applications/${id}`} style={running || !d.documents.length ? { opacity: 0.45, pointerEvents: "none" } : undefined}>
                {running ? "Processing…" : "Open investigation"}
              </Link>
              <p className="meta">A missing document does not block the investigation: it is raised as a finding.</p>
            </div>
          </div>
        </div>
      );
    }}</Load>
  );
}

const JOURNEY = [
  ["Extract", "Text is read page by page and each figure keeps its exact position."],
  ["Index", "Passages are made searchable within this case only."],
  ["Cross-check", "Rules compare turnover, identity, bank credits, liabilities and dates across documents."],
  ["Review", "A person confirms or dismisses every finding before any decision."],
];

function Journey() {
  return (
    <section className="journey" aria-label="What happens to each file">
      <h2>What happens to each file</h2>
      <ol>{JOURNEY.map(([t, d], i) => <li key={t} style={{ ["--i" as string]: i }}><b>{i + 1}</b><div><strong>{t}</strong><p>{d}</p></div></li>)}</ol>
    </section>
  );
}

export default function Intake() {
  const demo = useApi<{ public_demo: boolean }>("/system/status").data?.public_demo;
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const id = params.get("app");
  const [form, setForm] = useState({ company_name: "", product: "term_loan", requested_amount: "", analyst: user?.name ?? reviewerName() });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const field = (k: keyof typeof form) => ({ value: form[k], onChange: (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value }) });
  async function create(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const app = await send<{ id: string }>("/applications", { ...form, requested_amount: Number(form.requested_amount) });
      setParams({ app: app.id });
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }
  return (
    <>
      <div className="page-head">
        <div><h1>New application</h1><p>Describe the request, then add the evidence. Each file is extracted, indexed and checked against the others.</p></div>
        <ol className="list row meta" aria-label="Steps">
          <li style={{ borderBottom: 0 }} className={id ? "" : "t-accent"}><strong>1. Application details</strong></li>
          <li style={{ borderBottom: 0 }} className={id ? "t-accent" : ""}><strong>2. Evidence</strong></li>
        </ol>
      </div>
      {demo ? (
        <div className="intake">
          <div className="panel pad stack">
            <h2>Uploads are locked in this public demo</h2>
            <p className="muted">So that nobody’s documents end up visible to other visitors. The sample cases were read by the same pipeline.</p>
            <Link className="btn primary" to="/applications/APP-1042/board">See a case it has read</Link>
          </div>
          <Journey />
        </div>
      ) : id ? <Upload id={id} /> : (
        <div className="intake">
        <form className="panel pad stack" onSubmit={create}>
          <label className="label">Company legal name<input className="input" required minLength={2} maxLength={120} {...field("company_name")} /></label>
          <label className="label">Product<select className="input" {...field("product")}><option value="term_loan">Term loan</option><option value="overdraft">Overdraft</option><option value="asset_finance">Asset finance</option></select></label>
          <label className="label">Amount requested (GBP)<input className="input num" type="number" required min={1} max={100000000} {...field("requested_amount")} /></label>
          <label className="label">Analyst<input className="input" required minLength={2} maxLength={60} {...field("analyst")} /></label>
          {error && <p className="t-critical" role="alert">{error}</p>}
          <button className="btn primary" disabled={busy}>{busy ? "Creating…" : "Continue to evidence"}</button>
        </form>
        <Journey />
        </div>
      )}
    </>
  );
}
